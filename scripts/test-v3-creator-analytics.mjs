import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {parseCreatorAnalyticsRange} from '../lib/vibe-intelligence/creatorAnalytics.ts'
const require = createRequire(import.meta.url)
const {PGlite}=require(process.env.ANALYTICS_PGLITE_MODULE || '@electric-sql/pglite')
const db=new PGlite()
const owner='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002'
const pub='10000000-0000-4000-8000-000000000001', foreign='10000000-0000-4000-8000-000000000002'
const mini='20000000-0000-4000-8000-000000000001'
const range=new URLSearchParams('from=2026-11-01&to=2026-11-04&grain=day')
const now=new Date('2026-12-02T12:00:00Z')
assert.deepEqual(parseCreatorAnalyticsRange(range,now),{p_from:'2026-11-01',p_to:'2026-11-04',p_grain:'day'})
assert.equal(parseCreatorAnalyticsRange(new URLSearchParams(),now),null)
for(const q of ['from=2026-11-01','from=2026-02-30&to=2026-03-04&grain=day','from=2026-11-01&to=2026-11-04&grain=day&grain=week','from=2026-11-04&to=2026-11-01&grain=day','from=2024-01-01&to=2026-11-01&grain=day','from=2026-12-01&to=2026-12-04&grain=day']) assert.throws(()=>parseCreatorAnalyticsRange(new URLSearchParams(q),now))
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create table public.vibe_publications(id uuid primary key, author_id uuid,status text,tags text[],published_at timestamptz,title text);
 create table public.vibe_publication_views(id uuid primary key,publication_id uuid,viewer_id uuid,viewed_at timestamptz);
 create table public.vibe_workspace_items(publication_id uuid,item_type text,created_at timestamptz);
 create table public.global_profile_follows(follower_id uuid,followed_id uuid,created_at timestamptz,primary key(follower_id,followed_id));
 create table public.mini_lessons(id uuid primary key,creator_id uuid,status text,published_at timestamptz,title text);
 create table public.mini_interactions(user_id uuid,mini_id uuid,kind text,created_at timestamptz,primary key(user_id,mini_id,kind));
 create table public.mini_comments(id uuid primary key,mini_id uuid,status text,created_at timestamptz);
 create table public.vibezone_opportunities(owner_id uuid,status text,published_at timestamptz);
 create function public.v3_get_my_creator_metrics() returns jsonb language sql as $$select '{"legacy":true}'::jsonb$$;
 insert into public.vibe_publications values ('${pub}','${owner}','published',array['vibepro_ebook'],'2026-11-01','Owner book'),('${foreign}','${other}','published',array['vibepro_article'],'2026-11-01','Other article');
 insert into public.vibe_publication_views values
 (gen_random_uuid(),'${pub}','${other}','2026-10-31T23:59:59Z'),
 (gen_random_uuid(),'${pub}','${other}','2026-11-01T00:00:00Z'),
 (gen_random_uuid(),'${pub}','${other}','2026-11-03T23:59:59Z'),
 (gen_random_uuid(),'${pub}','${other}','2026-11-04T00:00:00Z'),
 (gen_random_uuid(),'${pub}',null,'2026-11-02'),
 (gen_random_uuid(),'${foreign}','${owner}','2026-11-02');
 insert into public.vibe_workspace_items values ('${pub}','publication_save','2026-11-02');
 insert into public.global_profile_follows values ('${other}','${owner}','2026-11-02');
 insert into public.mini_lessons values ('${mini}','${owner}','approved','2026-11-01','Owner Mini');
 insert into public.mini_interactions values ('${other}','${mini}','like','2026-11-02'),('${other}','${mini}','save','2026-11-02');
 insert into public.mini_comments values (gen_random_uuid(),'${mini}','approved','2026-11-02'),(gen_random_uuid(),'${mini}','pending','2026-11-02'),(gen_random_uuid(),'${mini}','hidden','2026-11-02');
 insert into public.vibezone_opportunities values ('${owner}','published','2026-11-02'),('${other}','published','2026-11-02');
`)
await db.exec(readFileSync(new URL('../supabase/migrations/20261202202000_v3_creator_analytics.sql',import.meta.url),'utf8'))
await db.exec("set role authenticated; set time zone 'Africa/Nairobi'")
const call=async(grain='day')=>(await db.query("select public.v3_get_my_creator_metrics('2026-11-01','2026-11-04',$1) as out",[grain])).rows[0].out
await assert.rejects(call(),/Authentication required/)
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
let x=await call()
assert.equal(x.current.publication_views,2)
assert.equal(x.previous.publication_views,1)
assert.equal(x.current.retained_publication_saves,1)
assert.equal(x.current.retained_new_followers,1)
assert.equal(x.current.retained_mini_likes,1)
assert.equal(x.current.retained_mini_saves,1)
assert.equal(x.snapshot.published_teaching_opportunities,1)
assert.equal(x.current.approved_mini_comments,1)
assert.equal(x.current.opportunities_published,1)
assert.deepEqual(x.top_publications,[{id:pub,title:'Owner book',kind:'ebook',views:2,previous_views:1,saves:1}])
assert.deepEqual(x.top_minis,[{id:mini,title:'Owner Mini',likes:1,saves:1,comments:1}])
assert.equal(x.series.length,3)
assert.equal(x.series[1].metrics.publication_views,0)
assert.equal(x.series.reduce((n,v)=>n+v.metrics.publication_views,0),2)
assert.ok(x.unavailable.includes('unique_viewers'))
assert.ok(!JSON.stringify(x).includes(other))
assert.equal((await call('week')).series.length,2)
assert.equal((await call('month')).series.length,1)
await assert.rejects(call('hour'),/Invalid analytics range/)
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other])
x=await call()
assert.equal(x.current.publication_views,1)
assert.equal(x.current.retained_mini_likes,0)
assert.equal(x.snapshot.followers,0)
assert.equal(x.current.approved_mini_comments,0)
assert.equal(x.top_minis.length,0)
assert.equal(x.top_publications[0].id,foreign)
assert.deepEqual((await db.query('select public.v3_get_my_creator_metrics() as out')).rows[0].out,{legacy:true})
await db.exec('reset role; set role anon')
await assert.rejects(call(),/permission denied/)
await db.close()
console.log('PASS: date validation, UTC boundaries, prior periods, daily/weekly/monthly buckets, retained interaction counts, owner isolation, anonymous denial, legacy RPC, zero and unavailable semantics')
