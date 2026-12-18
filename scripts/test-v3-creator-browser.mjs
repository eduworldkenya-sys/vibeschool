import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {runStudioCommand} from '../lib/onlineteacherv3/studio-commands.ts'
import {runClassroomCommand} from '../lib/onlineteacherv3/classroom-commands.ts'
import {decodeSlide} from '../components/live-classroom/LiveSlideProtocol.ts'
const require=createRequire(import.meta.url)
const {build}=require('/tmp/v3-creator/node_modules/esbuild')
const {chromium}=require('/tmp/v3-creator/node_modules/playwright')
const preparedPng='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII='
const preparedHash=createHash('sha256').update(Buffer.from(preparedPng,'base64')).digest('hex')
const bundle=await build({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:
    "import React from 'react';import {createRoot} from 'react-dom/client';import JoinPanel from './app/onlineteacherv3/join/JoinPanel';import StudioParticipants from './app/onlineteacherv3/studio/participants/StudioParticipants';import StudioAudio from './app/onlineteacherv3/studio/audio/StudioAudio';import CreatorOutput from './components/onlineteacherv3/CreatorOutput';import CreatorCanvasSurface from './components/onlineteacherv3/CreatorCanvasSurface';import {PrivateResourceUpload} from './components/live-classroom/PrivateResourceUpload';import {CreatorTools} from './lib/onlineteacherv3/creator-tools.mjs';import {encodeSlide,visualSlideBody} from './components/live-classroom/LiveSlideProtocol';import {encodeBoard,emptyBoard} from './components/live-classroom/LiveBoardProtocol';"+
    "if(location.pathname==='/onlineteacherv3/studio'&&new URLSearchParams(location.search).has('hostRoom')){import('./components/live-classroom/LiveClassroom').then(({NativeHostedClassroom})=>{createRoot(document.getElementById('root')).render(<NativeHostedClassroom room={new URLSearchParams(location.search).get('hostRoom')} expectedId='00000000-0000-4000-8000-000000000003' username='fixture'/>)})}else if(location.pathname==='/onlineteacherv3/studio/participants'){createRoot(document.getElementById('root')).render(<StudioParticipants accountId='00000000-0000-4000-8000-000000000003' roomId={new URLSearchParams(location.search).get('room')} initialView={new URLSearchParams(location.search).get('view')==='roster'?'roster':'heatmap'}/>)}else if(location.pathname==='/onlineteacherv3/studio/audio'){createRoot(document.getElementById('root')).render(<StudioAudio accountId='00000000-0000-4000-8000-000000000003' roomId={new URLSearchParams(location.search).get('room')} enabled/>)}else if(location.pathname==='/onlineteacherv3/resources/upload'){createRoot(document.getElementById('root')).render(<PrivateResourceUpload ownerId='00000000-0000-4000-8000-000000000003' recording/>)}else if(location.pathname==='/onlineteacherv3/classroom-panel'){createRoot(document.getElementById('root')).render(<JoinPanel signedIn embedded/>)}else if(location.pathname==='/onlineteacherv3/studio'){createRoot(document.getElementById('root')).render(<CreatorCanvasSurface ownerId='00000000-0000-4000-8000-000000000003'/>)}else if(location.pathname==='/onlineteacherv3/output'){createRoot(document.getElementById('root')).render(<CreatorOutput ownerId='00000000-0000-4000-8000-000000000003' mode={new URLSearchParams(location.search).get('mode')==='companion'?'companion':'audience'}/>)}else{window.encodeBoard=encodeBoard;window.encodeSlide=encodeSlide;window.visualSlideBody=visualSlideBody;window.emptyBoard=emptyBoard;window.commands=[];window.recordings=[];window.tools=new CreatorTools({ownerId:'00000000-0000-4000-8000-000000000003',onCompanion:c=>window.commands.push(c),onRecording:(blob,name)=>window.recordings.push({size:blob.size,type:blob.type,name}),onStatus:s=>window.statusMessage=s});window.board=encodeBoard({...emptyBoard(),objects:[{id:'shape',kind:'rectangle',x:10,y:10,w:80,h:40,angle:0,color:'#1865c0',stroke:2}]});window.publish=(ratio='16:9',scene='Canvas')=>window.tools.setFrame({enabled:true,ratio,scene,branding:true,headline:'Public headline',ticker:'Public ticker',content:{kind:'slide',body:encodeSlide({title:'Public fractions',body:visualSlideBody(window.board),notes:'PRIVATE TELEPROMPTER'},1,1)}});document.getElementById('open').onclick=()=>window.tools.open();document.getElementById('companion').onclick=()=>window.tools.open('companion');document.getElementById('camera').onclick=()=>window.tools.toggleCamera();document.getElementById('record').onclick=()=>window.tools.startRecording('mic',true);window.publish()}"},
  bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED':'"false"','process.env.NEXT_PUBLIC_VIBE_LIVE_MESH_PILOT_ENABLED':'"false"','process.env.NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED':'"false"','process.env':JSON.stringify({NODE_ENV:'production',NEXT_PUBLIC_VIBE_LIVE_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED:'false',NEXT_PUBLIC_VIBE_LIVE_MESH_PILOT_ENABLED:'false',NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED:'false'})},
  plugins:[{name:'isolated-authority',setup(b){
    b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},a=>({path:a.path,namespace:'fixture'}))
    // The isolated browser authority models the existing immutable PNG and the
    // same owner-bound quota/register handshake as the resource API. It cannot
    // acknowledge a wrong account, unknown digest, or registration before readback.
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'jsx',resolveDir:process.cwd(),contents:a.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>} ":`
      const owner='00000000-0000-4000-8000-000000000003';
      const hash=${JSON.stringify(preparedHash)}, png=${JSON.stringify(preparedPng)};
      const size=atob(png).length, cap=67108864, objectPath=owner+'/'+hash+'.png';
      const denied=()=>({error:{message:'Unauthorized fixture resource operation'}});
      let reserved=false, verified=false, registered=false;
      let recordingReservation=null, recordingBlob=null, recordingVerified=false;
      const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
      const recordingExt={'audio/webm':'weba','audio/mp4':'m4a','audio/ogg':'ogg','video/webm':'webm','video/mp4':'mp4'};
      window.__v3ResourceFixtureEvents=[];
      export const supabase={
        auth:{getUser:async()=>({data:{user:{id:owner}}}),getSession:async()=>({data:{session:{user:{id:owner}}},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
        rpc:async(name,params={})=>{
          const {p_action,p_payload:p}=params;
          if(name==='vibe_live_command')return fetch('/fixture-host-rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(params)}).then(r=>r.json());
          if(!p||p.expectedOwner!==owner)return denied();
          if(Object.hasOwn(recordingExt,p.mime)&&/^[0-9a-f]{64}$/.test(p.hash)){
            if(name==='viberesource_quota_command'&&p_action==='reserve'&&Number.isSafeInteger(p.byteSize)&&p.byteSize>0&&p.byteSize<=33554432){
              recordingReservation={hash:p.hash,mime:p.mime,size:p.byteSize,path:owner+'/'+p.hash+'.'+recordingExt[p.mime]};
              recordingBlob=null;recordingVerified=false;
              window.parent.__v3RecordingFixtureEvents.push({action:'reserve',mime:p.mime,size:p.byteSize});
              return {data:{ok:true,alreadyStored:false,quotaBytes:cap,usedBytes:0,reservedBytes:p.byteSize,availableBytes:cap-p.byteSize,expiresAt:'2026-12-05T00:00:00Z'}};
            }
            if(name==='viberesource_library_command'&&p_action==='register'&&recordingReservation?.hash===p.hash&&recordingReservation.mime===p.mime&&recordingVerified&&recordingBlob&&typeof p.name==='string'){
              window.parent.__v3RecordingFixtureEvents.push({action:'register',mime:p.mime,size:recordingBlob.size});
              return {data:{ok:true,id:'00000000-0000-4000-8000-000000000005',hash:p.hash,mime:p.mime,filename:p.name,originalFilename:p.name,folder:'',archivedAt:null}};
            }
            return denied();
          }
          if(p.hash!==hash||p.mime!=='image/png')return denied();
          if(name==='viberesource_quota_command'&&p_action==='reserve'&&p.byteSize===size){
            reserved=true;verified=false;registered=false;
            window.__v3ResourceFixtureEvents.push('reserve');
            return {data:{ok:true,alreadyStored:true,quotaBytes:cap,usedBytes:size,reservedBytes:0,availableBytes:cap-size}};
          }
          if(name==='viberesource_library_command'&&p_action==='register'&&reserved&&verified&&p.name==='prepared.png'){
            registered=true;window.__v3ResourceFixtureEvents.push('register');
            return {data:{ok:true,id:'00000000-0000-4000-8000-000000000004',hash,mime:'image/png',filename:p.name,originalFilename:p.name,folder:'',archivedAt:null}};
          }
          return denied();
        },
        storage:{from:bucket=>({
          upload:async(path,data,options)=>{
            const r=recordingReservation;
            if(bucket!=='vibe-live-studio-private'||!r||path!==r.path||data.size!==r.size||options.contentType!==r.mime||options.upsert!==false||await digest(data)!==r.hash)return denied();
            recordingBlob=data;recordingVerified=false;
            window.parent.__v3RecordingFixtureEvents.push({action:'upload',mime:r.mime,size:data.size});
            return {error:null};
          },
          download:async path=>{
            if(bucket!=='vibe-live-studio-private')return denied();
            if(recordingReservation&&path===recordingReservation.path&&recordingBlob){
              if(await digest(recordingBlob)!==recordingReservation.hash)return denied();
              recordingVerified=true;
              window.parent.__v3RecordingFixtureEvents.push({action:'read',mime:recordingReservation.mime,size:recordingBlob.size});
              return {data:recordingBlob,error:null};
            }
            if(path!==objectPath)return denied();
            if(reserved&&!registered&&!verified){verified=true;window.__v3ResourceFixtureEvents.push('read')}
            return {data:new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'})};
          }
        })}
      }; export const getSupabaseClient=()=>supabase;`}))
  }}]
})
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))?.contents||''
const approved=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const bound=bindV3CreatorShell(approved)
const account={id:'00000000-0000-4000-8000-000000000003',name:'Creator Fixture',email:'creator@example.test',handle:'@creatorfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
const html=bound.replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
const hashes=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'")
const savedMaterials=new Map()
// Disposable HTTP fixture: verifies the actual runtime adapter's UI/command boundary, not production acceptance.
const realRoomId='00000000-0000-4000-8000-000000000009',realViberId='00000000-0000-4000-8000-000000000010',promptId='00000000-0000-4000-8000-000000000011'
let workspace={revision:0},handoffWrites=0,hostCommands=[],loseWorkspaceAck=false,lostWorkspaceAcks=0;
let liveFixture=null,startResult='fail',endResult='fail',roomStarts=0,roomCommands=[],nativeActions=[],studioLifecycle=[]
const server=createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost')
  if(url.pathname==='/api/onlineteacherv3/discovery'){
    const isUpcoming=url.searchParams.get('view')==='upcoming'
    const item=isUpcoming
      ?{id:realViberId,title:'Upcoming fixture class',teacherName:'Fixture teacher',startsAt:'2026-12-05T10:00:00Z'}
      :{id:realRoomId,title:'Live fixture class',teacherName:'Fixture teacher',waitingStatus:'pending'}
    res.setHeader('Content-Type','application/json')
    return res.end(JSON.stringify({ok:true,items:[item],nextOffset:null}))
  }
  if(url.pathname==='/vibeclass/join'){
    res.setHeader('Content-Type','text/html')
    return res.end('<h1>Waiting for teacher fixture</h1>')
  }

  if(url.pathname==='/fixture-host-rpc'&&req.method==='POST'){
    let input=''
    req.on('data',chunk=>input+=chunk)
    req.on('end',()=>{
      res.setHeader('Content-Type','application/json')
      const reply=(data,error=null)=>res.end(JSON.stringify({data,error}))
      try{
        const {p_action:action,p_session_id:room,p_version:version,p_payload:payload}=JSON.parse(input)
        if(!liveFixture||payload?.host!==true)return reply(null,{code:'42501',message:'Wrong host'})
        hostCommands.push(action)
        if(action==='groups'||action==='past_list'||action==='list')return reply([])
        if(room!==realRoomId)return reply(null,{code:'42501',message:'Wrong room'})
        if(action==='get')return reply(liveFixture)
        if(action==='wait_list')return reply({requests:liveFixture.waiting})
        if(action==='workspace_get')return reply(workspace)
        if(action==='workspace_save'){
          assert.equal(payload.revision,workspace.revision)
          workspace={revision:workspace.revision+1,draft:payload.draft};return reply({revision:workspace.revision})
        }
        if(action==='wait_decide'){
          assert.equal(payload.studentId,realViberId);assert.equal(payload.admit,true)
          liveFixture.waiting=[];liveFixture.participants=[{studentId:realViberId,name:'Independent fixture Viber',needsHelp:true,answer:null,connection:'recent'}]
          return reply({decided:true})
        }
        if(action==='publish'){
          assert.equal(version,liveFixture.version);assert.equal(payload.answerKey,null)
          const prompt={id:promptId,kind:payload.kind,body:payload.body,revealed:false,answerKey:null}
          liveFixture={...liveFixture,prompt,history:[prompt],presentedPromptId:promptId,presentationBlank:false,version:version+1}
          return reply(liveFixture)
        }
        if(action==='end'){
          if(endResult==='fail')return reply(null,{message:'Fixture end refused'})
          assert.equal(version,liveFixture.version)
          liveFixture={...liveFixture,status:'ended',version:version+1};return reply(liveFixture)
        }
        if(action==='chat_list')return reply({messages:[],enabled:true})
        return reply(null,{message:'Unsupported fixture command '+action})
      }catch(error){return reply(null,{message:error.message})}
    })
    return
  }
  if(req.url==='/api/onlineteacherv3/classroom'&&req.method==='POST'){
    let input=''
    req.on('data',chunk=>input+=chunk)
    req.on('end',async()=>{
      res.setHeader('Content-Type','application/json')
      const reply=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(status===200?{ok:true,data,identity:{personId:account.id,username:'fixture'}}:{ok:false,message:data}))}
      try{
        const body=JSON.parse(input)
        if(body.expectedId!==account.id)return reply(403,'Wrong owner')
        nativeActions.push(body.action)
        if(body.action==='start'){
          roomStarts++
          if(startResult==='fail')return reply(503,'Fixture start refused')
          if(startResult==='invalid')return reply(200,{roomId:'local-demo',version:1})
        }
        if(body.action==='end'&&endResult==='fail')return reply(503,'Fixture end refused')
        const data=await runClassroomCommand(body,account.id,async(action,room,version,payload)=>{
          if(action==='start'){
            assert.equal(room,null);assert.equal(payload.host,true)
            liveFixture={id:realRoomId,mode:'open',teacher:true,title:payload.title,discoveryVisibility:payload.discoveryVisibility,version:1,status:'active',participants:[],prompt:null,presentedPromptId:null,waiting:[{studentId:realViberId,name:'Independent fixture Viber',requestedAt:'2026-12-05T10:00:00Z'}]}
            return liveFixture
          }
          assert.equal(room,realRoomId);assert.ok(liveFixture)
          if(action==='get')return liveFixture
          assert.equal(payload.host,true);roomCommands.push(action)
          if(action==='wait_list')return {requests:liveFixture.waiting}
          if(action==='wait_decide'){assert.equal(payload.studentId,realViberId);assert.equal(payload.admit,true);liveFixture.waiting=[];if(payload.admit)liveFixture.participants=[{studentId:realViberId,name:'Independent fixture Viber',needsHelp:true,answer:null,connection:'recent'}];return {decided:true}}
          if(action==='end'){assert.equal(version,liveFixture.version);liveFixture.status='ended';liveFixture.version++;return liveFixture}
          throw Error('Unexpected native command')
        })
        return reply(200,data)
      }catch(error){return reply(error.status||400,error.message||'Invalid native request')}
    })
    return
  }

  if(req.url==='/api/onlineteacherv3/studio'&&req.method==='POST'){
    let input=''
    req.on('data',chunk=>input+=chunk)
    req.on('end',async()=>{
      res.setHeader('Content-Type','application/json')
      const reply=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(status===200?{ok:true,data}:{ok:false,message:data}))}
      try{
        const body=JSON.parse(input)
        if(body.expectedId!==account.id)return reply(403,'Wrong owner')
        if(body.action==='continuity')return reply(200,{rooms:liveFixture&&liveFixture.status!=='ended'?[{...liveFixture,own:true}]:[]})
        if(body.action==='materials_list')return reply(200,{materials:[...savedMaterials.values()].map(m=>({id:m.id,title:m.title,revision:m.revision,slideCount:m.slides.length,boardCount:m.boardPages.length})).reverse()})
        if(body.action==='materials_get'){const material=savedMaterials.get(body.materialId);return material?reply(200,material):reply(404,'Lesson missing')}
        if(body.action==='materials_save'){
          const previous=savedMaterials.get(body.materialId)
          if(body.revision!==(previous?.revision||0))return reply(409,'Revision conflict')
          const material={id:body.materialId,revision:body.revision+1,title:body.title,slides:body.slides,boardPages:body.boardPages}
          savedMaterials.set(material.id,material);return reply(200,material)
        }
        if(['start','wait_list','wait_decide','end'].includes(body.action))studioLifecycle.push(body.action)
        if(body.action==='start'){
          roomStarts++;if(startResult==='fail')return reply(503,'Fixture start refused')
          if(startResult==='invalid')return reply(200,{id:'local-demo',version:1})
          assert.ok(['public','unlisted'].includes(body.discoveryVisibility));liveFixture={id:realRoomId,mode:'open',teacher:true,title:body.title,discoveryVisibility:body.discoveryVisibility,version:1,status:'active',participants:[],prompt:null,presentedPromptId:null,waiting:[{studentId:realViberId,name:'Independent fixture Viber'}]};return reply(200,liveFixture)
        }
        if(body.roomId===realRoomId&&liveFixture){roomCommands.push(body.action)
          if(body.action==='get')return reply(200,liveFixture)
          if(body.action==='wait_list')return reply(200,{requests:liveFixture.waiting})
          if(body.action==='workspace_get')return reply(200,workspace)
          if(body.action==='workspace_save'){assert.equal(body.revision,workspace.revision);workspace={revision:workspace.revision+1,draft:body.draft};handoffWrites++;if(loseWorkspaceAck){loseWorkspaceAck=false;lostWorkspaceAcks++;return reply(503,'Fixture committed draft but acknowledgement lost')}return reply(200,{revision:workspace.revision})}
          if(body.action==='wait_decide'){liveFixture.waiting=[];if(body.admit)liveFixture.participants=[{studentId:realViberId,name:'Independent fixture Viber',needsHelp:true,answer:null}];return reply(200,{ok:true})}
          if(body.action==='publish_slide'||body.action==='publish_board'){
            // Exercise the real server's public projection rather than inventing a version-only acknowledgement.
            const published=await runStudioCommand(body,async(action,room,version,payload)=>{
              assert.equal(room,realRoomId);assert.equal(payload.host,true)
              if(action==='get')return liveFixture
              assert.equal(action,'publish');assert.equal(version,liveFixture.version);hostCommands.push(action)
              assert.equal(payload.answerKey,null)
              liveFixture={...liveFixture,presentedPromptId:promptId,presentationBlank:false,version:version+1,prompt:{id:promptId,kind:payload.kind,body:payload.body,revealed:false,answerKey:null}}
              return liveFixture
            })
            return reply(200,published)
          }
          if(body.action==='presentation_cue'){assert.equal(body.promptId,liveFixture.presentedPromptId);return reply(200,{mode:body.mode})}
          if(body.action==='end'){if(endResult==='fail')return reply(503,'Fixture end refused');liveFixture.status='ended';liveFixture.version++;return reply(200,{version:liveFixture.version})}
        }
        return reply(400,'Unsupported fixture action')
      }catch{return reply(400,'Invalid request')}
    })
    return
  }
  if(url.pathname==='/onlineteacherv3'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
    return res.end(html)
  }
  if(req.url==='/app.js'){res.setHeader('Content-Type','application/javascript');return res.end(js)}
  if(req.url==='/app.css'){res.setHeader('Content-Type','text/css');return res.end(css)}
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div>'+ ((req.url.startsWith('/onlineteacherv3/output')||url.pathname==='/onlineteacherv3/classroom-panel')?'':'<p>PRIVATE EDITOR</p><button id="open">Open output</button><button id="companion">Companion</button><button id="camera">Camera</button><button id="record">Record microphone</button>')+'<script src="/app.js"></script></body></html>')
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
 browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
 const ctx=await browser.newContext({viewport:{width:1100,height:720},permissions:['camera','microphone']})
 const host=await ctx.newPage(),initialErrors=[];host.on('pageerror',e=>{initialErrors.push(e.message);console.error('Creator browser runtime:',e.message)});await host.goto(origin)
 try{await host.waitForFunction(()=>!!window.tools)}catch(error){throw Error('Creator fixture did not initialize: '+initialErrors.join('; ')+'; '+(await host.locator('body').innerText()).slice(0,1000),{cause:error})}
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
 const errors=[];shell.on('pageerror',e=>{errors.push(e.message);console.error('Shared host browser runtime:',e.message)})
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
   assert.match(await shell.locator('#uRecDuration').innerText(),/00:01/)
   await shell.locator('[data-u="record-pause"]').click()
   await shell.locator('[data-u="record-resume"]').waitFor()
   const pausedDuration=await shell.locator('#uRecDuration').innerText()
   await shell.waitForTimeout(1100)
   assert.equal(await shell.locator('#uRecDuration').innerText(),pausedDuration)
   await shell.locator('[data-u="record-resume"]').click()
   await shell.locator('[data-u="record-pause"]').waitFor()
   await shell.waitForTimeout(1100)
   await shell.locator('#uRecFlag').click()
   const preview=shell.locator('#uRecPreview '+(source==='mic'?'audio':'video'))
   await preview.waitFor()
   assert.match(await preview.getAttribute('src'),/^blob:/)
   assert.equal(await shell.getByRole('button',{name:'Save recording',exact:true}).isEnabled(),true)
   await shell.evaluate(()=>{window.__v3RecordingFixtureEvents=[]})
   await shell.getByRole('button',{name:'Save recording',exact:true}).click()
   assert.match(await shell.locator('#v3RecordingSaveFrame').getAttribute('src'),/resources\/upload\?expectedOwner=.*&recording=1$/)
   assert.match(await preview.getAttribute('src'),/^blob:/,'Opening the private uploader preserves the original recording')
   const save=shell.frameLocator('#v3RecordingSaveFrame').getByRole('button',{name:'Save to library',exact:true})
   await save.waitFor()
   await shell.waitForFunction(()=>{const frame=document.getElementById('v3RecordingSaveFrame');return frame?.contentDocument?.querySelector('button[type=submit]')?.disabled===false})
   await save.click()
   await shell.locator('#v3RecordingSaveFrame').waitFor({state:'detached'})
   const events=await shell.evaluate(()=>window.__v3RecordingFixtureEvents)
   assert.deepEqual(events.map(e=>e.action),['reserve','upload','read','register'])
   assert.ok(events.every(e=>e.size>0&&e.size===events[0].size&&e.mime.startsWith(source==='mic'?'audio/':'video/')))
   assert.match(await shell.locator('#uStatus').innerText(),/Recording saved to your private library/)
   assert.match(await preview.getAttribute('src'),/^blob:/,'Confirmed save does not discard the local recording')
   const exportEvent=shell.waitForEvent('download',{timeout:12000})
   await shell.locator('[data-u="record-download"]').click()
   const download=await exportEvent
   assert.match(download.suggestedFilename(),/^VibeSchool-recording-.*\.(webm|mp4|ogg)$/)
   assert.equal(await download.failure(),null)
   const path=await download.path()
   assert.ok(path)
   assert.ok((await (await import('node:fs/promises')).stat(path)).size>0)
   await shell.locator('#uRecFlag').waitFor({state:'hidden'})
   await shell.locator('[data-u="record-discard"]').click()
   await preview.waitFor({state:'detached'})
 }
 assert.deepEqual(errors,[])
 console.log('PASS: actual approved-shell microphone and camera recording saves through the canonical upload UI and isolated owner-bound storage fixture, plus nonempty local downloads.')
 {
 savedMaterials.clear()
 const approvedContext=await browser.newContext({viewport:{width:1100,height:720}})
 const actualShell=await approvedContext.newPage()
 const actualErrors=[];actualShell.on('pageerror',e=>actualErrors.push(e.message))
 await actualShell.goto(origin+'/onlineteacherv3')
 await actualShell.locator('[data-do="universal:tools"]:visible').first().click()
 await actualShell.locator('[data-u="slides"]').click()
 await actualShell.waitForFunction(()=>!document.getElementById('app').inert)
 await actualShell.locator('#slideTitle').fill('Approved slide title')
 await actualShell.locator('#slideBody').fill('Approved audience body')
 await actualShell.locator('#teachTab').click()
 await actualShell.locator('#quickNotes').fill('PRIVATE PRESENTER NOTE')
 await actualShell.waitForFunction(()=>document.getElementById('saveText')?.textContent==='Saved to VibeSchool')
 assert.ok([...savedMaterials.values()].some(m=>m.slides[0].title==='Approved slide title'&&m.slides[0].notes==='PRIVATE PRESENTER NOTE'))
 const otherDevice=await browser.newContext({viewport:{width:1100,height:720}})
 const restored=await otherDevice.newPage()
 await restored.goto(origin+'/onlineteacherv3')
 await restored.locator('[data-do="universal:tools"]:visible').first().click()
 await restored.locator('[data-u="slides"]').click()
 await restored.waitForFunction(()=>document.getElementById('slideTitle')?.textContent==='Approved slide title')
 await restored.locator('#teachTab').click()
 assert.equal(await restored.locator('#quickNotes').inputValue(),'PRIVATE PRESENTER NOTE')
 await otherDevice.close()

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
 {
 savedMaterials.clear()
 const textContext=await browser.newContext({viewport:{width:1363,height:936}})
 const shell=await textContext.newPage()
 const errors=[];shell.on('pageerror',e=>errors.push(e.message))
 async function openBoard(){
  await shell.locator('[data-do="universal:tools"]:visible').first().click()
  await shell.locator('[data-u="board"]').click()
  await shell.waitForFunction(()=>!document.getElementById('app').inert)
  const canvas=shell.frameLocator('iframe[title="Canonical VibeCanvas editor"]')
  await canvas.getByRole('img',{name:'Editable drawing board'}).waitFor()
  return canvas
 }
 await shell.goto(origin+'/onlineteacherv3')
 let canvas=await openBoard()
 let drawing=canvas.getByRole('img',{name:'Editable drawing board'})
 const marker='Whiteboard QA check 0912',short='QA OK'
 const clickAt=async(x,y)=>{
  const point=await drawing.evaluate((svg,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()),r=svg.getBoundingClientRect();return {x:p.x-r.x,y:p.y-r.y}},[x,y])
  await drawing.click({position:point})
 }
 for(const [text,x,y] of [[marker,160,110],[short,12,20]]){
  if(text===short){await canvas.getByRole('button',{name:'Select',exact:true}).click();await clickAt(10,10)}
  await canvas.getByRole('button',{name:'Text',exact:true}).click()
  const close=canvas.getByRole('button',{name:'Close formatting toolbar',exact:true})
  if(await close.count())await close.click()
  await clickAt(x,y)
  const field=canvas.getByLabel('Edit text on canvas',{exact:true})
  await field.fill(text)
  await field.press('Control+Enter')
  await shell.waitForFunction(text=>window.__v3CanvasPublicSnapshot('draft')?.body.includes(JSON.stringify(text)),text)
 }
 const snapshot=await shell.evaluate(()=>window.__v3CanvasPublicSnapshot('draft').body)
 const doc=JSON.parse(snapshot.slice('VBOARD1:'.length))
 assert.deepEqual(doc.objects.map(o=>o.text),[marker,short])
 // Autosave may already have acknowledged this exact snapshot.
 if(![...savedMaterials.values()].some(m=>m.boardPages[0]===snapshot)){
  const ack=shell.waitForResponse(res=>res.ok()&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='materials_save'&&res.request().postDataJSON()?.boardPages?.[0]===snapshot)
  await shell.locator('#save').click()
  await ack
 }
 await shell.waitForFunction(()=>document.getElementById('saveText')?.textContent==='Saved to VibeSchool')
 const saved=[...savedMaterials.values()].find(m=>m.boardPages[0]===snapshot)
 assert.ok(saved,'Exact board snapshot acknowledged by isolated material authority')
 const read=shell.waitForResponse(res=>res.ok()&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='materials_get'&&res.request().postDataJSON()?.materialId===saved.id)
 await shell.reload()
 canvas=await openBoard();drawing=canvas.getByRole('img',{name:'Editable drawing board'})
 await read
 await shell.waitForFunction(body=>window.__v3CanvasPublicSnapshot('draft')?.body===body,snapshot)
 const assertVisible=async(index,text,multi)=>{
  const shape=drawing.locator('[data-object]').nth(index).locator('text')
  await shape.locator('[data-board-text-line]').first().waitFor()
  const result=await shape.evaluate(el=>{
   const b=el.getBBox(),clip=el.ownerSVGElement,outer=el.closest('svg[aria-label="Editable drawing board"]')
   const corners=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(el.getScreenCTM()).matrixTransform(outer.getScreenCTM().inverse()))
   return {lines:[...el.querySelectorAll('[data-board-text-line]')].map(l=>l.textContent),x:b.x,y:b.y,right:b.x+b.width,bottom:b.y+b.height,w:clip.width.baseVal.value,h:clip.height.baseVal.value,onPage:corners.every(p=>p.x>=-1&&p.x<=321&&p.y>=-1&&p.y<=221)}
  })
  assert.equal(result.lines.join(''),text)
  assert.equal(result.lines.length>1,multi)
  assert.ok(result.x>=-1&&result.y>=-1&&result.right<=result.w+1&&result.bottom<=result.h+1&&result.onPage,'Glyphs fit canonical object and board')
 }
 await assertVisible(0,marker,true);await assertVisible(1,short,false)
 assert.deepEqual(errors,[])
 await textContext.close()
 // Fresh contexts prevent local recovery from masking canonical readback.
 for(const [y,h,style,runs] of [[110,36,{size:18},undefined],[184,36,{size:18},undefined],[110,18,{font:'sans-serif'},undefined],[110,18,undefined,[[0,15,1]]]]){
  const historical={...doc,objects:doc.objects.map((o,i)=>i===0?{...o,y,h,textStyle:style,textRuns:runs}:o)}
  const historicalBody='VBOARD1:'+JSON.stringify(historical)
  const latest=savedMaterials.get(saved.id)
  savedMaterials.set(saved.id,{...latest,boardPages:[historicalBody,...latest.boardPages.slice(1)]})
  const fresh=await browser.newContext({viewport:{width:1363,height:936}})
  const historicalPage=await fresh.newPage()
  historicalPage.on('pageerror',e=>errors.push(e.message))
  const historicalRead=historicalPage.waitForResponse(res=>res.ok()&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='materials_get'&&res.request().postDataJSON()?.materialId===saved.id)
  await historicalPage.goto(origin+'/onlineteacherv3')
  await historicalPage.locator('[data-do="universal:tools"]:visible').first().click()
  await historicalPage.locator('[data-u="board"]').click()
  const historicalCanvas=historicalPage.frameLocator('iframe[title="Canonical VibeCanvas editor"]')
  drawing=historicalCanvas.getByRole('img',{name:'Editable drawing board'})
  await drawing.waitFor()
  await historicalRead
  await historicalPage.waitForFunction(body=>window.__v3CanvasPublicSnapshot('draft')?.body===body,historicalBody)
  const object=drawing.locator('[data-object]').first()
  await historicalCanvas.getByRole('button',{name:'Select',exact:true}).click()
  const hit=await object.evaluate(el=>{
   const rect=el.querySelector('rect')
   const board=el.closest('svg[aria-label="Editable drawing board"]')
   const b=board.getBoundingClientRect()
   const r=rect.getBBox()
   for(let y=3;y<r.height-2;y+=3){
    for(let x=3;x<r.width-2;x+=3){
     const p=new DOMPoint(x,y).matrixTransform(rect.getScreenCTM())
     if(document.elementFromPoint(p.x,p.y)?.closest('[data-object]')===el)
      return {x:p.x-b.x-board.clientLeft,y:p.y-b.y-board.clientTop}
    }
   }
   return null
  })
  assert.ok(hit,'Text object obstructed by canvas toolbar')
  await drawing.click({position:hit})
  const fit=historicalCanvas.getByRole('button',{name:'Fit text',exact:true})
  await fit.waitFor()
  assert.equal(await object.locator('svg').getAttribute('height'),String(h))
  assert.equal(await historicalPage.evaluate(()=>window.__v3CanvasPublicSnapshot('draft').body),historicalBody,'No implicit fit/move on reopen or selection')
  await fit.click()
  await historicalPage.waitForFunction(h=>JSON.parse(window.__v3CanvasPublicSnapshot('draft').body.slice('VBOARD1:'.length)).objects[0].h>h,h)
  const fitted=JSON.parse((await historicalPage.evaluate(()=>window.__v3CanvasPublicSnapshot('draft').body)).slice('VBOARD1:'.length))
  assert.equal(fitted.objects[0].text,marker)
  assert.equal(fitted.objects[0].id,historical.objects[0].id)
  assert.deepEqual(fitted.objects[0].textStyle,{...style,size:18},'One Fit preserves the pre-fit effective font size and other style')
  assert.deepEqual(fitted.objects[0].textRuns,runs)
  assert.equal(fitted.objects[0].x,historical.objects[0].x)
  assert.equal(fitted.objects[0].y,Math.min(y,220-fitted.objects[0].h))
  assert.deepEqual(fitted.objects[1],historical.objects[1])
  await assertVisible(0,marker,true)
  const fittedBody=await historicalPage.evaluate(()=>window.__v3CanvasPublicSnapshot('draft').body)
  const saveExact=async body=>{
   if(savedMaterials.get(saved.id)?.boardPages[0]!==body){
    const ack=historicalPage.waitForResponse(res=>res.ok()&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='materials_save'&&res.request().postDataJSON()?.materialId===saved.id&&res.request().postDataJSON()?.boardPages?.[0]===body)
    await historicalPage.locator('#save').click()
    await ack
   }
   await historicalPage.waitForFunction(()=>document.getElementById('saveText')?.textContent==='Saved to VibeSchool')
   assert.equal(savedMaterials.get(saved.id).boardPages[0],body)
  }
  await saveExact(fittedBody)
  await historicalCanvas.getByRole('button',{name:'Undo',exact:true}).click()
  await historicalPage.waitForFunction(body=>window.__v3CanvasPublicSnapshot('draft')?.body===body,historicalBody)
  await saveExact(historicalBody)
  await fresh.close()
 }
 assert.deepEqual(errors,[])
 console.log('PASS: original owner Studio iframe whiteboard text, acknowledged material save/reload and historical-box fit/undo.')
 }
 {
 savedMaterials.clear()
 const ctx=await browser.newContext({viewport:{width:1400,height:900}})
 const shell=await ctx.newPage()
 const errors=[];shell.on('pageerror',e=>errors.push(e.message))
 await shell.goto(origin+'/onlineteacherv3')
 await shell.locator('[data-do="universal:tools"]:visible').first().click()
 await shell.locator('[data-u="slides"]').click()
 await shell.waitForFunction(()=>!document.getElementById('app').inert)
 await shell.locator('#slideTitle').fill('Canonical rich lesson')
 await shell.locator('#slideBody').fill('Canonical selected text')
 await shell.locator('[data-mode="Canvas"]').click()
 await shell.locator('[data-tool="Ruler"]').click()
 const frame=shell.frameLocator('iframe[title="Canonical VibeCanvas editor"]')
 await frame.getByRole('img',{name:'Editable drawing board'}).waitFor()
 await frame.getByLabel('Teaching diagram',{exact:true}).selectOption('ruler')
 await frame.getByRole('button',{name:'Insert diagram',exact:true}).click()
 await shell.waitForFunction(()=>{const s=window.__v3CanvasPublicSnapshot('draft');return s?.ownerBoard?.includes('ruler')})
 await frame.getByRole('button',{name:'Media',exact:true}).click()
 await frame.locator('input[type=file]').setInputFiles({name:'prepared.png',mimeType:'image/png',buffer:Buffer.from(preparedPng,'base64')})
 await shell.waitForFunction(()=>window.__v3CanvasPublicSnapshot('draft')?.ownerBoard?.includes('preparedImage'))
 assert.deepEqual(await frame.locator('body').evaluate(()=>window.__v3ResourceFixtureEvents),['reserve','read','register'],'Prepared image requires quota acknowledgement, owner-bound readback and metadata registration')
 await frame.getByLabel('Slide title',{exact:true}).fill('Canonical audience slide')
 await shell.locator('#roleSwitch').click()
 await shell.locator('[data-do="universal:tools"]:visible').first().click()
 await shell.locator('[data-u="broadcast"]').click()
 await shell.locator('[data-u="output-show"]').click()
 const opened=shell.waitForEvent('popup')
 await shell.locator('[data-u="output-open"]').click()
 const out=await opened
 await out.getByText('Canonical audience slide',{exact:true}).waitFor()
 await out.getByText('Canonical selected text',{exact:true}).waitFor()
 await out.waitForFunction(()=>{const img=document.querySelector('img[alt="Prepared photo"]');return img?.complete&&img.naturalWidth>0})
 await shell.locator('[data-u="tools"]').click()
 await shell.locator('[data-u="slides"]').click()
 await frame.getByLabel('Slide title',{exact:true}).fill('PRIVATE CANONICAL DRAFT')
 await out.getByText('Canonical audience slide',{exact:true}).waitFor()
 assert.equal(await out.getByText('PRIVATE CANONICAL DRAFT').count(),0)
 await shell.locator('#roleSwitch').click()
 await shell.locator('[data-do="universal:tools"]:visible').first().click()
 await shell.locator('[data-u="board"]').click()
 await frame.getByRole('img',{name:'Editable drawing board'}).waitFor()
 await frame.getByRole('button',{name:'Instruments',exact:true}).click()
 await frame.getByLabel('Teaching diagram',{exact:true}).selectOption('protractor')
 await frame.getByRole('button',{name:'Insert diagram',exact:true}).click()
 await shell.waitForFunction(()=>{const s=window.__v3CanvasPublicSnapshot('draft');return s?.kind==='board'&&s.body.includes('protractor')})
 await shell.locator('#roleSwitch').click()
 await shell.locator('[data-do="universal:tools"]:visible').first().click()
 await shell.locator('[data-u="broadcast"]').click()
 await shell.locator('[data-u="output-show"]').click()
 await out.getByRole('img',{name:'Shared board page 1 of 1'}).waitFor()
 assert.equal(await out.getByText('PRIVATE CANONICAL DRAFT').count(),0)
 await shell.locator('[data-u="output-hide"]').click()
 await out.getByRole('img',{name:'Shared board page 1 of 1'}).waitFor({state:'hidden'})
 assert.deepEqual(errors,[])
 console.log('PASS: approved UI -> canonical editor -> rich slide, instruments, prepared image, draft isolation, whiteboard and hide -> actual audience.')
 await ctx.close()
 }
 {
  const ctx=await browser.newContext({viewport:{width:1366,height:900}})
  const shell=await ctx.newPage()
  let newPages=0
  ctx.on('page',()=>{newPages++})
  await shell.goto(origin+'/onlineteacherv3')
  for(const width of [1366,390,320]){
    await shell.setViewportSize({width,height:780})
    await shell.evaluate(()=>document.querySelector('[data-do="join-code"]')?.click())
    const panel=shell.frameLocator('#v3JoinPanel')
    await panel.getByRole('heading',{name:'Join Class'}).waitFor()
    await panel.getByRole('heading',{name:'Live fixture class'}).waitFor()
    await panel.getByRole('heading',{name:'Upcoming fixture class'}).waitFor()
    if(process.env.V3_POPUP_SCREENSHOTS)await shell.locator('#dialog').screenshot({path:`${process.env.V3_POPUP_SCREENSHOTS}/join-${width}.png`})
    await panel.getByRole('button',{name:'Search classes'}).click()
    await panel.getByRole('textbox',{name:'Search teacher or class'}).fill('Fixture')
    await panel.getByRole('button',{name:'Close secondary panel'}).click()
    await panel.getByRole('button',{name:'Enter invitation link'}).click()
    await panel.getByRole('textbox',{name:'Class link or room ID'}).fill('invalid')
    await panel.getByRole('button',{name:'Join Class',exact:true}).click()
    await panel.getByRole('alert').filter({hasText:'Enter a valid VibeSchool classroom link'}).waitFor()
    await panel.getByRole('button',{name:'Check admission'}).click()
    await panel.getByRole('heading',{name:'Waiting for teacher fixture'}).waitFor()
    assert.equal(new URL(shell.url()).pathname,'/onlineteacherv3')
    assert.equal(await shell.locator('#dialog').evaluate(el=>el.getBoundingClientRect().width<=innerWidth),true)
    await shell.locator('#closeModal').click()
    await shell.locator('#v3JoinPanel').waitFor({state:'detached'})
  }
  assert.equal(newPages,0)
  await ctx.close()
 }
 {
  savedMaterials.clear();liveFixture=null;workspace={revision:0};handoffWrites=0;hostCommands=[];roomStarts=0;roomCommands=[];nativeActions=[];studioLifecycle=[];startResult='fail';endResult='fail'
  const ctx=await browser.newContext({viewport:{width:1400,height:900}}),shell=await ctx.newPage(),errors=[]
  shell.on('pageerror',e=>errors.push(e.message))
  await shell.goto(origin+'/onlineteacherv3')
  await shell.locator('[data-do="universal:tools"]:visible').first().click()
  await shell.locator('[data-u="slides"]').click()
  await shell.waitForFunction(()=>!document.getElementById('app').inert)
  await shell.locator('#slideTitle').fill('A real classroom fixture')
  await shell.locator('#prepare').click()
  const start=shell.locator('#startDemo')
  assert.match(await start.innerText(),/Go Live/)
  assert.equal(await shell.locator('#modalTitle').textContent(),'Go Live')
  assert.equal(await shell.getByRole('switch',{name:'Microphone'}).isChecked(),false)
  for(const width of [320,390,1400]){
    await shell.setViewportSize({width,height:900})
    assert.equal(await shell.locator('#dialog').evaluate(el=>el.getBoundingClientRect().width<=innerWidth),true)
  }
  await shell.getByRole('switch',{name:'Microphone'}).check()
  if(process.env.V3_POPUP_SCREENSHOTS)await shell.locator('#dialog').screenshot({path:`${process.env.V3_POPUP_SCREENSHOTS}/go-live.png`})
  assert.equal(await shell.locator('#roomVisibility').inputValue(),'')
  assert.equal(await shell.locator('#roleSwitch').isVisible(),false)
  await start.click()
  await shell.waitForFunction(()=>document.getElementById('toast').textContent.includes('Choose Public or Unlisted'))
  assert.equal(roomStarts,0)
  await shell.locator('#roomVisibility').selectOption('public')
  await start.click()
  await shell.waitForFunction(()=>document.getElementById('toast').textContent.includes('Fixture start refused'))
  assert.equal(await shell.locator('#modeChip').innerText(),'Preparation')
  startResult='invalid';await start.click()
  await shell.waitForFunction(()=>document.getElementById('toast').textContent.includes('not acknowledged'))
  assert.equal(await shell.locator('#modeChip').innerText(),'Preparation')
  await shell.getByRole('alert').filter({hasText:'VibeClass start was not acknowledged'}).waitFor()
  let releaseHandoff
  const pendingHandoff=new Promise(resolve=>{releaseHandoff=resolve})
  await shell.route('**/api/onlineteacherv3/studio',async route=>{
    const request=route.request()
    if(request.method()==='POST'&&request.postDataJSON()?.action==='workspace_get')await pendingHandoff
    await route.continue()
  })
  startResult='ok';await start.click()
  await shell.waitForFunction(()=>document.getElementById('startDemo')?.textContent.includes('Entering classroom'))
  assert.equal(await shell.locator('#v3InlineAudio').count(),0,'No microphone before draft ACK')
  assert.equal(await shell.locator('#app[data-v3-studio-live="original"]').count(),0,'No live activation before draft ACK')
  assert.equal(await shell.locator('#modeChip').innerText(),'Preparation')
  assert.equal(handoffWrites,0)
  await shell.evaluate(()=>{window.__fixtureOriginalStudio=document.getElementById('app')})
  loseWorkspaceAck=true
  releaseHandoff()
  await shell.waitForURL('**/onlineteacherv3?resumeRoom='+realRoomId)
  const host=shell.locator('#app[data-v3-studio-live="original"][data-v3-session-role="teacher"][data-v3-room-id="'+realRoomId+'"][data-v3-account-id="'+account.id+'"]')
  await host.waitFor()
  assert.equal(await shell.evaluate(()=>window.__fixtureOriginalStudio===document.getElementById('app')),true)
  assert.equal(await host.getAttribute('data-v3-classroom-workspace'),'true')
  assert.equal(await host.locator('#stage').count(),1)
  assert.equal(await host.locator('#slide').count(),1)
  assert.equal(await shell.locator('#product[data-v3-room-id]').count(),0,'No second classroom workspace')
  // Actual authorized audio monitor and canonical voice region, with mesh
  // transport disabled for this isolated browser fixture.
  const audioPanel=host.locator('#v3InlineAudio')
  await audioPanel.waitFor()
  const audioFrame=audioPanel.frameLocator('iframe[title="Classroom microphone"]')
  await audioFrame.getByRole('region',{name:'Classroom audio',exact:true}).waitFor()
  assert.equal(await audioFrame.getByRole('region',{name:'Classroom audio',exact:true}).count(),1)
  assert.equal(await audioPanel.locator('iframe').count(),1)
  assert.equal(await shell.locator('#v3InlineAudio').count(),1)
  await shell.evaluate(()=>{window.__fixtureAudioFrame=document.querySelector('#v3InlineAudio iframe')})
  await audioPanel.getByRole('button',{name:'Hide microphone controls'}).click()
  await audioPanel.waitFor({state:'hidden'})
  assert.equal(ctx.pages().length,1)
  assert.equal(handoffWrites,1,'Exactly one committed shell room draft despite lost ACK')
  assert.equal(lostWorkspaceAcks,1,'Actual HTTP response loses the first committed draft acknowledgement')
  assert.equal(roomCommands.filter(action=>action==='workspace_get').length,2,'Initial read plus scoped recovery read')
  assert.ok(workspace.draft.slides.some(s=>s.title==='A real classroom fixture'),'Prepared slide survives handoff')
  assert.equal(roomStarts,3)
  assert.equal(liveFixture.discoveryVisibility,'public')
  await host.locator('#liveInvite').click()
  assert.equal(await shell.locator('#v3InviteUrl').inputValue(),origin+'/vibeclass/join?room='+realRoomId)
  await shell.locator('#closeModal').click()
  await host.locator('#livePeople').click()
  const panel=shell.frameLocator('#v3HostHeatmap').getByRole('main',{name:'Classroom participants',exact:true})
  await panel.getByRole('button',{name:/^Waiting/}).click()
  await panel.getByRole('button',{name:'Admit',exact:true}).click()
  await panel.getByText('No pending requests.',{exact:true}).waitFor()
  assert.ok(nativeActions.includes('wait_decide'))
  assert.ok(roomCommands.includes('wait_decide'))
  assert.equal(liveFixture.waiting.length,0)
  await panel.getByRole('button',{name:/^Vibers/}).click()
  await panel.getByText('Hand raised',{exact:true}).waitFor()
  await panel.getByRole('button',{name:'Heatmap',exact:true}).click()
  await panel.getByRole('button',{name:/^Independent fixture Viber,/}).waitFor()
  await shell.locator('#closeModal').click()
  await shell.locator('#v3HostHeatmap').waitFor({state:'detached'})
  await host.locator('#liveDraft').click()
  await host.locator('#slideTitle').waitFor()
  assert.equal(await host.locator('#slideTitle').innerText(),'A real classroom fixture')
  const beforePreview=hostCommands.filter(action=>action==='publish').length
  const beforePrompt=liveFixture.prompt
  await host.locator('#livePreview').click()
  const preview=host.locator('#programStage')
  await preview.waitFor()
  await preview.getByText('Private preview',{exact:false}).waitFor()
  await preview.getByText('A real classroom fixture',{exact:true}).waitFor()
  assert.equal(hostCommands.filter(action=>action==='publish').length,beforePreview,'Private preview must not publish')
  assert.equal(liveFixture.prompt,beforePrompt,'Private preview must not change the public prompt')
  await host.locator('#livePresent').click()
  await host.locator('#programStage').getByText('Viber program',{exact:false}).waitFor()
  assert.ok(hostCommands.includes('publish'))
  assert.equal(liveFixture.prompt.id,liveFixture.presentedPromptId)
  assert.equal(liveFixture.prompt.kind,'teach')
  assert.ok(decodeSlide(liveFixture.prompt.body),'canonical public slide must be acknowledged')
  assert.equal(decodeSlide(liveFixture.prompt.body).notes,undefined)
  // Exercise the original Studio controls with a canonical rich second slide.
  await host.locator('#liveDraft').click()
  await host.locator('#add').click()
  await host.locator('#slideTitle').fill('Second canonical live slide')
  await host.locator('#slideBody').fill('Second slide public content')
  await host.locator('[data-mode="Canvas"]').click()
  await shell.locator('[data-tool="Ruler"]').click()
  const liveCanvas=shell.frameLocator('iframe[title="Canonical VibeCanvas editor"]')
  await liveCanvas.getByRole('img',{name:'Editable drawing board'}).waitFor()
  await liveCanvas.getByLabel('Teaching diagram',{exact:true}).selectOption('ruler')
  await liveCanvas.getByRole('button',{name:'Insert diagram',exact:true}).click()
  await shell.waitForFunction(()=>window.__v3CanvasPublicSnapshot('draft')?.ownerBoard?.includes('ruler'))
  const priorPublished=liveFixture.prompt.body
  await host.locator('#livePreview').click()
  await host.locator('#programStage').getByText('Private preview',{exact:false}).waitFor()
  assert.equal(liveFixture.prompt.body,priorPublished,'Preview does not mutate the live program')
  const secondPublication=shell.waitForResponse(response=>response.ok()&&new URL(response.url()).pathname==='/api/onlineteacherv3/studio'&&response.request().method()==='POST'&&response.request().postDataJSON()?.action==='publish_slide')
  await host.locator('#livePresent').click()
  await secondPublication
  await host.locator('#programStage').getByText('Viber program',{exact:false}).waitFor()
  assert.equal(decodeSlide(liveFixture.prompt.body)?.title,'Second canonical live slide')
  assert.notEqual(liveFixture.prompt.body,priorPublished)
  assert.equal(decodeSlide(liveFixture.prompt.body)?.notes,undefined)
  const pointer=host.locator('#tools [data-session-tool="Pointer"]')
  await pointer.click()
  // The canonical cue command is asynchronous; require the acknowledged UI state.
  await host.locator('#tools [data-session-tool="Pointer"][aria-pressed="true"]').waitFor({state:'visible'})
  assert.equal(await pointer.getAttribute('aria-pressed'),'true')
  // Actual original Studio whiteboard Preview and explicit Share board.
  await host.locator('#liveDraft').click()
  await host.locator('#slideTab').click()
  await host.locator('#lBoard').click()
  await liveCanvas.getByRole('img',{name:'Editable drawing board'}).waitFor()
  await liveCanvas.getByRole('button',{name:'Instruments',exact:true}).click()
  await liveCanvas.getByLabel('Teaching diagram',{exact:true}).selectOption('protractor')
  await liveCanvas.getByRole('button',{name:'Insert diagram',exact:true}).click()
  await shell.waitForFunction(()=>window.__v3CanvasPublicSnapshot('draft')?.kind==='board'&&window.__v3CanvasPublicSnapshot('draft')?.body.includes('protractor'))
  const beforeBoard=liveFixture.prompt.body
  await host.locator('#livePreview').click()
  await host.locator('#programStage').getByText('Private preview',{exact:false}).waitFor()
  assert.equal(liveFixture.prompt.body,beforeBoard,'Private board preview must not publish')
  const boardPublication=shell.waitForResponse(response=>response.ok()&&new URL(response.url()).pathname==='/api/onlineteacherv3/studio'&&response.request().method()==='POST'&&response.request().postDataJSON()?.action==='publish_board')
  await host.locator('#livePresent').click()
  const boardResponse=await boardPublication
  const boardWire=await boardResponse.json()
  assert.ok(boardWire.ok)
  assert.equal(boardWire.data.prompt.kind,'board')
  assert.equal(boardWire.data.presentedPromptId,boardWire.data.prompt.id)
  assert.equal(boardWire.data.prompt.body,boardResponse.request().postDataJSON().board)
  assert.equal(liveFixture.prompt.body,boardWire.data.prompt.body)
  assert.ok(liveFixture.prompt.body.includes('protractor'))
  assert.notEqual(liveFixture.prompt.body,beforeBoard)
  // Board publication intentionally preserves the current view. Explicitly
  // open the shared program instead of requiring an automatic view change.
  await shell.waitForFunction(()=>document.getElementById('toast').textContent.includes('Whiteboard presented to Vibers'))
  await host.locator('#liveProgram').click()
  await host.locator('#programStage').getByText('Viber program',{exact:false}).waitFor()
  // Browse and public return preserve the same room and original DOM.
  await host.getByRole('button',{name:'Browse VibeSchool',exact:true}).click()
  await shell.locator('[data-v3-continuity]').waitFor({state:'visible'})
  assert.equal(new URL(shell.url()).pathname,'/onlineteacherv3')
  assert.equal(new URL(shell.url()).searchParams.get('resumeRoom'),realRoomId)
  const currentRoomLink=shell.locator('[data-v3-continuity] button')
  await currentRoomLink.filter({hasText:'LIVE · Return to class'}).waitFor()
  liveFixture.status='paused'
  await currentRoomLink.filter({hasText:'Paused · Return to class'}).waitFor()
  assert.equal(await currentRoomLink.filter({hasText:'LIVE · Return to class'}).count(),0)
  assert.equal(roomStarts,3,'paused status must not create another room')
  liveFixture.status='active'
  await currentRoomLink.filter({hasText:'LIVE · Return to class'}).click()
  await shell.waitForURL('**/onlineteacherv3?resumeRoom='+realRoomId)
  await host.waitFor()
  assert.equal(await shell.evaluate(()=>window.__fixtureOriginalStudio===document.getElementById('app')),true)
  assert.equal(roomStarts,3,'return must not create a second room')
  assert.equal(await audioPanel.locator('iframe').count(),1)
  assert.equal(await shell.evaluate(()=>window.__fixtureAudioFrame===document.querySelector('#v3InlineAudio iframe')),true,'Returning must retain the same audio iframe')
  // The microphone panel was deliberately hidden before browsing. Reopen it
  // through the authorized original Studio control before querying visible roles.
  await host.getByRole('button',{name:'Open VibeClass microphone controls',exact:true}).click()
  await audioPanel.waitFor({state:'visible'})
  await audioFrame.getByRole('region',{name:'Classroom audio',exact:true}).waitFor({state:'visible'})
  assert.equal(await audioFrame.getByRole('region',{name:'Classroom audio',exact:true}).count(),1)
  assert.equal(await audioPanel.locator('iframe').count(),1,'Reopening must not duplicate audio mounts')
  assert.equal(await shell.evaluate(()=>window.__fixtureAudioFrame===document.querySelector('#v3InlineAudio iframe')),true,'Reopening must preserve the existing audio iframe')
  await audioPanel.getByRole('button',{name:'Hide microphone controls'}).click()
  await host.locator('#liveProgram').click()
  await host.locator('#programStage').getByText('Viber program',{exact:false}).waitFor()
  for(const width of [320,360,390,412]){
    await shell.setViewportSize({width,height:844})
    assert.ok(await shell.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'portrait document must not overflow at '+width)
  }
  await shell.setViewportSize({width:1400,height:900})
  await host.locator('#endClass').click()
  const confirm=shell.locator('#confirmEnd')
  const refused=shell.waitForResponse(response=>new URL(response.url()).pathname==='/api/onlineteacherv3/classroom'&&response.request().method()==='POST'&&response.request().postDataJSON()?.action==='end')
  await confirm.click()
  const refusal=await refused
  assert.equal(refusal.status(),503)
  assert.equal((await refusal.json()).message,'Fixture end refused')
  await shell.waitForFunction(()=>document.getElementById('toast').textContent.includes('Class was not ended on the server'))
  assert.equal(liveFixture.status,'active')
  assert.ok(await confirm.isVisible())
  endResult='ok';await confirm.click()
  await shell.locator('#summaryScreen').getByText('Class ended',{exact:true}).waitFor()
  assert.equal(await shell.locator('#v3InlineAudio').count(),0,'Ended classroom removes the audio mount')
  assert.equal(liveFixture.status,'ended');assert.deepEqual(errors,[])
  assert.equal(nativeActions.filter(a=>a==='start').length,3)
  for(const action of ['get','wait_list','wait_decide','end'])assert.ok(nativeActions.includes(action),'canonical native host lifecycle '+action)
  assert.ok(hostCommands.includes('publish'),'canonical publish command')
  assert.ok(roomCommands.includes('publish_slide'),'canonical Studio public projection')
  assert.equal(nativeActions.filter(action=>action==='end').length,2,'One refused end, one successful end')
  assert.deepEqual(studioLifecycle,[],'no duplicate Studio lifecycle mutation')
  await ctx.close()
  console.log('PASS: composed V3 shell Go Live, failed/invalid start, real room invite and admission, canonical presentation and pointer, failed end and acknowledged end (disposable HTTP fixture).')
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
