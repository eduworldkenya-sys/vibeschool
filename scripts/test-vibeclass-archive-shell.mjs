import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
import {runStudioCommand,StudioCommandError} from '../lib/onlineteacherv3/studio-commands.ts'
import {handleClassroomRequest,classroomRpcError} from '../lib/onlineteacherv3/classroom-commands.ts'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
const require=createRequire(import.meta.url)
const {chromium}=require('/tmp/archive-browser/node_modules/playwright')
const {build}=require('/tmp/archive-browser/node_modules/esbuild')
const {db,rpc,teacher,solo,id}=await createLiveFixture({learning:true,publicStudio:true})
let browser,server
try{
 await db.exec("alter table storage.buckets add primary key(id); alter table storage.objects add column metadata jsonb; alter table storage.objects enable row level security;")
 for(const name of ['20261121073938_live_private_session_assets.sql','20261125000100_live_slide_study.sql','20261129194203_live_classroom_viber_evidence.sql','20261129200004_live_classroom_viber_presence.sql'])
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
 // This browser fixture exercises the actual classroom command, not the public
 // Discovery projection or scheduling service. Install the exact committed
 // visibility column and command patch before archive migrations, matching the
 // live Go Live acknowledgement contract without inventing response fields.
 const visibilitySql=readFileSync(new URL('../supabase/migrations/20261203130814_v3_classroom_discovery_visibility.sql',import.meta.url),'utf8')
 const visibilityBoundary=visibilitySql.indexOf('-- Only explicitly published open, active, non-expired rooms.')
 assert.ok(visibilityBoundary>0&&visibilitySql.slice(0,visibilityBoundary).includes('end $patch$;'))
 await db.exec(visibilitySql.slice(0,visibilityBoundary)+'\ncommit;')
 await db.exec(readFileSync(new URL('../supabase/migrations/20261203172500_v3_classroom_continuity.sql',import.meta.url),'utf8'))
 const legacy=await rpc(teacher,'start',null,null,{mode:'open',title:'Legacy archive'},null)
 assert.equal(legacy.discoveryVisibility,'unlisted','Canonical command must acknowledge unlisted visibility')
 await rpc(teacher,'end',legacy.id,legacy.version,{host:true},null)
 await db.query("update vibe_live.sessions set created_at=created_at-interval '1 minute' where id=$1",[legacy.id])
 for(const name of ['20261202193200_vibeclass_session_archive.sql','20261202195000_vibeclass_archive_attendance_delivery.sql'])
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
 const bundle=await build({
   stdin:{loader:'tsx',resolveDir:process.cwd(),contents:"import React from 'react';import {createRoot} from 'react-dom/client';import {NativeHostedClassroom} from './components/live-classroom/LiveClassroom';createRoot(document.getElementById('root')).render(<NativeHostedClassroom room={new URLSearchParams(location.search).get('hostRoom')} expectedId="+JSON.stringify(teacher)+" username='teacherfixture'/>);"},
   bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',
   define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED':'"false"','process.env.NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED':'"false"','process.env':JSON.stringify({NODE_ENV:'production',NEXT_PUBLIC_VIBE_LIVE_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED:'false',NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED:'false'})},
   plugins:[{name:'archive-authority-fixture',setup(b){
     b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},a=>({path:a.path,namespace:'fixture'}))
     b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'jsx',resolveDir:process.cwd(),contents:a.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>}":
       "const owner="+JSON.stringify(teacher)+";export const supabase={auth:{getUser:async()=>({data:{user:{id:owner}},error:null}),getSession:async()=>({data:{session:{user:{id:owner}}},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},rpc:async(name,params)=>fetch('/fixture-host-rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,params})}).then(r=>r.json())};export const getSupabaseClient=()=>supabase;"}))
   }}]
 })
 const assets=new Map(bundle.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
 const account={id:teacher,name:'Teacher Fixture',email:'teacher@example.test',handle:'@teacherfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
 const bound=bindV3CreatorShell(readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8'))
 const html=bound.replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
 const hashes=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'")
 // Match the production API's typed authorization boundary; continuity may
 // ignore a denied learner-side list, but must propagate every other failure.
 const invoke=async(action,room,version,payload)=>{
   try{return await rpc(teacher,action,room,version,payload,null)}
   catch(error){
     if(error.code==='42501')throw new StudioCommandError('Classroom access denied.',403)
     throw error
   }
 }
 const continuity=await runStudioCommand({action:'continuity'},invoke)
 assert.deepEqual(continuity.rooms,[],'No active owned or joined classroom before Go Live')
 async function study(who,action,assignment,payload={}){
   await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+who+"',false)")
   try{return (await db.query('select public.vibe_live_study_command($1,null,$2,$3::jsonb) as out',[action,assignment,JSON.stringify(payload)])).rows[0].out}
   finally{await db.exec('reset role')}
 }
 const studyTransport=(action,assignment,payload)=>study(teacher,action,assignment,payload)
 let roomId
 const calls=[],nativeCalls=[],hostCalls=[]
 let rpcQueue=Promise.resolve()
 const queued=fn=>{const job=rpcQueue.then(fn);rpcQueue=job.then(()=>undefined,()=>undefined);return job}
 server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1')
   if(assets.has(url.pathname)){res.writeHead(200,{'Content-Type':url.pathname.endsWith('.js')?'text/javascript':'text/css'});return res.end(assets.get(url.pathname))}
   if(url.pathname==='/onlineteacherv3/studio'&&req.method==='GET'){
     const requested=url.searchParams.get('hostRoom')
     const state=await runStudioCommand({action:'get',roomId:requested},invoke).catch(()=>null)
     if(requested!==roomId||state?.teacher!==true||state?.mode!=='open'||!['active','paused'].includes(state.status)){res.writeHead(403);return res.end('Classroom access unavailable')}
     res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body style="margin:0"><div id="root"></div><script src="/app.js"></script></body></html>')
   }
   if(url.pathname==='/fixture-host-rpc'&&req.method==='POST'){
     let raw='';for await(const chunk of req)raw+=chunk
     const {name,params:p}=JSON.parse(raw)
     const job=rpcQueue.then(async()=>{
       if(name!=='vibe_live_command')throw Error('Unsupported fixture RPC '+name)
       if(p.p_payload?.host!==true||p.p_session_id!==null&&p.p_session_id!==roomId)throw Error('Wrong host room')
       hostCalls.push(p.p_action)
       return rpc(teacher,p.p_action,p.p_session_id,p.p_version,p.p_payload,p.p_class_id)
     })
     rpcQueue=job.then(()=>undefined,()=>undefined)
     res.setHeader('Content-Type','application/json')
     try{return res.end(JSON.stringify({data:await job,error:null}))}catch(error){return res.end(JSON.stringify({data:null,error:{code:error.code,message:error.message}}))}
   }
   if(url.pathname==='/onlineteacherv3'){
     res.setHeader('Content-Type','text/html; charset=utf-8')
     res.setHeader('Content-Security-Policy',"default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
     return res.end(html)
   }
   if(req.url==='/api/onlineteacherv3/classroom'&&req.method==='POST'){
     let raw='';for await(const chunk of req)raw+=chunk
     const body=JSON.parse(raw);nativeCalls.push(body.action)
     const origin='http://127.0.0.1:'+server.address().port
     const nativeInvoke=async(action,room,version,payload)=>{
       try{return await rpc(teacher,action,room,version,payload,null)}
       catch(error){throw classroomRpcError(error)}
     }
     const response=await queued(()=>handleClassroomRequest(new Request(origin+req.url,{method:'POST',headers:{origin:req.headers.origin||'','content-type':req.headers['content-type']||''},body:raw}),origin,true,async()=>({accountId:teacher,personId:teacher,username:'teacherfixture',invoke:nativeInvoke})))
     const result=await response.json()
     if(result.ok&&body.action==='start'){
       roomId=result.data.roomId
       const actual=await queued(()=>runStudioCommand({action:'get',roomId},invoke))
       assert.equal(actual.discoveryVisibility,body.discoveryVisibility,'Canonical owner read must acknowledge requested visibility')
     }
     res.statusCode=response.status
     res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(result))
   }
   if(req.url==='/api/onlineteacherv3/studio'&&req.method==='POST'){
     try{
       let raw='';for await(const chunk of req)raw+=chunk
       const body=JSON.parse(raw);assert.equal(body.expectedId,teacher);calls.push(body.action)
       const data=await queued(()=>runStudioCommand(body,invoke,studyTransport))
       assert.ok(!['start','end','wait_list','wait_decide'].includes(body.action),'Host lifecycle must not fall back to Studio transport')
       res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true,data}))
     }catch(e){console.error('Fixture request rejected:',e.message);res.statusCode=e.status||400;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:false,message:e.message}))}
   }
   res.statusCode=404;res.end('{}')
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 browser=await chromium.launch({args:['--no-sandbox']})
 const ctx=await browser.newContext({viewport:{width:1100,height:720}})
 const page=await ctx.newPage(),errors=[]
 page.setDefaultTimeout(12000);page.on('pageerror',e=>{errors.push(e.message);console.error('Archive host browser runtime:',e.message)})
 await page.goto(origin+'/onlineteacherv3')
 await page.locator('[data-do="start"]:visible').first().click()
 await page.locator('#readyName').fill('Real archive fixture')
 await page.locator('#roomVisibility').selectOption('unlisted')
 const startAck=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/onlineteacherv3/classroom'&&response.request().method()==='POST'&&response.request().postDataJSON()?.action==='start')
 await page.locator('#startDemo').click()
 const acknowledged=await startAck
 assert.equal(acknowledged.status(),200)
 // The fixture sets roomId only after the actual native SQL start returns.
 // Read the serialized response before interpolating the expected URL.
 const started=(await acknowledged.json()).data
 assert.match(started.roomId,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
 assert.equal(started.roomId,roomId)
 try{await page.waitForURL('**/onlineteacherv3?resumeRoom='+started.roomId)}
 catch(error){throw new Error('Archive start did not reach shared classroom; commands='+calls.join(',')+'; page errors='+errors.join('; ')+'; dialog='+await page.locator('#modalBody').innerText().catch(()=>''),{cause:error})}
 const host=page.locator('#app[data-v3-studio-live="original"][data-v3-session-role="teacher"][data-v3-room-id="'+roomId+'"][data-v3-account-id="'+teacher+'"]')
 try{await host.waitFor()}catch(error){throw Error('Shared archive host not mounted: '+errors.join('; ')+'; '+(await page.locator('body').innerText()).slice(0,1500),{cause:error})}
 assert.equal(await host.getAttribute('data-v3-classroom-workspace'),'true')
 assert.equal(await page.locator('#product[data-v3-room-id]').count(),0,'Original Studio is the sole live workspace')
 assert.equal(await host.locator('#livePresent').count(),1)
 assert.equal(calls.filter(action=>action==='workspace_save').length,1,'One acknowledged preparation handoff')
 // Suspend browser polling while the fixture adds the real admitted participant
 // and published slide. Serialize the fixture SQL role before resuming.
 const blockRpc=route=>route.abort()
 for(const pattern of ['**/fixture-host-rpc','**/api/onlineteacherv3/classroom','**/api/onlineteacherv3/studio'])await page.route(pattern,blockRpc)
 await rpcQueue
 await rpc(solo,'wait_request',roomId,null,{},null)
 await rpc(teacher,'wait_decide',roomId,null,{host:true,studentId:id(33),admit:true},null)
 await rpc(solo,'join',roomId,null,{presenceDeviceId:id(901)},null)
 const current=await runStudioCommand({action:'get',roomId},invoke)
 await runStudioCommand({action:'publish_slide',roomId,version:current.version,requestId:id(910),number:1,total:1,slide:{title:'Recorded slide',body:'One half'}},invoke)
 for(const pattern of ['**/fixture-host-rpc','**/api/onlineteacherv3/classroom','**/api/onlineteacherv3/studio'])await page.unroute(pattern,blockRpc)
 // Reenter from the public route after the fixture's SQL changes.
 await page.reload()
 await host.waitFor()
 await host.locator('#endClass').click()
 await page.locator('#confirmEnd').click()
 await page.locator('#summaryScreen').getByText('Class ended',{exact:true}).waitFor()
 await page.locator('#summaryScreen').getByText('Saved classroom evidence',{exact:false}).waitFor()
 await page.locator('#summaryScreen').getByRole('button',{name:'Back to VibeStudio',exact:true}).click()
 await page.locator('#roleSwitch').click()
 await page.waitForURL('**/onlineteacherv3')
 await page.locator('[data-do="start"]:visible').first().click()
 await page.getByRole('button',{name:'Past classes',exact:true}).click()
 await page.locator('#archiveSearch').fill('Real archive fixture')
 await page.locator('#archiveSearchButton').click()
 await page.locator('#archiveRows').getByRole('button',{name:/Real archive fixture/}).click()
 await page.locator('#summaryScreen').waitFor({state:'visible'})
 await page.locator('#summaryScreen').getByText('Saved classroom evidence',{exact:false}).waitFor()
 assert.match(await page.locator('#summaryScreen').innerText(),/Vibers recorded\s+1/)
 assert.match(await page.locator('#summaryScreen').innerText(),/Slides presented\s+1/)
 assert.doesNotMatch(await page.locator('#summaryScreen').innerText(),/prototype|local demo|sample waiting/i)
 await page.locator('#summaryScreen [data-summary="Delivery"]').click()
 await page.locator('#summaryScreen').getByText('Slide presented',{exact:true}).waitFor()
 await page.locator('#summaryScreen [data-summary="Vibers"]').click()
 await page.locator('#summaryScreen').getByText('First join',{exact:true}).waitFor()
 await page.locator('#summaryScreen [data-summary="Follow-up"]').click()
 await page.locator('#reflection').fill('Private saved across devices')
 await page.locator('#saveArchiveReflection').click()
 await page.getByText('Private reflection saved.',{exact:true}).waitFor()
 await queued(()=>runStudioCommand({action:'materials_save',materialId:id(911),title:'Follow-up saved lesson',revision:0,slides:[{title:'Review',body:'One half',notes:'PRIVATE'}]},invoke))
 await page.locator('#archiveAssign').click()
 await page.locator('#archiveAssignConfirm').click()
 await page.getByText('Follow-up assigned.',{exact:true}).waitFor()
 const linked=(await queued(()=>runStudioCommand({action:'archive_get',roomId},invoke))).followupAssignments[0]
 assert.equal(linked.title,'Follow-up saved lesson')
 assert.equal((await queued(()=>study(solo,'get',linked.id))).title,linked.title)
 await page.locator('[data-archive-revoke]').click()
 await page.locator('#archiveRevokeConfirm').click()
 await page.getByText('Follow-up access revoked.',{exact:true}).waitFor()
 await assert.rejects(queued(()=>study(solo,'get',linked.id)),/live_not_authorized/)
 const second=await browser.newContext({viewport:{width:390,height:844}})
 const fresh=await second.newPage();fresh.setDefaultTimeout(10000);fresh.on('pageerror',e=>errors.push(e.message))
 await fresh.goto(origin+'/onlineteacherv3')
 await fresh.locator('[data-do="start"]:visible').first().click()
 await fresh.getByRole('button',{name:'Past classes',exact:true}).click()
 await fresh.locator('#archiveSearch').fill('Real archive fixture')
 await fresh.locator('#archiveSearchButton').click()
 await fresh.locator('#archiveRows').getByRole('button',{name:/Real archive fixture/}).click()
 await fresh.locator('#summaryScreen').waitFor({state:'visible'})
 await fresh.locator('#summaryScreen [data-summary="Follow-up"]').click()
 assert.equal(await fresh.locator('#reflection').inputValue(),'Private saved across devices')
 await fresh.locator('#archiveHistory').click()
 await fresh.locator('#archiveSearch').fill('Legacy archive')
 await fresh.locator('#archiveSearchButton').click()
 await fresh.locator('#archiveRows').getByRole('button',{name:/Legacy archive/}).click()
 await fresh.locator('#summaryScreen').getByText('Legacy archive',{exact:false}).first().waitFor()
 assert.match(await fresh.locator('#summaryScreen').innerText(),/Teaching start\s+Not recorded/)
 assert.match(await fresh.locator('#summaryScreen').innerText(),/Duration\s+Not recorded/)
 assert.equal(nativeCalls.filter(action=>action==='start').length,1,'Exactly one native classroom start')
 assert.equal(nativeCalls.filter(action=>action==='end').length,1,'Exactly one canonical native classroom end')
 assert.equal(hostCalls.filter(action=>action==='end').length,0,'No secondary direct classroom end')
 assert.equal(calls.filter(action=>action==='end').length,0,'No fallback Studio lifecycle end')
 assert.ok(calls.includes('archive_list')&&calls.includes('archive_get'))
 assert.deepEqual(errors,[])
 await second.close();await ctx.close()
 console.log('Approved V3 browser archive: canonical end, real roster and delivery, private reflection, open follow-up assignment/revocation, mobile cross-context history and historical unknown passed')
}finally{await browser?.close();await new Promise(resolve=>server?server.close(resolve):resolve());await db.close()}
