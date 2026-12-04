// Runs against the actual approved V3 shell, with disposable HTTP authority.
// No fixture result is a production classroom acceptance claim.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
const require=createRequire(import.meta.url)
const approved=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const account={id:'00000000-0000-4000-8000-000000000003',name:'Script fixture',email:'creator@example.test',handle:'@scriptfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
const notes=['PRIVATE FIRST '+('Explain the accounting example slowly. '.repeat(35)),'VSLIDENOTES1:'+JSON.stringify({text:'PRIVATE SECOND '+('Discuss the debit and credit. '.repeat(35)),answer:'DO NOT DISPLAY ANSWER'}),'']
const anchor="if(location.hash==='#companion')"
const bound=bindV3CreatorShell(approved)
for(const script of bound.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))new vm.Script(script[1])
console.log('PASS: composed approved shell syntax')
const fixture='window.__promptFixture={seed(notes){if(surface==="board")switchSurface("slides");deck.slides=notes.map((note,i)=>({...newSlide(),title:"Public slide "+(i+1),body:"Public content",notes:note}));idx=0;presentationDeck=deck;presentationIndex=0;view="draft";render();updateMode()},select(i){selectSlide(i)},open(t){uOpen(t)},closeTools(){uClose()},state(){return {playing:promptPlaying,follow:v3PromptFollow,surface,room:session?.roomId,script:studioPrefs.script,public:pubSlide(cur())}},start(){return beginLive("Teleprompter fixture","waiting","unlisted")},home(){go("home")},returnStudio(){hostStudio()},restartRoster(){v3StartRoster()},publish(){return presentCurrent()},recording(){return {active:creatorController?.recording?.state,closed:creatorController?.closed,preview:creatorController?.getRecordingPreview()?.blob.size||0,frame:creatorController?.frame}},cleanOutput(){creatorGet();creatorContent=null;outputEnabled=true;return syncOutput(true)},end(){return finishSession()}};'
assert.ok(bound.includes(anchor))
const html=bound.replace(anchor,fixture+anchor).replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
if(process.argv.includes('--syntax-only'))process.exit(0)
const modules=process.env.TELEPROMPTER_TEST_MODULES||'/tmp/v3-responsive-browser/node_modules'
const {chromium}=require(modules+'/playwright-core')
const launch={headless:true}
if(process.env.TELEPROMPTER_CHROMIUM==='sparticuz'){
 const binary=require(modules+'/@sparticuz/chromium')
 launch.executablePath=await binary.executablePath()
 launch.args=binary.args
}else if(process.env.TELEPROMPTER_CHROMIUM)launch.executablePath=process.env.TELEPROMPTER_CHROMIUM
// Real browser MediaRecorder using synthetic microphone input only in this test.
launch.args=[...(launch.args||[]),'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
const roomId='00000000-0000-4000-8000-000000000009'
const materials=new Map()
let room=null,denyEnd=true
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost')
 if(url.pathname==='/onlineteacherv3'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
 if(url.pathname==='/onlineteacherv3/studio/audio'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Audio lifecycle fixture</title>')}
 if(url.pathname==='/onlineteacherv3/studio'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Canvas boundary fixture</title>')}
 res.setHeader('Content-Type','application/json')
 const reply=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(status===200?{ok:true,data}:{ok:false,message:data}))}
 if(url.pathname==='/api/onlineteacherv3/studio'&&req.method==='POST'){
  let input='';for await(const chunk of req)input+=chunk
  const b=JSON.parse(input)
  if(b.expectedId!==account.id)return reply(403,'Wrong owner')
  if(b.action==='continuity')return reply(200,{rooms:room?[{...room,own:true}]:[]})
  if(b.action==='materials_list')return reply(200,{materials:[...materials.values()].map(m=>({id:m.id,title:m.title,revision:m.revision,slideCount:m.slides.length,boardCount:m.boardPages.length}))})
  if(b.action==='materials_get'){const m=materials.get(b.materialId);return m?reply(200,m):reply(404,'Missing')}
  if(b.action==='materials_save'){
   const previous=materials.get(b.materialId)
   if(b.revision!==(previous?.revision||0))return reply(409,'Revision conflict')
   const m={id:b.materialId,revision:b.revision+1,title:b.title,slides:b.slides,boardPages:b.boardPages}
   materials.set(m.id,m);return reply(200,m)
  }
  if(b.action==='start'){room={id:roomId,mode:'open',teacher:true,title:b.title,discoveryVisibility:b.discoveryVisibility,version:1,status:'active',participants:[],presentedPromptId:null,waiting:[]};return reply(200,room)}
  if(b.roomId===roomId&&room){
   if(b.action==='get')return reply(200,room)
   if(b.action==='publish_slide'){room.version++;room.presentedPromptId='00000000-0000-4000-8000-000000000010';return reply(200,room)}
   if(b.action==='end'){
    if(denyEnd){denyEnd=false;return reply(409,'Test end rejection')}
    room.status='ended';room.version++;return reply(200,room)
   }
   if(b.action==='wait_list')return reply(200,{requests:[]})
   if(b.action==='workspace_get')return reply(200,{revision:0})
   if(b.action==='workspace_save')return reply(200,{revision:1})
  }
  return reply(400,'Unsupported fixture command')
 }
 return res.end(JSON.stringify({ok:true,items:[],nextOffset:null}))
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const browser=await chromium.launch(launch)
try{
 const page=await browser.newPage({viewport:{width:390,height:740},isMobile:true,hasTouch:true})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto('http://127.0.0.1:'+server.address().port+'/onlineteacherv3')
 await page.locator('[data-do="universal:tools"]:visible').first().click()
 await page.locator('[data-u="slides"]').click()
 await page.waitForFunction(()=>!document.getElementById('app').inert&&document.getElementById('slide').getBoundingClientRect().height>0)
 await page.evaluate(n=>window.__promptFixture.seed(n),notes)
 await page.getByRole('button',{name:'Teleprompter',exact:true}).click()
 const dock=page.locator('#v3PromptDock')
 const words=dock.locator('#uWords')
 assert.equal(await words.textContent(),notes[0])
 await dock.getByRole('button',{name:'Play',exact:true}).click()
 await page.waitForFunction(()=>window.__promptFixture.state().playing)
 // Opening and closing the ordinary tools panel cannot stop this engine.
 await page.evaluate(()=>window.__promptFixture.open('tools'))
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().playing),true)
 await page.evaluate(()=>window.__promptFixture.closeTools())
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().playing),true)
 await page.evaluate(()=>window.__promptFixture.select(1))
 assert.ok((await words.textContent()).startsWith('PRIVATE SECOND'))
 assert.ok(!(await words.textContent()).includes('DO NOT DISPLAY ANSWER'))
 await page.evaluate(()=>window.__promptFixture.start())
 await page.waitForFunction(()=>window.__promptFixture.state().room)
 await page.locator('#nav [data-tab="Whiteboard"]').click()
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().surface),'board')
 assert.ok(await dock.isVisible())
 assert.ok((await words.textContent()).startsWith('PRIVATE SECOND'))
 await page.locator('#nav [data-tab="Slides"]').click()
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().surface),'slides')
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().room),roomId)
 // The public projection of a teacher slide never includes its script.
 const publicSlide=await page.evaluate(()=>window.__promptFixture.state().public)
 assert.equal(publicSlide.notes,undefined)
 assert.ok(!JSON.stringify(publicSlide).includes('PRIVATE SECOND'))
 await page.evaluate(()=>window.__promptFixture.select(2))
 assert.equal(await words.textContent(),'')
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().playing),false)
 await dock.locator('summary').click()
 await dock.locator('#uScript').fill('Manual private script')
 await page.evaluate(()=>window.__promptFixture.select(0))
 assert.equal(await words.textContent(),'Manual private script')
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().follow),false)
 await dock.getByRole('button',{name:'Notes',exact:true}).click()
 assert.equal(await words.textContent(),notes[0])
 assert.equal(await page.evaluate(()=>window.__promptFixture.state().script),'Manual private script')
 for(const [width,height] of [[320,568],[320,640],[360,800],[390,740],[640,360],[680,390],[820,360],[1280,800]]){
  await page.setViewportSize({width,height})
  await page.waitForFunction(()=>{
   const s=document.querySelector('#stage').getBoundingClientRect(),d=document.querySelector('#v3PromptDock').getBoundingClientRect()
   const c=document.querySelector('#slide').getBoundingClientRect()
   const foot=document.querySelector('.stagefoot').getBoundingClientRect()
   const inside=c.width>0&&c.height>=60&&c.left>=s.left-1&&c.right<=s.right+1&&c.top>=s.top-1&&c.bottom<=foot.top+1
   return inside&&Math.abs(c.width/c.height-16/9)<.02&&s.height>0&&d.height>0&&(s.bottom<=d.top+1||s.right<=d.left+1)&&d.right<=innerWidth+1&&d.bottom<=innerHeight+1
  })
  // Check real hit targets, not only boxes. No scripted force clicks.
  const targets=await page.evaluate(()=>{
   return ['liveMic','livePeople','liveChat','livePresent','livePreview','liveMore','endClass','v3PromptToggle','prev','next'].filter(id=>{
    const el=document.getElementById(id),r=el?.getBoundingClientRect()
    return !r||r.width<20||r.height<24||r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
   })
  })
  assert.deepEqual(targets,[],'Obstructed controls at '+width+'x'+height)
 }
 await dock.getByRole('button',{name:'Collapse',exact:true}).click()
 assert.equal(await dock.getAttribute('data-collapsed'),'true')
 await dock.getByRole('button',{name:'Expand',exact:true}).click()
 assert.equal(await dock.getAttribute('data-collapsed'),'false')
 // The actual recorder uses synthetic input under browser test flags. No
 // classroom audio is faked as evidence: the iframe is a lifecycle boundary.
 await page.locator('#liveMic').click()
 const audio=page.locator('#v3InlineAudio')
 await audio.locator('iframe').waitFor()
 await page.evaluate(()=>{window.__audioFrame=document.querySelector('#v3InlineAudio iframe')})
 await audio.getByRole('button',{name:'Hide microphone controls'}).click()
 await page.evaluate(()=>window.__promptFixture.restartRoster())
 assert.ok(await page.evaluate(()=>window.__audioFrame===document.querySelector('#v3InlineAudio iframe')))
 await page.evaluate(()=>window.__promptFixture.open('record'))
 await page.locator('#uRecConsent').check()
 await page.locator('[data-u="record-toggle"]').click()
 await page.waitForFunction(()=>window.__promptFixture.recording().active==='recording')
 await page.evaluate(()=>window.__promptFixture.closeTools())
 await page.locator('#nav [data-tab="Whiteboard"]').click()
 await page.locator('#nav [data-tab="Slides"]').click()
 assert.equal(await page.evaluate(()=>window.__promptFixture.recording().active),'recording')
 assert.ok(await page.evaluate(()=>window.__audioFrame===document.querySelector('#v3InlineAudio iframe')))
 await page.evaluate(()=>window.__promptFixture.publish())
 assert.ok(await page.evaluate(()=>window.__promptFixture.cleanOutput()))
 const clean=await page.evaluate(()=>window.__promptFixture.recording().frame)
 assert.equal(clean.enabled,true)
 assert.ok(!JSON.stringify(clean).includes('PRIVATE FIRST'))
 await page.evaluate(()=>window.__promptFixture.end())
 assert.equal(await page.evaluate(()=>window.__promptFixture.recording().active),'recording','Rejected end must not stop capture')
 assert.ok(await page.evaluate(()=>window.__audioFrame===document.querySelector('#v3InlineAudio iframe')))
 await page.evaluate(()=>window.__promptFixture.home())
 await page.waitForFunction(()=>document.querySelector('#v3PromptDock').hidden&&!document.querySelector('#uWords'))
 assert.equal(await page.evaluate(()=>window.__promptFixture.recording().active),'recording')
 await page.evaluate(()=>window.__promptFixture.returnStudio())
 await page.waitForTimeout(1200)
 await page.evaluate(()=>window.__promptFixture.end())
 await page.waitForFunction(()=>window.__promptFixture.recording().preview>0)
 assert.equal(await page.evaluate(()=>window.__promptFixture.recording().closed),false)
 assert.equal(await page.evaluate(()=>window.__promptFixture.recording().frame.enabled),false)
 assert.equal(await page.locator('#v3InlineAudio').count(),0)
 console.log('PASS: supported browser microphone recording persists through tools; confirmed end stops capture, preserves preview and hides output (synthetic input; audio iframe fixture)')
 assert.deepEqual(errors,[])
 console.log('PASS: actual composed V3 shell, private slide synchronization, live board interlude, manual script, tool coexistence, geometry and navigation cleanup (fixture authority)')
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
