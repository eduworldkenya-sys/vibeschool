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
        rpc:async()=>({data:{id:${JSON.stringify(roomId)},teacher:false}})};`}))
 }}]
})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
try{
 const context=await browser.newContext({viewport:{width:1280,height:800}})
 const css=readFileSync('app/globals.css','utf8')+bundle.outputFiles.find(f=>f.path.endsWith('.css')).text
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text
 const shellRequests=[]
 let activeSession=session
 await context.route('**/*',route=>{
  const path=new URL(route.request().url()).pathname
  if(path===internalShell)return route.fulfill({status:307,headers:{Location:publicV3Destination(path,()=>null)}})
  if(publicImplementationPath(path)===internalShell){shellRequests.push(path);return route.fulfill({status:shell.status,headers:shell.headers,body:shell.body})}
  if(path==='/app.js')return route.fulfill({contentType:'application/javascript',body:js})
  if(path==='/api/onlineteacherv3/classroom')return route.fulfill({json:{ok:true,data:activeSession,identity}})
  if(path.startsWith('/api/'))return route.fulfill({json:{ok:true,items:[]}})
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main id="root"></main><script src="/app.js"></script>'})
 })
 const host=await context.newPage(),viber=await context.newPage()
 for(const page of [host,viber])page.on('pageerror',e=>console.error(e.message))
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
 const check=async(layout,title,body,font='normal')=>{
  const [a,b]=await Promise.all([geometry(host),geometry(viber)])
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
 console.log('PASS: original paper wide/portrait shared presentation geometry, decoration and follow/review at four viewport sizes')
}finally{await browser.close()}
