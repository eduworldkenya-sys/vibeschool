import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {encodeSlide,encodeDemo} from '../components/live-classroom/LiveSlideProtocol.ts'
import {neutralStudioShellPayload} from '../lib/onlineteacherv3/neutral-studio-shell.mjs'
import {publicV3Destination,publicImplementationPath} from '../lib/auth-routing.ts'

const require=createRequire(import.meta.url)
const modules=process.env.LIVE_TEST_MODULES||'/tmp/live-test/node_modules'
const {build}=require(modules+'/esbuild')
const {chromium}=require(modules+'/playwright')
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const roomId=uuid(1),expectedId=uuid(2)
const prompt={id:uuid(3),kind:'teach',revealed:false,answerKey:null,body:encodeSlide({
 title:'Clock demonstration',body:encodeDemo({kind:'clock',a:3,b:30}),
 theme:'ocean',layout:'wide',font:'large',notes:'Private rehearsal note'
},2,3)}
assert.ok(prompt.body && !prompt.body.includes('Private rehearsal note'))
const session={roomId,role:'viber',mode:'open',phase:'registered',status:'active',title:'Parity fixture',
 version:7,presentedSeq:4,prompt,presentedPromptId:prompt.id,presentedScrollRatio:0,presentationBlank:false,
 presentationCue:null,history:[{...prompt,position:1,createdAt:'2026-12-07T00:00:00Z'}]}
const denseWideBody='Public wide slide\nThe whole class reads the same published content.'
const first={...prompt,id:uuid(5),body:encodeSlide({title:'Paper wide',body:denseWideBody,theme:'paper',layout:'wide',font:'large'},1,2)}
const latest={...prompt,id:uuid(6),body:encodeSlide({title:'Paper portrait',body:'Public portrait slide',theme:'paper',layout:'portrait',font:'normal'},2,2)}
const paperSession={...session,version:8,presentedSeq:5,prompt:latest,presentedPromptId:latest.id,
 history:[{...first,position:1,createdAt:'2026-12-07T00:00:00Z'},{...latest,position:2,createdAt:'2026-12-07T00:01:00Z'}]}
const shell=neutralStudioShellPayload(()=>readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8'))
assert.equal(shell.status,200)
const publicShell='/vibestudio/shell',internalShell='/onlineteacherv3/studio/shell'
assert.equal(publicV3Destination(internalShell,()=>null),publicShell)
assert.equal(publicImplementationPath(publicShell),internalShell)
const identity={personId:expectedId,username:'fixture'}
const registration={roomId,expectedId,identity,session,presenceDeviceId:uuid(4)}

// The focused browser substitutes transport only, not the private coherence
// contract. Both reads use the same active fixture snapshot; scope is explicit.
function fixturePrivateRpc(request,active,registration){
 const {name,args,account}=request??{}
 const payload=args?.p_payload
 const deny=message=>({data:null,error:{code:'42501',message}})
 if(account!==registration.expectedId||name!=='vibe_live_command'||active.roomId!==registration.roomId||
  active.role!=='viber'||args?.p_session_id!==registration.roomId||args.p_class_id!==null||
  args.p_version!==null||payload?.host!==false||payload.presenceDeviceId!==registration.presenceDeviceId)
  return deny('Unexpected fixture RPC scope')
 if(args.p_action==='get'&&Object.keys(payload).length===2)
  return {data:{id:active.roomId,teacher:false,status:active.status,version:active.version,presentedSeq:active.presentedSeq,
   prompt:active.prompt?{id:active.prompt.id}:null,ownAnswer:null,ownNote:'',questions:[],dmUnread:0,chatUnread:0,chatEnabled:false,teachingPhase:'teaching'},error:null}
 // Existing read-only annotation layer polls even for a noninteractive slide.
 if(args.p_action==='ink_get'&&Object.keys(payload).length===3&&
  (active.prompt?.id===payload.promptId||active.history.some(item=>item.id===payload.promptId)))
  return {data:{revision:0,ink:[],canContribute:false,grantee:null,proposal:null,pending:false},error:null}
 if(args.p_action==='chat_list'&&Object.keys(payload).length===2)
  return {data:{messages:[],enabled:false,conversationId:null},error:null}
 return deny('Unexpected fixture RPC action or payload')
}
const bundle=await build({
 stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
 import {createRoot} from 'react-dom/client'
 import HostProgram from './components/onlineteacherv3/HostProgram'
 import LiveClassroom from './components/live-classroom/LiveClassroom'
 const fixture=${JSON.stringify(registration)}
 const paper=${JSON.stringify(paperSession)}
 const mode=new URLSearchParams(location.search).get("fixture")
 const registration=mode==="paper"?{...fixture,session:paper}:fixture
 const hostPrompt=new URLSearchParams(location.search).get("page")==="1"?paper.history[0]:registration.session.prompt
 createRoot(document.querySelector('#root')).render((location.pathname==='/host'||location.pathname==='/vibestudio')
  ? <HostProgram roomId={registration.roomId} prompt={hostPrompt}/>
  : <LiveClassroom teacher={false} classId={null} launchOnly back="/" nativeRegistration={registration}/>)
 `},bundle:true,write:false,outdir:'out',jsx:'automatic',platform:'browser',nodePaths:[modules],
 define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"','process.env':'{}'},
 plugins:[{name:'fixture-transport',setup(builder){
  builder.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},args=>({path:args.path,namespace:'fixture'}))
  builder.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'jsx',resolveDir:process.cwd(),contents:args.path==='next/link'
   ? 'export default function Link(props){return <a {...props}/>}'
   : `const user={id:${JSON.stringify(expectedId)}};
      export const getSupabaseClient=()=>supabase; export const isSupabaseConfigured=true;
      export const supabase={auth:{getSession:async()=>({data:{session:{user}}}),getUser:async()=>({data:{user}}),
        onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
        rpc:async(name,args)=>{const response=await fetch('/__parity/private-rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args,account:user.id})});return response.json()}};`}))
 }}]
})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
try{
 const context=await browser.newContext({viewport:{width:1280,height:800}})
 const css=readFileSync('app/globals.css','utf8')+bundle.outputFiles.find(f=>f.path.endsWith('.css')).text
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text
 const shellRequests=[]
 let activeSession=session
 const privateReads=[],unexpectedRpc=[],pageErrors=[]
 await context.route('**/*',route=>{
  const path=new URL(route.request().url()).pathname
  if(path===internalShell)return route.fulfill({status:307,headers:{Location:publicV3Destination(path,()=>null)}})
  if(publicImplementationPath(path)===internalShell){shellRequests.push(path);return route.fulfill({status:shell.status,headers:shell.headers,body:shell.body})}
  if(path==='/__parity/private-rpc'){
   const request=route.request()
   const input=request.method()==='POST'?request.postDataJSON():null
   const result=fixturePrivateRpc(input,activeSession,registration)
   if(result.error)unexpectedRpc.push({input,error:result.error})
   else if(input.args.p_action==='get')privateReads.push({version:result.data.version,promptId:result.data.prompt?.id})
   return route.fulfill({json:result})
  }
  if(path==='/app.js')return route.fulfill({contentType:'application/javascript',body:js})
  if(path==='/api/onlineteacherv3/classroom')return route.fulfill({json:{ok:true,data:activeSession,identity}})
  if(path.startsWith('/api/'))return route.fulfill({json:{ok:true,items:[]}})
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main id="root"></main><script src="/app.js"></script>'})
 })
 const host=await context.newPage(),viber=await context.newPage()
 for(const page of [host,viber])page.on('pageerror',e=>{pageErrors.push(e.message);console.error(e.message)})
 const assertHealthy=async expected=>{
  const until=Date.now()+5000
  while(!privateReads.some(read=>read.version===expected.version&&read.promptId===expected.prompt.id)&&Date.now()<until)
   await new Promise(resolve=>setTimeout(resolve,50))
  assert.ok(privateReads.some(read=>read.version===expected.version&&read.promptId===expected.prompt.id),'Expected scoped private GET '+JSON.stringify({expected:expected.version,privateReads,unexpectedRpc}))
  await viber.locator('[data-online="true"]').filter({hasText:'Connected'}).first().waitFor({state:'visible',timeout:5000})
  assert.deepEqual(unexpectedRpc,[],'Unexpected fixture RPC')
  assert.deepEqual(pageErrors,[],'Unexpected page error')
  assert.equal(await viber.getByRole('alert').filter({hasText:/sync|retry|access|connection/i}).count(),0,'Unexpected classroom sync error')
 }
 await Promise.all([host.goto('http://localhost/host'),viber.goto('http://localhost/viber')])
 const canvas=page=>page.locator('[data-layout][data-learner-view][data-mini="false"]')
 const html=await canvas(host).innerHTML()
 assert.match(html,/Clock demonstration/)
 assert.equal(await canvas(viber).getAttribute('data-learner-view'),'false','Follow Live must use the published demonstration')
 assert.equal(await canvas(viber).innerHTML(),html)
 assert.equal(await canvas(host).getAttribute('data-studio-appearance'),null,'Structured demonstration must retain existing appearance')
 assert.equal(await canvas(viber).getAttribute('data-studio-appearance'),null)
 await viber.getByRole('group',{name:'Presentation mode'}).getByRole('button',{name:'Explore Independently',exact:true}).click()
 await viber.getByLabel('Explore diagram independently').waitFor()
 assert.equal(await canvas(viber).getAttribute('data-learner-view'),'true')
 await viber.getByRole('group',{name:'Presentation mode'}).getByRole('button',{name:'Follow Live',exact:true}).click()
 await canvas(viber).locator('h2').waitFor()
 assert.equal(await canvas(viber).getAttribute('data-learner-view'),'false')
 assert.equal(await canvas(viber).innerHTML(),html)
 await assertHealthy(session)
 console.log('PASS: native Viber Follow Live matches HostProgram, Explore uses independent controls, Follow Live restores published content')
 // Fresh teacher publication is covered by the migrated SQL classroom pilot;
 // this focused fixture separately verifies the existing shared renderer.
 activeSession=paperSession
 await Promise.all([host.goto('http://localhost/vibestudio?fixture=paper'),viber.goto('http://localhost/viber?fixture=paper')])
 const surface=page=>page.locator('[data-studio-appearance="original"][data-mini="false"]')
 await surface(host).getByText('Paper portrait',{exact:true}).waitFor()
 await surface(viber).getByText('Paper portrait',{exact:true}).waitFor()
 assert.ok(shellRequests.includes(publicShell),'Registered Viber uses neutral public Studio shell')
 const legacy=await viber.evaluate(async url=>{try{await fetch(url,{redirect:'error',credentials:'omit'});return false}catch{return true}},internalShell)
 assert.equal(legacy,true,'Strict fetch must reject retired redirect')
 const geometry=async(page)=>surface(page).evaluate(el=>{
  const r=el.getBoundingClientRect(),body=el.querySelector('h2').parentElement,b=body.getBoundingClientRect()
  const h=getComputedStyle(body.querySelector('h2')),p=getComputedStyle(body.querySelector('p'))
  return {title:body.querySelector('h2').textContent,body:body.querySelector('p').textContent,ratio:r.width/r.height,layout:el.dataset.layout,theme:el.dataset.theme,font:el.dataset.font,
   inset:[(b.left-r.left)/r.width,(r.right-b.right)/r.width,(b.top-r.top)/r.height,(r.bottom-b.bottom)/r.height],
   align:getComputedStyle(body).textAlign,titleSize:parseFloat(h.fontSize),bodySize:parseFloat(p.fontSize),width:el.clientWidth,
   before:getComputedStyle(el,'::before').backgroundImage,after:getComputedStyle(el,'::after').backgroundImage,
   bg:getComputedStyle(el).backgroundColor,ink:getComputedStyle(el).color,
   overflow:{x:body.scrollWidth-body.clientWidth,y:body.scrollHeight-body.clientHeight},inkVisible:[body.querySelector('h2'),body.querySelector('p')].every(node=>{const range=document.createRange();range.selectNodeContents(node);return Array.from(range.getClientRects()).filter(q=>q.width&&q.height).every(q=>q.left>=b.left-1&&q.right<=b.right+1&&q.top>=b.top-1&&q.bottom<=b.bottom+1)})}
 })
 // Sample the actual sizing hierarchy, not the expected paper insets or fonts.
 // A visible element can still be a tiny transient layout after viewport changes.
 const layoutSample=page=>surface(page).evaluate(el=>{
  const ancestors=[]
  for(let node=el;node;node=node.parentElement){
   const r=node.getBoundingClientRect(),s=getComputedStyle(node)
   ancestors.push({tag:node.tagName,id:node.id,cls:String(node.className),part:node.getAttribute('data-classroom-part'),
    fit:node.getAttribute('data-v3-fit-slide'),role:node.getAttribute('data-v3-session-role'),
    rect:[r.x,r.y,r.width,r.height],client:[node.clientWidth,node.clientHeight],
    container:s.containerType,display:s.display,flex:s.flex,grid:s.gridTemplateRows,overflow:s.overflow})
  }
  const root=el.closest('[data-original-studio-viber]')
  return {viewport:[innerWidth,innerHeight],shell:root?{ready:root.getAttribute('data-v3-studio-live'),compact:root.getAttribute('data-adaptive-compact'),
   error:root.querySelector('[data-studio-shell-error]')?.getAttribute('data-studio-shell-error')??null,
   rail:root.querySelector('.p-learner-layout')?.className??null}:null,ancestors}
 })
 const usableLayout=(sample,role)=>{
  const [vw,vh]=sample.viewport,min=Math.min(vw,vh)*.15
  const [slide]=sample.ancestors
  const sizing=sample.ancestors.slice(1).find(item=>item.container==='size')
  return !!slide&&!!sizing&&slide.rect[2]>=min&&slide.rect[3]>=min&&
   sizing.client[0]>=min&&sizing.client[1]>=min&&
   slide.rect[2]<=sizing.client[0]+2&&slide.rect[3]<=sizing.client[1]+2&&
   (role!=='viber'||sample.shell?.ready==='original'&&!sample.shell.error)
 }
 const sameLayout=(a,b)=>a.viewport.every((n,i)=>n===b.viewport[i])&&
  JSON.stringify(a.shell)===JSON.stringify(b.shell)&&a.ancestors.length===b.ancestors.length&&
  a.ancestors.every((item,i)=>{const other=b.ancestors[i];return item.tag===other.tag&&item.id===other.id&&item.cls===other.cls&&
   item.container===other.container&&item.display===other.display&&item.rect.every((n,j)=>Math.abs(n-other.rect[j])<=.5)&&
   item.client.every((n,j)=>n===other.client[j])})
 const stableLayout=async(sample,role,viewport,{now=Date.now,pause=()=>new Promise(resolve=>setTimeout(resolve,50)),timeout=5000}={})=>{
  const started=now();let first=null,previous=null,last=null,stableSince=null,count=0
  const trace=[]
  while(now()-started<timeout){
   const current=await sample()
   first??=current;last=current
   const elapsed=now()-started
   if(trace.length<8)trace.push({elapsed,slide:current.ancestors[0]?.rect,sizing:current.ancestors.slice(1).find(item=>item.container==='size')?.rect,shell:current.shell})
   const usable=current.viewport.every((n,i)=>n===viewport[i])&&usableLayout(current,role)
   if(usable){
    if(previous&&sameLayout(previous,current)&&stableSince!==null)count++
    else{stableSince=now();count=1}
    if(count>=4&&now()-stableSince>=150)return {first,last,trace,elapsed}
   }else{stableSince=null;count=0}
   previous=current
   await pause()
  }
  throw new Error('Presentation stage did not reach usable stable geometry '+JSON.stringify({role,viewport,first,last,trace}))
 }
 const check=async(layout,title,body,font='normal')=>{
  // The final Return to Live check deliberately uses different role viewports.
  const viewports=[host,viber].map(page=>{const {width,height}=page.viewportSize();return [width,height]})
  const diagnostics=await Promise.all([stableLayout(()=>layoutSample(host),'host',viewports[0]),stableLayout(()=>layoutSample(viber),'viber',viewports[1])])
  console.log('PARITY layout readiness '+JSON.stringify({layout,viewports,host:diagnostics[0],viber:diagnostics[1]}))
  await assertHealthy(paperSession)
  const [a,b]=await Promise.all([geometry(host),geometry(viber)])
  for(const [i,item] of [a,b].entries())assert.ok(item.width>=Math.min(...viewports[i])*.15-2,'Presentation must remain usable after settling '+JSON.stringify({role:i?'viber':'host',viewport:viewports[i],item}))
  for(const item of [a,b]){
   assert.equal(item.title,title);assert.equal(item.body,body);assert.equal(item.layout,layout);assert.equal(item.theme,'paper');assert.equal(item.font,font);assert.equal(item.align,'left')
   assert.ok(Math.abs(item.ratio-(layout==='portrait'?3/4:16/9))<.035,JSON.stringify(item))
   for(let i=0;i<4;i++)assert.ok(Math.abs(item.inset[i]-[.09,.09,.15,.12][i])<.025,JSON.stringify(item))
   const portrait=layout==='portrait',large=font==='large'
   const titleSize=Math.min(48,Math.max(Math.min(18,(portrait?.08:.058)*item.width),.058*item.width))
   const bodySize=large?Math.min(32,Math.max(Math.min(14,(portrait?.062:.038)*item.width),.037*item.width)):Math.min(25,Math.max(Math.min(12,(portrait?.05:.03)*item.width),.028*item.width))
   assert.ok(Math.abs(item.titleSize-titleSize)<=1,'Shared fitted title typography '+JSON.stringify(item))
   assert.ok(Math.abs(item.bodySize-bodySize)<=1,'Shared fitted body typography '+JSON.stringify(item))
   assert.ok(item.inkVisible&&item.overflow.x<=2&&item.overflow.y<=2,'Full authored short/dense text remains visible '+JSON.stringify(item))
   assert.match(item.before,/rgb\(29, 128, 239\).*rgb\(143, 211, 250\)/)
   assert.equal(item.after,item.before)
  }
  for(const key of ['title','body','layout','theme','font','align','before','after','bg','ink'])assert.equal(a[key],b[key],key)
 }
 const viewports=[[1440,900],[390,844],[320,640],[844,390]]
 for(const [width,height] of viewports){
  await Promise.all([host.setViewportSize({width,height}),viber.setViewportSize({width,height})])
  await check('portrait','Paper portrait','Public portrait slide')
 }
 await viber.setViewportSize({width:1440,height:900})
 await viber.getByRole('group',{name:'Presentation mode'}).getByRole('button',{name:'Explore Independently',exact:true}).click()
 const rail=viber.getByRole('navigation',{name:'Lesson progress'})
 if(!await rail.isVisible())await viber.getByRole('button',{name:'Open slide rail',exact:true}).click()
 const toggle=rail.getByRole('button',{name:/^Slides(?: · \d+)?$/})
 if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click()
 await rail.getByRole('button',{name:'Lesson page 1',exact:true}).click()
 await surface(viber).getByText('Paper wide',{exact:true}).waitFor()
 await surface(host).getByText('Paper portrait',{exact:true}).waitFor()
 await host.goto('http://localhost/vibestudio?fixture=paper&page=1')
 await surface(host).getByText('Paper wide',{exact:true}).waitFor()
 for(const [width,height] of viewports){
  await Promise.all([host.setViewportSize({width,height}),viber.setViewportSize({width,height})])
  await check('wide','Paper wide',denseWideBody,'large')
 }
 await host.goto('http://localhost/vibestudio?fixture=paper')
 await viber.setViewportSize({width:1440,height:900})
 await viber.getByRole('group',{name:'Presentation mode'}).getByRole('button',{name:'Return to Live',exact:true}).click()
 await surface(viber).getByText('Paper portrait',{exact:true}).waitFor()
 await surface(host).getByText('Paper portrait',{exact:true}).waitFor()
 await check('portrait','Paper portrait','Public portrait slide')
 await assertHealthy(paperSession)
 console.log('PASS: original paper wide/portrait shared presentation geometry, decoration and follow/review at four viewport sizes')
}finally{await browser.close()}
