export type Review = {
  id: string; site_id?: string | null; source: string; external_id?: string | null; author?: string | null; rating?: number | null; title?: string | null
  body?: string | null; url?: string | null; posted_at: string; reply_body?: string | null; reply_at?: string | null; reply_state: string; reply_by?: string | null
  draft_reply?: string | null; sentiment?: string | null; language?: string | null; translated_body?: string | null; tags: string[] | null; flagged: boolean; flag_reason?: string | null; contact_id?: string | null
  request_id?: string | null; staff_id?: string | null; status: string; notes?: string | null; featured: boolean; site_name?: string | null; contact_name?: string | null; staff_name?: string | null; archived_at?: string | null
}
export type Stats = {
  days: number; all: { n: number; avg: number | null }; period: { n: number; avg: number | null }; previous: { n: number; avg: number | null }
  replies: { total: number; replied: number | null; unreplied: number | null }; median_reply_hours: number | null
  trend: { month: string; n: number; avg: number | null }[]; by_site: { source: string; name: string; n: number; avg: number | null }[]
  distribution: { stars: number; n: number }[]; sentiment: { sentiment: string | null; n: number }[]
  topics: { tag: string; n: number }[]; sentiment_trend: { month: string; positive: number; neutral: number; negative: number }[]
  funnel: { created: number; sent: number | null; opened: number | null; clicked: number | null; reviewed: number | null; feedback: number | null; scheduled: number | null }
  channels: { channel: string; status: string; n: number }[]; open_feedback: number
  latest: { id: string; source: string; author: string | null; rating: number | null; body: string | null; posted_at: string; replied: number; sentiment: string | null }[]
}
export type Setup = { steps: { key: string; label: string; done: boolean }[]; public_url: string | null; live: boolean; sms_live: boolean; email_live: boolean; test_mode?: boolean }
export type Site = { id: string; kind: string; name: string; review_url: string | null; profile_url: string | null; external_ref: string | null; enabled: boolean; show_on_landing: boolean; monitor: boolean; position: number; last_polled_at: string | null; last_error: string | null; rating: number | null; review_count: number | null; reviews_here: number; avg_here: number | null }
export type Step = { channel: 'sms' | 'email'; delay_hours: number; template_id?: string }
export type Campaign = { id: string; name: string; trigger: string; kind?: string; active: boolean; delay_hours: number; steps: Step[]; stop_on_click: boolean; requests: number; reviewed: number; clicked: number }
export type Competitor = { id: string; name: string; place_id?: string | null; maps_url?: string | null; address?: string | null; category?: string | null; rating?: number | null; review_count?: number | null; snapshot_at?: string | null; snapshots?: number; velocity?: number | null }
export type Benchmarks = { ours: { n: number; avg: number | null; velocity: number }; items: Competitor[] }
export type NpsMonth = { month: string; n: number; nps: number; promoters: number; passives: number; detractors: number }
export type NpsSummary = { n: number; promoters: number; passives: number; detractors: number; nps: number; trend: NpsMonth[] }
export type NpsResponse = { id: string; request_id: string | null; contact_id: string | null; score: number; comment: string | null; created_at: string; name: string | null; feedback_body: string | null }
export type Template = { id: string; name: string; channel: 'sms' | 'email'; subject: string | null; body: string }
export type Req = {
  id: string; code: string; contact_id: string | null; name: string | null; phone: string | null; email: string | null; campaign_id: string | null; campaign_name?: string | null
  trigger: string; status: string; step_index: number; next_at: string | null; sends: number; first_sent_at: string | null; opened_at: string | null; rating: number | null
  nps_score?: number | null; nps_at?: string | null; clicked_at: string | null; clicked_site: string | null; reviewed_at: string | null; feedback_id: string | null; stopped_at: string | null; stop_reason: string | null
  created_at: string; staff_name?: string | null; last_send_status?: string | null
}
export type Feedback = { id: string; request_id: string | null; contact_id: string | null; rating: number | null; body: string; name: string | null; email: string | null; phone: string | null; status: string; resolution: string | null; created_at: string; staff_name?: string | null }
export type Staff = { id: string; name: string; email: string | null; phone: string | null; code: string; active: boolean; card_url: string }
export type Widget = { id: string; name: string; kind: string; public_key: string; views: number; config: { min_rating?: number; sources?: string[]; only_text?: boolean; theme?: string; max?: number; show_badge?: boolean } }
export type Settings = Record<string, string>
