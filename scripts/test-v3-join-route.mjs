import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {classroomJoinHref,normalizeJoinDestination,parseClassroomInvitation,resolveRoomQuery} from '../lib/live/v3-join-route.mjs'
const origin='https://vibeschool.co.ke',id='00000000-0000-4000-8000-000000000001'
const path='/vibeclass/join',target=path+'?room='+id
test('canonical path preserves exact room and existing V1/V2/V3 invitations',()=>{
  assert.equal(classroomJoinHref(),path)
  assert.equal(classroomJoinHref(id),target)
  for(const version of [1,2,3])assert.equal(normalizeJoinDestination('/onlineteacherv'+version+'/join?room='+id),target)
  assert.equal(normalizeJoinDestination(target),target)
  for(const version of [1,2,3])assert.equal(normalizeJoinDestination('/onlineteacherv'+version+'/join'),path)
  assert.throws(()=>classroomJoinHref('bad'))
})
test('pasted legacy student and public links resolve without changing school routes',()=>{
  for(const input of [id,target,origin+target,'https://www.vibeschool.co.ke'+target,
    origin+'/onlineteacherv1/join?room='+id,origin+'/onlineteacherv2/join?room='+id,
    origin+'/onlineteacherv3/join?room='+id,origin+'/student/live?resumeRoom='+id,
    origin+'/student/live?room='+id])assert.equal(parseClassroomInvitation(input,origin),id)
})
test('foreign, malformed, ambiguous, and smuggled destinations fail closed',()=>{
  for(const input of ['bad','https://example.invalid'+target,'//evil.invalid'+target,
    'https://vibeschool.co.ke.evil.invalid'+target,origin+target+'&room='+id,
    origin+target+'#fragment',origin+target+'&next=/admin',
    origin+'/student/live?resumeRoom='+id+'&room='+id,origin+'/student/other?room='+id,
    'https://evil@vibeschool.co.ke'+target,origin+'/onlineteacherv3/join?room=bad',
    origin+'/onlineteacherv3/join?resumeRoom='+id,origin+path+'?resumeRoom='+id])
    assert.equal(parseClassroomInvitation(input,origin),null,input)
  for(const input of ['https://evil.invalid'+target,'//evil.invalid'+target,
    target+'&next=/admin','/student/live?resumeRoom='+id,path+'?room=bad',target+'#hash',
    path+'?room='+id+'&room='+id])assert.equal(normalizeJoinDestination(input),null,input)
})
test('reconnect preserves the invited room and rejects conflicting query values',()=>{
  const other='00000000-0000-4000-8000-000000000002'
  assert.deepEqual(resolveRoomQuery({room:id,resumeRoom:id}),{room:id,invalid:false})
  assert.deepEqual(resolveRoomQuery({resumeRoom:id}),{room:id,invalid:false})
  assert.deepEqual(resolveRoomQuery({}),{room:null,invalid:false})
  for(const query of [{room:[id,id]},{room:id,resumeRoom:other},{room:id,next:'/admin'},{resumeRoom:'invalid'}])
    assert.deepEqual(resolveRoomQuery(query),{room:null,invalid:true})
})
test('actual entry and callback reuse canonical account and classroom paths',()=>{
  const file=p=>readFileSync(p,'utf8')
  assert.match(file('app/onlineteacherv3/join/page.tsx'),/client\.rpc\('vs_ensure_my_person_identity'\)/)
  assert.match(file('app/onlineteacherv3/join/page.tsx'),/if\(identityError\|\|!person/)
  const entry=file('app/onlineteacherv3/join/page.tsx')
  assert.match(entry,/<NativeInvitedClassroom room=\{room\} expectedId=\{account\.id\}\/>/)
  assert.doesNotMatch(entry,/<LiveClassroom\b/)
  assert.match(entry,/if\(!account\|\|account\.id!==user\.id\)return <JoinPanel/)
  assert.doesNotMatch(entry,/vibe_live_learning_age|pilot=1/)
  assert.match(entry,/if\(invitation\.error\|\|!invitation\.data\)return <JoinPanel/)
  assert.match(entry,/p_action:'wait_status'/)
  assert.match(file('app/onlineteacherv3/join/JoinPanel.tsx'),/action:'login',next:classroomJoinHref\(room\)/)
  assert.match(file('app/api/onlineteacherv3/account/route.ts'),/normalizeJoinDestination\(body.next\)/)
  assert.match(file('app/auth/callback/route.ts'),/publicV3Destination\(next, normalizeJoinDestination\)/)
  assert.match(file('app/student/live/page.tsx'),/useStudent\(\)/)
  assert.doesNotMatch(file('lib/onlineteacherv3/discovery-shell-binding.js'),/onlineteacherv1\/join/)
  assert.doesNotMatch(file('lib/onlineteacherv3/scheduling-shell-binding.js'),/onlineteacherv1\/join/)
})

test('Join live feed and independent search use canonical discovery keys',async()=>{
 const {feedUrl,liveRows,LIVE_REFRESH_MS}=await import('../app/onlineteacherv3/join/live-feed.mjs')
 assert.notEqual(feedUrl('live',''),feedUrl('live','biology'))
 assert.equal(LIVE_REFRESH_MS,15000)
 const row={id,title:'Heart',teacherName:'Public teacher',notes:'private',participants:[{}]}
 assert.deepEqual(liveRows({ok:true,items:[row,row,{id:'bad',title:'invalid'}]}),[{id,title:'Heart',teacherName:'Public teacher',waitingStatus:null}])
 assert.throws(()=>liveRows({ok:false,items:[]}))
 const panel=readFileSync('app/onlineteacherv3/join/JoinPanel.tsx','utf8')
 assert.match(panel,/const live=useLiveFeed\(''\)/)
 assert.match(panel,/const search=useLiveFeed\(query.trim\(\)/)
 assert.match(panel,/rows\(live.feed\)/)
 assert.match(panel,/rows\(search.feed,true\)/)
 const migration=readFileSync('supabase/migrations/20261203130814_v3_classroom_discovery_visibility.sql','utf8')
 assert.match(migration,/discovery_visibility text not null default 'unlisted'/)
 assert.match(migration,/s.discovery_visibility='public' and s.status='active'/)
 assert.match(migration,/grant execute on function public.v3_public_live_rooms\(text,integer\) to anon,authenticated/)
 assert.doesNotMatch(migration,/grant execute on function public.vibe_live_command/)
})


test('signed-in discovery opens the route that provisions identity before checking admission',()=>{
 const panel=readFileSync('app/onlineteacherv3/join/JoinPanel.tsx','utf8')
 const page=readFileSync('app/onlineteacherv3/join/page.tsx','utf8')
 assert.doesNotMatch(panel,/validate-invitation/)
 assert.match(panel,/window\.location\.assign\(classroomJoinHref\(room\)\)/)
 assert.match(page,/vs_ensure_my_person_identity[\s\S]+p_action:'wait_status'/)
})
