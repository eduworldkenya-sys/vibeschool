import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const fixture=await createLiveFixture({publicStudio:true})
const {db,teacher,otherTeacher,a,id}=fixture
try {
 await db.exec("alter table storage.objects add column id uuid primary key default gen_random_uuid(), add column metadata jsonb, add column created_at timestamptz default now(), add column updated_at timestamptz default now(); alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated")
 await db.exec(readFileSync(new URL('../supabase/migrations/20261202195056_v3_private_resource_metadata.sql',import.meta.url),'utf8'))
 const hash='a'.repeat(64), otherHash='b'.repeat(64), mime='image/png'
 const f1=id(900),f2=id(901),f3=id(902),f4=id(903)
 for(const [object,owner,digest,metadata] of [[f1,teacher,hash,{size:150,mimetype:mime}],[f2,otherTeacher,hash,{size:500,mimetype:mime}],[f3,teacher,otherHash,{size:200,mimetype:mime}],[f4,teacher,'c'.repeat(64),{size:0,mimetype:mime}]]) {
  await db.query("insert into storage.objects(id,bucket_id,name,metadata) values($1,'vibe-live-studio-private',$2,$3::jsonb)",[object,owner+'/'+digest+'.png',JSON.stringify(metadata)])
 }
 async function as(who,fn,role='authenticated'){
  await db.exec("set role "+role+"; select set_config('request.jwt.claim.sub','"+(who||"")+"',false)")
  try{return await fn()}finally{await db.exec('reset role')}
 }
 async function command(who,action,payload={},role='authenticated'){
  return as(who,async()=>(await db.query("select public.viberesource_library_command($1,$2::jsonb) as value",[action,JSON.stringify(action==='register'?{expectedOwner:who,...payload}:payload)])).rows[0].value,role)
 }
 const first=await command(teacher,'list')
 assert.equal(first.items.length,2)
 assert.equal(first.usageBytes,350)
 assert.equal(first.items.find(x=>x.id===f1).originalFilename,null)
 await assert.rejects(command(a,'list',{},'anon'),/permission denied/i)
 await assert.rejects(command(otherTeacher,'rename',{id:f1,name:'Stolen'}),/Resource unavailable/i)
 await assert.rejects(command(otherTeacher,'duplicate',{id:f1,name:'Stolen',operationId:id(920)}),/Resource unavailable/i)
 await assert.rejects(command(teacher,'register',{hash:'d'.repeat(64),mime,name:'Missing.png'}),/Resource unavailable/i)
 await assert.rejects(command(teacher,'register',{hash,mime,name:'../bad.png'}),/Invalid resource name/i)
 await assert.rejects(command(teacher,'register',{hash,mime,name:'Other.png',expectedOwner:otherTeacher}),/Account changed/i)
 const registered=await command(teacher,'register',{hash,mime,name:'Original lesson.png'})
 assert.equal(registered.id,f1)
 assert.equal(registered.originalFilename,'Original lesson.png')
 await command(teacher,'rename',{id:f1,name:'Fractions.png'})
 await command(teacher,'organize',{id:f1,folder:'Maths'})
 const retry=await command(teacher,'register',{hash,mime,name:'Later upload.png'})
 assert.equal(retry.filename,'Fractions.png')
 assert.equal(retry.originalFilename,'Original lesson.png')
 const copy=await command(teacher,'duplicate',{id:f1,name:'Revision.png',operationId:id(920)})
 const copyRetry=await command(teacher,'duplicate',{id:f1,name:'Revision.png',operationId:id(920)})
 assert.equal(copy.id,copyRetry.id)
 assert.notEqual(copy.id,f1)
 assert.equal(copy.hash,hash)
 assert.equal(copy.folder,'Maths')
 const filtered=await command(teacher,'list',{search:'Original',folder:'Maths',mime})
 assert.equal(filtered.items.length,2)
 assert.equal(filtered.usageBytes,350)
 await command(teacher,'archive',{id:f1})
 assert.equal((await command(teacher,'list')).items.some(x=>x.id===f1),false)
 assert.equal((await command(teacher,'list',{archived:true})).items.some(x=>x.id===f1),true)
 assert.equal((await as(teacher,()=>db.query("delete from storage.objects where id=$1 returning id",[f1]))).rows.length,0)
 assert.equal((await as(teacher,()=>db.query("delete from storage.objects where id=$1 returning id",[f3]))).rows.length,0)
 await command(teacher,'archive',{id:copy.id})
 assert.equal((await command(teacher,'list')).items.length,1)
 await command(teacher,'restore',{id:f1})
 assert.equal((await command(teacher,'list')).items.some(x=>x.id===f1),true)
 assert.equal((await command(otherTeacher,'list')).items.length,1)
 await assert.rejects(as(teacher,()=>db.query("select * from vibe_live.resource_file_entries")),/permission denied/i)
 await assert.rejects(command(teacher,'list',{offset:-1}),/Invalid resource query/i)
 console.log('PASS: owner isolation, metadata, original-name preservation, idempotent aliases, server search, archive, restore, immutable object protection and usage accounting')
} finally {await db.close()}
