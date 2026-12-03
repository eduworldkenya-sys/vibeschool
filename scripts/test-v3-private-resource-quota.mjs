import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,teacher,otherTeacher,id}=await createLiveFixture({publicStudio:true})
const bucket='vibe-live-studio-private',mime='image/png',hash=c=>c.repeat(64),path=(who,c)=>who+'/'+hash(c)+'.png'
try{
 await db.exec("alter table storage.objects add column id uuid primary key default gen_random_uuid(),add column metadata jsonb,add column created_at timestamptz default now(),add column updated_at timestamptz default now(),add column version text; create unique index storage_fixture_unique on storage.objects(bucket_id,name); alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant select,insert,update,delete on storage.objects to authenticated")
 for(const name of ['20261202195056_v3_private_resource_metadata.sql','20261202201341_v3_private_resource_quota.sql'])await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
 async function as(who,fn,role='authenticated'){
  await db.exec("set role "+role+"; select set_config('request.jwt.claim.sub','"+(who||"")+"',false)")
  try{return await fn()}finally{await db.exec('reset role')}
 }
 async function command(who,action,params={},role='authenticated'){
  return as(who,async()=>(await db.query('select public.viberesource_quota_command($1,$2::jsonb) as v',[action,JSON.stringify({expectedOwner:who,...params})])).rows[0].v,role)
 }
 const reserve=(who,c,n)=>command(who,'reserve',{hash:hash(c),mime,byteSize:n})
 const insert=(who,c,n,version='1')=>db.query('insert into storage.objects(bucket_id,name,metadata,version) values($1,$2,$3::jsonb,$4)',[bucket,path(who,c),JSON.stringify(n===null?{mimetype:mime}:{size:n,mimetype:mime}),version])
 const initial=await command(teacher,'status')
 assert.equal(initial.quotaBytes,67108864)
 await db.query('update vibe_live.resource_storage_accounts set quota_bytes=1000 where owner_id=$1',[teacher])
 await assert.rejects(command(teacher,'reserve',{hash:hash('a'),mime,byteSize:300,expectedOwner:otherTeacher}),/Account changed/i)
 await assert.rejects(command(teacher,'status',{},'anon'),/permission denied/i)
 await assert.rejects(as(teacher,()=>insert(teacher,'a',null)),/reservation|required|policy/i)
 await assert.rejects(insert(teacher,'a',300),/reservation|required/i)
 const first=await reserve(teacher,'a',600)
 assert.equal(first.reservedBytes,600);assert.equal(first.availableBytes,400)
 assert.equal((await reserve(teacher,'a',600)).reservedBytes,600)
 await assert.rejects(reserve(teacher,'a',601),/reservation differs/i)
 await assert.rejects(reserve(teacher,'b',401),/quota exceeded/i)
 await assert.rejects(as(otherTeacher,()=>insert(teacher,'a',null)),/reservation|required|policy/i)
 // Authenticated preflight rolls back; it must not consume the reservation.
 await db.exec('begin')
 await as(teacher,()=>insert(teacher,'a',null))
 await db.exec('rollback')
 assert.equal((await command(teacher,'status')).reservedBytes,600)
 await assert.rejects(insert(teacher,'a',601),/metadata differs/i)
 await assert.rejects(insert(teacher,'a',null),/Missing final resource size/i)
 await insert(teacher,'a',600)
 const stored=await command(teacher,'status')
 assert.equal(stored.usedBytes,600);assert.equal(stored.reservedBytes,0);assert.equal(stored.availableBytes,400)
 assert.equal((await reserve(teacher,'a',600)).alreadyStored,true)
 assert.equal((await reserve(teacher,'a',600)).usedBytes,600)
 await assert.rejects(db.query('update storage.objects set version=$1 where name=$2',['2',path(teacher,'a')]),/Immutable resource/i)
 await reserve(teacher,'b',400)
 await assert.rejects(reserve(teacher,'c',1),/quota exceeded/i)
 await command(teacher,'cancel',{hash:hash('b'),mime})
 assert.equal((await command(teacher,'status')).availableBytes,400)
 await assert.rejects(insert(teacher,'b',400),/reservation/i)
 await reserve(teacher,'b',400)
 await db.query("update vibe_live.resource_upload_reservations set expires_at=clock_timestamp()-interval '1 second' where owner_id=$1",[teacher])
 await assert.rejects(insert(teacher,'b',400),/expired/i)
 assert.equal((await command(teacher,'status')).availableBytes,400)
 assert.equal((await db.query('select count(*)::int as n from vibe_live.resource_upload_reservations where owner_id=$1',[teacher])).rows[0].n,0)
 await reserve(teacher,'b',400);await insert(teacher,'b',400)
 assert.equal((await command(teacher,'status')).availableBytes,0)
 await assert.rejects(reserve(teacher,'c',1),/quota exceeded/i)
 const other=await reserve(otherTeacher,'c',1000)
 assert.equal(other.usedBytes,0);assert.equal(other.reservedBytes,1000)
 await assert.rejects(as(teacher,()=>db.query('select * from vibe_live.resource_storage_accounts')),/permission denied/i)
 await assert.rejects(as(teacher,()=>db.query('select * from vibe_live.resource_upload_reservations')),/permission denied/i)
 await db.query("insert into storage.objects(bucket_id,name,metadata) values('other-bucket','unrelated','{}')")
 console.log('PASS: owner cap, reservation idempotency, over-quota rejection, direct upload denial, privileged finalization, mismatch rejection, immutable update, cancel/expiry recovery, exact accounting, isolation')
}finally{await db.close()}
