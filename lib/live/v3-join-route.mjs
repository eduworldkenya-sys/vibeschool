/** Canonical public invitation URL. This is navigation only, never admission authority. */
export const V3_JOIN_PATH = '/onlineteacherv3/join'
const LEGACY_JOIN_PATH = '/onlineteacherv1/join'
const STUDENT_PATH = '/student/live'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PUBLIC_ORIGINS = new Set(['https://vibeschool.co.ke','https://www.vibeschool.co.ke'])

export function isRoomId(value) {
  return typeof value === 'string' && UUID.test(value)
}

export function classroomJoinHref(room) {
  if (room === undefined || room === null) return V3_JOIN_PATH
  if (!isRoomId(room)) throw new Error('Invalid classroom invitation')
  return V3_JOIN_PATH + '?room=' + encodeURIComponent(room)
}

// The classroom writes resumeRoom when connected. It must not override an
// invitation's room, and duplicate or unknown query keys fail closed.
export function resolveRoomQuery(params) {
  if (!params || typeof params !== 'object' || Array.isArray(params) ||
      Object.keys(params).some(key => !['room','resumeRoom'].includes(key)))
    return {room:null,invalid:true}
  const {room,resumeRoom}=params
  if ((room!==undefined&&!isRoomId(room)) || (resumeRoom!==undefined&&!isRoomId(resumeRoom)) ||
      (room&&resumeRoom&&room.toLowerCase()!==resumeRoom.toLowerCase()))
    return {room:null,invalid:true}
  return {room:room??resumeRoom??null,invalid:false}
}

// OAuth continuation is strictly an internal path, not an arbitrary URL.
export function normalizeJoinDestination(value) {
  if (typeof value !== 'string') return null
  const match = /^(\/onlineteacherv[13]\/join)(?:\?room=([0-9a-f-]+))?$/i.exec(value)
  if (!match || ![V3_JOIN_PATH, LEGACY_JOIN_PATH].includes(match[1])) return null
  if (match[2] !== undefined && !isRoomId(match[2])) return null
  return classroomJoinHref(match[2])
}

// Accept legacy invitations when pasted; never navigate to their supplied origin.
// Direct school routes retain their own authorization and recovery semantics.
export function parseClassroomInvitation(value, origin) {
  if (typeof value !== 'string' || typeof origin !== 'string') return null
  const input = value.trim()
  if (isRoomId(input)) return input
  if (!input || /[\\\u0000-\u001f\u007f]/.test(input)) return null
  try {
    const url = new URL(input, origin)
    const sameSite = url.origin === origin ||
      (PUBLIC_ORIGINS.has(origin) && PUBLIC_ORIGINS.has(url.origin))
    if (!sameSite || url.username || url.password || url.hash) return null
    if (![V3_JOIN_PATH, LEGACY_JOIN_PATH, STUDENT_PATH].includes(url.pathname)) return null
    const entries = [...url.searchParams.entries()]
    if (entries.length !== 1) return null
    const [key, room] = entries[0]
    if (key !== 'room' && !(url.pathname === STUDENT_PATH && key === 'resumeRoom')) return null
    return isRoomId(room) ? room : null
  } catch { return null }
}
