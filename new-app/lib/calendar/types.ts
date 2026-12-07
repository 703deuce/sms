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
  notify?: boolean
  outlook_event_id?: string | null
  notices?: { id: string; name: string; fire_at: string; status: string; offset_min: number }[]
  reminder_enrollments?: { id: string; name: string; fire_at: string; status: string; offset_min: number }[]
  // deposits / group bookings (booking gaps build)
  payment_status?: 'none' | 'deposit_pending' | 'deposit_paid' | 'paid' | string
  deposit_due_cents?: number | null
  deposit_paid_cents?: number
  payment_request_id?: string | null
  checkout_url?: string | null
  seats_booked?: number
  is_group?: boolean
}

export type Guest = { email: string; name?: string; status?: 'needs_action' | 'invited' | 'accepted' | 'declined' | 'tentative' | string; optional?: boolean; invited_at?: string | null; invite_error?: string | null }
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
  deposit_cents?: number | null
  deposit_kind?: 'none' | 'fixed' | 'percent' | 'full' | string
  deposit_value?: number
  seat_capacity?: number | null
  team_mode?: 'single' | 'round_robin' | 'pick' | string
  team_host_ids?: string[]
  active: boolean
  position: number
  cancel_min?: number | null
  reschedule_min?: number | null
  archived_at?: string | null
}

export type Host = {
  id: string
  name: string
  email?: string | null
  phone?: string | null
  tz: string
  color: string
  active: boolean
  assignments_count?: number
  last_assigned_at?: string | null
}

export type CalConnection = {
  id: string
  kind: 'composio' | 'code' | 'none' | string
  wired: boolean
  status: string
  uses: string
  note?: string
  connect_url?: string | null
  pay_live?: boolean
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
  outlook?: { status: string; account_email?: string | null }
  notification_email?: string
  public_base?: string
  sites_base?: string
}

export type Host = { id: string; name: string; email?: string | null; color?: string; tz?: string }
export type CalContact = { id: string; name?: string | null; phone: string; email?: string | null; opted_out?: boolean }
export type Notice = {
  id: string
  name: string
  trigger_type: 'appointment.booked' | 'appointment.rescheduled' | 'appointment.canceled' | 'appointment.reminder' | string
  offsets: number[]
  channel: 'sms' | 'email' | 'both' | string
  message?: string | null
  subject?: string | null
  active: boolean
  kind?: string | null
}

export type BookingPreviewSlot = { start: string; end: string; host_id?: string; host_name?: string; seats_remaining?: number }
export type BookingPreviewDay = { date: string; bookable: boolean; reason_code: string | null; reason: string | null; slots: BookingPreviewSlot[] }
export type BookingPreview = { tz: string; title: string; slug: string; days: BookingPreviewDay[] }
