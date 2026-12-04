import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {bindV3SchedulingShell} from '../lib/onlineteacherv3/scheduling-shell-source.ts'
const source=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const bound=bindV3SchedulingShell(bindV3CreatorShell(source))
const scripts=s=>[...s.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1])
assert.equal(scripts(bound).length,scripts(source).length)
scripts(bound).forEach(s=>new Script(s))
assert.doesNotMatch(bound,/(?:read|write)\(['"](?:schedule|bookings)['"]/)
assert.doesNotMatch(bound,/schedule\.push\(|bookings\.push\(/)
assert.doesNotMatch(bound,/v3SchedPriorRooms|v3SchedPriorCard|v3SchedPriorOpen/)
assert.match(bound,/rooms=function\(\)\{return \[\.\.\.v3SchedPublic\]\}/)

assert.throws(()=>bindV3SchedulingShell(source.replace("schedule=read('schedule',[])","schedule=[]")),/anchor/)
console.log('PASS: approved shell compiles, CSP script count preserved, simulated persistence removed')
const require=createRequire(import.meta.url)
const {chromium}=require(process.env.V3_SCHED_PLAYWRIGHT||'/tmp/v3-sched-browser/node_modules/playwright')
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const account={id:id(1),name:'Creator Fixture',email:'creator@example.test',handle:'@creatorfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:true,link:''}}
const host=id(2),event=id(3),booking=id(4),room=id(5),newEvent=id(6)
const start=new Date(Date.now()+86400000).toISOString(),end=new Date(Date.now()+90000000).toISOString()
const publicEvent={id:event,host_id:host,host_name:'Verified Expert',title:'Real public session',description:'An actual scheduled session fixture',starts_at:start,ends_at:end,is_live:false}
const own={id:newEvent,title:'Own upcoming session',description:'Prepare this',starts_at:start,ends_at:end,cancelled_at:null,room_id:null}
let mine=[own],bookings=[{id:booking,title:'Real private appointment',expert_name:'Verified Expert',starts_at:start,ends_at:end,status:'requested',role:'host',proposal_version:1,can_accept:true,can_decline:true,can_cancel:true,can_reschedule:true}]
let rsvps=[],calls=[],unavailable=false
const html=bound.replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
const hashes=scripts(html).map(s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'")
const server=createServer((req,res)=>{
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'")
  res.end(html)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let browser
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']})
 const page=await browser.newPage({viewport:{width:1100,height:720},timezoneId:'Africa/Nairobi'})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/api/**',async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname
   const reply=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)})
   if(path.endsWith('/marketplace/schedule')){
     if(unavailable)return reply({error:'Schedule service unavailable'},503)
     if(req.method()==='GET')return reply({signedIn:true,canManage:true,events:[publicEvent],mine,rsvps})
     const body=req.postDataJSON();calls.push(body)
     if(body.action==='create'){mine=[...mine,{...own,...body,id:id(7)}];return reply({ok:true,result:{id:id(7)}})}
     if(body.action==='edit'){mine=mine.map(x=>x.id===body.id?{...x,...body}:x);return reply({ok:true,result:{id:body.id}})}
     if(body.action==='cancel'){mine=mine.filter(x=>x.id!==body.id);return reply({ok:true,result:{id:body.id}})}
     if(body.action==='rsvp'){rsvps=[body.id];return reply({ok:true,result:{id:body.id,saved:true}})}
     if(body.action==='start')return reply({ok:true,result:{room_id:room}})
   }
   if(path.endsWith('/marketplace/bookings')){
     if(req.method()==='GET')return reply({signedIn:true,bookings})
     const body=req.postDataJSON();calls.push(body)
     if(body.action==='accept'){bookings=bookings.map(x=>x.id===body.id?{...x,status:'accepted',can_accept:false,can_decline:false}:x)}
     if(body.action==='reschedule'){bookings=bookings.map(x=>x.id===body.id?{...x,status:'requested',proposal_version:2,starts_at:body.starts_at,ends_at:body.ends_at}:x)}
     if(body.action==='request')bookings=[...bookings,{id:id(8),title:body.title,expert_name:'Verified Expert',starts_at:body.starts_at,ends_at:body.ends_at,status:'requested',proposal_version:1,can_cancel:true,can_reschedule:true}]
     return reply({ok:true,result:{id:body.id,status:'requested'}})
   }
   if(path.endsWith('/marketplace/listings'))return reply({tutors:[{profile_id:host,display_name:'Verified Expert'}]})
   if(path.endsWith('/studio')){
     const body=req.postDataJSON();calls.push({studio:body.action,roomId:body.roomId})
     return reply({ok:true,data:{id:room,teacher:true,mode:'open',status:'active',title:'Own upcoming session',version:1}})
   }
   return reply({ok:true,people:[],items:[],publications:[],results:[]})
 })
 await page.goto('http://127.0.0.1:'+server.address().port+'/onlineteacherv3')
 await page.locator('[data-do="go:schedule"]:visible').first().click()
 await page.getByText('Own upcoming session',{exact:true}).first().waitFor()
 await page.getByText('Real private appointment',{exact:true}).waitFor()
 await page.getByText('Real public session',{exact:true}).waitFor()
 // A stale V2 action must not reopen the prototype room dialog.
 // Product actions are delegated by #product and #productDialog, not document.body.
 await page.evaluate(()=>{const b=document.createElement('button');b.dataset.do='session:s1';document.getElementById('product').append(b);b.click();b.remove()})
 await page.getByText('Session unavailable. Refresh discovery.',{exact:true}).waitFor()
 assert.equal(await page.locator('dialog[open]').count(),0)
 assert.equal(await page.evaluate(()=>location.pathname),'/onlineteacherv3')

 await page.locator('[data-do="vsched:new"]:visible').first().click()
 await page.locator('#v3SchedTitle').fill('Created through backend')
 await page.locator('[data-do="vsched:save:"]').click()
 await page.getByText('Created through backend',{exact:true}).waitFor()
 await page.locator('[data-do="vsched:edit:'+id(7)+'"]').click()
 await page.locator('#v3SchedTitle').fill('Edited through backend')
 await page.locator('[data-do="vsched:save:'+id(7)+'"]').click()
 await page.getByText('Edited through backend',{exact:true}).waitFor()
 await page.locator('[data-do="vsched:cancel:'+id(7)+'"]').click()
 await page.getByText('Edited through backend',{exact:true}).waitFor({state:'detached'})
 await page.locator('[data-do="vsched:accept:'+booking+'"]').click()
 await page.getByText('accepted',{exact:true}).waitFor()
 await page.locator('[data-do="vsched:reschedule:'+booking+'"]').click()
 await page.locator('[data-do="vsched:reschedule-save:'+booking+'"]').click()
 await page.getByText('requested',{exact:true}).waitFor()
 await page.locator('[data-do="vsched:book"]:visible').first().click()
 await page.locator('#v3BookExpert').selectOption(host)
 await page.locator('#v3BookTitle').fill('Requested through backend')
 await page.locator('[data-do="vsched:book-save"]').click()
 await page.getByText('Requested through backend',{exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>/(?:schedule|bookings)$/.test(k))),false)
 unavailable=true
 await page.locator('[data-do="vsched:refresh"]:visible').first().click()
 await page.getByText('Schedule service unavailable',{exact:true}).first().waitFor()
 unavailable=false
 await page.locator('[data-do="vsched:refresh"]:visible').first().click()
 await page.getByText('Own upcoming session',{exact:true}).first().waitFor()
 await page.locator('[data-do="vsched:start:'+newEvent+'"]').click()
 await page.waitForFunction(()=>document.getElementById('product').hidden)
 assert.ok(calls.some(x=>x.action==='create'))
 assert.ok(calls.some(x=>x.action==='edit'))
 assert.ok(calls.some(x=>x.action==='reschedule'&&x.proposal_version===1))
 assert.ok(calls.some(x=>x.action==='start'&&x.id===newEvent))
 assert.ok(calls.some(x=>x.studio==='get'&&x.roomId===room))
 assert.equal(calls.some(x=>x.studio==='start'),false)
 assert.deepEqual(errors,[])
 console.log('PASS: V3 browser schedule/create/edit/cancel, private request/accept/reschedule, failure/retry, canonical scheduled room handoff')
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
