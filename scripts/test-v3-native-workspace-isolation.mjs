import assert from 'node:assert/strict'
import { existsSync, realpathSync, lstatSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

// Chat 5 / #2381. Run only in a disposable, local-backend checkout.
// Export the integrated candidate with git archive, remove the product roots
// below (not shared engines), install dependencies, then run --runtime.
// Drive the approved teacher shell's real controls and the actual registered
// Viber workspace. Native HTTP acknowledgements bind both views to one room.
const productRoots = ['app/onlineteacherv1', 'app/onlineteacherv2',
  'components/onlineteacherv1', 'components/onlineteacherv2',
  'lib/onlineteacherv1', 'lib/onlineteacherv2']
const nativeApi = '/api/onlineteacherv3/classroom'
const sharedApi = new Set(['/api/onlineteacherv1/marketplace/schedule',
  '/api/onlineteacherv1/marketplace/bookings'])
function forbiddenPath(path) {
  return /^\/(?:onlineteacherv[12](?:\/|$)|student\/(?:live|tutoring)(?:\/|$)|tuition\/lessons(?:\/|$))/.test(path)
    || (/^\/api\/onlineteacherv[12](?:\/|$)/.test(path) && !sharedApi.has(path))
}
function loopback(value) {
  const url = new URL(value)
  assert.equal(url.protocol, 'http:')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Only a loopback test backend is allowed')
  assert.ok(!url.username && !url.password && !url.search && !url.hash)
  return url
}
function verifySourceIsolation(root, exists = existsSync) {
  for (const path of productRoots) assert.ok(!exists(resolve(root, path)), `Legacy product source still present: ${path}`)
  assert.ok(exists(resolve(root, 'app/onlineteacherv3/VibeSchool-Pro-Universal.html')), 'Approved V3 shell missing')
  assert.ok(exists(resolve(root, 'app/api/onlineteacherv3/classroom/route.ts')), 'Native classroom adapter missing')
}
function selfTest() {
  const root = '/isolated'
  const sources = new Set(['app/onlineteacherv3/VibeSchool-Pro-Universal.html', 'app/api/onlineteacherv3/classroom/route.ts'].map(p => resolve(root,p)))
  verifySourceIsolation(root, p => sources.has(p))
  for (const p of productRoots) {
    sources.add(resolve(root,p)); assert.throws(() => verifySourceIsolation(root, p => sources.has(p)), /Legacy product source/); sources.delete(resolve(root,p))
  }
  assert.throws(() => verifySourceIsolation(root, () => false), /Approved V3 shell missing/)
  for (const p of ['/onlineteacherv1','/onlineteacherv2/join','/student/live','/student/tutoring','/tuition/lessons/1','/api/onlineteacherv1/anything']) assert.ok(forbiddenPath(p),p)
  for (const p of ['/vibeclass/join','/onlineteacherv3',nativeApi,...sharedApi]) assert.ok(!forbiddenPath(p),p)
  for (const p of ['https://vibeschool.co.ke','http://127.0.0.1.example.com','http://localhost@evil.test','http://localhost?x=1']) assert.throws(() => loopback(p))
  assert.equal(loopback('http://127.0.0.1:54321').port,'54321')
  console.log('PASS: isolation guard positive/negative controls (not classroom acceptance)')
}
function actionResponse(page, action) {
  return page.waitForResponse(r => new URL(r.url()).pathname === nativeApi && r.request().method() === 'POST' && r.request().postDataJSON()?.action === action, {timeout:45000})
}
async function data(response) {
  const body = await response.json()
  assert.ok(response.ok() && body.ok === true, `Native classroom command failed: ${body.code ?? response.status()}`)
  return body.data
}
async function account(page, origin) {
  await page.goto(origin+'/onlineteacherv3')
  await page.waitForFunction(() => !!window.__v3Account?.id && !!window.__v3Account?.handle)
  return page.evaluate(() => ({id:window.__v3Account.id,handle:window.__v3Account.handle}))
}
async function workspace(page, room, role) {
  const surface = role==='teacher'?page.locator(`#app[data-mode="live"][data-v3-room-id="${room}"][data-v3-session-role="teacher"]`):page.locator(`#product.p-classroom[data-v3-approved-shell="true"][data-v3-classroom-workspace][data-v3-room-id="${room}"][data-v3-session-role="${role}"]`)
  await surface.waitFor({state:'visible',timeout:45000})
  assert.equal(await surface.count(),1,'Exactly one active workspace per role')
  assert.ok(await surface.getAttribute('data-v3-account-id'),'Account-bound renderer required')
  assert.equal(await surface.getAttribute('data-vibestudio-connected'),null,'Legacy renderer substitution prohibited')
  const canvas = surface.locator(role==='teacher'?'#stage':'[data-v3-canvas]')
  await canvas.waitFor({state:'visible'})
  for (const viewport of [{width:1440,height:900},{width:768,height:1024},{width:390,height:844},{width:844,height:390}]) {
    await page.setViewportSize(viewport)
    const box = await canvas.boundingBox()
    assert.ok(box && box.width>0 && box.height>0 && box.x>=-1 && box.x+box.width<=viewport.width+1, `Canvas clipped at ${viewport.width}x${viewport.height}`)
  }
  return surface
}
async function runtime() {
  assert.equal(process.env.V3_ISOLATION_LOCAL_ONLY,'1','Explicit disposable local backend acknowledgement required')
  const backend = loopback(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
  if(process.env.SUPABASE_URL) assert.equal(loopback(process.env.SUPABASE_URL).origin,backend)
  const root = realpathSync(process.cwd())
  assert.ok(!existsSync(resolve(root,'.git')),'Use an exported disposable tree, not a development checkout')
  assert.ok(!existsSync(resolve(root,'.next')),'Build fresh after physical source removal')
  assert.ok(existsSync(resolve(root,'node_modules')) && !lstatSync(resolve(root,'node_modules')).isSymbolicLink(),'Install dependencies in the isolated tree')
  verifySourceIsolation(root)
  const teacherState = process.env.V3_ISOLATION_TEACHER_STATE
  const viberState = process.env.V3_ISOLATION_VIBER_STATE
  assert.ok(teacherState && viberState && realpathSync(teacherState)!==realpathSync(viberState),'Two separate local fixture auth states required')
  const {chromium} = await import('playwright')
  const build = spawnSync('npm',['run','build'],{cwd:root,stdio:'inherit',env:process.env})
  assert.equal(build.status,0,'Build with product modules absent failed')
  const port=Number(process.env.V3_ISOLATION_PORT??43183)
  assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535)
  const origin=`http://127.0.0.1:${port}`
  const server=spawn('node',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,stdio:'inherit',env:process.env})
  let browser
  try {
    let ready=false
    for(let i=0;i<60;i++) {
      assert.equal(server.exitCode,null,'Isolated server exited')
      try {const r=await fetch(origin+'/onlineteacherv3',{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break}} catch {}
      await new Promise(r=>setTimeout(r,500))
    }
    assert.ok(ready,'Isolated server did not become ready')
    browser=await chromium.launch({headless:true})
    const teacher=await browser.newContext({storageState:teacherState,viewport:{width:1440,height:900},serviceWorkers:'block'})
    const viber=await browser.newContext({storageState:viberState,viewport:{width:390,height:844},serviceWorkers:'block'})
    const forbidden=[]
    for(const context of [teacher,viber]) await context.route('**/*',route=>{
      const url=new URL(route.request().url())
      if((url.origin!==origin && url.origin!==backend) || (url.origin===origin && forbiddenPath(url.pathname))) {forbidden.push(url.origin===origin?url.pathname:'external origin');return route.abort()}
      return route.continue()
    })
    const t=await teacher.newPage(),v=await viber.newPage()
    const ta=await account(t,origin),va=await account(v,origin)
    assert.notEqual(ta.id,va.id,'Accounts must be independent')
    assert.notEqual(ta.handle,va.handle,'Expected distinct canonical usernames')
    const start=actionResponse(t,'start')
    await t.locator('[data-do="start"]:visible').first().click()
    await t.locator('#readyName').fill('Isolation '+randomUUID().slice(0,8))
    await t.locator('#roomVisibility').selectOption('unlisted')
    await t.locator('#startDemo').click()
    const hosted=await data(await start)
    assert.equal(hosted.role,'teacher');assert.equal(hosted.phase,'hosting')
    const room=hosted.roomId
    assert.match(room,/^[0-9a-f-]{36}$/i)
    const host=await workspace(t,room,'teacher')
    await t.setViewportSize({width:1440,height:900})
    const hostRead=await data(await actionResponse(t,'get'))
    assert.equal(hostRead.roomId,room);assert.equal(hostRead.role,'teacher');assert.equal(hostRead.phase,'hosting')
    await v.bringToFront()
    const requested=actionResponse(v,'wait_request')
    await v.goto(origin+'/vibeclass/join?room='+encodeURIComponent(room))
    await v.locator('[data-v3-action="request-admission"]').click()
    const pending=await data(await requested)
    assert.equal(pending.roomId,room);assert.equal(pending.phase,'pending')
    assert.equal(await v.locator('[data-v3-classroom-workspace]').count(),0,'Pending admission cannot enter classroom')
    const joined=actionResponse(v,'join')
    const username=va.handle.replace(/^@/,'')
    assert.match(username,/^[a-z][a-z0-9_]{2,23}$/)
    const name=t.getByText(username,{exact:true}).or(t.getByText('@'+username,{exact:true}))
    await t.bringToFront()
    await host.locator('#livePeople').click()
    const pendingRow=t.locator('#v3WaitingRows .stateRow').filter({has:name})
    await pendingRow.waitFor({state:'visible'})
    const decided=actionResponse(t,'wait_decide')
    await pendingRow.locator('[data-v3-admit="true"]').click()
    assert.equal((await data(await decided)).decided,true)
    await v.bringToFront()
    // No Viber click after approval: native registered join must occur automatically.
    const entered=await data(await joined)
    assert.equal(entered.roomId,room);assert.equal(entered.role,'viber');assert.equal(entered.phase,'registered')
    const participant=await workspace(v,room,'viber')
    assert.equal(await participant.locator('[data-v3-action="end"]').count(),0,'Viber must not have host controls')
    await t.bringToFront()
    await t.locator('#closeModal').click()
    const slideTitle='Isolated teaching '+randomUUID().slice(0,8)
    await host.locator('#slideTitle').fill(slideTitle)
    await host.locator('#slideBody').fill('One canonical classroom presentation')
    const published=t.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='publish_slide',{timeout:45000})
    await host.locator('#livePresent').click()
    assert.ok((await published).ok(),'Teacher publication must be acknowledged')
    await v.bringToFront()
    await participant.getByText(slideTitle,{exact:true}).first().waitFor({state:'visible'})
    const raised=actionResponse(v,'help')
    await participant.locator('[data-v3-action="raise-hand"]').click()
    assert.equal((await data(await raised)).needsHelp,true)
    await t.bringToFront()
    await host.locator('#livePeople').click()
    await t.locator('#modalBody .stateRow').filter({has:name}).getByText('Hand raised',{exact:true}).waitFor({state:'visible'})
    await t.locator('#closeModal').click()
    const ended=actionResponse(t,'end')
    await host.locator('#endClass').click()
    await t.locator('#confirmEnd').click()
    assert.equal((await data(await ended)).status,'ended')
    await v.locator('[data-v3-classroom-ended]').waitFor({state:'visible'})
    assert.deepEqual(forbidden,[],'Unexpected legacy or external runtime requests')
    console.log('PASS: isolated local two-account native teacher/Viber workspace, admission, slide publication, raised hand and end; NOT physical audio, complete content suite, archive or production acceptance')
  } finally {try {await browser?.close()} finally {server.kill('SIGTERM')}}
}

async function nativeBindingSelfTest(){
 const {stripTypeScriptTypes}=await import('node:module')
 const room='00000000-0000-4000-8000-000000000001'
 const account='00000000-0000-4000-8000-000000000002'
 const device='00000000-0000-4000-8000-000000000003'
 const person='00000000-0000-4000-8000-000000000004'
 const {isRoomId}=await import('../lib/live/v3-join-route.mjs')
 const source=readFileSync('app/onlineteacherv3/join/JoinPanel.tsx','utf8')
 const begin=source.indexOf('export async function advanceNativeAdmission')
 const finish=source.indexOf('\nfunction nativeError',begin)
 assert.ok(begin>=0&&finish>begin,'Native admission function missing')
 const ts=source.slice(begin,finish).replace('export async function','async function')
 const advance=new Function('isRoomId',stripTypeScriptTypes(ts)+'\nreturn advanceNativeAdmission')(isRoomId)
 let count=0
 async function run(phases,expected,opts={}){
  const calls=[]
  const ctrl=new AbortController()
  if(opts.cancelBefore)ctrl.abort()
  const command=async(action,fields)=>{
   assert.deepEqual(fields,action==='join'||action==='get'?{roomId:room,presenceDeviceId:device}:{roomId:room})
   const phase=phases[calls.length]
   calls.push(action)
   if(opts.cancelAfterStatus&&action==='wait_status')ctrl.abort()
   return {identity:{personId:person,username:'viber_a'},data:{roomId:room,phase,role:'viber',status:'active',version:1,mode:'open',prompt:null,history:[],presentedPromptId:null,presentedSeq:0,presentedScrollRatio:0,presentationBlank:false,presentationCue:null,...opts.data}}
  }
  const input={roomId:room,expectedId:account,presenceDeviceId:device,command,signal:ctrl.signal,requestAllowed:opts.requestAllowed??true,personId:opts.personId,recover:opts.recover}
  if(expected.error)await assert.rejects(advance(input),expected.error)
  else{
   const result=await advance(input)
   assert.equal(result.phase,expected.phase)
   if(result.phase==='registered'){
    assert.equal(result.registration.roomId,room)
    assert.equal(result.registration.expectedId,account)
    assert.equal(result.registration.presenceDeviceId,device)
    assert.deepEqual(result.registration.identity,{personId:person,username:'viber_a'})
   }
  }
  assert.deepEqual(calls,expected.calls);count++
 }
 await run(['not_requested','pending'],{phase:'pending',calls:['wait_status','wait_request']})
 await run(['pending'],{phase:'pending',calls:['wait_status']})
 await run(['admitted','registered'],{phase:'registered',calls:['wait_status','join']})
 await run(['admitted','registered'],{phase:'registered',calls:['wait_status','get']},{recover:'registered',requestAllowed:false})
 await run(['denied'],{phase:'denied',calls:['wait_status']})
 await run(['not_requested'],{phase:'not_requested',calls:['wait_status']},{requestAllowed:false})
 await run(['admitted'],{error:/INVALID_RESPONSE/,calls:['wait_status']},{data:{roomId:account}})
 await run(['admitted','registered'],{error:/INVALID_JOIN_RESPONSE/,calls:['wait_status','join']},{data:{role:'teacher'}})
 await run(['admitted','registered'],{error:/INVALID_JOIN_RESPONSE/,calls:['wait_status','join']},{data:{status:'ended'}})
 await run(['admitted'],{error:/IDENTITY_CHANGED/,calls:['wait_status']},{personId:account})
 await run(['admitted'],{error:{name:'AbortError'},calls:[]},{cancelBefore:true})
 await run(['admitted'],{error:{name:'AbortError'},calls:['wait_status']},{cancelAfterStatus:true})
 const shell=readFileSync('lib/onlineteacherv3/workspace-shell-binding.js','utf8')
 const a=shell.indexOf('function v3NativeWorkspaceMatches'),b=shell.indexOf('const v3NativeWorkspaceStyle',a)
 assert.ok(a>=0&&b>a,'Native workspace matcher missing')
 const matches=new Function('isRoomId',shell.slice(a,b)+'\nreturn v3NativeWorkspaceMatches')(isRoomId)
 const origin='https://vibeschool.co.ke'
 const marker={dataset:{v3RoomId:room},isConnected:true}
 const frame=(url,node)=>({contentWindow:{location:{href:url}},contentDocument:{querySelector:()=>node}})
 const url=origin+'/vibeclass/join?room='+room
 for(const [href,node,want] of [[url,marker,true],[url,null,false],[url,{...marker,hidden:true},false],[url,{...marker,dataset:{v3RoomId:account}},false],[url+'&room='+account,marker,false],[url.replace('vibeschool.co.ke','evil.invalid'),marker,false],[url.replace('vibeclass','onlineteacherv1'),marker,false],[url.replace('vibeclass','onlineteacherv3'),marker,true]]){
  assert.equal(matches(frame(href,node),origin),want);count++
 }

 // Exercise the real Join-controller wrapper as well as its matching helper.
 // A geometry-only consumer must not allocate DOM resources at evaluation.
 let styles=0,opens=0,observers=0,disconnects=0
 const listeners=new Map()
 const nativeMarker={dataset:{v3RoomId:room},isConnected:true}
 const nativeFrame={isConnected:true,dataset:{},attrs:{},contentWindow:{location:{href:url}},contentDocument:{documentElement:{},querySelector:()=>nativeMarker},
  setAttribute(k,v){this.attrs[k]=v},addEventListener(k,v){listeners.set(k,v)},removeEventListener(k,v){if(listeners.get(k)===v)listeners.delete(k)}}
 const doc={createElement(){return{}},head:{append(){styles++}}}
 const overlay={}
 class Observer{constructor(cb){this.cb=cb}observe(){observers++}disconnect(){disconnects++}}
 const open=new Function('v3OpenJoinPanel','document','$','MutationObserver','location','isRoomId',
  shell.slice(a)+'\nreturn (...args)=>v3OpenJoinPanel(...args)')(
  ()=>{opens++;return nativeFrame},doc,id=>id==='v3JoinPanel'?nativeFrame:overlay,Observer,{origin},isRoomId)
 assert.equal(styles,0);assert.equal(observers,0);count++
 assert.equal(open(),nativeFrame);assert.equal(nativeFrame.dataset.v3Expanded,'true')
 assert.equal(nativeFrame.attrs.allow,'microphone; autoplay; fullscreen');count++
 assert.equal(open(),nativeFrame);assert.equal(styles,1);assert.equal(opens,2)
 assert.equal(disconnects,1);assert.equal(listeners.size,1);count++
 nativeMarker.hidden=true;listeners.get('load')()
 assert.ok(!('v3Expanded' in nativeFrame.dataset));count++
 console.log('PASS: '+count+' extracted actual admission and frame lifecycle cases; not browser/runtime acceptance')
}


async function layoutTest(){
 // Local browser fixture using the approved shell's CSS and real binding CSS;
 // no account, backend, microphone or teaching acceptance is implied.
 const approved=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
 const creator=readFileSync('lib/onlineteacherv3/creator-shell-binding.js','utf8')
 const workspace=readFileSync('lib/onlineteacherv3/workspace-shell-binding.js','utf8')
 const css=approved.match(/<style>([\s\S]*?)<\/style>/)?.[1]
 const bindingCss=(source,anchor)=>{
  const start=source.indexOf(anchor)
  assert.ok(start>=0,'Missing binding stylesheet: '+anchor)
  const from=start+anchor.length,end=source.indexOf(String.fromCharCode(96),from)
  assert.ok(end>from)
  return source.slice(from,end)
 }
 assert.ok(css,'Approved stylesheet missing')
 const popup=bindingCss(creator,'v3PopupStyle.textContent='+String.fromCharCode(96))
 const expanded=bindingCss(workspace,'const v3NativeWorkspaceStyle='+String.fromCharCode(96))
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({headless:true})
 try{
  const page=await browser.newPage()
  for(const viewport of [{width:1440,height:900},{width:768,height:1024},{width:390,height:844},{width:844,height:390}]){
   await page.setViewportSize(viewport)
   await page.setContent('<style>'+css+popup+expanded+'</style><div class="overlay" id="overlay"><section class="dialog" id="dialog"><header class="dialoghead"><h2 id="modalTitle">Join Class</h2><button>Close</button></header><div class="dialogbody" id="modalBody"><iframe id="v3JoinPanel" data-room-view="true" data-v3-expanded="true" title="Classroom"></iframe></div><footer class="dialogfoot" id="modalFoot"></footer></section></div>')
   for(const selector of ['#dialog','#v3JoinPanel']){
    const rect=await page.locator(selector).boundingBox()
    assert.ok(rect&&rect.x>=-1&&rect.y>=-1&&rect.width>0&&rect.height>0&&rect.x+rect.width<=viewport.width+1&&rect.y+rect.height<=viewport.height+1,selector+' clipped at '+JSON.stringify(viewport)+': '+JSON.stringify(rect))
   }
   const dialog=await page.locator('#dialog').boundingBox()
   assert.ok(Math.abs(dialog.width-viewport.width)<=1&&Math.abs(dialog.height-viewport.height)<=1,'Expanded dialog must fill viewport')
   await page.locator('#v3JoinPanel').evaluate(node=>{delete node.dataset.v3Expanded})
   const compact=await page.locator('#dialog').boundingBox()
   assert.ok(compact&&compact.width<viewport.width&&compact.height<viewport.height,'Discovery should remain compact')
  }
  console.log('PASS: four viewport expanded/compact browser geometry checks; fixture only')
 }finally{await browser.close()}
}


async function nativeContractTest(){
 // Compose the actual #2382 HTTP boundary with the actual #2385 client
 // admission function. Only the canonical SQL transport is a fixture here.
 // Run after #2382 is present in the checkout (or in an isolated combined tree).
 const {handleClassroomRequest}=await import('../lib/onlineteacherv3/classroom-commands.ts')
 const {stripTypeScriptTypes}=await import('node:module')
 const {isRoomId}=await import('../lib/live/v3-join-route.mjs')
 const source=readFileSync('app/onlineteacherv3/join/JoinPanel.tsx','utf8')
 const begin=source.indexOf('export async function advanceNativeAdmission')
 const end=source.indexOf('\nfunction nativeError',begin)
 assert.ok(begin>=0&&end>begin)
 const advance=new Function('isRoomId',stripTypeScriptTypes(source.slice(begin,end).replace('export async function','async function'))+'\nreturn advanceNativeAdmission')(isRoomId)
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
 const room=id(1),teacher=id(2),viber=id(3),teacherPerson=id(4),viberPerson=id(5),device=id(6)
 const origin='http://127.0.0.1:43183'
 let waiting=null,registered=false,joined=0,raised=false,ended=false
 const calls=[]
 const canonicalRoom=host=>({id:room,mode:'open',title:'Native fixture',version:1,status:ended?'ended':'active',teacher:host,
  participants:host&&registered?[{studentId:viberPerson,name:'viber_a',needsHelp:raised,connection:'recent'}]:[],needsHelp:raised})
 const principal=(host)=>({
  accountId:host?teacher:viber,personId:host?teacherPerson:viberPerson,username:host?'teacher_a':'viber_a',
  invoke:async(action,roomArg,version,payload)=>{
   assert.equal(roomArg,room);calls.push({host,action,payload})
   if(action==='wait_status'){assert.equal(host,false);return {status:waiting}}
   if(action==='wait_request'){assert.equal(host,false);waiting='pending';return {status:waiting}}
   if(action==='wait_list'){assert.equal(host,true);return {requests:waiting==='pending'?[{studentId:viberPerson,name:'viber_a',requestedAt:'2026-12-05T08:00:00Z'}]:[]}}
   if(action==='wait_decide'){assert.equal(host,true);assert.equal(payload.studentId,viberPerson);waiting=payload.admit?'admitted':'denied';return {decided:true}}
   if(action==='join'){assert.equal(host,false);assert.equal(waiting,'admitted');assert.equal(payload.presenceDeviceId,device);registered=true;joined++;return canonicalRoom(false)}
   if(action==='get'){if(!host)assert.equal(payload.presenceDeviceId,device);return canonicalRoom(host)}
   if(action==='help'){assert.ok(registered);assert.equal(host,false);assert.equal(payload.presenceDeviceId,device);raised=true;return canonicalRoom(false)}
   if(action==='leave'){assert.equal(host,false);assert.equal(payload.presenceDeviceId,device);registered=false;return {left:true}}
   if(action==='end'){assert.equal(host,true);assert.equal(version,1);ended=true;return canonicalRoom(true)}
   throw Error('Unexpected transport action: '+action)
  }
 })
 const send=async(host,action,fields={},overrides={})=>{
  const body={action,expectedId:host?teacher:viber,...fields,...overrides.body}
  const req=new Request(origin+'/api/onlineteacherv3/classroom',{method:'POST',headers:{origin:overrides.origin??origin,'content-type':'application/json'},body:JSON.stringify(body)})
  const response=await handleClassroomRequest(req,origin,true,async()=>principal(host))
  return {status:response.status,body:await response.json()}
 }
 const ok=async(host,action,fields={})=>{
  const response=await send(host,action,fields)
  assert.equal(response.status,200,JSON.stringify(response.body));assert.equal(response.body.ok,true)
  return response.body
 }
 const controller=new AbortController()
 const request=new Function('isRoomId',stripTypeScriptTypes(source.slice(begin,end).replace('export async function','async function'))+'\nreturn requestNativeClassroom')(isRoomId)
 const transportFor=host=>async(url,options)=>{
  assert.equal(url,'/api/onlineteacherv3/classroom');assert.equal(options.credentials,'same-origin')
  assert.equal(options.cache,'no-store')
  const req=new Request(origin+url,{...options,headers:{...options.headers,origin}})
  return handleClassroomRequest(req,origin,true,async()=>principal(host))
 }
 const command=(action,fields)=>request({expectedId:viber,action,fields,signal:controller.signal,transport:transportFor(false)})
 const input={roomId:room,expectedId:viber,presenceDeviceId:device,signal:controller.signal,requestAllowed:true,command}
 let checks=0
 const cancelled=new AbortController();cancelled.abort()
 await assert.rejects(request({expectedId:viber,action:'wait_status',fields:{roomId:room},signal:cancelled.signal,transport:()=>{throw Error('must not fetch')}}),{name:'AbortError'});checks++
 await assert.rejects(request({expectedId:teacher,action:'wait_status',fields:{roomId:room},signal:controller.signal,transport:transportFor(false)}),/ACCOUNT_CHANGED/);checks++
 const beforeAbort=calls.length
 assert.equal((await request({expectedId:viber,action:'wait_status',fields:{roomId:room,expectedId:teacher,action:'end'},signal:controller.signal,transport:transportFor(false)})).data.phase,'not_requested')
 assert.deepEqual(calls.slice(beforeAbort).map(c=>c.action),['wait_status']);calls.length=0;checks++
 const midflight=new AbortController()
 await assert.rejects(request({expectedId:viber,action:'wait_status',fields:{roomId:room},signal:midflight.signal,transport:async(url,options)=>{midflight.abort();assert.equal(options.signal.aborted,true);return Response.json({ok:true,data:{phase:'not_requested'},identity:{personId:viberPerson,username:'viber_a'}})}}),{name:'AbortError'});checks++
 const fakeReply=async()=>Response.json({ok:true,data:{phase:'not_requested'},identity:{personId:teacherPerson,username:'teacher_a'}})
 await assert.rejects(request({expectedId:viber,action:'wait_status',fields:{roomId:room},signal:controller.signal,personId:viberPerson,transport:fakeReply}),/IDENTITY_CHANGED/);checks++
 assert.equal((await send(false,'wait_status',{roomId:room},{body:{expectedId:teacher}})).body.code,'ACCOUNT_CHANGED')
 assert.equal((await send(false,'wait_status',{roomId:room},{origin:'https://invalid.test'})).body.code,'INVALID_ORIGIN')
 assert.equal(calls.length,0);checks++
 assert.equal((await send(false,'join',{roomId:room,presenceDeviceId:device})).body.code,'ADMISSION_REQUIRED')
 assert.equal(joined,0);checks++
 let result=await advance(input)
 assert.equal(result.phase,'pending');assert.equal(result.identity.username,'viber_a');assert.equal(joined,0);checks++
 const list=await ok(true,'wait_list',{roomId:room})
 assert.equal(list.data.requests[0].name,'viber_a');assert.equal(list.data.requests[0].studentId,viberPerson);checks++
 await ok(true,'wait_decide',{roomId:room,studentId:viberPerson,admit:true})
 const before=calls.length
 result=await advance({...input,requestAllowed:false,personId:result.identity.personId})
 assert.equal(result.phase,'registered');assert.equal(result.registration.identity.personId,viberPerson)
 assert.equal(result.registration.presenceDeviceId,device);assert.equal(result.registration.session.role,'viber')
 assert.equal(joined,1);assert.deepEqual(calls.slice(before).map(c=>c.action),['wait_status','wait_status','join']);checks++

 const select=new Function('isRoomId',stripTypeScriptTypes(source.slice(begin,end).replace('export async function','async function'))+'\nreturn selectNativeWorkspaceSnapshot')(isRoomId)
 const initial=result.registration.session
 assert.equal(initial.mode,'open');assert.equal(initial.prompt,null);assert.equal(initial.presentedSeq,0)
 const promptId=id(8)
 const publicPrompt={id:promptId,kind:'quiz',body:'Question',revealed:false,answerKey:null}
 const shown={...initial,version:2,presentedSeq:1,prompt:publicPrompt,presentedPromptId:promptId,history:[{...publicPrompt,position:1,createdAt:'2026-12-05T08:00:00Z'}]}
 assert.equal(select(initial,shown,room,'viber'),shown)
 assert.equal(select(shown,initial,room,'viber'),shown)
 assert.equal(select(shown,{...shown,version:3,presentedSeq:0},room,'viber'),shown)
 assert.throws(()=>select(shown,{...shown,roomId:id(9)},room,'viber'),/INVALID_WORKSPACE_SNAPSHOT/)
 assert.throws(()=>select(shown,{...shown,role:'teacher'},room,'viber'),/INVALID_WORKSPACE_SNAPSHOT/)
 assert.throws(()=>select(shown,{...shown,prompt:{...publicPrompt,answerKey:'private'}},room,'viber'),/INVALID_WORKSPACE_SNAPSHOT/)
 assert.throws(()=>select(shown,{...shown,presentedPromptId:id(9)},room,'viber'),/INVALID_WORKSPACE_SNAPSHOT/)
 const cue={promptId,mode:'pointer',x:250,y:750,remainingMs:1500}
 assert.equal(select(shown,{...shown,presentationCue:cue},room,'viber').presentationCue,cue)
 assert.throws(()=>select(shown,{...shown,presentationCue:{...cue,promptId:id(9)}},room,'viber'),/INVALID_WORKSPACE_SNAPSHOT/)
 assert.throws(()=>select(shown,{...shown,presentationBlank:true,presentationCue:cue},room,'viber'),/INVALID_WORKSPACE_SNAPSHOT/)
 const closed={...shown,version:4,status:'ended',phase:'ended'}
 assert.equal(select(shown,closed,room,'viber'),closed)
 assert.equal(select(closed,{...shown,version:5,presentedSeq:2},room,'viber'),closed)
 const hosted={...shown,role:'teacher',phase:'hosting',prompt:{...publicPrompt,answerKey:'private'}}
 assert.equal(select(null,hosted,room,'teacher'),hosted)
 checks+=13
 const host=await request({expectedId:teacher,personId:teacherPerson,action:'get',fields:{roomId:room,presenceDeviceId:id(7)},signal:controller.signal,transport:transportFor(true)})
 assert.equal(host.data.participants[0].name,'viber_a')
 assert.equal(host.data.participants[0].studentId,viberPerson);checks++
 const help=await request({expectedId:viber,personId:viberPerson,action:'help',fields:{roomId:room,presenceDeviceId:device},signal:controller.signal,transport:transportFor(false)})
 assert.equal(help.data.needsHelp,true)
 assert.equal((await ok(false,'leave',{roomId:room,presenceDeviceId:device})).data.phase,'left')
 assert.equal(registered,false);assert.equal(joined,1);checks++
 waiting='denied'
 assert.equal((await advance({...input,requestAllowed:false})).phase,'denied');assert.equal(joined,1);checks++
 assert.equal((await ok(true,'end',{roomId:room,version:1})).data.status,'ended');checks++
 console.log('PASS: '+checks+' cross-contract cases using actual client admission + HTTP adapter; SQL transport fixture only')
}

if(process.argv.includes('--runtime')) await runtime()
else if(process.argv.includes('--contract-test')) await nativeContractTest()
else if(process.argv.includes('--layout-test')) await layoutTest()
else if(process.argv.includes('--self-test')) {selfTest();await nativeBindingSelfTest()}
else throw Error('Specify --self-test, --contract-test, --layout-test or --runtime; never run against production')
