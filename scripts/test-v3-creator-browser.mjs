import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
const require=createRequire(import.meta.url)
const {build}=require('/tmp/v3-creator/node_modules/esbuild')
const {chromium}=require('/tmp/v3-creator/node_modules/playwright')
const bundle=await build({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:
    "import React from 'react';import {createRoot} from 'react-dom/client';import CreatorOutput from './components/onlineteacherv3/CreatorOutput';import {CreatorTools} from './lib/onlineteacherv3/creator-tools.mjs';import {encodeSlide,visualSlideBody} from './components/live-classroom/LiveSlideProtocol';import {encodeBoard,emptyBoard} from './components/live-classroom/LiveBoardProtocol';"+
    "if(location.pathname==='/onlineteacherv3/output'){createRoot(document.getElementById('root')).render(<CreatorOutput ownerId='creator-fixture' mode={new URLSearchParams(location.search).get('mode')==='companion'?'companion':'audience'}/>)}else{window.commands=[];window.recordings=[];window.tools=new CreatorTools({ownerId:'creator-fixture',onCompanion:c=>window.commands.push(c),onRecording:(blob,name)=>window.recordings.push({size:blob.size,type:blob.type,name}),onStatus:s=>window.statusMessage=s});window.board=encodeBoard({...emptyBoard(),objects:[{id:'shape',kind:'rectangle',x:10,y:10,w:80,h:40,angle:0,color:'#1865c0',stroke:2}]});window.publish=(ratio='16:9',scene='Canvas')=>window.tools.setFrame({enabled:true,ratio,scene,branding:true,headline:'Public headline',ticker:'Public ticker',content:{kind:'slide',body:encodeSlide({title:'Public fractions',body:visualSlideBody(window.board),notes:'PRIVATE TELEPROMPTER'},1,1)}});document.getElementById('open').onclick=()=>window.tools.open();document.getElementById('companion').onclick=()=>window.tools.open('companion');document.getElementById('camera').onclick=()=>window.tools.toggleCamera();document.getElementById('record').onclick=()=>window.tools.startRecording('mic',true);window.publish()}"},
  bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'isolated-authority',setup(b){
    b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},a=>({path:a.path,namespace:'fixture'}))
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'jsx',contents:a.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>}":"export const supabase={auth:{getUser:async()=>({data:{user:null}})}};"}))
  }}]
})
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))?.contents||''
const server=createServer((req,res)=>{
  if(req.url==='/app.js'){res.setHeader('Content-Type','application/javascript');return res.end(js)}
  if(req.url==='/app.css'){res.setHeader('Content-Type','text/css');return res.end(css)}
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div>'+ (req.url.startsWith('/onlineteacherv3/output')?'':'<p>PRIVATE EDITOR</p><button id="open">Open output</button><button id="companion">Companion</button><button id="camera">Camera</button><button id="record">Record microphone</button>')+'<script src="/app.js"></script></body></html>')
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
 browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
 const ctx=await browser.newContext({viewport:{width:1100,height:720},permissions:['camera','microphone']})
 const host=await ctx.newPage();await host.goto(origin)
 await host.waitForFunction(()=>!!window.tools)
 const outputPromise=host.waitForEvent('popup');await host.click('#open');const out=await outputPromise
 await out.getByText('Public fractions',{exact:true}).waitFor()
 assert.equal(await out.getByText('PRIVATE TELEPROMPTER').count(),0)
 assert.equal(await out.getByText('PRIVATE EDITOR').count(),0)
 assert.equal(await out.locator('input,textarea,[contenteditable=true]').count(),0)
 await host.evaluate(()=>window.publish('9:16'))
 await out.locator('[data-output-ratio="9:16"]').waitFor()
 const rect=await out.locator('[data-output-ratio]').boundingBox()
 assert.ok(Math.abs(rect.width/rect.height-9/16)<.03)
 await host.evaluate(()=>window.publish('16:9','Picture in picture'))
 await host.click('#camera')
 await out.waitForFunction(()=>!!document.getElementById('vibe-creator-camera')?.srcObject)
 await host.evaluate(()=>window.tools.hide())
 await out.waitForFunction(()=>!document.body.textContent.includes('Public fractions')&&!document.getElementById('vibe-creator-camera')?.srcObject)
 assert.equal(await out.getByText('Public headline').count(),0)
 const companionPromise=host.waitForEvent('popup');await host.click('#companion');const companion=await companionPromise
 await companion.getByRole('button',{name:'Next'}).click()
 await host.waitForFunction(()=>window.commands.includes('next'))
 await host.click('#record')
 await host.waitForFunction(()=>window.tools.recording?.state==='recording')
 await host.waitForTimeout(1200)
 await host.evaluate(()=>window.tools.stopRecording())
 await host.waitForFunction(()=>window.recordings.length===1)
 const recording=await host.evaluate(()=>window.recordings[0])
 assert.ok(recording.size>0&&recording.type.startsWith('audio/'))
 await host.evaluate(()=>window.tools.close())
 await out.waitForEvent('close',{timeout:5000}).catch(()=>{if(!out.isClosed())throw Error('Audience window not closed')})
 assert.ok(companion.isClosed())
 console.log('PASS: actual Chromium popup, canonical slide renderer, portrait geometry, private projection, camera lifecycle, companion command and local microphone recording.')
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
