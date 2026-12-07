import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {encodeSlide,encodeDemo} from '../components/live-classroom/LiveSlideProtocol.ts'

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
const identity={personId:expectedId,username:'fixture'}
const registration={roomId,expectedId,identity,session,presenceDeviceId:uuid(4)}
const bundle=await build({
 stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
 import {createRoot} from 'react-dom/client'
 import HostProgram from './components/onlineteacherv3/HostProgram'
 import LiveClassroom from './components/live-classroom/LiveClassroom'
 const registration=${JSON.stringify(registration)}
 createRoot(document.querySelector('#root')).render(location.pathname==='/host'
  ? <HostProgram roomId={registration.roomId} prompt={registration.session.prompt}/>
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
 await context.route('**/*',route=>{
  const path=new URL(route.request().url()).pathname
  if(path==='/app.js')return route.fulfill({contentType:'application/javascript',body:js})
  if(path==='/api/onlineteacherv3/classroom')return route.fulfill({json:{ok:true,data:session,identity}})
  if(path.startsWith('/api/'))return route.fulfill({json:{ok:true,items:[]}})
  return route.fulfill({contentType:'text/html',body:'<!doctype html><style>'+css+'</style><main id="root"></main><script src="/app.js"></script>'})
 })
 const host=await context.newPage(),viber=await context.newPage()
 for(const page of [host,viber])page.on('pageerror',e=>console.error(e.message))
 await Promise.all([host.goto('http://localhost/host'),viber.goto('http://localhost/viber')])
 const canvas=page=>page.locator('[data-layout][data-learner-view]')
 const html=await canvas(host).innerHTML()
 assert.match(html,/Clock demonstration/)
 assert.equal(await canvas(viber).getAttribute('data-learner-view'),'false','Follow Live must use the published demonstration')
 assert.equal(await canvas(viber).innerHTML(),html)
 await viber.getByRole('button',{name:'Explore independently'}).click()
 await viber.getByLabel('Explore diagram independently').waitFor()
 assert.equal(await canvas(viber).getAttribute('data-learner-view'),'true')
 await viber.getByRole('button',{name:'Follow Live',exact:true}).click()
 await viber.locator('[data-learner-view="false"]').waitFor()
 assert.equal(await canvas(viber).innerHTML(),html)
 console.log('PASS: native Viber Follow Live matches HostProgram, Explore uses independent controls, Follow Live restores published content')
}finally{await browser.close()}
