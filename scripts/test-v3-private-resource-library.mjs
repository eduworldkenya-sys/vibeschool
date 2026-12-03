import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listPrivateResourceEntries, listPrivateResources, parsePrivateResource, renamePrivateResource } from '../lib/live/private-resource-library.mjs'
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
