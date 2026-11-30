import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url),'utf8')
const sql = read('supabase/migrations/20261123071500_vibechat_contact_discovery_typing.sql')
const contacts = read('components/vibechat/VibeChatContacts.tsx')
const searchUI = read('components/vibechat/VibeChatUsernameSearch.tsx')
const searchSQL = read('supabase/migrations/20261124075100_vibechat_username_search.sql')
const typing = read('components/vibechat/useVibeChatTyping.ts')
const ui = read('components/vibechat/VibeChat.tsx')

function sqlSection(input, start, end) {
  const at=input.indexOf(start)
  assert.ok(at>=0, 'Missing SQL section: '+start)
  const stop=input.indexOf(end,at+start.length)
  assert.ok(stop>at, 'Missing SQL section terminator: '+end)
  return input.slice(at,stop)
}

function contactAllowed(input) {
  return sqlSection(input,'create or replace function private.vibechat_contact_allowed(', 'revoke all on function private.vibechat_contact_allowed(')
}

function typingAuthority(input) {
  return sqlSection(input,'create or replace function private.vibechat_can_use_typing_topic(', 'revoke all on function private.vibechat_can_use_typing_topic(')
}

function senderIntegrity(input) {
  const policy=sqlSection(input,'create policy vibechat_member_sender_integrity on public.vc_messages','-- Production inspection')
  assert.match(policy,/as restrictive for insert to authenticated/)
  assert.match(policy,/with check \(sender_id=auth\.uid\(\) and exists \(/)
  assert.match(policy,/member\.thread_id=vc_messages\.thread_id/)
  assert.match(policy,/member\.profile_id=auth\.uid\(\) and member\.left_at is null/)
  assert.match(policy,/not private\.vibechat_room_blocked\('vc',vc_messages\.thread_id\)/)
}

function checkSecurity(input) {
  assert.match(input,/alter table public\.vibechat_contact_requests enable row level security/i)
  assert.match(input,/revoke all on public\.vibechat_contact_requests from public, anon, authenticated/i)
  assert.match(contactAllowed(input),/sender\.role in \('teacher','parent','admin'\)/i)
  assert.match(contactAllowed(input),/target\.role in \('teacher','admin'\)/i)
  assert.match(input,/vt\.status = 'published'/i)
  assert.match(input,/first_member\.school_id/i)
  assert.match(input,/second_member\.school_id/i)
  assert.match(input,/if not private\.vibechat_contact_allowed\(v_sender, v_recipient\)/i)
  assert.match(input,/r\.recipient_id=v_user for update/i)
  assert.match(input,/auth\.uid\(\) is null/i)
  assert.match(input,/count\(\*\)[\s\S]*?interval '24 hours'\) >= 5/i)
  assert.match(input,/create policy vibechat_typing_receive on realtime\.messages for select to authenticated/i)
  assert.match(input,/create policy vibechat_typing_send on realtime\.messages for insert to authenticated/i)
  assert.match(input,/private\.vibechat_can_use_typing_topic\(realtime\.topic\(\)\)/i)
  assert.match(input,/public\.vibetutor_private_access\(v_id\)/i)
  assert.match(typingAuthority(input),/p\.thread_id=v_id and p\.profile_id=auth\.uid\(\) and p\.left_at is null/i)
}

test('contact discovery is a server-gated exact username lookup, never a child directory',()=>{
  checkSecurity(sql)
  assert.match(sql,/lower\(p\.vc_id\) = v_handle/)
  assert.match(sql,/v_handle !~ '\^@/)
  assert.doesNotMatch(sql,/grant select on public\.vibechat_contact_requests to authenticated/i)
})
test('the authorization contract actually fails if adult-only or membership gates are removed',()=>{
  assert.throws(()=>checkSecurity(sql.replace("target.role in ('teacher','admin')","target.role in ('teacher','admin','student')")))
  const authority=typingAuthority(sql)
  const mutant=authority.replace('p.left_at is null','p.left_at is not null')
  assert.notEqual(mutant,authority)
  assert.throws(()=>checkSecurity(sql.replace(authority,mutant)))
})
test('only an accepted request creates a new thread and both participants',()=>{
  assert.match(sql,/if not coalesce\(p_accept, false\) then/)
  assert.match(sql,/insert into public\.vc_threads/)
  assert.match(sql,/insert into public\.vc_participants/)
  assert.match(sql,/on conflict do nothing returning id into v_request/i)
  assert.match(sql,/vibechat_contact_pair_once/i)
})
test('typing broadcasts are ephemeral, private, throttled, and clear on stop',()=>{
  assert.match(typing,/private: true/)
  assert.match(typing,/event: 'typing'/)
  assert.match(typing,/now - lastActiveRef\.current >= 1800/)
  assert.match(typing,/setTimeout\(\(\) => \{ if \(alive\) setTypingKey\(null\) \}, 3800\)/)
  assert.match(typing,/publish\(false\)/)
  assert.doesNotMatch(typing,/body:|messageText:|text:/)
  assert.match(ui,/otherTyping \? 'Typing…'/)
  assert.match(ui,/aria-live="polite"/)
  assert.match(ui,/onBlur=\{\(\)=>sendTyping\(false\)\}/)
})
test('VibeChat contacts use only scoped RPCs and never expose phone numbers',()=>{
  assert.match(searchUI,/vibechat_search_handles/)
  assert.match(searchUI,/vibechat_open_or_request_contact/)
  assert.match(contacts,/vibechat_respond_contact/)
  assert.match(contacts,/vibechat_my_handle/)
  assert.match(searchSQL,/actor\.role in \('teacher','parent','admin'\)/)
  assert.doesNotMatch(contacts,/\.from\('profiles'\)|\.select\('phone'|\.select\('email'/i)
  assert.match(ui,/tab==='contacts'/)
})

test('parent-child messaging only admits linked guardians and assigned teachers', () => {
  assert.match(sql,/create or replace function public\.parent_start_child_thread\(/)
  assert.match(sql,/link\.parent_id=v_parent and link\.student_id=p_student_id/)
  assert.match(sql,/assignment\.teacher_id=p_staff_id/)
  assert.match(sql,/teacher\.role='teacher'/)
  assert.match(sql,/learner\.deleted_at is null/)
  assert.match(sql,/guardian\.account_status::text='active'/)
  assert.match(sql,/teacher\.account_status::text='active'/)
  assert.match(sql,/sm\.profile_id=p_staff_id and sm\.school_id=cl\.school_id/)
  assert.match(sql,/pg_advisory_xact_lock/)
  assert.match(sql,/thread\.student_id=p_student_id/)
  assert.match(sql,/insert into public\.vc_participants/)
  assert.match(sql,/revoke all on function public\.parent_start_child_thread/)
  assert.doesNotMatch(sql,/grant all on .*?vc_threads to authenticated/i)
})

test('message insert never permits spoofed senders or departed participants', () => {
  senderIntegrity(sql)
  const policy=sqlSection(sql,'create policy vibechat_member_sender_integrity on public.vc_messages','-- Production inspection')
  for(const [from,to] of [
    ['sender_id=auth.uid()','sender_id is not null'],
    ['member.left_at is null','member.left_at is not null'],
    ['member.profile_id=auth.uid()','member.profile_id is not null'],
    ["not private.vibechat_room_blocked('vc',vc_messages.thread_id)",'true'],
  ]) {
    const mutant=policy.replace(from,to)
    assert.notEqual(mutant,policy)
    assert.throws(()=>senderIntegrity(sql.replace(policy,mutant)))
  }
})

test('revocation of child scope removes the right to read or type in that thread', () => {
  assert.match(sql,/create or replace function private\.vc_user_is_thread_participant\(/)
  assert.match(sql,/membership\.left_at is null/)
  assert.match(sql,/link\.parent_id=auth\.uid\(\) and link\.student_id=thread\.student_id/)
  assert.match(sql,/assignment\.teacher_id=auth\.uid\(\)/)
  assert.match(sql,/create policy vibechat_child_message_read_integrity on public\.vc_messages/)
  assert.match(sql,/as restrictive for select to authenticated/)
  assert.match(sql,/thread\.student_id is null/)
  assert.match(sql,/private\.vc_user_is_thread_participant\(thread\.id\)/)
});

test('clients cannot restore departed participants or tamper with thread scope', () => {
  assert.match(sql,/revoke update on public\.vc_participants from anon,authenticated/)
  assert.match(sql,/grant update\(last_read_at\) on public\.vc_participants to authenticated/)
  assert.match(sql,/revoke update on public\.vc_threads from anon,authenticated/)
  assert.match(sql,/grant update\(last_message_at,last_message_preview,updated_at\)/)
  assert.match(sql,/revoke update on public\.vc_messages from authenticated/)
  assert.match(sql,/grant update\(deleted_at\) on public\.vc_messages to authenticated/)
})

test('blocks and abuse reports use owner-scoped RPCs and preserve tuition authorization',()=>{
  assert.match(sql,/create table if not exists public\.vibechat_blocks/)
  assert.match(sql,/alter table public\.vibechat_blocks enable row level security/)
  assert.match(sql,/revoke all on public\.vibechat_blocks from public,anon,authenticated/)
  assert.match(sql,/create table if not exists public\.vibechat_reports/)
  assert.match(sql,/alter table public\.vibechat_reports enable row level security/)
  assert.match(sql,/revoke all on public\.vibechat_reports from public,anon,authenticated/)
  assert.match(sql,/public\.vibechat_block_thread\(/)
  assert.match(sql,/public\.vibechat_report_thread\(/)
  assert.match(sql,/public\.vibechat_thread_safety\(/)
  assert.match(sql,/private\.vibechat_room_peer\(p_kind,p_room\)/)
  assert.match(sql,/public\.vibetutor_private_access\(p_room\)/)
  assert.match(sql,/private\.vibechat_room_blocked\('tuition',p_invitation\)/)
  assert.match(sql,/private\.vibechat_room_blocked\('vc',vc_messages\.thread_id\)/)
  assert.match(sql,/private\.vibechat_room_blocked\('vc',t\.id\)/)
  assert.match(sql,/private\.vibechat_room_blocked\('tuition',v_id\)/)
  assert.match(sql,/select count\(\*\) from public\.vibechat_reports/)
  assert.match(searchUI,/vibechat_open_or_request_contact/)
  assert.match(ui,/vibechat_block_thread/)
  assert.match(ui,/vibechat_report_thread/)
  assert.match(ui,/disabled=\{!safety\|\|safety\.blocked\} sending=\{sending\}/)
  const composer=read('components/vibechat/VibeChatComposer.tsx')
  assert.match(composer,/disabled=\{disabled\|\|sending\|\|!body\.trim\(\)\}/)
  assert.match(ui,/if \(!selected \|\| !uid \|\| !safety \|\| safety\.blocked \|\| sending/)
  assert.doesNotMatch(sql,/grant (?:select|insert|update|delete) on public\.vibechat_blocks to authenticated/i)
});

test('username suggestions preserve adult eligibility and bounded disclosure',()=>{
  assert.match(searchSQL,/auth\.uid\(\)/)
  assert.match(searchSQL,/actor\.role in \('teacher','parent','admin'\)/)
  assert.match(searchSQL,/p\.role in \('teacher','admin'\)/)
  assert.match(searchSQL,/private\.vibechat_contact_allowed\(v_user,p\.id\)/)
  assert.match(searchSQL,/p\.account_status::text='active'/)
  assert.match(searchSQL,/limit 8;/)
  assert.match(searchSQL,/revoke all on function public\.vibechat_search_handles\(text\) from public,anon,authenticated/)
  assert.match(searchUI,/clearTimeout\(timer\)/)
  assert.match(searchUI,/if \(!cancelled\)/)
  assert.match(ui,/VibeChatUsernameSearch query=\{search\}/)
  assert.match(contacts,/VibeChatUsernameSearch query=\{lookupText\}/)
  assert.doesNotMatch(searchUI,/\.from\('profiles'\)/)
})

test('one-action chat retains existing authorization and new-contact consent',()=>{
  assert.match(searchSQL,/private\.vibechat_pair_blocked\(v_user,v_target\)/)
  assert.match(searchSQL,/private\.vc_user_is_thread_participant\(t.id\)/)
  assert.match(searchSQL,/v_request:=public\.vibechat_request_contact\(p_handle\)/)
  assert.match(searchSQL,/r\.status='accepted'/)
  assert.match(searchSQL,/gp\.is_public=true/)
  assert.match(ui,/chat\.handle/)
})

test('realtime inbox is scoped and receipts acknowledge real incoming messages',()=>{
  const migration=read('supabase/migrations/20261124235100_vibechat_realtime_receipts.sql')
  const updates=read('components/vibechat/useVibeChatInboxUpdates.ts')
  assert.match(migration,/p_topic='vibechat-inbox:'\|\|auth\.uid\(\)::text/)
  assert.match(migration,/realtime\.send\(jsonb_build_object\('invalidate',true\)/)
  assert.match(migration,/m\.id=p_message and m\.sender_id=v_peer/)
  assert.match(migration,/private\.vibechat_room_peer\(p_kind,p_room\)/)
  assert.match(migration,/private\.vibechat_pair_blocked\(v_user,v_peer\)/)
  assert.match(migration,/vibechat_direct_read_integrity/)
  assert.match(migration,/vibechat_direct_write_integrity/)
  assert.match(migration,/greatest\(vibechat_receipts\.read_at,excluded\.read_at\)/)
  assert.match(migration,/private\.vibechat_presence_eligible\(r\.peer\)/)
  assert.match(migration,/coalesce\(my_presence\.enabled,false\) and coalesce\(peer_presence\.enabled,false\)/)
  assert.match(updates,/config:\{private:true\}/)
  assert.match(updates,/removeChannel\(channel\)/)
  assert.match(ui,/order\('created_at', \{ ascending: false \}\)/)
  assert.match(ui,/vibechat_ack_message/)
  assert.match(ui,/read!==messageReadRef\.current/)
  assert.match(ui,/document\.visibilityState==='visible' && document\.hasFocus\(\)/)
  assert.match(ui,/tab==='chats' \? active : null/)
  assert.match(contacts,/refreshVersion>0/)
})

test('adult chat opt-in and canonical identity are enforced by the server',()=>{
  const repair=read('supabase/migrations/20261124235000_vibechat_discovery_identity_repair.sql')
  assert.match(repair,/open_chat boolean not null default false/)
  assert.match(repair,/date_of_birth <= current_date - interval '18 years'/)
  assert.match(repair,/p\.role is distinct from 'student'/)
  assert.match(repair,/s\.profile_id=p\.id and s\.deleted_at is null/)
  assert.match(repair,/d\.profile_id=p_target and d\.open_chat/)
  assert.match(repair,/not private\.vibechat_pair_blocked\(p_sender,p_target\)/)
  assert.match(repair,/public\.vs_identities/)
  assert.match(repair,/case when c\.direct_ok then c\.canonical else c\.public_username end/)
  assert.match(repair,/pg_advisory_xact_lock/)
  assert.match(repair,/r\.status='declined'/)
  assert.match(repair,/vibechat_request_contact\(v_legacy\)/)
  assert.match(repair,/revoke all on private\.vibechat_discovery_preferences from public,anon,authenticated/)
  assert.match(contacts,/vibechat_set_discovery/)
  assert.match(searchUI,/PGRST202/)
})


test('Online marketplace uses the canonical chat and retains Online navigation without changing permissions',()=>{
 const market=read('components/vibetutor/OnlineMarketplace.tsx')
 assert.ok(market.includes('/vibechat?from=online-marketplace'))
 assert.ok(ui.includes("fromOnlineMarketplace ? '/onlineteacherv1?marketplace=1'"))
 assert.ok(ui.includes('!onlineSurface&&role===\'parent\''))
 assert.ok(ui.includes('!onlineSurface&&role===\'admin\''))
 assert.ok(ui.includes('Continue with your Online account'))
 assert.ok(ui.includes('VibeChatUsernameSearch query={search}'))
 assert.ok(searchUI.includes('vibechat_open_or_request_contact'))
 assert.doesNotMatch(market,/vibechat_open_or_request_contact|\.from\(['"]vc_threads/)
})
