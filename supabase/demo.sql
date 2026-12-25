-- HikeFlow demo setup (Mount Chortiatis Trail)
--
-- HOW TO USE (Supabase dashboard -> SQL editor):
--   1. Run this whole file once to create demo.seed() and demo.reset().
--   2. select demo.seed();   -- removes old demo data, then creates 3 demo drivers
--                            -- and 8 demo passengers for Mount Chortiatis Trail.
--                            -- Your own registration is never touched.
--   3. In the app, press "Match rides" on Mount Chortiatis Trail, then
--      "Organizer view" to see the cars on the map.
--   4. select demo.reset();  -- removes only the demo users (and their
--                            -- registrations) and clears the matching results
--                            -- for Mount Chortiatis Trail.
--
-- Demo users are marked with raw_user_meta_data {"demo": true} and use
-- emails on the fake domain @demo.hikeflow.test.
-- The demo schema is not exposed through the API.

-- HikeFlow demo data for the Mount Chortiatis Trail hike.
-- Demo users are anonymous-style auth.users rows marked with
-- raw_user_meta_data {"demo": true} and an email on @demo.hikeflow.test.
-- The demo schema is not exposed through the API.

create schema if not exists demo;
revoke all on schema demo from public, anon, authenticated;

create or replace function demo.reset()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event uuid;
  v_users integer;
begin
  select id into v_event from public.hiking_events where title = 'Mount Chortiatis Trail';

  -- Only demo users; their registrations and assignments cascade.
  delete from auth.users
   where raw_user_meta_data ->> 'demo' = 'true'
     and email like '%@demo.hikeflow.test';
  get diagnostics v_users = row_count;

  -- Clear stale matching results for the demo hike.
  if v_event is not null then
    delete from public.carpool_assignments where event_id = v_event;
  end if;

  return jsonb_build_object('demo_users_deleted', v_users);
end
$$;

create or replace function demo.seed()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
$$;

revoke all on function demo.reset() from public, anon, authenticated;
revoke all on function demo.seed() from public, anon, authenticated;

-- Organizer view: every car for a hike. No emails.
-- DEMO ONLY: callable by any signed-in participant; restrict to organizers before real use.
create or replace function public.get_event_carpools(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event record;
  v_done boolean;
  v_result jsonb;
begin
  select id, title, location, trailhead_lat, trailhead_lng
    into v_event
    from public.hiking_events
   where id = p_event_id;
  if not found then
    raise exception 'Event % not found', p_event_id;
  end if;

  select exists (select 1 from public.carpool_assignments where event_id = p_event_id)
    into v_done;

  with drivers as (
    select d.id, d.pickup_address, d.pickup_lat, d.pickup_lng, d.seats_available, d.created_at
      from public.hiking_registrations d
     where d.event_id = p_event_id and d.status = 'registered'
       and d.ride_type = 'driver' and d.seats_available > 0
  ),
  cars as (
    select jsonb_agg(
             jsonb_build_object(
               'driver_registration_id', d.id,
               'start_address', d.pickup_address,
               'lat', d.pickup_lat,
               'lng', d.pickup_lng,
               'seats', d.seats_available,
               'passengers', coalesce((
                 select jsonb_agg(
                          jsonb_build_object(
                            'pickup_order', a.pickup_order,
                            'pickup_address', p.pickup_address,
                            'lat', p.pickup_lat,
                            'lng', p.pickup_lng,
                            'detour_km', a.detour_km
                          ) order by a.pickup_order)
                   from public.carpool_assignments a
                   join public.hiking_registrations p on p.id = a.passenger_registration_id
                  where a.event_id = p_event_id and a.driver_registration_id = d.id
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
               'lng', p.pickup_lng
             ) order by p.created_at, p.id
           ) as data
      from public.carpool_assignments a
      join public.hiking_registrations p on p.id = a.passenger_registration_id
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
$$;

revoke all on function public.get_event_carpools(uuid) from public, anon;
grant execute on function public.get_event_carpools(uuid) to authenticated;
