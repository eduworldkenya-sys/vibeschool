import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync('supabase/migrations/20261201202239_vibezone_opportunities.sql', 'utf8')
const eligibilityMigration = readFileSync('supabase/migrations/20261202225140_v3_provider_independent_opportunity_identity.sql', 'utf8')
const route = readFileSync('app/api/onlineteacherv3/opportunities/route.ts', 'utf8')
const html = readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html', 'utf8')

test('one VibeZone table supports only the five approved listing kinds', () => {
  assert.equal((migration.match(/create table if not exists public\.vibezone_opportunities/g) || []).length, 1)
  assert.match(migration, /'job','project','service','internship','consultation'/)
  assert.match(migration, /owner_id uuid not null references public\.profiles\(id\)/)
  assert.doesNotMatch(migration, /price|currency|commission|payment/i)
  const table = migration.slice(migration.indexOf('create table if not exists public.vibezone_opportunities'), migration.indexOf('create index if not exists vibezone_opportunities_discovery_idx'))
  assert.doesNotMatch(table, /school_id|class_id|location/)
})

test('database gates private rows by owner and exposes published rows through a safe projection', () => {
  assert.match(migration, /alter table public\.vibezone_opportunities enable row level security/)
  assert.match(migration, /status = 'published' or owner_id = auth\.uid\(\)/)
  assert.match(migration, /-- authorization-test: public\.vibezone_opportunities/)
  assert.match(migration, /revoke all on public\.vibezone_opportunities from public, anon, authenticated/)
  assert.match(migration, /vibezone_list_opportunities[\s\S]*?owner_username text[\s\S]*?is_owner boolean/)
  assert.doesNotMatch(migration, /returns table \([\s\S]{0,250}owner_id uuid/)
  assert.match(migration, /private\.vibezone_v3_account_active/)
  assert.match(eligibilityMigration, /auth\.users[\s\S]*?email_confirmed_at is not null/)
  assert.doesNotMatch(eligibilityMigration, /auth\.identities|provider\s*=/)
})

test('public opportunity text rejects direct contact details and precise coordinates', () => {
  assert.ok((migration.match(/Remove email, phone, or precise coordinates before publishing/g) || []).length >= 3)
  assert.match(migration, /\[A-Z0-9\._%\+-\]\+@\[A-Z0-9\.-\]\+/)
  assert.match(migration, /precise coordinates/)
  assert.doesNotMatch(migration, /professional_location|location text/i)
})

test('save records extend canonical workspace with owner isolation and idempotent set semantics', () => {
  assert.match(migration, /vibezone_opportunity_save/)
  assert.match(migration, /public\.vibe_workspace_items/)
  assert.match(migration, /vibezone_set_opportunity_saved\(p_opportunity_id uuid, p_saved boolean\)/)
  assert.match(migration, /viewer_id=v_user/)
  assert.match(migration, /vibezone_list_saved_opportunities/)
  assert.doesNotMatch(migration, /create table if not exists public\.[a-z_]*saved_opportunit/)
})

test('publishing and closing require explicit confirmation and retry-safe ownership checks', () => {
  assert.match(migration, /p_publish boolean default false, p_confirmed boolean default false/)
  assert.match(migration, /if coalesce\(p_publish,false\) and not coalesce\(p_confirmed,false\)/)
  assert.match(migration, /if not coalesce\(p_confirmed,false\) then raise exception 'Closing confirmation required'/)
  assert.match(migration, /p_expected_owner_id is distinct from v_user/)
  assert.match(migration, /if v_status = 'published' then return true/)
  assert.match(migration, /if v_status = 'closed' then return true/)
})

test('VibeChat opportunity requests use canonical contact records and retain safety limits', () => {
  assert.match(migration, /public\.vibechat_open_or_request_contact\('@'\|\|v_username\)/)
  assert.match(migration, /public\.vibechat_contact_requests/)
  assert.match(migration, /private\.vibechat_adult_discovery\(v_user\)/)
  assert.match(migration, /private\.vibechat_pair_blocked\(v_user,p\.id\)/)
  assert.match(migration, /Daily contact request limit reached/)
  assert.match(migration, /r\.created_at>now\(\)-interval '24 hours'/)
})

test('API authenticates V3 mutations, binds them to the signed-in account, and never fakes backend success', () => {
  assert.match(route, /readV3Account\(client\)/)
  assert.match(route, /body\.expectedId !== account\.id/)
  assert.match(route, /origin.*req\.nextUrl\.origin/)
  assert.match(route, /vibezone_create_opportunity/)
  assert.match(route, /vibezone_update_opportunity/)
  assert.match(route, /vibezone_set_opportunity_saved/)
  assert.match(route, /vibezone_close_opportunity/)
  assert.match(route, /vibezone_contact_opportunity/)
  assert.match(route, /if \(error \|\| data !== true\)/)
})

test('approved UI uses backend records and adds the authorized actions inside existing dialogs', () => {
  assert.doesNotMatch(html, /opps=read\('opportunities-v1'/)
  assert.match(html, /api\/onlineteacherv3\/opportunities/)
  assert.match(html, /function opportunityActions\(x\)/)
  assert.match(html, /universal:opp-edit:/)
  assert.match(html, /universal:opp-close-confirm:/)
  assert.match(html, /universal:opp-save:/)
  assert.match(html, /universal:opp-contact-confirm:/)
  assert.match(html, /Publish opportunity\?/)
  assert.match(html, /Close opportunity\?/)
  assert.match(html, /Continue to VibeChat/)
  assert.match(html, /vibechat\?from=online-teacher&thread=vc:/)
  assert.match(html, /savedOpportunitySection\(\)/)
  assert.doesNotMatch(html, /opportunities-v1/)
})

test('Explore opportunities renders only canonical API data with loading, empty, error and retry states', () => {
  const page = html.slice(html.indexOf('function opportunityPage()'), html.indexOf('function opportunityDialog'))
  const refresh = html.slice(html.indexOf('async function refreshOpportunities()'), html.indexOf('async function refreshSavedOpportunities'))
  assert.doesNotMatch(html, /oppSamples/)
  assert.match(page, /opps\.filter\(searchMatch\)/)
  assert.match(page, /Loading opportunities/)
  assert.match(page, /No opportunities yet/)
  assert.match(page, /Opportunities unavailable/)
  assert.match(page, /universal:opportunities/)
  assert.match(html, /case'opportunities':zoneTab='Opportunities';oppsError=''/)
  assert.match(refresh, /oppsError/)
  assert.match(refresh, /renderProduct\(\)/)
})
