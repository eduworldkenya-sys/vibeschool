import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {classroomJoinHref,parseClassroomInvitation,isRoomId} from '../lib/live/v3-join-route.mjs'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {publicV3Destination,publicImplementationPath,bindV3OfficialPublicPaths,bindV3PublicShare} from '../lib/auth-routing.ts'
import {normalizeJoinDestination} from '../lib/live/v3-join-route.mjs'

const binding=readFileSync('lib/onlineteacherv3/creator-shell-binding.js','utf8')
const classroom=readFileSync('components/live-classroom/LiveClassroom.tsx','utf8')
const studentPage=readFileSync('app/student/live/page.tsx','utf8')
const invite=binding.slice(binding.indexOf('inviteModal='),binding.indexOf('finishSession=async function(){'))

const joinPage=readFileSync('app/onlineteacherv3/join/page.tsx','utf8')
assert.match(invite,/new URL\(classroomJoinHref\(v3RoomId\(\)\),location\.origin\)/,
  'V3 invitations must land on the canonical universal Viber entry with the exact room')
assert.match(joinPage,/identityClient\(\)/,'V3 entry authenticates the canonical account')
assert.match(joinPage,/vs_ensure_my_person_identity/,'V3 entry provisions canonical identity, not a fake student')
assert.match(joinPage,/<NativeInvitedClassroom room=\{room\} expectedId=\{account\.id\}\/>/,
  'V3 invitations must open the native account-bound classroom composition')
assert.doesNotMatch(joinPage,/<LiveClassroom\b/,'Direct V3 invitations must not fall back to the legacy admission renderer')
assert.match(joinPage,/if\(!room\|\|invalid\|\|!user\)return <JoinPanel/,'Guest and invalid invitation routes remain guarded')
assert.doesNotMatch(joinPage,/vibe_live_learning_age|pilot=1/,'Ordinary invitation entry must not ask for adult confirmation')
assert.match(joinPage,/if\(invitation\.error\|\|!invitation\.data\)return <JoinPanel/,'Native entry must fail closed on canonical server admission')
assert.match(joinPage,/p_action:'wait_status'/,'Native entry must retain canonical invitation authority')
assert.match(joinPage,/if\(!account\|\|account\.id!==user\.id\)return <JoinPanel/,'Native entry must match the authenticated account')
assert.match(classroom,/<NativeClassroomAdmission room=\{room\} expectedId=\{expectedId\} renderWorkspace=\{registered=>/,'The existing renderer mounts only through native registration')
assert.match(classroom,/nativeRegistration=\{registered\}/,'The shared renderer receives the authorized session rather than creating a second room')
assert.match(classroom,/if\(nativeRegistration\|\|!launchOnly\|\|teacher\|\|room\|\|!sharedId\|\|!online\|\|busy\|\|loading/,'Native registered entry must bypass legacy autojoin')
const admission=readFileSync('app/onlineteacherv3/join/JoinPanel.tsx','utf8')
assert.match(admission,/let waiting=await read\('wait_status'\)/)
assert.match(admission,/if\(phase!=='admitted'\)throw Error\('INVALID_RESPONSE'\)/)
assert.match(admission,/await read\('join'\)/)
assert.match(admission,/if\(registration\)return <>\{renderWorkspace\(registration\)\}<\/>/)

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
let input='VIBE-DEMO', panelOpens=0
const frame={src:'',addEventListener(){}}
const location={origin:'https://vibeschool.co.ke',assign:value=>assignments.push(value)}
const window={__v3Account:{id:'account'}}
const openStart=binding.indexOf('function v3OpenJoinPanel(')
const openEnd=binding.indexOf('const v3PopupStyle',openStart)
assert.ok(openStart>=0&&openEnd>openStart)
const guardedAction=new Function('doAction','document','location','toast','classroomJoinHref','parseClassroomInvitation','window','modal','$','v3HideNavigationForModal',
  `${binding.slice(openStart,openEnd)}
${binding.slice(guardStart,guardEnd)}
return doAction`)(
  action=>delegated.push(action),{getElementById:()=>({value:input})},location,value=>toasts.push(value),
  classroomJoinHref,parseClassroomInvitation,window,()=>{panelOpens++},()=>frame,()=>{})

const id='00000000-0000-4000-8000-000000000001'
assert.equal(publicImplementationPath('/vibeclass/classroom-panel'),'/onlineteacherv3/classroom-panel')
assert.equal(publicV3Destination('/onlineteacherv3/classroom-panel?room='+id,normalizeJoinDestination),'/vibeclass/classroom-panel?room='+id)
assert.equal(publicV3Destination('/vibeclass/classroom-panel?room='+id,normalizeJoinDestination),'/vibeclass/classroom-panel?room='+id)
const official=bindV3OfficialPublicPaths(bindV3PublicShare(composed))
assert.ok(official.includes("'/vibeclass/classroom-panel'"),'Official shell retains embedded discovery rather than redirecting home')
assert.ok(official.includes("'/vibestudio/audio?room='"),'Official microphone uses the Studio child route')
guardedAction('join-code')
assert.equal(frame.src,'/onlineteacherv3/classroom-panel')
guardedAction('join-submit')
assert.equal(panelOpens,1,'invalid room must not open a panel')
for(const value of [id,'https://vibeschool.co.ke/student/live?resumeRoom='+id,'https://www.vibeschool.co.ke/onlineteacherv1/join?room='+id,'/onlineteacherv3/join?room='+id]){
  input=value
  guardedAction('join-submit')
  assert.equal(frame.src,classroomJoinHref(id))
}
guardedAction('join:'+id)
assert.equal(frame.src,classroomJoinHref(id))
window.__v3Account=null
guardedAction('join:'+id)
assert.equal(frame.src,'/onlineteacherv3/classroom-panel?room='+id)
const priorCount=panelOpens
for(const value of ['https://evil.invalid/onlineteacherv3/join?room='+id,'/onlineteacherv3/join?room='+id+'&room='+id,'VIBE-DEMO']){
  input=value
  guardedAction('join-submit')
  assert.equal(panelOpens,priorCount)
}
assert.deepEqual(assignments,[],'The studio remains in the current tab')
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
