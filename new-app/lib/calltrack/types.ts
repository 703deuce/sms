export type Channel = 'google_ads' | 'gbp' | 'meta' | 'organic' | 'referral' | 'direct' | 'social' | 'print' | 'radio_tv' | 'directory' | 'other' | 'other_paid' | 'campaign' | string

export type Totals = {
  calls: number; answered: number; missed: number; voicemail: number; qualified: number; qualified_rate: number; spam: number
  first_time: number; unique_callers: number; avg_duration_s: number; answer_rate: number; forms: number; value_cents: number
  estimate_value_cents: number; paid_value_cents: number
}
export type CallAnswer = { question: string; answer: string; asked_by?: string; created_at?: string }
export type AskQuestion = { id: string; question: string; active: boolean; position: number }
export type ScreenPop = {
  call: { id: string; caller: string; called?: string | null; status: string; step?: string | null; started_at: string; first_time_caller: boolean; source_label?: string | null; channel?: string | null; campaign?: string | null; keyword?: string | null; contact_id?: string | null; contact_name?: string | null; contact_email?: string | null; flow_name?: string | null; qualified?: boolean | null; lead_band?: string | null }
  journey: { channel?: string | null; medium?: string | null; source?: string | null; campaign?: string | null; keyword?: string | null; landing_page?: string | null; referrer?: string | null; gclid?: string | null; fbclid?: string | null; pages_viewed?: number | null; first_touch?: Touch | null; last_touch?: Touch | null; first_seen_at?: string | null; last_seen_at?: string | null } | null
  caller_profile?: { calls?: number; qualified?: number; first_call_at?: string | null; last_call_at?: string | null; lead_band?: string | null } | null
  previous_calls: { id: string; started_at: string; status: string; duration_s: number; source_label: string; qualified: boolean | null; lead_band: string | null }[]
  answers: CallAnswer[]
}
export type Insights = {
  range: { from: string; to: string }; calls: number; analyzed: number; spam: number
  sentiment: { key: string; count: number }[]; intents: { key: string; count: number }[]; topics: { key: string; count: number }[]
}
export type TextbackTemplate = { id: string; name: string; body: string; active: boolean; is_default: boolean }
export type TextbackSend = { id: string; call_id: string; to_phone: string; from_phone?: string | null; body: string; status: string; error?: string | null; created_at: string }
export type Textbacks = { enabled: boolean; live: boolean; template_id?: string | null; cooldown_h: number; templates: TextbackTemplate[]; sends: TextbackSend[] }
export type RevenueLink = { kind: string; ref_id: string; number: string | null; title: string | null; status: string; total_cents: number; paid_cents: number; counted: boolean; updated_at: string | null }
export type CallRevenue = { estimate_value_cents: number; invoiced_value_cents: number; paid_value_cents: number; value_cents: number | null; revenue_source: string; revenue_updated_at: string | null; links: RevenueLink[] }
export type RevenueRow = { key: string; calls: number; qualified: number; estimate_value_cents: number; invoiced_value_cents: number; paid_value_cents: number; value_cents: number }
export type RevenueTotals = { calls: number; qualified: number; estimate_value_cents: number; invoiced_value_cents: number; paid_value_cents: number; value_cents: number }
export type RevenueReport = { dim: string; range: { from: string; to: string }; totals: RevenueTotals; qualified_totals: RevenueTotals; items: RevenueRow[] }
export type Stats = {
  totals: Totals
  previous: Totals
  series: { date: string; calls: number; first_time: number; qualified: number }[]
  heat: number[][]
  range: { from: string; to: string; tz: string }
}
export type BreakdownRow = { key: string; calls: number; first_time: number; qualified: number; answered: number; avg_duration_s: number; value_cents: number; estimate_value_cents: number; paid_value_cents: number; invoiced_value_cents: number }
export type Setup = {
  calls: number; forms: number; installed: number; live: boolean; numbers: number; properties: number; routed: number; sources: number
  telnyx_app: string | null; telnyx_configured: boolean
  ads: { provider: string; enabled: number; account_ref: string | null; conversion_action: string | null; dataset_id: string | null }[]
}

export type CallerProfile = { phone: string; contact_id?: string | null; first_call_at: string; last_call_at: string; calls: number; qualified: number; lead_score?: number | null; lead_band?: string | null }
export type CallerCall = { id: string; started_at: string; status: string; duration_s: number | null; source_label?: string | null; channel?: string | null; campaign?: string | null; keyword?: string | null; qualified?: boolean | null; lead_band?: string | null; summary?: string | null; tags?: string[] }
export type CallerForm = { id: string; created_at: string; form_name?: string | null; page?: string | null; message?: string | null; channel?: string | null; source_label?: string | null }
/** GET /v1/callers/{phone}: one caller's tracked calls and form leads, with the caller profile and matched contact. */
export type CallerReceptionistCall = { id: string; started_at: string; status: string; outcome?: string | null; duration_s: number | null; summary?: string | null; message?: string | null; caller_name?: string | null; source_label?: string | null; channel?: string | null; campaign?: string | null; keyword?: string | null; qualified?: boolean | null; lead_band?: string | null; tracked_call_id?: string | null }
export type CallerHistory = { phone: string; caller: CallerProfile | null; contact: { id: string; name: string | null; email: string | null } | null; calls: CallerCall[]; receptionist_calls?: CallerReceptionistCall[]; forms: CallerForm[] }
export type Conversion = { kind: string; provider: string; status: string; id?: string; attempts?: number; error?: string | null; uploaded_at?: string | null }
export type CallRow = {
  id: string; origin: 'tracked' | 'receptionist' | 'agent'
  started_at: string; ended_at?: string | null; duration_s: number | null
  caller: string | null; called?: string | null; contact_name?: string | null; contact_id?: string | null
  status: string; summary?: string | null
  source_label?: string | null; source_name?: string | null; source_id?: string | null; source_kind?: string | null
  channel?: string | null; campaign?: string | null; keyword?: string | null; medium?: string | null; landing_page?: string | null
  first_time_caller?: boolean; qualified?: boolean | null; qualified_by?: string | null; lead_status?: string | null
  lead_score?: number | null; lead_band?: string | null; sentiment?: string | null
  tags?: string[]; value_cents?: number | null
  estimate_value_cents?: number | null; paid_value_cents?: number | null; invoiced_value_cents?: number | null
  revenue_source?: string | null; revenue_updated_at?: string | null
  has_recording?: boolean; voicemail?: boolean; blocked?: boolean; has_gclid?: boolean
  conversions?: Conversion[]; attributed_by?: string | null; forwarded_to?: string | null
  answers?: CallAnswer[]; textback?: TextbackSend | null
  // receptionist rows
  outcome?: string; message?: string | null; needs_you?: boolean; after_hours?: boolean; handled_note?: string | null
  tracked_call_id?: string | null; transcript_raw?: unknown; intent?: string | null; urgency?: string | null
  // receptionist scoring: lead_score/lead_band/qualified above are filled from the
  // score record; when there is no score, unscored_reason says why (never a 0).
  unscored_reason?: string | null; analyzed_at?: string | null
}
export type CallList = { items: CallRow[]; total: number; tracked_total: number; range: { from: string; to: string } }
export type Segment = { at: string; text: string; track: 'inbound' | 'outbound' | string }
export type Touch = { channel?: string; medium?: string; source?: string; campaign?: string; keyword?: string; landing_page?: string; referrer?: string; at?: string }
export type CallDetail = CallRow & {
  notes?: string | null; segments: Segment[]; transcript?: string | null; highlights?: string[]
  score_detail?: { band: string; basis: string; need: number; fit: number; urgency: number; interest: number; total: number } | null
  attribution?: { attributed_by?: string; first_touch?: Touch; last_touch?: Touch; lease?: { started_at?: string; expires_at?: string } | null } | null
  visit?: { id: string; landing_page?: string; pages?: number; created_at?: string; last_seen_at?: string; referrer?: string } | null
  other_calls?: { id: string; started_at: string; status: string; duration_s: number; source_label: string; qualified: boolean | null; lead_band: string | null }[]
  forms?: FormLead[]
  caller_calls?: number; flow_name?: string | null; summary_by?: string | null; analyzed_at?: string | null; hangup_cause?: string | null
  gclid?: string | null; fbclid?: string | null; referrer?: string | null
  revenue?: CallRevenue | null
}
export type FormLead = {
  id: string; created_at: string; name: string | null; email: string | null; phone: string | null; message: string | null
  form_name: string | null; page: string | null; domain?: string | null; first_time: boolean
  channel: string | null; source_label: string | null; campaign: string | null; keyword: string | null; landing_page: string | null
  qualified: boolean | number | null; lead_status: string | null; tags: string[]; value_cents: number | null; fields?: Record<string, string> | string
}

export type FlowTarget = { kind: 'e164' | 'receptionist'; to?: string | null }
export type GeoRule = { match: string; to: string }
export type IvrOption = { digit: string; label?: string; action: 'forward' | 'voicemail' | 'receptionist' | 'repeat' | 'hangup'; to?: string | null }
export type Ivr = { enabled: boolean; greeting?: string | null; timeout_s?: number; timeout_action?: 'forward' | 'voicemail' | 'receptionist' | 'repeat'; options: IvrOption[] }
export type Flow = {
  id: string; name: string; forward_kind: 'e164' | 'receptionist' | 'softphone'; forward_to: string | null
  ring_timeout_s: number; whisper: boolean; whisper_text: string | null; record: boolean; record_announcement: string | null
  transcribe: boolean; voicemail: boolean; voicemail_greeting: string | null
  schedule: { tz?: string; weekly?: Record<string, [string, string][]> } | string | null
  after_hours_kind: 'voicemail' | 'forward' | 'receptionist'; after_hours_to: string | null; sources?: number
  routing_mode?: 'single' | 'simulcall' | 'round_robin'; forward_targets?: FlowTarget[] | null
  geo_rules?: GeoRule[] | null; ivr?: Ivr | null
}
export type TrackingNumber = { id: string; phone: string; label: string | null; status: string; telnyx_number_id: string | null; routed_at: string | null; previous_connection_id: string | null }
export type Source = {
  id: string; name: string; kind: 'static' | 'pool'; channel: string; active: boolean; call_asset: boolean; pool_scope: 'all' | 'paid'
  property_id: string | null; property?: { id: string; name: string; domain: string } | null
  flow_id: string | null; flow: Flow | null; numbers: TrackingNumber[]; active_leases: number; calls_30d: number; qualified_30d?: number
  pool_warn?: boolean
}
export type Property = {
  id: string; name: string; domain: string; public_key: string; snippet: string; swap_numbers: string[]; variants?: { from: string; formats: string[] }[]
  forms_enabled: boolean; default_source_id: string | null; first_seen_at: string | null; last_seen_at: string | null
}
export type AccountNumber = { phone: string; telnyx_id: string; type: string | null; connection: string; status: string; class: 'tracking' | 'protected' | 'available'; reason: string }
export type Rule = { id: string; name: string; active: boolean; position: number; conditions: RuleConditions; actions: RuleActions }
export type RuleConditions = { min_duration_s?: number; answered?: boolean; first_time?: boolean; source_ids?: string[]; channels?: string[]; words?: string[] }
export type RuleActions = { qualify?: boolean; tag?: string; value_cents?: number }
export type Tag = { id: string; name: string; color: string }
export type Blocked = { phone: string; reason: string | null; created_at: string }
export type AdSetting = { provider: 'google_ads' | 'meta' | 'ga4' | 'gbp'; enabled: boolean; account_ref: string | null; conversion_action: string | null; dataset_id: string | null; login_customer_id: string | null; value_default_cents: number; dm_client_id: string | null; dm_project_id: string | null; dm_configured: boolean; ga_measurement_id: string | null; ga_configured: boolean; gbp_account_name: string | null; gbp_location_name: string | null }
export type ConversionUpload = {
  id: string; call_id: string; form_id: string | null; caller: string | null; form_phone: string | null; form_name: string | null; provider: string; kind: string; status: string; attempts: number; error: string | null
  value_cents: number | null; created_at: string; uploaded_at: string | null; source_label: string | null; campaign: string | null
}
export type GbpLocation = { name: string; title: string | null; phone_numbers?: { primaryPhone?: string | null } | null; phoneNumbers?: { primaryPhone?: string | null } | null }
export type GbpSwap = { location_name: string; account_name: string | null; tracking_number: string | null; real_number: string | null; status: string; updated_at: string }
export type Settings = Record<string, string | boolean | null | Record<string, string>> & {
  business_profile: { industry?: string; ideal_lead?: string; screen_out?: string }
  live: boolean; tz: string; ai_available: boolean; webhook_url: string; telnyx_configured: boolean
}
