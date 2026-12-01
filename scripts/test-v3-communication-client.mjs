import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {proChatRequest,ProTransportError} from '../lib/vibechat/pro-client.mjs'
test('same-origin authenticated transport retains operation ID and overrides forged identity/action',async()=>{
 const fetcher=async(url,init)=>{
  assert.equal(url,'/api/vibechat/pro');assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store')
  assert.deepEqual(JSON.parse(init.body),{expectedId:'actual',action:'send',room:'room',operation:'stable',body:'hello'})
  return new Response(JSON.stringify({ok:true,data:'committed'}),{status:200})
 }
 assert.equal(await proChatRequest('actual','send',{expectedId:'forged',action:'wrong',room:'room',operation:'stable',body:'hello'},{fetcher}),'committed')
})
test('permission failures are terminal, rate limits retryable, malformed success never acknowledged',async()=>{
 for(const [status,code,details] of [[403,'42501',undefined],[400,'22023',undefined],[429,undefined,'VIBECHAT_RATE_LIMIT'],[503,undefined,undefined]]){
  await assert.rejects(proChatRequest('owner','send',{}, {fetcher:async()=>new Response(JSON.stringify({ok:false}),{status})}),e=>e instanceof ProTransportError&&e.code===code&&e.details===details)
 }
 await assert.rejects(proChatRequest('owner','send',{}, {fetcher:async()=>new Response('broken')}),e=>e.status===503)
 await assert.rejects(proChatRequest('','send'),e=>e.status===401)
})
test('independent React binding reuses the canonical queue, private channels and notification hooks',()=>{
 const src=readFileSync(new URL('../components/vibechat/ProCommunicationBridge.tsx',import.meta.url),'utf8')
 for(const name of ['useVibeChatInboxUpdates','useVibeChatTyping','useVibeChatOutbox','useVibeChatPreferences','useVibeChatOpenAppNotifications','useVibeChatWebPush'])assert.match(src,new RegExp(name+'\\('))
 assert.match(src,/operation:item.id/)
 assert.match(src,/ownerRef.current!==actor/)
 assert.doesNotMatch(src,/localStorage|new WebSocket|RTCPeerConnection/)
})
