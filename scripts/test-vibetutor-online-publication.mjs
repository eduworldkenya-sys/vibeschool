import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const {PGlite}=await import(pathToFileURL(process.env.LIVE_TEST_ENGINE||'/tmp/live-test/node_modules/@electric-sql/pglite/dist/index.js').href)
const db=new PGlite()
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const school=id(1),physical=id(2),creator=id(3),restricted=id(4),other=id(5)
try{
 await db.exec(`
 create role anon;create role authenticated;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to anon,authenticated;
 grant usage on schema public to authenticated;
 create table public.profiles(id uuid primary key,role text,account_status text not null default 'active',is_anonymized boolean not null default false,avatar_url text);
 create table public.mini_creator_clearances(profile_id uuid primary key references public.profiles(id),verified_birthdate date not null,revoked_at timestamptz);
 alter table public.mini_creator_clearances enable row level security;
 revoke all on public.mini_creator_clearances from public,anon,authenticated;
 create function public.mini_verified_adult(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.profiles p join public.mini_creator_clearances c on c.profile_id=p.id where p.id=p_user and p.account_status='active' and not p.is_anonymized and c.revoked_at is null and c.verified_birthdate <= (current_date-interval '18 years')::date) $$;
 revoke all on function public.mini_verified_adult(uuid) from public,anon,authenticated;
 grant execute on function public.mini_verified_adult(uuid) to authenticated;
 grant select on public.profiles to authenticated;
 insert into public.profiles(id,role) values ('${school}','teacher'),('${physical}','teacher'),('${creator}',null),('${restricted}',null),('${other}',null);
 insert into public.mini_creator_clearances values ('${creator}','1990-01-01',null);
 `)
 for(const file of ['supabase/migrations/20261104102630_vibetutor_core.sql','supabase/migrations/20261119111134_vibeme_character_projection.sql','supabase/migrations/20261202055837_online_creator_publication_prerequisite.sql'])await db.exec(readFileSync(file,'utf8'))
 await db.exec(`insert into public.vibetutor_tutors(profile_id,display_name,teaching_mode,status,phone) values ('${school}','Existing tutor','either','published','private-school-phone'),('${physical}','Physical tutor','physical','published','private-phone');`)
 async function as(role,uid,callback){
  await db.exec(`set role ${role};select set_config('request.jwt.claim.sub','${uid||''}',false)`)
  try{return await callback()}finally{await db.exec('reset role')}
 }
 async function ids(view){return (await db.query('select profile_id from public.'+view+' order by profile_id')).rows.map(r=>r.profile_id)}
 const publicOnline=()=>ids('vibetutor_online_public_tutors')
 const publicSchool=()=>ids('vibetutor_public_tutors')
 await as('anon',null,async()=>{
  assert.deepEqual(await publicOnline(),[school])
  assert.deepEqual(await publicSchool(),[school,physical])
  await assert.rejects(db.query('select phone from public.vibetutor_online_public_tutors'))
  await assert.rejects(db.query('select * from public.vibetutor_tutors'))
  await assert.rejects(db.query('select * from public.mini_creator_clearances'))
 })
 await as('authenticated',other,async()=>await assert.rejects(db.exec(`insert into public.vibetutor_tutors(profile_id,display_name,status) values ('${other}','Unauthorized legacy tutor','published')`),/Legacy school tutor publication/))
 await as('authenticated',creator,async()=>{
  await db.exec(`insert into public.vibetutor_tutors(profile_id,display_name,subjects,bio,status,source,teaching_mode) values ('${creator}','Self-described creator',array['Wood carving','Custom subject'],'Independent knowledge', 'paused','online_vibetutor','online')`)
  assert.deepEqual(await publicOnline(),[school])
  await db.exec(`update public.vibetutor_tutors set online_published=true where profile_id='${creator}'`)
  assert.deepEqual(await publicOnline(),[school,creator])
  assert.deepEqual(await publicSchool(),[school,physical])
  await assert.rejects(db.exec(`update public.vibetutor_tutors set status='published' where profile_id='${creator}'`),/school publication/)
  await assert.rejects(db.exec(`update public.vibetutor_tutors set source=null where profile_id='${creator}'`),/surface cannot be changed/)
  await assert.rejects(db.exec(`update public.vibetutor_tutors set teaching_mode='either' where profile_id='${creator}'`),/school publication/)
 })
 await as('anon',null,async()=>assert.deepEqual(await publicOnline(),[school,creator]))
 await as('authenticated',other,async()=>{
  assert.deepEqual((await db.query(`select profile_id from public.vibetutor_tutors where profile_id='${creator}'`)).rows,[])
  assert.deepEqual((await db.query(`update public.vibetutor_tutors set display_name='Other person' where profile_id='${creator}' returning profile_id`)).rows,[])
  await assert.rejects(db.exec(`insert into public.vibetutor_tutors(profile_id,display_name) values ('${restricted}','Other person')`))
 })
 await as('authenticated',restricted,async()=>{
  await db.exec(`insert into public.vibetutor_tutors(profile_id,display_name,status,source,teaching_mode) values ('${restricted}','Private draft','paused','online_vibetutor','online')`)
  await assert.rejects(db.exec(`update public.vibetutor_tutors set online_published=true where profile_id='${restricted}'`),/age eligibility/)
 })
 await db.exec(`update public.mini_creator_clearances set revoked_at=now() where profile_id='${creator}'`)
 await as('anon',null,async()=>assert.deepEqual(await publicOnline(),[school]))
 await db.exec(`update public.mini_creator_clearances set revoked_at=null where profile_id='${creator}';update public.profiles set account_status='suspended' where id='${creator}'`)
 await as('anon',null,async()=>assert.deepEqual(await publicOnline(),[school]))
 await db.exec(`update public.profiles set account_status='active',is_anonymized=true where id='${creator}'`)
 await as('anon',null,async()=>assert.deepEqual(await publicOnline(),[school]))
 await db.exec(`update public.profiles set is_anonymized=false where id='${creator}'`)
 await as('authenticated',creator,async()=>{await db.exec(`update public.vibetutor_tutors set online_published=false where profile_id='${creator}'`);assert.deepEqual(await publicOnline(),[school])})
 // Minimal fixture for the canonical chat authority: the full engine is tested
 // independently by the existing VibeChat suite. This test checks the handoff.
 await db.exec(`
 alter table public.profiles add column vc_id text;
 create schema private;
 create table public.vs_identities(auth_user_id uuid,username text,kind text);
 create table public.global_public_profiles(profile_id uuid,username text,is_public boolean);
 create table private.contact_consent(profile_id uuid primary key,allowed boolean);
 create function private.vibechat_direct_allowed(a uuid,b uuid) returns boolean language sql stable as $fixture$ select a<>b and exists(select 1 from private.contact_consent where profile_id=b and allowed) $fixture$;
 create function public.vibechat_search_handles(q text) returns table(handle text) language sql stable as $fixture$ select '@'||i.username from public.vs_identities i where i.username=q and private.vibechat_direct_allowed(auth.uid(),i.auth_user_id) $fixture$;
 insert into public.vs_identities values ('${school}','existing_tutor','person'),('${creator}','custom_creator','person');
 insert into private.contact_consent values ('${school}',true),('${creator}',true);
 `)
 await db.exec(readFileSync('docs/vibetutor/online-contact.candidate.sql','utf8'))
 const handle=async(expert)=>(await db.query('select public.vibetutor_online_contact_handle($1) as handle',[expert])).rows[0].handle
 await as('anon',null,async()=>await assert.rejects(handle(school)))
 await as('authenticated',other,async()=>{
  assert.equal(await handle(school),'@existing_tutor')
  assert.equal(await handle(creator),null) // still unpublished
  assert.equal(await handle(other),null)
  assert.equal(await handle(physical),null)
 })
 await as('authenticated',creator,async()=>db.exec(`update public.vibetutor_tutors set online_published=true where profile_id='${creator}'`))
 await as('authenticated',other,async()=>assert.equal(await handle(creator),'@custom_creator'))
 await db.exec(`update private.contact_consent set allowed=false where profile_id='${creator}'`)
 await as('authenticated',other,async()=>assert.equal(await handle(creator),null))
 await db.exec(`update private.contact_consent set allowed=true where profile_id='${creator}';update public.profiles set vc_id='@custom_creator' where id='${physical}'`)
 await as('authenticated',other,async()=>assert.equal(await handle(creator),null))
 // Schedule metadata fixture: use the same active-account gate as public VibeClass.
 await db.exec(`
 create role service_role;
 create schema vibe_live;
 create table vibe_live.sessions(id uuid primary key default gen_random_uuid(),teacher_id uuid,mode text,class_id uuid,status text default 'active',expires_at timestamptz default now()+interval '2 hours',title text);
 create function vibe_live.command(p_action text,p_class uuid,p_room uuid,p_version integer,p_payload jsonb) returns jsonb language plpgsql as $command$
 declare rid uuid;
 begin
 if p_action='start' then
  insert into vibe_live.sessions(teacher_id,mode,title) values(auth.uid(),'open',p_payload->>'title') returning id into rid;
  return jsonb_build_object('id',rid,'teacher',true);
 elsif p_action='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'status',status,'mode',mode,'canJoin',true,'own',teacher_id=auth.uid())) from vibe_live.sessions where status='active'),'[]'::jsonb);
 end if;
 raise exception 'unsupported fixture action';
 end;
 $command$;

 create function vibe_live.host_allowed(p_host uuid,p_mode text,p_class uuid,p_school uuid,p_group uuid) returns boolean language sql stable as $gate$ select exists(select 1 from public.profiles where id=p_host and account_status='active' and not is_anonymized) and p_mode='open' and p_class is null and p_school is null and p_group is null $gate$;
 `)
 await db.exec(readFileSync('supabase/migrations/20261202055838_online_scheduling_appointments.sql','utf8'))
 const schedule=async(action,event=null,payload={})=>(await db.query('select public.vibetutor_online_schedule($1,$2,$3::jsonb) as result',[action,event,JSON.stringify(payload)])).rows[0].result
 const upcoming=async()=>(await db.query('select id from public.vibetutor_online_upcoming_classes')).rows.map(r=>r.id)
 const future=new Date(Date.now()+86400000),end=new Date(+future+3600000)
 const details={title:'Wood carving for everyone',description:'Open class',starts_at:future.toISOString(),ends_at:end.toISOString()}
 let eventId
 await as('anon',null,async()=>{assert.deepEqual(await upcoming(),[]);await assert.rejects(schedule('create',null,details))})
 await as('authenticated',other,async()=>await assert.rejects(schedule('create',null,details),/public_profile_required/))
 await as('authenticated',creator,async()=>{
  eventId=(await schedule('create',null,details)).id
  assert.ok(eventId)
  assert.equal((await schedule('mine'))[0].id,eventId)
  await assert.rejects(schedule('create',null,details),/schedule_conflict/)
  assert.equal((await schedule('edit',eventId,{...details,title:'Updated title'})).id,eventId)
  assert.equal((await schedule('mine'))[0].title,'Updated title')
  await assert.rejects(schedule('edit',eventId,{...details,starts_at:'2028-01-01T09:00:00'}),/invalid_details/)
  const later={...details,starts_at:new Date(+future+7200000).toISOString(),ends_at:new Date(+future+10800000).toISOString()}
  const second=(await schedule('create',null,later)).id
  await assert.rejects(schedule('edit',second,details),/schedule_conflict/)
  await schedule('cancel',second)

  await assert.rejects(schedule('create',null,{...details,ends_at:new Date(+future+10800000).toISOString()}),/invalid_details/)
 })
 await as('anon',null,async()=>assert.deepEqual(await upcoming(),[eventId]))
 await as('authenticated',other,async()=>{assert.deepEqual(await schedule('mine'),[]);await assert.rejects(schedule('cancel',eventId),/not_authorized/);await assert.rejects(schedule('edit',eventId,details),/public_profile_required|not_authorized/)})
 await as('authenticated',creator,async()=>{await schedule('cancel',eventId);assert.deepEqual(await upcoming(),[]);assert.ok((await schedule('mine'))[0].cancelled_at)})
 let boundEvent,roomId
 const imminent=new Date(Date.now()+60000)
 await as('authenticated',creator,async()=>{
  boundEvent=(await schedule('create',null,{...details,starts_at:imminent.toISOString(),ends_at:new Date(+imminent+3600000).toISOString()})).id
  roomId=(await schedule('start',boundEvent)).room_id
  assert.ok(roomId)
  assert.equal((await schedule('start',boundEvent)).room_id,roomId)
  await assert.rejects(schedule('cancel',boundEvent),/not_authorized/)
  await assert.rejects(schedule('join_link',boundEvent),/not_authorized/)
 })
 await as('authenticated',other,async()=>{
  await assert.rejects(schedule('start',boundEvent),/not_authorized/)
  assert.equal((await schedule('join_link',boundEvent)).room_id,roomId)
 })
 await db.exec("update vibe_live.sessions set status='ended'")
 await as('authenticated',other,async()=>await assert.rejects(schedule('join_link',boundEvent),/not_live/))
 await as('authenticated',creator,async()=>await assert.rejects(schedule('start',boundEvent),/room_closed/))
 // The canonical follow relation is shared; no duplicate social graph.
 await db.exec(`
 create table public.global_profile_follows(follower_id uuid,followed_id uuid,created_at timestamptz default now(),primary key(follower_id,followed_id));
 create function private.vibechat_pair_blocked(a uuid,b uuid) returns boolean language sql stable as $block$ select false $block$;
 alter table vibe_live.sessions add column created_at timestamptz default now();
 `)
 await db.exec(readFileSync('docs/vibetutor/online-social.candidate.sql','utf8'))
 const social=async(action,expert=null)=>(await db.query('select public.vibetutor_online_social($1,$2) as result',[action,expert])).rows[0].result
 await as('anon',null,async()=>await assert.rejects(social('mine')))
 await as('authenticated',other,async()=>{
  assert.deepEqual(await social('mine'),[])
  assert.equal((await social('follow',creator)).following,true)
  await social('follow',creator)
  assert.deepEqual(await social('mine'),[creator])
  await assert.rejects(social('follow',other),/not_authorized/)
  await assert.rejects(social('follow',physical),/not_authorized/)
 })
 await as('authenticated',creator,async()=>assert.deepEqual(await social('mine'),[]))
 await db.exec("update vibe_live.sessions set status='active'")
 await as('authenticated',other,async()=>assert.equal((await social('notices')).length,1))
 await as('authenticated',other,async()=>{await social('unfollow',creator);assert.deepEqual(await social('mine'),[]);assert.deepEqual(await social('notices'),[])})
 const book=async(action,id=null,payload={})=>(await db.query('select public.vibetutor_online_booking($1,$2,$3::jsonb) as result',[action,id,JSON.stringify(payload)])).rows[0].result
 const bookingStart=new Date(Date.now()+172800000),bookingEnd=new Date(+bookingStart+1800000)
 const bookingDetails={title:'Private lesson request',starts_at:bookingStart.toISOString(),ends_at:bookingEnd.toISOString()}
 let bookingId
 await as('anon',null,async()=>await assert.rejects(book('mine')))
 await as('authenticated',other,async()=>{
  bookingId=(await book('request',creator,bookingDetails)).id
  assert.equal((await book('request',creator,bookingDetails)).id,bookingId)
  await assert.rejects(book('accept',bookingId),/not_authorized/)
 })
 await as('authenticated',physical,async()=>{assert.deepEqual(await book('mine'),[]);await assert.rejects(book('cancel',bookingId),/not_authorized/)})
 await as('authenticated',creator,async()=>{
  assert.equal((await book('mine'))[0].id,bookingId)
  assert.equal((await book('accept',bookingId)).status,'accepted')
  await assert.rejects(schedule('create',null,bookingDetails),/schedule_conflict/)
  const nextTime={starts_at:new Date(+bookingStart+7200000).toISOString(),ends_at:new Date(+bookingEnd+7200000).toISOString()}
  assert.equal((await book('reschedule',bookingId,{...nextTime,proposal_version:1})).proposal_version,2)
  assert.equal((await book('mine'))[0].can_accept,false)
  await assert.rejects(book('accept',bookingId,{proposal_version:2}),/not_authorized/)

 })
 await as('authenticated',other,async()=>{
  const row=(await book('mine'))[0]
  assert.equal(row.status,'requested')
  assert.equal(row.can_accept,true)
  assert.equal(row.proposal_version,2)
  await assert.rejects(book('accept',bookingId),/stale_proposal/)
  await assert.rejects(book('accept',bookingId,{proposal_version:1}),/stale_proposal/)
  assert.equal((await book('accept',bookingId,{proposal_version:2})).status,'accepted')
  assert.equal((await book('cancel',bookingId)).status,'cancelled')
  assert.equal((await book('mine'))[0].status,'cancelled')
 })
 await as('authenticated',creator,async()=>await assert.rejects(book('reschedule',bookingId,{...bookingDetails,proposal_version:2}),/not_authorized/))

 console.log('PASS: private appointment consent, participant isolation, idempotency, acceptance, cancellation and conflict checks')
 console.log('PASS: canonical follows, owner isolation and live alerts scoped to authorized rooms')
 console.log('PASS: role-neutral public scheduling, time conflicts, owner-only cancellations and public listing isolation')
 console.log('PASS: Online publication isolation, owner boundaries, anonymous reads, arbitrary expertise, revocation, private field exclusion and consent-aware contact handoff')
}finally{await db.close()}
