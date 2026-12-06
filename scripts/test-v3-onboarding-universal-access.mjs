import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createLiveFixture, installUniversalViberFixture } from './live-classroom-test-fixture.mjs'
const migration = name => readFileSync(new URL('../supabase/migrations/'+name, import.meta.url), 'utf8')
const {db,id,parent,rpc,a,cls} = await createLiveFixture({publicStudio:true,learning:true})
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

  // Additional schema fields from the legacy learner account authority.
  await db.exec("alter table public.independent_learner_identities add column if not exists guardian_consent_request_id uuid, add column if not exists created_at timestamptz, add column if not exists updated_at timestamptz; create table if not exists public.learner_guardian_consent_requests(learner_user_id uuid)");
  await db.exec(identity.slice(identity.indexOf('create table public.vs_managed_learners'),identity.indexOf('create table public.vs_username_reservations')))
  await db.exec(migration('20261204010406_v3_adult_learning_admission_legacy_identity.sql'))
  await db.exec(migration('20261205181140_v3_pilot_legacy_default_access.sql'))
  await db.exec(migration('20261205070500_v3_classroom_canonical_username_projection.sql'))
  // Rebuild the actual command/visibility migration; unrelated discovery views depend on catalog tables outside this fixture.
  const discovery=migration('20261203130814_v3_classroom_discovery_visibility.sql');await db.exec(discovery.slice(0,discovery.indexOf('-- Only explicitly published open'))+'\ncommit;')
  await db.exec(migration('20261203172500_v3_classroom_continuity.sql'))
  await db.query("insert into public.students(id,profile_id,name) values($1,$2,'Historical student'),($3,$4,'Legacy association')",[id(230),old,id(231),duplicate])
  await db.query("insert into public.independent_learner_identities(user_id,account_state,learner_email_verified_at,age_band,created_at,updated_at) select id,'restricted',email_confirmed_at,'unconfirmed',created_at,created_at from auth.users where id=$1",[duplicate])
  await db.query("update profiles set date_of_birth='2020-01-01' where id=$1",[minor])
  await db.exec(migration('20261206050438_v3_universal_classroom_access.sql'))
  const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0]
  const allowed=key=>scalar('select vibe_live.ordinary_classroom_person($1)',[key])
  const key=(user,room,mode)=>scalar('select vibe_live.room_participant_key($1,$2,$3)',[user,room,mode])
  const check=async(label,fn)=>{await fn();checks++;console.log('PASS '+label)}
  await check('ordinary unknown-age account is eligible without adult attestation',async()=>{
    assert.equal(await allowed(id(211)),true)
    assert.equal(await scalar('select vibe_live.adult_learning_status($1)',[adult]),'confirm')
  })
  await check('legacy affiliation does not exclude canonical person',async()=>{
    assert.equal(await key(old,null,'open'),id(210))
    assert.equal(await key(duplicate,null,'open'),id(212))
    assert.equal(await allowed(id(212)),true)
    assert.equal(await scalar('select vibe_live.adult_learning_status($1)',[duplicate]),'blocked')
  })
  await check('known minor, explicit suspension, anonymization, and unauthenticated identity fail closed',async()=>{
    assert.equal(await allowed(id(213)),false)
    await db.query("update profiles set account_status='suspended' where id=$1",[adult])
    assert.equal(await allowed(id(211)),false)
    await db.query("update profiles set account_status='active',is_anonymized=true where id=$1",[adult])
    assert.equal(await allowed(id(211)),false)
    await db.query("update profiles set is_anonymized=false where id=$1",[adult])
    assert.equal(await key(null,null,'open'),null)
  })
  await check('genuine modified restriction remains blocked',async()=>{
    await db.query("update independent_learner_identities set updated_at=created_at+interval '1 second' where user_id=$1",[duplicate])
    assert.equal(await allowed(id(212)),false)
    await db.query("update independent_learner_identities set updated_at=created_at where user_id=$1",[duplicate])
  })
  await check('institutional identity does not change',async()=>{
    assert.equal(await key(a,null,'school'),id(30))
    assert.equal(await key(adult,null,'school'),null)
  })
  const room=await rpc(parent,'start',null,null,{mode:'open',title:'Universal invitation fixture'},null)
  const command=(who,action,payload={})=>rpc(who,action,room.id,null,payload,null)
  await check('unknown-age and legacy-associated accounts request admission, with no role or age write',async()=>{
    for(const [user,person] of [[adult,id(211)],[old,id(210)],[duplicate,id(212)]]){
      assert.equal((await command(user,'wait_request')).status,'pending')
      await assert.rejects(command(user,'join'),/live_waiting_approval_required/)
      assert.equal(await key(user,room.id,'open'),person)
    }
    await assert.rejects(command(minor,'wait_request'),/live_not_authorized/)
    await assert.rejects(rpc(adult,'wait_request',id(998),null,{},null),/live_not_authorized/)
  })
  await check('teacher admission binds one participant per account and repeat join is idempotent',async()=>{
    for(const [user,person] of [[adult,id(211)],[old,id(210)],[duplicate,id(212)]]){
      await command(parent,'wait_decide',{studentId:person,admit:true})
      await command(user,'join'); await command(user,'join')
      assert.equal(await scalar('select count(*)::int from vibe_live.participants where session_id=$1 and person_identity_id=$2',[room.id,person]),1)
      assert.equal((await command(user,'get')).id,room.id)
    }
    await assert.rejects(db.query('insert into vibe_live.waiting_requests(session_id,student_id) values($1,$2)',[room.id,id(230)]),/live_identity_conflict/)
  })
  await check('ordinary learning does not grant direct adult contact',async()=>{
    await assert.rejects(command(adult,'dm_list'),/live_not_authorized/)
    await assert.rejects(command(parent,'dm_list',{studentId:id(211)}),/live_not_authorized/)
    await assert.rejects(command(adult,'breakout_list'),/live_breakout_unavailable/)
  })
  const mesh=async(user,client)=>{await db.exec('set role authenticated');try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);return (await db.query("select public.vibe_live_mesh($1,null,'join',$2,null,null,null) as result",[room.id,client])).rows[0].result}finally{await db.exec('reset role')}}
  await check('admitted legacy-associated personal identity resolves in audio signaling',async()=>{
    assert.equal((await mesh(parent,id(240))).role,'teacher')
    assert.equal((await mesh(duplicate,id(241))).role,'learner')
    assert.equal(await scalar('select count(*)::int from vibe_live.mesh_pilot_seats where room_id=$1 and student_id=$2',[room.id,id(212)]),1)
  })
  await check('new internal helpers remain inaccessible directly',async()=>{
    for(const role of ['anon','authenticated'])for(const name of ['vibe_live.ordinary_classroom_person(uuid)','vibe_live.room_participant_key(uuid,uuid,text)'])
      assert.equal(await scalar('select has_function_privilege($1,$2,\'execute\')',[role,name]),false)
  })
  console.log(checks+' actual isolated universal classroom policy cases passed')
}finally{await db.close()}
