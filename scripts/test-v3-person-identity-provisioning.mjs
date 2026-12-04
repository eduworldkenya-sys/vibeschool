import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const migration = readFileSync('supabase/migrations/20261202110000_v3_person_identity_provisioning.sql', 'utf8')
const identityFoundation = readFileSync('supabase/migrations/20261123090000_unified_identity_foundation.sql', 'utf8')
const account = readFileSync('app/onlineteacherv3/account.ts', 'utf8')
const authProfile = readFileSync('supabase/migrations/20261112091500_auth_new_user_role_integrity.sql', 'utf8')

test('identity provisioning extends the canonical registry without inventing usernames or roles', () => {
  assert.match(migration, /create or replace function public\.vs_provision_person_identity\(p_user_id uuid\)/i)
  assert.match(migration, /insert into public\.vs_identities\(auth_user_id, kind\)[\s\S]*?values \(p_user_id, 'person'\)[\s\S]*?on conflict \(auth_user_id\) do nothing/i)
  assert.match(migration, /grant execute on function public\.vs_provision_person_identity\(uuid\) to postgres, service_role/i)
  assert.match(identityFoundation, /auth_user_id uuid unique references auth\.users\(id\)/i)
  assert.doesNotMatch(migration, /insert into public\.vs_identities\s*\([^)]*username/i)
  assert.doesNotMatch(migration, /update public\.profiles\s+set\s+(role|account_status|is_anonymized)/i)
  assert.doesNotMatch(migration, /vs_identity_roles|role\s*:=/i)
})

test('existing backfill is limited to active, confirmed, non-anonymized Google accounts', () => {
  assert.match(migration, /u\.email_confirmed_at is not null/i)
  assert.match(migration, /p\.account_status::text = 'active'/i)
  assert.match(migration, /not coalesce\(p\.is_anonymized, false\)/i)
  assert.match(migration, /u\.raw_app_meta_data->>'provider' = 'google'/i)
  assert.match(migration, /ai\.provider = 'google'[\s\S]*?email_verified/i)
  assert.match(migration, /perform public\.vs_provision_person_identity\(v_user_id\)/i)
})

test('new auth users provision a person identity in the existing trigger lifecycle', () => {
  assert.match(authProfile, /create or replace function public\.handle_new_user\(\)/i)
  assert.match(migration, /create or replace function public\.handle_new_user\(\)[\s\S]*?insert into public\.profiles[\s\S]*?perform public\.vs_provision_person_identity\(new\.id\)/i)
  assert.match(migration, /revoke all on function public\.handle_new_user\(\) from public, anon, authenticated/i)
  assert.match(migration, /grant execute on function public\.handle_new_user\(\) to postgres, service_role/i)
})

test('authenticated repair is self-scoped and preserves account-status and anonymization gates', () => {
  const block = migration.slice(migration.indexOf('create or replace function public.vs_ensure_my_person_identity'), migration.indexOf('create or replace function public.vs_claim_my_username'))
  assert.match(block, /v_user_id uuid := auth\.uid\(\)/i)
  assert.match(block, /public\.get_my_auth_access_state\(\)/i)
  assert.match(block, /account_status' is distinct from 'active'/i)
  assert.match(block, /is_anonymized' is distinct from 'false'/i)
  assert.match(block, /revoke all on function public\.vs_ensure_my_person_identity\(\) from public, anon/i)
  assert.match(block, /grant execute on function public\.vs_ensure_my_person_identity\(\) to authenticated/i)
  assert.match(account, /rpc\('vs_ensure_my_person_identity'\)/)
  assert.match(account, /identity_setup_unavailable/)
})

test('username claiming reuses the provisioner and keeps canonical uniqueness rules', () => {
  const block = migration.slice(migration.indexOf('create or replace function public.vs_claim_my_username'), migration.indexOf('-- Supabase\'s auth.users trigger'))
  assert.match(block, /pg_advisory_xact_lock\(hashtext\(v_username\)::bigint\)/)
  assert.match(block, /vs_username_reservations where username=v_username/i)
  assert.match(block, /public\.vs_provision_person_identity\(v_uid\)/i)
  assert.match(block, /update public\.vs_identities set username=v_username/)
  assert.match(block, /exception when unique_violation[\s\S]*?Username unavailable/i)
})
