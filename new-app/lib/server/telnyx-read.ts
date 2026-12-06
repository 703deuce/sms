import 'server-only'

/**
 * Read-only Telnyx lookups with TELNYX_API_KEY from this app's environment (Coolify). GET requests only: nothing here
 * buys numbers or changes messaging profiles, 10DLC or toll-free registrations.
 * Eligibility rules (developers.telnyx.com):
 *  - a number must be on a messaging profile (docs/messaging/messages/phone-number-configuration)
 *  - US long code: only numbers assigned to an active 10DLC campaign can send A2P (docs/messaging/10dlc/phone-number-assignment)
 *  - US toll-free: outbound only after toll-free verification is Verified (api-reference/messaging-tollfree-verification)
 */
const API = 'https://api.telnyx.com/v2'

async function tx<T = any>(path: string): Promise<T> {
  const key = process.env.TELNYX_API_KEY?.trim()
  if (!key) throw new Error('Telnyx is not configured on this server')
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(20_000) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`Telnyx ${r.status}: ${j?.errors?.[0]?.detail ?? j?.errors?.[0]?.title ?? 'request failed'}`)
  return j as T
}

export type NumberRow = {
  phone_number: string
  type: 'local' | 'toll_free' | string
  status: string
  voice: { connection_id: string | null; connection_name: string | null; kind: string | null }
  messaging_profile: { id: string | null; name: string | null }
  ten_dlc: { campaign: string | null; usecase: string | null; assignment: string | null; campaign_status: string | null } | null
  toll_free_verification: { status: string; reason: string | null } | null
  uses: string[]
  can_text: boolean
  why: string
  caution: string | null
}

export async function readCompliance() {
  const [brands, assignments, tfv, profiles] = await Promise.all([
    tx<any>('/10dlc/brand?recordsPerPage=50'),
    tx<any>('/10dlc/phone_number_campaigns?recordsPerPage=250'),
    tx<any>('/messaging_tollfree/verification/requests?page=1&page_size=100'),
    tx<any>('/messaging_profiles?page[size]=250'),
  ])
  const campaigns: any[] = []
  for (const b of brands.records ?? []) {
    const c = await tx<any>(`/10dlc/campaign?brandId=${encodeURIComponent(b.brandId)}&recordsPerPage=50`)
    for (const x of c.records ?? []) campaigns.push(x)
  }
  const asg: any[] = assignments.records ?? []
  return {
    brands: (brands.records ?? []).map((b: any) => ({
      name: b.displayName || b.companyName, tcr_brand_id: b.tcrBrandId, identity_status: b.identityStatus, status: b.status, entity_type: b.entityType,
      campaigns: b.assignedCampaignsCount ?? null,
    })),
    campaigns: campaigns.map((c) => ({
      id: c.campaignId, tcr_campaign_id: c.tcrCampaignId, usecase: c.usecase, status: c.campaignStatus, active: c.status === 'ACTIVE',
      created_at: c.createDate, numbers: asg.filter((a) => a.campaignId === c.campaignId).map((a) => a.phoneNumber),
    })),
    tollfree: (tfv.records ?? []).map((r: any) => ({
      numbers: (r.phoneNumbers ?? []).map((p: any) => p.phoneNumber), status: r.verificationStatus, reason: r.reason ?? null, updated_at: r.updatedAt ?? null,
    })),
    opt_out: {
      profiles: (profiles.data ?? []).length,
      summary: `Telnyx blocks STOP / STOPALL / UNSUBSCRIBE / CANCEL / END / QUIT and re-opens on START / UNSTOP at the messaging-profile level on all ${(profiles.data ?? []).length} profiles; Transovo also records every opt-out and refuses to send to opted-out contacts.`,
    },
    _campaigns_raw: campaigns,
    _assignments: asg,
  }
}

export async function readNumbers(): Promise<{ items: NumberRow[] }> {
  const [nums, msg, comp, conns] = await Promise.all([
    tx<any>('/phone_numbers?page[size]=250'),
    tx<any>('/phone_numbers/messaging?page[size]=250'),
    readCompliance(),
    tx<any>('/connections?page[size]=250').catch(() => ({ data: [] })),
  ])
  const ccas = await tx<any>('/call_control_applications?page[size]=250').catch(() => ({ data: [] }))
  const kindOf = (id: string | null): string | null => {
    if (!id) return null
    const c = (conns.data ?? []).find((x: any) => String(x.id) === String(id))
    if (c) return ({ fqdn_connection: 'SIP (FQDN)', credential_connection: 'SIP (credentials)', ip_connection: 'SIP (IP)' } as Record<string, string>)[c.record_type] ?? c.record_type
    if ((ccas.data ?? []).some((x: any) => String(x.id) === String(id))) return 'Voice app (call control)'
    return 'Voice'
  }
  const items: NumberRow[] = (nums.data ?? []).map((n: any) => {
    const m = (msg.data ?? []).find((x: any) => x.phone_number === n.phone_number)
    const a = comp._assignments.find((x: any) => x.phoneNumber === n.phone_number)
    const camp = a ? comp._campaigns_raw.find((c: any) => c.campaignId === a.campaignId) : null
    // A number can have several verification requests (e.g. an old Rejected one and a newer Verified one): Verified wins, else the latest.
    const tfs = comp.tollfree.filter((t: any) => t.numbers.includes(n.phone_number))
    const tf = tfs.find((t: any) => t.status === 'Verified') ?? [...tfs].sort((a: any, b: any) => String(b.updated_at).localeCompare(String(a.updated_at)))[0] ?? null
    const tollFree = n.phone_number_type === 'toll_free' || m?.type === 'tollfree'
    const vk = kindOf(n.connection_id)
    const uses: string[] = []
    if (n.messaging_profile_id) uses.push('SMS')
    if (n.connection_id) uses.push(vk?.startsWith('SIP') ? 'SIP' : 'Voice')
    let can = false
    let why = ''
    let caution: string | null = null
    if (!n.messaging_profile_id) why = 'Not on a messaging profile, so Telnyx will not send texts from it.'
    else if (m && m.features?.sms && m.features.sms.domestic_two_way === false) why = 'Telnyx reports texting is not supported on this number.'
    else if (tollFree) {
      if (tf?.status === 'Verified') { can = true; why = 'Toll-free verification is Verified.' }
      else why = tf ? `Toll-free verification is ${tf.status}${tf.reason ? ` (${tf.reason})` : ''}.` : 'No toll-free verification has been submitted.'
    } else if (!a) why = 'Not assigned to a 10DLC campaign, so US carriers will block or filter its texts.'
    else if (a.assignmentStatus !== 'ASSIGNED') why = `10DLC campaign assignment is ${a.assignmentStatus}.`
    else if (camp && camp.status !== 'ACTIVE') why = `10DLC campaign ${camp.tcrCampaignId} is ${camp.campaignStatus}.`
    else {
      can = true
      why = `Assigned to active 10DLC campaign ${a.tcrCampaignId ?? ''}${camp?.usecase ? ` (${camp.usecase})` : ''}.`.replace(' .', '.')
      if (camp?.usecase && ['2FA', 'ACCOUNT_NOTIFICATION', 'SECURITY_ALERT', 'FRAUD_ALERT'].includes(camp.usecase))
        caution = `Registered use case is ${camp.usecase}: marketing and general conversation are outside it.`
    }
    return {
      phone_number: n.phone_number, type: tollFree ? 'toll_free' : (n.phone_number_type ?? 'local'), status: n.status,
      voice: { connection_id: n.connection_id ?? null, connection_name: n.connection_name ?? null, kind: vk },
      messaging_profile: { id: n.messaging_profile_id ?? null, name: n.messaging_profile_name ?? null },
      ten_dlc: a ? { campaign: a.tcrCampaignId ?? null, usecase: camp?.usecase ?? null, assignment: a.assignmentStatus ?? null, campaign_status: camp?.campaignStatus ?? null } : null,
      toll_free_verification: tf ? { status: tf.status, reason: tf.reason } : null,
      uses, can_text: can, why, caution,
    }
  })
  return { items }
}

export async function searchAvailable(areaCode: string, kind: 'local' | 'toll_free') {
  const q = new URLSearchParams({ 'filter[country_code]': 'US', 'filter[phone_number_type]': kind, 'filter[limit]': '10' })
  q.append('filter[features][]', 'sms')
  if (kind === 'local' && /^\d{3}$/.test(areaCode)) q.set('filter[national_destination_code]', areaCode)
  if (kind === 'toll_free') q.set('filter[quickship]', 'true')
  const r = await tx<any>(`/available_phone_numbers?${q}`)
  return {
    items: (r.data ?? []).map((n: any) => ({
      phone_number: n.phone_number,
      locality: n.region_information?.find((x: any) => x.region_type === 'rate_center')?.region_name ?? null,
      region: n.region_information?.find((x: any) => x.region_type === 'state')?.region_name ?? null,
      features: (n.features ?? []).map((f: any) => f.name),
      monthly_cost: n.cost_information?.monthly_cost ?? null, upfront_cost: n.cost_information?.upfront_cost ?? null,
    })),
    note: 'Search only. Nothing is purchased until a number order is placed, which needs the owner.',
  }
}

/** Account balance: GET /v2/balance (https://developers.telnyx.com/api/billing/get-user-balance-details). Amounts are strings in `currency`. */
export async function readBalance(): Promise<{ balance: string; available_credit: string; currency: string }> {
  const d = (await tx<{ data?: any }>('/balance')).data ?? {}
  return { balance: d.balance ?? '0', available_credit: d.available_credit ?? d.balance ?? '0', currency: d.currency ?? 'USD' }
}
