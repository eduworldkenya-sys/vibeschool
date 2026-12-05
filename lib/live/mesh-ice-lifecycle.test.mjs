import test from 'node:test'
import assert from 'node:assert/strict'
import {createMeshIceLifecycle} from './mesh-ice-lifecycle.mjs'
const config=(now,ttl=3600000,credential='fixture')=>({
  turnAvailable:true,expiresAt:new Date(now+ttl).toISOString(),
  iceServers:[{urls:'stun:stun.example.test'},{urls:'turn:relay.example.test',username:'fixture',credential}]
})
const setup=(load,timeoutMs)=>{
  let now=1_800_000_000_000
  const controller=new AbortController(), availability=[]
  const cache=createMeshIceLifecycle({load:signal=>load(now,signal),signal:controller.signal,onRelay:v=>availability.push(v),now:()=>now,timeoutMs})
  return {cache,controller,availability,advance:ms=>{now+=ms}}
}
test('transient failure retries with backoff; valid configuration replaces fallback',async()=>{
  let count=0
  const {cache,advance}=setup(now=>{if(++count===1)throw Error('503');return config(now)})
  await cache.refresh();await cache.refresh();assert.equal(count,1)
  advance(2000);await cache.refresh();assert.equal(count,2)
  assert.equal(cache.getServers()[1].credential,'fixture')
})
test('long session renews before expiry and retains valid credentials on failed renewal',async()=>{
  let count=0
  const {cache,advance}=setup(now=>{count++;if(count===2)throw Error('503');return config(now,3600000,'fixture-'+count)})
  await cache.refresh();advance(3299999);await cache.refresh();assert.equal(count,1)
  advance(1);await cache.refresh();assert.equal(count,2)
  assert.equal(cache.getServers()[1].credential,'fixture-1')
  advance(2000);await cache.refresh();assert.equal(cache.getServers()[1].credential,'fixture-3')
  advance(3600001);assert.equal(cache.getServers().length,1)
})
test('no configured TURN is direct-only, with bounded periodic recheck',async()=>{
  let count=0
  const {cache,advance}=setup(now=>++count===1?{turnAvailable:false,expiresAt:null,iceServers:[{urls:'stun:stun.example.test'}]}:config(now))
  await cache.refresh();advance(59999);await cache.refresh();assert.equal(count,1)
  advance(1);await cache.refresh();assert.equal(count,2);assert.equal(cache.getServers().length,2)
})
test('reject expired or malformed ICE response and deduplicate concurrent requests',async()=>{
  let count=0
  const {cache,advance}=setup(now=>{count++;return count===1?config(now,-1):config(now)})
  await Promise.all([cache.refresh(),cache.refresh(),cache.refresh()]);assert.equal(count,1);assert.equal(cache.getServers().length,1)
  advance(2000);await cache.refresh();assert.equal(cache.getServers().length,2)
})
test('hung request times out, retries, and late results cannot override the new cache',async()=>{
  let count=0,resolve
  const {cache,advance}=setup(now=>++count===1?new Promise(r=>{resolve=r}):config(now,3600000,'new'),10)
  await cache.refresh();advance(2000);await cache.refresh()
  resolve(config(Date.now(),3600000,'old'));await Promise.resolve()
  assert.equal(cache.getServers()[1].credential,'new')
})
test('room termination aborts a pending request and prevents further loads',async()=>{
  let count=0,signal
  const {cache,controller,availability}=setup((_,s)=>{count++;signal=s;return new Promise(()=>{})})
  const pending=cache.refresh();await Promise.resolve();await Promise.resolve();controller.abort();await pending
  assert.equal(signal.aborted,true);await cache.refresh();assert.equal(count,1);assert.ok(!availability.includes(true))
})
