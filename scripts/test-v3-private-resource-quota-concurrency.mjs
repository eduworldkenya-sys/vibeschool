// Actual multi-connection PostgreSQL test, on a disposable local-only database.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {isIP} from 'node:net'
const host='127.0.0.1',port='55432',database='viberesource_quota_test'
const actor='12345678-1234-1234-1234-123456789abc'
const bucket='vibe-live-studio-private',mime='image/png'
const hash=c=>c.repeat(64),name=c=>actor+'/'+hash(c)+'.png'
function sql(body){
 return new Promise((resolve,reject)=>{
  const p=spawn('psql',['-X','-v','ON_ERROR_STOP=1','-At','-h',host,'-p',port,'-U','postgres','-d',database],{env:{...process.env,PGOPTIONS:''}})
  let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',reject)
  p.on('close',code=>code===0?resolve(out.trim()):reject(Error(err||'psql exited '+code)));p.stdin.end(body)
 })
}
function as(body){return "set role authenticated; select set_config('request.jwt.claim.sub','"+actor+"',false); "+body}
function reserve(c,n){return "select public.viberesource_quota_command('reserve', '"+JSON.stringify({expectedOwner:actor,hash:hash(c),mime,byteSize:n})+"'::jsonb);"}
function insert(c,n){return "insert into storage.objects(bucket_id,name,metadata,version) values('"+bucket+"','"+name(c)+"','"+JSON.stringify({size:n,mimetype:mime})+"','1');"}
// The client still connects only to the fixed loopback port. On GitHub
// Actions the server sees its own Docker bridge address, not the host IP.
// Require the exact address of the CI-created service, never an arbitrary subnet.
const expectedServerIP=process.env.QUOTA_TEST_SERVER_IP||'127.0.0.1'
assert.ok(process.env.GITHUB_ACTIONS!=='true'||process.env.QUOTA_TEST_SERVER_IP,'CI must supply the exact disposable service address')
assert.equal(isIP(expectedServerIP),4,'disposable server address must be IPv4')
const result=await sql("select current_database()||':'||host(inet_server_addr());")
assert.equal(result,database+':'+expectedServerIP,'connected server must be the exact disposable fixture')
assert.equal(await sql("select count(*) from pg_namespace where nspname in ('vibe_live','storage','auth');"),'0','test database must be fresh')
await sql(`
CREATE ROLE authenticated; CREATE ROLE anon;
CREATE SCHEMA auth; CREATE SCHEMA vibe_live; CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth,vibe_live,storage TO authenticated;
CREATE TABLE public.profiles(id uuid primary key);
INSERT INTO public.profiles VALUES('${actor}');
CREATE FUNCTION vibe_live.studio_file_owner() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select exists(select 1 from public.profiles where id=auth.uid())$$;
CREATE TABLE storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,version text,unique(bucket_id,name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated;
CREATE POLICY test_owner_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK(split_part(name,'/',1)=auth.uid()::text);
CREATE POLICY test_owner_read ON storage.objects FOR SELECT TO authenticated USING(split_part(name,'/',1)=auth.uid()::text);
`)
await sql(readFileSync(new URL('../supabase/migrations/20261202201341_v3_private_resource_quota.sql',import.meta.url),'utf8'))
await sql(as("select public.viberesource_quota_command('status');"))
await sql("update vibe_live.resource_storage_accounts set quota_bytes=1000 where owner_id='"+actor+"';")
// Hold a real owner lock while a second connection attempts a competing upload.
const race=await Promise.allSettled([
 sql(as("begin; "+reserve('a',600)+" select pg_sleep(0.5); commit;")),
 sql(as("begin; select pg_sleep(0.1); "+reserve('b',600)+" commit;"))
])
assert.equal(race.filter(x=>x.status==='fulfilled').length,1)
assert.match(race.find(x=>x.status==='rejected').reason.message,/quota exceeded/i)
assert.equal(await sql("select sum(byte_size) from vibe_live.resource_upload_reservations;"),'600')
const winning=await sql("select substr(object_name,38,1) from vibe_live.resource_upload_reservations;")
assert.ok(['a','b'].includes(winning))
await sql(as(reserve(winning,600)))
// Two privileged upload completions for the same path cannot both consume it.
const commits=await Promise.allSettled([
 sql("begin; "+insert(winning,600)+" select pg_sleep(0.5); commit;"),
 sql("begin; select pg_sleep(0.1); "+insert(winning,600)+" commit;")
])
assert.equal(commits.filter(x=>x.status==='fulfilled').length,1)
assert.equal(await sql("select count(*) from storage.objects;"),'1')
assert.equal(await sql("select count(*) from vibe_live.resource_upload_reservations;"),'0')
// Concurrent reserve and completion: the committed file still counts, never
// temporarily releasing its reserved bytes to another account transaction.
await sql(as(reserve('c',400)))
const final=await Promise.allSettled([
 sql("begin; "+insert('c',400)+" select pg_sleep(0.5); commit;"),
 sql(as("begin; select pg_sleep(0.1); "+reserve('d',1)+" commit;"))
])
assert.equal(final[0].status,'fulfilled');assert.equal(final[1].status,'rejected')
assert.match(final[1].reason.message,/quota exceeded/i)
assert.equal(await sql("select sum((metadata->>'size')::bigint) from storage.objects;"),'1000')
console.log('PASS: real PostgreSQL multi-session reservation, same-path commit race, reservation-to-object atomic accounting')
