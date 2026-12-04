// Same-origin V3 transport; operation IDs and queueing belong to VibeChat's
// existing outbox. No message is acknowledged by browser-local state.
export class ProTransportError extends Error {
  constructor(status,message) {
    super(message)
    this.status=status
    this.code=status===401||status===403?'42501':status===400||status===409?'22023':undefined
    if(status===429)this.details='VIBECHAT_RATE_LIMIT'
  }
}
export async function proChatRequest(owner,action,fields={},options={}) {
  if(!owner)throw new ProTransportError(401,'Sign in required.')
  const response=await (options.fetcher??fetch)('/api/vibechat/pro',{
    method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...fields,action,expectedId:owner}),signal:options.signal
  })
  let payload
  try{payload=await response.json()}catch{throw new ProTransportError(response.ok?503:response.status,'Communication unavailable.')}
  if(!response.ok||payload?.ok!==true)throw new ProTransportError(response.ok?503:response.status,typeof payload?.message==='string'?payload.message:'Communication unavailable.')
  return payload.data
}
