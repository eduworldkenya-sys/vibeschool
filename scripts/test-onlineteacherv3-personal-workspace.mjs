import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const root = new URL('..', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

test('Personal Workspace binds into the approved HTML without adding scripts', () => {
  const html = read('app/onlineteacherv3/VibeSchool-Pro-Universal.html')
  const binding = read('lib/onlineteacherv3/personal-shell-binding.js')
  const source = read('lib/onlineteacherv3/personal-shell-source.ts')
  const route = read('app/onlineteacherv3/route.ts')
  const anchor = "if(location.hash==='#companion')uOpen('companion');"
  assert.equal(html.split(anchor).length, 2)
  assert.match(source, /personal-shell-binding\.js/)
  assert.match(route, /bindV3PersonalShell\(bindV3DiscoveryShell/)
  const bound = html.replace(anchor, () => binding + '\n;\n' + anchor)
  const scripts = value => [...value.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1])
  assert.equal(scripts(bound).length, scripts(html).length)
  for (const script of scripts(bound)) new vm.Script(script)
  assert.doesNotMatch(binding, /demo|localStorage|sample/i)
  assert.match(binding, /v3PersonalSyncOwner/)
  assert.match(binding, /owner!==v3PersonalSyncOwner\(\)/)
  assert.match(read('lib/onlineteacherv3/discovery-shell-binding.js'), /hub-savepub:/)
})

test('Personal Workspace API uses the universal account and canonical saved and reading authorities', () => {
  const api = read('app/api/onlineteacherv3/personal/route.ts')
  assert.match(api, /readV3Account\(client\)/)
  assert.match(api, /get_saved_publications/)
  assert.match(api, /rpcItems\(saved\.data\)/)
  assert.match(api, /toggle_saved_publication/)
  assert.match(api, /vibe_saved_items/)
  assert.match(api, /get_continue_reading/)
  assert.match(api, /get_v3_personal_reading_history/)
  assert.match(api, /readingHistory: historyValue\.items/)
  assert.match(api, /record_reading_progress/)
  assert.match(api, /get_continue_reading/)
  assert.match(read('lib/onlineteacherv3/personal-shell-binding.js'), /Continue reading/)
  assert.match(read('lib/onlineteacherv3/personal-shell-binding.js'), /current_chapter_id/)
  assert.match(read('lib/onlineteacherv3/personal-shell-binding.js'), /historyPage=function\(\)/)
  assert.match(read('lib/onlineteacherv3/personal-shell-binding.js'), /readingStats/)
  assert.match(api, /\.eq\('user_id', account\.id\)/)
  assert.match(api, /\.eq\('id', account\.id\)/)
  assert.match(api, /Cache-Control': 'private, no-store'/)
  assert.doesNotMatch(api, /service_role|school learner|localStorage/i)
})

test('reading history RPC uses the caller-owned canonical session ledger and accurate 30-day aggregates', () => {
  const migration = read('supabase/migrations/20261202133000_v3_personal_reading_history.sql')
  const types = read('lib/database.types.ts')
  assert.match(migration, /security invoker/i)
  assert.match(migration, /auth\.uid\(\)/)
  assert.match(migration, /from public\.vibe_reading_sessions r/)
  assert.match(migration, /where r\.viewer_id = v_viewer/)
  assert.match(migration, /active_seconds_30d/)
  assert.match(migration, /last_visited/)
  assert.match(migration, /revoke all .* from public, anon/i)
  assert.match(types, /get_v3_personal_reading_history: \{ Args: \{ limit_input\?: number \}; Returns: Json \}/)
  assert.doesNotMatch(migration, /service_role|student_id|school learner/i)
})

test('preferences migration is additive and does not overwrite notification preferences', () => {
  const migration = read('supabase/migrations/20261202123000_onlineteacherv3_account_preferences.sql')
  const types = read('lib/database.types.ts')
  assert.match(migration, /add column if not exists account_preferences jsonb not null default '\{\}'::jsonb/i)
  assert.match(migration, /grant update \(account_preferences\) on table public\.profiles to authenticated/i)
  assert.doesNotMatch(migration, /notification_prefs\s*=/i)
  assert.match(types, /account_preferences\?: Json/)
})
