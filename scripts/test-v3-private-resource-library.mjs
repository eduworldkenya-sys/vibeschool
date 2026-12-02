import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listPrivateResources, parsePrivateResource } from '../lib/live/private-resource-library.mjs'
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
