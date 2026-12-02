import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const binding=readFileSync('lib/onlineteacherv3/creator-shell-binding.js','utf8')
const classroom=readFileSync('components/live-classroom/LiveClassroom.tsx','utf8')
const studentPage=readFileSync('app/student/live/page.tsx','utf8')
const invite=binding.slice(binding.indexOf('inviteModal='),binding.indexOf('const v3FinishLocal'))

assert.match(invite,/new URL\('\/student\/live',location\.origin\)/,
  'V3 invitations must land on the authorized Viber classroom entry')
assert.match(invite,/searchParams\.set\('resumeRoom',v3RoomId\(\)\)/,
  'V3 invitation must carry the exact room through the recovery query contract')
assert.match(classroom,/searchParams\.get\('resumeRoom'\)/,
  'the canonical classroom must recover the invited room from that query contract')
assert.match(studentPage,/useStudent\(\)/,
  'the Viber entry must resolve the authenticated learner identity')
assert.match(studentPage,/identity\)return <section>/,
  'the Viber entry must fail closed without an authorized learner identity')
assert.match(studentPage,/<LiveClassroom classId=\{null\} teacher=\{false\} back="\/student"\/>/,
  'the invite must open the canonical classroom UI rather than a simulated room')

const guardStart=binding.indexOf('const v3PriorAction=doAction')
const guardEnd=binding.indexOf('const v3FinishLocal=finishSession',guardStart)
assert.ok(guardStart>=0&&guardEnd>guardStart,'V3 must install the production action guard')
const assignments=[],toasts=[],delegated=[]
const document={getElementById:id=>id==='joinCode'?{value:'VIBE-DEMO'}:null}
const location={origin:'https://vibeschool.co.ke',assign:value=>assignments.push(value)}
const guardedAction=new Function('doAction','document','location','toast','URL',
  `${binding.slice(guardStart,guardEnd)}\nreturn doAction`)(
  action=>delegated.push(action),document,location,value=>toasts.push(value),URL)

guardedAction('join-submit')
assert.equal(new URL(assignments.at(-1)).pathname,'/student/live')
assert.equal(new URL(assignments.at(-1)).searchParams.has('resumeRoom'),false,
  'the legacy demo room code must never enter a live classroom')
guardedAction('remote-admit')
guardedAction('raise-hand')
guardedAction('toggle-offline')
guardedAction('answer')
assert.deepEqual(delegated,[],'simulated admission, hand and network actions must be blocked')
assert.equal(toasts.length,4,'simulated answers must direct teachers to a real authorized Viber account')
assert.match(binding,/activity_start/,'V3 live activity launch must use the canonical room command')
assert.match(binding,/activity_get/,'V3 live activity results must read the canonical room state')
assert.match(binding,/activity_end/,'V3 live activity lifecycle must close through the canonical room command')
guardedAction('unrelated-action')
assert.deepEqual(delegated,['unrelated-action'],'unrelated V3 actions must retain their existing handler')

console.log('V3 invite URL and canonical Viber recovery contract passed.')
