import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listPrivateResourceEntries, listPrivateResources, parsePrivateResource, renamePrivateResource, managePrivateResource } from '../lib/live/private-resource-library.mjs'
import { PRIVATE_FILE_BUCKET } from '../lib/live/private-file.mjs'
const owner = '12345678-1234-1234-1234-123456789abc'
const row = (n = 0) => ({ id: String(n), name: n.toString(16).padStart(64, '0') + '.png', metadata: { size: 42, mimetype: 'image/png' }, created_at: '2026-12-02' })
test('only canonical immutable references and valid metadata are projected', () => {
  assert.deepEqual(parsePrivateResource(row()), { hash: '0'.repeat(64), mime: 'image/png', filename: '0'.repeat(64)+'.png', byteSize: 42, createdAt: '2026-12-02', updatedAt: null })
  for (const bad of [{...row(), id:null}, {...row(), name:'../secret.png'}, {...row(), name:'malware.html'}, {...row(), metadata:{size:42,mimetype:'text/html'}}, {...row(), metadata:{size:0,mimetype:'image/png'}}]) assert.equal(parsePrivateResource(bad), null)
})
test('storage-side search and bounded pagination use the exact owner prefix', async () => {
  const rows = Array.from({length:51}, (_, i) => row(i))
  let options
  const storage = { from(bucket) { assert.equal(bucket,PRIVATE_FILE_BUCKET); return { async list(path, args) { assert.equal(path,owner); options=args; return { data:rows, error:null } } } } }
  const result = await listPrivateResources(storage, owner, {offset:50,search:'PNG'})
  assert.equal(result.items.length,50)
  assert.equal(result.nextOffset,100)
  assert.deepEqual(options,{limit:51,offset:50,sortBy:{column:'name',order:'asc'},search:'png'})
})
test('invalid owner, query and storage errors fail closed', async () => {
  const storage = { from() { return { async list() { return {data:null,error:new Error('denied')} } } } }
  await assert.rejects(listPrivateResources(storage,'../other'),/Invalid/)
  await assert.rejects(listPrivateResources(storage,owner,{offset:-1}),/Invalid/)
  await assert.rejects(listPrivateResources(storage,owner,{search:'%'}),/Invalid/)
  await assert.rejects(listPrivateResources(storage,owner),/unavailable/)
})


const saved = {
  id: '11111111-1111-1111-1111-111111111111', hash: 'a'.repeat(64), mime: 'image/png',
  filename: 'Original.png', originalFilename: 'Original.png', folder: '', archivedAt: null,
  byteSize: 42, createdAt: null, updatedAt: null,
}
test('rename uses the existing metadata action and can be read back without changing file identity', async () => {
  const persisted = {...saved}
  const calls = []
  const rpc = async (action,payload) => {
    calls.push([action,payload])
    if (action==='rename') {
      assert.deepEqual(payload,{id:saved.id,name:'Revision.png'})
      persisted.filename=payload.name
      return {data:{ok:true,...persisted},error:null}
    }
    assert.equal(action,'list')
    return {data:{ok:true,items:[persisted],nextOffset:null,usageBytes:42},error:null}
  }
  const renamed=await renamePrivateResource(rpc,saved,' Revision.png ')
  assert.equal(renamed.filename,'Revision.png')
  const refreshed=await listPrivateResourceEntries(rpc,{offset:0})
  assert.deepEqual(refreshed.items,[{...saved,filename:'Revision.png'}])
  assert.deepEqual(calls.map(([action])=>action),['rename','list'])
})

test('invalid names, denied writes and stale resource responses fail closed', async () => {
  for (const invalid of ['', ' ', '.', '..', '../path', 'path\\name', 'bad\nname', 'a'.repeat(256)]) {
    await assert.rejects(renamePrivateResource(async()=>assert.fail('invalid mutation reached the RPC'),saved,invalid),/file name/)
  }
  await assert.rejects(renamePrivateResource(async()=>({error:'denied',data:null}),saved,'New.png'),/Resource operation failed/)
  for (const changed of [{id:'22222222-2222-2222-2222-222222222222'},{hash:'b'.repeat(64)},{filename:saved.filename}]) {
    const rpc=async()=>({data:{ok:true,...saved,filename:'New.png',...changed},error:null})
    await assert.rejects(renamePrivateResource(rpc,saved,'New.png'),/could not be confirmed/)
  }
})

test('duplicate, folder move, archive and restore reuse the existing metadata RPC and immutable reference', async () => {
  const copyId='22222222-2222-2222-2222-222222222222',opId='33333333-3333-3333-3333-333333333333'
  const calls=[]
  const rpc=async(action,payload)=>{
    calls.push([action,payload])
    const changes=action==='duplicate'?{id:copyId,filename:payload.name}:action==='organize'?{folder:payload.folder}:action==='archive'?{archivedAt:'2026-12-03T00:00:00Z'}:{archivedAt:null}
    return {data:{...saved,...changes,ok:true},error:null}
  }
  const duplicate=await managePrivateResource(rpc,saved,'duplicate',{name:'Copy.png',operationId:opId})
  assert.equal(duplicate.id,copyId)
  assert.equal((await managePrivateResource(rpc,saved,'duplicate',{name:'Copy.png',operationId:opId})).id,copyId)
  assert.deepEqual(calls[0],calls[1])
  assert.equal((await managePrivateResource(rpc,saved,'organize',{folder:'Math'})).folder,'Math')
  assert.equal((await managePrivateResource(rpc,saved,'organize',{folder:''})).folder,'')
  assert.ok((await managePrivateResource(rpc,saved,'archive')).archivedAt)
  assert.equal((await managePrivateResource(rpc,saved,'restore')).archivedAt,null)
  assert.ok(calls.every(([,p])=>p.id===saved.id))
})
test('metadata operations reject invalid input, wrong immutable identity and unconfirmed state', async () => {
  const reject=async()=>assert.fail('Invalid input reached the RPC')
  await assert.rejects(managePrivateResource(reject,saved,'duplicate',{name:'Copy.png',operationId:'bad'}),/Invalid copy/)
  await assert.rejects(managePrivateResource(reject,saved,'organize',{folder:'../other'}),/folder name/)
  await assert.rejects(managePrivateResource(reject,saved,'delete'),/Unsupported/)
  for(const [action,changed,opts] of [
    ['duplicate',{filename:'Copy.png'},{name:'Copy.png',operationId:'33333333-3333-3333-3333-333333333333'}],
    ['archive',{archivedAt:null},{}],
    ['restore',{archivedAt:'2026-12-03'},{}],
    ['organize',{folder:'Other'},{folder:'Math'}],
    ['organize',{folder:'Math',hash:'b'.repeat(64)},{folder:'Math'}],
  ])await assert.rejects(managePrivateResource(async()=>({data:{...saved,...changed,ok:true},error:null}),saved,action,opts),/could not be confirmed/)
})

test('publishing reuse validates private bytes, owner, limits and the existing private draft reference',async()=>{
 const {reusePrivatePublicationImage}=await import('../lib/live/private-resource-publishing.mjs')
 const {privateFileDigest}=await import('../lib/live/private-file.mjs')
 const bytes=new Blob([new Uint8Array([137,80,78,71,13,10,26,10,1])],{type:'image/png'})
 const entry={hash:await privateFileDigest(bytes),mime:'image/png',byteSize:bytes.size,archivedAt:null}
 const storage={from(bucket){assert.equal(bucket,PRIVATE_FILE_BUCKET);return {async download(path){assert.equal(path,owner+'/'+entry.hash+'.png');return {data:bytes,error:null}}}}}
 let account=owner,active=true,uploads=0
 const getOwner=async()=>account
 const save=async(file)=>{uploads++;assert.equal(file.type,'image/png');assert.equal(file.size,bytes.size);assert.equal(await privateFileDigest(file),entry.hash);return 'vibepress-draft://'+owner+'/images/copy.png'}
 assert.equal(await reusePrivatePublicationImage(storage,owner,entry,getOwner,save,()=>active),'vibepress-draft://'+owner+'/images/copy.png')
 for(const bad of [{...entry,archivedAt:'2026-12-03'},{...entry,byteSize:6*1024*1024},{...entry,mime:'application/pdf'}])await assert.rejects(reusePrivatePublicationImage(storage,owner,bad,getOwner,save,()=>active),/Choose a private/)
 account='other';await assert.rejects(reusePrivatePublicationImage(storage,owner,entry,getOwner,save,()=>active),/Account or draft changed/)
 account=owner;active=false;await assert.rejects(reusePrivatePublicationImage(storage,owner,entry,getOwner,save,()=>active),/Account or draft changed/)
 active=true;await assert.rejects(reusePrivatePublicationImage(storage,owner,{...entry,byteSize:10},getOwner,save,()=>active),/size changed/)
 await assert.rejects(reusePrivatePublicationImage(storage,owner,entry,getOwner,async()=> 'https://public.invalid/file.png',()=>active),/Draft image could not be confirmed/)
 assert.equal(uploads,1)
})


test('recording format is separate from document attachments; normalize recorder codecs and reject forged headers',async()=>{
 const {recordingResourceFile,privateResourceSignature,privateResourcePath,validPrivateFile,PRIVATE_RECORDING_LIMIT}=await import('../lib/live/private-file.mjs')
 const bytes=new Uint8Array([26,69,223,163,0,0,0,0,119,101,98,109])
 const file=recordingResourceFile({blob:new Blob([bytes],{type:'audio/webm;codecs=opus'}),name:'record.webm',metadata:{source:'mic'}})
 assert.equal(file.type,'audio/webm');assert.equal(file.name,'record.weba')
 const ref={hash:'b'.repeat(64),mime:file.type}
 assert.equal(validPrivateFile(ref),false)
 assert.equal(privateResourcePath(owner,ref),owner+'/'+ref.hash+'.weba')
 assert.equal(await privateResourceSignature(file,file.type),true)
 assert.equal(await privateResourceSignature(new Blob(['<html>unsafe</html>']),file.type),false)
 assert.equal(await privateResourceSignature({size:PRIVATE_RECORDING_LIMIT+1},file.type),false)
 assert.throws(()=>recordingResourceFile({blob:file,name:file.name,metadata:{source:'camera'}}),/Unsupported/)
})
test('shared upload reserves, verifies immutable bytes, registers once and rejects owner changes or forged receipts',async()=>{
 const {savePrivateResource}=await import('../lib/live/private-resource-library.mjs')
 const file=new File([new Uint8Array([26,69,223,163,0,0,0,0,119,101,98,109])],'record.weba',{type:'audio/webm'})
 const calls=[];let actor=owner,stored=null,changed=false,forge=false
 const deps={
  getOwner:async()=>actor,
  quotaCall:async(action,p)=>{calls.push(action);assert.equal(action,'reserve');assert.equal(p.expectedOwner,owner);assert.equal(p.byteSize,file.size);return {data:{ok:true,quotaBytes:67108864,usedBytes:0,reservedBytes:file.size,availableBytes:67108864-file.size,alreadyStored:false,expiresAt:'2026-12-04'},error:null}},
  storage:{from(bucket){assert.equal(bucket,PRIVATE_FILE_BUCKET);return {async upload(path,data,options){calls.push('upload');assert.ok(path.startsWith(owner+'/')&&path.endsWith('.weba'));assert.equal(options.upsert,false);stored=data;return {error:null}},async download(){calls.push('read');if(changed)actor='other';return {data:stored,error:null}}}}},
  libraryCall:async(action,p)=>{calls.push(action);assert.equal(action,'register');assert.equal(p.expectedOwner,owner);return {data:{...saved,...p,ok:true,filename:file.name,hash:forge?'f'.repeat(64):p.hash},error:null}}
 }
 await assert.rejects(savePrivateResource(deps,file,owner),/valid supported file/)
 assert.deepEqual(calls,[])
 const ref=await savePrivateResource(deps,file,owner,{allowRecording:true})
 assert.equal(ref.mime,'audio/webm');assert.deepEqual(calls,['reserve','upload','read','register'])
 calls.length=0;changed=true
 await assert.rejects(savePrivateResource(deps,file,owner,{allowRecording:true}),/Account changed/)
 assert.deepEqual(calls,['reserve','upload','read'])
 changed=false;actor=owner;forge=true
 await assert.rejects(savePrivateResource(deps,file,owner,{allowRecording:true}),/metadata could not be confirmed/)
})

 test('recording library opt-in preserves legacy document selector and per-type limits',async()=>{
 const media={...saved,mime:'audio/webm',filename:'Recording.weba',byteSize:9*1024*1024}
 const call=async(action,payload)=>({data:{ok:true,items:[media],nextOffset:null,usageBytes:media.byteSize},error:null})
 await assert.rejects(listPrivateResourceEntries(call),/Invalid resource library response/)
 assert.deepEqual((await listPrivateResourceEntries(call,{includeRecordings:true})).items,[media])
 await assert.rejects(listPrivateResourceEntries(async()=>({data:{ok:true,items:[{...media,byteSize:33554433}],nextOffset:null,usageBytes:33554433},error:null}),{includeRecordings:true}),/Invalid resource size/)
 })


test('a fresh resource client can reopen verified recording bytes and manage metadata without broadening document selectors',async()=>{
 const {privateFileDigest,readPrivateResource,readPrivateFile}=await import('../lib/live/private-file.mjs')
 const bytes=new Blob([new Uint8Array([26,69,223,163,0,0,0,0,119,101,98,109])],{type:'audio/webm'})
 const media={...saved,hash:await privateFileDigest(bytes),mime:'audio/webm',filename:'Recording.weba',byteSize:bytes.size}
 const key=owner+'/'+media.hash+'.weba'
 const stored=new Map([[key,bytes]])
 const newClient=actor=>({from(bucket){assert.equal(bucket,PRIVATE_FILE_BUCKET);return {async download(path){return path.startsWith(actor+'/')&&stored.has(path)?{data:stored.get(path),error:null}:{data:null,error:'denied'}}}}})
 const reopened=await readPrivateResource(newClient(owner),owner,media)
 assert.equal(reopened.type,media.mime);assert.equal(await privateFileDigest(reopened),media.hash)
 await assert.rejects(readPrivateResource(newClient('00000000-0000-4000-8000-000000000099'),owner,media),/unavailable/)
 await assert.rejects(readPrivateFile(newClient(owner),owner,media),/Invalid private file/)
 stored.set(key,new Blob(['bad bytes'],{type:media.mime}))
 await assert.rejects(readPrivateResource(newClient(owner),owner,media),/unavailable or has changed/)
 const rpc=async(action,payload)=>({data:{...media,ok:true,...(action==='rename'?{filename:payload.name}:{archivedAt:'2026-12-04'})},error:null})
 assert.equal((await renamePrivateResource(rpc,media,'My recording.weba')).filename,'My recording.weba')
 assert.ok((await managePrivateResource(rpc,media,'archive')).archivedAt)
})
