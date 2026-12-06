export type Appointment = {
  id: string
  booking_type_id: string | null
  host_id: string
  contact_id: string | null
  title: string
  start_at: string
  end_at: string
  tz: string
  status: 'pending' | 'booked' | 'canceled' | 'completed' | 'no_show' | string
  location_kind: string | null
  location_value: string | null
  meet_url: string | null
  google_event_id: string | null
  answers: Record<string, unknown>
  notes: string | null
  source: string
  manage_token?: string
  canceled_at?: string | null
  cancel_reason?: string | null
  bot_enabled: boolean
  created_by: string
  created_at: string
  updated_at: string
  contact_name?: string | null
  contact_phone?: string | null
  contact_email?: string | null
  type_title?: string | null
  type_color?: string | null
  type_slug?: string | null
  calendar_id?: string | null
  all_day?: boolean
  rrule?: string | null
  rec_master_id?: string | null
  rec_exdates?: string[]
  guests?: Guest[]
  reminders?: EventReminder[]
  free_busy?: string
  calendar_name?: string | null
  calendar_color?: string | null
  occurrence?: boolean
  occurrence_of?: string | null
  meetings?: Meeting[]
  // booking-automation enrollments, when loaded from the detail endpoint
  reminder_enrollments?: { id: string; name: string; fire_at: string; status: string; offset_min: number }[]
}

export type Guest = { email: string; name?: string; status?: 'needs_action' | 'accepted' | 'declined' | 'tentative' | string; optional?: boolean }
export type EventReminder = { minutes: number; channel?: 'popup' | 'email' | 'sms' | string }

export type Calendar = {
  id: string
  name: string
  color: string
  visible: boolean
  tz?: string | null
  is_default: boolean
  kind: 'owner' | 'bookings' | 'agent' | string
  position: number
}

export type BookingType = {
  id: string
  slug: string
  title: string
  description?: string | null
  duration_min: number
  slot_interval_min: number
  buffer_before_min: number
  buffer_after_min: number
  min_notice_min: number
  max_per_day: number | null
  days_ahead: number
  schedule_id?: string | null
  host_id?: string | null
  location_kind: string
  location_value?: string | null
  questions: Question[]
  requires_confirmation: boolean
  bot_default: boolean
  color: string
  price_cents?: number | null
  active: boolean
  position: number
  cancel_min?: number | null
  reschedule_min?: number | null
}

export type Question = { id?: string; label: string; type?: 'text' | 'textarea' | 'select' | 'checkbox'; required?: boolean; options?: string[] }

export type Schedule = {
  id: string
  name: string
  tz: string
  weekly: { dow: number; ranges: [string, string][] }[]
  is_default: boolean
}

export type Override = { id: string; schedule_id: string; date: string; ranges: [string, string][] | null; note?: string | null }
export type TimeOff = { id: string; host_id: string; start_at: string; end_at: string; reason?: string | null }

export type Meeting = {
  id: string
  appointment_id?: string | null
  meeting_url: string
  platform: string
  status: string
  join_at?: string | null
  summary_text?: string | null
  action_items?: unknown
  appointment_title?: string | null
  appointment_start?: string | null
  transcript?: { seq: number; speaker_label?: string; text: string; occurred_at?: string }[]
  cost_minutes?: number | null
}

export type Slot = { start: string; end: string }

export type Settings = {
  business_slug?: string
  business_name?: string
  accent?: string
  tz?: string
  secondary_tz?: string
  logo_url?: string
  google?: { status: string; account_email?: string | null }
  public_base?: string
  sites_base?: string
}
