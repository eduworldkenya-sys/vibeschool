import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const modules=process.env.RESPONSIVE_TEST_MODULES||'/tmp/v3-responsive-browser/node_modules'
const {build}=require(modules+'/esbuild')
const {chromium}=require(modules+'/playwright-core')
const bundle=await build({entryPoints:['components/live-classroom/CanvasOverlayController.ts'],bundle:true,write:false,format:'iife',globalName:'Workspace',platform:'browser'})
const launch={headless:true}
if(process.env.RESPONSIVE_CHROMIUM==='sparticuz'){
 const binary=require(modules+'/@sparticuz/chromium')
 launch.executablePath=await binary.executablePath()
 launch.args=binary.args
}else if(process.env.RESPONSIVE_CHROMIUM)launch.executablePath=process.env.RESPONSIVE_CHROMIUM
const browser=await chromium.launch(launch)
try{
 for(const mobile of [false,true]){
  const page=await browser.newPage({viewport:mobile?{width:390,height:680}:{width:1280,height:800},hasTouch:mobile,isMobile:mobile})
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}#host{position:relative;width:100vw;height:680px;overflow:hidden}#panel{position:absolute;top:20px;right:10px;width:350px;height:260px;max-width:100%;box-sizing:border-box;background:white;border:1px solid black}#handle{touch-action:none}#field{margin-top:190px}</style><div id="host"><div id="panel"><button id="handle">Move controls</button><div><input id="field" aria-label="Formatting input"></div></div></div>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  await page.evaluate(()=>{window.controller=Workspace.attachCanvasOverlay(document.querySelector('#host'),document.querySelector('#panel'),document.querySelector('#handle'))})
  const panel=page.locator('#panel')
  const initial=await panel.boundingBox()
  assert.equal(initial.height,260)
  // A keyboard-like viewport shrink; logical document data never enters controller.
  await page.setViewportSize({width:mobile?390:1280,height:180})
  await page.waitForFunction(()=>document.querySelector('#panel').getBoundingClientRect().bottom<=window.innerHeight+1)
  const fitted=await panel.boundingBox()
  assert.ok(fitted.height<=180)
  assert.ok(fitted.y>=0&&fitted.y+fitted.height<=181)
  await page.locator('#field').fill('Visible editing')
  assert.equal(await page.locator('#field').inputValue(),'Visible editing')
  assert.ok(await panel.evaluate(el=>el.scrollHeight>el.clientHeight))
  // Rotate back to a taller workspace and verify original size restores.
  await page.setViewportSize(mobile?{width:680,height:390}:{width:1280,height:800})
  await page.waitForFunction(()=>document.querySelector('#panel').offsetHeight===260)
  await page.locator('#handle').focus()
  await page.keyboard.press('ArrowDown')
  const moved=await panel.boundingBox()
  assert.ok(moved.y>=0&&moved.y+moved.height<=390+1||!mobile)
  await page.evaluate(()=>window.controller.dispose())
  assert.equal(await panel.evaluate(el=>el.style.maxHeight),'')
  assert.equal(await panel.evaluate(el=>el.style.overflow),'')
  await page.close()
  console.log(mobile?'mobile viewport editing/reflow PASS':'desktop viewport editing/reflow PASS')
 }
}finally{await browser.close()}

// Real browser regression for the shared fitting adapter, and the same canonical
// slide format used for preparation, permanent material and public projection.
const frameBundle=await build({entryPoints:['components/live-classroom/CanvasOverlayController.ts'],bundle:true,write:false,format:'iife',globalName:'Workspace',platform:'browser'})
const protocolBundle=await build({entryPoints:['components/live-classroom/LiveSlideProtocol.ts'],bundle:true,write:false,format:'iife',globalName:'SlideProtocol',platform:'browser'})
const secondBrowser=await chromium.launch(launch)
try{
 const page=await secondBrowser.newPage({viewport:{width:390,height:680},isMobile:true,hasTouch:true})
 await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}#host{width:100vw;height:100vh;display:flex;justify-content:center;align-items:center}#frame{background:#eee;flex:none}</style><div id="host"><div id="frame"></div></div>')
 await page.addScriptTag({content:frameBundle.outputFiles[0].text})
 await page.addScriptTag({content:protocolBundle.outputFiles[0].text})
 const saved=await page.evaluate(()=>{
  const slide={title:'Orientation',body:'Original content',layout:'portrait',notes:'private'}
  const portable=SlideProtocol.exportDeck('Saved lesson',[slide],true)
  const restored=SlideProtocol.importDeck(portable).slides[0]
  const published=SlideProtocol.decodeSlide(SlideProtocol.encodeSlide(restored,1,1))
  if(restored.layout!=='portrait'||published.layout!=='portrait'||published.notes!==undefined)throw Error('Orientation round trip failed')
  window.savedSlide=restored
  window.disposeFrame=Workspace.attachWorkspaceFrame(document.querySelector('#host'),document.querySelector('#frame'),restored.layout)
  return JSON.stringify(restored)
 })
 for(const [width,height] of [[390,680],[680,390],[390,180],[1280,800]]){
  await page.setViewportSize({width,height})
  await page.waitForFunction(({width,height})=>{
   const r=document.querySelector('#frame').getBoundingClientRect()
   return r.width>0&&Math.abs(r.width/r.height-.75)<.002&&r.width<=width+1&&r.height<=height+1
  },{width,height})
  assert.equal(await page.evaluate(()=>JSON.stringify(window.savedSlide)),saved)
 }
 await page.evaluate(()=>window.disposeFrame())
 assert.equal(await page.locator('#frame').evaluate(el=>el.style.width),'')
 // Reject a detached document, not a null assertion or swallowed handler error.
 assert.equal(await page.evaluate(()=>{
  const d=document.implementation.createHTMLDocument('detached')
  try{Workspace.attachCanvasOverlay(d.body,d.createElement('div'),null);return false}catch(e){return /mounted workspace/.test(e.message)}
 }),true)
 console.log('shared frame resize, portrait persistence and detached-window negative path PASS')
}finally{await secondBrowser.close()}

// Actual approved Preparation screen, with its canonical material API boundary.
// Disposable HTTP fixture is not an authenticated production save or device IME.
const {readFileSync}=await import('node:fs')
const {createServer}=await import('node:http')
const {bindV3CreatorShell}=await import('../lib/onlineteacherv3/creator-shell-source.ts')
const approved=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const account={id:'00000000-0000-4000-8000-000000000003',name:'Preparation fixture',email:'creator@example.test',handle:'@creatorfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
const shell=bindV3CreatorShell(approved).replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
const materials=new Map(),requests=[]
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost')
 if(url.pathname==='/onlineteacherv3'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(shell)}
 res.setHeader('Content-Type','application/json')
 const reply=(code,body)=>{res.statusCode=code;res.end(JSON.stringify(code===200?{ok:true,data:body}:{ok:false,message:body.error}))}
 if(url.pathname==='/api/onlineteacherv3/studio'&&req.method==='POST'){
  let input='';for await(const chunk of req)input+=chunk
  try{
   const body=JSON.parse(input);requests.push(body.action)
   if(body.expectedId!==account.id)return reply(403,{error:'Wrong owner'})
   if(body.action==='continuity')return reply(200,{rooms:[]})
   if(body.action==='materials_list')return reply(200,{materials:[...materials.values()].map(m=>({id:m.id,title:m.title,revision:m.revision,slideCount:m.slides.length,boardCount:m.boardPages.length}))})
   if(body.action==='materials_get'){const m=materials.get(body.materialId);return m?reply(200,m):reply(404,{error:'Missing'})}
   if(body.action==='materials_save'){
    const previous=materials.get(body.materialId)
    if(body.revision!==(previous?.revision||0))return reply(409,{error:'Revision conflict'})
    const m={id:body.materialId,revision:body.revision+1,title:body.title,slides:body.slides,boardPages:body.boardPages}
    materials.set(m.id,m);return reply(200,m)
   }
  }catch{return reply(400,{error:'Invalid request'})}
 }
 return reply(200,{ok:true,items:[],nextOffset:null})
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const prepBrowser=await chromium.launch(launch)
try{
 const ctx=await prepBrowser.newContext({viewport:{width:390,height:740},hasTouch:true,isMobile:true})
 const page=await ctx.newPage()
 const errors=[];page.on('pageerror',error=>errors.push(error.message))
 async function openPreparation(p){
  await p.goto(origin+'/onlineteacherv3')
  await p.locator('[data-do="universal:tools"]:visible').first().click()
  await p.locator('[data-u="slides"]').click()
  await p.waitForFunction(()=>!document.getElementById('app').inert&&document.getElementById('slide').getBoundingClientRect().height>0)
 }
 async function assertFit(p,ratio){
  await p.waitForFunction(r=>{
   const a=document.getElementById('slide').getBoundingClientRect(),s=document.getElementById('stage').getBoundingClientRect()
   return a.width>0&&a.height>0&&Math.abs(a.width/a.height-r)<.025&&a.left>=s.left-1&&a.right<=s.right+1&&a.top>=s.top-1&&a.bottom<=s.bottom+1
  },ratio)
 }
 async function waitForSaved(predicate){
  for(let i=0;i<120;i++){
   if([...materials.values()].some(predicate))return
   await new Promise(resolve=>setTimeout(resolve,100))
  }
  assert.fail('Canonical material acknowledgement did not contain the expected content')
 }
 await openPreparation(page)
 await page.locator('#mobileRight').tap()
 await page.getByRole('button',{name:'Portrait',exact:true}).tap()
 await page.locator('#collapseRight').tap()
 await assertFit(page,3/4)
 await page.locator('#slideTitle').tap()
 await page.locator('#slideTitle').fill('Mobile Preparation portrait')
 await page.locator('#slideBody').tap()
 await page.locator('#slideBody').fill('Direct mobile editing')
 await page.waitForFunction(()=>document.getElementById('saveText').textContent==='Saved to VibeSchool')
 await waitForSaved(m=>m.slides[0].title==='Mobile Preparation portrait'&&m.slides[0].layout==='portrait'&&m.slides[0].body==='Direct mobile editing')
 // Emulate the visual-viewport-only shrink produced by an on-screen keyboard.
 // Keep layout viewport unchanged, focus and edit the actual contenteditable.
 await page.locator('#slideBody').tap()
 await page.evaluate(()=>{
  const v=window.visualViewport;Object.defineProperty(v,'height',{configurable:true,get:()=>360})
  v.dispatchEvent(new Event('resize'))
 })
 await page.waitForFunction(()=>document.getElementById('app').dataset.v3Keyboard==='true')
 await assertFit(page,3/4)
 assert.equal(await page.locator('#slideBody').evaluate(e=>document.activeElement===e),true)
 const focused=await page.locator('#slideBody').boundingBox()
 assert.ok(focused&&focused.y>=0&&focused.y+focused.height<=361,'Focused slide field must remain above the modeled keyboard')
 await page.keyboard.press('Control+End')
 await page.keyboard.type(' works')
 await page.evaluate(()=>{delete window.visualViewport.height;window.visualViewport.dispatchEvent(new Event('resize'))})
 await page.waitForFunction(()=>!document.getElementById('app').dataset.v3Keyboard)
 await page.waitForFunction(()=>document.getElementById('saveText').textContent==='Saved to VibeSchool')
 await waitForSaved(m=>m.slides[0].layout==='portrait'&&m.slides[0].body==='Direct mobile editing works')
 await page.setViewportSize({width:740,height:390})
 await assertFit(page,3/4)
 await page.setViewportSize({width:390,height:740})
 await assertFit(page,3/4)
 const fresh=await prepBrowser.newContext({viewport:{width:390,height:740},hasTouch:true,isMobile:true})
 const reopened=await fresh.newPage();reopened.on('pageerror',error=>errors.push(error.message))
 await openPreparation(reopened)
 await reopened.waitForFunction(()=>document.getElementById('slideTitle').textContent==='Mobile Preparation portrait')
 await assertFit(reopened,3/4)
 assert.match(await reopened.locator('#slideBody').innerText(),/Direct mobile editing works/)
 assert.ok(requests.includes('materials_save')&&requests.includes('materials_get'))
 await reopened.locator('#mobileRight').tap()
 await reopened.getByRole('button',{name:'Landscape',exact:true}).tap()
 await reopened.locator('#collapseRight').tap()
 await assertFit(reopened,16/9)
 await reopened.waitForFunction(()=>document.getElementById('saveText').textContent==='Saved to VibeSchool')
 await waitForSaved(m=>m.slides[0].layout==='wide')
 assert.deepEqual(errors,[])
 await fresh.close();await ctx.close()
 console.log('PASS: actual approved VibeStudio Preparation shell, touch orientation, direct text, modeled keyboard, rotation, acknowledged save and fresh-context reopen (fixture authority)')
}finally{await prepBrowser.close();await new Promise(resolve=>server.close(resolve))}
