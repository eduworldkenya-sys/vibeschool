// The existing pilot runs this against the committed page and client components.
// Only the identity transport and Next notFound boundary are replaced in the
// loopback harness; no production credentials, session actions or live writes.
// Set CLASSROOM_PREVIEW_BASE_URL + both storage-state paths for actual-host verification.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {readFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const require=createRequire(import.meta.url)
const testModules=process.env.LIVE_TEST_MODULES||'/tmp/live-test/node_modules'
const output=process.env.CLASSROOM_PREVIEW_SCREENSHOTS||'/tmp/live-test/v3-populated-screenshots'
mkdirSync(output,{recursive:true})
const hosted=Boolean(process.env.CLASSROOM_PREVIEW_BASE_URL)
let base=process.env.CLASSROOM_PREVIEW_BASE_URL,server
let ownerState=process.env.CLASSROOM_PREVIEW_OWNER_STATE,nonownerState=process.env.CLASSROOM_PREVIEW_NONOWNER_STATE
const {chromium}=hosted&&process.env.PLAYWRIGHT_MODULE?await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href):require(testModules+'/playwright')
if(hosted){
 if(!ownerState||!nonownerState)throw Error('Both authorized founder and nonowner browser states are required for hosted verification')
}else{
 const {build,transformSync}=require(testModules+'/esbuild')
 const routeCode=transformSync(readFileSync('app/classroom-preview/page.tsx','utf8'),{loader:'tsx',format:'cjs',jsx:'automatic'}).code
 const fixtureComponent=()=>null
 const notFoundError=Symbol('not-found')
 async function route(role){
   const module={exports:{}}
   const user=role==='anonymous'?null:{id:'fixture-account',email_confirmed_at:role==='unverified'?null:'2026-12-01'}
   const identityClient=async()=>({auth:{getUser:async()=>({data:{user},error:role==='auth-error'?Error('Unavailable'):null})},rpc:async name=>{
     if(name==='is_platform_owner')return {data:role!=='nonowner',error:role==='rpc-error'?Error('Unavailable'):null}
     if(name==='get_my_auth_access_state')return {data:{authenticated:true,account_status:role==='restricted'?'restricted':'active',is_anonymized:role==='anonymized'},error:null}
     throw Error('Unexpected RPC: '+name)
   }})
   const imports={'react/jsx-runtime':require(testModules+'/react/jsx-runtime'),'next/navigation':{notFound:()=>{throw notFoundError}},'@/lib/identity/server':{identityClient},'./PreviewFixture':fixtureComponent}
   new Function('require','module','exports',routeCode)(name=>{if(!Object.hasOwn(imports,name))throw Error('Unexpected import '+name);return imports[name]},module,module.exports)
   try{const result=await module.exports.default();assert.equal(result?.type,fixtureComponent);return true}catch(error){if(error===notFoundError)return false;throw error}
 }
 for(const role of ['anonymous','nonowner','restricted','anonymized','unverified','auth-error','rpc-error'])assert.equal(await route(role),false,role+' must be denied')
 assert.equal(await route('owner'),true)
 console.log('PASS: actual server page with injected identity transport, seven denial states and founder access')
 const bundled=await build({stdin:{contents:"import React from 'react'; import {createRoot} from 'react-dom/client'; import PreviewFixture from './app/classroom-preview/PreviewFixture'; createRoot(document.getElementById('root')).render(<PreviewFixture/>);",loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,outdir:'out',entryNames:'preview',jsx:'automatic',platform:'browser',nodePaths:[testModules],define:{'process.env.NODE_ENV':'"production"'}})
 const assets=new Map(bundled.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
 assert.ok(assets.has('/preview.js')&&assets.has('/preview.css'))
 server=createServer(async(req,res)=>{
   const path=new URL(req.url,'http://127.0.0.1').pathname
   if(assets.has(path)){res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css'});return res.end(assets.get(path))}
   if(path!=='/classroom-preview'){res.writeHead(404);return res.end()}
   const role=(req.headers.cookie||'').match(/(?:^|; *)preview-test=([a-z-]+)/)?.[1]||'anonymous'
   if(!await route(role)){res.writeHead(404,{'Cache-Control':'private, no-store'});return res.end('Not found')}
   res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'private, no-store'})
   res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/preview.css"><style>body{margin:0}</style></head><body><div id="root"></div><script src="/preview.js"></script></body></html>')
 })
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 base='http://127.0.0.1:'+server.address().port
 const state=role=>({cookies:[{name:'preview-test',value:role,domain:'127.0.0.1',path:'/',expires:-1,httpOnly:true,secure:false,sameSite:'Strict'}],origins:[]})
 ownerState=state('owner');nonownerState=state('nonowner')
}
const browser=await chromium.launch({headless:true})
try{
 const denied=await browser.newPage()
 const anonymousResponse=await denied.goto(new URL('/classroom-preview',base).href)
 assert.equal(await denied.locator('[data-canonical-classroom]').count(),0,'anonymous visitor must not see preview')
 if(!hosted)assert.equal(anonymousResponse.status(),404)
 await denied.close()
 const other=await browser.newContext({storageState:nonownerState})
 const deniedUser=await other.newPage()
 await deniedUser.goto(new URL('/classroom-preview',base).href)
 assert.equal(await deniedUser.locator('[data-canonical-classroom]').count(),0,'authenticated nonowner must not see preview')
 await other.close()
 for(const [width,height] of [[1440,900],[390,844],[844,390]]){
  const context=await browser.newContext({storageState:ownerState,viewport:{width,height}})
  const page=await context.newPage(),errors=[],liveRequests=[]
  page.on('pageerror',error=>errors.push(String(error)))
  page.on('request',request=>{if(/\/api\/(?:live|onlineteacherv[123])\//.test(new URL(request.url()).pathname))liveRequests.push(request.url())})
  const response=await page.goto(new URL('/classroom-preview',base).href)
  assert.equal(response.status(),200)
  await page.locator('[data-canonical-classroom]').waitFor()
  const checkGeometry=async(label)=>{
   const geometry=await page.evaluate(()=>{const stage=document.querySelector('[data-classroom-stage]').getBoundingClientRect(),slide=document.querySelector('[data-classroom-slide]').getBoundingClientRect(),shell=document.querySelector('[data-canonical-classroom]').getBoundingClientRect(),footer=document.querySelector('[data-canonical-classroom] footer').getBoundingClientRect();return {horizontal:document.documentElement.scrollWidth<=innerWidth+1,slide:slide.width>0&&slide.height>0&&slide.left>=stage.left-1&&slide.right<=stage.right+1&&slide.top>=stage.top-1&&slide.bottom<=stage.bottom+1,footer:footer.bottom<=shell.bottom+1&&footer.right<=innerWidth+1}})
   assert.deepEqual(geometry,{horizontal:true,slide:true,footer:true},label+' '+width+'x'+height)
  }
  const screenshot=(mode,suffix='')=>page.screenshot({path:output+'/reference-canonical-preview-'+mode+'-'+width+'x'+height+suffix+'.png'})
  const chat=page.getByRole('button',{name:'Chat & notes',exact:true}),rail=page.getByRole('button',{name:'Slides',exact:true}),tools=page.getByRole('button',{name:'Tools',exact:true})
  async function toggle(button,open){if(await button.getAttribute('aria-expanded')!==String(open))await button.click()}
  for(const mode of ['neutral','teacher','viber']){
   await page.locator('[data-mode="'+mode+'"]').click()
   assert.equal(await page.locator('[data-canonical-classroom]').count(),1)
   assert.equal(await page.locator('[data-action="end"]').count(),mode==='teacher'?1:0)
   assert.equal(await page.locator('[data-action="leave"]').count(),mode==='viber'?1:0)
   await toggle(rail,false);await toggle(chat,false);await toggle(tools,false)
   await checkGeometry(mode+' collapsed');await screenshot(mode)
   await toggle(chat,true)
   assert.equal(await page.locator('[data-private-preparation]').count(),mode==='teacher'?1:0)
   await checkGeometry(mode+' communication');await screenshot(mode,'-communication')
   await toggle(chat,false)
   await toggle(rail,true)
   if(mode==='viber'){
    assert.equal(await page.locator('[data-slide-id="chambers"]').isDisabled(),true)
    await page.locator('[data-action="explore"]').click()
   }
   await page.locator('[data-slide-id="chambers"]').click()
   assert.equal(await page.locator('[data-classroom-slide]').getAttribute('data-aspect'),'portrait')
   await toggle(rail,false);await checkGeometry(mode+' portrait slide');await screenshot(mode,'-portrait-slide')
   await toggle(rail,true);await page.locator('[data-slide-id="check"]').click();await toggle(rail,false)
   assert.equal(await page.getByRole('button',{name:'Left ventricle',exact:true}).count(),1)
   await toggle(tools,true);await checkGeometry(mode+' assessment');await screenshot(mode,'-assessment')
   if(mode==='viber'){await page.getByRole('button',{name:'Left ventricle',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Left ventricle',exact:true}).getAttribute('aria-pressed'),'true')}
   assert.equal(await page.locator('[data-action="microphone"]').isDisabled(),true)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(liveRequests,[])
  await context.close()
 }
 console.log('PASS: '+(hosted?'actual hosted owner preview':'committed React/TS/CSS and server page through loopback identity fixture')+' — 9 role/viewports, collapsed tools, communication, portrait slide, assessment, privacy and denial, no live requests')
}finally{await browser.close();if(server)await new Promise(ok=>server.close(ok))}
