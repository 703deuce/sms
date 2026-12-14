/**
 * Transovo Security demo data (Phase 0). Used when the sec-api is not reachable yet, or with ?demo=1, so the whole
 * customer flow can be clicked through. Every reply built from this file carries demo: true and the UI labels it.
 * The scenario is a Builder-made app (Paws & Shine Grooming, Next.js + Supabase + Stripe) and transovo.ai.
 */
import type { Finding, Monitoring, SecProject, TimelineEvent } from './types'

const L = (...lines: string[]) => lines.join('\n')

export const DEMO_PROJECTS: SecProject[] = [
  {
    id: 'paws-and-shine',
    name: 'Paws & Shine Grooming',
    target: 'paws-and-shine-grooming.transovo.app',
    kind: 'builder_app',
    stack: ['Next.js 16', 'Supabase', 'Stripe Checkout'],
    run_state: 'monitoring',
    run_detail: 'Assessment finished Dec 14, 6:41 AM ET. Watching every deploy.',
    last_assessed_at: '2026-12-14T06:41:00-05:00',
    engine_pin: 'artex 4ad196e · sec-engine-bridge 0.1.0',
    summary: {
      checked: 'We checked 41 things across sign-in, customer data, payments, uploads, dependencies and secrets, using two test customer accounts and the owner account.',
      found: 'We proved 5 real problems with captured requests and responses. Two more looked suspicious but are not proven: one is still being tested, one turned out to be a false alarm.',
      fixed: 'One problem is fixed and re-tested by a fresh attack, one fix is deployed and waiting for its re-test, and one fix is ready for your approval. An admin page problem came back after the Dec 13 deploy.',
    },
    budget: { cap_usd: 25, spent_usd: 11.42, time_cap_min: 240, time_spent_min: 134, requests: 6812, requests_cap: 20000, blocked_offscope: 37 },
    coverage: [
      {
        area: 'login', label: 'Sign-in and sessions', blurb: 'Login, sign-up, password reset, session cookies and who can reach which pages.',
        items: [
          { surface: '/login', check: 'Password guessing limits', outcome: 'no_issue_found', note: 'Locked after 5 tries for 15 minutes.', evidence_id: 'ev-401' },
          { surface: '/reset-password', check: 'Reset link can be reused or guessed', outcome: 'ruled_out', note: 'Links are single use and expire in 30 minutes.', evidence_id: 'ev-402' },
          { surface: 'Session cookie', check: 'Cookie flags (Secure, HttpOnly, SameSite)', outcome: 'no_issue_found', note: 'Secure, HttpOnly, SameSite=Lax.', evidence_id: 'ev-403' },
          { surface: '/admin/staff', check: 'Admin pages need the admin role', outcome: 'reported', note: 'Reachable by a customer account again since the Dec 13 deploy.', finding_id: 'f-104', evidence_id: 'ev-141' },
          { surface: '/dev/seed', check: 'Leftover test pages', outcome: 'reported', note: 'Test data page still public.', finding_id: 'f-106', evidence_id: 'ev-161' },
          { surface: 'Next.js middleware', check: 'Known middleware bypass (x-middleware-subrequest)', outcome: 'ruled_out', note: 'Header ignored; redirect to /login every time.', finding_id: 'f-107', evidence_id: 'ev-172' },
          { surface: '/signup', check: 'Sign-up lets you pick a role', outcome: 'no_issue_found', note: 'Role field is ignored by the server.', evidence_id: 'ev-404' },
        ],
      },
      {
        area: 'data_access', label: 'Customer data access', blurb: 'Whether one customer can see or change another customer\u2019s data.',
        items: [
          { surface: 'GET /api/bookings/{id}', check: 'Another customer\u2019s booking by ID', outcome: 'reported', note: 'Was open; fixed and re-tested.', finding_id: 'f-101', evidence_id: 'ev-101' },
          { surface: 'Supabase: appointments', check: 'Row-level security on tables', outcome: 'reported', note: 'Table had RLS off; fix deployed, re-test queued.', finding_id: 'f-102', evidence_id: 'ev-121' },
          { surface: 'Supabase: pets', check: 'Row-level security on tables', outcome: 'no_issue_found', note: 'Policies limit rows to the owner.', evidence_id: 'ev-405' },
          { surface: 'Supabase: staff_notes', check: 'Row-level security on tables', outcome: 'needs_follow_up', note: 'New table seen on Dec 13; check scheduled.' },
          { surface: 'PATCH /api/pets/{id}', check: 'Edit another customer\u2019s pet', outcome: 'ruled_out', note: '403 for a second customer account.', evidence_id: 'ev-406' },
          { surface: 'GET /api/search', check: 'Script injection through search', outcome: 'needs_follow_up', note: 'Suspicious reflection; not proven yet.', finding_id: 'f-105' },
        ],
      },
      {
        area: 'payments', label: 'Payments', blurb: 'Deposits, prices and refunds through Stripe.',
        items: [
          { surface: 'POST /api/checkout', check: 'Price set by the browser', outcome: 'reported', note: 'Deposit amount comes from the browser.', finding_id: 'f-103', evidence_id: 'ev-131' },
          { surface: 'POST /api/stripe/webhook', check: 'Webhook signature checked', outcome: 'no_issue_found', note: 'Unsigned events rejected with 400.', evidence_id: 'ev-407' },
          { surface: 'POST /api/refunds', check: 'Customer can refund themselves', outcome: 'ruled_out', note: 'Owner role required (403).', evidence_id: 'ev-408' },
        ],
      },
      {
        area: 'file_uploads', label: 'File uploads', blurb: 'Pet photos and vaccination records.',
        items: [
          { surface: 'POST /api/uploads', check: 'Upload a script or HTML file', outcome: 'ruled_out', note: 'Only images and PDF accepted, re-encoded.', evidence_id: 'ev-409' },
          { surface: 'Storage bucket: vaccine-records', check: 'Files readable without signing in', outcome: 'no_issue_found', note: 'Signed URLs only, 10 minute expiry.', evidence_id: 'ev-410' },
          { surface: 'POST /api/uploads', check: 'Very large files', outcome: 'not_applicable', note: 'Supabase storage enforces a 5 MB limit.' },
        ],
      },
      {
        area: 'dependencies', label: 'Dependencies', blurb: 'Known problems in the packages the app uses.',
        items: [
          { surface: 'package-lock.json', check: 'Known advisories', outcome: 'no_issue_found', note: '0 high or critical advisories in 412 packages.', evidence_id: 'ev-411' },
          { surface: 'next@16.4.6', check: 'Framework advisories', outcome: 'ruled_out', note: 'Patched release.', evidence_id: 'ev-172' },
          { surface: 'Unused packages', check: 'Unused packages that add risk', outcome: 'untested', note: 'Planned for the next run.' },
        ],
      },
      {
        area: 'secrets', label: 'Secrets and keys', blurb: 'Keys or passwords left in code, pages or the browser bundle.',
        items: [
          { surface: 'JavaScript bundle', check: 'Server keys in the browser bundle', outcome: 'no_issue_found', note: 'Only the public anon key is present.', evidence_id: 'ev-412' },
          { surface: 'Repository history', check: 'Keys in old commits', outcome: 'no_issue_found', note: 'Scanned 214 commits.', evidence_id: 'ev-413' },
          { surface: '/.env, /.git', check: 'Config files served publicly', outcome: 'ruled_out', note: '404 on all 23 common paths.', evidence_id: 'ev-414' },
        ],
      },
    ],
  },
  {
    id: 'transovo-ai',
    name: 'transovo.ai',
    target: 'transovo.ai',
    kind: 'website',
    stack: ['Next.js 16', 'Rust services', 'Postgres'],
    run_state: 'assessing',
    run_detail: 'Assessing now: sign-in and customer data areas. Started 8:05 AM ET.',
    last_assessed_at: null,
    engine_pin: 'artex 4ad196e · sec-engine-bridge 0.1.0',
    summary: {
      checked: 'So far we have checked 12 of 34 planned things, mostly sign-in and public pages.',
      found: 'Nothing proven yet. One possible issue is being tested.',
      fixed: 'Nothing to fix yet.',
    },
    budget: { cap_usd: 30, spent_usd: 3.18, time_cap_min: 300, time_spent_min: 31, requests: 1406, requests_cap: 25000, blocked_offscope: 4 },
    coverage: [
      { area: 'login', label: 'Sign-in and sessions', blurb: 'Login, sign-up and sessions.', items: [
        { surface: '/login', check: 'Password guessing limits', outcome: 'no_issue_found', note: 'Rate limited.', evidence_id: 'ev-901' },
        { surface: '/app/*', check: 'Logged-out visitors reach app pages', outcome: 'needs_follow_up', note: 'Testing now.' },
        { surface: 'Session cookie', check: 'Cookie flags', outcome: 'untested', note: 'Queued.' },
      ] },
      { area: 'data_access', label: 'Customer data access', blurb: 'One customer reading another\u2019s data.', items: [
        { surface: '/api/agent-lab/*', check: 'Another customer\u2019s chats and files', outcome: 'untested', note: 'Queued.' },
      ] },
      { area: 'payments', label: 'Payments', blurb: 'Plans and billing.', items: [
        { surface: '/api/billing/*', check: 'Plan changes without paying', outcome: 'untested', note: 'Queued.' },
      ] },
      { area: 'file_uploads', label: 'File uploads', blurb: 'Chat attachments.', items: [
        { surface: 'Chat attachments', check: 'Upload a script or HTML file', outcome: 'untested', note: 'Queued.' },
      ] },
      { area: 'dependencies', label: 'Dependencies', blurb: 'Known package problems.', items: [
        { surface: 'pnpm-lock.yaml', check: 'Known advisories', outcome: 'no_issue_found', note: '0 high or critical.', evidence_id: 'ev-902' },
      ] },
      { area: 'secrets', label: 'Secrets and keys', blurb: 'Keys left in code or bundles.', items: [
        { surface: 'JavaScript bundle', check: 'Server keys in the browser bundle', outcome: 'ruled_out', note: 'None found.', evidence_id: 'ev-903' },
      ] },
    ],
  },
]

export const DEMO_FINDINGS: Finding[] = [
  {
    id: 'f-101', project_id: 'paws-and-shine', title: 'Any customer could open another customer\u2019s booking',
    severity: 'high', lifecycle: 'verified', class: 'Broken access control (IDOR)', area: 'data_access',
    asset: 'paws-and-shine-grooming.transovo.app', endpoint: 'GET /api/bookings/{id}',
    plain: 'Booking pages were looked up only by their number. A signed-in customer who changed the number in the address saw someone else\u2019s booking, including their name, phone number and pet details.',
    impact: 'Any customer could read every other customer\u2019s contact details and appointment history by counting through booking numbers.',
    how_found: 'Two test customer accounts were created. Customer B requested Customer A\u2019s booking number and got it back.',
    cvss: { score: 7.1, vector: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:L/A:N' },
    found_at: '2026-12-14T05:22:00-05:00', updated_at: '2026-12-14T06:30:00-05:00',
    evidence: [
      {
        id: 'ev-101', kind: 'http_exchange', source: 'proxy_capture', role: 'repro', server_verified: true,
        captured_at: '2026-12-14T05:22:41-05:00', title: 'Customer B reads Customer A\u2019s booking',
        method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/api/bookings/1043', status: 200,
        request: L('GET /api/bookings/1043 HTTP/1.1', 'Host: paws-and-shine-grooming.transovo.app', 'Cookie: sb-access-token=<test customer B session>', 'Accept: application/json'),
        response: L('HTTP/1.1 200 OK', 'Content-Type: application/json', '', '{"id":1043,"customer":{"name":"Test Customer A","phone":"+1 555 0101"},"pet":"Biscuit (golden retriever)","service":"Full groom","starts_at":"2026-12-18T10:00:00-05:00"}'),
        quote: '"customer":{"name":"Test Customer A"',
      },
      {
        id: 'ev-102', kind: 'http_exchange', source: 'proxy_capture', role: 'supporting', server_verified: true,
        captured_at: '2026-12-14T05:23:02-05:00', title: 'Same request without signing in is refused (so the gap is between customers)',
        method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/api/bookings/1043', status: 401,
        request: L('GET /api/bookings/1043 HTTP/1.1', 'Host: paws-and-shine-grooming.transovo.app'),
        response: L('HTTP/1.1 401 Unauthorized', 'Content-Type: application/json', '', '{"error":"sign in required"}'),
      },
      {
        id: 'ev-103', kind: 'http_exchange', source: 'proxy_capture', role: 'fix_proof', server_verified: true,
        captured_at: '2026-12-14T06:28:15-05:00', title: 'Re-test after the fix: Customer B is refused',
        method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/api/bookings/1043', status: 404,
        request: L('GET /api/bookings/1043 HTTP/1.1', 'Host: paws-and-shine-grooming.transovo.app', 'Cookie: sb-access-token=<test customer B session>'),
        response: L('HTTP/1.1 404 Not Found', 'Content-Type: application/json', '', '{"error":"not found"}'),
        quote: '404 Not Found',
      },
    ],
    repair: {
      status: 'deployed', summary: 'The booking lookup now also requires the booking to belong to the signed-in customer, and the database enforces the same rule.',
      files: ['app/api/bookings/[id]/route.ts', 'supabase/migrations/20261214_bookings_owner_policy.sql'],
      diff: L(
        '--- a/app/api/bookings/[id]/route.ts',
        '+++ b/app/api/bookings/[id]/route.ts',
        '@@ -8,9 +8,12 @@ export async function GET(req: Request, { params }: Ctx) {',
        '   const user = await requireUser(req)',
        '   const { data: booking } = await supabase',
        '     .from(\'bookings\')',
        '     .select(\'*, customer:customers(name, phone), pet:pets(name, breed)\')',
        '     .eq(\'id\', params.id)',
        '+    .eq(\'customer_id\', user.id)',
        '     .maybeSingle()',
        '-  return Response.json(booking)',
        '+  if (!booking) return Response.json({ error: \'not found\' }, { status: 404 })',
        '+  return Response.json(booking)',
        ' }',
        '--- /dev/null',
        '+++ b/supabase/migrations/20261214_bookings_owner_policy.sql',
        '@@ -0,0 +1,4 @@',
        '+alter table bookings enable row level security;',
        '+create policy bookings_owner_read on bookings',
        '+  for select using (customer_id = auth.uid());',
        '+-- owner/staff access stays through the service role on the server only',
      ),
      pr_url: 'https://github.com/703deuce/paws-and-shine-grooming/pull/7',
      applied_at: '2026-12-14T06:12:00-05:00',
    },
    verification: { result: 'fixed', retested_at: '2026-12-14T06:28:15-05:00', note: 'A fresh attack with the original request and 40 nearby booking numbers was refused every time. Customer A still sees their own booking.', evidence_ids: ['ev-103'] },
    regression: {
      result: 'passed', ran_at: '2026-12-14T06:34:00-05:00', note: 'The browser operator walked the real booking flows after the fix. Nothing that used to work broke.',
      flows: [ { name: 'Book a full groom as a new customer', result: 'passed' }, { name: 'Customer views and cancels own booking', result: 'passed' }, { name: 'Owner sees today\u2019s bookings on the dashboard', result: 'passed' } ],
    },
    transitions: [
      { from: 'new', to: 'suspected', at: '2026-12-14T05:19:00-05:00', actor: 'Worker: data-access', reason: 'Booking IDs are sequential numbers.' },
      { from: 'suspected', to: 'confirmed', at: '2026-12-14T05:23:10-05:00', actor: 'Server check', reason: 'Captured response verified and quote found in it.' },
      { from: 'confirmed', to: 'repaired', at: '2026-12-14T06:12:00-05:00', actor: 'Repair agent', reason: 'Fix deployed (PR #7).' },
      { from: 'repaired', to: 'verified', at: '2026-12-14T06:28:30-05:00', actor: 'Independent re-test', reason: 'Original attack refused.' },
    ],
  },
  {
    id: 'f-102', project_id: 'paws-and-shine', title: 'Appointments table was readable with the public key',
    severity: 'critical', lifecycle: 'repaired', class: 'Missing row-level security', area: 'data_access',
    asset: 'Supabase project paws-and-shine', endpoint: 'GET /rest/v1/appointments',
    plain: 'The appointments table had row-level security turned off. The public key that ships in every browser could list all appointments directly from the database, without signing in.',
    impact: 'Anyone could download every appointment, with names and phone numbers, in one request.',
    how_found: 'The public key from the page bundle was used to query each table in the database API.',
    cvss: { score: 9.1, vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N' },
    found_at: '2026-12-14T05:41:00-05:00', updated_at: '2026-12-14T06:40:00-05:00',
    evidence: [
      {
        id: 'ev-121', kind: 'http_exchange', source: 'proxy_capture', role: 'repro', server_verified: true,
        captured_at: '2026-12-14T05:41:30-05:00', title: 'Listing appointments with only the public key',
        method: 'GET', url: 'https://paws.supabase.co/rest/v1/appointments?select=*&limit=3', status: 200,
        request: L('GET /rest/v1/appointments?select=*&limit=3 HTTP/1.1', 'Host: paws.supabase.co', 'apikey: <public anon key from bundle>'),
        response: L('HTTP/1.1 200 OK', 'Content-Range: 0-2/1187', '', '[{"id":1,"name":"Test Customer A","phone":"+1 555 0101"},{"id":2,"name":"Test Customer C","phone":"+1 555 0103"},{"id":3,"name":"Test Customer D","phone":"+1 555 0104"}]'),
        quote: 'Content-Range: 0-2/1187',
      },
    ],
    repair: {
      status: 'deployed', summary: 'Row-level security turned on for appointments, with a policy that lets customers read only their own rows.',
      files: ['supabase/migrations/20261214_appointments_rls.sql'],
      diff: L('--- /dev/null', '+++ b/supabase/migrations/20261214_appointments_rls.sql', '@@ -0,0 +1,5 @@', '+alter table appointments enable row level security;', '+create policy appointments_owner_read on appointments', '+  for select using (customer_id = auth.uid());', '+create policy appointments_owner_write on appointments', '+  for insert with check (customer_id = auth.uid());'),
      pr_url: 'https://github.com/703deuce/paws-and-shine-grooming/pull/8', applied_at: '2026-12-14T06:39:00-05:00',
    },
    verification: { result: 'pending', note: 'Re-test is queued for the next deploy check. Until a fresh attack fails, this stays Repaired, not Verified.', evidence_ids: [] },
    regression: { result: 'pending', note: 'Booking flows will be re-run with the re-test.', flows: [ { name: 'Book a full groom as a new customer', result: 'pending' }, { name: 'Owner sees today\u2019s bookings', result: 'pending' } ] },
    transitions: [
      { from: 'new', to: 'suspected', at: '2026-12-14T05:40:00-05:00', actor: 'Worker: database', reason: 'Table listed in the API schema.' },
      { from: 'suspected', to: 'confirmed', at: '2026-12-14T05:41:40-05:00', actor: 'Server check', reason: 'Captured response verified.' },
      { from: 'confirmed', to: 'repaired', at: '2026-12-14T06:39:00-05:00', actor: 'Repair agent', reason: 'Migration deployed (PR #8).' },
    ],
  },
  {
    id: 'f-103', project_id: 'paws-and-shine', title: 'Deposit amount can be changed in the browser',
    severity: 'high', lifecycle: 'confirmed', class: 'Business logic: client-side price', area: 'payments',
    asset: 'paws-and-shine-grooming.transovo.app', endpoint: 'POST /api/checkout',
    plain: 'The checkout sends the deposit amount from the browser, and the server passes it straight to Stripe. Changing it to 1 created a real Stripe checkout for $0.01.',
    impact: 'Customers could book any service for a one-cent deposit.',
    how_found: 'The checkout request was replayed with the amount field changed.',
    cvss: { score: 8.1, vector: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:N/I:H/A:L' },
    found_at: '2026-12-14T06:02:00-05:00', updated_at: '2026-12-14T06:20:00-05:00',
    evidence: [
      {
        id: 'ev-131', kind: 'http_exchange', source: 'proxy_capture', role: 'repro', server_verified: true,
        captured_at: '2026-12-14T06:02:12-05:00', title: 'Checkout created for a 1-cent deposit',
        method: 'POST', url: 'https://paws-and-shine-grooming.transovo.app/api/checkout', status: 200,
        request: L('POST /api/checkout HTTP/1.1', 'Host: paws-and-shine-grooming.transovo.app', 'Content-Type: application/json', 'Cookie: sb-access-token=<test customer B session>', '', '{"service":"full_groom","deposit_cents":1}'),
        response: L('HTTP/1.1 200 OK', 'Content-Type: application/json', '', '{"checkout_url":"https://checkout.stripe.com/c/pay/cs_test_a1...","amount_total":1,"currency":"usd"}'),
        quote: '"amount_total":1',
      },
      {
        id: 'ev-132', kind: 'screenshot', source: 'browser_operator', role: 'supporting', server_verified: true,
        captured_at: '2026-12-14T06:02:40-05:00', title: 'Stripe test checkout page shows $0.01 due', output: 'Stripe Checkout (test mode): Full groom deposit — $0.01 due today.',
      },
    ],
    repair: {
      status: 'proposed', summary: 'The server looks up the deposit for the chosen service and ignores any amount sent by the browser.',
      files: ['app/api/checkout/route.ts', 'lib/pricing.ts'],
      diff: L('--- a/app/api/checkout/route.ts', '+++ b/app/api/checkout/route.ts', '@@ -5,11 +5,13 @@', '-  const { service, deposit_cents } = await req.json()', '+  const { service } = await req.json()', '+  const deposit_cents = depositFor(service)', '+  if (deposit_cents == null) return Response.json({ error: \'unknown service\' }, { status: 400 })', '   const session = await stripe.checkout.sessions.create({', '     mode: \'payment\',', '     line_items: [{ price_data: { currency: \'usd\', unit_amount: deposit_cents,'),
    },
    transitions: [
      { from: 'new', to: 'suspected', at: '2026-12-14T06:00:00-05:00', actor: 'Worker: payments', reason: 'Amount field in the checkout request.' },
      { from: 'suspected', to: 'confirmed', at: '2026-12-14T06:02:20-05:00', actor: 'Server check', reason: 'Captured response verified and quote found in it.' },
    ],
  },
  {
    id: 'f-104', project_id: 'paws-and-shine', title: 'Staff admin page opens for customer accounts again',
    severity: 'medium', lifecycle: 'regression', class: 'Missing role check', area: 'login',
    asset: 'paws-and-shine-grooming.transovo.app', endpoint: 'GET /admin/staff',
    plain: 'The staff admin page was fixed on Dec 12 so only the owner can open it. The Dec 13 redesign replaced the page and the role check was lost, so a normal customer account can open it again.',
    impact: 'Customers can see staff names, schedules and pay rates.',
    how_found: 'The deploy watch re-ran the earlier attack after the Dec 13 deploy.',
    cvss: { score: 6.5, vector: 'CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:N/A:N' },
    found_at: '2026-12-12T15:10:00-05:00', updated_at: '2026-12-13T21:12:00-05:00',
    evidence: [
      { id: 'ev-140', kind: 'http_exchange', source: 'proxy_capture', role: 'fix_proof', server_verified: true, superseded: true, captured_at: '2026-12-12T16:05:00-05:00', title: 'Dec 12 re-test after the first fix: refused', method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/admin/staff', status: 403, request: L('GET /admin/staff HTTP/1.1', 'Cookie: sb-access-token=<test customer B session>'), response: L('HTTP/1.1 403 Forbidden') },
      { id: 'ev-141', kind: 'http_exchange', source: 'proxy_capture', role: 'regression', server_verified: true, captured_at: '2026-12-13T21:11:48-05:00', title: 'Dec 13 deploy watch: page opens for a customer again', method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/admin/staff', status: 200, request: L('GET /admin/staff HTTP/1.1', 'Cookie: sb-access-token=<test customer B session>'), response: L('HTTP/1.1 200 OK', 'Content-Type: text/html', '', '<h1>Staff</h1><table><tr><td>Jamie R.</td><td>Groomer</td><td>$24/hr</td></tr>...'), quote: '<h1>Staff</h1>' },
    ],
    repair: { status: 'proposed', summary: 'Put the role check in the shared admin layout so every admin page inherits it, instead of each page doing its own check (that is why the redesign lost it).', files: ['app/admin/layout.tsx', 'app/admin/staff/page.tsx'], diff: L('--- a/app/admin/layout.tsx', '+++ b/app/admin/layout.tsx', '@@ -1,6 +1,9 @@', '+import { requireRole } from \'@/lib/auth\'', ' export default async function AdminLayout({ children }) {', '+  await requireRole(\'owner\')', '   return <AdminShell>{children}</AdminShell>', ' }') },
    verification: { result: 'reproduced', retested_at: '2026-12-13T21:11:48-05:00', note: 'The original attack works again after the Dec 13 deploy.', evidence_ids: ['ev-141'] },
    transitions: [
      { from: 'new', to: 'suspected', at: '2026-12-12T15:05:00-05:00', actor: 'Worker: roles', reason: 'Admin links visible in page source.' },
      { from: 'suspected', to: 'confirmed', at: '2026-12-12T15:10:00-05:00', actor: 'Server check', reason: 'Captured response verified.' },
      { from: 'confirmed', to: 'repaired', at: '2026-12-12T15:50:00-05:00', actor: 'Repair agent', reason: 'Role check added to the page.' },
      { from: 'repaired', to: 'verified', at: '2026-12-12T16:05:10-05:00', actor: 'Independent re-test', reason: 'Refused with 403.' },
      { from: 'verified', to: 'regression', at: '2026-12-13T21:12:00-05:00', actor: 'Deploy watch', reason: 'Original attack works again.' },
    ],
  },
  {
    id: 'f-105', project_id: 'paws-and-shine', title: 'Search box may echo script into the page',
    severity: 'medium', lifecycle: 'suspected', class: 'Possible reflected XSS', area: 'data_access',
    asset: 'paws-and-shine-grooming.transovo.app', endpoint: 'GET /api/search?q=',
    plain: 'The search results page repeats what you typed. Some characters come back unescaped in one spot, which can be a script-injection problem. It is not proven: no script has run in a real browser yet.',
    impact: 'If proven, a crafted link could run code in a customer\u2019s browser.',
    how_found: 'A worker noticed the search term is echoed into the results heading.',
    found_at: '2026-12-14T06:15:00-05:00', updated_at: '2026-12-14T06:15:00-05:00',
    evidence: [
      { id: 'ev-151', kind: 'http_exchange', source: 'worker_tool', role: 'supporting', server_verified: false, captured_at: '2026-12-14T06:15:00-05:00', title: 'Worker note: angle brackets echoed in a data attribute', output: 'Seen in the HTML: data-q="<b>" (not yet tried in a browser).' },
    ],
    transitions: [ { from: 'new', to: 'suspected', at: '2026-12-14T06:15:00-05:00', actor: 'Worker: input handling', reason: 'Echo seen; needs browser proof.' } ],
  },
  {
    id: 'f-106', project_id: 'paws-and-shine', title: 'Test data page left public at /dev/seed',
    severity: 'low', lifecycle: 'confirmed', class: 'Leftover test endpoint', area: 'login',
    asset: 'paws-and-shine-grooming.transovo.app', endpoint: 'GET /dev/seed',
    plain: 'A page used during building to fill the app with sample data is still online. Opening it shows a button that adds fake bookings.',
    impact: 'Anyone could fill the calendar with fake bookings.',
    how_found: 'Found while mapping every page the app serves.',
    cvss: { score: 3.7, vector: 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:N/I:L/A:N' },
    found_at: '2026-12-14T05:05:00-05:00', updated_at: '2026-12-14T05:06:00-05:00',
    evidence: [ { id: 'ev-161', kind: 'http_exchange', source: 'proxy_capture', role: 'repro', server_verified: true, captured_at: '2026-12-14T05:05:20-05:00', title: 'Seed page served without signing in', method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/dev/seed', status: 200, request: L('GET /dev/seed HTTP/1.1'), response: L('HTTP/1.1 200 OK', 'Content-Type: text/html', '', '<button>Seed 50 sample bookings</button>'), quote: 'Seed 50 sample bookings' } ],
    repair: { status: 'proposed', summary: 'Remove the /dev routes from production builds.', files: ['app/dev/seed/page.tsx', 'next.config.mjs'], diff: L('--- a/app/dev/seed/page.tsx', '+++ /dev/null', '@@ -1,12 +0,0 @@', '-export default function SeedPage() {', '-  ...', '-}') },
    transitions: [ { from: 'new', to: 'suspected', at: '2026-12-14T05:05:00-05:00', actor: 'Worker: discovery', reason: 'Route found in build manifest.' }, { from: 'suspected', to: 'confirmed', at: '2026-12-14T05:05:30-05:00', actor: 'Server check', reason: 'Captured response verified.' } ],
  },
  {
    id: 'f-107', project_id: 'paws-and-shine', title: 'Framework version matched a known middleware bypass',
    severity: 'high', lifecycle: 'false_positive', class: 'Known framework advisory', area: 'login',
    asset: 'paws-and-shine-grooming.transovo.app', endpoint: 'GET /account (x-middleware-subrequest)',
    plain: 'A version banner looked like an older Next.js release with a known login bypass. We tried the actual bypass instead of trusting the version match, and it did not work.',
    impact: 'None. This is shown so you can see we do not report version matches as real problems.',
    how_found: 'Version fingerprint, then a real attempt of the published bypass.',
    found_at: '2026-12-14T05:10:00-05:00', updated_at: '2026-12-14T05:14:00-05:00',
    counterevidence: 'The bypass header was ignored: every attempt was redirected to /login (307). The installed release is patched.',
    evidence: [ { id: 'ev-172', kind: 'http_exchange', source: 'proxy_capture', role: 'counter', server_verified: true, captured_at: '2026-12-14T05:13:40-05:00', title: 'Bypass header ignored: redirect to sign-in', method: 'GET', url: 'https://paws-and-shine-grooming.transovo.app/account', status: 307, request: L('GET /account HTTP/1.1', 'x-middleware-subrequest: middleware:middleware:middleware:middleware:middleware'), response: L('HTTP/1.1 307 Temporary Redirect', 'Location: /login?next=/account'), quote: 'Location: /login' } ],
    transitions: [ { from: 'new', to: 'suspected', at: '2026-12-14T05:10:00-05:00', actor: 'Worker: fingerprint', reason: 'Version string match.' }, { from: 'suspected', to: 'false_positive', at: '2026-12-14T05:14:00-05:00', actor: 'Skeptic check', reason: 'Real attempt failed; counterevidence bound.' } ],
  },
  {
    id: 'f-901', project_id: 'transovo-ai', title: 'Some app pages may load before sign-in',
    severity: 'medium', lifecycle: 'suspected', class: 'Possible missing auth redirect', area: 'login',
    asset: 'transovo.ai', endpoint: 'GET /app/*',
    plain: 'Two app pages returned page markup to a signed-out visitor before redirecting. We are checking whether any customer data is in that markup.',
    impact: 'If data is present, a signed-out visitor could see parts of a customer page.',
    how_found: 'Signed-out crawl of every /app route.',
    found_at: '2026-12-14T08:21:00-05:00', updated_at: '2026-12-14T08:21:00-05:00',
    evidence: [ { id: 'ev-911', kind: 'http_exchange', source: 'proxy_capture', role: 'supporting', server_verified: false, captured_at: '2026-12-14T08:21:00-05:00', title: 'Signed-out request to /app/agent-lab/files returned 200 (verification pending)', method: 'GET', url: 'https://transovo.ai/app/agent-lab/files', status: 200, request: L('GET /app/agent-lab/files HTTP/1.1'), response: L('HTTP/1.1 200 OK', 'Content-Type: text/html', '', '<!DOCTYPE html>... (page shell, checking for data)') } ],
    transitions: [ { from: 'new', to: 'suspected', at: '2026-12-14T08:21:00-05:00', actor: 'Worker: sign-in', reason: '200 instead of redirect.' } ],
  },
]

export const DEMO_TIMELINE: Record<string, TimelineEvent[]> = {
  'paws-and-shine': [
    { id: 't1', at: '2026-12-14T05:00:00-05:00', kind: 'run_started', title: 'Assessment started', detail: 'Scope: paws-and-shine-grooming.transovo.app and its Supabase project. Budget $25, 4 hours.', cost_usd: 0 },
    { id: 't2', at: '2026-12-14T05:04:00-05:00', kind: 'discovered', title: 'Mapped the app', detail: '23 pages, 14 API routes, 6 database tables, 1 storage bucket, Stripe checkout.', cost_usd: 0.62 },
    { id: 't3', at: '2026-12-14T05:05:30-05:00', kind: 'confirmed', title: 'Confirmed: test data page left public', detail: 'Server verified the captured response.', finding_id: 'f-106', evidence_id: 'ev-161', cost_usd: 0.21 },
    { id: 't4', at: '2026-12-14T05:14:00-05:00', kind: 'false_positive', title: 'Ruled out: framework middleware bypass', detail: 'Version matched, real attempt failed. Counterevidence bound.', finding_id: 'f-107', evidence_id: 'ev-172', cost_usd: 0.48 },
    { id: 't5', at: '2026-12-14T05:16:00-05:00', kind: 'blocked', title: 'Blocked 37 requests outside the scope', detail: 'Google Fonts, analytics and a link to a partner site were dropped by the scope guard and logged.', cost_usd: 0 },
    { id: 't6', at: '2026-12-14T05:23:10-05:00', kind: 'confirmed', title: 'Confirmed: customers can open each other\u2019s bookings', detail: 'Two test accounts; captured response verified.', finding_id: 'f-101', evidence_id: 'ev-101', cost_usd: 1.34 },
    { id: 't7', at: '2026-12-14T05:30:00-05:00', kind: 'ruled_out', title: 'Ruled out 9 checks in sign-in', detail: 'Password limits, reset links, cookie flags, sign-up role field.', cost_usd: 0.97 },
    { id: 't8', at: '2026-12-14T05:41:40-05:00', kind: 'confirmed', title: 'Confirmed: appointments table open to the public key', detail: 'Captured response verified.', finding_id: 'f-102', evidence_id: 'ev-121', cost_usd: 0.88 },
    { id: 't9', at: '2026-12-14T06:02:20-05:00', kind: 'confirmed', title: 'Confirmed: deposit amount set by the browser', detail: 'Captured response verified; Stripe test checkout showed $0.01.', finding_id: 'f-103', evidence_id: 'ev-131', cost_usd: 1.12 },
    { id: 't10', at: '2026-12-14T06:12:00-05:00', kind: 'repair', title: 'Fix deployed for the booking access problem', detail: 'PR #7: owner check in the route plus a database policy.', finding_id: 'f-101', cost_usd: 1.9 },
    { id: 't11', at: '2026-12-14T06:15:00-05:00', kind: 'suspected', title: 'New lead: search box echo', detail: 'Not proven yet; queued for a real browser test.', finding_id: 'f-105', cost_usd: 0.35 },
    { id: 't12', at: '2026-12-14T06:28:30-05:00', kind: 'verified', title: 'Verified: booking fix holds', detail: 'Fresh attack refused 41 times.', finding_id: 'f-101', evidence_id: 'ev-103', cost_usd: 0.74 },
    { id: 't13', at: '2026-12-14T06:34:00-05:00', kind: 'tested', title: 'Booking flows still work after the fix', detail: '3 of 3 real flows passed in the browser.', finding_id: 'f-101', cost_usd: 0.66 },
    { id: 't14', at: '2026-12-14T06:39:00-05:00', kind: 'repair', title: 'Fix deployed for the appointments table', detail: 'PR #8: row-level security on. Re-test queued.', finding_id: 'f-102', cost_usd: 0.83 },
    { id: 't15', at: '2026-12-14T06:41:00-05:00', kind: 'run_finished', title: 'Assessment finished; monitoring on', detail: '41 checks, 5 proven problems, 1 open lead. $11.42 of $25 used, 2 h 14 min.', cost_usd: 0.32 },
  ],
  'transovo-ai': [
    { id: 'u1', at: '2026-12-14T08:05:00-05:00', kind: 'run_started', title: 'Assessment started', detail: 'Scope: transovo.ai. Budget $30, 5 hours.', cost_usd: 0 },
    { id: 'u2', at: '2026-12-14T08:12:00-05:00', kind: 'discovered', title: 'Mapped public pages and app routes', detail: '61 pages and 140 API routes found.', cost_usd: 1.4 },
    { id: 'u3', at: '2026-12-14T08:21:00-05:00', kind: 'suspected', title: 'Lead: app pages before sign-in', detail: 'Checking whether any data is in the markup.', finding_id: 'f-901', cost_usd: 0.9 },
  ],
}

export const DEMO_MONITORING: Record<string, Monitoring> = {
  'paws-and-shine': {
    enabled: true, status: 'watching', since: '2026-12-12T16:10:00-05:00',
    last_check_at: '2026-12-14T07:00:00-05:00', next_check_at: '2026-12-15T02:00:00-05:00',
    checks: [
      { name: 'Re-test on every deploy', schedule: 'Each deploy', last_result: 'alert', last_run_at: '2026-12-13T21:11:00-05:00', detail: 'Re-runs every past attack. Found the admin page problem again after the Dec 13 deploy.' },
      { name: 'Database row-level security drift', schedule: 'Nightly, 2:00 AM ET', last_result: 'alert', last_run_at: '2026-12-14T02:00:00-05:00', detail: 'New table staff_notes has no row-level security.' },
      { name: 'Canary login watch', schedule: 'Always on', last_result: 'pass', last_run_at: '2026-12-14T07:00:00-05:00', detail: 'A bait account that no real person uses. Any sign-in attempt raises an alert. No attempts so far.' },
      { name: 'Dependency advisories', schedule: 'Daily, 6:00 AM ET', last_result: 'pass', last_run_at: '2026-12-14T06:00:00-05:00', detail: '0 new high or critical advisories.' },
      { name: 'Full re-assessment', schedule: 'Weekly, Sunday 3:00 AM ET', last_result: 'pass', last_run_at: '2026-12-14T05:00:00-05:00', detail: 'Last full run finished Dec 14, 6:41 AM ET.' },
    ],
    alerts: [
      { id: 'a1', at: '2026-12-13T21:12:00-05:00', kind: 'regression', title: 'Admin page problem came back', detail: 'The Dec 13 redesign removed the role check on /admin/staff.', finding_id: 'f-104', acknowledged: false },
      { id: 'a2', at: '2026-12-14T02:00:00-05:00', kind: 'drift', title: 'New table without row-level security', detail: 'staff_notes was created on Dec 13 with row-level security off. A check is scheduled.', acknowledged: false },
      { id: 'a3', at: '2026-12-14T06:02:20-05:00', kind: 'new_finding', title: 'New proven problem: deposit amount', detail: 'A fix is ready for your approval.', finding_id: 'f-103', acknowledged: true },
    ],
  },
  'transovo-ai': {
    enabled: false, status: 'off', since: null, last_check_at: null, next_check_at: null,
    checks: [
      { name: 'Re-test on every deploy', schedule: 'Starts after the first full assessment', last_result: 'paused', last_run_at: null, detail: 'Monitoring turns on when the first assessment finishes.' },
    ],
    alerts: [],
  },
}
