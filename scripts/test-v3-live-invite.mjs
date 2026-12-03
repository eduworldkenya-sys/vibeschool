import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {classroomJoinHref,parseClassroomInvitation,isRoomId} from '../lib/live/v3-join-route.mjs'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'

const binding=readFileSync('lib/onlineteacherv3/creator-shell-binding.js','utf8')
const classroom=readFileSync('components/live-classroom/LiveClassroom.tsx','utf8')
const studentPage=readFileSync('app/student/live/page.tsx','utf8')
const invite=binding.slice(binding.indexOf('inviteModal='),binding.indexOf('finishSession=async function(){'))

const joinPage=readFileSync('app/onlineteacherv3/join/page.tsx','utf8')
assert.match(invite,/new URL\(classroomJoinHref\(v3RoomId\(\)\),location\.origin\)/,
  'V3 invitations must land on the canonical universal Viber entry with the exact room')
assert.match(joinPage,/identityClient\(\)/,'V3 entry authenticates the canonical account')
assert.match(joinPage,/vs_ensure_my_person_identity/,'V3 entry provisions canonical identity, not a fake student')
assert.match(joinPage,/<LiveClassroom classId=\{null\} teacher=\{false\} back="\/onlineteacherv3" launchOnly \/>/,
  'V3 invitation must open the canonical classroom UI')
assert.match(classroom,/searchParams\.get\('resumeRoom'\)/,'canonical classroom retains recovery support')
assert.ok(!classroom.includes('/onlineteacherv1/join'),'Shared classroom must not generate V1 invitations')
assert.equal(classroom.split("room.mode==='open'?classroomJoinHref(room.id)").length-1,3,'All three open-room invite generators use canonical V3');
assert.match(studentPage,/useStudent\(\)/,'institutional student entry remains separately authenticated')
assert.match(studentPage,/identity\)return <section>/,'school entry must still fail closed')
const composed=bindV3CreatorShell(readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8'))
assert.ok(composed.includes('const {classroomJoinHref,parseClassroomInvitation,isRoomId}='))
assert.ok(composed.includes('function parseClassroomInvitation(value, origin)'))
const scripts=[...composed.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)]
for(const [,body] of scripts) new Function(body)

const guardStart=binding.indexOf('const v3PriorAction=doAction')
const guardEnd=binding.indexOf('finishSession=async function(){',guardStart)
assert.ok(guardStart>=0&&guardEnd>guardStart,'V3 must install the production action guard')
const assignments=[],toasts=[],delegated=[]
let input='VIBE-DEMO'
const document={getElementById:id=>id==='joinCode'?{value:input}:null}
const location={origin:'https://vibeschool.co.ke',assign:value=>assignments.push(value)}
const guardedAction=new Function('doAction','document','location','toast','URL','classroomJoinHref','parseClassroomInvitation',
  `${binding.slice(guardStart,guardEnd)}\nreturn doAction`)(
  action=>delegated.push(action),document,location,value=>toasts.push(value),URL,classroomJoinHref,parseClassroomInvitation)

const id='00000000-0000-4000-8000-000000000001'
guardedAction('join-code')
assert.equal(assignments.at(-1),classroomJoinHref())
guardedAction('join-submit')
assert.equal(assignments.length,1,'invalid room must not navigate')
for(const value of [id,'https://vibeschool.co.ke/student/live?resumeRoom='+id,'https://www.vibeschool.co.ke/onlineteacherv1/join?room='+id,'/onlineteacherv3/join?room='+id]){
  input=value
  guardedAction('join-submit')
  assert.equal(assignments.at(-1),classroomJoinHref(id))
}
guardedAction('join:'+id)
assert.equal(assignments.at(-1),classroomJoinHref(id))
const priorCount=assignments.length
for(const value of ['https://evil.invalid/onlineteacherv3/join?room='+id,'/onlineteacherv3/join?room='+id+'&room='+id,'VIBE-DEMO']){
  input=value
  guardedAction('join-submit')
  assert.equal(assignments.length,priorCount)
}
const priorToasts=toasts.length
guardedAction('remote-admit')
guardedAction('raise-hand')
guardedAction('toggle-offline')
guardedAction('answer')
assert.deepEqual(delegated,[],'simulated admission, hand and network actions must be blocked')
assert.equal(toasts.length-priorToasts,4,'simulated answers must direct teachers to a real authorized Viber account')
assert.ok(!binding.includes('v3FinishLocal'),'No production end-class fallback to the demo engine')
assert.match(binding,/activity_start/,'V3 live activity launch must use the canonical room command')
assert.match(binding,/activity_get/,'V3 live activity results must read the canonical room state')
assert.match(binding,/activity_end/,'V3 live activity lifecycle must close through the canonical room command')
guardedAction('unrelated-action')
assert.deepEqual(delegated,['unrelated-action'],'unrelated V3 actions must retain their existing handler')

console.log('V3 invite URL and canonical Viber recovery contract passed.')
