import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {extractNeutralStudioShell} from '../lib/onlineteacherv3/neutral-studio-shell.mjs'
import {publicV3Destination,publicImplementationPath} from '../lib/auth-routing.ts'
import {execFileSync} from 'node:child_process'
// Run the focused neutral contract preflight on the actual committed source in mandatory CI.
execFileSync(process.execPath,['--test','scripts/test-v3-neutral-studio-shell.mjs'],{stdio:'inherit'})
const neutralShell=extractNeutralStudioShell(readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8'))
const neutralCanary='PRIVATE_NEUTRAL_SHELL_BOOTSTRAP_CANARY'
const neutralRequests=[]
const neutralFullDocumentFetches=[]
const neutralLegacyRequests=[]
let neutralFailure=null
const neutralInternal='/onlineteacherv3/studio/shell'
const neutralPublic='/vibestudio/shell'
assert.equal(publicV3Destination(neutralInternal,()=>null),neutralPublic)
assert.equal(publicImplementationPath(neutralPublic),neutralInternal)
function serveNeutralShell(req,res,path){
 if(path==='/onlineteacherv3'&&['cors','same-origin'].includes(req.headers['sec-fetch-mode']))neutralFullDocumentFetches.push(path)
 // Model the production middleware's retired implementation GET redirect,
 // and public-to-internal rewrite using the actual canonical routing helpers.
 if(req.method!=='GET')return false
 if(path===neutralInternal){
  neutralLegacyRequests.push(path)
  res.writeHead(307,{Location:publicV3Destination(path,()=>null),'Cache-Control':'private, no-store'})
  res.end();return true
 }
 if(publicImplementationPath(path)!==neutralInternal)return false
 neutralRequests.push({cookie:req.headers.cookie??null,path})
 if(neutralFailure==='transport'){res.writeHead(307,{Location:neutralPublic+'?unexpected=1'});res.end();return true}
 if(neutralFailure==='http'){res.writeHead(503,{'Content-Type':'application/json'});res.end('{}');return true}
 if(neutralFailure==='mime'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<p>not JSON</p>');return true}
 if(neutralFailure==='body'){res.writeHead(200,{'Content-Type':'application/json'});res.end(' '.repeat(100001));return true}
 if(neutralFailure==='json'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{');return true}
 if(neutralFailure==='schema'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({...neutralShell,unexpected:true}));return true}
 if(neutralFailure==='integrity'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({...neutralShell,html:neutralShell.html.replace('VibeStudio','VibeStudiX')}));return true}

 const body=JSON.stringify(neutralShell)
 assert.equal(body.includes(neutralCanary),false)
 res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
 res.end(body);return true
}


const require=createRequire(import.meta.url)
const modules=process.env.V3_DISPLAY_MODULES||'/tmp/v3-display/node_modules'
const {build}=require(modules+'/esbuild')
const engines=require(modules+'/playwright')
const engine=process.env.V3_DISPLAY_ENGINE||'chromium'
assert.ok(['chromium','firefox','webkit'].includes(engine))
const room='00000000-0000-4000-8000-000000000001'
const account='00000000-0000-4000-8000-000000000002'
const profile={id:account,name:'Display Fixture',email:'fixture@example.test',handle:'@displayfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
const html=bindV3CreatorShell(readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')).replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(profile)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";window.__fixturePrivateCanary="'+neutralCanary+'";</script></head>')
// Actual admission/discovery and native chrome; the teaching and voice slots
// are representative fixtures. This gate measures geometry, not media or
// authenticated production behavior.
const bundle=await build({
 stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import JoinPanel,{NativeClassroomAdmission} from './app/onlineteacherv3/join/JoinPanel';
 import {VibeClassWorkspace} from './components/live-classroom/VibeClassRoom';
 import styles from './components/live-classroom/LiveClassroom.module.css';
 import {Hand,MessageSquare,NotebookPen,MoreHorizontal} from 'lucide-react';
 const room='${room}',account='${account}';
 function Workspace(){return <VibeClassWorkspace stageRef={()=>{}} sessionTitle="Photosynthesis and plant growth" status="active" online error="" onKeyDown={()=>{}} participant nativeRoomId={room} nativeAccountId={account} onBrowse={()=>window.top.location.assign('/onlineteacherv3')} className={styles.immersive+' '+styles.onlineViberTheme}
 headerActions={<div className={styles.headerActions}><button aria-label="Leave classroom">×</button><button aria-label="Full screen">□</button></div>}
 content={<section className={styles.stage}><div className={styles.stageContent}><div style={{aspectRatio:'16/9',background:'#fff',width:'100%',maxWidth:800}}>Teaching slide</div></div></section>}
 audio={<button>Enable audio</button>}
 controls={null} studioControls={{learner:<><button aria-label="Raise hand"><Hand size={21}/><span>Hand</span></button><button><MessageSquare size={21}/><span>Ask</span></button><button><NotebookPen size={21}/><span>Notes</span></button><button><MessageSquare size={21}/><span>Chat</span></button><button><MoreHorizontal size={21}/><span>More</span></button></>}}/>};
 createRoot(document.getElementById('root')).render(location.pathname.includes('classroom-panel')?<JoinPanel embedded signedIn/>:<NativeClassroomAdmission room={room} expectedId={account} renderWorkspace={()=> <Workspace/>}/>);
 `},bundle:true,write:false,outdir:'out',entryNames:'panel',jsx:'automatic',platform:'browser',
 define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"'},
 plugins:[{name:'isolate-backend',setup(b){
  b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},a=>({path:a.path,namespace:'fixture'}))
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'jsx',resolveDir:process.cwd(),contents:a.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>}":"export const supabase={};export const isSupabaseConfigured=false"}))
 }}]
})
const js=bundle.outputFiles.find(x=>x.path.endsWith('.js')).text
const css=bundle.outputFiles.find(x=>x.path.endsWith('.css')).text
const global=readFileSync('app/globals.css','utf8')
let theme='light',phase='not_requested',joins=0
const identity={personId:account,username:'display_fixture'}
const snapshot={roomId:room,role:'viber',mode:'open',phase:'registered',status:'active',version:2,presentedSeq:0,history:[],prompt:null,presentedPromptId:null,presentedScrollRatio:0,presentationBlank:false,presentationCue:null}
const server=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost')
 if(serveNeutralShell(req,res,u.pathname))return
 if(req.method==='POST'&&u.pathname.startsWith('/api/')){
  const parts=[];for await(const part of req)parts.push(part)
  const v=JSON.parse(Buffer.concat(parts).toString())
  res.setHeader('content-type','application/json')
  if(u.pathname.endsWith('/studio'))return res.end(JSON.stringify({ok:true,data:v.action==='continuity'?{rooms:[{id:room,own:false,status:'active',waitingStatus:'admitted',title:'Photosynthesis'}]}:{}}))
  if(u.pathname.endsWith('/classroom')){
   assert.equal(v.expectedId,account);assert.equal(v.roomId,room)
   if(v.action==='wait_request')phase='pending'
   if(v.action==='join')joins++
   const data=v.action==='join'||v.action==='get'?snapshot:{roomId:room,phase}
   return res.end(JSON.stringify({ok:true,data,identity}))
  }
  return res.end(JSON.stringify({ok:true,items:[]}))
 }
 if(u.pathname==='/panel.js'){res.setHeader('content-type','application/javascript');return res.end(js)}
 if(u.pathname.includes('/join')||u.pathname.includes('classroom-panel')){
  res.setHeader('content-type','text/html')
  return res.end('<!doctype html><html data-vs-theme="'+theme+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+global+'\n'+css+'</style></head><body><div id="root"></div><script src="/panel.js"></script></body></html>')
 }
 if(u.pathname.startsWith('/api/')){res.setHeader('content-type','application/json');return res.end(JSON.stringify({ok:true,items:[],rooms:[]}))}
 res.setHeader('content-type','text/html');res.end(html)
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:'+server.address().port
const output=process.env.V3_DISPLAY_SCREENSHOTS
if(output)mkdirSync(output,{recursive:true})
function rgb(value){const m=value.match(/\d+(?:\.\d+)?/g);assert.ok(m&&m.length>=3,value);return m.slice(0,3).map(Number)}
function luminance(color){return rgb(color).map(x=>{const y=x/255;return y<=0.04045?y/12.92:((y+0.055)/1.055)**2.4}).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0)}
function contrast(fg,bg){const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}
async function rect(locator){const r=await locator.boundingBox();assert.ok(r,'Missing visible geometry');return r}
function fits(r,v,what){assert.ok(r.x>=-1&&r.y>=-1&&r.width>0&&r.height>0&&r.x+r.width<=v.width+1&&r.y+r.height<=v.height+1,what+' clipped '+JSON.stringify(r)+' at '+JSON.stringify(v))}
let browser
try{
 const executablePath=process.env.V3_DISPLAY_CHROMIUM
 const launch={headless:true}
 if(engine==='chromium'&&executablePath)Object.assign(launch,{executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu','--disable-software-rasterizer']})
 browser=await engines[engine].launch(launch)
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 page.setDefaultTimeout(15000)
 for(const mode of ['light','dark'])for(const viewport of [{width:320,height:640},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1440,height:900}]){
  theme=mode;phase='not_requested';joins=0
  neutralRequests.length=0;neutralFullDocumentFetches.length=0;neutralLegacyRequests.length=0
  await page.setViewportSize(viewport)
  await page.emulateMedia({colorScheme:mode})
  await page.goto(origin+'/onlineteacherv3')
  await page.evaluate(t=>{sessionStorage.clear();document.querySelector('#product').dataset.appearance=t},mode)
  const nav=page.locator('[data-v3-continuity]')
  await nav.waitFor({state:'visible'})
  const header=await rect(page.locator('#product>.p-header')),main=await rect(page.locator('#product>.p-main'))
  const navRect=await rect(nav)
  assert.ok(await nav.evaluate(n=>n.parentElement.matches('.p-main')),'Return navigation must not create a root grid track')
  fits(header,viewport,'homepage header');fits(main,viewport,'homepage main')
  assert.ok(header.y<=1&&header.height<=80,'Header displaced: '+JSON.stringify(header))
  assert.ok(main.y>=header.height-1&&main.height>=viewport.height*.65,'Main collapsed: '+JSON.stringify(main))
  assert.ok(navRect.y>=main.y-1&&navRect.width<=main.width+1)
  const label=engine+'-'+mode+'-'+viewport.width+'x'+viewport.height
  if(output)await page.screenshot({path:output+'/'+label+'-home.png'})
  await page.evaluate(()=>document.querySelector('[data-do="join-code"]').click())
  const panel=page.frameLocator('#v3JoinPanel')
  await panel.getByRole('heading',{name:'Join Class',exact:true}).waitFor()
  await panel.getByRole('button',{name:'Enter invitation link'}).click()
  await panel.getByRole('textbox',{name:'Class link or room ID'}).fill(room)
  await panel.getByRole('button',{name:'Join Class',exact:true}).click()
  await panel.getByRole('heading',{name:'Join VibeClass',exact:true}).waitFor()
  await page.locator('#v3JoinPanel[data-room-view="true"]').waitFor()
  const card=panel.locator('[aria-labelledby="native-admission-title"]')
  const colors=await card.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,heading:getComputedStyle(e.querySelector('h1')).color,body:getComputedStyle(e.querySelector('p')).color}))
  assert.ok(contrast(colors.heading,colors.bg)>=4.5&&contrast(colors.body,colors.bg)>=4.5,'Unreadable admission text '+JSON.stringify(colors))
  const dialog=await rect(page.locator('#dialog')),frame=await rect(page.locator('#v3JoinPanel'))
  fits(dialog,viewport,'admission dialog');fits(frame,viewport,'admission frame')
  assert.ok(dialog.height<=Math.min(370,viewport.height-4),'Oversized admission dialog '+JSON.stringify(dialog))
  assert.ok(frame.height<=281,'Oversized admission iframe '+JSON.stringify(frame))
  assert.equal(await page.locator('#closeModal').isVisible(),true,'Admission needs one usable outer close')
  if(output)await page.screenshot({path:output+'/'+label+'-admission.png'})
  await panel.getByRole('button',{name:'Request admission'}).click()
  await panel.getByText('Waiting for teacher approval.',{exact:false}).waitFor()
  assert.equal(joins,0)
  assert.equal(neutralRequests.length,0,'No neutral workspace mounted before admission')
  phase='admitted'
  await page.locator('#v3JoinPanel[data-v3-expanded="true"]').waitFor()
  const workspace=panel.locator('#product[data-v3-session-role="viber"][data-v3-studio-live="original"]')
  await workspace.waitFor()
  await panel.locator('[data-v3-canvas]').waitFor()
  assert.equal(await workspace.locator('#app[data-v3-studio-live="original"]').count(),1)
  assert.equal(await workspace.locator('#slide[contenteditable],#slideTitle,#slideBody,#deckTitle,#save,#livePresent').count(),0,'No private teacher editor or publishing controls in admitted Viber workspace')
  assert.equal(joins,1,'Display transition must not register again')
  assert.equal(neutralRequests.length,1,'One neutral shell request for registered mount')
  assert.equal(neutralRequests[0].cookie,null,'Static chrome fetch carries no account cookies')
  assert.equal(neutralRequests[0].path,neutralPublic,'Use the direct official public shell URL')
  assert.deepEqual(neutralLegacyRequests,[],'Registered workspace must not request the redirecting retired URL')
  assert.deepEqual(neutralFullDocumentFetches,[],'No authenticated document fetched for participant chrome')
  assert.equal(await workspace.evaluate((el,canary)=>el.outerHTML.includes(canary),neutralCanary),false)
  const expanded=await rect(page.locator('#dialog')),expandedFrame=await rect(page.locator('#v3JoinPanel'))
  fits(expanded,viewport,'expanded dialog');fits(expandedFrame,viewport,'expanded iframe')
  assert.ok(Math.abs(expandedFrame.width-viewport.width)<=2&&Math.abs(expandedFrame.height-viewport.height)<=2,'Classroom iframe must occupy viewport '+JSON.stringify(expandedFrame))
  assert.equal(await page.locator('#closeModal').isVisible(),false,'Redundant parent close after native expansion')
  assert.equal(await panel.getByRole('button',{name:'Leave classroom'}).count(),1)
  const canvas=await rect(panel.locator('[data-v3-canvas]')),chrome=await rect(workspace.locator('#app > .top'))
  fits(canvas,viewport,'teaching canvas');fits(chrome,viewport,'learner header')
  assert.ok(canvas.height>=viewport.height*.65,'Squeezed canvas '+JSON.stringify(canvas))
  assert.ok(chrome.height<=Math.min(100,viewport.height*.25),'Oversized learner header '+JSON.stringify(chrome))
  for(const name of ['Browse VibeSchool','Leave classroom','Full screen','Raise hand','Chat','Notes'])assert.ok(await panel.getByRole('button',{name,exact:true}).isVisible(),'Missing control '+name)
  if(output)await page.screenshot({path:output+'/'+label+'-classroom.png'})
  if(viewport.width<=900||viewport.height<=540){
   const touch=await workspace.locator('#bottom>.sessionFooter').evaluate(el=>{
    const slots=[...el.querySelectorAll(':scope>[data-classroom-dock-audio],:scope>[data-classroom-dock-controls],:scope>[data-classroom-dock-exit]')].map(n=>({rect:n.getBoundingClientRect().toJSON(),slot:n.getAttributeNames().find(k=>k.startsWith('data-classroom-dock-'))}))
    const overlaps=[];for(let i=0;i<slots.length;i++)for(let j=i+1;j<slots.length;j++){const a=slots[i].rect,b=slots[j].rect;if(a.width<=0||a.height<=0||b.width<=0||b.height<=0||!(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1))overlaps.push([slots[i],slots[j]])}
    const failures=[];const controls=[...el.querySelectorAll('button')];for(const b of controls){if(!b.getClientRects().length)continue;b.scrollIntoView({block:'nearest',inline:'center',behavior:'instant'});const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(!hit||!b.contains(hit))failures.push({label:b.getAttribute('aria-label')||b.textContent,rect:r.toJSON(),interceptor:hit?.outerHTML.slice(0,240)})}
    return {slots,overlaps,failures,controls:controls.length}
   })
   assert.equal(touch.slots.length,3);assert.deepEqual(touch.overlaps,[],'Dock slots overlap '+JSON.stringify(touch));assert.deepEqual(touch.failures,[],'Dock controls blocked '+JSON.stringify(touch))
   console.log('Compact dock touch audit '+JSON.stringify({engine,mode,viewport,controls:touch.controls}))
  }
  console.log(JSON.stringify({engine,theme:mode,viewport,header:header.height,main:main.height,contrast:contrast(colors.body,colors.bg).toFixed(2),admission:dialog.height,frame:expandedFrame.height,canvas:canvas.height,chrome:chrome.height,joins}))
  // Continuity navigation already exists behind the classroom overlay.
  // Require a real top-level navigation, not that pre-existing marker.
  const homeNavigation=page.waitForEvent('framenavigated',{predicate:frame=>frame===page.mainFrame()&&new URL(frame.url()).pathname==='/onlineteacherv3'})
  await Promise.all([homeNavigation,panel.getByRole('button',{name:'Browse VibeSchool'}).click()])
  await page.waitForLoadState('domcontentloaded')
  await page.locator('#v3JoinPanel').waitFor({state:'detached'})
  await page.locator('[data-v3-continuity]').waitFor({state:'visible'})
  assert.equal(await page.locator('#v3JoinPanel').count(),0,'Browse must dismiss the classroom iframe')
  assert.equal(joins,1,'Browse must not register a second device')
 }
 console.log('PASS: '+engine+' 10 viewport/theme scenarios; actual home, admission and native workspace chrome, isolated slots/backend.')
 // Reproduce the exact pre-fix fetch on the production-style redirect route,
 // then exercise registered mobile admission and fail-closed retry diagnostics.
 await page.setViewportSize({width:390,height:844})
 await page.goto(origin+'/onlineteacherv3')
 const redirectProof=await page.evaluate(async ({legacy,canonical})=>{
  const options={credentials:'omit',cache:'no-store',redirect:'error'}
  let rejected=false
  try{await fetch(legacy,options)}catch{rejected=true}
  const response=await fetch(canonical,options)
  return {rejected,ok:response.ok,url:response.url,redirected:response.redirected}
 },{legacy:neutralInternal,canonical:neutralPublic})
 assert.deepEqual(redirectProof,{rejected:true,ok:true,url:origin+neutralPublic,redirected:false})
 console.log('PASS: production legacy 307 rejected by original strict fetch; direct public shell succeeds')
 await page.evaluate(()=>sessionStorage.clear())
 phase='not_requested';joins=0;neutralRequests.length=0;neutralLegacyRequests.length=0;neutralFullDocumentFetches.length=0
 neutralFailure='transport'
 await page.goto(origin+'/vibeclass/join?room='+room)
 await page.getByRole('button',{name:'Request admission'}).click()
 await page.getByText('Waiting for teacher approval.',{exact:false}).waitFor()
 assert.equal(joins,0)
 phase='admitted'
 for(const code of ['transport','http','mime','body','json','schema','integrity']){
  const failure=page.locator('[data-studio-shell-error="'+code+'"]')
  await failure.waitFor()
  assert.equal(await page.locator('#app[data-v3-studio-live="original"]').count(),0,'Rejected shell never mounts')
  assert.equal(await page.locator('#product[data-v3-session-role="viber"] #slideTitle').count(),0)
  assert.equal(joins,1,'Retry must not register a second participant')
  const next={transport:'http',http:'mime',mime:'body',body:'json',json:'schema',schema:'integrity',integrity:null}[code]
  neutralFailure=next
  await page.getByRole('button',{name:'Retry',exact:true}).click()
 }
 await page.locator('#product[data-v3-session-role="viber"][data-v3-studio-live="original"]').waitFor()
 assert.equal(await page.locator('[data-studio-shell-error]').count(),0)
 assert.equal(joins,1)
 assert.deepEqual(neutralLegacyRequests,[])
 assert.deepEqual(neutralFullDocumentFetches,[])
 assert.ok(neutralRequests.every(request=>request.cookie===null&&request.path===neutralPublic))
 console.log('PASS: registered public mobile join, seven fail-closed shell diagnostics and Retry recovery without duplicate registration')

}finally{await browser?.close();await new Promise(r=>server.close(r))}
