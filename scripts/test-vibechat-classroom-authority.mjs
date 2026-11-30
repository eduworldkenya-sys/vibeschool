import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,rpc,id,teacher,a,b,outsider,otherTeacher,solo}=await createLiveFixture({learning:true})
try {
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
 await db.exec("alter table public.profiles add column date_of_birth date, add column full_name text; update public.profiles set date_of_birth='1980-01-01' where role<>'student'; alter table public.students add column class_id uuid; alter table public.parent_student_links add column school_id uuid; create table public.vibechat_blocks(blocker_id uuid,blocked_id uuid);")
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

 const run=async(who,fn,room)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??''])
  return (await db.query('select private.'+fn+'($1) as result',[room])).rows[0].result
 }
 const scope=(who,room)=>run(who,'vibechat_classroom_scope',room)
 const bind=(who,room)=>run(who,'vibechat_bind_classroom_group',room)
 const r=await rpc(teacher,'start',null,null,{title:'Maths'})
 assert.equal(await bind(teacher,r.id),null,'rehearsal/empty session creates no group')
 await rpc(teacher,'chat_toggle',r.id,null,{enabled:true})
 const legacyOp=id(96)
 await rpc(teacher,'chat_send',r.id,null,{body:'Legacy before binding',requestId:legacyOp})
 await rpc(a,'join',r.id)
 assert.equal(await bind(teacher,r.id),null,'one learner does not create a group')
 await assert.rejects(rpc(b,'dm_list',r.id),/live_join_required/)
 await assert.rejects(rpc(teacher,'dm_list',r.id,null,{studentId:id(31)}),/live_not_authorized/)
 await rpc(b,'join',r.id)
 const integratedRoster=(await rpc(teacher,'get',r.id)).participants
 assert.ok(integratedRoster.some(p=>p.studentId===id(30)&&p.connection==='recent'&&Number.isFinite(Date.parse(p.joinedAt))),'Viber presence survives canonical chat binding')
 assert.ok((await db.query('select vibechat_thread_id from vibe_live.sessions where id=$1',[r.id])).rows[0].vibechat_thread_id)
 const key=await scope(teacher,r.id)
 assert.ok(key.startsWith('school:'))
 assert.equal(await scope(a,r.id),key)
 for(const who of [outsider,otherTeacher,null])assert.equal(await scope(who,r.id),null)
 assert.ok(await bind(a,r.id),'admitted learner can bind only inside stable class scope')
 await assert.rejects(bind(outsider,r.id),/Classroom group unavailable/)
 const member=async(room,who)=>(await db.query('select private.vibechat_classroom_member($1,$2) allowed',[room,who])).rows[0].allowed
 const send=async(who,room,op,body)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??''])
  await db.exec('set role authenticated')
  try{return (await db.query('select public.vibechat_group_send($1,$2,$3,$4) id',[who,room,op,body])).rows[0].id}
  finally{await db.exec('reset role')}
 }
 const messages=async(who,room)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??''])
  await db.exec('set role authenticated')
  try{return (await db.query('select public.vibechat_group_messages($1) messages',[room])).rows[0].messages}
  finally{await db.exec('reset role')}
 }
 const group=await bind(teacher,r.id)
 assert.ok(group)
 assert.equal(await bind(teacher,r.id),group)
 assert.equal((await db.query('select count(*)::int n from public.vc_threads')).rows[0].n,1)
 assert.equal((await db.query('select count(*)::int n from public.vc_participants where thread_id=$1',[group])).rows[0].n,3)
 assert.equal(await member(group,a),true)
 assert.equal(await member(group,b),true)
 if(process.env.TEST_VIBECHAT_CROSS_SURFACE==='1'){
  await exerciseCrossSurfaceBrowser({db,rpc,teacher,a,outsider,room:r.id,group,student:id(30)})
 }else if(process.env.TEST_VIBECHAT_CROSS_SURFACE==='tuition'){
  const unscoped=(who,action,room=null,version=null,payload={})=>rpc(who,action,room,version,payload,null)
  const tuition=await unscoped(teacher,'start',null,null,{mode:'tuition',groupId:id(50),title:'Tuition browser group'})
  await unscoped(a,'join',tuition.id);await unscoped(solo,'join',tuition.id)
  const tuitionGroup=await bind(teacher,tuition.id)
  assert.ok(tuitionGroup&&tuitionGroup!==group)
  await unscoped(teacher,'chat_toggle',tuition.id,null,{enabled:true})
  await exerciseCrossSurfaceBrowser({db,rpc:unscoped,teacher,a,outsider,room:tuition.id,group:tuitionGroup,student:id(30),kind:'tuition'})
 }else{
 const schoolDm=await rpc(teacher,'dm_send',r.id,null,{studentId:id(31),body:'Private school feedback',requestId:id(114)})
 assert.ok(schoolDm.conversationId)
 assert.equal((await rpc(b,'dm_list',r.id)).messages[0].id,schoolDm.messageId)
 assert.equal((await rpc(teacher,'dm_send',r.id,null,{studentId:id(31),body:'Private school feedback',requestId:id(114)})).messageId,schoolDm.messageId)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 assert.equal((await db.query("select private.vibechat_room_peer('vc',$1) peer",[schoolDm.conversationId])).rows[0].peer,teacher)
 await db.exec('set role authenticated')
 try{
  const standalone=(await db.query("select public.vibechat_rich_messages('vc',$1) messages",[schoolDm.conversationId])).rows[0].messages
  assert.equal(standalone[0].id,schoolDm.messageId)
  assert.equal((await db.query('select id from public.vc_messages where thread_id=$1',[schoolDm.conversationId])).rows[0].id,schoolDm.messageId)
 }
 finally{await db.exec('reset role')}
 let schoolReply
 await db.exec('set role authenticated')
 try{schoolReply=(await db.query("select public.vibechat_send_once($1,'vc',$2,$3,$4) id",[b,schoolDm.conversationId,id(119),'Standalone school reply'])).rows[0].id}
 finally{await db.exec('reset role')}
 assert.equal((await db.query('select count(*)::int n from vibe_live.private_messages where session_id=$1',[r.id])).rows[0].n,0)
 for(const unauthorized of [a,outsider,otherTeacher]){
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[unauthorized])
  assert.equal((await db.query("select private.vibechat_room_peer('vc',$1) peer",[schoolDm.conversationId])).rows[0].peer,null)
 }

 assert.ok((await rpc(teacher,'dm_list',r.id,null,{studentId:id(31)})).messages.some(message=>message.id===schoolReply))

 assert.ok((await rpc(b,'dm_list',r.id)).messages.some(message=>message.id===schoolDm.messageId))
 assert.equal((await rpc(a,'dm_list',r.id)).messages.length,0)
 await db.query('insert into public.vibechat_blocks(blocker_id,blocked_id) values($1,$2)',[b,teacher])
 await assert.rejects(rpc(teacher,'dm_send',r.id,null,{studentId:id(31),body:'Blocked school message',requestId:id(115)}),/live_not_authorized/)
 await assert.rejects(rpc(b,'dm_send',r.id,null,{body:'Blocked school reply',requestId:id(116)}),/live_not_authorized/)
 await db.query('delete from public.vibechat_blocks where blocker_id=$1 and blocked_id=$2',[b,teacher])

 const assignment=(await db.query('delete from public.teacher_classes where teacher_id=$1 returning *',[teacher])).rows[0]
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 await db.exec('set role authenticated')
 try{await assert.rejects(db.query("select public.vibechat_send_once($1,'vc',$2,$3,$4)",[b,schoolDm.conversationId,id(120),'After assignment removal']),/Messaging unavailable/)}
 finally{await db.exec('reset role')}

 await assert.rejects(rpc(teacher,'dm_list',r.id,null,{studentId:id(31)}),/not_authorized/)
 await assert.rejects(rpc(b,'dm_list',r.id),/not_authorized/)
 await db.query('insert into public.teacher_classes(teacher_id,class_id,school_id) values($1,$2,$3)',[assignment.teacher_id,assignment.class_id,assignment.school_id])

 await db.query('update public.student_classes set is_current=false where student_id=$1',[id(31)])
 assert.equal(await member(group,b),false,'revoked enrollment invalidates a still-joined membership')
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 assert.equal((await db.query("select private.vibechat_room_peer('vc',$1) peer",[schoolDm.conversationId])).rows[0].peer,null)
 await db.exec('set role authenticated')
 try{
  await assert.rejects(db.query("select public.vibechat_rich_messages('vc',$1)",[schoolDm.conversationId]),/Messaging unavailable/)
  assert.equal((await db.query('select id from public.vc_messages where thread_id=$1',[schoolDm.conversationId])).rows.length,0)
 }
 finally{await db.exec('reset role')}

 await assert.rejects(rpc(teacher,'dm_list',r.id,null,{studentId:id(31)}),/live_not_authorized/)
 await assert.rejects(rpc(b,'dm_list',r.id),/not_authorized/)

 await assert.rejects(messages(b,group),/Group unavailable/)
 await db.query('update public.student_classes set is_current=true where student_id=$1',[id(31)])
 assert.equal(await member(group,b),true)
 assert.equal(await member(group,outsider),false)
 assert.equal(await member(group,otherTeacher),false)
 await db.query("update vibe_live.sessions set chat_enabled=false where id=$1",[r.id])
 await assert.rejects(send(a,group,id(90),'closed'),/Group unavailable/)
 await db.query("update vibe_live.sessions set chat_enabled=true where id=$1",[r.id])
 await db.exec(fn(receipts,'private.vibechat_invalidate_trigger'))
 await db.exec("create trigger vibechat_notify_messages after insert or update of deleted_at on public.vc_messages for each row execute function private.vibechat_invalidate_trigger()")
 await db.exec('truncate private.fixture_inbox_events')
 const message=await send(a,group,id(90),'shared text')
 assert.equal(await send(a,group,id(90),'shared text'),message)
 const events=(await db.query('select profile_id from private.fixture_inbox_events order by profile_id')).rows.map(x=>x.profile_id)
 assert.deepEqual(events,[teacher,a,b].sort(),'One invalidation per member on insert; no duplicate on retry')
 const inbox=async(who)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who])
  await db.exec('set role authenticated')
  try{return (await db.query('select public.vibechat_my_inbox_state() as rows')).rows[0].rows}
  finally{await db.exec('reset role')}
 }
 const incomingGroup=(await inbox(b)).find(g=>g.kind==='group'&&g.room_id===group)
 assert.equal(incomingGroup.latest_incoming_id,message)
 assert.equal(incomingGroup.unread,1)
 assert.equal((await rpc(b,'get',r.id)).chatUnread,1)
 assert.equal((await rpc(teacher,'get',r.id)).chatUnread,1)
 assert.equal((await rpc(a,'get',r.id)).chatUnread,0)
 assert.ok(incomingGroup.latest_incoming_at)
 assert.ok(!(await inbox(outsider)).some(g=>g.room_id===group))
 assert.equal((await inbox(a)).find(g=>g.room_id===group).unread,0)
 await db.exec('truncate private.fixture_inbox_events')

 await assert.rejects(send(a,group,id(90),'different text'),/Operation key already used/)
 assert.equal((await messages(b,group))[0].id,message)
 const liveList=await rpc(b,'chat_list',r.id)
 assert.equal(liveList.conversationId,group)
 assert.ok(liveList.messages.some(m=>m.id===message&&m.canonical===true))
 const legacy=liveList.messages.find(m=>m.body==='Legacy before binding')
 assert.equal(legacy.canonical,false)
 const ack=async(who,room,msg)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who])
  await db.exec('set role authenticated')
  try{return (await db.query('select public.vibechat_group_ack($1,$2) ok',[room,msg])).rows[0].ok}
  finally{await db.exec('reset role')}
 }
 assert.equal(await ack(outsider,group,message),false)
 assert.equal(await ack(b,group,legacy.id),false)
 assert.equal(await ack(b,group,message),true)
 assert.equal(await ack(b,group,message),true)
 assert.deepEqual((await db.query('select profile_id from private.fixture_inbox_events')).rows,[{profile_id:b}])
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 assert.equal((await db.query('select public.vibechat_group_list() groups')).rows[0].groups.find(g=>g.id===group).unread,0)
 assert.equal((await inbox(b)).find(g=>g.room_id===group).unread,0)
 assert.equal((await rpc(b,'get',r.id)).chatUnread,0)
 assert.ok(liveList.messages.some(m=>m.body==='Legacy before binding'))
 await rpc(teacher,'chat_send',r.id,null,{body:'Legacy before binding',requestId:legacyOp})
 assert.equal((await messages(a,group)).length,1,'legacy receipt replay cannot duplicate into canonical store')
 const liveSent=await rpc(b,'chat_send',r.id,null,{body:'live to VibeChat',requestId:id(95)})
 assert.equal(liveSent.conversationId,group)
 assert.ok((await messages(a,group)).some(m=>m.id===liveSent.messageId))
 assert.equal((await inbox(a)).find(g=>g.room_id===group).latest_incoming_id,liveSent.messageId)
 assert.equal((await rpc(b,'chat_send',r.id,null,{body:'live to VibeChat',requestId:id(95)})).messageId,liveSent.messageId)
 assert.equal((await db.query('select count(*)::int n from vibe_live.class_messages where session_id=$1',[r.id])).rows[0].n,1)
 await assert.rejects(rpc(a,'chat_hide',r.id,null,{messageId:liveSent.messageId}),/teacher_required/)
 await rpc(a,'chat_report',r.id,null,{messageId:liveSent.messageId,reason:'Unsafe'})
 await rpc(a,'chat_report',r.id,null,{messageId:liveSent.messageId,reason:'Unsafe'})
 assert.equal((await rpc(teacher,'chat_list',r.id)).messages.find(m=>m.id===liveSent.messageId).reports,1)
 await rpc(teacher,'chat_hide',r.id,null,{messageId:liveSent.messageId})
 assert.equal(await ack(a,group,liveSent.messageId),false)
 assert.ok(!(await messages(a,group)).some(m=>m.id===liveSent.messageId))
 assert.ok(!(await rpc(a,'chat_list',r.id)).messages.some(m=>m.id===liveSent.messageId))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.exec('set role authenticated')
 try{assert.equal((await db.query('select id from public.vc_messages where id=$1',[liveSent.messageId])).rows.length,0)}
 finally{await db.exec('reset role')}

 const pushMember=async(who,room)=>(await db.query("select private.vibechat_push_member($1,'vc',$2) allowed",[who,room])).rows[0].allowed
 assert.equal(await pushMember(b,group),true)
 assert.equal(await pushMember(outsider,group),false)
 await db.query('update public.student_classes set is_current=false where student_id=$1',[id(31)])
 assert.equal(await pushMember(b,group),false)
 assert.ok(!(await inbox(b)).some(g=>g.room_id===group),'Revoked member receives no group notification state')
 await db.exec('truncate private.fixture_inbox_events')
 await db.query("select private.vibechat_notify_room('vc',$1)",[group])
 assert.deepEqual(new Set((await db.query('select profile_id from private.fixture_inbox_events')).rows.map(row=>row.profile_id)),new Set([teacher,a]))

 await db.query('update public.student_classes set is_current=true where student_id=$1',[id(31)])
 // Unmapped general groups retain adult-only membership.
 const adultGroup=id(99)
 await db.query("insert into public.vc_threads(id,type,created_by,subject) values($1,'group',$2,'Adults')",[adultGroup,teacher])
 await db.query('insert into public.vc_participants(thread_id,profile_id) values($1,$2),($1,$3)',[adultGroup,teacher,otherTeacher])
 const adultMessage=await send(teacher,adultGroup,id(93),'General group')
 assert.equal((await messages(otherTeacher,adultGroup))[0].id,adultMessage)
 await db.query('insert into public.vc_participants(thread_id,profile_id) values($1,$2)',[adultGroup,a])
 await assert.rejects(messages(a,adultGroup),/Group unavailable/)
 await assert.rejects(send(teacher,adultGroup,id(94),'ineligible member'),/Group unavailable/)
 await assert.rejects(messages(outsider,group),/Group unavailable/)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[teacher])
 const teacherGroups=(await db.query('select public.vibechat_group_list() groups')).rows[0].groups
 assert.equal(teacherGroups.find(g=>g.id===group).can_invite,false)
 assert.equal(teacherGroups.find(g=>g.id===adultGroup).can_invite,true)
 await assert.rejects(db.query('select public.vibechat_group_invite($1,array[$2::uuid])',[group,otherTeacher]),/Only the group owner/)
 await db.query("update vibe_live.sessions set status='paused' where id=$1",[r.id])
 await assert.rejects(send(a,group,id(91),'paused'),/Group unavailable/)
 await db.query("update vibe_live.sessions set status='active' where id=$1",[r.id])
 // A deliberately departed member is not silently restored.
 await db.query('update public.vc_participants set left_at=now() where thread_id=$1 and profile_id=$2',[group,b])
 assert.equal(await bind(teacher,r.id),group)
 assert.ok((await db.query('select left_at from public.vc_participants where thread_id=$1 and profile_id=$2',[group,b])).rows[0].left_at)
 // Departure does not revoke lesson attendance, but must never fork chat.
 assert.ok((await rpc(b,'get',r.id)).id===r.id)
 assert.deepEqual(await rpc(b,'chat_list',r.id),{enabled:false,scopeDenied:true,messages:[]})
 assert.equal((await rpc(b,'get',r.id)).chatUnread,0)
 await assert.rejects(rpc(b,'chat_send',r.id,null,{body:'Forbidden split chat',requestId:crypto.randomUUID()}),/live_chat_scope_unavailable/)
 await assert.rejects(rpc(b,'chat_report',r.id,null,{messageId:legacy.id,reason:'Unsafe'}),/live_chat_scope_unavailable/)
 assert.equal((await db.query("select count(*)::int n from vibe_live.class_messages where session_id=$1",[r.id])).rows[0].n,1)

 // A second lesson uses the same group, not a copied conversation.
 await db.query("update vibe_live.sessions set status='ended',created_at=now()-interval '11 seconds' where id=$1",[r.id])
 assert.equal(await bind(teacher,r.id),null)
 await assert.rejects(rpc(teacher,'start',null,null,{title:'Wrong group',chatGroupId:adultGroup}),/live_chat_group_unavailable/)
 const r2=await rpc(teacher,'start',null,null,{title:'Different title',chatGroupId:group})
 assert.equal((await rpc(teacher,'start',null,null,{title:'Different title',chatGroupId:group})).id,r2.id)
 await assert.rejects(rpc(teacher,'start',null,null,{title:'Different title',chatGroupId:null}),/live_end_previous_session/)
 await rpc(a,'join',r2.id);await rpc(b,'join',r2.id)
 assert.equal(await bind(teacher,r2.id),group)
 assert.deepEqual(await rpc(b,'chat_list',r2.id),{enabled:false,scopeDenied:true,messages:[]})
 await db.query('update public.student_classes set is_current=false where student_id=$1',[id(31)])
 assert.equal(await scope(b,r2.id),null)
 assert.equal(await member(group,b),false)
 await assert.rejects(messages(b,group),/Group unavailable/)
 assert.equal(await member(group,a),true)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 assert.equal((await db.query('select public.vibechat_group_list() groups')).rows[0].groups.some(g=>g.id===group),false)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 assert.equal((await db.query('select public.vibechat_group_list() groups')).rows[0].groups.find(g=>g.id===group).members,2)
 await db.query("update vibe_live.sessions set status='ended' where id=$1",[r2.id])
 assert.ok(await send(a,group,id(92),'after class'))
 assert.equal((await messages(a,group)).length,2)
 await db.query("update vibe_live.sessions set status='active' where id=$1",[r2.id])
 assert.equal(await scope(teacher,r2.id),null)
 assert.equal(await bind(teacher,r2.id),null)
 await db.query("update vibe_live.sessions set status='ended',created_at=now()-interval '11 seconds' where id=$1",[r2.id])
 await db.query('update public.student_classes set is_current=true where student_id=$1',[id(31)])
 const newClass=await rpc(teacher,'start',null,null,{title:'Fresh class chat',chatGroupId:null})
 assert.equal(await bind(teacher,newClass.id),null)
 await rpc(a,'join',newClass.id);await rpc(b,'join',newClass.id)
 const newGroup=await bind(teacher,newClass.id)
 assert.ok(newGroup)
 assert.notEqual(newGroup,group)
 assert.equal(await bind(teacher,newClass.id),newGroup)
 assert.deepEqual(await messages(a,newGroup),[])
 // Existing consent-backed named tuition groups reuse their own scope, never a school thread.
 const unscoped=(who,action,room=null,version=null,payload={})=>rpc(who,action,room,version,payload,null)
 const tuition=await unscoped(teacher,'start',null,null,{mode:'tuition',groupId:id(50),title:'Maths'})
 await unscoped(a,'join',tuition.id);await unscoped(solo,'join',tuition.id)
 await assert.rejects(unscoped(b,'join',tuition.id),/not_authorized/)
 const directSend=await unscoped(teacher,'dm_send',tuition.id,null,{studentId:id(30),body:'Private tuition message',requestId:id(101)})
 assert.equal(directSend.conversationId,id(40))
 assert.ok(directSend.messageId)
 assert.equal((await unscoped(a,'get',tuition.id)).dmUnread,1)
 assert.equal((await unscoped(solo,'get',tuition.id)).dmUnread,0)
 assert.equal((await unscoped(teacher,'dm_send',tuition.id,null,{studentId:id(30),body:'Private tuition message',requestId:id(101)})).messageId,directSend.messageId)
 assert.equal((await db.query('select count(*)::int n from vibe_live.private_messages where session_id=$1',[tuition.id])).rows[0].n,0)
 assert.equal((await unscoped(a,'dm_list',tuition.id)).messages[0].id,directSend.messageId)
 assert.equal((await unscoped(solo,'dm_list',tuition.id)).messages.length,0)
 assert.ok((await unscoped(teacher,'dm_list',tuition.id,null,{studentId:id(30)})).messages[0].deliveredAt)
 await unscoped(a,'dm_read',tuition.id)
 assert.equal((await unscoped(a,'get',tuition.id)).dmUnread,0)
 assert.ok((await unscoped(teacher,'dm_list',tuition.id,null,{studentId:id(30)})).messages[0].readAt)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.exec('set role authenticated')
 let reply
 try{reply=(await db.query("select public.vibechat_send_once($1,'tuition',$2,$3,$4) id",[a,id(40),id(102),'Standalone reply'])).rows[0].id}
 finally{await db.exec('reset role')}
 assert.ok((await unscoped(teacher,'dm_list',tuition.id,null,{studentId:id(30)})).messages.some(m=>m.id===reply))
 await db.query("insert into public.vibetutor_lesson_messages(invitation_id,sender_id,body) select $1,$2,'quota fixture' from generate_series(1,118)",[id(40),teacher])
 await assert.rejects(unscoped(teacher,'dm_send',tuition.id,null,{studentId:id(30),body:'At quota',requestId:id(104)}),/live_message_limit/)
 assert.equal((await unscoped(teacher,'dm_send',tuition.id,null,{studentId:id(30),body:'Private tuition message',requestId:id(101)})).messageId,directSend.messageId)
 await db.query("delete from public.vibetutor_lesson_messages where invitation_id=$1 and body='quota fixture'",[id(40)])
 await db.query("update public.vibetutor_student_invitations set status='revoked' where id=$1",[id(40)])
 await assert.rejects(unscoped(a,'dm_list',tuition.id),/live_not_authorized/)
 await db.query("update public.vibetutor_student_invitations set status='accepted' where id=$1",[id(40)])
 await db.query('insert into public.vibechat_blocks(blocker_id,blocked_id) values($1,$2)',[a,teacher])
 await assert.rejects(unscoped(teacher,'dm_send',tuition.id,null,{studentId:id(30),body:'Blocked',requestId:id(103)}),/live_not_authorized/)
 await db.query('delete from public.vibechat_blocks')
 const tuitionKey=await scope(teacher,tuition.id)
 assert.ok(tuitionKey.startsWith('tuition:'))
 const tuitionGroup=await bind(teacher,tuition.id)
 assert.ok(tuitionGroup);assert.notEqual(tuitionGroup,group)
 await db.query("update vibe_live.sessions set status='ended',created_at=now()-interval '11 seconds' where id=$1",[tuition.id])
 const open=await unscoped(teacher,'start',null,null,{mode:'open',title:'Maths'})
 for(const [who,student] of [[a,id(30)],[solo,id(33)],[outsider,id(32)]]){
  await unscoped(who,'wait_request',open.id)
  await unscoped(teacher,'wait_decide',open.id,null,{host:true,studentId:student,admit:true})
  await unscoped(who,'join',open.id)
 }
 assert.equal((await db.query('select vibechat_thread_id from vibe_live.sessions where id=$1',[open.id])).rows[0].vibechat_thread_id,null,'guest-capable open room remains session-local')
 assert.equal(await scope(teacher,open.id),null)
 assert.equal(await scope(outsider,open.id),null)
 assert.equal(await bind(teacher,open.id),null,'host cannot split an open classroom into separate chats')
 await unscoped(teacher,'chat_toggle',open.id,null,{enabled:true})
 await unscoped(outsider,'chat_send',open.id,null,{body:'Guest question',requestId:id(110)})
 await unscoped(a,'chat_send',open.id,null,{body:'Classmate reply',requestId:id(111)})
 const teacherChat=await unscoped(teacher,'chat_list',open.id)
 for(const actor of [a,solo,outsider]){
  const chat=await unscoped(actor,'chat_list',open.id)
  assert.deepEqual(chat.messages.map(message=>message.id),teacherChat.messages.map(message=>message.id))
 }
 assert.equal(teacherChat.messages.length,2)
 const openPrivate=await unscoped(teacher,'dm_send',open.id,null,{studentId:id(30),body:'Continuing tuition privately',requestId:id(112)})
 assert.equal(openPrivate.conversationId,id(40))
 assert.ok((await unscoped(a,'dm_list',open.id)).messages.some(message=>message.id===openPrivate.messageId))
 const guestPrivate=await unscoped(teacher,'dm_send',open.id,null,{studentId:id(32),body:'Session-only answer',requestId:id(113)})
 assert.equal(guestPrivate.conversationId,undefined)
 await db.query('insert into public.vibechat_blocks(blocker_id,blocked_id) values($1,$2)',[teacher,outsider])
 await assert.rejects(unscoped(teacher,'dm_send',open.id,null,{studentId:id(32),body:'Blocked guest message',requestId:id(117)}),/live_not_authorized/)
 await assert.rejects(unscoped(outsider,'dm_send',open.id,null,{body:'Blocked guest reply',requestId:id(118)}),/live_not_authorized/)
 await db.query('delete from public.vibechat_blocks where blocker_id=$1 and blocked_id=$2',[teacher,outsider])

 assert.deepEqual((await unscoped(outsider,'dm_list',open.id)).messages.map(message=>message.body),['Session-only answer'])
 assert.ok(!(await unscoped(a,'dm_list',open.id)).messages.some(message=>message.body==='Session-only answer'))

 assert.ok(!(await messages(a,tuitionGroup)).some(message=>message.body==='Guest question'||message.body==='Classmate reply'))
 await db.query("update public.vibetutor_student_invitations set status='revoked' where id=$1",[id(40)])
 await assert.rejects(unscoped(teacher,'dm_send',open.id,null,{studentId:id(30),body:'Continuing tuition privately',requestId:id(112)}),/live_request_id_reused/)
 assert.ok(!(await unscoped(a,'dm_list',open.id)).messages.some(message=>message.id===openPrivate.messageId))
 assert.equal(await member(tuitionGroup,a),false)
 assert.equal(await pushMember(a,tuitionGroup),false)
 await assert.rejects(messages(a,tuitionGroup),/Group unavailable/)
 // Owner departure closes a mapped group; a later lesson cannot revive it.
 await db.query('update public.vc_participants set left_at=now() where thread_id=$1 and profile_id=$2',[tuitionGroup,teacher])
 assert.equal(await member(tuitionGroup,solo),false)
 await db.query("update public.vibetutor_student_invitations set status='accepted' where id=$1",[id(40)])
 await db.query("update vibe_live.sessions set status='ended',created_at=now()-interval '11 seconds' where id=$1",[open.id])
 const nextTuition=await unscoped(teacher,'start',null,null,{mode:'tuition',groupId:id(50),title:'Maths'})
 await unscoped(a,'join',nextTuition.id)
 await unscoped(solo,'join',nextTuition.id)
 assert.equal(await bind(teacher,nextTuition.id),null)
 for(const role of ['anon','authenticated']){
  for(const fn of ['private.vibechat_classroom_member(uuid,uuid)','private.vibechat_classroom_send_allowed(uuid,uuid)','private.vibechat_group_member_eligible(uuid,uuid)']){
   assert.equal((await db.query("select has_function_privilege($1,$2,'EXECUTE') allowed",[role,fn])).rows[0].allowed,false)
  }
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_bind_classroom_group(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_classroom_scope(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_classroom_admitted(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_table_privilege($1,'private.vibechat_classroom_groups','SELECT') allowed",[role])).rows[0].allowed,false)
 }
 console.log('PASS: canonical school direct routing and revocation, private tuition routing, same-ID retries, shared unread/receipts, blocked and revoked access; live and standalone group same-message identity, legacy receipt preservation, teacher hide/report, raw-read denial, scoped group read/send, retry, close/pause, after-class history, enrollment and consent revocation, guest isolation, ordinary adult groups, push eligibility and private grants')
 }
} finally {await db.close()}

async function exerciseCrossSurfaceBrowser({db,rpc,teacher,a,outsider,room,group,student,kind='vc'}){
 const {createRequire}=await import('node:module')
 const {createServer}=await import('node:http')
 const require=createRequire(import.meta.url)
 const modules='/tmp/live-test/node_modules'
 const {build}=require(modules+'/esbuild')
 const {chromium}=require(modules+'/playwright')
 const identities={teacher,learner:a,outsider}
 const seeded=await rpc(teacher,'dm_send',room,null,{studentId:student,body:'Private browser initial message',requestId:crypto.randomUUID()})
 const directRoom=seeded.conversationId
 assert.ok(directRoom)
 assert.equal(seeded.conversationKind,kind)
 const directTable=kind==='tuition'?'public.vibetutor_lesson_messages':'public.vc_messages'
 const directColumn=kind==='tuition'?'invitation_id':'thread_id'
 const entry=`
 import React,{useCallback,useEffect,useState} from 'react'
 import {createRoot} from 'react-dom/client'
 import {LiveClassChat} from './components/live-classroom/LiveClassChat'
 import {LivePrivateChat} from './components/live-classroom/LivePrivateChat'
 import VibeChat from './components/vibechat/VibeChat'
 import VibeChatGroups from './components/vibechat/VibeChatGroups'
 import {useVibeChatOutbox} from './components/vibechat/useVibeChatOutbox'
 import {useVibeChatDrafts} from './components/vibechat/useVibeChatDrafts'
 import {getSupabaseClient} from '@/lib/supabase'
 const role=location.pathname.slice(1)
 const ids=${JSON.stringify(identities)}
 const room=${JSON.stringify(room)}
 function App(){
  const [version,setVersion]=useState(0)
  const refresh=useCallback(()=>setVersion(v=>v+1),[])
  const outbox=useVibeChatOutbox(ids[role],refresh)
  const drafts=useVibeChatDrafts(ids[role])
  useEffect(()=>{const timer=setInterval(refresh,1500);return()=>clearInterval(timer)},[refresh])
  const command=useCallback(async(action,id,version,payload)=>{
   const {data,error}=await getSupabaseClient().rpc('vibe_live_command',{action,id,version,payload})
   if(error)throw Object.assign(Error(error.code==='42501'?'LIVE_ACCESS_REVOKED':error.message),{code:error.code});return data
  },[])
  const privateMode=new URLSearchParams(location.search).has('private')
  if(privateMode)return role==='teacher'?<LivePrivateChat roomId={room} teacher recipient={{studentId:${JSON.stringify(student)},name:'Fixture learner'}} status="active" command={command} onClose={()=>{}}/>:<VibeChat/>
  return role==='teacher'||new URLSearchParams(location.search).has('live')?<LiveClassChat roomId={room} version={version} teacher={role==='teacher'} status="active" command={command} onClose={()=>{}}/>:
   <VibeChatGroups owner={ids[role]} adultEligible={false} refreshVersion={version} refresh={refresh} outbox={outbox} drafts={drafts}/>
 }
 createRoot(document.getElementById('root')).render(<App/>)
 `
 const bundle=await build({stdin:{contents:entry,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',nodePaths:[modules],define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBECHAT_VAPID_PUBLIC_KEY':'""','process.env.NEXT_PUBLIC_SUPABASE_URL':'"https://invalid.invalid"'},plugins:[{name:'loopback-chat-fixture',setup(b){
  b.onResolve({filter:/^(@\/lib\/supabase|next\/link|next\/navigation)$/},args=>({path:args.path,namespace:'fixture'}))
  b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'js',resolveDir:process.cwd(),contents:args.path==='next/link'?"import React from 'react'; export default function Link({children,...props}){return React.createElement('a',props,children)}":args.path==='next/navigation'?"export const useSearchParams=()=>new URLSearchParams(location.search)":`
   const rpc=(name,params)=>{const request=fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,params})}).then(r=>r.json());request.abortSignal=()=>request;return request}
   const ids=${JSON.stringify(identities)}
   const actor=ids[location.pathname.slice(1)]
   const channel=(name,options)=>{
    let timer,cursor=0,closed=false,busy=false
    const c={
     on:(_kind,event,fn)=>{if(event.event==='refresh')c.refresh=fn;if(event.event==='typing')c.typing=fn;return c},
     subscribe(fn){
      if(c.refresh){fn('SUBSCRIBED');timer=setInterval(c.refresh,1500);return c}
      if(options?.config?.private!==true){fn('CHANNEL_ERROR');return c}
      const poll=async()=>{
       if(closed||busy)return
       busy=true
       try{const {data,error}=await rpc('fixture_typing_poll',{name,cursor});if(closed)return;if(error){fn('CHANNEL_ERROR');return}fn('SUBSCRIBED');cursor=data.cursor;for(const event of data.events)c.typing?.({payload:event})}catch{}finally{busy=false}
      }
      void poll();timer=setInterval(poll,150);return c
     },
     send:async message=>{const {error}=await rpc('fixture_typing_send',{name,message});return error?'error':'ok'},
     close(){closed=true;clearInterval(timer)}
    };return c
   }
   const from=name=>{let q;const filters={};q={select:()=>q,eq:(k,v)=>{filters[k]=v;return q},is:(k,v)=>{filters[k]=v;return q},in:(k,v)=>{filters[k]=v;return q},limit:()=>q,order:()=>q,maybeSingle:()=>rpc('fixture_table',{name,filters,single:true}),then:(resolve,reject)=>rpc('fixture_table',{name,filters}).then(resolve,reject)};return q}
   const db={rpc,from,channel,removeChannel:async c=>c.close(),auth:{getUser:async()=>({data:{user:{id:actor,app_metadata:{}}},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}
   export const supabase=db
   export const getSupabaseClient=()=>db
  `}))
 }}]})
 const assets=new Map(bundle.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
 assert.ok(assets.has('/app.js')&&assets.has('/app.css'))
 let queue=Promise.resolve()
 const traces=[]
 const typingEvents=[]
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname
  if(assets.has(path)){res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css'});return res.end(assets.get(path))}
  const role=path.slice(1)
  if(req.method==='GET'&&Object.hasOwn(identities,role)){
   res.writeHead(200,{'Content-Type':'text/html','Set-Cookie':'role='+role+'; HttpOnly; SameSite=Strict; Path=/'})
   return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>')
  }
  const actor=identities[(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]]
  if(path!=='/rpc'||req.method!=='POST'||!actor){res.writeHead(403);return res.end()}
  let body='';for await(const part of req){body+=part;if(body.length>300000){res.writeHead(413);return res.end()}}
  const job=async()=>{
   try{
    const {name,params:p={}}=JSON.parse(body)
    let data
    if(name==='vibe_live_command')data=await rpc(actor,p.action,p.id,p.version,p.payload)
    else if(name==='fixture_typing_poll'||name==='fixture_typing_send'){
     await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor])
     await db.exec('set role authenticated')
     let allowed
     try{allowed=(await db.query('select private.vibechat_can_use_typing_topic($1) allowed',[p.name])).rows[0].allowed}finally{await db.exec('reset role')}
     if(!allowed)throw Object.assign(Error('Typing unavailable'),{code:'42501'})
     if(name==='fixture_typing_send'){
      assert.equal(p.message.type,'broadcast');assert.equal(p.message.event,'typing')
      assert.deepEqual(Object.keys(p.message.payload),['active']);assert.equal(typeof p.message.payload.active,'boolean')
      typingEvents.push({actor,topic:p.name,active:p.message.payload.active,at:Date.now()});data=true
     }else data={cursor:typingEvents.length,events:typingEvents.slice(p.cursor).filter(e=>e.actor!==actor&&e.topic===p.name&&Date.now()-e.at<3800).map(e=>({active:e.active}))}
    }else if(name==='fixture_table'){
     // Only the inbox discovery projection is a fixture adapter; real message reads,
     // sends, receipts and safety below use authenticated canonical SQL.
     await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor])
     const access=kind==='vc'&&(await db.query("select private.vibechat_room_peer('vc',$1) peer",[directRoom])).rows[0].peer
     let rows=[]
     if(p.name==='profiles')rows=[{role:actor===teacher?'teacher':'student',school_id:null}]
     if(p.name==='vc_participants'&&access)rows=[{thread_id:directRoom,last_read_at:null}]
     if(p.name==='vc_threads'&&access&&p.filters.id?.includes(directRoom))rows=(await db.query('select id,school_id,type,subject,context_tag,last_message_at,last_message_preview,created_at from public.vc_threads where id=$1',[directRoom])).rows
     data=p.single?rows[0]??null:rows
    }else if(name==='get_my_auth_access_state')data={role:actor===teacher?'teacher':'student',account_status:'active',is_anonymized:false}
    else if(name==='vibechat_presence_settings')data={eligible:false,enabled:false}
    else if(name==='vibechat_notification_preferences')data=false
    else if(kind==='tuition'&&['vibetutor_my_student_invites','vibetutor_student_inbox'].includes(name)){
     await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor])
     const peer=(await db.query("select private.vibechat_room_peer('tuition',$1) peer",[directRoom])).rows[0].peer
     data=peer&&((actor===teacher&&name==='vibetutor_my_student_invites')||(actor!==teacher&&name==='vibetutor_student_inbox'))?[{id:directRoom,status:'accepted',student:'Fixture learner',tutor:'Fixture tutor'}]:[]
    }else if(['vibetutor_my_student_invites','vibetutor_student_inbox','vibechat_my_chat_peers','vibechat_my_tuition_peers','vibechat_my_conversation_preferences'].includes(name))data=[]
    else{
     const args={
      vibechat_group_list:['select public.vibechat_group_list() as result',[]],
      vibechat_my_inbox_state:['select public.vibechat_my_inbox_state() as result',[]],
      vibechat_group_messages:['select public.vibechat_group_messages($1,$2,$3,$4) as result',[p.p_room,p.p_before,p.p_before_id,p.p_query]],
      vibechat_group_ack:['select public.vibechat_group_ack($1,$2) as result',[p.p_room,p.p_message]],
      vibechat_group_send:['select public.vibechat_group_send($1,$2,$3,$4) as result',[p.p_owner,p.p_room,p.p_operation,p.p_body]],
      vibechat_rich_messages:['select public.vibechat_rich_messages($1,$2) as result',[p.p_kind,p.p_room]],
      vibechat_send_rich:['select public.vibechat_send_rich($1,$2,$3,$4,$5,$6) as result',[p.p_owner,p.p_kind,p.p_room,p.p_operation,p.p_body,p.p_reply]],
      vibechat_ack_message:['select public.vibechat_ack_message($1,$2,$3,$4) as result',[p.p_kind,p.p_room,p.p_message,p.p_read]],
      vibechat_thread_safety:['select public.vibechat_thread_safety($1,$2) as result',[p.p_kind,p.p_room]]
     }[name]
     if(!args)throw Error('Unexpected RPC '+name)
     await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor])
     await db.exec('set role authenticated')
     try{data=(await db.query(...args)).rows[0].result}finally{await db.exec('reset role')}
    }
    traces.push({actor,name,action:p.action,data})
    return {data,error:null}
   }catch(e){return {data:null,error:{code:e.code,message:e.message}}}
  }
  const done=queue.then(job);queue=done.then(()=>undefined,()=>undefined)
  const response=await done
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(response))
 })
 let browser
 try{
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
  browser=await chromium.launch({headless:true})
  const origin='http://127.0.0.1:'+server.address().port
  const errors=[]
  const open=async(role,width,search='')=>{
   const context=await browser.newContext({viewport:{width,height:780}})
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(role+': '+e.message))
   await page.goto(origin+'/'+role+search);return page
  }
  const t=await open('teacher',1024),l=await open('learner',390)
  const see=async(page,value)=>page.getByText(value,{exact:true}).filter({visible:true}).first().waitFor({state:'visible'})
  const groupRow=(await db.query('select subject as title from public.vc_threads where id=$1',[group])).rows[0]
  await l.getByRole('button',{name:new RegExp(groupRow.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).click()
  await l.getByRole('textbox',{name:'Group message'}).fill('Browser standalone to live')
  await l.getByRole('button',{name:'Send message',exact:true}).click()
  await see(t,'Browser standalone to live')
  await t.getByRole('textbox',{name:'Message the class'}).fill('Browser live to standalone')
  await t.getByRole('button',{name:'Send to class',exact:true}).click()
  await see(l,'Browser live to standalone')
  const rows=(await db.query("select id,body from public.vc_messages where thread_id=$1 and body like 'Browser %'",[group])).rows
  assert.equal(rows.length,2)
  for(const row of rows){
   assert.ok(traces.some(x=>x.name==='vibe_live_command'&&x.action==='chat_list'&&x.data?.messages?.some(m=>m.id===row.id)),'Live canonical identity '+row.body)
   assert.ok(traces.some(x=>x.name==='vibechat_group_messages'&&x.data?.some(m=>m.id===row.id)),'Standalone canonical identity '+row.body)
  }
  // Losing the network must not close the active group or discard the draft.
  await l.context().setOffline(true)
  await l.getByRole('textbox',{name:'Group message'}).fill('Browser offline queued')
  await l.getByRole('button',{name:'Send message',exact:true}).click()
  await see(l,'Queued offline')
  await l.waitForTimeout(3500)
  await see(l,'Queued offline')
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Browser offline queued'",[group])).rows[0].n,0)
  await l.context().setOffline(false)
  await see(t,'Browser offline queued')
  await see(l,'Browser offline queued')
  await l.getByText('Queued offline',{exact:true}).waitFor({state:'hidden'})
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Browser offline queued'",[group])).rows[0].n,1)
  // Commit once, drop the HTTP acknowledgement, then retry with the same op ID.
  const retryOps=[]
  const dropAck=async route=>{
   const request=route.request().postDataJSON()
   if(request.name==='vibechat_group_send'&&request.params.p_body==='Browser lost acknowledgement'){
    retryOps.push(request.params.p_operation)
    if(retryOps.length===1){
     const response=await route.fetch()
     assert.ok((await response.json()).data,'The first attempt must commit before loss')
     await route.abort()
     return
    }
   }
   await route.continue()
  }
  await l.route('**/rpc',dropAck)
  await l.waitForTimeout(2200)
  await l.getByRole('textbox',{name:'Group message'}).fill('Browser lost acknowledgement')
  await l.getByRole('button',{name:'Send message',exact:true}).click()
  await see(t,'Browser lost acknowledgement')
  await l.waitForFunction(()=>!document.body.innerText.includes('Retrying…')&&!document.body.innerText.includes('Sending…'))
  assert.ok(retryOps.length>=2,'Lost acknowledgement must trigger retry')
  assert.equal(new Set(retryOps).size,1,'All attempts must use one operation ID')
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Browser lost acknowledgement'",[group])).rows[0].n,1)
  await l.unroute('**/rpc',dropAck)
  // Live-origin messages use the original classroom command and actor.
  await t.context().setOffline(true)
  await t.getByRole('textbox',{name:'Message the class'}).fill('Live queued while offline')
  await t.getByRole('button',{name:'Send to class',exact:true}).click()
  await see(t,'Queued offline')
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Live queued while offline'",[group])).rows[0].n,0)
  await t.context().setOffline(false)
  await see(l,'Live queued while offline')
  await t.getByText('Queued offline',{exact:true}).waitFor({state:'hidden'})
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Live queued while offline'",[group])).rows[0].n,1)
  const liveOps=[]
  const dropLiveAck=async route=>{
   const request=route.request().postDataJSON()
   if(request.name==='vibe_live_command'&&request.params.action==='chat_send'&&request.params.payload.body==='Live lost acknowledgement'){
    liveOps.push(request.params.payload.requestId)
    assert.equal(request.params.payload.queueOwner,teacher)
    if(liveOps.length===1){
     const response=await route.fetch()
     assert.ok((await response.json()).data)
     await route.abort()
     return
    }
   }
   await route.continue()
  }
  await t.route('**/rpc',dropLiveAck)
  await t.waitForTimeout(2200)
  await t.getByRole('textbox',{name:'Message the class'}).fill('Live lost acknowledgement')
  await t.getByRole('button',{name:'Send to class',exact:true}).click()
  await see(l,'Live lost acknowledgement')
  await t.waitForFunction(()=>!document.body.innerText.includes('Retrying…')&&!document.body.innerText.includes('Sending…'))
  assert.ok(liveOps.length>=2)
  assert.equal(new Set(liveOps).size,1)
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Live lost acknowledgement'",[group])).rows[0].n,1)
  await t.unroute('**/rpc',dropLiveAck)
  await t.context().setOffline(true)
  await t.getByRole('textbox',{name:'Message the class'}).fill('Live queued before closure')
  await t.getByRole('button',{name:'Send to class',exact:true}).click()
  await see(t,'Queued offline')
  await rpc(teacher,'chat_toggle',room,null,{enabled:false})
  await t.context().setOffline(false)
  await see(t,'Needs attention')
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Live queued before closure'",[group])).rows[0].n,0)
  await t.getByRole('button',{name:'Remove',exact:true}).click()
  await t.getByRole('button',{name:'Chat settings',exact:true}).click()
  const classMessaging=t.getByRole('switch',{name:'Class messaging',exact:true})
  await t.locator('[role="switch"][aria-label="Class messaging"][aria-checked="false"]').waitFor()
  await classMessaging.click()
  await t.locator('[role="switch"][aria-label="Class messaging"][aria-checked="true"]').waitFor()
  await t.getByRole('button',{name:'Done',exact:true}).click()
  await assert.rejects(rpc(teacher,'chat_send',room,null,{body:'Wrong queue actor',requestId:crypto.randomUUID(),queueOwner:a}),/live_not_authorized/)

  await t.getByRole('button',{name:'Chat settings',exact:true}).click()
  await t.locator('[role="switch"][aria-label="Class messaging"][aria-checked="true"]').waitFor()
  await classMessaging.click()
  await t.locator('[role="switch"][aria-label="Class messaging"][aria-checked="false"]').waitFor()
  await t.getByRole('button',{name:'Done',exact:true}).click()
  await see(t,'Class messaging is paused.')
  await l.getByRole('textbox',{name:'Group message'}).fill('Browser blocked by moderation')
  await l.getByRole('button',{name:'Send message',exact:true}).click()
  await see(l,'Needs attention')
  assert.equal((await db.query("select count(*)::int n from public.vc_messages where thread_id=$1 and body='Browser blocked by moderation'",[group])).rows[0].n,0)
  const outside=await open('outsider',390)
  await see(outside,'No groups yet.')
  await l.context().close() // No other focused group view may acknowledge the new notification.
  const privateTeacher=await open('teacher',1024,'?private=1')
  const privateLearner=await open('learner',390,'?private=1&thread='+kind+':'+directRoom)
  await see(privateLearner,'Private browser initial message')
  // Check real viewport geometry rather than relying on CSS source strings.
  for(const width of [320,390,768,1024,1440]){
   await privateLearner.setViewportSize({width,height:780})
   const result=await privateLearner.evaluate(()=>{
    const button=document.querySelector('button[aria-label="Send message"]')
    const textarea=document.querySelector('textarea[aria-label="Message"]')
    const tab=document.querySelector('nav[aria-label="VibeChat sections"]')
    const bounds=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}}
    return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,send:bounds(button),composer:bounds(textarea),tabs:[...tab.querySelectorAll('button')].map(bounds),font:parseFloat(getComputedStyle(textarea).fontSize)}
   })
   assert.ok(result.documentWidth<=width+1,'No horizontal page overflow at '+width+': '+JSON.stringify(result))
   assert.ok(result.send.width>=44&&result.send.height>=44,'Accessible send target at '+width)
   assert.ok(result.composer.left>=0&&result.composer.right<=width&&result.composer.bottom<=780,'Composer remains visible at '+width)
   assert.ok(result.tabs.every(tab=>tab.left>=0&&tab.right<=width&&tab.height>=44),'Navigation fits with 44px targets at '+width)
   assert.ok(result.font>=(width<768?16:14),'Composer font size at '+width)

  }
  await privateLearner.setViewportSize({width:390,height:780})

  const composer=privateLearner.getByRole('textbox',{name:'Message',exact:true})
  await composer.focus()
  const focus=await composer.evaluate(e=>({style:getComputedStyle(e).outlineStyle,width:parseFloat(getComputedStyle(e).outlineWidth)}))
  assert.notEqual(focus.style,'none')
  assert.ok(focus.width>=2)
  const typingLatency=[]
  for(let i=0;i<30;i++){
   const start=performance.now()
   await composer.fill('Typing responsiveness '+i)
   assert.equal(await composer.inputValue(),'Typing responsiveness '+i)
   typingLatency.push(performance.now()-start)
  }
  typingLatency.sort((a,b)=>a-b)
  const typingP95=typingLatency[Math.ceil(typingLatency.length*.95)-1]
  console.log('Local composer typing p95 (30 Playwright fill/read trials, no network profile): '+typingP95.toFixed(1)+'ms')
  assert.ok(typingP95<=200,'Local composer responsiveness exceeds 200ms')
  await composer.fill('Mobile keyboard')
  await composer.press('Enter')
  assert.equal(await composer.inputValue(),'Mobile keyboard\n','Mobile Enter must not send')
  await composer.fill('')
  await privateLearner.setViewportSize({width:1024,height:780})
  await composer.fill('Desktop multiline')
  await composer.press('Shift+Enter')
  assert.equal(await composer.inputValue(),'Desktop multiline\n','Shift+Enter must preserve a newline')
  await composer.evaluate(e=>e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,isComposing:true})))
  assert.equal(await composer.inputValue(),'Desktop multiline\n','IME composition must not submit')
  await composer.fill('')
  await privateLearner.setViewportSize({width:390,height:780})

  // Observe group notifications while the full standalone app is on Chats.
  await rpc(teacher,'chat_toggle',room,null,{enabled:true})
  await rpc(teacher,'chat_send',room,null,{body:'Group notification while reading private chat',requestId:crypto.randomUUID()})
  const groupBadge=privateLearner.getByRole('button',{name:/Groups/}).locator('[aria-label$="unread group messages"]')
  assert.ok((await rpc(a,'get',room)).chatUnread>0)
  await groupBadge.waitFor({state:'visible'})
  await privateLearner.getByRole('button',{name:/Groups/}).click()
  await privateLearner.getByRole('button',{name:new RegExp(groupRow.title)}).click()
  await see(privateLearner,'Group notification while reading private chat')
  await groupBadge.waitFor({state:'hidden'})
  assert.equal((await rpc(a,'get',room)).chatUnread,0)
  await privateLearner.getByRole('button',{name:'Chats',exact:true}).click()
  await see(privateLearner,'Private browser initial message')

  await privateLearner.getByRole('textbox',{name:'Message',exact:true}).fill('Typing from standalone')
  await see(privateTeacher,'Fixture learner is typing…')
  await privateLearner.getByRole('textbox',{name:'Message',exact:true}).fill('')
  await privateTeacher.getByText('Fixture learner is typing…',{exact:true}).waitFor({state:'hidden'})
  await privateTeacher.getByRole('textbox',{name:'Private message',exact:true}).fill('Typing from live')
  await privateLearner.getByText('Typing…',{exact:true}).filter({visible:true}).first().waitFor({state:'visible'})
  await privateTeacher.getByRole('textbox',{name:'Private message',exact:true}).fill('')
  await privateLearner.getByText('Typing…',{exact:true}).first().waitFor({state:'hidden'})
  assert.ok(typingEvents.some(e=>e.actor===a&&e.topic==='vibechat:'+kind+':'+directRoom&&e.active))
  assert.ok(typingEvents.some(e=>e.actor===teacher&&e.topic==='vibechat:'+kind+':'+directRoom&&e.active))
  assert.ok(!traces.some(e=>e.action==='dm_typing'),'Persistent conversation must not use session-local typing')
  await privateLearner.getByRole('textbox',{name:'Message',exact:true}).fill('Private browser standalone reply')
  await privateLearner.getByRole('button',{name:'Send message',exact:true}).click()
  await see(privateTeacher,'Private browser standalone reply')
  await privateTeacher.getByRole('textbox',{name:'Private message',exact:true}).fill('Private browser teacher reply')
  await privateTeacher.getByRole('button',{name:'Send privately',exact:true}).click()
  await see(privateLearner,'Private browser teacher reply')
  const privateRows=(await db.query("select id,body from "+directTable+" where "+directColumn+"=$1 and body like 'Private browser %'",[directRoom])).rows
  assert.equal(privateRows.length,3)
  for(const row of privateRows){
   assert.ok(traces.some(x=>x.name==='vibe_live_command'&&['dm_list','dm_send','dm_read'].includes(x.action)&&x.data?.messages?.some(m=>m.id===row.id)),'Live private ID '+row.body)
   assert.ok(traces.some(x=>x.name==='vibechat_rich_messages'&&x.data?.some(m=>m.id===row.id)),'Standalone private ID '+row.body)
  }
  await privateTeacher.context().setOffline(true)
  await privateTeacher.getByRole('textbox',{name:'Private message',exact:true}).fill('Live private queued offline')
  await privateTeacher.getByRole('button',{name:'Send privately',exact:true}).click()
  await see(privateTeacher,'Queued offline')
  await privateTeacher.context().setOffline(false)
  await see(privateLearner,'Live private queued offline')
  await privateTeacher.getByText('Queued offline',{exact:true}).waitFor({state:'hidden'})
  assert.equal((await db.query("select count(*)::int n from "+directTable+" where "+directColumn+"=$1 and body='Live private queued offline'",[directRoom])).rows[0].n,1)
  await assert.rejects(rpc(teacher,'dm_send',room,null,{studentId:student,body:'Wrong private queue actor',requestId:crypto.randomUUID(),queueOwner:a}),/live_not_authorized/)
  const privateOutsider=await open('outsider',1024,'?private=1&thread='+kind+':'+directRoom)
  await see(privateOutsider,'Select a conversation to read or send a message.')
  assert.equal(await privateOutsider.getByText('Private browser teacher reply',{exact:true}).count(),0)
  const denied=await privateOutsider.evaluate(async topic=>(await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'fixture_typing_poll',params:{name:topic,cursor:0}})})).json(),'vibechat:'+kind+':'+directRoom)
  assert.equal(denied.error?.code,'42501')
  // Live view must remove previously rendered history when membership is lost.
  const liveLearner=await open('learner',390,'?live=1')
  await see(liveLearner,'Group notification while reading private chat')
  await rpc(teacher,'chat_send',room,null,{body:'Live read clears shared unread',requestId:crypto.randomUUID()})
  await liveLearner.bringToFront()
  await see(liveLearner,'Live read clears shared unread')
  await liveLearner.waitForFunction(async roomId=>{
    const r=await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'vibe_live_command',params:{action:'get',id:roomId,version:null,payload:{}}})})
    return (await r.json()).data?.chatUnread===0
  },room)

  await db.query('update public.vc_participants set left_at=now() where thread_id=$1 and profile_id=$2',[group,a])
  await see(liveLearner,'Class chat is unavailable for this account.')
  assert.equal(await liveLearner.getByText('Group notification while reading private chat',{exact:true}).count(),0)
  assert.equal(await liveLearner.getByRole('textbox',{name:'Message the class'}).count(),0)
  await assert.rejects(rpc(a,'chat_send',room,null,{body:'Forbidden split browser chat',requestId:crypto.randomUUID()}),/live_chat_scope_unavailable/)
  assert.equal((await rpc(a,'get',room)).id,room)
  if(kind==='tuition'){
   await db.query("update public.vibetutor_student_invitations set status='revoked' where id=$1",[directRoom])
   await privateTeacher.bringToFront()
   await see(privateTeacher,'Classroom access is no longer available.')
   assert.equal(await privateTeacher.getByText('Private browser teacher reply',{exact:true}).count(),0)
   assert.equal(await privateTeacher.getByRole('textbox',{name:'Private message'}).count(),0)
   await privateLearner.bringToFront()
   await privateLearner.getByText('Private browser teacher reply',{exact:true}).waitFor({state:'hidden'})
   assert.equal(await privateLearner.getByRole('textbox',{name:'Message',exact:true}).count(),0)
  }
  assert.deepEqual(errors,[])
  console.log('PASS: real LiveClassChat, LivePrivateChat, VibeChatGroups and VibeChat browser components, group and '+kind+' private messaging both directions, same persisted IDs, offline retry, moderation and outsider isolation; loopback RPC and polling harness')
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
}
