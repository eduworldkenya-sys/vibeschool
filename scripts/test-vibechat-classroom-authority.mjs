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
 await db.exec(readFileSync(new URL('../supabase/migrations/20261129201115_vibechat_classroom_scope_authority.sql',import.meta.url),'utf8'))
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
 const group=await bind(teacher,r.id)
 assert.ok(group)
 assert.equal(await bind(teacher,r.id),group)
 assert.equal((await db.query('select count(*)::int n from public.vc_threads')).rows[0].n,1)
 assert.equal((await db.query('select count(*)::int n from public.vc_participants where thread_id=$1',[group])).rows[0].n,3)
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
 assert.equal(await scope(teacher,open.id),null)
 for(const role of ['anon','authenticated']){
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_bind_classroom_group(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_classroom_scope(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_function_privilege($1,'private.vibechat_classroom_admitted(uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false)
  assert.equal((await db.query("select has_table_privilege($1,'private.vibechat_classroom_groups','SELECT') allowed",[role])).rows[0].allowed,false)
 }
 console.log('PASS: canonical thread reuse, real group admission, no rehearsal or single-learner groups, foreign identity denial, deliberate departure, repeat lesson, revocation, private grants')
} finally {await db.close()}
