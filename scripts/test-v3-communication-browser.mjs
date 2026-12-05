// Actual Chromium contexts + production HTML and React hooks against the
// disposable canonical SQL fixture. Auth cookies and realtime transport are
// fixture adapters, never production identities or a Supabase certification.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {runProChatCommand} from '../lib/vibechat/pro-bridge.mjs'
import {privateFileDigest,privateFileSignature} from '../lib/live/private-file.mjs'

export async function exerciseProBrowser({db,asUser,actor,teacher,otherTeacher,room,storageBytes,storeUpload}){
 const require=createRequire(import.meta.url),modules=process.env.LIVE_TEST_MODULES||'/tmp/live-test/node_modules'
 const {build}=require(modules+'/esbuild'),{chromium}=require(modules+'/playwright')
 const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import Bridge from './app/vibechat/pro-bridge/page';createRoot(document.getElementById('root')).render(<Bridge/>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',nodePaths:[modules],define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBECHAT_VAPID_PUBLIC_KEY':'""'},plugins:[{name:'pro-fixture-transport',setup(b){
  b.onResolve({filter:/^@\/lib\/supabase$/},args=>({path:args.path,namespace:'fixture'}))
  b.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',resolveDir:process.cwd(),contents:`
   const rpc=(name,params={})=>fetch('/fixture/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,params})}).then(r=>r.json())
   const channel=(name,options)=>{let cursor=0,timer,closed=false,busy=false,connected=false;const c={
    on:(_,e,fn)=>{c[e.event]=fn;return c},
    subscribe(fn){const poll=async()=>{if(closed||busy)return;busy=true;try{const {data,error}=await rpc('fixture_poll',{name,cursor,private:options?.config?.private===true});if(closed)return;if(error){fn('CHANNEL_ERROR');return}if(!connected){connected=true;fn('SUBSCRIBED');}cursor=data.cursor;for(const p of data.events)c[p.event]?.({payload:p.payload})}catch{}finally{busy=false}};void poll();timer=setInterval(poll,200);return c},
    send:async m=>{const {error}=await rpc('fixture_typing',{name,message:m});return error?'error':'ok'},
    close(){closed=true;clearInterval(timer)}
   };return c}
   const db={rpc,channel,removeChannel:async c=>c.close(),auth:{getUser:async()=>({data:{user:await fetch('/fixture/user').then(r=>r.json())},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    storage:{from(bucket){return {upload:async(path,file)=>{const r=await fetch('/fixture/upload?bucket='+encodeURIComponent(bucket)+'&path='+encodeURIComponent(path),{method:'POST',headers:{'Content-Type':file.type},body:file});return r.json()},download:async(path)=>{const r=await fetch('/fixture/download?bucket='+encodeURIComponent(bucket)+'&path='+encodeURIComponent(path));return r.ok?{data:await r.blob(),error:null}:{data:null,error:{message:'File unavailable'}}}}}}}
   export const supabase=db;export const getSupabaseClient=()=>db
  `}))
 }}]})
 const assets=new Map(bundle.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
 const html=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8'),typing=[]
 const identities={alpha:teacher,bravo:otherTeacher}
 const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
 async function body(req,limit=9000000){const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>limit)throw Error('Too large');chunks.push(c)}return Buffer.concat(chunks)}
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname
  if(assets.has(path)){res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css'});return res.end(assets.get(path))}
  if(req.method==='GET'&&['/alpha','/bravo'].includes(path)){res.writeHead(302,{'Location':'/onlineteacherv3','Set-Cookie':'fixture='+path.slice(1)+'; HttpOnly; SameSite=Strict; Path=/'});return res.end()}
  const name=(req.headers.cookie??'').match(/(?:^|;\s*)fixture=(alpha|bravo)(?:;|$)/)?.[1],owner=identities[name]
  if(!owner)return json(res,{error:'Authentication required'},403)
  try{
   if(path==='/onlineteacherv3'){
    const account={id:owner,name:name==='alpha'?'Alpha':'Bravo',email:name+'@example.test',handle:'@'+name,bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
    const page=html.replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
    const hashes=[...page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'")
    res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"});return res.end(page)
   }
   if(path==='/vibechat/pro-bridge'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><div id="root"></div><script src="/app.js"></script>')}
   if(path==='/fixture/user')return json(res,{id:owner})
   if(path==='/api/vibechat/pro'&&req.method==='POST'){
    try{return json(res,{ok:true,data:await runProChatCommand(actor(owner),owner,JSON.parse(await body(req,8192)))})}catch(e){return json(res,{ok:false,message:e.message},e.status||503)}
   }
   if(path==='/fixture/rpc'){
    const {name:n,params:p={}}=JSON.parse(await body(req,8192))
    if(n==='fixture_poll'||n==='fixture_typing'){
     const inbox=p.name==='vibechat-inbox:'+owner
     const allowed=inbox||(await asUser(owner,'select private.vibechat_can_use_typing_topic($1) allowed',[p.name])).rows[0].allowed
     if(!allowed||n==='fixture_poll'&&!p.private)return json(res,{data:null,error:{code:'42501'}})
     if(n==='fixture_typing'){assert.equal(p.message.event,'typing');assert.deepEqual(Object.keys(p.message.payload),['active']);typing.push({owner,topic:p.name,active:p.message.payload.active,at:Date.now()});return json(res,{data:true,error:null})}
     if(inbox){const count=(await asUser(owner,'select count(*)::int n from private.fixture_inbox_events where profile_id=$1',[owner])).rows[0].n;return json(res,{data:{cursor:count,events:count>p.cursor?[{event:'refresh',payload:{}}]:[]},error:null})}
     return json(res,{data:{cursor:typing.length,events:typing.slice(p.cursor).filter(x=>x.owner!==owner&&x.topic===p.name&&Date.now()-x.at<3800).map(x=>({event:'typing',payload:{active:x.active}}))},error:null})
    }
    return json(res,await actor(owner).rpc(n,p))
   }
   if(path==='/fixture/upload'){
    const bucket=url.searchParams.get('bucket'),filePath=url.searchParams.get('path'),mime=req.headers['content-type'],bytes=new Blob([await body(req)],{type:mime})
    if(bucket!=='vibe-live-studio-private'||!filePath.startsWith(owner+'/')||!await privateFileSignature(bytes,mime)||!filePath.includes(await privateFileDigest(bytes)))return json(res,{data:null,error:{code:'42501'}},403)
    const existing=(await asUser(owner,'select id from storage.objects where bucket_id=$1 and name=$2',[bucket,filePath])).rows[0]
    if(existing)return json(res,{data:null,error:{message:'Already exists'}},409)
    await storeUpload(owner,bucket,filePath,{size:bytes.size,mimetype:mime})
    storageBytes.set(filePath,bytes)
    return json(res,{data:{path:filePath},error:null})
   }
   if(path==='/fixture/download'){
    const q=await actor(owner).storage.from(url.searchParams.get('bucket')).download(url.searchParams.get('path'));if(q.error||!q.data){res.writeHead(403);return res.end()}
    res.writeHead(200,{'Content-Type':q.data.type,'Cache-Control':'no-store'});return res.end(Buffer.from(await q.data.arrayBuffer()))
   }
   return json(res,{error:'Not found'},404)
  }catch(e){return json(res,{data:null,error:{message:e.message,code:e.code}},500)}
 })
 let browser
 try{
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
  const origin='http://127.0.0.1:'+server.address().port
  browser=await chromium.launch({headless:true,args:['--no-sandbox']})
  const errors=[]
  const open=async(name,width)=>{const context=await browser.newContext({viewport:{width,height:780},permissions:['notifications']});const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/'+name);await page.locator('[data-do="go:chat"]:visible').first().click();await page.getByRole('textbox',{name:'Search username'}).waitFor();return {context,page}}
  const A=await open('alpha',1280),B=await open('bravo',390)
  const a=A.page,b=B.page
  const waitEnabled=async page=>page.waitForFunction(()=>{const input=document.querySelector('#pMessage');return !!input&&!input.disabled})
  await a.locator('#proChatSearch').fill('bravo');await a.locator('[data-do="chat-search"]').click();await a.locator('[data-do="contact:@bravo"]').click();await waitEnabled(a)
  await b.locator('[data-do="thread:'+room+'"]').waitFor({timeout:15000})
  // Recipient remains on the inbox: the canonical unread badge updates.
  const text='Browser journey '+crypto.randomUUID()
  await a.locator('#pMessage').fill(text);await a.locator('[data-do="send-message"]').click()
  await b.waitForFunction(room=>/ · [1-9]/.test(document.querySelector('[data-do="thread:'+room+'"]')?.textContent||''),room)
  await b.locator('[data-do="thread:'+room+'"]').click();await waitEnabled(b)
  await b.locator('.p-messages').getByText(text,{exact:false}).waitFor()
  await a.locator('#pMessage').fill('Typing fixture');await b.getByText('Typing…',{exact:true}).waitFor({timeout:10000});await a.locator('#pMessage').fill('')
  await A.context.setOffline(true);await a.getByText('Offline · messages send on reconnect',{exact:true}).waitFor({timeout:10000})
  const offline='Offline browser '+crypto.randomUUID();await a.locator('#pMessage').fill(offline);await a.locator('[data-do="send-message"]').click();await a.locator('.p-messages').getByText(offline,{exact:false}).waitFor()
  assert.equal(await b.locator('.p-messages').getByText(offline,{exact:false}).count(),0)
  await A.context.setOffline(false);await b.locator('.p-messages').getByText(offline,{exact:false}).waitFor({timeout:20000})
  const fileBytes=Buffer.from([137,80,78,71,13,10,26,10,4,5,6,7])
  const chooser=a.waitForEvent('filechooser');await a.locator('[data-do="chat-upload"]').click();await (await chooser).setFiles({name:'Browser-photo.png',mimeType:'image/png',buffer:fileBytes})
  await b.getByRole('button',{name:'Browser-photo.png'}).waitFor({timeout:30000})
  const downloading=b.waitForEvent('download');await b.getByRole('button',{name:'Browser-photo.png'}).click();const downloaded=await downloading;assert.deepEqual(readFileSync(await downloaded.path()),fileBytes)
  const resources=await actor(teacher).rpc('viberesource_library_command',{p_action:'list',p_payload:{}})
  assert.equal(resources.error,null)
  assert.ok(resources.data.items.some(item=>item.filename==='Browser-photo.png'&&item.byteSize===fileBytes.length))
  await a.reload();await a.locator('[data-do="go:chat"]').first().click();await a.locator('[data-do="thread:'+room+'"]').click();await waitEnabled(a);await a.locator('.p-messages').getByText(offline,{exact:false}).waitFor()
  await b.locator('[data-do="chat-preferences"]').click();await b.locator('[data-do="chat-notifications"]').click()
  await b.waitForFunction(()=>document.querySelector('[data-do="chat-notifications"]')?.textContent.includes('Turn off alerts'))
  assert.equal((await actor(otherTeacher).rpc('vibechat_notification_preferences',{})).data,true)
  assert.equal((await db.query('select count(*)::int n from public.vc_messages where body=$1',[offline])).rows[0].n,1)
  assert.deepEqual(errors,[])
  console.log('PASS: two Chromium contexts, original HTML/CSP, canonical database send/receive/unread/history, private typing, offline queue/reconnect, actual browser file upload/download and notification preference. Fixture auth/realtime transport; no production Google or Web Push claim.')
  await A.context.close();await B.context.close()
 }finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}
