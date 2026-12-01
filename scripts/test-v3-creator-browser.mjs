import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
const require=createRequire(import.meta.url)
const {build}=require('/tmp/v3-creator/node_modules/esbuild')
const {chromium}=require('/tmp/v3-creator/node_modules/playwright')
const preparedPng='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII='
const preparedHash=createHash('sha256').update(Buffer.from(preparedPng,'base64')).digest('hex')
const bundle=await build({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:
    "import React from 'react';import {createRoot} from 'react-dom/client';import CreatorOutput from './components/onlineteacherv3/CreatorOutput';import {CreatorTools} from './lib/onlineteacherv3/creator-tools.mjs';import {encodeSlide,visualSlideBody} from './components/live-classroom/LiveSlideProtocol';import {encodeBoard,emptyBoard} from './components/live-classroom/LiveBoardProtocol';"+
    "if(location.pathname==='/onlineteacherv3/output'){createRoot(document.getElementById('root')).render(<CreatorOutput ownerId='creator-fixture' mode={new URLSearchParams(location.search).get('mode')==='companion'?'companion':'audience'}/>)}else{window.encodeBoard=encodeBoard;window.encodeSlide=encodeSlide;window.visualSlideBody=visualSlideBody;window.emptyBoard=emptyBoard;window.commands=[];window.recordings=[];window.tools=new CreatorTools({ownerId:'creator-fixture',onCompanion:c=>window.commands.push(c),onRecording:(blob,name)=>window.recordings.push({size:blob.size,type:blob.type,name}),onStatus:s=>window.statusMessage=s});window.board=encodeBoard({...emptyBoard(),objects:[{id:'shape',kind:'rectangle',x:10,y:10,w:80,h:40,angle:0,color:'#1865c0',stroke:2}]});window.publish=(ratio='16:9',scene='Canvas')=>window.tools.setFrame({enabled:true,ratio,scene,branding:true,headline:'Public headline',ticker:'Public ticker',content:{kind:'slide',body:encodeSlide({title:'Public fractions',body:visualSlideBody(window.board),notes:'PRIVATE TELEPROMPTER'},1,1)}});document.getElementById('open').onclick=()=>window.tools.open();document.getElementById('companion').onclick=()=>window.tools.open('companion');document.getElementById('camera').onclick=()=>window.tools.toggleCamera();document.getElementById('record').onclick=()=>window.tools.startRecording('mic',true);window.publish()}"},
  bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'isolated-authority',setup(b){
    b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},a=>({path:a.path,namespace:'fixture'}))
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'jsx',contents:a.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>}":"export const supabase={auth:{getUser:async()=>({data:{user:{id:'creator-fixture'}}})},storage:{from:bucket=>({download:async path=>{if(bucket!=='vibe-live-studio-private'||path!=='creator-fixture/"+preparedHash+".png')return {error:{message:'Unauthorized'}};return {data:new Blob([Uint8Array.from(atob('"+preparedPng+"'),c=>c.charCodeAt(0))],{type:'image/png'})}}})}};"}))
  }}]
})
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))?.contents||''
const approved=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const bound=bindV3CreatorShell(approved)
const account={id:'creator-fixture',name:'Creator Fixture',email:'creator@example.test',handle:'@creatorfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
const html=bound.replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
const hashes=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'")
const server=createServer((req,res)=>{
  if(req.url==='/onlineteacherv3'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
    return res.end(html)
  }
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
 assert.equal(await out.getByText('Public headline',{exact:true}).count(),1)
 assert.equal(await out.getByText('Public ticker',{exact:true}).count(),1)
 // Exercise the exact canonical rich slide and board renderer in the paired
 // audience window, including the owner-scoped prepared-image read and digest.
 await host.evaluate(hash=>{
   const geometry={angle:0,color:'#1865c0',stroke:2}
   const doc={...window.emptyBoard(),background:'grid',objects:[
     {...geometry,id:'rich',kind:'text',x:8,y:5,w:200,h:25,text:'Public rich text',textStyle:{bold:true,italic:true,underline:true,size:18}},
     {...geometry,id:'ruler',kind:'diagram',diagram:'ruler',x:8,y:40,w:170,h:35},
     {...geometry,id:'photo',kind:'image',x:185,y:60,w:100,h:100,preparedImage:{hash,mime:'image/png',fit:'contain'}},
     {...geometry,id:'stroke',kind:'pen',x:10,y:95,w:100,h:60,points:[0,0,500,700,1000,1000]}
   ]}
   window.richBoard=window.encodeBoard(doc)
   if(!window.richBoard)throw Error('Fixture is not a valid canonical board')
   window.richSlide=window.encodeSlide({title:'Rich public slide',body:window.visualSlideBody(window.richBoard),notes:'PRIVATE DRAFT NOTES'},1,1)
   window.project=(kind,scene='Canvas')=>window.tools.setFrame({enabled:true,ratio:'16:9',scene,branding:true,headline:'Public headline',ticker:'Public ticker',content:{kind,body:kind==='slide'?window.richSlide:window.richBoard,...(kind==='slide'?{ownerBoard:window.richBoard}:{})}})
   window.project('slide')
 },preparedHash)
 await out.getByText('Rich public slide',{exact:true}).waitFor()
 await out.getByText('Public rich text',{exact:true}).waitFor()
 await out.waitForFunction(()=>{const img=document.querySelector('img[alt="Prepared photo"]');return img?.complete&&img.naturalWidth>0})
 assert.equal(await out.getByText('PRIVATE DRAFT NOTES').count(),0)
 await host.evaluate(()=>window.project('board'))
 await out.getByRole('img',{name:'Shared board page 1 of 1'}).waitFor()
 await out.getByText('Public rich text',{exact:true}).waitFor()
 await out.waitForFunction(()=>{const img=document.querySelector('img[alt="Prepared photo"]');return img?.complete&&img.naturalWidth>0})
 assert.ok(await out.locator('svg polyline').count()>0,'Canonical pen stroke rendered')
 await host.evaluate(()=>window.project('board','Audio'))
 await out.locator('[data-output-scene="Audio"]').waitFor()
 assert.equal(await out.getByText('Public rich text',{exact:true}).count(),0)
 await host.evaluate(()=>window.project('board','Product'))
 await out.getByText('Public rich text',{exact:true}).waitFor()
 await host.evaluate(()=>window.publish())
 console.log('PASS: canonical rich slide, grid whiteboard, pen stroke, verified prepared image and scene synchronization in paired audience window.')
 await host.evaluate(()=>window.publish('9:16'))
 await out.locator('[data-output-ratio="9:16"]').waitFor()
 const rect=await out.locator('[data-output-ratio]').boundingBox()
 assert.ok(Math.abs(rect.width/rect.height-9/16)<.03)
 await host.evaluate(()=>window.publish('16:9','Picture in picture'))
 await host.click('#camera')
 await out.waitForFunction(()=>!!document.getElementById('vibe-creator-camera')?.srcObject)
 await host.evaluate(()=>window.publish('16:9','Presenter'))
 await out.locator('[data-output-scene="Presenter"]').waitFor()
 assert.equal(await out.getByText('Public fractions',{exact:true}).count(),0)
 await host.evaluate(()=>window.publish('16:9','Audio'))
 await out.locator('[data-output-scene="Audio"]').waitFor()
 await out.waitForFunction(()=>!document.getElementById('vibe-creator-camera')?.srcObject)
 await host.evaluate(()=>window.publish('16:9','Product'))
 await out.locator('[data-output-scene="Product"]').waitFor()
 await out.getByText('Public fractions',{exact:true}).waitFor()
 await host.evaluate(()=>window.tools.toggleMic())
 await host.waitForFunction(()=>window.tools.mic.state==='on')
 await host.evaluate(()=>window.tools.toggleMic())
 await host.waitForFunction(()=>window.tools.mic.state!=='on'&&!window.tools.mic.stream)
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
 assert.equal(await host.evaluate(()=>window.tools.windows.size),2)
 const closed=page=>page.isClosed()?Promise.resolve():page.waitForEvent('close',{timeout:5000})
 // Register both listeners BEFORE the action. Each popup must actually close.
 const bothClosed=Promise.all([closed(out),closed(companion)])
 await host.evaluate(()=>window.tools.close())
 await bothClosed
 assert.ok(out.isClosed())
 assert.ok(companion.isClosed())
 assert.equal(await host.evaluate(()=>window.tools.windows.size),0)
 assert.equal(await host.evaluate(()=>window.tools.camera),null)
 assert.equal(await host.evaluate(()=>window.tools.mic.stream),null)
 console.log('PASS: actual Chromium popup, canonical renderer, portrait geometry, all five scenes, approved overlays, private projection, camera and mic lifecycle, companion command and both window close events, local microphone recording.')
 const shell=await ctx.newPage()
 const errors=[];shell.on('pageerror',e=>errors.push(e.message))
 await shell.goto(origin+'/onlineteacherv3')
 assert.deepEqual(errors,[])
 // Exercise real approved-shell controls, not the controller fixture callback.
 await shell.locator('[data-do="universal:tools"]:visible').first().click()
 await shell.locator('[data-u="record"]').click()
 assert.deepEqual(await shell.locator('#uRecSource option').evaluateAll(options=>options.map(o=>o.value)),['mic','camera'])
 for(const source of ['mic','camera']){
   await shell.locator('#uRecSource').selectOption(source)
   await shell.locator('#uRecConsent').check()
   await shell.locator('[data-u="record-toggle"]').click()
   await shell.locator('#uRecFlag').waitFor({state:'visible'})
   await shell.waitForTimeout(1300)
   const exportEvent=shell.waitForEvent('download',{timeout:12000})
   await shell.locator('#uRecFlag').click()
   const download=await exportEvent
   assert.match(download.suggestedFilename(),/^VibeSchool-recording-.*\.(webm|mp4|ogg)$/)
   assert.equal(await download.failure(),null)
   const path=await download.path()
   assert.ok(path)
   assert.ok((await (await import('node:fs/promises')).stat(path)).size>0)
   await shell.locator('#uRecFlag').waitFor({state:'hidden'})
 }
 assert.deepEqual(errors,[])
 console.log('PASS: actual approved-shell microphone and camera recording downloads (nonempty local files).')
 {
 const approvedContext=await browser.newContext({viewport:{width:1100,height:720}})
 const actualShell=await approvedContext.newPage()
 const actualErrors=[];actualShell.on('pageerror',e=>actualErrors.push(e.message))
 await actualShell.goto(origin+'/onlineteacherv3')
 await actualShell.locator('[data-do="universal:tools"]:visible').first().click()
 await actualShell.locator('[data-u="slides"]').click()
 await actualShell.locator('#slideTitle').fill('Approved slide title')
 await actualShell.locator('#slideBody').fill('Approved audience body')
 await actualShell.locator('#teachTab').click()
 await actualShell.locator('#quickNotes').fill('PRIVATE PRESENTER NOTE')
 await actualShell.locator('#roleSwitch').click()
 await actualShell.locator('[data-do="universal:tools"]:visible').first().click()
 await actualShell.locator('[data-u="broadcast"]').click()
 await actualShell.locator('[data-u="output-show"]').click()
 const opened=actualShell.waitForEvent('popup')
 await actualShell.locator('[data-u="output-open"]').click()
 const actualOut=await opened
 await actualOut.getByText('Approved slide title',{exact:true}).waitFor()
 await actualOut.getByText('Approved audience body',{exact:true}).waitFor()
 assert.equal(await actualOut.getByText('PRIVATE PRESENTER NOTE').count(),0)
 await actualShell.locator('[data-u="scenes"]').click()
 await actualShell.locator('[data-u="scene:Audio"]').click()
 await actualShell.locator('#uHeadline').fill('Approved headline')
 await actualShell.locator('[data-u="scene-apply"]').click()
 await actualOut.locator('[data-output-scene="Audio"]').waitFor()
 assert.equal(await actualOut.getByText('Approved audience body').count(),0)
 await actualShell.locator('[data-u="scene:Canvas"]').click()
 await actualShell.locator('[data-u="scene-apply"]').click()
 await actualOut.getByText('Approved audience body',{exact:true}).waitFor()
 await actualShell.locator('[data-u="broadcast"]').click()
 await actualShell.locator('[data-u="ratio:9:16"]').click()
 await actualOut.locator('[data-output-ratio="9:16"]').waitFor()
 await actualShell.locator('[data-u="tools"]').click()
 await actualShell.locator('[data-u="slides"]').click()
 await actualShell.locator('#slideBody').fill('PRIVATE UNSELECTED EDIT')
 assert.equal(await actualOut.getByText('PRIVATE UNSELECTED EDIT').count(),0)
 await actualOut.getByText('Approved audience body',{exact:true}).waitFor()
 await actualShell.locator('#roleSwitch').click()
 await actualShell.locator('[data-do="universal:tools"]:visible').first().click()
 await actualShell.locator('[data-u="broadcast"]').click()
 await actualShell.locator('[data-u="output-hide"]').click()
 await actualOut.waitForFunction(()=>!document.body.textContent.includes('Approved audience body'))
 assert.deepEqual(actualErrors,[])
 console.log('PASS: actual approved shell Show current, open audience, scene/ratio sync, private notes and draft edit isolation, hide output.')
 await approvedContext.close()
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
