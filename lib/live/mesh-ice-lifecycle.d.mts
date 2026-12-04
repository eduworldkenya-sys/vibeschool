export function createMeshIceLifecycle(options:{
  load:(signal:AbortSignal)=>Promise<unknown>
  signal:AbortSignal
  onRelay:(available:boolean)=>void
  now?:()=>number
  timeoutMs?:number
}):{refresh:()=>Promise<void>;getServers:()=>RTCIceServer[]}
