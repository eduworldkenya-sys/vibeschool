// V3 transport adapter. The authenticated canonical VibeChat RPCs remain the
// sole message/permission authority; no alternate storage or service role.
export class ProChatError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const bad = () => { throw new ProChatError(400, 'Invalid communication request.') }
const denied = () => { throw new ProChatError(403, 'Conversation unavailable.') }
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const rows = value => Array.isArray(value) ? value : []
function failure(error) {
  if (['42501','28000'].includes(error?.code)) denied()
  if (error?.code === '22023') bad()
  if (error?.details === 'VIBECHAT_RATE_LIMIT') throw new ProChatError(429, 'Message rate limit reached.')
  throw new ProChatError(503, 'Communication temporarily unavailable.')
}
async function rpc(db, name, args) {
  const { data, error } = await db.rpc(name, args)
  if (error) failure(error)
  return data
}
async function globalRooms(db, ids) {
  const valid = [...new Set(ids.filter(uuid))]
  if (!valid.length) return new Map()
  const result = new Map()
  for (let offset = 0; offset < valid.length; offset += 100) {
    const { data, error } = await db.from('vc_threads').select('id,type')
      .is('school_id', null).is('student_id', null).eq('context_tag', 'general')
      .in('id', valid.slice(offset, offset + 100))
    if (error) failure(error¶»§q«^