// Public design-review regression. No credentials are required.
// CLASSROOM_PREVIEW_BASE_URL runs the same browser checks on the deployed route.
// An optional CLASSROOM_PREVIEW_SIGNED_IN_STATE can additionally verify a real
// existing browser session; the loopback cases use inert cookies, not real users.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const require=createRequire(import.meta.url)
const testModules=process.env.LIVE_TEST_MODULES||'/tmp/live-test/node_modules'
const output=process.env.CLASSROOM_PREVIEW_SCREENSHOTS||'/tmp/live-test/v3-populated-screenshots'
mkdirSync(output,{recursive:true})
const hosted=Boolean(process.env.CLASSROOM_PREVIEW_BASE_URL)
let base=process.env.CLASSROOM_PREVIEW_BASE_URL,server
const signedInState=process.env.CLASSROOM_PREVIEW_SIGNED_IN_STATE
const {chromium}=hosted&&process.env.PLAYWRIGHT_MODULE?await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href):require(testModules+'/playwright')
if(!hosted){
 const {build,transformSync}=require(testModules+'/esbuild')
 const routeSource=readFileSync('app/classroom-preview/page.tsx','utf8')
 const routeCode=transformSync(routeSource,{loader:'tsx',format:'cjs',jsx:'automatic'}).code
 const fixtureComponent=()=>null
 const module={exports:{}}
 const imports={'react/jsx-runtime':require(testModules+'/react/jsx-runtime'),'./PreviewFixture':fixtureComponent}
 // Fail if the actual page introduces any identity/service/navigation import.
 new Function('require','module','exports',routeCode)(name=>{if(!Object.hasOwn(imports,name))throw Error('Review route must not import '+name);return imports[name]},module,module.exports)
 assert.equal(module.exports.default()?.type,fixtureComponent)
 assert.deepEqual(module.exports.metadata.robots,{index:false,follow:false,noarchive:true})
 const bundled=await build({stdin:{contents:"import React from 'react'; import {createRoot} from 'react-dom/client'; import ClassroomPreviewPage from './app/classroom-preview/page'; createRoot(document.getElementById('root')).render(<ClassroomPreviewPage/>);",loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,outdir:'out',entryNames:'preview',jsx:'automatic',platform:'browser',nodePaths:[testModules],define:{'process.env.NODE_ENV':'\"production\"'},metafile:true})
 const inputs=Object.keys(bundled.metafile.inputs)
 // Enforce that the sample adapter and presentational component pull no
 // session engine, database, auth, microphone, or private-data implementation.
 for(const input of inputs)assert.ok(!/\/(?:supabase|identity|auth|api|lib\/live|vibemesh)\//i.test('/'+input),'Unexpected review dependency '+input)
 const assets=new Map(bundled.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
 assert.ok(assets.has('/preview.js')&&assets.has('/preview.css'))
 server=createServer((req,res)=>{
   const path=new URL(req.url,'http://127.0.0.1').pathname
   if(assets.has(path)){res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css'});return res.end(assets.get(path))}
   if(path!=='/classroom-preview'){res.writeHead(404);return res.end()}
   res.writeHead(200,{'Content-Type':'text/html','X-Robots-Tag':'noindex, nofollow, noarchive'})
   res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><link rel="stylesheet" href="/preview.css"><style>body{margin:0}</style></head><body><div id="root"></div><script src="/preview.js"></script></body></html>')
 })
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 base='http://127.0.0.1:'+server.address().port
}
const layoutBaseline={}
const browser=await chromium.launch({headless:true})
try{
 const reviewUrl=new URL('/classroom-preview',base).href
 async function direct(context){
   const page=await context.newPage()
   const response=await page.goto(reviewUrl)
   assert.equal(response.status(),200)
   assert.equal(new URL(page.url()).pathname,'/classroom-preview')
   assert.equal(response.request().redirectedFrom(),null,'review must open without a redirect')
   await page.locator('[data-canonical-classroom]').waitFor()
   assert.equal(await page.locator('[data-mode="neutral"]').getAttribute('aria-pressed'),'true')
   assert.equal(await page.locator('[data-canonical-classroom]').getAttribute('data-classroom-kind'),'review')
   for(const part of ['header','context','workspace','center','tool-controls','toolbar','stage','dock'])assert.equal(await page.locator('[data-classroom-part="'+part+'"]').count(),1,'One shared canonical '+part)
   assert.equal(await page.locator('[data-canonical-classroom]').getAttribute('data-studio-workspace'),'true','Review uses approved Studio workspace primitives')
   assert.match(await page.locator('[data-canonical-classroom]').evaluate(el=>getComputedStyle(el).backgroundImage),/^radial-gradient\((?:ellipse )?at 50% 0(?:px|%), rgb\(255, 255, 255\) 0(?:px|%), rgba\(0, 0, 0, 0\) 70%\)$/,'Exact approved Studio radial backdrop')
   assert.equal(await page.locator('[data-canonical-classroom]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(237, 243, 252)','Approved Studio background color')
   assert.equal(await page.locator('[data-v3-room-id],[data-v3-account-id],[data-v3-session-role]').count(),0,'Sample review never receives actual session identity')
   assert.equal(await page.locator('[data-private-preparation],[data-preview-access],[data-preview-signin],[data-preview-retry]').count(),0)
   assert.match(await page.locator('meta[name="robots"]').getAttribute('content'),/noindex/)
   return page
 }
 const anonymous=await browser.newContext()
 await direct(anonymous);await anonymous.close()
 // Cookies must not gate the page. In loopback these are inert state markers,
 // not claims of a real Google login. A hosted signed-in state is optional.
 if(!hosted||signedInState){
   for(const role of hosted?['signed-in']:['owner','nonowner','restricted','expired']){
     const context=await browser.newContext(hosted?{storageState:signedInState}:{})
     if(!hosted)await context.addCookies([{name:'preview-test',value:role,url:base}])
     await direct(context);await context.close()
   }
 }
 console.log('PASS: direct neutral design review; no account requirement or redirect; noindex; '+(hosted?(signedInState?'signed-out and supplied signed-in browser':'signed-out hosted browser'):'signed-out and four inert account-cookie cases'))
 for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
  const context=await browser.newContext({viewport:{width,height}})
  const errors=[],liveRequests=[]
  // Detect microphone/RTC and other privileged actions without granting any permission.
  await context.addInitScript(()=>{
    window.__previewPrivilegedCalls=[]
    if(navigator.mediaDevices?.getUserMedia)navigator.mediaDevices.getUserMedia=()=>{window.__previewPrivilegedCalls.push('microphone');return Promise.reject(Error('Review cannot access microphone'))}
    if(window.RTCPeerConnection)window.RTCPeerConnection=new Proxy(window.RTCPeerConnection,{construct(){window.__previewPrivilegedCalls.push('rtc');throw Error('Review cannot create RTC')}})
  })
  const page=await context.newPage()
  page.on('pageerror',error=>errors.push(String(error)))
  page.on('request',request=>{
   const url=new URL(request.url()),path=url.pathname
   // Global site telemetry/static assets are not classroom authority.
   if(/\/(?:api\/(?:live|onlineteacherv[123]|identity|hq\/(?!visitors(?:\/|$))|auth)|rest\/v1|realtime\/v1|auth\/v1)(?:\/|$)/i.test(path)||(!hosted&&/^(?:fetch|xhr|websocket)$/.test(request.resourceType())))liveRequests.push(request.url())
  })
  page.on('websocket',socket=>liveRequests.push(socket.url()))
  const response=await page.goto(reviewUrl)
  assert.equal(response.status(),200)
  await page.locator('[data-canonical-classroom]').waitFor()
  assert.equal(await page.locator('[data-mode="neutral"]').getAttribute('aria-pressed'),'true')
  const checkGeometry=async(label)=>{
   const geometry=await page.evaluate(()=>{const stage=document.querySelector('[data-classroom-stage]').getBoundingClientRect(),slide=document.querySelector('[data-classroom-slide]').getBoundingClientRect(),shell=document.querySelector('[data-canonical-classroom]').getBoundingClientRect(),footer=document.querySelector('[data-classroom-part="dock"]').getBoundingClientRect();return {horizontal:document.documentElement.scrollWidth<=innerWidth+1,slide:slide.width>0&&slide.height>0&&slide.left>=stage.left-1&&slide.right<=stage.right+1&&slide.top>=stage.top-1&&slide.bottom<=stage.bottom+1,footer:footer.bottom<=shell.bottom+1&&footer.right<=innerWidth+1}})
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
   const signature=await page.locator('[data-canonical-classroom]').evaluate(el=>{const read=(node,keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(node)[k]])),part=name=>el.querySelector('[data-classroom-part="'+name+'"]');return {shell:read(el,['display','padding','gap','backgroundImage','color']),header:read(part('header'),['display','padding','borderRadius','backgroundColor']),workspace:read(part('workspace'),['display','gap']),center:read(part('center'),['display','gap']),stage:read(part('stage'),['display']),dock:read(part('dock'),['display','padding','borderRadius','backgroundColor'])}})
   const key=width+'x'+height
   if(mode==='neutral')layoutBaseline[key]=signature
   else assert.deepEqual(signature,layoutBaseline[key],'Preview roles use the same rendered canonical geometry and palette')
   await toggle(chat,true)
   if(width<=900||height<=540){
    const sheet=page.locator('[data-classroom-part="communication"]')
    assert.equal(await sheet.evaluate(e=>getComputedStyle(e).position),'absolute','Compact communication uses a transient panel')
    const close=page.getByRole('button',{name:'Close communication',exact:true})
    console.log('Preview communication display',JSON.stringify({mode,width,height,...await sheet.evaluate(e=>({display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility,rect:e.getBoundingClientRect().toJSON()}))}))
    assert.equal(await sheet.evaluate(e=>getComputedStyle(e).display),'flex','Mounted communication must override preparation-only mobile hiding')
    await close.waitFor({state:'visible'})
    await page.waitForFunction(()=>{const b=document.querySelector('[aria-label="Close communication"]');if(!b)return false;const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))},{},{timeout:2000})
    await close.focus()
    assert.equal(await close.evaluate(e=>document.activeElement===e),true,'Visible close control receives focus')
    await page.keyboard.press('Escape')
    await sheet.waitFor({state:'detached'})
    assert.equal(await chat.evaluate(e=>document.activeElement===e),true,'Escape restores focus to communication trigger')
    await toggle(chat,true)
   }
   assert.equal(await page.locator('[data-private-preparation]').count(),mode==='teacher'?1:0)
   await checkGeometry(mode+' communication');await screenshot(mode,'-communication')
   await toggle(chat,false)
   await toggle(rail,true)
   const railPanel=page.locator('[data-classroom-part="rail"]')
   assert.equal(await railPanel.evaluate(e=>getComputedStyle(e).display),'flex','Mounted slide rail remains visible after communication dismissal')
   assert.equal(await railPanel.evaluate(e=>getComputedStyle(e).visibility),'visible')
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
   for(const action of ['microphone','hand','reactions','participants',...(mode==='teacher'?['end']:mode==='viber'?['leave']:[])])assert.equal(await page.locator('[data-action="'+action+'"]').isDisabled(),true,action+' must remain disabled in public review')
  }
  assert.deepEqual(errors,[]);assert.deepEqual(liveRequests,[]);assert.deepEqual(await page.evaluate(()=>window.__previewPrivilegedCalls),[])
  await context.close()
 }
 writeFileSync(output+'/canonical-layout-contract.json',JSON.stringify(layoutBaseline,null,2))
 console.log('PASS: rendered canonical layout signature captured across all four viewports')
 console.log('PASS: '+(hosted?'actual hosted public preview':'committed public page and React/TS/CSS through isolated browser fixture')+' — 12 role/viewports, collapsed tools, communication, portrait slide, assessment, sample preparation isolation, no privileged calls or live requests')
}finally{await browser.close();if(server)await new Promise(ok=>server.close(ok))}
