import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const html=fs.readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
assert.doesNotMatch(html,/const sampleRequests|r-demo-1/)
for(const script of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))new vm.Script(script[1])
const source=html.slice(html.indexOf('// Canonical Requests:'),html.indexOf('function hubRequests(){'))
assert.ok(source.includes('function vrAction'))
let calls=[],data={ok:true,signedIn:true,requests:[{id:'a',question:'Real question',tags:['math'],supporters:3,explanations:2,resolution:'open'}],mine:[],interested:['a']}
const context=vm.createContext({user:{id:'u'},route:'market',renderProduct(){},fetch:async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>data}},queueMicrotask,Set,Map,Error,console})
vm.runInContext(source,context)
await vm.runInContext('vrLoad()',context)
assert.equal(vm.runInContext('vrRows[0].supporters',context),3)
assert.equal(vm.runInContext('vrRows[0].interested',context),true)
data={ok:false,message:'offline'}
await vm.runInContext('vrLoad(true)',context)
assert.equal(vm.runInContext('vrRows.length',context),0)
assert.equal(vm.runInContext('vrState',context),'error')
vm.runInContext("user={id:'other'};vrReset()",context)
assert.equal(vm.runInContext('vrState',context),'idle')
const api=fs.readFileSync('app/api/onlineteacherv3/requests/route.ts','utf8')
for(const rpc of ['pro_list_viberequests','pro_my_viberequests','pro_list_viberequest_responses','pro_set_request_resolution'])assert.ok(api.includes(rpc))
assert.match(api,/body.expectedId!==account.id/)
assert.match(api,/screenMini/)
assert.doesNotMatch(api,/SUPABASE_SERVICE_ROLE_KEY/)
console.log('V3 Requests canonical binding, failure and account isolation checks passed.')
