import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runClassroomCommand,classroomRpcError,handleClassroomRequest} from '../lib/onlineteacherv3/classroom-commands.ts'
const account='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',room='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',device='cccccccc-cccc-4ccc-8ccc-cccccccccccc',student='dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const state=(patch={})=>({id:room,mode:'open',title:'Test',teacher:false,version:3,status:'active',participants:[],...patch})
function fixture(responses=[]){
  const calls=[]
  const invoke=async(...args)=>{calls.push(args);assert.ok(responses.length,'unexpected RPC');const next=responses.shift();if(next instanceof Error)throw next;return next}
  const run=(action,fields={})=>runClassroomCommand({expectedId:account,action,...fields},account,invoke)
  return {run,calls}
}
const reject=(promise,code)=>assert.rejects(promise,e=>e.code===code)
test('start fixes open mode, default unlisted and server-derived teacher role',async()=>{
  const f=fixture([state({teacher:true})]);const result=await f.run('start',{title:' Test '})
  assert.equal(result.role,'teacher');assert.deepEqual(f.calls,[['start',null,null,{host:true,mode:'open',groupId:null,title:'Test',discoveryVisibility:'unlisted'}]])
})
test('caller role, account or extra payload cannot control authority',async()=>{
  const f=fixture();await reject(f.run('get',{roomId:room,presenceDeviceId:device,host:true}),'INVALID_REQUEST')
  await reject(f.run('start',{title:'x',expectedId:student}),'ACCOUNT_CHANGED')
  await reject(f.run('constructor'),'UNKNOWN_ACTION');await reject(f.run('join',{roomId:'no',presenceDeviceId:device}),'INVALID_IDENTIFIER')
  assert.equal(f.calls.length,0)
})
test('waiting states do not imply membership or connection',async()=>{
  for(const phase of [null,'pending','admitted','denied']){
    const f=fixture([{status:phase}]);assert.deepEqual(await f.run('wait_status',{roomId:room}),{roomId:room,phase:phase??'not_requested'});assert.equal(f.calls.length,1)
  }
})
test('pending and denied joins never call membership mutation',async()=>{
  for(const [status,code] of [['pending','ADMISSION_REQUIRED'],[null,'ADMISSION_REQUIRED'],['denied','ADMISSION_DENIED']]){
    const f=fixture([{status}]);await reject(f.run('join',{roomId:room,presenceDeviceId:device}),code);assert.equal(f.calls.length,1)
  }
})
test('admitted join calls canonical registration, retry uses same device',async()=>{
  const f=fixture([{status:'admitted'},state(),{status:'admitted'},state()])
  for(let i=0;i<2;i++){const result=await f.run('join',{roomId:room,presenceDeviceId:device});assert.equal(result.phase,'registered');assert.equal(result.role,'viber');assert.equal(result.capabilities.end,false)}
  assert.deepEqual(f.calls[1],f.calls[3]);assert.deepEqual(f.calls[1],['join',room,null,{host:false,presenceDeviceId:device}])
})
test('wrong room, wrong mode, and forged provider role fail closed',async()=>{
  for(const [row,code] of [[state({id:student}),'ROOM_MISMATCH'],[state({mode:'tuition'}),'ROOM_MISMATCH'],[state({teacher:true}),'ACCESS_DENIED'],[state({status:'ended'}),'ROOM_ENDED']]){
    const f=fixture([{status:'admitted'},row]);await reject(f.run('join',{roomId:room,presenceDeviceId:device}),code)
  }
})
test('get derives role and terminal phase from server; does not leak provider extras',async()=>{
  for(const teacher of [true,false]){
    const f=fixture([state({teacher,privateNotes:'private',status:'ended'})]);const result=await f.run('get',{roomId:room,presenceDeviceId:device})
    assert.equal(result.role,teacher?'teacher':'viber');assert.equal(result.phase,'ended');assert.equal(result.capabilities.end,false);assert.equal('privateNotes' in result,false)
  }
})
test('registered snapshot allowlists prompt/history, reveal and cue fields for each role',async()=>{
  const prompt={id:student,kind:'quiz',body:'Question',answerKey:'secret',revealed:false,privateNotes:'never'}
  const cue={promptId:student,mode:'pointer',x:200,y:500,remainingMs:2500,private:'never'}
  const row=state({prompt,history:[{...prompt,position:1,createdAt:'now'}],presentedPromptId:student,presentedSeq:8,presentedScrollRatio:.5,presentationCue:cue,ownNote:'private'})
  for(const teacher of [true,false]){
    const f=fixture([{...row,teacher}]);const x=await f.run('get',{roomId:room,presenceDeviceId:device})
    assert.equal(x.mode,'open');assert.equal(x.presentedSeq,8);assert.equal(x.presentedScrollRatio,.5)
    assert.deepEqual(x.prompt,{id:student,kind:'quiz',body:'Question',answerKey:teacher?'secret':null,revealed:false})
    assert.equal(x.history[0].answerKey,teacher?'secret':null);assert.equal('privateNotes' in x.history[0],false)
    assert.deepEqual(x.presentationCue,{promptId:student,mode:'pointer',x:200,y:500,remainingMs:2500})
    assert.equal('ownNote' in x,false)
  }
  const revealed={...prompt,revealed:true}
  const f=fixture([{...row,prompt:revealed,history:[{...revealed,position:1,createdAt:'now'}]}])
  assert.equal((await f.run('get',{roomId:room,presenceDeviceId:device})).prompt.answerKey,'secret')
})
test('malformed snapshot fails closed; stale, blank, paused and ended cues clear',async()=>{
  const prompt={id:student,kind:'teach',body:'Page',answerKey:null,revealed:false}
  const cue={promptId:student,mode:'spotlight',x:200,y:500,remainingMs:1000}
  for(const patch of [{presentationBlank:true},{status:'paused'},{status:'ended'},{presentationCue:{...cue,promptId:room}},{presentationCue:{...cue,remainingMs:0}}]){
    const f=fixture([state({prompt,presentationCue:cue,...patch})])
    assert.equal((await f.run('get',{roomId:room,presenceDeviceId:device})).presentationCue,null)
  }
  for(const patch of [{prompt:{...prompt,kind:'private'}},{presentedSeq:-1},{presentedScrollRatio:2},{presentedPromptId:room},{history:[{...prompt,position:0,createdAt:'now'}]}]){
    const f=fixture([state({prompt,...patch})]);await reject(f.run('get',{roomId:room,presenceDeviceId:device}),'INVALID_RESPONSE')
  }
  const wait=fixture([{status:'pending',prompt,history:[prompt]}])
  assert.deepEqual(await wait.run('wait_status',{roomId:room}),{roomId:room,phase:'pending'})
})
test('Viber cannot admit, acknowledge, list waiting or end',async()=>{
  for(const [action,fields] of [['wait_decide',{studentId:student,admit:true}],['ack',{studentId:student}],['wait_list',{}],['end',{version:3}]]){
    const f=fixture([state()]);await reject(f.run(action,{roomId:room,...fields}),'ACCESS_DENIED');assert.equal(f.calls.length,1)
  }
})
test('teacher admission and target are canonical; malformed inputs cause zero RPCs',async()=>{
  const f=fixture([state({teacher:true}),{decided:true}]);assert.deepEqual(await f.run('wait_decide',{roomId:room,studentId:student,admit:true}),{roomId:room,decided:true})
  assert.deepEqual(f.calls[1],['wait_decide',room,null,{host:true,studentId:student,admit:true}])
  const bad=fixture();await reject(bad.run('wait_decide',{roomId:room,studentId:student,admit:'true'}),'INVALID_REQUEST');assert.equal(bad.calls.length,0)
})
test('waiting list keeps only canonical name, target and timestamp',async()=>{
  const f=fixture([state({teacher:true}),{requests:[{studentId:student,name:'@viber',requestedAt:'now',secret:'x'}]}])
  assert.deepEqual(await f.run('wait_list',{roomId:room}),{roomId:room,requests:[{studentId:student,name:'@viber',requestedAt:'now'}]})
})
test('hand raise/lower are Viber-only and preserve device scope',async()=>{
  for(const action of ['help','lower']){
    const f=fixture([state(),state()]);await f.run(action,{roomId:room,presenceDeviceId:device});assert.deepEqual(f.calls[1],[action,room,null,{host:false,presenceDeviceId:device}])
    const host=fixture([state({teacher:true})]);await reject(host.run(action,{roomId:room,presenceDeviceId:device}),'ACCESS_DENIED');assert.equal(host.calls.length,1)
  }
})
test('presence observation is explicit, scoped and never a join',async()=>{
  const fields={roomId:room,presenceDeviceId:device}
  const f=fixture([state(),state(),state()])
  await f.run('get',fields)
  await f.run('get',{...fields,observePresence:true})
  assert.deepEqual(f.calls,[['get',room,null,{host:false,presenceDeviceId:device}],['get',room,null,{host:false,presenceDeviceId:device}],['get',room,null,{host:false,presenceDeviceId:device,observePresence:true}]])
  for(const patch of [{teacher:true},{status:'ended'}]){
    const x=fixture([state(patch)]);await x.run('get',{...fields,observePresence:true});assert.equal(x.calls.length,1)
  }
  const invalid=fixture();await reject(invalid.run('get',{...fields,observePresence:'true'}),'INVALID_REQUEST');assert.equal(invalid.calls.length,0)
  const foreign=fixture([state({mode:'school'})]);await reject(foreign.run('get',{...fields,observePresence:true}),'ROOM_MISMATCH');assert.equal(foreign.calls.length,1)
  const raced=fixture([state(),state({id:student})]);await reject(raced.run('get',{...fields,observePresence:true}),'ROOM_MISMATCH')
})
test('explicit leave is device scoped; read does not automatically rejoin',async()=>{
  const f=fixture([state(),{left:true},state()]);assert.equal((await f.run('leave',{roomId:room,presenceDeviceId:device})).phase,'left');assert.deepEqual(f.calls[1],['leave',room,null,{host:false,presenceDeviceId:device}])
  await f.run('get',{roomId:room,presenceDeviceId:device});assert.deepEqual(f.calls.map(x=>x[0]),['get','leave','get'])
})
test('stale end, ended room, and explicit version enforcement',async()=>{
  const stale=fixture([state({teacher:true,version:4})]);await reject(stale.run('end',{roomId:room,version:3}),'STATE_CHANGED');assert.equal(stale.calls.length,1)
  const f=fixture([state({teacher:true}),state({teacher:true,status:'ended',version:4}),state({teacher:true,status:'ended',version:4})]);assert.equal((await f.run('end',{roomId:room,version:3})).phase,'ended');assert.equal((await f.run('end',{roomId:room,version:3})).phase,'ended');assert.equal(f.calls.length,3);assert.equal(f.calls[1][2],3)
})
test('non-open and ended preflight prevents mutating a different classroom',async()=>{
  const f=fixture([state({mode:'school'})]);await reject(f.run('help',{roomId:room,presenceDeviceId:device}),'ROOM_MISMATCH');assert.equal(f.calls.length,1)
  const e=fixture([state({status:'ended'})]);await reject(e.run('help',{roomId:room,presenceDeviceId:device}),'ROOM_ENDED');assert.equal(e.calls.length,1)
})
test('provider errors are typed, never expose raw details or silently retry',async()=>{
  assert.equal(classroomRpcError({code:'42501',message:'private'}).code,'ACCESS_DENIED')
  assert.equal(classroomRpcError({message:'live_waiting_approval_required'}).code,'ADMISSION_REQUIRED')
  assert.equal(classroomRpcError({message:'live_session_closed'}).code,'ROOM_ENDED')
  assert.equal(classroomRpcError({message:'backend secret'}).code,'TEMPORARILY_UNAVAILABLE')
  const f=fixture([{status:'admitted'},classroomRpcError({message:'live_waiting_approval_required'})]);await reject(f.run('join',{roomId:room,presenceDeviceId:device}),'ADMISSION_REQUIRED');assert.equal(f.calls.length,2)
})
test('route preserves existing feature, origin, account and RPC boundaries; no legacy import',()=>{
  const route=readFileSync('app/api/onlineteacherv3/classroom/route.ts','utf8')
  for(const text of ['NEXT_PUBLIC_VIBE_LIVE_ENABLED','req.nextUrl.origin','readV3Account(client)','account.id',"rpc('vibe_live_command'",'p_class_id:null',"eq('auth_user_id',account.id)"])assert.ok(route.includes(text),text)
  assert.doesNotMatch(route,/components\/live-classroom|onlineteacher(?:v1|v2)\//i)
})

test('teacher roster projects canonical presence and raise hand without private content',async()=>{
  const row=state({teacher:true,participants:[{studentId:student,name:'@viber',needsHelp:true,connection:'recent',joinedAt:'joined',lastSeenAt:'seen',answer:'private',ownNote:'private'}]})
  const f=fixture([row]);const result=await f.run('get',{roomId:room,presenceDeviceId:device})
  assert.deepEqual(result.participants,[{studentId:student,name:'@viber',needsHelp:true,connection:'recent',joinedAt:'joined',lastSeenAt:'seen'}])
  const v=fixture([state({needsHelp:true,handAckAt:'ack',participants:row.participants})]);const own=await v.run('get',{roomId:room,presenceDeviceId:device})
  assert.equal(own.needsHelp,true);assert.equal(own.handAckAt,'ack');assert.equal('participants' in own,false)
  const ended=fixture([state({...row,status:'ended'})]);const closed=await ended.run('get',{roomId:room,presenceDeviceId:device});assert.equal(closed.participants[0].connection,'ended');assert.equal(closed.participants[0].needsHelp,false)
})

test('HTTP boundary denies cross-origin, disabled, malformed, unauthenticated and account-switched requests before RPC',async()=>{
 const origin='https://classroom.example',principal={accountId:account,personId:student,username:'actual_viber',invoke:async()=>{assert.fail('RPC must not run')}}
 const request=(body,headers={})=>new Request(origin+'/api/onlineteacherv3/classroom',{method:'POST',headers:{origin,'content-type':'application/json',...headers},body})
 const checks=[
   [request('{}',{origin:'https://elsewhere.example'}),true,()=>assert.fail('resolve'),403,'INVALID_ORIGIN'],
   [request('{}'),false,()=>assert.fail('resolve'),503,'FEATURE_DISABLED'],
   [request('{'),true,()=>assert.fail('resolve'),400,'INVALID_REQUEST'],
   [request(' '.repeat(8193)),true,()=>assert.fail('resolve'),413,'REQUEST_TOO_LARGE'],
   [request('{}'),true,async()=>null,401,'SIGN_IN_REQUIRED'],
   [request(JSON.stringify({expectedId:student,action:'start',title:'x'})),true,async()=>principal,409,'ACCOUNT_CHANGED'],
 ]
 for(const [req,enabled,resolve,status,code] of checks){
   const res=await handleClassroomRequest(req,origin,enabled,resolve)
   assert.equal(res.status,status);assert.equal((await res.json()).code,code);assert.equal(res.headers.get('cache-control'),'private, no-store')
 }
})
test('HTTP success returns self-only canonical identity, never account UUID as participant key',async()=>{
 const origin='https://classroom.example'
 const res=await handleClassroomRequest(new Request(origin,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({expectedId:account,action:'start',title:'x'})}),origin,true,async()=>({accountId:account,personId:student,username:'actual_viber',invoke:async()=>state({teacher:true})}))
 assert.equal(res.status,200)
 const body=await res.json();assert.deepEqual(body.identity,{personId:student,username:'actual_viber'});assert.equal(body.data.role,'teacher')
})

test('metrics are allowlisted, nullable before migration, and malformed values fail closed',async()=>{
 const sample={teachingStartedAt:'2026-12-07T12:00:00Z',endedAt:null,sampledAt:'2026-12-07T12:01:00Z',elapsedSeconds:60,registeredParticipantCount:2}
 for(const teacher of [true,false]){
   const f=fixture([state({teacher,sessionMetrics:{...sample,roster:['private']}})])
   const x=await f.run('get',{roomId:room,presenceDeviceId:device})
   assert.deepEqual(x.sessionMetrics,sample)
   if(!teacher)assert.equal('participants' in x,false)
 }
 assert.equal((await fixture([state()]).run('get',{roomId:room,presenceDeviceId:device})).sessionMetrics,null)
 for(const patch of [{registeredParticipantCount:-1},{elapsedSeconds:-1},{sampledAt:'bad'},{teachingStartedAt:null}]){
   await reject(fixture([state({sessionMetrics:{...sample,...patch}})]).run('get',{roomId:room,presenceDeviceId:device}),'INVALID_RESPONSE')
 }
})

test('HTTP handler with actual migrated SQL: separate account/person IDs, admission, membership, hand, leave, return and authorization',async()=>{
 const {createLiveFixture,installUniversalViberFixture}=await import('./live-classroom-test-fixture.mjs')
 const {db,rpc,id,parent,otherTeacher,cpa}=await createLiveFixture({learning:true,publicStudio:true})
 try{
  const viber=id(99),denied=id(98),minor=id(97),viberPerson=id(199),deniedPerson=id(198),minorPerson=id(197),hostPerson=id(196),otherPerson=id(195)
  const presence=id(901)
  const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
  await db.exec("alter table storage.buckets add primary key(id); alter table storage.objects add column metadata jsonb; alter table storage.objects enable row level security;")
  for(const name of ['20261121073938_live_private_session_assets.sql','20261125000100_live_slide_study.sql'])await db.exec(migration(name))
  await db.query("insert into profiles(id,account_status,role,date_of_birth) values ($1,'active',null,date '1980-01-01'),($2,'active',null,date '1980-01-01'),($3,'active',null,date '2018-01-01')",[viber,denied,minor])
  await db.query("update profiles set date_of_birth=date '1980-01-01' where id in ($1,$2,$3)",[parent,otherTeacher,cpa])
  await db.query("update independent_learner_identities set age_band='adult' where user_id=$1",[cpa])
  for(const name of ['20261130140000_live_presentation_cue.sql','20261130140100_live_presentation_cue_blank.sql'])await db.exec(migration(name))
  await installUniversalViberFixture(db,[{account:viber,identity:viberPerson},{account:denied,identity:deniedPerson},{account:minor,identity:minorPerson,verified:false},{account:parent,identity:hostPerson},{account:otherTeacher,identity:otherPerson}],parent)
  const globalSql=migration('20261104150000_global_public_choice_profiles.sql')
  const start=globalSql.indexOf('create table if not exists public.global_public_profiles'),end=globalSql.indexOf('create table if not exists public.global_profile_follows',start)
  assert.ok(start>=0&&end>start);await db.exec(globalSql.slice(start,end))
  await db.exec("create view public.vibetutor_online_public_tutors as select profile_id,display_name from public.vibetutor_tutors where status='published'")
  const schedule=migration('20261202072856_online_scheduling_appointments.sql')
  const eventStart=schedule.indexOf('create table if not exists vibe_live.online_class_events'),eventEnd=schedule.indexOf('-- Candidate: private appointment agreement',eventStart)
  assert.ok(eventStart>=0&&eventEnd>eventStart);await db.exec(schedule.slice(eventStart,eventEnd))
  await db.exec(migration('20261203130814_v3_classroom_discovery_visibility.sql'))
  for(const name of ['20261202193200_vibeclass_session_archive.sql','20261202195000_vibeclass_archive_attendance_delivery.sql','20261203133700_vibeclass_archive_person_followup.sql'])await db.exec(migration(name))
  // The shared fixture installs the identity table but not its self-read RLS section.
  const identity=migration('20261123090000_unified_identity_foundation.sql')
  const policy=identity.match(/create policy vs_identity_self_read on public\.vs_identities[\s\S]*?;/i)?.[0]
  assert.ok(policy)
  await db.exec('alter table public.vs_identities enable row level security; revoke all on public.vs_identities from anon,authenticated; grant select on public.vs_identities to authenticated;'+policy)
  await db.query("update public.vs_identities set username='host_actual',display_name='Host Display' where id=$1",[hostPerson])
  await db.query("update public.vs_identities set username='viber_actual',display_name='Viber Display' where id=$1",[viberPerson])
  await db.query("update public.vs_identities set username=null,display_name='Unclaimed Display' where id=$1",[deniedPerson])
  // Apply the actual reserved migration; never patch the fixture view inline.
  await db.exec(migration('20261205070500_v3_classroom_canonical_username_projection.sql'))
  await db.exec(migration('20261207155000_v3_classroom_session_metrics.sql'))
  const grants=(await db.query("select has_table_privilege('authenticated','vibe_live.participant_directory','SELECT') as authenticated,has_table_privilege('anon','vibe_live.participant_directory','SELECT') as anon")).rows[0]
  assert.deepEqual(grants,{authenticated:false,anon:false})
  assert.equal((await db.query("select reloptions from pg_class where oid='vibe_live.participant_directory'::regclass")).rows[0].reloptions.includes('security_invoker=true'),true)
  assert.equal((await db.query("select count(*)::int n from public.students s join vibe_live.participant_directory d on d.id=s.id where d.name is distinct from s.name")).rows[0].n,0)
  const self=async who=>{
    await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+who+"',false)")
    try{return (await db.query('select id,username from public.vs_identities')).rows}
    finally{await db.exec('reset role')}
  }
  assert.deepEqual(await self(viber),[{id:viberPerson,username:'viber_actual'}])
  assert.deepEqual(await self(parent),[{id:hostPerson,username:'host_actual'}])
  const origin='https://classroom.example'
  const call=async(who,action,fields={},expected=who)=>{
    const request=new Request(origin+'/api/onlineteacherv3/classroom',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({expectedId:expected,action,...fields})})
    const response=await handleClassroomRequest(request,origin,true,async()=>{
      const rows=await self(who);assert.equal(rows.length,1)
      return {accountId:who,personId:rows[0].id,username:rows[0].username,invoke:async(a,r,v,p)=>{
        try{return await rpc(who,a,r,v,p,null)}catch(error){throw classroomRpcError(error)}
      }}
    })
    return {status:response.status,body:await response.json()}
  }
  const ok=async(...args)=>{const x=await call(...args);assert.equal(x.status,200,JSON.stringify(x.body));return x.body}
  const no=async(status,code,...args)=>{const x=await call(...args);assert.equal(x.status,status,JSON.stringify(x.body));assert.equal(x.body.code,code)}
  const started=await ok(parent,'start',{title:'SQL cross-account test'})
  assert.equal(started.data.role,'teacher');assert.deepEqual(started.identity,{personId:hostPerson,username:'host_actual'})
  assert.equal(started.data.sessionMetrics.registeredParticipantCount,0)
  assert.ok(started.data.sessionMetrics.teachingStartedAt)
  const roomId=started.data.roomId
  const scope={roomId},deviceScope={roomId,presenceDeviceId:presence}
  assert.equal((await db.query('select discovery_visibility from vibe_live.sessions where id=$1',[roomId])).rows[0].discovery_visibility,'unlisted')
  await no(403,'ACCESS_DENIED',viber,'get',deviceScope)
  await no(409,'ACCOUNT_CHANGED',viber,'wait_request',scope,parent)
  await no(409,'ADMISSION_REQUIRED',viber,'join',deviceScope)
  await no(403,'ACCESS_DENIED',minor,'wait_request',scope)
  assert.equal((await ok(viber,'wait_request',scope)).data.phase,'pending')
  assert.equal((await ok(viber,'wait_request',scope)).data.phase,'pending')
  assert.equal((await ok(denied,'wait_request',scope)).data.phase,'pending')
  await no(403,'ACCESS_DENIED',otherTeacher,'wait_decide',{...scope,studentId:viberPerson,admit:true})
  const waiting=(await ok(parent,'wait_list',scope)).data.requests
  assert.ok(waiting.some(x=>x.studentId===viberPerson&&x.name==='viber_actual'))
  assert.ok(waiting.some(x=>x.studentId===deniedPerson&&x.name==='Unclaimed Display'))
  assert.ok(!waiting.some(x=>x.studentId===viber))
  await ok(parent,'wait_decide',{...scope,studentId:deniedPerson,admit:false})
  await no(403,'ADMISSION_DENIED',denied,'join',deviceScope)
  await ok(parent,'wait_decide',{...scope,studentId:viberPerson,admit:true})
  assert.equal((await ok(viber,'wait_status',scope)).data.phase,'admitted')
  assert.equal((await db.query('select count(*)::int n from vibe_live.participants where session_id=$1',[roomId])).rows[0].n,0)
  assert.equal((await ok(parent,'get',deviceScope)).data.sessionMetrics.registeredParticipantCount,0)
  for(let i=0;i<2;i++){const x=await ok(viber,'join',deviceScope);assert.equal(x.data.sessionMetrics.registeredParticipantCount,1);assert.equal('participants' in x.data,false);assert.equal(x.data.role,'viber');assert.equal(x.data.phase,'registered');assert.deepEqual(x.identity,{personId:viberPerson,username:'viber_actual'})}
  assert.deepEqual((await db.query('select student_id,person_identity_id,legacy_student_id from vibe_live.participants where session_id=$1',[roomId])).rows,[{student_id:viberPerson,person_identity_id:viberPerson,legacy_student_id:null}])
  assert.equal((await db.query('select count(*)::int n from public.students where profile_id=$1',[viber])).rows[0].n,0)
  await no(403,'ACCESS_DENIED',viber,'wait_list',scope)
  await no(403,'ACCESS_DENIED',denied,'get',deviceScope)
  await no(403,'ACCESS_DENIED',viber,'end',{...scope,version:0})
  assert.equal((await ok(viber,'help',deviceScope)).data.needsHelp,true)
  const hostRoom=(await ok(parent,'get',deviceScope)).data
  assert.equal(hostRoom.sessionMetrics.registeredParticipantCount,1)
  assert.equal(hostRoom.sessionMetrics.teachingStartedAt,started.data.sessionMetrics.teachingStartedAt)
  const learnerMetrics=(await ok(viber,'get',deviceScope)).data.sessionMetrics
  assert.equal(learnerMetrics.registeredParticipantCount,1)
  assert.equal(learnerMetrics.teachingStartedAt,hostRoom.sessionMetrics.teachingStartedAt)
  const preciseElapsed=(await db.query('select floor(extract(epoch from $1::timestamptz-$2::timestamptz))::int as seconds',[learnerMetrics.sampledAt,learnerMetrics.teachingStartedAt])).rows[0].seconds
  assert.equal(learnerMetrics.elapsedSeconds,preciseElapsed)
  await db.query('update vibe_live.sessions set teaching_started_at=null where id=$1',[roomId])
  const legacy=(await ok(viber,'get',deviceScope)).data.sessionMetrics
  assert.equal(legacy.teachingStartedAt,null);assert.equal(legacy.elapsedSeconds,null)
  await db.query('update vibe_live.sessions set teaching_started_at=$2::timestamptz where id=$1',[roomId,learnerMetrics.teachingStartedAt])
  assert.equal(hostRoom.participants.find(x=>x.studentId===viberPerson).needsHelp,true)
  assert.equal(hostRoom.participants.find(x=>x.studentId===viberPerson).name,'viber_actual')
  await db.query("update public.vs_identities set username='viber_renamed' where id=$1",[viberPerson])
  assert.equal((await ok(parent,'get',deviceScope)).data.participants.find(x=>x.studentId===viberPerson).name,'viber_renamed')
  assert.equal((await ok(viber,'get',deviceScope)).identity.username,'viber_renamed')
  await ok(parent,'ack',{...scope,studentId:viberPerson})
  assert.equal((await ok(viber,'get',deviceScope)).data.needsHelp,false)
  await ok(viber,'help',deviceScope)
  assert.equal((await ok(viber,'lower',deviceScope)).data.needsHelp,false)
  // Teaching writes remain with the canonical RPC; native get/join reads only.
  const hostSnapshot=(await ok(parent,'get',deviceScope)).data
  const published=await rpc(parent,'publish',roomId,hostSnapshot.version,{host:true,kind:'quiz',body:'Canonical question',answerKey:'private-key'},null)
  const promptId=published.prompt.id
  const read=(await ok(viber,'get',deviceScope)).data
  assert.equal(read.prompt.id,promptId);assert.equal(read.prompt.body,'Canonical question');assert.equal(read.prompt.answerKey,null)
  assert.equal(read.history.find(x=>x.id===promptId).answerKey,null)
  assert.equal((await ok(parent,'get',deviceScope)).data.prompt.answerKey,'private-key')
  assert.equal('prompt' in (await ok(denied,'wait_status',scope)).data,false)
  await rpc(parent,'presentation_cue',roomId,null,{host:true,promptId,mode:'pointer',x:100,y:200},null)
  assert.equal((await ok(viber,'get',deviceScope)).data.presentationCue.promptId,promptId)
  await rpc(parent,'presentation_blank',roomId,published.version,{host:true,promptId,blank:true},null)
  const blank=(await ok(viber,'get',deviceScope)).data
  assert.equal(blank.presentationBlank,true);assert.equal(blank.presentationCue,null)
  const rejoin=(await ok(viber,'join',deviceScope)).data
  assert.equal(rejoin.prompt.id,promptId);assert.equal(rejoin.presentationBlank,true)
  await rpc(parent,'presentation_blank',roomId,blank.version,{host:true,promptId,blank:false},null)
  const unblank=(await ok(viber,'get',deviceScope)).data
  assert.equal(unblank.presentationBlank,false)
  await rpc(parent,'reveal',roomId,unblank.version,{host:true},null)
  const revealed=(await ok(viber,'get',deviceScope)).data
  assert.equal(revealed.prompt.answerKey,'private-key');assert.equal(revealed.history.find(x=>x.id===promptId).answerKey,'private-key')

  // Age only this disposable fixture's sample to cross the canonical four-second
  // write throttle without a wall-clock sleep or a fabricated production sample.
  await db.query("update vibe_live.participants set presence_last_seen_at=clock_timestamp()-interval '8 seconds',presence_devices=jsonb_set(presence_devices,array[$2::text,'lastSeenAt'],to_jsonb(clock_timestamp()-interval '8 seconds')) where session_id=$1 and student_id=$3",[roomId,presence,viberPerson])
  const seen=async()=> (await db.query('select presence_last_seen_at,presence_departed_at,presence_devices from vibe_live.participants where session_id=$1 and student_id=$2',[roomId,viberPerson])).rows[0]
  const oldSeen=await seen()
  await ok(viber,'get',deviceScope)
  assert.deepEqual(await seen(),oldSeen,'Ordinary read must not refresh observation')
  await ok(viber,'get',{...deviceScope,observePresence:true})
  const freshSeen=await seen()
  assert.ok(new Date(freshSeen.presence_last_seen_at)>new Date(oldSeen.presence_last_seen_at))
  assert.deepEqual(Object.keys(freshSeen.presence_devices),[presence])
  const secondDevice={...scope,presenceDeviceId:id(902)}
  assert.equal((await ok(viber,'join',secondDevice)).data.sessionMetrics.registeredParticipantCount,1)
  await ok(viber,'leave',secondDevice)
  assert.equal((await ok(parent,'get',deviceScope)).data.sessionMetrics.registeredParticipantCount,1)
  assert.equal((await ok(viber,'leave',deviceScope)).data.phase,'left')
  assert.equal((await ok(parent,'get',deviceScope)).data.sessionMetrics.registeredParticipantCount,0)
  const departed=(await db.query('select presence_departed_at from vibe_live.participants where session_id=$1',[roomId])).rows[0]
  assert.ok(departed.presence_departed_at)
  await ok(viber,'get',{...deviceScope,observePresence:true})
  assert.ok((await db.query('select presence_departed_at from vibe_live.participants where session_id=$1',[roomId])).rows[0].presence_departed_at,'Read cannot silently undo explicit leave')
  await ok(viber,'join',deviceScope)
  assert.equal((await db.query('select presence_departed_at from vibe_live.participants where session_id=$1',[roomId])).rows[0].presence_departed_at,null)
  const current=(await ok(parent,'get',deviceScope)).data
  assert.equal(current.sessionMetrics.registeredParticipantCount,1)
  await no(409,'STATE_CHANGED',parent,'end',{...scope,version:Math.max(0,current.version-1)})
  const ended=(await ok(parent,'end',{...scope,version:current.version})).data
  assert.equal(ended.phase,'ended');assert.equal(ended.sessionMetrics.registeredParticipantCount,0)
  assert.ok(ended.sessionMetrics.endedAt)
  const replay=(await ok(parent,'end',{...scope,version:current.version})).data
  assert.equal(replay.phase,'ended');assert.equal(replay.sessionMetrics.endedAt,ended.sessionMetrics.endedAt)
  assert.equal(replay.sessionMetrics.elapsedSeconds,ended.sessionMetrics.elapsedSeconds)
  await no(409,'ROOM_ENDED',viber,'join',deviceScope)
  // Canonical start throttles repeat creation for the same host for ten seconds.
  await no(409,'STATE_CHANGED',parent,'start',{title:'Immediate restart',discoveryVisibility:'public'})
  const publicRoom=await ok(otherTeacher,'start',{title:'Public classroom',discoveryVisibility:'public'})
  assert.notEqual(publicRoom.data.roomId,roomId)
  assert.equal((await db.query('select discovery_visibility from vibe_live.sessions where id=$1',[publicRoom.data.roomId])).rows[0].discovery_visibility,'public')
  // Expiry is terminal for the authorized projection even without an explicit end.
  const publicScope={roomId:publicRoom.data.roomId}
  const publicDevice={...publicScope,presenceDeviceId:presence}
  await ok(viber,'wait_request',publicScope)
  await ok(otherTeacher,'wait_decide',{...publicScope,studentId:viberPerson,admit:true})
  const publicJoin=(await ok(viber,'join',publicDevice)).data
  assert.equal(publicJoin.sessionMetrics.registeredParticipantCount,1)
  const livePublic=(await ok(otherTeacher,'get',publicDevice)).data
  await rpc(otherTeacher,'pause',publicScope.roomId,livePublic.version,{host:true},null)
  const paused=(await ok(viber,'get',publicDevice)).data
  assert.equal(paused.status,'paused')
  assert.equal(paused.sessionMetrics.teachingStartedAt,publicJoin.sessionMetrics.teachingStartedAt)
  assert.ok(paused.sessionMetrics.elapsedSeconds>=publicJoin.sessionMetrics.elapsedSeconds)
  assert.equal(paused.sessionMetrics.registeredParticipantCount,1)
  await rpc(otherTeacher,'resume',publicScope.roomId,paused.version,{host:true},null)
  // Age only the isolated fixture's expiry timestamp, preserving the original start.
  const originalExpiry=(await db.query('select expires_at from vibe_live.sessions where id=$1',[publicScope.roomId])).rows[0].expires_at
  await db.query("update vibe_live.sessions set expires_at=clock_timestamp()-interval '1 second' where id=$1",[publicScope.roomId])
  for(const who of [otherTeacher,viber]){
    const expired=(await ok(who,'get',publicDevice)).data
    assert.equal(expired.status,'ended')
    assert.equal(expired.sessionMetrics.registeredParticipantCount,0)
    assert.equal(expired.sessionMetrics.endedAt,null)
    assert.equal(expired.sessionMetrics.elapsedSeconds,null)
    if(who===viber)assert.equal('participants' in expired,false)
  }
  await no(409,'ROOM_ENDED',viber,'join',publicDevice)
  await db.query('update vibe_live.sessions set expires_at=$2 where id=$1',[publicScope.roomId,originalExpiry])
  const finalPublic=(await ok(otherTeacher,'get',publicDevice)).data
  await ok(otherTeacher,'end',{roomId:publicRoom.data.roomId,version:finalPublic.version})
 }finally{await db.close()}
})
