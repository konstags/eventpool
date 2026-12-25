-- Show each pickup's detour km on the FINAL route (same basis as detour minutes),
-- instead of the detour saved when the passenger was first inserted.
-- Also drop "(far away)" from the demo Kilkis passenger address.

CREATE OR REPLACE FUNCTION public.get_event_carpools(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_event record;
  v_done boolean;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select id, title, location, trailhead_lat, trailhead_lng
    into v_event
    from public.hiking_events
   where id = p_event_id;
  if not found then
    raise exception 'Event % not found', p_event_id;
  end if;

  select exists (select 1 from public.carpool_assignments where event_id = p_event_id)
    into v_done;

  with recursive edges as (
    select l.requester_registration_id as a, l.target_registration_id as b
      from public.ride_links l
      join public.hiking_registrations ra on ra.id = l.requester_registration_id and ra.status = 'registered'
      join public.hiking_registrations rb on rb.id = l.target_registration_id and rb.status = 'registered'
     where l.event_id = p_event_id and l.status = 'accepted'
    union all
    select l.target_registration_id as a, l.requester_registration_id as b
      from public.ride_links l
      join public.hiking_registrations ra on ra.id = l.requester_registration_id and ra.status = 'registered'
      join public.hiking_registrations rb on rb.id = l.target_registration_id and rb.status = 'registered'
     where l.event_id = p_event_id and l.status = 'accepted'
  ),
  nodes as (
    select distinct a as reg_id from edges
  ),
  reach(start_id, cur_id) as (
    select reg_id, reg_id from nodes
    union
    select r.start_id, e.b from reach r join edges e on e.a = r.cur_id
  ),
  comp as (
    select start_id as reg_id, min(cur_id::text)::uuid as group_id
      from reach
     group by start_id
  ),
  numbered_groups as (
    select c.reg_id, dense_rank() over (order by c.group_id) as group_num
      from comp c
  ),
  drivers as (
    select d.id, d.pickup_address, d.pickup_lat, d.pickup_lng, d.seats_available, d.created_at, ng.group_num
      from public.hiking_registrations d
      left join numbered_groups ng on ng.reg_id = d.id
     where d.event_id = p_event_id and d.status = 'registered'
       and d.ride_type = 'driver' and d.seats_available > 0
  ),
  ordered_car_passengers as (
    select
      a.driver_registration_id,
      a.pickup_order,
      a.detour_km,
      p.pickup_address,
      p.pickup_lat,
      p.pickup_lng,
      ngp.group_num,
      d.pickup_lat as d_lat,
      d.pickup_lng as d_lng,
      coalesce(lag(p.pickup_lat) over (partition by a.driver_registration_id order by a.pickup_order), d.pickup_lat) as prev_lat,
      coalesce(lag(p.pickup_lng) over (partition by a.driver_registration_id order by a.pickup_order), d.pickup_lng) as prev_lng,
      coalesce(lead(p.pickup_lat) over (partition by a.driver_registration_id order by a.pickup_order), v_event.trailhead_lat) as next_lat,
      coalesce(lead(p.pickup_lng) over (partition by a.driver_registration_id order by a.pickup_order), v_event.trailhead_lng) as next_lng
    from public.carpool_assignments a
    join drivers d on d.id = a.driver_registration_id
    join public.hiking_registrations p on p.id = a.passenger_registration_id
    left join numbered_groups ngp on ngp.reg_id = p.id
    where a.event_id = p_event_id and a.driver_registration_id is not null
  ),
  cars as (
    select jsonb_agg(
             jsonb_build_object(
               'driver_registration_id', d.id,
               'start_address', d.pickup_address,
               'lat', d.pickup_lat,
               'lng', d.pickup_lng,
               'seats', d.seats_available,
               'group_num', d.group_num,
               'passengers', coalesce((
                 select jsonb_agg(
                          jsonb_build_object(
                            'pickup_order', op.pickup_order,
                            'pickup_address', op.pickup_address,
                            'lat', op.pickup_lat,
                            'lng', op.pickup_lng,
                            'detour_km', coalesce(m.marginal_detour_km, op.detour_km),
                            'detour_min', m.detour_min,
                            'opposite_direction', m.opposite_direction,
                            'far_pickup_warning', m.far_pickup_warning,
                            'group_num', op.group_num
                          ) order by op.pickup_order)
                   from ordered_car_passengers op
                   cross join lateral public.carpool_pickup_detour_metrics(
                     op.d_lat, op.d_lng,
                     v_event.trailhead_lat, v_event.trailhead_lng,
                     op.prev_lat, op.prev_lng,
                     op.pickup_lat, op.pickup_lng,
                     op.next_lat, op.next_lng
                   ) m
                  where op.driver_registration_id = d.id
               ), '[]'::jsonb)
             )
             order by d.created_at, d.id
           ) as data
      from drivers d
  ),
  unmatched as (
    select jsonb_agg(
             jsonb_build_object(
               'pickup_address', p.pickup_address,
               'lat', p.pickup_lat,
               'lng', p.pickup_lng,
               'group_num', ngp.group_num,
               'unmatched_reason', a.unmatched_reason
             ) order by p.created_at, p.id
           ) as data
      from public.carpool_assignments a
      join public.hiking_registrations p on p.id = a.passenger_registration_id
      left join numbered_groups ngp on ngp.reg_id = p.id
     where a.event_id = p_event_id and a.driver_registration_id is null
  ),
  counts as (
    select
      (select count(*) from drivers) as drivers,
      (select count(*) from public.hiking_registrations
        where event_id = p_event_id and status = 'registered' and ride_type = 'passenger') as passengers,
      (select count(distinct driver_registration_id) from public.carpool_assignments
        where event_id = p_event_id and driver_registration_id is not null) as cars_used,
      (select count(*) from public.carpool_assignments
        where event_id = p_event_id and driver_registration_id is not null) as matched,
      (select count(*) from public.carpool_assignments
        where event_id = p_event_id and driver_registration_id is null) as unmatched,
      (select coalesce(sum(seats_available), 0) from drivers) as total_seats
  )
  select jsonb_build_object(
    'event_id', v_event.id,
    'title', v_event.title,
    'matching_done', v_done,
    'trailhead', jsonb_build_object(
      'location', v_event.location,
      'lat', v_event.trailhead_lat,
      'lng', v_event.trailhead_lng
    ),
    'cars', coalesce((select data from cars), '[]'::jsonb),
    'unmatched', coalesce((select data from unmatched), '[]'::jsonb),
    'summary', (
      select jsonb_build_object(
        'drivers', drivers,
        'passengers', passengers,
        'cars_used', cars_used,
        'passengers_matched', matched,
        'unmatched_count', unmatched,
        'seats_missing', unmatched,
        'total_seats', total_seats,
        'spare_seats', total_seats - matched
      ) from counts
    )
  ) into v_result;

  return v_result;
end
$function$;

CREATE OR REPLACE FUNCTION public.get_my_carpool(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_event record;
  v_reg record;
  v_has_results boolean;
  v_result jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('registered', false);
  end if;

  select id, trailhead_lat, trailhead_lng
    into v_event
    from public.hiking_events
   where id = p_event_id;
  if not found then
    return jsonb_build_object('registered', false);
  end if;

  select id, ride_type, seats_available, pickup_address, pickup_lat, pickup_lng
    into v_reg
    from public.hiking_registrations
   where event_id = p_event_id and user_id = v_uid and status = 'registered';
  if not found then
    return jsonb_build_object('registered', false);
  end if;

  select exists (select 1 from public.carpool_assignments where event_id = p_event_id)
    into v_has_results;

  if v_reg.ride_type = 'driver' then
    with ordered_pickups as (
      select
        a.pickup_order,
        a.detour_km,
        p.pickup_address,
        p.pickup_lat,
        p.pickup_lng,
        nullif(trim(pp.display_name), '') as passenger_name,
        case when not coalesce(p.is_test, false) then nullif(trim(p.email), '') else null end as passenger_email,
        coalesce(lag(p.pickup_lat) over (order by a.pickup_order), v_reg.pickup_lat) as prev_lat,
        coalesce(lag(p.pickup_lng) over (order by a.pickup_order), v_reg.pickup_lng) as prev_lng,
        coalesce(lead(p.pickup_lat) over (order by a.pickup_order), v_event.trailhead_lat) as next_lat,
        coalesce(lead(p.pickup_lng) over (order by a.pickup_order), v_event.trailhead_lng) as next_lng
      from public.carpool_assignments a
      join public.hiking_registrations p on p.id = a.passenger_registration_id
      left join public.profiles pp on pp.id = p.user_id
      where a.event_id = p_event_id and a.driver_registration_id = v_reg.id
    )
    select jsonb_build_object(
      'registered', true,
      'ride_type', 'driver',
      'matching_done', v_has_results,
      'seats_available', v_reg.seats_available,
      'pickups', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'pickup_order', op.pickup_order,
                 'pickup_address', op.pickup_address,
                 'detour_km', coalesce(m.marginal_detour_km, op.detour_km),
                 'detour_min', m.detour_min,
                 'opposite_direction', m.opposite_direction,
                 'far_pickup_warning', m.far_pickup_warning,
                 'passenger_name', op.passenger_name,
                 'passenger_email', op.passenger_email
               ) order by op.pickup_order)
          from ordered_pickups op
          cross join lateral public.carpool_pickup_detour_metrics(
            v_reg.pickup_lat, v_reg.pickup_lng,
            v_event.trailhead_lat, v_event.trailhead_lng,
            op.prev_lat, op.prev_lng,
            op.pickup_lat, op.pickup_lng,
            op.next_lat, op.next_lng
          ) m
      ), '[]'::jsonb)
    ) into v_result;
  elsif v_reg.ride_type = 'passenger' then
    with my_assignment as (
      select a.id, a.driver_registration_id, a.pickup_order, a.detour_km, a.unmatched_reason
        from public.carpool_assignments a
       where a.event_id = p_event_id and a.passenger_registration_id = v_reg.id
       limit 1
    ),
    car_pickups as (
      select
        a.passenger_registration_id,
        a.pickup_order,
        d.pickup_address as driver_start_address,
        d.pickup_lat as d_lat,
        d.pickup_lng as d_lng,
        nullif(trim(dp.display_name), '') as driver_name,
        case when not coalesce(d.is_test, false) then nullif(trim(d.email), '') else null end as driver_email,
        p.pickup_lat,
        p.pickup_lng,
        coalesce(lag(p.pickup_lat) over (order by a.pickup_order), d.pickup_lat) as prev_lat,
        coalesce(lag(p.pickup_lng) over (order by a.pickup_order), d.pickup_lng) as prev_lng,
        coalesce(lead(p.pickup_lat) over (order by a.pickup_order), v_event.trailhead_lat) as next_lat,
        coalesce(lead(p.pickup_lng) over (order by a.pickup_order), v_event.trailhead_lng) as next_lng
      from my_assignment ma
      join public.carpool_assignments a
        on a.event_id = p_event_id and a.driver_registration_id = ma.driver_registration_id
      join public.hiking_registrations d on d.id = a.driver_registration_id
      left join public.profiles dp on dp.id = d.user_id
      join public.hiking_registrations p on p.id = a.passenger_registration_id
      where ma.driver_registration_id is not null
    ),
    my_metrics as (
      select
        cp.driver_start_address,
        cp.driver_name,
        cp.driver_email,
        m.detour_min,
        m.marginal_detour_km,
        m.opposite_direction,
        m.far_pickup_warning
      from car_pickups cp
      cross join lateral public.carpool_pickup_detour_metrics(
        cp.d_lat, cp.d_lng,
        v_event.trailhead_lat, v_event.trailhead_lng,
        cp.prev_lat, cp.prev_lng,
        cp.pickup_lat, cp.pickup_lng,
        cp.next_lat, cp.next_lng
      ) m
      where cp.passenger_registration_id = v_reg.id
      limit 1
    )
    select jsonb_build_object(
      'registered', true,
      'ride_type', 'passenger',
      'matching_done', v_has_results,
      'matched', ma.driver_registration_id is not null,
      'has_result', ma.id is not null,
      'unmatched_reason', ma.unmatched_reason,
      'pickup_order', ma.pickup_order,
      'detour_km', coalesce(mm.marginal_detour_km, ma.detour_km),
      'detour_min', mm.detour_min,
      'opposite_direction', coalesce(mm.opposite_direction, false),
      'far_pickup_warning', coalesce(mm.far_pickup_warning, false),
      'driver_start_address', mm.driver_start_address,
      'driver_name', mm.driver_name,
      'driver_email', mm.driver_email
    ) into v_result
      from (select 1) x
      left join my_assignment ma on true
      left join my_metrics mm on true;
  else
    v_result := jsonb_build_object(
      'registered', true,
      'ride_type', 'own_way',
      'matching_done', v_has_results
    );
  end if;

  return v_result;
end
$function$;

revoke all on function public.get_event_carpools(uuid) from public, anon;
grant execute on function public.get_event_carpools(uuid) to authenticated;
revoke all on function public.get_my_carpool(uuid) from public, anon;
grant execute on function public.get_my_carpool(uuid) to authenticated;

CREATE OR REPLACE FUNCTION demo.seed()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_event uuid;
  v_reset jsonb;
  r record;
  v_uid uuid;
  v_count integer := 0;
begin
  select id into v_event from public.hiking_events where title = 'Mount Chortiatis Trail';
  if v_event is null then
    raise exception 'Mount Chortiatis Trail event not found';
  end if;

  v_reset := demo.reset();

  for r in
    select * from (values
      -- drivers
      ('driver1.nikos',   'driver',    3, 'Komninon 10, Kalamaria',              40.5857520, 22.9462229),
      ('driver2.eleni',   'driver',    3, '25is Martiou, Evosmos',               40.6728394, 22.9131682),
      ('driver3.giorgos', 'driver',    2, 'Thermi town centre',                  40.5476220, 23.0200125),
      -- passengers
      ('maria',    'passenger', 0, 'Agiou Dimitriou 120, Thessaloniki',   40.6373470, 22.9496748),
      ('kostas',   'passenger', 0, 'Mitropoleos 50, Thessaloniki',        40.6314575, 22.9432599),
      ('anna',     'passenger', 0, 'Egnatia 50, Thessaloniki',            40.6373192, 22.9409128),
      ('dimitris', 'passenger', 0, 'Konstantinou Karamanli 100, Toumba',  40.6135168, 22.9630775),
      ('sofia',    'passenger', 0, 'Pylaia, Thessaloniki',                40.6012456, 22.9866824),
      ('petros',   'passenger', 0, 'Panorama, Thessaloniki',              40.5868335, 23.0319338),
      ('ioanna',   'passenger', 0, 'Neapoli, Thessaloniki',               40.6546025, 22.9420269),
      ('vasilis',  'passenger', 0, '21is Iouniou, Kilkis',     40.9988711, 22.8796222)
    ) as t(handle, ride_type, seats, address, lat, lng)
  loop
    v_uid := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, is_anonymous, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
      r.handle || '@demo.hikeflow.test', true, now(), now(),
      '{"provider":"anonymous","providers":["anonymous"]}'::jsonb,
      jsonb_build_object('demo', true, 'handle', r.handle),
      '', '', '', ''
    );

    insert into public.hiking_registrations (
      event_id, user_id, status, ride_type, seats_available, email,
      pickup_address, pickup_lat, pickup_lng
    ) values (
      v_event, v_uid, 'registered', r.ride_type, r.seats, r.handle || '@demo.hikeflow.test',
      r.address, r.lat, r.lng
    );

    v_count := v_count + 1;
  end loop;

  return jsonb_build_object(
    'event_id', v_event,
    'demo_participants_created', v_count,
    'previous_demo_users_removed', v_reset -> 'demo_users_deleted'
  );
end
$function$;

update public.hiking_registrations
   set pickup_address = '21is Iouniou, Kilkis'
 where id = 'e8bfd877-62b6-4415-b96c-5effdd3b3595'
   and email = 'vasilis@demo.hikeflow.test'
   and pickup_address = '21is Iouniou, Kilkis (far away)';
