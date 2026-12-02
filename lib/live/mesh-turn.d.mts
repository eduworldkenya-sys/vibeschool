export const MESH_STUN_URL: string
export const MESH_TURN_TTL_SECONDS: number

export function parseTurnUrls(value: unknown): string[]

export function makeMeshIceServers(input: {
  urls: string
  sharedSecret: string
  subject: string
  now?: number
  ttlSeconds?: number
}): {
  iceServers: RTCIceServer[]
  turnAvailable: boolean
  expiresAt: string | null
}
