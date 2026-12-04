import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createLiveFixture, installUniversalViberFixture } from './live-classroom-test-fixture.mjs'
const migration = name => readFileSync(new URL('../supabase/migrations/'+name, import.meta.url), 'utf8')
const {db,id,parent} = await createLiveFixture({publicStudio:true,learning:true})
const old=id(191), adult=id(192), duplicate=id(193), minor=id(194), emailOnly=id(195)
let checks=0
try {
  await db.query("insert into profiles(id,account_status,role,date_of_birth) values ($1,'active',null,'1980-01-01'),($2,'active',null,null),($3,'active',null,null),($4,'active',null,null),($5,'active',null,null)",[old,adult,duplicate,minor,emailOnly])
  await installUniversalViberFixture(db,[old,adult,duplicate,minor,emailOnly].map((account,i)=>({account,identity:id(210+i),verified:false})),parent)
  await db.exec(`alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column created_at timestamptz;
  alter table auth.identities add column identity_data jsonb;
  update auth.users set email=id::text||'@example.test',email_confirmed_at=now(),created_at=now();
  update auth.identities a set identity_data=jsonb_build_object('email_verified',true,'email',u.email) from auth.users u where a.user_id=u.id;
  update profiles set full_name='Existing profile';
  create table public.global_public_profiles(profile_id uuid primary key,username text);
  create function public.get_my_auth_access_state() returns jsonb language sql stable security definer set search_path='' as $$select jsonb_build_object('account_status',account_status,'is_anonymized',is_anonymized) from public.profiles where id=auth.uid()$$;`)
  const identity=migration('20261123090000_unified_identity_foundation.sql');await db.exec(identity.slice(identity.indexOf('create table public.vs_username_reservations'),identity.indexOf('alter table public.vs_identities enable')))
  const provision=migration('20261202110000_v3_person_identity_provisioning.sql');await db.exec(provision.slice(provision.indexOf('create or replace function public.vs_provision_person_identity'),provision.indexOf("-- Supabase's auth.users trigger")))
  await db.query("update auth.users set created_at=now()-interval '2 days' where id=$1",[old]);await db.query("update auth.identities set provider='email' where user_id=$1",[emailOnly]);await db.query("update vs_identities set username='existing_user' where auth_user_id=$1",[old]);
  await db.exec(migration('20261203173028_v3_canonical_onboarding.sql'))
  await db.exec(migration('20261204124237_v3_private_interests.sql'))
  const as=async(who,query,params=[])=>{await db.exec('set role authenticated');try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who]);return (await db.query(query,params)).rows[0]?.result}finally{await db.exec('reset role')}}
  const state=who=>as(who,'select public.v3_onboarding_state() as result')
  const availability=(who,name)=>as(who,'select public.v3_onboarding_username_available($1) as result',[name])
  const versions={terms:'test-terms',community:'test-community',privacy:'test-privacy'}
  const complete=(who,name,handle,dob,v=versions)=>as(who,'select public.v3_complete_onboarding($1,$2,$3,$4::jsonb) as result',[name,handle,dob,JSON.stringify(v)])
  assert.deepEqual(await state(adult),{enabled:false});checks++
  await db.exec("update private.v3_onboarding_release set activated_at=now()-interval '1 day',terms_version='test-terms',community_version='test-community',privacy_version='test-privacy'")
  assert.deepEqual((await state(old)).missing,{displayName:false,username:false,birthDate:false,policies:true});checks++
  assert.deepEqual((await state(adult)).missing,{displayName:true,username:true,birthDate:true,policies:true});checks++
  assert.equal((await db.query("select vibe_live.host_allowed($1,'open',null,null,null) as allowed",[adult])).rows[0].allowed,false);assert.equal((await db.query("select vibe_live.host_allowed($1,'open',null,null,null) as allowed",[old])).rows[0].allowed,true);checks++
  assert.equal(await as(adult,'select public.vibe_live_learning_age(true) as result'),'confirm');assert.equal((await state(adult)).missing.birthDate,true);assert.equal((await db.query('select vibe_live.eligible_person($1) as allowed',[id(211)])).rows[0].allowed,false);checks++
  await assert.rejects(as(adult,'select private.v3_record_learning_age_confirmation(auth.uid()) as result'));checks++
  await db.query("update auth.users set created_at=now()-interval '2 days' where id=$1",[duplicate]);assert.equal(await as(duplicate,'select public.vibe_live_learning_age(true) as result'),'confirm');assert.equal((await state(duplicate)).missing.birthDate,true);await db.query("update auth.users set created_at=now() where id=$1",[duplicate]);checks++
  assert.equal(await availability(adult,'admin'),false);assert.equal(await availability(adult,'EXISTING_USER'),false);assert.equal(await availability(adult,'new_adult'),true);checks++
  await assert.rejects(complete(adult,'New adult','new_adult','1990-01-01',{...versions,terms:'stale'}));assert.equal((await state(adult)).missing.username,true);checks++
  const withInterests=(who,name,handle,dob,topics)=>as(who,'select public.v3_complete_onboarding_with_interests($1,$2,$3,$4::jsonb,$5::text[]) as result',[name,handle,dob,JSON.stringify(versions),topics])
  await assert.rejects(withInterests(adult,'New adult','new_adult','1990-01-01',['unknown']));assert.equal((await state(adult)).missing.username,true);checks++
  assert.deepEqual(await withInterests(adult,'New adult','new_adult','1990-01-01',['education','science']),{ok:true});assert.deepEqual(await as(adult,'select public.v3_my_interests() as result'),['education','science']);checks++
  await assert.rejects(as(duplicate,'select public.v3_my_interests() as result'));await assert.rejects(as(duplicate,"select public.v3_set_my_interests(array['music']) as result"));checks++
  await assert.rejects(as(adult,"select public.v3_set_my_interests(array['science','science']) as result"));assert.deepEqual(await as(adult,'select public.v3_my_interests() as result'),['education','science']);checks++
  assert.deepEqual(await as(adult,"select public.v3_set_my_interests(array['music']) as result"),{ok:true});assert.deepEqual(await as(adult,'select public.v3_my_interests() as result'),['music']);checks++
  assert.deepEqual(await as(adult,"select public.v3_set_my_interests(array[]::text[]) as result"),{ok:true});assert.deepEqual(await as(adult,'select public.v3_my_interests() as result'),[]);checks++
  assert.deepEqual(await complete(adult,'New adult','new_adult','1990-01-01'),{ok:true});assert.equal((await state(adult)).complete,true);checks++
  assert.equal(await as(adult,'select public.vibe_live_learning_age(false) as result'),'eligible');checks++
  assert.equal((await db.query("select vibe_live.host_allowed($1,'open',null,null,null) as allowed",[adult])).rows[0].allowed,true);assert.equal((await db.query('select vibe_live.eligible_person($1) as allowed',[id(211)])).rows[0].allowed,true);checks++
  assert.deepEqual(await complete(adult,'Overwrite','hijack','2019-01-01'),{ok:true});assert.equal((await db.query('select full_name from profiles where id=$1',[adult])).rows[0].full_name,'New adult');checks++
  assert.equal(await availability(duplicate,'NEW_ADULT'),false);await assert.rejects(complete(duplicate,'Other','NEW_ADULT','1990-01-01'));assert.equal((await state(duplicate)).missing.username,true);checks++
  assert.deepEqual(await complete(old,'Overwrite','hijack','2019-01-01'),{ok:true});assert.equal((await db.query('select username from vs_identities where auth_user_id=$1',[old])).rows[0].username,'existing_user');assert.equal((await db.query('select full_name from profiles where id=$1',[old])).rows[0].full_name,'Existing profile');checks++
  assert.deepEqual(await complete(minor,'Minor','minor_user','2020-01-01'),{ok:false,code:'age_blocked'});assert.equal((await state(minor)).blocked,true);assert.equal(await as(minor,'select public.vibe_live_learning_age(true) as result'),'blocked');assert.deepEqual(await complete(minor,'Minor','minor_user','1990-01-01'),{ok:false,code:'age_blocked'});checks++
  await assert.rejects(state(emailOnly));checks++
  // Missing person identity is repaired by the existing self-scoped authority.
  // Incomplete legacy learner setup remains restricted pending genuine review.
  const recovery=id(196)
  await db.query("insert into auth.users(id,email,email_confirmed_at,created_at) values($1,$1::uuid::text||'@example.test',now(),now())",[recovery])
  await db.query("insert into profiles(id,account_status,role,full_name) values($1,'active',null,'Recovery account')",[recovery])
  await db.query("insert into auth.identities(user_id,provider,identity_data) values($1,'google',jsonb_build_object('email_verified',true,'email',$1::uuid::text||'@example.test'))",[recovery])
  assert.equal((await db.query("select count(*)::int as n from vs_identities where auth_user_id=$1",[recovery])).rows[0].n,0)
  assert.equal((await state(recovery)).missing.birthDate,true)
  assert.equal((await db.query("select count(*)::int as n from vs_identities where auth_user_id=$1 and kind='person'",[recovery])).rows[0].n,1)
  await state(recovery)
  assert.equal((await db.query("select count(*)::int as n from vs_identities where auth_user_id=$1",[recovery])).rows[0].n,1);checks++
  await db.query("insert into independent_learner_identities(user_id,account_state,age_band,learner_email_verified_at) values($1,'restricted','unconfirmed',now())",[recovery])
  assert.equal((await state(recovery)).blocked,true)
  assert.equal(await as(recovery,'select public.vibe_live_learning_age(true) as result'),'blocked')
  assert.deepEqual(await complete(recovery,'Recovery account','recovery_user','1990-01-01'),{ok:false,code:'age_blocked'})
  assert.equal((await db.query("select age_band from independent_learner_identities where user_id=$1",[recovery])).rows[0].age_band,'unconfirmed');checks++

  // The migration declares owner-only access: verify RLS, every direct table grant,
  // and actual denied reads for both API roles, even after successful onboarding.
  for (const table of ['v3_onboarding_release','v3_onboarding_receipts','v3_onboarding_policy_events']) {
    const qualified='private.'+table
    assert.equal((await db.query("select relrowsecurity from pg_class where oid=$1::regclass",[qualified])).rows[0].relrowsecurity,true)
    for (const role of ['authenticated','anon']) {
      for (const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) {
        assert.equal((await db.query('select has_table_privilege($1,$2,$3) as allowed',[role,qualified,privilege])).rows[0].allowed,false,role+' '+privilege+' '+qualified)
      }
      await db.exec('set role '+role)
      try { await assert.rejects(db.query('select * from '+qualified),err=>err.code==='42501') }
      finally { await db.exec('reset role') }
    }
    checks++
  }
  assert.equal((await db.query('select date_of_birth from profiles where id=$1',[adult])).rows[0].date_of_birth,null);checks++
  await db.exec('set role anon');try{await assert.rejects(db.query('select public.v3_onboarding_state()'));await assert.rejects(db.query('select public.v3_my_interests()'));await assert.rejects(db.query("select public.v3_set_my_interests(array['music'])"))}finally{await db.exec('reset role')}checks++
  assert.equal((await db.query('select count(*)::int as n from private.v3_onboarding_policy_events where user_id=$1',[adult])).rows[0].n,1);checks++
  await db.exec("update private.v3_onboarding_release set terms_version='test-terms-2'");assert.deepEqual((await state(adult)).missing,{displayName:false,username:false,birthDate:false,policies:true});assert.equal((await state(adult)).initialComplete,true);assert.equal((await db.query("select vibe_live.host_allowed($1,'open',null,null,null) as allowed",[adult])).rows[0].allowed,true);checks++
  console.log(`${checks}/${checks} onboarding database assurance cases passed (disposable fixture)`)
} finally { await db.close() }
