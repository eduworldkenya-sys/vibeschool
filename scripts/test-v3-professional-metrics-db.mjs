import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
let PGlite
const pgliteModule=process.env.PORTFOLIO_PGLITE_MODULE||((process.env.PRO_PUBLISH_TEST_MODULES||'/tmp/pro-pub-test/node_modules')+'/@electric-sql/pglite')
try{({PGlite}=await import('@electric-sql/pglite'))}
catch{({PGlite}=require(pgliteModule))}

const db=new PGlite()
const owner='00000000-0000-4000-8000-000000000001'
const follower='00000000-0000-4000-8000-000000000002'
const outsider='00000000-0000-4000-8000-000000000003'
const pub='10000000-0000-4000-8000-000000000001'
const privatePub='10000000-0000-4000-8000-000000000002'
const migration=readFileSync(new URL('../supabase/migrations/20261202151516_onlineteacherv3_professional_metrics.sql',import.meta.url),'utf8')

await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create type public.account_status as enum ('active','suspended');
 create table public.profiles(id uuid primary key, account_status public.account_status not null, is_anonymized boolean not null default false);
 create table public.vs_identities(auth_user_id uuid, kind text, username text);
 create table public.global_public_profiles(
  profile_id uuid primary key, username text, display_name text, professional_public boolean not null default false,
  professional_headline text, professional_skills text, professional_location text, professional_available boolean not null default false,
  professional_rate text, professional_link text,
  constraint global_public_profiles_professional_contact_ck check (true)
 );
 create table public.global_profile_follows(follower_id uuid, followed_id uuid);
 create table public.vibe_publications(id uuid primary key, author_id uuid not null, format text, title text, description text default '', status text, tags text[], pricing jsonb default '{"type":"free"}', cbc_aligned boolean default false, published_at timestamptz default now(), updated_at timestamptz default now());
 create table public.vibe_publication_views(id uuid, publication_id uuid, viewer_id uuid, viewed_at timestamptz default now());
 create table public.vibe_workspace_items(id uuid, viewer_id uuid, item_type text, publication_id uuid, chapter_id uuid, payload jsonb default '{}', created_at timestamptz default now());
`)
await db.exec(migration)
await db.query(`insert into public.profiles(id,account_status) values ($1,'active'),($2,'active'),($3,'active')`,[owner,follower,outsider])
await db.query(`insert into public.vs_identities values ($1,'person','teacherone')`,[owner])
await db.query(`insert into public.global_public_profiles(profile_id,username,display_name,professional_public,professional_qualifications,professional_subjects) values ($1,'teacherone','Teacher One',true,'BEd','Mathematics, Science')`,[owner])
await db.query(`insert into public.vibe_publications(id,author_id,format,title,status,tags) values ($1,$2,'vibepress','Published guide','published',array['vibepro_guide']),($3,$2,'vibepress','Private article','draft',array['vibepro_article']),($4,$5,'vibepress','Other author','published',array['vibepro_guide'])`,[pub,owner,privatePub,outsiderPub(),outsider])
await db.query(`insert into public.vibe_publication_views(id,publication_id,viewer_id) values (gen_random_uuid(),$1,$2),(gen_random_uuid(),$1,$3),(gen_random_uuid(),$4,$2)`,[pub,follower,outsider,outsiderPub()])
await db.query(`insert into public.vibe_workspace_items(id,viewer_id,item_type,publication_id) values (gen_random_uuid(),$2,'publication_save',$1),(gen_random_uuid(),$3,'publication_save',$1),(gen_random_uuid(),$2,'publication_save',$4)`,[pub,follower,outsider,outsiderPub()])
await db.query(`insert into public.global_profile_follows values ($2,$1),($3,$1),($1,$2)`,[owner,follower,outsider])

await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[owner])
const result=await db.query(`select public.v3_get_my_creator_metrics() as metrics`)
const metrics=result.rows[0].metrics
assert.equal(metrics.published_count,1)
assert.equal(metrics.views,2)
assert.equal(metrics.saves,2)
assert.equal(metrics.followers,2)
assert.equal(metrics.save_rate,100)
assert.equal(metrics.recent_activity.length,2)
assert.equal(metrics.recent_activity[0].title,'Private article')
const details=await db.query(`select * from public.global_get_public_professional_details('teacherone')`)
assert.equal(details.rows[0].qualifications,'BEd')
assert.equal(details.rows[0].subjects,'Mathematics, Science')
assert.equal(details.rows[0].publications[0].id,pub)
assert.equal(details.rows[0].publications[0].kind,'guide')
assert.equal(details.rows[0].is_owner,true)
await assert.rejects(db.query(`update public.global_public_profiles set professional_subjects='Mathematics, contact 0712345678' where profile_id=$1`,[owner]))
await db.query(`update public.global_public_profiles set professional_public=false where profile_id=$1`,[owner])
assert.equal((await db.query(`select * from public.global_get_public_professional_details('teacherone')`)).rows.length,0)
await assert.rejects(db.query(`set role anon; select public.v3_get_my_creator_metrics()`))
await db.close()
console.log('PASS: canonical profile privacy and authenticated author-only publication metrics, tested in disposable PGlite database.')

function outsiderPub(){return '10000000-0000-4000-8000-000000000003'}
