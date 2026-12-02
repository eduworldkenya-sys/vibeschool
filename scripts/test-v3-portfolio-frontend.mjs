import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
const html=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const api=readFileSync('app/api/onlineteacherv3/portfolio/route.ts','utf8')
const line=name=>html.split('\n').find(x=>x.startsWith(name))
function fixture(responses){
 const calls=[], notices=[], slot={isConnected:true,innerHTML:'',textContent:''}
 const ctx=createContext({user:{id:'owner'},portfolio:[],portfolioEvidence:[],portfolioState:'idle',portfolioBusy:false,renderProduct(){},D:{close(){}},toast:s=>notices.push(s),E:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),fetch:async(url,options)=>{calls.push({url,options});const value=responses.shift();if(value instanceof Error)throw value;return {ok:value.ok,json:async()=>value}}})
 for(const name of ['async function loadPortfolio','async function mutatePortfolio','function publicPortfolioMarkup','async function loadPublicPortfolio'])runInContext(line(name),ctx)
 return {ctx,calls,notices,slot}
}
test('portfolio uses canonical fetch and never local sample persistence',async()=>{
 const f=fixture([{ok:true,items:[{id:'item',title:'Real evidence'}],evidence:[{id:'publication'}]},new Error('offline')])
 await f.ctx.loadPortfolio()
 assert.equal(f.ctx.portfolio[0].title,'Real evidence')
 assert.equal(f.ctx.portfolioEvidence[0].id,'publication')
 assert.equal(f.ctx.portfolioState,'ready')
 await f.ctx.loadPortfolio()
 assert.equal(f.ctx.portfolioState,'error')
 assert.equal(f.ctx.portfolio.length,0)
 assert.doesNotMatch(html,/read\('portfolio-v1'|write\('portfolio-v1'/)
})
test('create, edit, remove send verified identity and refresh canonical rows',async()=>{
 const f=fixture([{ok:true},{ok:true,items:[],evidence:[]},{ok:true},{ok:true,items:[],evidence:[]},{ok:true},{ok:true,items:[],evidence:[]}])
 for(const action of ['create','update','remove'])await f.ctx.mutatePortfolio(action,'item',{title:'Real'})
 assert.deepEqual(f.calls.filter(x=>x.options.method==='POST').map(x=>JSON.parse(x.options.body).action),['create','update','remove'])
 assert.ok(f.calls.filter(x=>x.options.method==='POST').every(x=>JSON.parse(x.options.body).expectedId==='owner'))
 assert.equal(f.calls.filter(x=>!x.options.method).length,3)
})
test('failed mutation does not invent a row or report success',async()=>{
 const f=fixture([{ok:false,message:'Ownership denied'}])
 await f.ctx.mutatePortfolio('update','foreign')
 assert.deepEqual(f.notices,['Ownership denied'])
 assert.equal(f.ctx.portfolio.length,0)
 assert.equal(f.calls.length,1)
})
test('public portfolio renders only RPC response and escapes title',async()=>{
 const f=fixture([{ok:true,items:[{title:'<script>',description:'Public',publication_id:null}]},{ok:false}])
 await f.ctx.loadPublicPortfolio('teacher',f.slot)
 assert.match(f.slot.innerHTML,/&lt;script&gt;/)
 assert.doesNotMatch(f.slot.innerHTML,/View evidence/)
 assert.equal(f.calls[0].url,'/api/onlineteacherv3/portfolio?username=teacher')
 await f.ctx.loadPublicPortfolio('teacher',f.slot)
 assert.match(f.slot.textContent,/unavailable/)
})
test('API reuses canonical RLS and public RPC, verifies origin and account',()=>{
 assert.match(api,/pro_get_public_portfolio/)
 assert.match(api,/readV3Account\(client\)/)
 assert.match(api,/account.id !== body.expectedId/)
 assert.match(api,/req.headers.get\('origin'\) !== req.nextUrl.origin/)
 assert.match(api,/\.eq\('author_id', account.id\)/)
 assert.equal((api.match(/\.eq\('owner_id', account.id\)/g)||[]).length,3)
 assert.doesNotMatch(api,/service_role|SERVICE_ROLE/)
})

