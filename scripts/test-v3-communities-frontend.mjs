import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createContext,runInContext,Script} from 'node:vm'
import {bindV3CommunitiesShell} from '../lib/onlineteacherv3/communities-shell-source.ts'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
const binding=readFileSync('lib/onlineteacherv3/communities-shell-binding.js','utf8')
const html=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const api=readFileSync('app/api/onlineteacherv3/communities/route.ts','utf8')
const owner='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222', cid='33333333-3333-4333-8333-333333333333'
const group={id:cid,name:'Real community',description:'<script>unsafe</script>',visibility:'private',role:'owner',status:'joined'}
function fixture(responses=[]){
 const calls=[],notices=[],elements={},dialogues=[]
 const ctx=createContext({user:{id:owner},window:{__v3Account:{id:owner}},URLSearchParams,crypto:globalThis.crypto,fetch:async(url,options)=>{calls.push({url,options});const res=responses.shift();if(typeof res==='function')return res();if(res instanceof Error)throw res;return {status:res?.status||200,ok:!res?.status,json:async()=>({ok:!res?.status,result:res?.result,message:res?.message})}},route:'market',zoneTab:'Communities',communityId:cid,D:{open:false,close(){this.open=false}},renderProduct(){},toast:x=>notices.push(x),dialog:(title,body)=>{dialogues.push({title,body});ctx.D.open=true},go:route=>{ctx.route=route},hubZone:()=> 'other',hubCommunities:()=> 'legacy',hubAction:()=>false,E:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),I:()=>'',B:(l,i,a)=>l+' ['+a+']',title:(s)=>s,zoneTabs:()=>'',hubGrid:x=>x.join(''),section:(h,s,b)=>h+b,badge:s=>s,$:id=>elements[id]})
 runInContext(binding,ctx)
 return {ctx,calls,notices,elements,dialogues,eval:code=>runInContext(code,ctx)}
}
test('actual served HTML keeps script count and removes sample communities, and compiles each script',()=>{
 const result=bindV3CommunitiesShell(bindV3CreatorShell(html))
 const scripts=[...result.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
 assert.equal(scripts.length,[...html.matchAll(/<script(?:\s[^>]*)?>/gi)].length)
 for(const s of scripts)new Script(s[1])
 assert.doesNotMatch(result,/g-demo-[12]|Creative minds|Maths without fear/)
 assert.match(result,/type==='groups'\?\[\]/)
 assert.match(result,/vcCommunityEndpoint/)
 assert.throws(()=>bindV3CommunitiesShell(html.replace('applyTheme();if(restoreSignInReturn())return;go(\'home\');','missing')))
})
test('real list, escaped data, empty and error never fall back to samples',async()=>{
 const f=fixture([{result:[group]},{result:[]},{status:403}])
 await f.eval('vcLoadList()')
 assert.match(f.eval('vcListView()'),/Real community/)
 assert.match(f.eval('vcListView()'),/&lt;script>/)
 await f.eval('vcLoadList()')
 assert.match(f.eval('vcListView()'),/No communities/)
 await f.eval('vcLoadList()')
 assert.match(f.eval('vcListView()'),/do not have permission/)
 assert.doesNotMatch(f.eval('vcListView()'),/Real community/)
})
test('owner sees members and reports, ordinary member does not fetch directories',async()=>{
 const f=fixture([{result:group},{result:[]},{result:[{user_id:other,role:'member',status:'joined'}]},{result:[]}])
 await f.eval('vcLoadDetail(communityId)')
 assert.match(f.eval('vcDetailView()'),/Make moderator/)
 assert.match(f.eval('vcDetailView()'),/Ban/)
 assert.match(f.eval('vcDetailView()'),/Reports/)
 const m=fixture([{result:{...group,role:'member'}},{result:[]}])
 await m.eval('vcLoadDetail(communityId)')
 assert.equal(m.calls.length,2)
 assert.doesNotMatch(m.eval('vcDetailView()'),/Make moderator|Reports|Members/)
 assert.match(m.eval('vcDetailView()'),/Leave community/)
})
test('public outsider and invited private account see join but no private discussions',async()=>{
 for(const status of [null,'invited']){
  const f=fixture([{result:{...group,role:null,status,visibility:status?'private':'public'}}])
  await f.eval('vcLoadDetail(communityId)')
  assert.equal(f.calls.length,1)
  assert.match(f.eval('vcDetailView()'),status?/Accept invitation/:/Join community/)
  assert.doesNotMatch(f.eval('vcDetailView()'),/vc-post|Members|Reports/)
 }
})
test('all mutation actions send verified expected identity and correct request shape',async()=>{
 const actions=['create','update','join','leave','invite','set_role','ban','unban','post','report','moderate']
 const f=fixture(actions.map(()=>({result:{ok:true}})))
 for(const action of actions)await f.eval('vcCall('+JSON.stringify(action)+',{communityId},true)')
 assert.deepEqual(f.calls.map(c=>JSON.parse(c.options.body).action),actions)
 for(const c of f.calls){assert.equal(c.options.method,'POST');assert.equal(c.options.credentials,'same-origin');assert.equal(JSON.parse(c.options.body).expectedId,owner)}
})
test('account switch drops pending results and private data',async()=>{
 let resolve
 const f=fixture([()=>new Promise(r=>{resolve=r})])
 const pending=f.eval('vcLoadList()')
 f.ctx.user={id:other};f.ctx.window.__v3Account={id:other};f.eval('vcAccount()')
 resolve({status:200,ok:true,json:async()=>({ok:true,result:[group]})})
 await pending
 assert.equal(f.eval('vcList'),null)
 assert.equal(f.eval('vcOwner'),other)
})
test('unauthenticated view does not fetch; legacy actions cannot write local data',()=>{
 const f=fixture()
 f.ctx.user=null
 assert.match(f.eval('vcListView()'),/Sign in/)
 assert.equal(f.calls.length,0)
 for(const action of ['hub-community-save','hub-join','hub-community-schedule'])assert.equal(f.ctx.hubAction(action,cid),true)
 assert.equal(f.calls.length,0)
})
test('invitation candidates authorize through the canonical Communities member directory before VibeChat',()=>{
 const branch=api.slice(api.indexOf("if (action === 'candidates')"),api.indexOf("const { data: result, error }"))
 assert.match(branch,/p_action: 'members'/)
 assert.ok(branch.indexOf('authorization.error')<branch.indexOf("client.rpc('vibechat_group_candidates')"))
 assert.match(api,/expectedId !== account.id/)
 assert.match(api,/req.headers.get\('origin'\) !== req.nextUrl.origin/)
})
