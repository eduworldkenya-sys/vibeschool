import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {rankV3Discovery} from '../lib/vibe-intelligence/v3Discovery.ts'
const {PGlite}=await import(pathToFileURL(process.env.LIVE_TEST_ENGINE||'/tmp/live-test/node_modules/@electric-sql/pglite/dist/index.js').href)
const db=new PGlite()
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',minor='10000000-0000-4000-8000-000000000003',creator='10000000-0000-4000-8000-000000000004',hidden='10000000-0000-4000-8000-000000000005'
const x='20000000-0000-4000-8000-000000000001',y='20000000-0000-4000-8000-000000000002',z='20000000-0000-4000-8000-000000000003',w='20000000-0000-4000-8000-000000000004'
const migration=(file)=>readFileSync(new URL('../supabase/migrations/'+file,import.meta.url),'utf8')
const canonicalMini=migration('20261124044148_mini_lessons_foundation_v1.sql')
const verifiedMini=migration('20261124044155_mini_lessons_verified_creator_clearance.sql')
const directMini=migration('20261125190000_mini_teacher_direct_photo.sql')
const core=migration('20261201090000_vibe_intelligence.sql')
const guard=migration('20261201220900_vibe_online_intelligence_adult_guard.sql')
const unverified='10000000-0000-4000-8000-000000000006', underage='10000000-0000-4000-8000-000000000007'
const consent={enabled:true,topics:['mathematics'],teachingFormat:'mixed',learningLevel:'any',language:''}
const legacy=(who,action,payload={})=>call(who,'select public.vibe_online_intelligence_apply($1,$2::jsonb) as out',[action,JSON.stringify(payload)])
async function call(who,sql,params=[],role='authenticated'){
 await db.exec('set role '+role)
 try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??'']);return (await db.query(sql,params)).rows[0]?.out}finally{await db.exec('reset role')}
}
const manage=(who,action,id=null,payload={})=>call(who,'select public.vibeads_manage($1,$2,$3::jsonb) as out',[action,id,JSON.stringify(payload)])
const review=(id,decision='approved',role='service_role')=>call(null,'select public.vibeads_review($1,$2,$3) as out',[id,decision,'Reviewed creative'],role)
const eligible=id=>call(null,'select public.vibeads_eligible($1) as out',[id],'service_role')
const receipt=(id,event,kind='impression')=>call(null,'select public.vibeads_record_event($1,$2,$3) as out',[id,event,kind],'service_role')
const pref=(who,topics=['mathematics'],enabled=true)=>call(who,'select public.v3_discovery_preferences($1,$2::jsonb) as out',['preferences',JSON.stringify({enabled,topics,teachingFormat:'mixed',learningLevel:'any',language:''})])
const context=who=>call(who,'select public.v3_discovery_context() as out')
const search=(who,topic)=>call(who,'select public.v3_discovery_search($1) as out',[topic])
const view=who=>call(who,'select public.v3_discovery_record_view() as out')
const candidates=who=>call(who,"select coalesce(jsonb_agg(c),'[]') as out from public.v3_discovery_candidates() c")
const rank=(items,c)=>rankV3Discovery(items,c).map(i=>i.id)
const payload={title:'Teacher guide',objective:'awareness',creative:'Learn mathematics',audience:{topic:'mathematics'},startsAt:'2020-01-01T00:00:00Z',endsAt:'2099-01-01T00:00:00Z'}
try {
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; grant usage on schema auth to anon,authenticated,service_role;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key);
 create table public.profiles(id uuid primary key,account_status text default 'active',is_anonymized boolean default false,role text default 'teacher',parental_consent_at timestamptz,parental_consent_by uuid,date_of_birth date);
 create table public.teacher_profile_verifications(profile_id uuid,tsc_status text,tsc_verified_at timestamptz,verified_by uuid);
 create table public.global_public_profiles(profile_id uuid primary key,is_public boolean);
 create table public.mini_creator_clearances(profile_id uuid primary key,verified_birthdate date,revoked_at timestamptz);
 create table public.mini_lessons(id uuid primary key,creator_id uuid,creator_label text,title text,subject text,status text,quality_score smallint default 50,like_count integer default 0,save_count integer default 0,learned_count integer default 0,published_at timestamptz default now(),publication_method text);
 create table public.mini_learning_signals(user_id uuid,mini_id uuid,signal text,created_at timestamptz default now());
 create table public.mini_interactions(user_id uuid,mini_id uuid,kind text,created_at timestamptz default now());
 create table public.vibechat_blocks(blocker_id uuid,blocked_id uuid);
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
 create table public.hq_human_members(profile_id uuid primary key,role text,status text,access_expires_at timestamptz);
 create table public.hq_human_audit_log(actor_id uuid,target_id uuid,action text,before_state jsonb,after_state jsonb,source text);
 `)
 // Real canonical authorization and profile functions, synthetic dependency rows only.
 await db.exec(canonicalMini.slice(canonicalMini.indexOf('create or replace function public.mini_active_account'),canonicalMini.indexOf('create or replace function public.mini_creator_can_submit')))
 await db.exec(verifiedMini.slice(verifiedMini.indexOf('create or replace function public.mini_verified_adult'),verifiedMini.indexOf('-- A verified HQ human')))
 await db.exec(directMini.slice(directMini.indexOf('create function public.mini_teacher_photo_eligible'),directMini.indexOf('create function public.mini_my_teacher_photo_profile')))
 await db.exec(directMini.slice(directMini.indexOf('create function public.mini_teacher_photo_public'),directMini.indexOf('alter policy mini_public_read')))
 await db.exec(core.split('-- Trusted canonical assessment/resource delivery adapter only.')[0])
 for(const id of [a,b,minor,creator,hidden,unverified,underage]){
  await db.query('insert into auth.users values($1)',[id]);await db.query('insert into public.profiles(id) values($1)',[id])
  if(![minor,unverified,underage].includes(id))await db.query("insert into public.mini_creator_clearances values($1,'1980-01-01',null)",[id])
  await db.query('insert into public.global_public_profiles values($1,$2)',[id,id!==hidden])
 }
 for(const [id,owner,subject,status] of [[x,creator,'Mathematics','approved'],[y,creator,'Science','approved'],[z,creator,'Science','draft'],[w,hidden,'Science','approved']])
  await db.query("insert into public.mini_lessons(id,creator_id,creator_label,title,subject,status) values($1,$2,'Creator','Lesson',$3,$4)",[id,owner,subject,status])
 await db.query("update public.profiles set date_of_birth='1980-01-01' where id=$1",[unverified])
 await db.query("update public.profiles set date_of_birth=current_date-interval '12 years' where id=$1",[underage])
 await db.exec(guard)
 await db.exec(migration('20261201221000_vibeads.sql'))
 await db.exec(migration('20261201221100_v3_discovery_intelligence.sql'))
 let campaign=await manage(a,'create',null,payload)
 const id=campaign.id
 assert.equal(campaign.status,'draft')
 assert.equal((await manage(a,'get',id)).id,id)
 assert.equal((await manage(a,'list')).length,1)
 assert.equal((await manage(b,'list')).length,0)
 await assert.rejects(manage(b,'get',id),/Campaign unavailable/)
 await assert.rejects(manage(b,'edit',id,payload),/Campaign unavailable/)
 await assert.rejects(call(a,'select * from public.vibeads_campaigns'),/permission denied/)
 await assert.rejects(review(id,'approved','authenticated'),/permission denied/)
 await assert.rejects(manage(a,'approved',id),/Invalid transition/)
 assert.equal(await eligible(id),false)
 await manage(a,'submit',id);assert.equal((await call(null,'select public.vibeads_review_queue() as out',[],'service_role')).length,1);await assert.rejects(call(a,'select public.vibeads_review_queue()'),/permission denied/);assert.equal(await review(id,'rejected'),true);assert.equal(await eligible(id),false)
 await manage(a,'edit',id,payload);await manage(a,'submit',id);assert.equal(await review(id),true);assert.equal(await eligible(id),true)
 assert.equal(await receipt(id,x),true);assert.equal(await receipt(id,x),false)
 assert.equal(await receipt(id,y,'engagement'),true);assert.equal(await receipt(id,z,'conversion'),true)
 assert.deepEqual(await manage(a,'analytics',id),{impressions:1,engagements:1,conversions:1})
 await assert.rejects(call(a,'select public.vibeads_record_event($1,$2,$3)',[id,w,'impression']),/permission denied/)
 await manage(a,'pause',id);assert.equal(await eligible(id),false);assert.equal(await receipt(id,w),false)
 await manage(a,'resume',id);assert.equal(await eligible(id),true)
 await manage(a,'cancel',id);assert.equal(await eligible(id),false)
 await assert.rejects(manage(a,'resume',id),/Invalid transition/)
 const expired=await manage(a,'create',null,{...payload,endsAt:'2021-01-01T00:00:00Z'})
 await assert.rejects(manage(a,'submit',expired.id),/Invalid transition/);assert.equal(await eligible(expired.id),false)
 const scheduled=await manage(a,'create',null,{...payload,startsAt:'2098-01-01T00:00:00Z'})
 await manage(a,'submit',scheduled.id);await review(scheduled.id);assert.equal(await eligible(scheduled.id),false)
 const lapse=await manage(a,'create',null,payload);await manage(a,'submit',lapse.id);await review(lapse.id);await db.query("update public.vibeads_campaigns set ends_at='2021-01-01' where id=$1",[lapse.id]);assert.equal(await eligible(lapse.id),false)
 assert.equal(await receipt(lapse.id,w),false)
 await assert.rejects(manage(a,'create',null,{...payload,audience:{age:'child'}}),/Invalid audience/)
 console.log('PASS ads ownership, persistence, moderation, transitions, schedules, event idempotency and analytics')
 await db.exec(migration('20261202080734_vibeads_image_delivery_pilot.sql'))
 const feed=(who,id=null,role='service_role')=>call(null,'select public.vibeads_pilot_delivery($1,$2) as out',[who,id],role)
 const pilotReview=(actor,id,decision='approved',role='service_role')=>call(null,'select public.vibeads_pilot_review($1,$2,$3,$4) as out',[actor,id,decision,'Permission and image checked'],role)
 const hide=(who,id,reason=null,role='service_role')=>call(null,'select public.vibeads_pilot_hide($1,$2,$3) as out',[who,id,reason],role)
 await db.query("insert into public.hq_human_members values($1,'founder','active',null)",[b])
 const asset=a+'/'+x+'.jpg'
 const pilotCreative={version:1,permissionConfirmed:true,advertiser:'Example advertiser',body:'Request a quotation',phone:'254700000001',cta:'Contact',imagePath:asset}
 const pilotPayload={...payload,title:'Real advertiser',creative:JSON.stringify(pilotCreative)}
 const createPilot=(who,request,p=pilotPayload,role='authenticated')=>call(who,'select public.vibeads_pilot_create($1,$2::jsonb) as out',[request,JSON.stringify(p)],role)
 await assert.rejects(createPilot(a,x),/Valid image-backed campaign required/)
 await db.query("insert into storage.objects values('vibeads-creatives',$1)",[asset])
 const pilot=await createPilot(a,x)
 assert.equal((await createPilot(a,x)).id,pilot.id)
 await assert.rejects(createPilot(a,x,{...pilotPayload,title:'Different request'}),/Campaign request already used/)
 await assert.rejects(createPilot(b,x),/Valid image-backed campaign required/)
 await assert.rejects(createPilot(unverified,x),/Verified adult advertiser required/)
 await assert.rejects(createPilot(null,x,pilotPayload,'anon'),/permission denied/)
 await assert.rejects(createPilot(a,x,{...pilotPayload,creative:JSON.stringify({...pilotCreative,permissionConfirmed:false})}),/Valid image-backed campaign required/)
 await db.query('delete from storage.objects where name=$1',[asset])
 assert.deepEqual(await feed(b),[])
 await manage(a,'submit',pilot.id)
 await assert.rejects(pilotReview(a,pilot.id),/Founder authority required/)
 await assert.rejects(pilotReview(b,pilot.id,'approved','authenticated'),/permission denied/)
 await assert.rejects(pilotReview(b,pilot.id),/Valid image-backed campaign required/)
 await db.query("insert into storage.objects values('vibeads-creatives',$1)",[asset])
 assert.equal(await pilotReview(b,pilot.id),true)
 assert.equal((await feed(b))[0].id,pilot.id)
 await db.query('update public.mini_creator_clearances set revoked_at=now() where profile_id=$1',[a]);assert.deepEqual(await feed(b),[])
 await db.query('update public.mini_creator_clearances set revoked_at=null where profile_id=$1',[a])
 assert.equal((await feed(b,pilot.id))[0].creative.phone,'254700000001')
 for(const actor of [minor,unverified,underage,null])assert.deepEqual(await feed(actor),[])
 await assert.rejects(feed(b,null,'authenticated'),/permission denied/)
 await assert.rejects(feed(b,null,'anon'),/permission denied/)
 await assert.rejects(call(a,'select * from public.vibeads_pilot_feedback'),/permission denied/)
 await assert.rejects(hide(minor,pilot.id),/Advertisement unavailable/)
 await assert.rejects(hide(b,pilot.id,'bad reason'),/Invalid reason/)
 await assert.rejects(hide(b,pilot.id,null,'authenticated'),/permission denied/)
 assert.equal(await hide(b,pilot.id),true)
 assert.equal(await hide(b,pilot.id,'misleading'),true)
 assert.deepEqual(await feed(b),[])
 assert.equal((await feed(a))[0].id,pilot.id)
 await manage(a,'pause',pilot.id);assert.deepEqual(await feed(a),[])
 await manage(a,'resume',pilot.id);assert.equal((await feed(a))[0].id,pilot.id)
 await db.query("delete from storage.objects where name=$1",[asset]);assert.deepEqual(await feed(a),[])
 await db.query("insert into storage.objects values('vibeads-creatives',$1)",[asset])
 await db.query("update public.vibeads_campaigns set ends_at='2021-01-01' where id=$1",[pilot.id])
 assert.deepEqual(await feed(a),[])
 const foreign=await manage(a,'create',null,{...payload,creative:JSON.stringify({...pilotCreative,imagePath:b+'/'+x+'.jpg'})})
 await manage(a,'submit',foreign.id);await assert.rejects(pilotReview(b,foreign.id),/Valid image-backed campaign required/)
 const legacyAd=await manage(a,'create',null,payload);await manage(a,'submit',legacyAd.id);await assert.rejects(pilotReview(b,legacyAd.id),/Valid image-backed campaign required/)
 assert.equal((await db.query("select count(*)::int as n from public.hq_human_audit_log where action='vibeads.campaign.review'")).rows[0].n,1)
 console.log('PASS VibeAds image eligibility, trusted review audit, adult-only delivery, private storage, suppression and negative paths')

 assert.equal((await context(a)).enabled,false)
 assert.deepEqual((await candidates(a)).map(i=>i.id).sort(),[x,y])
 assert.equal(rank(await candidates(a),await context(a)).length,2)
 await assert.rejects(pref(a),/Personalization unavailable/)
 await db.exec('update public.vibe_online_intelligence_config set enabled=true')
 for(const actor of [minor,unverified,underage]){
  await assert.rejects(legacy(actor,'preferences',consent),/Verified adult required/)
  await assert.rejects(legacy(actor,'signal',{kind:'search',topics:['mathematics']}),/Verified adult required/)
  await assert.rejects(legacy(actor,'tool',{tool:'slides'}),/Verified adult required/)
  assert.equal((await legacy(actor,'get')).enabled,false)
  assert.equal((await legacy(actor,'reset')).enabled,false)
 }
 await assert.rejects(call(null,"select public.vibe_online_intelligence_apply('get')",[], 'anon'),/permission denied|Authentication required/)
 await assert.rejects(pref(minor),/Verified adult required/)
 assert.equal(await search(minor,'science'),false)
 assert.equal(await view(minor),false)
 await pref(a);await pref(b,['science'])
 assert.equal(rank(await candidates(a),await context(a))[0],x)
 assert.equal(rank(await candidates(b),await context(b))[0],y)
 assert.equal(await search(a,'english'),true);assert.equal(await search(a,'english'),false)
 assert.deepEqual((await context(a)).searchHistory,['english'])
 assert.deepEqual((await context(b)).searchHistory,[])
 await assert.rejects(call(b,'select * from public.v3_discovery_search_topics'),/permission denied/)
 await db.query("insert into public.mini_learning_signals(user_id,mini_id,signal) values($1,$2,'understood')",[a,y])
 assert.ok((await context(a)).interests.includes('science'))
 await db.query("insert into public.mini_learning_signals(user_id,mini_id,signal) values($1,$2,'understood')",[a,y])
 assert.equal((await context(a)).interests.filter(i=>i==='science').length,1)
 assert.equal(await view(a),true);assert.equal(await view(a),false)
 assert.deepEqual(await call(null,'select public.v3_discovery_analytics() as out',[],'service_role'),{suppressed:true})
 await assert.rejects(call(a,'select public.v3_discovery_analytics()'),/permission denied/)
 await db.query('insert into public.vibechat_blocks values($1,$2)',[b,creator])
 assert.deepEqual(await candidates(b),[])
 await db.query('delete from public.vibechat_blocks where blocker_id=$1',[b]);await db.query('insert into public.vibechat_blocks values($1,$2)',[creator,b]);assert.deepEqual(await candidates(b),[])
 const diverse=rankV3Discovery(Array.from({length:8},(_,i)=>({id:'d'+i,creator_id:i<5?'dominant':'other'+i,creator_label:'Creator',title:'Mini',subject:i<6?'Science':'Mathematics',quality_score:100,like_count:0,save_count:0,learned_count:0,published_at:null})),{enabled:false,interests:[],searchHistory:[],dismissed:[]});assert.ok(diverse.slice(0,4).some(i=>i.creator_id!=='dominant'));assert.ok(diverse.slice(0,4).some(i=>i.subject==='Mathematics'))
 await pref(a,[],false);assert.equal((await context(a)).enabled,false);assert.deepEqual((await context(a)).searchHistory,[]);assert.equal(await search(a,'science'),false)
 assert.equal((await db.query('select count(*)::int as n from public.v3_discovery_search_topics where user_id=$1',[a])).rows[0].n,0)
 assert.equal((await db.query('select count(*)::int as n from public.v3_discovery_receipts where user_id=$1',[a])).rows[0].n,0)
 await pref(a);await search(a,'science');await view(a);await call(a,"select public.vibe_online_intelligence_apply('reset') as out");assert.deepEqual((await context(a)).searchHistory,[]);assert.equal((await db.query('select count(*)::int as n from public.v3_discovery_receipts where user_id=$1',[a])).rows[0].n,0)
 await pref(a);await db.query('update public.mini_creator_clearances set revoked_at=now() where profile_id=$1',[a]);assert.equal((await context(a)).enabled,false);assert.equal(await search(a,'science'),false)
 assert.equal((await legacy(a,'get')).enabled,false)
 assert.deepEqual((await legacy(a,'get')).interests,[])
 await assert.rejects(legacy(a,'signal',{kind:'useful',topics:['mathematics']}),/Verified adult required/)
 await assert.rejects(legacy(a,'tool',{tool:'slides'}),/Verified adult required/)
 await assert.rejects(legacy(a,'preferences',consent),/Verified adult required/)
 await db.exec('update public.vibe_online_intelligence_config set enabled=false')
 assert.equal((await legacy(a,'preferences',{enabled:false})).enabled,false)
 assert.equal((await legacy(a,'reset')).enabled,false)
 assert.equal((await db.query('select count(*)::int as n from public.v3_discovery_search_topics where user_id=$1',[a])).rows[0].n,0)
 console.log('PASS legacy direct RPC adult, unverified, revoked, anonymous, withdrawal and reset protection')
 console.log('PASS discovery cold start, distinct ranking, canonical adult gate, consent, history isolation, deduplication, blocked/private exclusion, reset and cohort suppression')
} finally {await db.close()}
