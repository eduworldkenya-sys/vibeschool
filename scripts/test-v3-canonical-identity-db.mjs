import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const modulePath = process.env.V3_IDENTITY_PGLITE_MODULE || '/tmp/v3-identity-test/node_modules/@electric-sql/pglite/dist/index.js'
const { PGlite } = await import(pathToFileURL(modulePath).href)
const migration = readFileSync('supabase/migrations/20261202110000_v3_person_identity_provisioning.sql', 'utf8')
const db = new PGlite()

const ids = {
  google: '10000000-0000-4000-8000-000000000001',
  email: '10000000-0000-4000-8000-000000000002',
  suspended: '10000000-0000-4000-8000-000000000003',
  anonymized: '10000000-0000-4000-8000-000000000004',
  newGoogle: '10000000-0000-4000-8000-000000000005',
  newOther: '10000000-0000-4000-8000-000000000006',
}

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create type public.account_status as enum ('active','restricted','suspended','anonymized');
    create table auth.users (
      id uuid primary key,
      email text,
      email_confirmed_at timestamptz,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      raw_app_meta_data jsonb not null default '{}'::jsonb
    );
    create table auth.identities (
      user_id uuid not null references auth.users(id),
      provider text not null,
      identity_data jsonb not null default '{}'::jsonb,
      primary key(user_id,provider)
    );
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      full_name varchar(200) not null default '',
      role text,
      account_status public.account_status not null default 'active',
      is_anonymized boolean not null default false
    );
    create table public.vs_identities (
      id uuid primary key default gen_random_uuid(),
      auth_user_id uuid unique references auth.users(id) on delete cascade,
      username text unique,
      display_name text,
      kind text not null check(kind in ('person','managed_learner')),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      check ((kind='person' and auth_user_id is not null) or (kind='managed_learner' and auth_user_id is null))
    );
    create table public.vs_username_reservations(username text primary key);
    create table public.global_public_profiles(profile_id uuid primary key, username text unique, display_name text);
    create table public.signup_provisioning_failures(
      id bigint generated always as identity primary key,
      user_id uuid, email text, attempted_role text, error_message text
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    create function public.get_my_auth_access_state() returns jsonb language sql stable security definer set search_path='' as $$
      select jsonb_build_object('account_status',p.account_status::text,'is_anonymized',p.is_anonymized)
      from public.profiles p where p.id=auth.uid()
    $$;
    grant execute on function public.get_my_auth_access_state() to authenticated;
    alter table public.vs_identities enable row level security;
    grant select on public.vs_identities to authenticated;
    create policy identity_owner_read on public.vs_identities for select to authenticated using(auth_user_id=auth.uid());
  `)

  for (const [id, provider, state, anonymized] of [
    [ids.google, 'google', 'active', false],
    [ids.email, 'email', 'active', false],
    [ids.suspended, 'google', 'suspended', false],
    [ids.anonymized, 'google', 'active', true],
  ]) {
    await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3::jsonb)', [id, `${provider}-${id.slice(-2)}@example.test`, JSON.stringify({provider})])
    await db.query('insert into public.profiles(id,full_name,role,account_status,is_anonymized) values($1,$2,$3,$4,$5)', [id, 'Existing User', null, state, anonymized])
    await db.query('insert into auth.identities(user_id,provider,identity_data) values($1,$2,$3::jsonb)', [id, provider, JSON.stringify({email_verified:true,email:`${provider}-${id.slice(-2)}@example.test`})])
  }

  await db.exec(migration)
  await db.exec('create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user()')

  const backfill = await db.query('select auth_user_id,username,kind from public.vs_identities order by auth_user_id')
  assert.equal(backfill.rows.length, 1, 'only an eligible confirmed active Google account is backfilled')
  assert.equal(backfill.rows[0].auth_user_id, ids.google)
  assert.equal(backfill.rows[0].username, null, 'backfill never invents a username')
  assert.equal(backfill.rows[0].kind, 'person')

  const firstId = (await db.query('select public.vs_provision_person_identity($1) as id', [ids.google])).rows[0].id
  const secondId = (await db.query('select public.vs_provision_person_identity($1) as id', [ids.google])).rows[0].id
  assert.equal(firstId, secondId, 'duplicate provisioning is idempotent')
  assert.equal((await db.query('select count(*)::int as n from public.vs_identities where auth_user_id=$1', [ids.google])).rows[0].n, 1)

  for (const [id, provider] of [[ids.newGoogle, 'google'], [ids.newOther, 'email']]) {
    await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data) values($1,$2,now(),$3::jsonb,$4::jsonb)', [id, `${provider}-new@example.test`, JSON.stringify({full_name:'New Person'}), JSON.stringify({provider})])
    const result = await db.query('select p.role,p.account_status::text as status,p.is_anonymized,i.username,i.kind from public.profiles p join public.vs_identities i on i.auth_user_id=p.id where p.id=$1', [id])
    assert.deepEqual(result.rows[0], {role:null,status:'active',is_anonymized:false,username:null,kind:'person'})
  }

  await db.exec("select set_config('request.jwt.claim.sub','" + ids.google + "',false); set role authenticated")
  const claimed = await db.query("select public.vs_claim_my_username('Owner_Handle') as identity")
  assert.equal(claimed.rows[0].identity.username, 'owner_handle', 'owner-selected usernames are normalized and claimed through canonical authority')
  const ensured = await db.query('select public.vs_ensure_my_person_identity() as identity')
  assert.equal(ensured.rows[0].identity.username, 'owner_handle')
  await db.exec("select set_config('request.jwt.claim.sub','" + ids.email + "',false)")
  await assert.rejects(db.query("select public.vs_claim_my_username('owner_handle')"), /Username unavailable/i, 'canonical username uniqueness rejects a claim from another owner')
  await db.exec("select set_config('request.jwt.claim.sub','" + ids.google + "',false)")
  await assert.rejects(db.query('select public.vs_provision_person_identity($1)', [ids.email]), /permission denied/i, 'authenticated users cannot provision another account')
  assert.equal((await db.query('select * from public.vs_identities where auth_user_id=$1', [ids.email])).rows.length, 0, 'RLS hides another account identity')
  await db.exec('reset role')

  await db.exec('set role anon')
  await assert.rejects(db.query('select public.vs_ensure_my_person_identity()'), /permission denied/i, 'anonymous users cannot run self provisioning')
  await db.exec('reset role')

  await db.exec("update public.profiles set account_status='suspended' where id='" + ids.suspended + "'")
  await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','" + ids.suspended + "',false)")
  await assert.rejects(db.query('select public.vs_ensure_my_person_identity()'), /Account unavailable/i, 'suspended accounts cannot self-repair access')
  await db.exec('reset role')

  // Load the real opportunity table, owner policies, canonical predicate and
  // RPC definitions from the historical migration; do not mock authorization.
  const opportunities = readFileSync('supabase/migrations/20261201202239_vibezone_opportunities.sql','utf8')
  const slice = (start,end) => {
    const a=opportunities.indexOf(start),b=opportunities.indexOf(end)
    assert.ok(a>=0 && b>a)
    return opportunities.slice(a,b)
  }
  await db.exec('create schema private; revoke all on schema private from public,anon,authenticated;')
  await db.exec(slice('create table if not exists public.vibezone_opportunities','-- Reuse the canonical personal workspace'))
  await db.exec(slice('create or replace function private.vibezone_v3_account_active','create or replace function public.vibezone_list_opportunities'))
  await db.exec(slice('create or replace function public.vibezone_create_opportunity','create or replace function public.vibezone_set_opportunity_saved'))
  await db.exec(readFileSync('supabase/migrations/20261202225140_v3_provider_independent_opportunity_identity.sql','utf8'))
  const request='20000000-0000-4000-8000-000000000001'
  async function asAccount(id,fn){
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||''])
    await db.exec('set role authenticated')
    try{return await fn()}finally{await db.exec('reset role')}
  }
  const create=(id,requestId=request,publish=false)=>db.query("select public.vibezone_create_opportunity($1,$2,'project','Test project','Learning project','Skills',$3,$3) as id",[id,requestId,publish])
  const draftIds=[]
  for(const [id,role] of [[ids.google,'teacher'],[ids.email,'student'],[ids.newOther,'parent'],[ids.newGoogle,null]]){
    await db.query('update public.profiles set role=$2 where id=$1',[id,role])
    await asAccount(id,async()=>{
      await db.query('select public.vs_ensure_my_person_identity()')
      const d=await create(id)
      draftIds.push(d.rows[0].id)
      assert.equal((await create(id)).rows[0].id,d.rows[0].id,'request retries remain idempotent')
      await assert.rejects(db.query('select private.vibezone_v3_account_active($1)',[id]),/permission denied/i)
    })
  }
  assert.equal(new Set(draftIds).size,4)
  await asAccount(ids.email,async()=>{
    await assert.rejects(create(ids.google),/account required/i)
    await assert.rejects(db.query("select public.vibezone_update_opportunity($1,$2,'project','Changed','Changed details','')",[ids.email,draftIds[0]]),/Opportunity unavailable/i)
    await assert.rejects(db.query('select public.vibezone_publish_opportunity($1,$2,false)',[ids.email,draftIds[1]]),/confirmation required/i)
    await assert.rejects(db.query('select public.vibezone_publish_opportunity($1,$2,true)',[ids.email,draftIds[1]]),/canonical username/i)
    await db.query("select public.vs_claim_my_username('verified_email_owner')")
    assert.equal((await db.query('select public.vibezone_publish_opportunity($1,$2,true) as ok',[ids.email,draftIds[1]])).rows[0].ok,true)
    await assert.rejects(db.query('select * from public.vibezone_opportunities'),/permission denied/i)
  })
  await db.query("update auth.users set email_confirmed_at=null where id=$1",[ids.newOther])
  // Materialize denied account identities as historical rows so the status and
  // confirmation checks, not simply missing identity rows, are exercised.
  for(const id of [ids.suspended,ids.anonymized])await db.query("insert into public.vs_identities(auth_user_id,kind) values($1,'person') on conflict do nothing",[id])
  for(const id of [ids.suspended,ids.anonymized,ids.newOther])await asAccount(id,async()=>{await assert.rejects(create(id),/account required/i)})
  await asAccount(null,async()=>{await assert.rejects(create(ids.email),/account required/i)})
  assert.equal((await db.query('select count(*)::int as n from public.vibezone_opportunities')).rows[0].n,4)
  console.log('Provider-independent opportunity RPC regressions passed: four role/provider combinations, persistent idempotent drafts, publishing/username checks, cross-account denial, private helper grants, and suspended/anonymized/unconfirmed/unauthenticated rejection.')
  console.log('V3 canonical identity DB regressions passed: existing backfill, new auth users, idempotency, chosen username preservation, RLS, grants, and status denial.')
} finally {
  await db.close()
}
