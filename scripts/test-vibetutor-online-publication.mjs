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
 create table public.profiles(id uuid primary key,role text,account_status text not null default 'active',is_anonymized boolean not null default false,avatar_url text);
 create table public.mini_creator_clearances(profile_id uuid primary key references public.profiles(id),verified_birthdate date not null,revoked_at timestamptz);
 alter table public.mini_creator_clearances enable row level security;
 revoke all on public.mini_creator_clearances from public,anon,authenticated;
 create function public.mini_verified_adult(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.profiles p join public.mini_creator_clearances c on c.profile_id=p.id where p.id=p_user and p.account_status='active' and not p.is_anonymized and c.revoked_at is null and c.verified_birthdate <= (current_date-interval '18 years')::date) $$;
 revoke all on function public.mini_verified_adult(uuid) from public,anon,authenticated;
 grant execute on function public.mini_verified_adult(uuid) to authenticated;
 insert into public.profiles(id,role) values ('${school}','teacher'),('${physical}','teacher'),('${creator}',null),('${restricted}',null),('${other}',null);
 insert into public.mini_creator_clearances values ('${creator}','1990-01-01',null);
 `)
 for(const file of ['supabase/migrations/20261104102630_vibetutor_core.sql','supabase/migrations/20261119111134_vibeme_character_projection.sql','docs/vibetutor/online-publication.candidate.sql'])await db.exec(readFileSync(file,'utf8'))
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
 console.log('PASS: Online publication isolation, owner boundaries, anonymous reads, arbitrary expertise, revocation and private field exclusion')
}finally{await db.close()}
