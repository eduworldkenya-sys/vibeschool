// ICE configuration cache for the canonical VibeMesh lease. Never restarts a peer.
const STUN = [{urls:'stun:stun.cloudflare.com:3478'}]
const DIRECT_RECHECK_MS = 60_000
const MAX_BACKOFF_MS = 30_000

export function createMeshIceLifecycle({load, signal, onRelay, now=Date.now, timeoutMs=3000}) {
  let servers=STUN, expiry=0, nextAttempt=0, failures=0, pending
  const usable=()=>expiry>now()
  const refresh=()=>{
    if(signal.aborted)return Promise.resolve()
    if(pending)return pending
    if(!usable())onRelay(false)
    if(now()<nextAttempt)return Promise.resolve()
    const controller=new AbortController()
    const abort=()=>controller.abort()
    signal.addEventListener('abort',abort,{once:true})
    let timer
    const deadline=new Promise((_,reject)=>{
      controller.signal.addEventListener('abort',()=>reject(Error('ICE configuration request aborted')),{once:true})
      timer=setTimeout(abort,timeoutMs)
    })
    pending=Promise.resolve().then(async()=>{
      try {
        const value=await Promise.race([Promise.resolve().then(()=>load(controller.signal)),deadline])
        if(signal.aborted)return
        const at=now()
        if(!value||typeof value.turnAvailable!=='boolean'||!Array.isArray(value.iceServers)||
          !value.iceServers.length||value.iceServers.length>4||
          !value.iceServers.every(s=>s&&typeof s==='object'&&
            (typeof s.urls==='string'||Array.isArray(s.urls)&&s.urls.length>0&&s.urls.every(u=>typeof u==='string'))))
          throw Error('Invalid ICE configuration')
        const expires=typeof value.expiresAt==='string'?Date.parse(value.expiresAt):0
        if(value.turnAvailable&&(!Number.isFinite(expires)||expires<=at))throw Error('Expired ICE configuration')
        if(!value.turnAvailable&&value.expiresAt!==null)throw Error('Invalid direct ICE configuration')
        failures=0
        servers=value.turnAvailable?value.iceServers:STUN
        expiry=value.turnAvailable?expires:0
        nextAttempt=value.turnAvailable?expires-Math.min(300_000,Math.max(1,(expires-at)/5)):at+DIRECT_RECHECK_MS
        onRelay(value.turnAvailable)
      } catch {
        if(signal.aborted)return
        failures++
        nextAttempt=now()+Math.min(MAX_BACKOFF_MS,2000*2**Math.min(failures-1,4))
        // Retain previously issued credentials while they remain valid.
        if(!usable())onRelay(false)
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort',abort)
        pending=undefined
      }
    })
    return pending
  }
  return {refresh, getServers:()=>usable()?servers:STUN}
}
