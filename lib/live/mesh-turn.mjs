import { createHmac } from 'node:crypto'

export const MESH_STUN_URL = 'stun:stun.cloudflare.com:3478'
export const MESH_TURN_TTL_SECONDS = 60 * 60

function validTurnUrl(url) {
  const match = /^turns?:([a-z0-9.-]+)(?::(\d{1,5}))?(?:\?transport=(?:udp|tcp))?$/i.exec(url)
  if (!match || match[1].length > 253 || match[1].split('.').some(label =>
    !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) return false
  if (match[2]) {
    const port = Number(match[2])
    if (port < 1 || port > 65535) return false
  }
  return true
}

export function parseTurnUrls(value) {
  if (typeof value !== 'string' || value.length > 2000) return []
  const urls = value.split(/[\s,]+/).filter(Boolean)
  if (!urls.length || urls.length > 8) return []
  if (!urls.every(validTurnUrl)) return []
  return [...new Set(urls)]
}

export function makeMeshIceServers({urls, sharedSecret, subject, now = Date.now(), ttlSeconds = MESH_TURN_TTL_SECONDS}) {
  const turnUrls = parseTurnUrls(urls)
  const base = {iceServers: [{urls: MESH_STUN_URL}], turnAvailable: false, expiresAt: null}
  if (!turnUrls.length || typeof sharedSecret !== 'string' || sharedSecret.length < 32 ||
      typeof subject !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subject) ||
      !Number.isSafeInteger(ttlSeconds) || ttlSeconds < 300 || ttlSeconds > 24 * 60 * 60) return base

  const expiresAt = Math.floor(now / 1000) + ttlSeconds
  const username = `${expiresAt}:${subject}`
  const credential = createHmac('sha1', sharedSecret).update(username).digest('base64')
  return {
    iceServers: [
      {urls: MESH_STUN_URL},
      {urls: turnUrls, username, credential},
    ],
    turnAvailable: true,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  }
}
