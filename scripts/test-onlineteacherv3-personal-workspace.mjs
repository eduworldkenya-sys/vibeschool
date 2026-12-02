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
  assert.match(api, /record_reading_progress/)
  assert.match(api, /get_continue_reading/)
  assert.match(read('lib/onlineteacherv3/personal-shell-binding.js'), /Continue reading/)
  assert.match(read('lib/onlineteacherv3/personal-shell-binding.js'), /current_chapter_id/)
  assert.match(api, /\.eq\('user_id', account\.id\)/)
  assert.match(api, /\.eq\('id', account\.id\)/)
  assert.match(api, /Cache-Control': 'private, no-store'/)
  assert.doesNotMatch(api, /service_role|school learner|localStorage/i)
})

test('reading history and personal resources remain scoped to the authenticated profile', () => {
  const api = read('app/api/onlineteacherv3/personal/route.ts')
  const binding = read('lib/onlineteacherv3/personal-shell-binding.js')
  assert.match(api, /from\('vibe_reading_sessions'\)[\s\S]*?\.eq\('viewer_id', account\.id\)/)
  assert.match(api, /from\('learning_resources'\)[\s\S]*?\.eq\('created_by', account\.id\)/)
  assert.match(api, /\.eq\('status', 'published'\)/)
  assert.match(api, /new Map<string, PublicationMetadata>\([\s\S]*?\): \[string, PublicationMetadata\]/)
  assert.match(api, /new Map<string, ChapterMetadata>\([\s\S]*?\): \[string, ChapterMetadata\]/)
  assert.match(api, /activity: readingActivity, resources: resources\.data \?\? \[\]/)
  assert.match(binding, /historyPage=function\(\)[\s\S]*?v3PersonalWorkspace\?\.activity/)
  assert.match(binding, /function v3PersonalResourcesPage\(\)[\s\S]*?v3PersonalWorkspace\?\.resources/)
  assert.match(binding, /route==='resources'\?v3PersonalResourcesPage\(\)/)
  assert.match(binding, /Uploaded studio files and file management are still being connected/)
  assert.doesNotMatch(api, /\.eq\('student_id'|learner_id|students\.id|service_role/)
  assert.doesNotMatch(binding, /records\.map/)
})

test('preferences migration is additive and does not overwrite notification preferences', () => {
  const migration = read('supabase/migrations/20261202123000_onlineteacherv3_account_preferences.sql')
  const types = read('lib/database.types.ts')
  assert.match(migration, /add column if not exists account_preferences jsonb not null default '\{\}'::jsonb/i)
  assert.match(migration, /grant update \(account_preferences\) on table public\.profiles to authenticated/i)
  assert.doesNotMatch(migration, /notification_prefs\s*=/i)
  assert.match(types, /account_preferences\?: Json/)
})
