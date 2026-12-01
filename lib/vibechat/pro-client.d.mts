export class ProTransportError extends Error {
  constructor(status:number,message:string)
  readonly status:number
  readonly code?:string
  readonly details?:string
}
export function proChatRequest<T=unknown>(owner:string,action:string,fields?:Record<string,unknown>,options?:{signal?:AbortSignal;fetcher?:typeof fetch}):Promise<T>
