import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Execute the actual sender in a deterministic clock/transport fixture.
// This measures sender scheduling, not browser paint or production latency.
const source = readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js', import.meta.url), 'utf8')
const sender = source.slice(source.indexOf('let v3PendingCue = null'), source.indexOf('// A single normalized cue geometry'))
assert.ok(sender.includes('async function v3FlushCue()'))

async function scenario(network, baseline=false, hasPerformance=true) {
  let now=0, seq=0, active=0, maxActive=0
  const timers=new Map(), sent=[]
  const context=vm.createContext({
    ...(hasPerformance ? {performance:{now:()=>now}} : {}), Date:{now:()=>now},
    setTimeout(fn,delay){const id=++seq; timers.set(id,{at:now+delay,fn});return id},
    studioMode:'live',view:'program',session:{paused:false},programBlank:false,
    v3RoomId:()=> 'room',v3CuePrompt:'prompt',programCue:'pointer',
    v3CueBusy:false,v3CueAt:-Infinity,uStatus:()=>{},
    v3LiveCall:async (_,cue)=>{
      active++;maxActive=Math.max(maxActive,active)
      sent.push({at:now,...cue})
      await new Promise(resolve=>context.setTimeout(resolve,network))
      active--
    }
  })
  const code=baseline?sender.replace('75 - (v3CueNow() - v3CueAt)','250 - (v3CueNow() - v3CueAt)').replace('    v3CueBusy = false','    v3CueAt = v3CueNow()\n    v3CueBusy = false'):sender
  vm.runInContext(code,context)
  const enqueue=(x,mode='pointer')=>{context.programCue=mode;context.next={roomId:'room',promptId:'prompt',mode,x,y:500};vm.runInContext('v3PendingCue=next;void v3FlushCue()',context)}
  async function advance(target){
    while(true){
      const next=[...timers.entries()].sort((a,b)=>a[1].at-b[1].at)[0]
      if(!next||next[1].at>target)break
      timers.delete(next[0]);now=next[1].at;next[1].fn()
      for(let i=0;i<8;i++)await Promise.resolve()
    }
    now=target
  }
  enqueue(1);await advance(network+1);const input=now;enqueue(2,'spotlight')
  await advance(input+400)
  const latency=sent[1].at-input+network
  assert.equal(sent[1].mode,'spotlight')
  // Burst coalescing and one in-flight command.
  enqueue(3,'spotlight');enqueue(4,'spotlight');enqueue(5,'spotlight')
  await advance(now+500)
  assert.equal(sent.at(-1).x,5);assert.equal(maxActive,1)
  // Queued state must not leak into a paused classroom.
  enqueue(6,'spotlight');enqueue(7,'spotlight');context.session.paused=true
  await advance(now+500)
  assert.notEqual(sent.at(-1).x,7)
  return latency
}
for(const network of [5,100]){
  const before=await scenario(network,true),after=await scenario(network)
  console.log(JSON.stringify({network,before,after,scope:'sender plus simulated publish delay'}))
  assert.ok(after<before)
  assert.ok(after<=150)
}

// Exercise the same isolated clock shape used by Creator Tools.
assert.equal(await scenario(5,false,false),await scenario(5))
