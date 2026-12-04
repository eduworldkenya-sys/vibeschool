import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
const { PGlite } = await import(pathToFileURL(process.env.LIVE_TEST_ENGINE || '/tmp/live-test/node_modules/@electric-sql/pglite/dist/index.js').href)

// Disposable synthetic identities; no production environment or credentials.
export async function createLiveFixture({learning=false,publicStudio=false,skipBoardMaterialMigration=false}={}){
const db=new PGlite()
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create schema realtime;
create table realtime.messages(topic text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb);
alter table realtime.messages enable row level security;
grant usage on schema realtime to anon,authenticated;
grant select on realtime.messages to anon,authenticated;
create function realtime.topic() returns text language sql stable as $topic$ select nullif(current_setting('realtime.topic',true),'') $topic$;
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql security definer as $sender$ begin insert into realtime.messages(topic,payload) values($3,$1); end $sender$;
grant execute on function realtime.topic() to anon,authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated,anon;
create table profiles(id uuid primary key,account_status text,role text default 'student',is_anonymized boolean default false);
create table classes(id uuid primary key,school_id uuid,name text);
create table students(id uuid primary key,profile_id uuid,deleted_at timestamptz,name text);
create table student_classes(student_id uuid,class_id uuid,school_id uuid,is_current boolean);
create table teacher_classes(teacher_id uuid,class_id uuid,school_id uuid);
create table school_members(school_id uuid,profile_id uuid,role text);
create table independent_learner_identities(user_id uuid,account_state text,learner_email_verified_at timestamptz,grade_label text);
create table parent_student_links(parent_id uuid,student_id uuid);
create table vibetutor_tutors(profile_id uuid,status text,display_name text);
create table vibetutor_student_invitations(id uuid,tutor_id uuid,student_id uuid,status text);
create table vibetutor_private_groups(id uuid primary key,tutor_id uuid,title text);
create table vibetutor_private_group_members(group_id uuid,invitation_id uuid);
create function public.teacher_can_access_class(uuid,uuid,boolean) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.teacher_classes where class_id=$1 and teacher_id=auth.uid()) $$;
create function public.teacher_get_operating_context(uuid) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('school_id',school_id) from public.teacher_classes where teacher_id=auth.uid() limit 1 $$;
`)
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const parent=id(6), solo=id(7), cpa=id(8), teacher=id(1), a=id(2), b=id(3), outsider=id(4), otherTeacher=id(5), cls=id(10), otherCls=id(11), school=id(20), otherSchool=id(21)
await db.exec(`
insert into profiles(id,account_status) values ${[teacher,a,b,outsider,otherTeacher,parent,solo,cpa].map(x=>`('${x}','active')`).join(',')};
insert into classes values ('${cls}','${school}','Grade 4'),('${otherCls}','${otherSchool}','Grade 5');
update profiles set role='teacher' where id in ('${teacher}','${otherTeacher}');
update profiles set role='parent' where id='${parent}';
insert into school_members values ('${school}','${teacher}','teacher'),('${otherSchool}','${otherTeacher}','teacher');
insert into teacher_classes values ('${teacher}','${cls}','${school}'),('${otherTeacher}','${otherCls}','${otherSchool}');
insert into students values ('${id(30)}','${a}',null,'Learner A'),('${id(31)}','${b}',null,'Learner B'),('${id(32)}','${outsider}',null,'Outsider'),('${id(33)}','${solo}',null,'Homeschool learner'),('${id(34)}','${cpa}',null,'Muted learner');
insert into independent_learner_identities values ('${solo}','restricted',now(),'Grade 4'),('${cpa}','restricted',now(),'Professional Studies');
insert into parent_student_links values ('${parent}','${id(33)}');
insert into vibetutor_tutors values ('${teacher}','published','Verified tutor'),('${otherTeacher}','paused','Other tutor');
insert into vibetutor_student_invitations values ('${id(40)}','${teacher}','${id(30)}','accepted'),('${id(41)}','${teacher}','${id(33)}','accepted'),('${id(42)}','${teacher}','${id(31)}','pending_guardian'),('${id(43)}','${teacher}','${id(34)}','accepted');
insert into vibetutor_private_groups values ('${id(50)}','${teacher}','Math group'),('${id(51)}','${otherTeacher}','Private group');
insert into vibetutor_private_group_members values ('${id(50)}','${id(40)}'),('${id(50)}','${id(41)}');
insert into student_classes values ('${id(30)}','${cls}','${school}',true),('${id(31)}','${cls}','${school}',true),('${id(32)}','${otherCls}','${otherSchool}',true);
`)
await db.exec(readFileSync(new URL('../supabase/migrations/20261119052713_live_classroom_pilot.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261120132754_live_lesson_history_candidate.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261120132806_live_learner_tools_candidate.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261120132817_live_teacher_workspace.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261121051052_live_past_classes_20261121.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261121060238_live_private_conversations_20261121.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261121063856_live_private_realtime_20261121.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261121141000_live_moderated_chat_waiting_typing.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261123094939_live_public_student_admission.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261124143438_live_presenter_scroll_follow.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261124215629_live_teacher_material_versions.sql',import.meta.url),'utf8'))
if(!skipBoardMaterialMigration)await db.exec(readFileSync(new URL('../supabase/migrations/20261202140000_live_vibestudio_board_materials.sql',import.meta.url),'utf8'))
if(learning)for(const name of ['20261124150000_live_workbook.sql','20261124151000_live_classroom_phase.sql','20261124152000_live_stage_ink.sql'])await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
if(publicStudio){
 await db.exec(`
  alter table profiles add column date_of_birth date;
  alter table independent_learner_identities add column age_band text;
  create schema storage;
  create table storage.buckets(id text,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text);
 `)
 for(const name of ['20261124220843_live_studio_private_files.sql','20261130132000_live_public_studio_access.sql']){
  await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
 }
}
async function rpc(who,action,room=null,version=null,payload={},classId=cls,role='authenticated') {
 await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${who||''}',false)`)
 try {return (await db.query('select public.vibe_live_command($1,$2,$3,$4,$5::jsonb) as out',[action,classId,room,version,JSON.stringify(payload)])).rows[0].out}
 finally {await db.exec('reset role')}
}

return {db,rpc,id,parent,solo,cpa,teacher,a,b,outsider,otherTeacher,cls,otherCls,school,otherSchool}
}

// Shared disposable fixture: install the committed VibeChat classroom authority and its prerequisites.
export async function installClassroomChatFixture(db){
 // Use the committed canonical table definitions in the disposable fixture.
 const baseline=readFileSync(new URL('../supabase/migrations/20260520000000_timetable_foundation_baseline.sql',import.meta.url),'utf8')
 const start=baseline.indexOf('create table if not exists public.vc_threads (')
 const stop=baseline.indexOf('-- Pre-tracking Teacher OS',start)
 assert.ok(start>=0&&stop>start)
 await db.exec('create schema private; create table public.schools(id uuid primary key);')
 await db.exec(baseline.slice(start,stop))
 await db.exec('insert into public.schools select distinct school_id from public.classes;')
 await db.exec("alter table public.vc_threads drop constraint vc_threads_type_check; alter table public.vc_threads add constraint vc_threads_type_check check(type in ('direct','circular','group')); alter table public.vc_threads add column student_id uuid references public.students(id);")
 // Install the exact predecessor functions and table definitions used by the new migration.
 const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
 const section=(sql,start,end)=>{const a=sql.indexOf(start),b=sql.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return sql.slice(a,b)}
 const fn=(sql,name)=>section(sql,'create or replace function '+name+'(','revoke all on function '+name+'(')
 await db.exec(migration('20261125000200_live_breakout_discussions.sql'))
 await db.exec(migration('20261127173000_live_classroom_slide_update.sql'))
 await db.exec(migration('20261129142400_live_classroom_canvas_image_objects.sql'))
 // Reconstruct Viber migrations preceding the VibeChat authority migration on main.
 await db.exec(migration('20261129194203_live_classroom_viber_evidence.sql'))
 await db.exec(migration('20261129200004_live_classroom_viber_presence.sql'))
 const groups=migration('20261124235600_vibechat_groups.sql')
 const receipts=migration('20261124235100_vibechat_realtime_receipts.sql')
 const discovery=migration('20261123071500_vibechat_contact_discovery_typing.sql')
 await db.exec("alter table public.profiles add column if not exists date_of_birth date, add column if not exists full_name text; update public.profiles set date_of_birth='1980-01-01' where role<>'student'; alter table public.students add column class_id uuid; alter table public.parent_student_links add column school_id uuid; create table public.vibechat_blocks(blocker_id uuid,blocked_id uuid);")
 await db.exec(section(migration('20261124235200_vibechat_idempotent_send.sql'),'create table if not exists private.vibechat_send_operations(','create or replace function public.vibechat_send_once('))
 await db.exec(section(migration('20261124235400_vibechat_conversation_tools.sql'),'create table private.vibechat_conversation_preferences(','create or replace function public.vibechat_my_conversation_preferences('))
 await db.exec(section(groups,'create table private.vibechat_group_invites(','create or replace function private.vibechat_is_group('))
 await db.exec(fn(receipts,'private.vibechat_presence_eligible'))
 await db.exec(fn(discovery,'private.vibechat_pair_blocked'))
 for(const name of ['private.vibechat_group_joined','private.vibechat_group_visible_message','public.vibechat_group_send','public.vibechat_group_invite','public.vibechat_group_respond','public.vibechat_group_list','public.vibechat_group_messages','private.vibechat_push_member'])await db.exec(fn(groups,name))
 // Mirror predecessor grants: CREATE OR REPLACE must retain them.
 await db.exec("revoke all on function private.vibechat_group_joined(uuid) from public,anon,authenticated; grant execute on function private.vibechat_group_joined(uuid) to authenticated; revoke all on function public.vibechat_group_send(uuid,uuid,uuid,text) from public,anon,authenticated; grant execute on function public.vibechat_group_send(uuid,uuid,uuid,text) to authenticated; revoke all on function private.vibechat_push_member(uuid,text,uuid) from public,anon,authenticated;")
 await db.exec(section(discovery,'create table if not exists public.vibechat_reports (','create or replace function private.vibechat_room_peer('))
 await db.exec(fn(groups,'private.vibechat_is_group'))
 await db.exec('alter table public.vc_messages enable row level security; grant select on public.vc_messages to authenticated; grant usage on schema private to authenticated; grant execute on function private.vibechat_is_group(uuid),private.vibechat_group_visible_message(uuid,uuid,timestamptz) to authenticated;')
 // A permissive fixture policy deliberately models a broad legacy grant; the real restrictive policy must win.
 await db.exec('create policy fixture_broad_read on public.vc_messages for select to authenticated using(true);')
 await db.exec(section(groups,'create policy vibechat_group_message_read on public.vc_messages','create policy vibechat_group_message_insert on public.vc_messages'))
 const tuitionBase=migration('20261106123211_vibetutor_private_lessons.sql')
 await db.exec('alter table public.vibetutor_student_invitations add primary key(id);')
 const rich=migration('20261124235300_vibechat_rich_messages.sql')
 await db.exec(section(tuitionBase,'create table public.vibetutor_lesson_messages(','create or replace function public.vibetutor_private_access('))
 await db.exec('alter table public.vibetutor_lesson_messages add column deleted_at timestamptz;')
 await db.exec(fn(tuitionBase,'public.vibetutor_private_access'))
 await db.exec(fn(discovery,'private.vc_user_is_thread_participant'))
 await db.exec(fn(discovery,'private.vibechat_room_peer'))
 await db.exec(fn(discovery,'private.vibechat_room_blocked'))
 await db.exec(fn(discovery,'private.vibechat_can_use_typing_topic'))
 await db.exec('revoke all on function private.vibechat_can_use_typing_topic(text) from public,anon; grant execute on function private.vibechat_can_use_typing_topic(text) to authenticated;')
 await db.exec(fn(discovery,'public.vibetutor_send_lesson_message'))
 await db.exec(fn(migration('20261124235200_vibechat_idempotent_send.sql'),'public.vibechat_send_once'))
 await db.exec(section(receipts,'create table if not exists private.vibechat_receipts(','create index if not exists vibechat_vc_message_recent'))
 await db.exec(fn(rich,'public.vibechat_ack_message'))
 await db.exec(section(rich,'create table private.vibechat_reactions(','create or replace function private.vibechat_rich_peer('))
 await db.exec('alter table public.vc_messages add column edited_at timestamptz, add column reply_to_id uuid; alter table public.vibetutor_lesson_messages add column edited_at timestamptz, add column reply_to_id uuid;')
 await db.exec(fn(rich,'private.vibechat_rich_peer'))
 await db.exec(section(receipts,'create table if not exists private.vibechat_presence(','create or replace function private.vibechat_presence_eligible('))
 await db.exec(fn(rich,'public.vibechat_my_inbox_state'))
 await db.exec('revoke all on function public.vibechat_my_inbox_state() from public,anon; grant execute on function public.vibechat_my_inbox_state() to authenticated;')
 await db.exec(fn(rich,'public.vibechat_rich_messages'))
 await db.exec(fn(rich,'public.vibechat_send_rich'))
 await db.exec(fn(discovery,'public.vibechat_thread_safety'))
 await db.exec('revoke all on function public.vibechat_send_rich(uuid,text,uuid,uuid,text,uuid),public.vibechat_thread_safety(text,uuid) from public,anon; grant execute on function public.vibechat_send_rich(uuid,text,uuid,uuid,text,uuid),public.vibechat_thread_safety(text,uuid) to authenticated;')
 await db.exec('revoke all on function public.vibechat_rich_messages(text,uuid) from public,anon; grant execute on function public.vibechat_rich_messages(text,uuid) to authenticated;')

 await db.exec('revoke all on function public.vibechat_send_once(uuid,text,uuid,uuid,text) from public,anon; grant execute on function public.vibechat_send_once(uuid,text,uuid,uuid,text) to authenticated;')
 // Record inbox invalidations in the disposable fixture; no external realtime service.
 await db.exec("create table private.fixture_inbox_events(profile_id uuid); create function private.vibechat_notify_inbox(p_user uuid) returns void language sql as $$insert into private.fixture_inbox_events values(p_user)$$;")
 await db.exec(fn(groups,'public.vibechat_group_ack'))
 await db.exec('revoke all on function public.vibechat_group_ack(uuid,uuid) from public,anon; grant execute on function public.vibechat_group_ack(uuid,uuid) to authenticated;')
 await db.exec(migration('20261129201115_vibechat_classroom_scope_authority.sql'))
 return {migration,section,fn,groups,receipts,discovery,tuitionBase,rich}
}


// Shared synthetic identity setup for strict V3 participation and assurance.
// This uses the actual person table and clearance schema; no student records.
export async function installUniversalViberFixture(db,people,verifiedBy){
  await db.exec("create table auth.users(id uuid primary key); insert into auth.users select id from public.profiles; create table auth.identities(user_id uuid,provider text); insert into auth.identities select id,'google' from auth.users; alter table public.students add column date_of_birth date")
  const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
  const identitySql=migration('20261123090000_unified_identity_foundation.sql')
  const start=identitySql.indexOf('create table public.vs_identities (')
  const end=identitySql.indexOf('-- authorization-test: public.vs_managed_learners',start)
  assert.ok(start>=0&&end>start)
  await db.exec(identitySql.slice(start,end))
  const clearanceSql=migration('20261124044155_mini_lessons_verified_creator_clearance.sql')
  const clearanceEnd=clearanceSql.indexOf('create or replace function public.mini_creator_can_submit')
  assert.ok(clearanceEnd>0)
  await db.exec(clearanceSql.slice(0,clearanceEnd))
  for(const p of people){
    await db.query("insert into public.vs_identities(id,auth_user_id,kind) values($1,$2,'person')",[p.identity,p.account])
    if(p.verified!==false)await db.query("insert into public.mini_creator_clearances(profile_id,verified_birthdate,verified_by,evidence_reference) values($1,'1990-01-01',$2,'fixture-evidence')",[p.account,verifiedBy])
  }
  await installClassroomChatFixture(db)
  for(const name of ['20261124192341_live_classroom_mesh_pilot.sql','20261124222141_live_classroom_mesh_classroom_admission.sql','20261202104422_live_mesh_peer_restart.sql','20261202224147_live_universal_viber_admission.sql','20261203164701_v3_adult_learning_admission.sql'])await db.exec(migration(name))
}
