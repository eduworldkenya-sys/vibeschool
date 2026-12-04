import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createContext,runInContext,Script} from 'node:vm'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {bindV3CommunitiesShell} from '../lib/onlineteacherv3/communities-shell-source.ts'
import {bindV3SchedulingShell} from '../lib/onlineteacherv3/scheduling-shell-source.ts'
import {bindV3DiscoveryShell} from '../lib/onlineteacherv3/discovery-shell-source.ts'
import {adCreative,adInput,adPublic} from '../lib/onlineteacherv3/ads-contract.ts'
const source=readFileSync('lib/onlineteacherv3/ads-shell-binding.js','utf8')
const owner='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222'
const end=new Date(Date.now()+86400000).toISOString()
const row={id,title:'Example advertiser',advertiser:'Example <Aluminium>',body:'Request a quotation',phone:'254700000001',cta:'Contact',endsAt:end}
const escape=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function fixture(responses=[]){
 const calls=[],notices=[],dialogs=[],elements={}
 const ctx=createContext({user:{id:owner},offline:false,query:'',route:'market',zoneTab:'For you',adState:{enabled:true,campaigns:[{sample:true}]},adOwnerDemo:true,
  adTrack(){throw Error('legacy tracking')},adManage(){throw Error('legacy manage')},adForm(){throw Error('legacy form')},adSubmit(){throw Error('legacy submit')},adAction(){throw Error('legacy action')},
  hubZone:()=>'<div class="zone">Real publications</div>',renderProduct(){},P:{querySelectorAll:()=>[]},D:{open:false,querySelectorAll:()=>[],close(){this.open=false}},
  E:escape,B:(l,i,a)=>'<button data-do="'+escape(a)+'">'+escape(l)+'</button>',I:()=>'',guard:()=>!!ctx.user,
  toast:v=>notices.push(v),dialog:(title,body)=>{dialogs.push({title,body});ctx.D.open=true},$:key=>elements[key],FormData,URL,
  fetch:async(url,options)=>{calls.push({url,options});const res=responses.shift()||{data:[]};return {ok:!res.error,json:async()=>res}}
 })
 runInContext(source,ctx)
 return {ctx,calls,notices,dialogs,elements}
}
const flush=()=>new Promise(setImmediate)
test('approved shell markup is unchanged; ads adapter runs after discovery and scripts parse',()=>{
 const html=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
 const bound=bindV3DiscoveryShell(bindV3SchedulingShell(bindV3CommunitiesShell(bindV3CreatorShell(html))))
 const scripts=h=>Array.from(h.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),m=>m[1])
 assert.equal(scripts(html).length,scripts(bound).length)
 assert.equal(html.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi,''),bound.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi,''))
 assert.ok(bound.indexOf('const v3DiscoveryBaseHubZone=hubZone')<bound.indexOf("const root='/api/onlineteacherv3/ads'"))
 for(const s of scripts(bound))new Script(s)
})
test('real adult feed uses account header, escapes content, and removes old prototype campaigns',async()=>{
 const f=fixture([{data:[row]}])
 assert.equal(f.ctx.adState.campaigns.length,0);assert.equal(f.ctx.adState.enabled,false)
 assert.match(f.ctx.hubZone(),/Real publications/);await flush()
 const html=f.ctx.hubZone();assert.match(html,/Advertisement/);assert.match(html,/Example &lt;Aluminium&gt;/);assert.match(html,/https:\/\/wa.me\/254700000001/)
 assert.equal(f.calls[0].url,'/api/onlineteacherv3/ads?view=feed')
 assert.equal(f.calls[0].options.headers['X-Vibe-Account'],owner)
 f.ctx.zoneTab='Minis';assert.doesNotMatch(f.ctx.hubZone(),/Advertisement/)
 f.ctx.zoneTab='For you';f.ctx.query='math';assert.doesNotMatch(f.ctx.hubZone(),/Advertisement/)
 f.ctx.query='';f.ctx.user=null;assert.doesNotMatch(f.ctx.hubZone(),/Advertisement/)
})
test('no fallback when backend denies or returns no eligible ads',async()=>{
 const f=fixture([{error:'Unavailable'}]);f.ctx.hubZone();await flush();assert.doesNotMatch(f.ctx.hubZone(),/Advertisement/)
 const g=fixture([{data:[]}]);g.ctx.hubZone();await flush();assert.doesNotMatch(g.ctx.hubZone(),/Advertisement/)
})
test('hide/report persists through canonical API and founder queue is not a demo',async()=>{
 const f=fixture([{data:[row]},{data:true},{error:'Founder authority required'}])
 f.ctx.hubZone();await flush();f.ctx.adAction('ad-hide',id);await flush()
 assert.equal(JSON.parse(f.calls[1].options.body).action,'hide');assert.doesNotMatch(f.ctx.hubZone(),/Advertisement/)
 f.ctx.adAction('ad-owner','');await flush();assert.match(f.dialogs.at(-1).body,/Founder authority required/)
 assert.equal(f.calls[2].url,'/api/onlineteacherv3/ads?view=review')
})
test('creative validation rejects foreign assets, bad phones, absent permission and malformed dates',()=>{
 const imagePath=owner+'/'+id+'.jpg'
 const input={title:'Example advertiser',advertiser:'Example',body:'Quality fittings',phone:'+254 700 000 001',cta:'Contact',startsAt:new Date().toISOString(),endsAt:end,permission:true}
 const saved=adInput(input,owner,imagePath);assert.ok(saved)
 const creative=adCreative(saved.creative,owner);assert.equal(creative.phone,'254700000001')
 assert.equal(adInput({...input,permission:false},owner,imagePath),null)
 assert.equal(adInput({...input,phone:'javascript:alert(1)'},owner,imagePath),null)
 assert.equal(adInput({...input,endsAt:'invalid'},owner,imagePath),null)
 assert.equal(adCreative(saved.creative,id),null)
 const projection=adPublic({id,owner_id:owner,title:input.title,creative:saved.creative,starts_at:input.startsAt,ends_at:end})
 assert.equal(projection.phone,'254700000001');assert.equal(Object.hasOwn(projection,'imagePath'),false);assert.equal(Object.hasOwn(projection,'owner_id'),false)
})
