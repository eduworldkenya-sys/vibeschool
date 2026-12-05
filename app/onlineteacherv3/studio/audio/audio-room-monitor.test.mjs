import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { classifyAudioRoom, createAudioRoomMonitor, AUDIO_CONFIRMATION_MS } from './audio-room-monitor.ts'

const roomId = 'room-a'
const room = { id: roomId, teacher: true, status: 'active', participants: [] }
const valid = (overrides = {}) => classifyAudioRoom(200, { ok: true, data: { ...room, ...overrides } }, roomId)
const transient = classifyAudioRoom(503, { message: 'Studio temporarily unavailable. Refresh and try again.' }, roomId)
function harness() {
  let time = 100
  let next = 1
  const timers = new Map()
  const snapshots = []
  const monitor = createAudioRoomMonitor({
    now: () => time,
    schedule: (fn, delay) => { const id = next++; timers.set(id, { fn, due: time + delay }); return id },
    cancel: id => timers.delete(id),
    publish: snapshot => snapshots.push(snapshot),
  })
  const tick = delta => {
    time += delta
    for (const [id, entry] of [...timers]) if (entry.due <= time && timers.delete(id)) entry.fn()
  }
  return { monitor, timers, snapshots, tick, last: () => snapshots.at(-1) }
}
test('valid host room remains mounted during transient 503', () => {
  const h = harness()
  h.monitor.accept(valid())
  const before = h.last()
  h.tick(4000)
  h.monitor.accept(transient)
  assert.equal(h.last(), before)
  assert.equal(h.snapshots.length, 1)
})
test('network error without previous authorization fails closed', () => {
  const h = harness(); h.monitor.accept({ kind: 'transient' })
  assert.deepEqual(h.last(), { room: null, unavailable: true })
})
test('network failure does not extend deadline', () => {
  const h = harness(); h.monitor.accept(valid())
  h.tick(AUDIO_CONFIRMATION_MS - 1)
  h.monitor.accept({ kind: 'transient' })
  assert.ok(h.last().room)
  h.tick(1)
  assert.equal(h.last().room, null)
})
test('valid polling renews deadline and preserves room key', () => {
  const h = harness(); h.monitor.accept(valid())
  h.tick(4000)
  h.monitor.accept(valid({ participants: [{studentId:'v', name:'Viber', needsHelp:false}] }))
  h.tick(8001)
  assert.equal(h.last().room.id, roomId)
  h.tick(3999)
  assert.equal(h.last().room, null)
})
for (const [name, outcome] of [
  ['401', classifyAudioRoom(401, {}, roomId)],
  ['403', classifyAudioRoom(403, {}, roomId)],
  ['409', classifyAudioRoom(409, {}, roomId)],
  ['disabled', classifyAudioRoom(503, { message:'Live classroom is not enabled.' }, roomId)],
  ['unknown 503', classifyAudioRoom(503, {message:'Could not sync the classroom.'}, roomId)],
  ['malformed JSON', classifyAudioRoom(200, null, roomId)],
  ['wrong room', valid({ id:'other' })],
  ['wrong role', valid({ teacher:false })],
  ['invalid status', valid({status:'unknown'})],
  ['missing participants', valid({participants:null})],
]) {
  test(name + ' immediately invalidates authorized room', () => {
    const h = harness(); h.monitor.accept(valid()); h.monitor.accept(outcome)
    assert.deepEqual(h.last(), {room:null, unavailable:true})
    assert.equal(h.timers.size, 0)
  })
}
test('ended room cannot be resurrected by stale successful poll', () => {
  const h = harness(); h.monitor.accept(valid()); h.monitor.accept(valid({status:'ended'}))
  h.monitor.accept(valid()); h.monitor.accept(transient)
  assert.equal(h.last().room, null)
  assert.equal(h.timers.size, 0)
})
test('paused room stays authorized', () => {
  const h = harness(); h.monitor.accept(valid({status:'paused'}))
  assert.equal(h.last().room.status,'paused')
})
test('dispose removes timers and ignores late replies', () => {
  const h = harness(); h.monitor.accept(valid()); const before = h.last()
  h.monitor.dispose(); h.tick(20000); h.monitor.accept(valid())
  assert.equal(h.last(), before)
  assert.equal(h.timers.size, 0)
})
test('wrapper keys authorization by account and room and preserves canonical mesh mount', () => {
  const source = readFileSync(new URL('./StudioAudio.tsx',import.meta.url),'utf8')
  assert.match(source, /key=\{accountId \+ ':' \+ roomId\}/)
  assert.match(source, /<LiveVoice key=\{roomId\}/)
  assert.match(source, /monitor\.dispose\(\)/)
  assert.match(source, /controller\?\.abort\(\)/)
})
