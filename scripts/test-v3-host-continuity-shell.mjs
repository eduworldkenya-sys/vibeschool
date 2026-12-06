import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {test} from 'node:test'
const source=readFileSync(new URL('../lib/onlineteacherv3/continuity-shell-binding.js',import.meta.url),'utf8')
const studio=readFileSync(new URL('../app/onlineteacherv3/studio/page.tsx',import.meta.url),'utf8')
const room='00000000-0000-4000-8000-000000000001',account='00000000-0000-4000-8000-000000000002',prompt='00000000-0000-4000-8000-000000000003'
const body='VSLIDE1:'+JSON.stringify({title:'Original program',body:'Exact content',number:2,total:3,theme:'paper',font:'normal',layout:'wide',diagram:'none'})
function setup({owned=true,status='active',teacher=true,readRoom=room,owner=account}={}){
 const calls=[],app={dataset:{},querySelector:()=>null},storage=new Map()
 const location={href:'https://example.test/onlineteacherv3?resumeRoom='+room,assign:p=>calls.push(['navigate',p])}
 const P={hidden:true,querySelector:()=>null}
 const sandbox={URL,Date,structuredClone,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{__v3Account:{id:account},history:{state:null,replaceState:(_a,_b,url)=>{location.href=String(url)}},addEventListener(){}},location,user:{id:owner},session:null,studioMode:'prepare',program:null,programBlank:false,programCue:'none',view:'draft',v3CuePrompt:null,P,D:{},isRoomId:s=>typeof s==='string'&&/^[0-9a-f-]{36}$/.test(s),v3RoomId:()=>sandbox.session?.roomId??null,beginLive:async()=>calls.push(['start']),openReady(){},doAction(){},finishSession:async()=>{},updateMode(){},liveTime:()=> 'original timer',hostStudio:()=>calls.push(['shell']),v3StartRoster:()=>calls.push(['roster']),toast:m=>calls.push(['toast',m]),esc:s=>String(s).replace(/</g,'&lt;'),classroomJoinHref:id=>'/vibeclass/join?room='+id,document:{querySelectorAll:()=>[],createElement:()=>({}),head:{append(){}},hidden:false},$:id=>id==='app'?app:null,MutationObserver:class{observe(){}},setInterval(){},queueMicrotask(){},v3LiveCall:async(action,payload)=>{calls.push([action,payload]);if(action==='continuity')return {rooms:owned?[{id:room,own:true,status}]:[]};if(action==='get')return {id:readRoom,teacher,mode:'open',status,title:'Original class',version:7,prompt:{id:prompt,kind:'teach',body},presentedPromptId:prompt,discoveryVisibility:'unlisted'};throw Error('unexpected action '+action)}}
 vm.createContext(sandbox);vm.runInContext(source,sandbox)
 return {sandbox,calls,app,location,restore:()=>vm.runInContext('v3ContinuityRestore("'+room+'")',sandbox)}
}
test('studio no longer mounts legacy renderer; preserves canonical canvas and invite',()=>{assert.doesNotMatch(studio,/import LiveClassroom|<LiveClassroom/);assert.match(studio,/CreatorCanvasSurface/);assert.match(studio,/classroomJoinHref/)})
test('cold owner return restores room, version and program without start',async()=>{const t=setup();assert.equal(await t.restore(),true);assert.equal(t.sandbox.session.roomId,room);assert.equal(t.sandbox.session.version,7);assert.equal(t.sandbox.program.v3CanvasSnapshot.body,body);assert.equal(t.sandbox.session.started,null);assert.equal(t.sandbox.liveTime(),'--:--');assert.equal(t.sandbox.studioMode,'live');assert.equal(t.app.dataset.v3RoomId,room);assert.equal(t.app.dataset.v3SessionRole,'teacher');assert.equal(t.app.dataset.v3AccountId,account);assert.deepEqual(t.calls.filter(x=>x[0]==='get').map(x=>x[1].roomId),[room]);assert.equal(t.calls.some(x=>x[0]==='start'||x[0]==='navigate'),false);assert.equal(await t.restore(),true);assert.equal(t.calls.filter(x=>x[0]==='get').length,1)})
test('paused room stays paused',async()=>{const t=setup({status:'paused'});assert.equal(await t.restore(),true);assert.equal(t.sandbox.session.paused,true)})
for(const [name,options] of Object.entries({unowned:{owned:false},ended:{status:'ended'},wrongRole:{teacher:false},wrongRoom:{readRoom:prompt},accountMismatch:{owner:prompt}}))test('reject '+name,async()=>{const t=setup(options);assert.equal(await t.restore(),false);assert.equal(t.sandbox.session,null);assert.equal(t.calls.some(x=>x[0]==='start'||x[0]==='shell'),false)})
test('Viber return uses canonical invitation and not host recovery',()=>{const t=setup();t.sandbox.v3ContinuityReturn({id:room,own:false});assert.deepEqual(t.calls,[['navigate','/vibeclass/join?room='+room+'&resumeRoom='+room]])})

// This uses the actual bound approved HTML and native/Studio server command
// adapters against an isolated in-process RPC fixture, not live Google accounts.
test('approved browser shell restores the same host room across viewport and navigation', {skip:!process.env.V3_HOST_BROWSER}, async()=>{
 const {createServer}=await import('node:http')
 const {createRequire}=await import('node:module')
 const {bindV3CreatorShell}=await import('../lib/onlineteacherv3/creator-shell-source.ts')
 const {runStudioCommand}=await import('../lib/onlineteacherv3/studio-commands.ts')
 const {runClassroomCommand}=await import('../lib/onlineteacherv3/classroom-commands.ts')
 const {chromium}=createRequire(import.meta.url)(process.env.V3_HOST_BROWSER)
 const profile={id:account,name:'Continuity Fixture',email:'fixture@example.test',handle:'@continuityfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
 const approved=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')
 const html=bindV3CreatorShell(approved).replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(profile)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
 let owned=true, status='active'
 const commands=[],errors=[]
 const snapshot=()=>({id:room,mode:'open',teacher:true,title:'Original class',discoveryVisibility:'unlisted',version:7,status,participants:[],prompt:{id:prompt,kind:'teach',body,revealed:false,answerKey:null},history:[],presentedPromptId:prompt,presentedSeq:1,presentedScrollRatio:0,presentationBlank:false,presentationCue:null})
 const rpc=async(action,id,version,payload)=>{
  commands.push({action,id,host:payload.host})
  if(action==='list')return owned&&payload.host&&status!=='ended'?[{id:room,mode:'open',own:true,status,title:'Original class'}]:[]
  if(id!==room||!owned)throw Error('denied')
  if(action==='get')return snapshot()
  if(action==='wait_list')return {requests:[]}
  throw Error('Unexpected fixture mutation: '+action)
 }
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost')
  if(req.method==='POST'&&['/api/onlineteacherv3/studio','/api/onlineteacherv3/classroom'].includes(url.pathname)){
   try{
    const parts=[];for await(const part of req)parts.push(part)
    const input=JSON.parse(Buffer.concat(parts).toString())
    assert.equal(input.expectedId,account)
    const data=url.pathname.endsWith('/studio')?await runStudioCommand(input,rpc):await runClassroomCommand(input,account,rpc)
    res.setHeader('content-type','application/json');return res.end(JSON.stringify({ok:true,data,identity:{personId:account,username:'fixture'}}))
   }catch(error){res.statusCode=403;res.setHeader('content-type','application/json');return res.end(JSON.stringify({ok:false,message:error.message}))}
  }
  if(req.method==='GET'&&url.pathname==='/onlineteacherv3'){
   res.setHeader('content-type','text/html');return res.end(html)
  }
  res.statusCode=404;res.end('Not used by fixture')
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 let browser
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V3_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage',...(process.env.V3_CHROMIUM?['--single-process','--no-zygote','--disable-gpu','--disable-software-rasterizer']:[])]})
  const context=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await context.newPage()
  page.on('pageerror',error=>errors.push(error.message))
  const workspace=page.locator('#app[data-mode="live"][data-v3-room-id="'+room+'"][data-v3-session-role="teacher"][data-v3-account-id="'+account+'"]')
  const ready=async()=>{
   await workspace.waitFor({state:'visible',timeout:15000})
   await page.locator('#stage').waitFor({state:'visible'})
   assert.equal(await workspace.count(),1)
   assert.equal(new URL(page.url()).pathname,'/onlineteacherv3')
   assert.equal(new URL(page.url()).searchParams.get('resumeRoom'),room)
  }
  await page.goto(origin+'/onlineteacherv3')
  await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
  await ready()
  for(const viewport of [{width:390,height:844},{width:844,height:390},{width:1440,height:900}]){
   await page.setViewportSize(viewport)
   const box=await page.locator('#stage').boundingBox()
   assert.ok(box&&box.width>0&&box.height>0&&box.x>=-1&&box.x+box.width<=viewport.width+1,'stage clipped '+JSON.stringify(viewport))
  }
  await page.locator('#v3BrowseLive').click()
  await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
  await ready()
  await page.reload();await ready()
  await context.setOffline(true)
  await context.setOffline(false)
  await ready()
  const another=await context.newPage()
  await another.goto(origin+'/onlineteacherv3?resumeRoom='+room)
  await another.locator('#app[data-mode="live"][data-v3-room-id="'+room+'"]').waitFor({state:'visible'})
  await another.close()
  await page.goto(origin+'/onlineteacherv3')
  await page.goBack();await ready()
  await page.goForward()
  await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
  await ready()
  owned=false
  await page.reload()
  await page.getByText('This classroom is not available for your account.').waitFor({state:'visible'})
  assert.equal(await workspace.count(),0)
  assert.equal(commands.some(c=>c.action==='start'||c.action==='join'||c.action==='publish'),false)
  assert.deepEqual(errors,[])
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
})
