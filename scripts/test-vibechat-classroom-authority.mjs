import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,rpc,id,teacher,a,b,outsider,otherTeacher,solo}=await createLiveFixture()
try {
 // Use the committed canonical table definitions in the disposable fixture.
 const baseline=readFileSync(new URL('../supabase/migrations/20260520000000_timetable_foundation_baseline.sql',import.meta.url),'utf8')
 const start=baseline.indexOf('create table if not exists public.vc_threads (')
 const stop=baseline.indexOf('-- Pre-tracking Teacher OS',start)
 assert.ok(start>=0&&stop>start)
 await db.exec('create schema private; create table public.schools(id uuid primary key);')
 await db.exec(baseline.slice(start,stop))
 await db.exec("alter table public.vc_threads drop constraint vc_threads_type_check; alter table public.vc_threads add constraint vc_threads_type_check check(type in ('direct','circular','group')); alter table public.vc_threads add column student_id uuid references public.students(id);")
 // Install the exact predecessor functions and table definitions used by the new migration.
 const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
 const section=(sql,start,end)=>{const a=sql.indexOf(start),b=sql.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return sql.slice(a,b)}
 const fn=(sql,name)=>section(sql,'create or replace function '+name+'(','revoke all on function '+name+'(')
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
 await db.exec(migration('20261129201115_vibechat_classroom_scope_authority.sql'))

 const run=async(who,fn,room)=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??''])
  return (await db.query('select private.'+fn+'($1) as result',[room])).rows[0].result
 }
 const scope=(who,room)=>run(who,'vibechat_classroom_scope',room)
 const bind=(who,room)=>run(who,'vibechat_bind_classroom_group',room)
 const r=await rpc(teacher,'start',null,null,{title:'Maths'})
 assert.equal(await bind(teacher,r.id),null,'rehearsal/empty session creates no group')
 await rpc(a,'join',r.id)
 assert.equal(await bind(teacher,r.id),null,'one learner does not create a group')
 await rpc(b,'join',r.id)
 const key=await scope(teacher,r.id)
 assert.ok(key.startsWith('school:'))
 assert.equal(await scope(a,r.id),key)
 for(const who of [outsider,otherTeacher,null])assert.equal(await scope(who,r.id),null)
 await assert.rejects(bind(a,r.id),/Classroom group unavailable/)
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
 await db.query('update public.student_classes set is_current=false where student_id=$1',[id(31)])
 assert.equal(await member(group,b),false,'revoked enrollment invalidates a still-joined membership')
 await assert.rejects(messages(b,group),/Group unavailable/)
 await db.query('update public.student_classes set is_current=true where student_id=$1',[id(31)])
 assert.equal(await member(group,b),true)
 assert.equal(await member(group,outsider),false)
 assert.equal(await member(group,otherTeacher),false)
 await db.query("update vibe_live.sessions set chat_enabled=false where id=$1",[r.id])
 await assert.rejects(send(a,group,id(90),'closed'),/Group unavailable/)
 await db.query("update vibe_live.sessions set chat_enabled=true where id=$1",[r.id])
 const message=await send(a,group,id(90),'shared text')
 assert.equal(await send(a,group,id(90),'shared text'),message)
 await assert.rejects(send(a,group,id(90),'different text'),/Operation key already used/)
 assert.equal((await messages(b,group))[0].id,message)
 const pushMember=async(who,room)=>(await db.query("select private.vibechat_push_member($1,'vc',$2) allowed",[who,room])).rows[0].allowed
 assert.equal(await pushMember(b,group),true)
 assert.equal(await pushMember(outsider,group),false)
 await db.query('update public.student_classes set is_current=false where student_id=$1',[id(31)])
 assert.equal(await pushMember(b,group),false)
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
 await assert.rejects(db.query('select public.vibechat_group_invite($1,array[$2::uuid])',[group,otherTeacher]),/Only the group owner/)
 await db.query("update vibe_live.sessions set status='paused' where id=$1",[r.id])
 await assert.rejects(send(a,group,id(91),'paused'),/Group unavailable/)
 await db.query("update vibe_live.sessions set status='active' where id=$1",[r.id])
 // A deliberately departed member is not silently restored.
 await db.query('update public.vc_participants set left_at=now() where thread_id=$1 and profile_id=$2',[group,b])
 assert.equal(await bind(teacher,r.id),group)
 assert.ok((await db.query('select left_at from public.vc_participants where thread_id=$1 and profile_id=$2',[group,b])).rows[0].left_at)
 // A second lesson uses the same group, not a copied conversation.
 await db.query("update vibe_live.sessions set status='ended',created_at=now()-interval '11 seconds' where id=$1",[r.id])
 assert.equal(await bind(teacher,r.id),null)
 const r2=await rpc(teacher,'start',null,null,{title:'Different title'})
 await rpc(a,'join',r2.id);await rpc(b,'join',r2.id)
 assert.equal(await bind(teacher,r2.id),group)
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
 // Existing consent-backed named tuition groups reuse their own scope, never a school thread.
 const unscoped=(who,action,room=null,version=null,payload={})=>rpc(who,action,room,version,payload,null)
 const tuition=await unscoped(teacher,'start',null,null,{mode:'tuition',groupId:id(50),title:'Maths'})
 await unscoped(a,'join',tuition.id);await unscoped(solo,'join',tuition.id)
 await assert.rejects(unscoped(b,'join',tuition.id),/not_authorized/)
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
 const openKey=await scope(teacher,open.id)
 assert.equal(openKey,'session:'+open.id)
 assert.equal(await scope(outsider,open.id),null,'admitted guest is not a persistent chat member')
 const openGroup=await bind(teacher,open.id)
 assert.ok(openGroup);assert.notEqual(openGroup,tuitionGroup)
 assert.equal((await db.query('select count(*)::int n from public.vc_participants where thread_id=$1 and profile_id=$2',[openGroup,outsider])).rows[0].n,0)
 await db.query("update public.vibetutor_student_invitations set status='revoked' where id=$1",[id(40)])
 assert.equal(await scope(a,open.id),null)
 assert.equal(await member(openGroup,a),false)
 assert.equal(await pushMember(a,openGroup),false)
 assert.equal(await member(tuitionGroup,a),false)
 await assert.rejects(messages(a,openGroup),/Group unavailable/)
 assert.equal(await scope(teacher,open.id),null)
 // Owner departure closes the mapped room; a later bind cannot revive it.
 await db.query('update public.vc_participants set left_at=now() where thread_id=$1 and profile_id=$2',[openGroup,teacher])
 assert.equal(await member(openGroup,solo),false)
 await db.query("update public.vibetutor_student_invitations set status='accepted' where id=$1",[id(40)])
 assert.equal(await bind(teacher,open.id),null)
 for(const role of ['anon','authenticated']){
  for(const fn of ['private.vibechat_classroom_member(uuid,uuid)','private.vibechat_classroom_send_allowed(uuid,uuid)','private.vibechat_group_member_eligible(uuid,uuid)']){
   assert.equal((await db.query("select has_function_privilege($1,$2,'EXECUTE') allowed",[role,fn])).rows[0].allowed,false)
  }
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_bind_classroom_group(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_classroom_scope(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_classroom_admitted(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_table_privilege($1,'private.vibechat_classroom_groups','SELECT') allowed",[role])).rows[0].allowed,false)
 }
 console.log('PASS: canonical scoped group read/send, same-ID retry, teacher close/pause, persistent after-class history, enrollment and consent revocation, guest isolation, ordinary adult groups, push eligibility and private grants')
} finally {await db.close()}
