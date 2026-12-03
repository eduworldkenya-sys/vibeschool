import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const migration = readFileSync('supabase/migrations/20261201202239_vibezone_opportunities.sql', 'utf8')
const eligibilityMigration = readFileSync('supabase/migrations/20261202225140_v3_provider_independent_opportunity_identity.sql', 'utf8')
const accountMigration = readFileSync('supabase/migrations/20261202110000_v3_person_identity_provisioning.sql', 'utf8')
const account = readFileSync('app/onlineteacherv3/account.ts', 'utf8')
const api = readFileSync('app/api/onlineteacherv3/opportunities/route.ts', 'utf8')
const html = readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html', 'utf8')

test('all opportunity mutations retain the canonical active person identity and owner gate', () => {
  for (const name of ['vibezone_create_opportunity','vibezone_update_opportunity','vibezone_publish_opportunity','vibezone_close_opportunity','vibezone_set_opportunity_saved','vibezone_list_saved_opportunities','vibezone_contact_opportunity']) {
    const at = migration.indexOf(`function public.${name}`)
    assert.notEqual(at, -1, `missing ${name}`)
    const next = migration.indexOf('create or replace function public.', at + 20)
    const body = migration.slice(at, next < 0 ? migration.length : next)
    assert.match(body, /private\.vibezone_v3_account_active\(v_user\)/, `${name} must keep the canonical account check`)
  }
  assert.match(migration, /p_expected_owner_id is distinct from v_user/)
  assert.match(migration, /select username into v_username from public\.vs_identities/i)
  assert.match(migration, /canonical username is required to publish/i)
  assert.match(migration, /grant execute on function public\.vibezone_create_opportunity[\s\S]*?to authenticated/i)
  assert.match(migration, /revoke all on function public\.vibezone_create_opportunity[\s\S]*?from public, anon/i)
})

test('V3 account verification repairs only its authenticated account before protected APIs run', () => {
  assert.match(account, /user\.email_confirmed_at/)
  assert.doesNotMatch(account, /identity\.provider|access\.role/)
  assert.match(eligibilityMigration, /p_user_id = auth\.uid\(\)/)
  assert.match(eligibilityMigration, /u\.email_confirmed_at is not null/)
  assert.match(eligibilityMigration, /i\.kind = 'person'/)
  assert.match(eligibilityMigration, /p\.is_anonymized is false/)
  assert.doesNotMatch(eligibilityMigration, /auth\.identities|p\.role|provider\s*=/)
  assert.match(account, /access\.account_status !== 'active'/)
  assert.match(account, /rpc\('vs_ensure_my_person_identity'\)/)
  assert.match(api, /readV3Account\(client\)/)
})

test('publishing without a username returns a truthful recovery state', () => {
  assert.match(api, /username_required/)
  assert.match(api, /Choose a unique username in Your account before publishing/)
  assert.match(html, /function opportunityUsernameDialog\(\)/)
  assert.match(html, /async function claimOpportunityUsername\(\)/)
  assert.match(html, /api\/onlineteacherv3\/account/)
  assert.match(html, /universal:opp-claim-username/)
  assert.match(html, /opportunityPublishConfirmation\(\)/)
})

test('identity service failures include useful page-level recovery and retry', () => {
  assert.match(api, /identity_setup_unavailable/)
  assert.match(api, /Refresh this page; if it still fails, sign out and sign in again/)
  assert.match(api, /isCanonicalIdentityFailure\(error\)/)
  assert.match(api, /Active VibeSchool \(\?:Google \)\?account required\|canonical person identity/)
  assert.match(html, /Opportunities unavailable',\`\$\{E\(oppsError\)\}/)
  assert.match(html, /Try again/)
  assert.match(accountMigration, /create or replace function public\.vs_ensure_my_person_identity\(\)/)
})

test('existing opportunity lifecycle actions stay wired to server mutations', () => {
  for (const action of ['vibezone_create_opportunity','vibezone_update_opportunity','vibezone_set_opportunity_saved','vibezone_close_opportunity']) assert.ok(api.includes(action))
  for (const action of ['universal:opp-confirm-publish','universal:opp-confirm-update','universal:opp-save:','universal:opp-confirm-close:']) assert.ok(html.includes(action))
  assert.match(api, /body\.expectedId !== account\.id/)
  assert.match(api, /req\.headers\.get\('origin'\) !== req\.nextUrl\.origin/)
})
