// Thin V3 client for the existing identity-scoped VibeTutor marketplace routes.
// No browser storage, fabricated records, payments, or admission authority.
const endpoints = Object.freeze({
  schedule: '/api/onlineteacherv1/marketplace/schedule',
  appointments: '/api/onlineteacherv1/marketplace/bookings',
})
const actions = {
  schedule: new Set(['create','edit','cancel','start','join_link','rsvp','unrsvp']),
  appointments: new Set(['request','accept','decline','cancel','reschedule']),
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export class SchedulingError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'SchedulingError'
    this.status = status
  }
}
// Require an explicit timezone offset; callers convert datetime-local inputs first.
export function normalizeSessionTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))
    throw new SchedulingError('Choose a time with a timezone.', 400)
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new SchedulingError('Invalid session time.', 400)
  return date.toISOString()
}
export function localSessionTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new SchedulingError('Choose a valid local date and time.', 400)
  const d = new Date(value)
  const pad = n => String(n).padStart(2,'0')
  const roundtrip = Number.isFinite(d.getTime()) && [String(d.getFullYear()).padStart(4,'0'),pad(d.getMonth()+1),pad(d.getDate())].join('-')+'T'+pad(d.getHours())+':'+pad(d.getMinutes())
  if (roundtrip !== value) throw new SchedulingError('That local date or time is unavailable.',400)
  return d.toISOString()
}
export function createSchedulingClient(fetcher = globalThis.fetch) {
  async function call(kind, body) {
    let response
    try {
      response = await fetcher(endpoints[kind], {
        credentials:'same-origin', cache:'no-store',
        ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {method:'GET'}),
      })
    } catch { throw new SchedulingError('Connection unavailable. Retry.'); }
    let data
    try { data = await response.json() } catch {
      throw new SchedulingError('Scheduling service returned an invalid response.',response.status)
    }
    if (!response.ok) throw new SchedulingError(typeof data?.error === 'string' ? data.error : 'Scheduling service unavailable.',response.status)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new SchedulingError('Invalid scheduling response.',502)
    return data
  }
  async function list(kind) {
    const data = await call(kind)
    const required = kind === 'schedule' ? ['events','mine','rsvps'] : ['bookings']
    if (typeof data.signedIn !== 'boolean' || !required.every(key=>Array.isArray(data[key])))
      throw new SchedulingError('Invalid scheduling response.',502)
    return data
  }
  async function mutate(kind, input) {
    if (!input || !actions[kind].has(input.action))
      throw new SchedulingError('This scheduling action is not currently supported.',400)
    const body = {action:input.action}
    if (input.action !== 'create') {
      if (typeof input.id !== 'string' || !uuid.test(input.id)) throw new SchedulingError('Invalid record.',400)
      body.id = input.id
    }
    if (kind === 'appointments' && (input.action === 'reschedule' || input.proposal_version !== undefined)) {
      if (!Number.isSafeInteger(input.proposal_version) || input.proposal_version < 1) throw new SchedulingError('Refresh the appointment before responding.',400)
      body.proposal_version=input.proposal_version
    }
    if (['create','edit','request','reschedule'].includes(input.action)) {
      if (input.action !== 'reschedule') {
        body.title = typeof input.title === 'string' ? input.title.trim() : ''
        if (!body.title || body.title.length > 120) throw new SchedulingError('Enter a title up to 120 characters.',400)
      }
      if (kind === 'schedule') {
        body.description = typeof input.description === 'string' ? input.description.trim() : ''
        if (body.description.length > 1200) throw new SchedulingError('Description is too long.',400)
      }
      body.starts_at = normalizeSessionTime(input.starts_at)
      body.ends_at = normalizeSessionTime(input.ends_at)
      const duration = Date.parse(body.ends_at)-Date.parse(body.starts_at)
      if (Date.parse(body.starts_at)<=Date.now() || duration<=0 || duration>7200000)
        throw new SchedulingError('Choose a future time and duration up to two hours.',400)
    }
    const data = await call(kind,body)
    if (data.ok !== true || !data.result || typeof data.result !== 'object')
      throw new SchedulingError('Scheduling service did not confirm the update.',502)
    return data.result
  }
  return Object.freeze({
    listSchedule:()=>list('schedule'), listAppointments:()=>list('appointments'),
    updateSchedule:input=>mutate('schedule',input), updateAppointment:input=>mutate('appointments',input),
  })
}
