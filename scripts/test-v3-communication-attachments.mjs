import test from 'node:test'
import assert from 'node:assert/strict'
import {readPrivateFile,privateFileDigest,privateFileSignature,privateFilePath,PRIVATE_FILE_LIMIT,PRIVATE_FILE_BUCKET} from '../lib/live/private-file.mjs'
const owner='00000000-0000-4000-8000-000000000001'
test('canonical private-file validator rejects wrong signature, oversized bytes and forged digest',async()=>{
 const bytes=new Blob([new Uint8Array([137,80,78,71,13,10,26,10,1,2,3])],{type:'image/png'})
 const ref={hash:await privateFileDigest(bytes),mime:'image/png'}
 assert.equal(await privateFileSignature(bytes,'image/png'),true)
 assert.equal(await privateFileSignature(bytes,'application/pdf'),false)
 assert.equal(await privateFileSignature(new Blob([new Uint8Array(PRIVATE_FILE_LIMIT+1)]),'image/png'),false)
 const storage={from(bucket){assert.equal(bucket,PRIVATE_FILE_BUCKET);return {async download(path){assert.equal(path,privateFilePath(owner,ref));return {data:bytes,error:null}}}}}
 assert.equal((await readPrivateFile(storage,owner,ref)).size,bytes.size)
 await assert.rejects(readPrivateFile({from(){return {async download(){return {data:new Blob(['fake']),error:null}}}}},owner,ref))
 assert.throws(()=>privateFilePath('../outside',ref))
})
