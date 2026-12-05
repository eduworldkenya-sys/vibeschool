import assert from 'node:assert/strict'
import {runProChatCommand} from '../lib/vibechat/pro-bridge.mjs'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,rpc,id,teacher,a,b,outsider,otherTeacher,solo,school}=await createLiveFixture({learning:true,publicStudio:true})
try {
 // Use the committed canonical table definitions in the disposable fixture.
 const baseline=readFileSync(new URL('../supabase/migrations/20260520000000_timetable_foundation_baseline.sql',import.meta.url),'utf8')
 const start=baseline.indexOf('create table if not exists public.vc_threads (')
 const stop=baseline.indexOf('-- Pre-tracking Teacher OS',start)
 assert.ok(start>=0&&stop>start)
 await db.exec('create schema private; create table public.schools(id uuid primary key);')
 await db.exec(baseline.slice(start,stop))
 await db.exec('insert into public.schools select distinct school_id from public.classes;')
 await db.exec("alter table public.vc_threads drop constraint vc_threads_type_check; alter table public.vc_threads add constraint vc_threads_type_check check(type in ('direct','circular','group')); alter table public.vc_threads add column student_id uuid references public.students(id);")
 // Install the exact predecessor functions and table definitions used by the new migration.
 const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
 const section=(sql,start,end)=>{const a=sql.indexOf(start),b=sql.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return sql.slice(a,b)}
 const fn=(sql,name)=>section(sql,'create or replace function '+name+'(','revoke all on function '+name+'(')
 await db.exec(migration('20261125000200_live_breakout_discussions.sql'))
 await db.exec(migration('20261127173000_live_classroom_slide_update.sql'))
 await db.exec(migration('20261129142400_live_classroom_canvas_image_objects.sql'))
 // Reconstruct Viber migrations preceding the VibeChat authority migration on main.
 await db.exec(migration('20261129194203_live_classroom_viber_evidence.sql'))
 await db.exec(migration('20261129200004_live_classroom_viber_presence.sql'))
 const groups=migration('20261124235600_vibechat_groups.sql')
 const receipts=migration('20261124235100_vibechat_realtime_receipts.sql')
 const discovery=migration('20261123071500_vibechat_contact_discovery_typing.sql')
 await db.exec("alter table public.profiles add column full_name text; update public.profiles set date_of_birth='1980-01-01' where role<>'student'; alter table public.students add column class_id uuid; alter table public.parent_student_links add column school_id uuid; create table public.vibechat_blocks(blocker_id uuid,blocked_id uuid);")
 await db.exec(section(migration('20261124235200_vibechat_idempotent_send.sql'),'create table if not exists private.vibechat_send_operations(','create or replace function public.vibechat_send_once('))
 await db.exec(section(migration('20261124235400_vibechat_conversation_tools.sql'),'create table private.vibechat_conversation_preferences(','create or replace function public.vibechat_my_conversation_preferences('))
 await db.exec(section(groups,'create table private.vibechat_group_invites(','create or replace function private.vibechat_is_group('))
 await db.exec(fn(receipts,'private.vibechat_presence_eligible'))
 await db.exec(fn(discovery,'private.vibechat_pair_blocked'))
 for(const name of ['private.vibechat_group_joined','private.vibechat_group_visible_message','public.vibechat_group_send','public.vibechat_group_invite','public.vibechat_group_respond','public.vibechat_group_list','public.vibechat_group_messages','private.vibechat_push_member'])await db.exec(fn(groups,name))
 // Mirror predecessor grants: CREATE OR REPLACE must retain them.
 await db.exec("revoke all on function private.vibechat_group_joined(uuid) from public,anon,authenticated; grant execute on function private.vibechat_group_joined(uuid) to authenticated; revoke all on function public.vibechat_group_send(uuid,uuid,uuid,text) from public,anon,authenticated; grant execute on function public.vibechat_group_send(uuid,uuid,uuid,text) to authenticated; revoke all on function private.vibechat_push_member(uuid,text,uuid) from public,anon,authenticated;")
 await db.exec(section(discovery,'create table if not exists public.vibechat_reports (','create or replace function private.vibechat_room_peer('))
 await db.exec(fn(groups,'private.vibechat_is_group'))
 await db.exec('alter table public.vc_messages enable row level security; grant select on public.vc_messages to authenticated; grant usage on schema private to authenticated; grant execute on function private.vibechat_is_group(uuid),private.vibechat_group_visible_message(uuid,uuid,timestamptz) to authenticated;')
 // A permissive fixture policy deliberately models a broad legacy grant; the real restrictive policy must win.
 await db.exec('create policy fixture_broad_read on public.vc_messages for select to authenticated using(true);')
 await db.exec(section(groups,'create policy vibechat_group_message_read on public.vc_messages','create policy vibechat_group_message_insert on public.vc_messages'))
 const tuitionBase=migration('20261106123211_vibetutor_private_lessons.sql')
 await db.exec('alter table public.vibetutor_student_invitations add primary key(id);')
 const rich=migration('20261124235300_vibechat_rich_messages.sql')
 await db.exec(section(tuitionBase,'create table public.vibetutor_lesson_messages(','create or replace function public.vibetutor_private_access('))
 await db.exec('alter table public.vibetutor_lesson_messages add column deleted_at timestamptz;')
 await db.exec(fn(tuitionBase,'public.vibetutor_private_access'))
 await db.exec(fn(discovery,'private.vc_user_is_thread_participant'))
 await db.exec(fn(discovery,'private.vibechat_room_peer'))
 await db.exec(fn(discovery,'private.vibechat_room_blocked'))
 await db.exec(fn(discovery,'private.vibechat_can_use_typing_topic'))
 await db.exec('revoke all on function private.vibechat_can_use_typing_topic(text) from public,anon; grant execute on function private.vibechat_can_use_typing_topic(text) to authenticated;')
 await db.exec(fn(discovery,'public.vibetutor_send_lesson_message'))
 await db.exec(fn(migration('20261124235200_vibechat_idempotent_send.sql'),'public.vibechat_send_once'))
 await db.exec(section(receipts,'create table if not exists private.vibechat_receipts(','create index if not exists vibechat_vc_message_recent'))
 await db.exec(fn(rich,'public.vibechat_ack_message'))
 await db.exec(section(rich,'create table private.vibechat_reactions(','create or replace function private.vibechat_rich_peer('))
 await db.exec('alter table public.vc_messages add column edited_at timestamptz, add column reply_to_id uuid; alter table public.vibetutor_lesson_messages add column edited_at timestamptz, add column reply_to_id uuid;')
 await db.exec(fn(rich,'private.vibechat_rich_peer'))
 await db.exec(section(receipts,'create table if not exists private.vibechat_presence(','create or replace function private.vibechat_presence_eligible('))
 await db.exec(fn(rich,'public.vibechat_my_inbox_state'))
 await db.exec('revoke all on function public.vibechat_my_inbox_state() from public,anon; grant execute on function public.vibechat_my_inbox_state() to authenticated;')
 await db.exec(fn(rich,'public.vibechat_rich_messages'))
 await db.exec(fn(rich,'public.vibechat_send_rich'))
 await db.exec(fn(discovery,'public.vibechat_thread_safety'))
 await db.exec('revoke all on function public.vibechat_send_rich(uuid,text,uuid,uuid,text,uuid),public.vibechat_thread_safety(text,uuid) from public,anon; grant execute on function public.vibechat_send_rich(uuid,text,uuid,uuid,text,uuid),public.vibechat_thread_safety(text,uuid) to authenticated;')
 await db.exec('revoke all on function public.vibechat_rich_messages(text,uuid) from public,anon; grant execute on function public.vibechat_rich_messages(text,uuid) to authenticated;')

 await db.exec('revoke all on function public.vibechat_send_once(uuid,text,uuid,uuid,text) from public,anon; grant execute on function public.vibechat_send_once(uuid,text,uuid,uuid,text) to authenticated;')
 // Record inbox invalidations in the disposable fixture; no external realtime service.
 await db.exec("create table private.fixture_inbox_events(profile_id uuid); create function private.vibechat_notify_inbox(p_user uuid) returns void language sql as $$insert into private.fixture_inbox_events values(p_user)$$;")
 await db.exec(fn(groups,'public.vibechat_group_ack'))
 await db.exec('revoke all on function public.vibechat_group_ack(uuid,uuid) from public,anon; grant execute on function public.vibechat_group_ack(uuid,uuid) to authenticated;')
 await db.exec(migration('20261129201115_vibechat_classroom_scope_authority.sql'))

 // Global journey uses canonical database functions in a disposable fixture.
 // Each call is executed as an independent authenticated JWT subject.
 await db.exec("alter table public.profiles add column vc_id text, add column avatar_url text; create table public.vs_identities(auth_user_id uuid,kind text,username text); create table public.global_public_profiles(profile_id uuid,is_public boolean,username text,display_name text,avatar_url text); create view public.vibetutor_public_tutors as select profile_id,null::text avatar_url from public.vibetutor_tutors;")
 await db.exec(section(discovery,'create table if not exists public.vibechat_contact_requests (','create or replace function public.vibechat_thread_safety('))
 await db.exec(fn(discovery,'private.vibechat_contact_allowed'))
 await db.exec(fn(discovery,'public.vibechat_request_contact'))
 await db.exec(migration('20261124235000_vibechat_discovery_identity_repair.sql'))
 await db.exec(fn(migration('20261124075100_vibechat_username_search.sql'),'public.vibechat_my_chat_peers'))
 await db.exec(fn(migration('20261124235400_vibechat_conversation_tools.sql'),'public.vibechat_message_page'))
 await db.exec('alter table public.vc_threads enable row level security; grant select on public.vc_threads to authenticated; grant execute on function private.vc_user_is_thread_participant(uuid) to authenticated; create policy "members can view their threads" on public.vc_threads for select to authenticated using ((select private.vc_user_is_thread_participant(id)));')
 await db.exec(migration('20261201170813_vibechat_pro_global_contact.sql'))
 await db.exec(`alter table storage.objects add column id uuid primary key, add column metadata jsonb,
  add column created_at timestamptz default now(), add column updated_at timestamptz default now();
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select,insert,delete,update on storage.objects to authenticated;`)
 await db.exec(migration('20261201170815_vibechat_pro_attachments.sql'))
 await db.query("update public.profiles set full_name='Alpha',vc_id='@alpha.legacy' where id=$1",[teacher])
 await db.query("update public.profiles set full_name='Bravo',vc_id='@bravo.legacy' where id=$1",[otherTeacher])
 await db.query("insert into public.vs_identities values ($1,'person','alpha'),($2,'person','bravo')",[teacher,otherTeacher])
 let serial=Promise.resolve()
 const serialize=(execute)=>{
   const task=serial.then(execute)
   serial=task.catch(()=>{})
   return task
 }
 const asUser=(owner,sql,args=[])=>serialize(async()=>{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
   await db.exec('set role authenticated')
   try{return await db.query(sql,args)}finally{await db.exec('reset role')}
 })
 // Model Storage's rollback-only permission probe and the privileged byte commit.
 const storeUpload=(owner,bucket,path,metadata)=>serialize(async()=>{
   const objectId=crypto.randomUUID()
   await db.exec('begin')
   try{
     await db.query("select set_config('request.jwt.claim.sub',$1,true)",[owner])
     await db.exec('set local role authenticated')
     await db.query('insert into storage.objects(id,bucket_id,name) values($1,$2,$3)',[objectId,bucket,path])
   }finally{await db.exec('rollback')}
   await db.query('insert into storage.objects(id,bucket_id,name,metadata) values($1,$2,$3,$4::jsonb)',[objectId,bucket,path,JSON.stringify(metadata)])
 })
 const bytes=new Blob([new Uint8Array([137,80,78,71,13,10,26,10,0,1,2])],{type:'image/png'})
 const {privateFileDigest}=await import('../lib/live/private-file.mjs')
 const hash=await privateFileDigest(bytes)
 const objectId=id(810),path=teacher+'/'+hash+'.png'
 const storageBytes=new Map([[path,bytes]])
 await db.query("insert into storage.objects(id,bucket_id,name,metadata) values($1,'vibe-live-studio-private',$2,$3::jsonb)",[objectId,path,JSON.stringify({size:bytes.size,mimetype:'image/png'})])
 // Seed the legacy object before installing the current reservation guard.
 for(const name of ['20261202195056_v3_private_resource_metadata.sql','20261202201341_v3_private_resource_quota.sql'])
   await db.exec(migration(name))
 await assert.rejects(storeUpload(teacher,'vibe-live-studio-private',teacher+'/'+'a'.repeat(64)+'.png',
   {size:bytes.size,mimetype:'image/png'}), /reservation required/i)
 const actor=owner=>({
   storage:{from(bucket){return {async download(name){
     const rows=(await asUser(owner,'select id from storage.objects where bucket_id=$1 and name=$2',[bucket,name])).rows
     return rows.length&&storageBytes.has(name)?{data:storageBytes.get(name),error:null}:{data:null,error:{code:'42501'}}
   }}}},
   from(table){
     assert.equal(table,'vc_threads')
     const conditions=[]
     const q={select(cols){assert.equal(cols,'id,type');return q},is(key,value){assert.equal(value,null);conditions.push(key);return q},eq(key,value){assert.equal(key,'context_tag');assert.equal(value,'general');conditions.push(key);return q},
       async in(key,ids){
         assert.equal(key,'id')
         assert.deepEqual(conditions,['school_id','student_id','context_tag'])
         try{
           const result=await asUser(owner,"select id,type from public.vc_threads where school_id is null and student_id is null and context_tag='general' and id in ("+ids.map((_,i)=>'$'+(i+1)).join(',')+")",ids)
           return {data:result.rows,error:null}
         }catch(error){return {data:null,error}}
       }}
     return q
   },
   async rpc(name,args={}){
     assert.ok(/^vibechat_[a-z_]+$/.test(name) || ['viberesource_quota_command','viberesource_library_command'].includes(name))
     const parameters=Object.keys(args).map((k,i)=>{assert.match(k,/^p_[a-z_]+$/);return k+' => $'+(i+1)}).join(',')
     try{
       const search=name==='vibechat_search_handles'
       const result=await asUser(owner,(search?'select * from public.':'select public.')+name+'('+parameters+')'+(search?'':' as value'),Object.values(args))
       return {data:search?result.rows:result.rows[0].value,error:null}
     }catch(error){return {data:null,error}}
   }
 })
 const call=(owner,action,fields={})=>runProChatCommand(actor(owner),owner,{expectedId:owner,action,...fields})
 assert.equal(await call(otherTeacher,'set-discovery',{enabled:true}),true)
 assert.ok((await call(teacher,'search',{query:'bravo'})).some(p=>p.handle==='@bravo'))
 const legacy=id(801)
 await db.query("insert into public.vc_threads(id,school_id,type,created_by,context_tag,subject) values($1,$2,'direct',$3,'general','School legacy')",[legacy,school,teacher])
 await db.query("insert into public.vc_participants(thread_id,profile_id,school_id) values($1,$2,$3),($1,$4,$3)",[legacy,teacher,school,otherTeacher])
 await db.query("insert into public.vibechat_contact_requests(requester_id,recipient_id,status) values($1,$2,'pending')",[teacher,otherTeacher])
 const opened=await call(teacher,'open',{handle:'@bravo'})
 assert.notEqual(opened.id,legacy)
 assert.equal((await db.query('select school_id from public.vc_threads where id=$1',[opened.id])).rows[0].school_id,null)
 assert.equal((await db.query('select status from public.vibechat_contact_requests where requester_id=$1 and recipient_id=$2',[teacher,otherTeacher])).rows[0].status,'pending')
 assert.equal((await call(teacher,'open',{handle:'@bravo'})).id,opened.id)
 const msg=await call(teacher,'send',{room:opened.id,operation:id(802),body:'Hello from Alpha'})
 assert.equal(await call(teacher,'send',{room:opened.id,operation:id(802),body:'Hello from Alpha'}),msg)
 const inbox=await call(otherTeacher,'inbox')
 assert.equal(inbox.find(r=>r.id===opened.id).unread,1)
 const history=await call(otherTeacher,'messages',{room:opened.id})
 assert.equal(history.length,1);assert.equal(history[0].body,'Hello from Alpha');assert.equal(history[0].mine,false)
 assert.equal(await call(otherTeacher,'ack',{room:opened.id,message:msg,read:true}),true)
 assert.equal((await call(otherTeacher,'messages',{room:opened.id}))[0].id,msg)
 await assert.rejects(call(teacher,'messages',{room:legacy}),e=>e.status===403)
 await assert.rejects(call(a,'messages',{room:opened.id}),e=>e.status===403)
 await assert.rejects(call(a,'open',{handle:'@bravo'}),e=>e.status===403)
 // Same existing private resource, no binary copy. Real storage RLS gates metadata.
 assert.equal((await asUser(otherTeacher,'select id from storage.objects where id=$1',[objectId])).rows.length,0)
 const attachment={hash,mime:'image/png',title:'Photo.png'}
 const fileMessage=await call(teacher,'send',{room:opened.id,operation:id(811),body:'Photo',attachment})
 assert.equal(await call(teacher,'send',{room:opened.id,operation:id(811),body:'Photo',attachment}),fileMessage)
 assert.equal((await call(otherTeacher,'messages',{room:opened.id})).find(m=>m.id===fileMessage).attachment.hash,hash)
 assert.equal((await call(otherTeacher,'attachment',{room:opened.id,message:fileMessage})).title,'Photo.png')
 assert.equal((await asUser(otherTeacher,'select id from storage.objects where id=$1',[objectId])).rows.length,1)
 assert.equal((await asUser(a,'select id from storage.objects where id=$1',[objectId])).rows.length,0)
 assert.equal((await asUser(teacher,'delete from storage.objects where id=$1 returning id',[objectId])).rows.length,0)
 await assert.rejects(call(teacher,'send',{room:opened.id,operation:id(802),body:'Hello from Alpha',attachment}),e=>e.status===400)
 await assert.rejects(call(otherTeacher,'send',{room:opened.id,operation:id(812),body:'Forged',attachment}),e=>e.status===503)
 await assert.rejects(call(a,'attachment',{room:opened.id,message:fileMessage}),e=>e.status===403)
 await assert.rejects(call(teacher,'attachment',{room:legacy,message:fileMessage}),e=>e.status===403)
 if(process.env.TEST_V3_BROWSER==='1'){
  await db.exec('alter table private.fixture_inbox_events enable row level security; grant select on private.fixture_inbox_events to authenticated; create policy fixture_inbox_read on private.fixture_inbox_events for select to authenticated using(profile_id=auth.uid());')
  const tools=migration('20261124235400_vibechat_conversation_tools.sql')
  await db.exec(fn(tools,'public.vibechat_my_conversation_preferences'))
  await db.exec(section(tools,'create table private.vibechat_notification_preferences(','-- History and literal substring search'))
  await db.exec('grant execute on function public.vibechat_my_conversation_preferences() to authenticated')
  const {exerciseProBrowser}=await import('./test-v3-communication-browser.mjs')
  await exerciseProBrowser({db,asUser,actor,teacher,otherTeacher,room:opened.id,storageBytes,storeUpload})
 }
 await db.query("insert into public.vibechat_blocks(blocker_id,blocked_id) values($1,$2)",[otherTeacher,teacher])
 assert.equal((await asUser(otherTeacher,'select id from storage.objects where id=$1',[objectId])).rows.length,0)
 await assert.rejects(call(otherTeacher,'attachment',{room:opened.id,message:fileMessage}),e=>e.status===403)
 await assert.rejects(call(teacher,'send',{room:opened.id,operation:id(803),body:'Blocked'}),e=>e.status===403)
 console.log('PASS: canonical database global search, new conversation, separate authenticated subjects, idempotent send, unread, history, receipt, school isolation, child and blocked access; immutable attachments, private file RLS, replay and blocked access')
} finally {await db.close()}
