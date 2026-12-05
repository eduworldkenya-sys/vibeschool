import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {classroomAdmissionError as classify,confirmClassroomAdultAge} from '../lib/live/admission-error.mjs'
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

test('age confirmation is an explicit self-scoped account step, not automatic or a second account',()=>{
 const page=readFileSync(new URL('../app/onlineteacherv3/join/page.tsx',import.meta.url),'utf8')
 const account=readFileSync(new URL('../app/v3-onboarding/page.tsx',import.meta.url),'utf8')
 const api=readFileSync(new URL('../app/api/onlineteacherv3/discovery/route.ts',import.meta.url),'utf8')
 assert.match(page,/vibe_live_learning_age[\s\S]+p_confirm:false/)
 assert.match(page,/if\(age.data==='confirm'\)\{[\s\S]+redirect\(\x60\$\{onboardingPath\(classroomJoinHref\(room\)\)\}&pilot=1\x60\)/)
 assert.doesNotMatch(page,/AgeConfirmationForm|confirmClassroomAdultAge|p_confirm:true/)
 assert.match(account,/!v3OnboardingEnabled\(\) && query.pilot === '1'/)
 assert.match(account,/normalizeJoinDestination\(destination\)\?\.includes\('\?room='\)/)
 assert.match(account,/const expectedUserId=user.id/)
 assert.match(account,/const confirmAge=async/)
 assert.match(account,/confirmClassroomAdultAge\(formData,expectedUserId,identityClient\)/)
 assert.match(account,/if\(failure!==null\)return failure/)
 assert.match(account,/redirect\(selectedDestination\)/)
 assert.match(account,/if\(v3OnboardingEnabled\(\)\)return/)
 assert.doesNotMatch(account,/p_confirm:true/)
 const form=readFileSync(new URL('../app/onlineteacherv3/join/AgeConfirmationForm.tsx',import.meta.url),'utf8')
 assert.match(form,/name="adult" value="yes" required/)
 assert.match(api,/vibe_live_learning_age[\s\S]+p_confirm:false/)
 assert.doesNotMatch(api,/p_confirm:true/)
})


test('age action checks explicit attestation, current account, and successful RPC',async()=>{
 const valid=new FormData();valid.set('adult','yes')
 const missing=new FormData()
 const duplicate=new FormData();duplicate.append('adult','yes');duplicate.append('adult','no')
 let calls=0
 const client=(userId='account-a',data='eligible',error=null)=>async()=>({
  auth:{getUser:async()=>({data:{user:userId?{id:userId}:null},error:null})},
  rpc:async(name,args)=>{calls++;assert.equal(name,'vibe_live_learning_age');assert.deepEqual(args,{p_confirm:true});return {data,error}}
 })
 for(const invalid of [missing,duplicate])assert.match(await confirmClassroomAdultAge(invalid,'account-a',client()),/Confirm that/)
 assert.equal(calls,0)
 assert.match(await confirmClassroomAdultAge(valid,'account-a',client('account-b')),/sign-in has changed/)
 assert.equal(calls,0)
 assert.match(await confirmClassroomAdultAge(valid,'account-a',client(null)),/sign-in has changed/)
 assert.equal(calls,0)
 assert.match(await confirmClassroomAdultAge(valid,'account-a',client('account-a','blocked')),/not eligible/)
 assert.match(await confirmClassroomAdultAge(valid,'account-a',client('account-a','confirm')),/try again/i)
 assert.match(await confirmClassroomAdultAge(valid,'account-a',client('account-a',null,{message:'secret'})),/try again/i)
 assert.equal(await confirmClassroomAdultAge(valid,'account-a',client()),null)
 assert.equal(calls,4)
 assert.match(await confirmClassroomAdultAge(valid,'account-a',async()=>{throw Error('secret')}),/try again/i)
})
