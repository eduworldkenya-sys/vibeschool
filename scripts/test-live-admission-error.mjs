import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {classroomAdmissionError as classify} from '../lib/live/admission-error.mjs'
test('only a canonical closed session error reports expiry',()=>{
 assert.equal(classify({message:'live_session_closed'}).status,410)
 for(const message of ['live_not_authorized','live_learner_required','live_waiting_denied','live_waiting_closed','live_guardian_required','network error']){
  assert.doesNotMatch(classify({message}).message,/expired|has ended/)
 }
})
test('authorization does not reveal private room existence',()=>{
 assert.deepEqual(classify({message:'live_not_authorized',code:'42501'}),classify({message:'hidden room',code:'42501'}))
 assert.equal(classify({message:'live_not_authorized'}).status,403)
})
test('unknown errors are retryable and never expose backend detail',()=>{
 for(const error of [null,{}, {code:'XX000',message:'private detail 123'}, {message:'live_session_closed extra'}]){
  assert.equal(classify(error).status,503)
  assert.doesNotMatch(classify(error).message,/private detail|expired/)
 }
})
test('both existing entry surfaces share classification; join retains the exact room',()=>{
 const page=readFileSync(new URL('../app/onlineteacherv3/join/page.tsx',import.meta.url),'utf8')
 const api=readFileSync(new URL('../app/api/onlineteacherv3/discovery/route.ts',import.meta.url),'utf8')
 assert.match(page,/room=\{room\} signedIn initialError=\{classroomAdmissionError\(invitation.error\).message\}/)
 assert.match(api,/classroomAdmissionError\(result.error\)/)
 assert.match(page,/vs_ensure_my_person_identity[\s\S]+p_action:'wait_status'/)
 assert.doesNotMatch(page,/unavailable, expired/)
 assert.doesNotMatch(api,/unavailable, expired/)
})

test('age confirmation is an explicit self-scoped step, not automatic or a second account',()=>{
 const page=readFileSync(new URL('../app/onlineteacherv3/join/page.tsx',import.meta.url),'utf8')
 const api=readFileSync(new URL('../app/api/onlineteacherv3/discovery/route.ts',import.meta.url),'utf8')
 assert.match(page,/vibe_live_learning_age[\s\S]+p_confirm:false/)
 assert.match(page,/formData.get\('adult'\)==='yes'/)
 assert.match(page,/name="adult" value="yes" required/)
 assert.match(page,/redirect\(classroomJoinHref\(selectedRoom\)\)/)
 assert.match(api,/vibe_live_learning_age[\s\S]+p_confirm:false/)
 assert.doesNotMatch(api,/p_confirm:true/)
})
