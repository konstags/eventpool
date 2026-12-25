import { supabase } from './supabase'

export type PaymentStatus = 'unpaid' | 'marked_paid' | 'confirmed'

export interface PaymentRequest {
  event_id: string
  amount: number
  iban: string
  iris_phone: string
  pay_by: string
  reference_prefix: string
  requested_at: string
  updated_at: string
}

export interface MyPaymentInfo extends PaymentRequest {
  reference: string
  payment_status: PaymentStatus
  payment_marked_at: string | null
  payment_confirmed_at: string | null
}

export interface PaymentParticipant {
  registration_id: string
  name: string
  is_test: boolean
  payment_status: PaymentStatus
  payment_marked_at: string | null
  payment_confirmed_at: string | null
  reference: string | null
}

export interface PaymentSummary {
  total: number
  paid_count: number
  marked_paid_count: number
  confirmed_count: number
  unpaid_count: number
}

export interface PaymentOverview {
  event_id: string
  request: PaymentRequest | null
  summary: PaymentSummary
  participants: PaymentParticipant[]
}

export function formatEuro(amount: number): string {
  const n = Number(amount)
  if (!Number.isFinite(n)) return '€0'
  return Number.isInteger(n) ? '€' + n.toString() : '€' + n.toFixed(2)
}

export function formatPayBy(isoDate: string): string {
  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return isoDate
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function formatIban(iban: string): string {
  return iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()
}

export async function setPaymentRequest(input: {
  eventId: string
  amount: number
  iban: string
  irisPhone: string
  payBy: string
  referencePrefix: string
}): Promise<PaymentRequest> {
  const { data, error } = await supabase.rpc('set_payment_request', {
    p_event_id: input.eventId,
    p_amount: input.amount,
    p_iban: input.iban,
    p_iris_phone: input.irisPhone,
    p_pay_by: input.payBy,
    p_reference_prefix: input.referencePrefix,
  })
  if (error) throw error
  return data as PaymentRequest
}

export async function getMyPaymentInfo(eventId: string): Promise<MyPaymentInfo | null> {
  const { data, error } = await supabase.rpc('get_my_payment_info', {
    p_event_id: eventId,
  })
  if (error) throw error
  return (data as MyPaymentInfo | null) ?? null
}

export async function markMyPayment(eventId: string, paid: boolean): Promise<MyPaymentInfo | null> {
  const { data, error } = await supabase.rpc('mark_my_payment', {
    p_event_id: eventId,
    p_paid: paid,
  })
  if (error) throw error
  return (data as MyPaymentInfo | null) ?? null
}

export async function getPaymentOverview(eventId: string): Promise<PaymentOverview> {
  const { data, error } = await supabase.rpc('get_payment_overview', {
    p_event_id: eventId,
  })
  if (error) throw error
  return data as PaymentOverview
}

export async function setPaymentConfirmed(
  registrationId: string,
  confirmed: boolean,
): Promise<PaymentOverview> {
  const { data, error } = await supabase.rpc('set_payment_confirmed', {
    p_registration_id: registrationId,
    p_confirmed: confirmed,
  })
  if (error) throw error
  return data as PaymentOverview
}
