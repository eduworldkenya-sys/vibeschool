import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {makeMeshIceServers, MESH_STUN_URL, MESH_TURN_TTL_SECONDS, parseTurnUrls} from './mesh-turn.mjs'

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')

test('TURN URLs accept only bounded credential-free TURN endpoints', () => {
  assert.deepEqual(parseTurnUrls('turn:relay.example:3478?transport=udp turns:relay.example:5349?transport=tcp'), [
    'turn:relay.example:3478?transport=udp', 'turns:relay.example:5349?transport=tcp',
  ])
  assert.deepEqual(parseTurnUrls('turn:user:password@relay.example:3478'), [])
  assert.deepEqual(parseTurnUrls('turn:relay.example:70000'), [])
  assert.deepEqual(parseTurnUrls('https://relay.example'), [])
  assert.deepEqual(parseTurnUrls('turn:relay.example:3478,' + 'turn:other.example:3478,'.repeat(8)), [])
})

test('Coturn REST credentials are per-user, expiring, and never expose the shared secret', () => {
  const now = 1_800_000_000_000
  const sharedSecret = 'server-only-shared-secret-with-32-chars'
  const subject = '8cda0000-4d11-4eb7-9f51-8de4872bbca1'
  const result = makeMeshIceServers({
    urls: 'turns:relay.example:443?transport=tcp', sharedSecret, subject, now,
  })
  const turn = result.iceServers[1]
  assert.equal(result.turnAvailable, true)
  assert.equal(turn.username, `${Math.floor(now / 1000) + MESH_TURN_TTL_SECONDS}:${subject}`)
  assert.equal(turn.credential, createHmac('sha1', sharedSecret).update(turn.username).digest('base64'))
  assert.equal(JSON.stringify(result).includes(sharedSecret), false)
  assert.deepEqual(result.iceServers[0], {urls: MESH_STUN_URL})
})

test('missing or invalid TURN configuration reports direct-only ICE and no credentials', () => {
  for (const input of [
    {urls: '', sharedSecret: 'x'.repeat(40)},
    {urls: 'turn:relay.example:3478', sharedSecret: 'short'},
    {urls: 'turn:user:pass@relay.example:3478', sharedSecret: 'x'.repeat(40)},
  ]) {
    const result = makeMeshIceServers({...input, subject: '8cda0000-4d11-4eb7-9f51-8de4872bbca1'})
    assert.equal(result.turnAvailable, false)
    assert.deepEqual(result.iceServers, [{urls: MESH_STUN_URL}])
  }
})

test('V3 classroom audio mounts VibeMesh and obtains ICE only after an authenticated mesh lease',()=>{
  const liveVoice=read('../../components/live-classroom/LiveVoice.tsx')
  const studio=read('../../app/onlineteacherv3/studio/page.tsx')
  const binding=read('../../lib/onlineteacherv3/creator-shell-binding.js')
  const liveClassroom=read('../../components/live-classroom/LiveClassroom.tsx')
  const audioPage=read('../../app/onlineteacherv3/studio/audio/page.tsx')
  const audio=read('../../app/onlineteacherv3/studio/audio/StudioAudio.tsx')
  const monitor=read('../../app/onlineteacherv3/studio/audio/audio-room-monitor.ts')
  const studioRoute=read('../../app/api/onlineteacherv3/studio/route.ts')
  const studioCommands=read('../onlineteacherv3/studio-commands.ts')
  const client=read('../../components/live-classroom/MeshLiveVoice.tsx')
  const route=read('../../app/api/live/mesh-ice/route.ts')
  assert.match(liveVoice,/return <MeshLiveVoice/)
  assert.doesNotMatch(liveVoice,/DailyLiveVoice|dailyEnabled|onFallback/)
  // Return to class must not substitute the old Studio renderer. The
  // existing account-bound audio route below is still the only host mount.
  assert.doesNotMatch(studio,/import LiveClassroom|<LiveClassroom/)
  assert.match(studio,/redirect\('\/onlineteacherv3\?resumeRoom='\+encodeURIComponent\(resumeRoom\)\)/)
  const continuity=read('../onlineteacherv3/continuity-shell-binding.js')
  assert.match(continuity,/v3LiveCall\('get',\{roomId:id\}\)/)
  assert.match(continuity,/room\?\.id!==id\|\|room\.teacher!==true/)
  assert.match(binding,/const roomId=v3RoomId\(\)/)
  assert.match(binding,/frame\.src='\/onlineteacherv3\/studio\/audio\?room='\+encodeURIComponent\(roomId\)/)
  assert.match(binding,/frame\.allow='microphone; autoplay'/)
  assert.match(audioPage,/readV3Account\(await identityClient\(\)\)/)
  assert.match(audioPage,/!account \|\| !room \|\| !isRoomId\(room\)/)
  assert.match(audioPage,/<StudioAudio accountId=\{account\.id\} roomId=\{room\}/)
  assert.match(audio,/action: 'get', roomId, expectedId: accountId/)
  assert.match(audio,/monitor\.accept\(classifyAudioRoom\(response\.status, result, roomId\)\)/)
  assert.match(monitor,/room\?\.id !== roomId \|\| room\.teacher !== true/)
  assert.match(monitor,/result\.ok !== true/)
  assert.match(audio,/key=\{accountId \+ ':' \+ roomId\}/)
  assert.match(audio,/<LiveVoice key=\{roomId\} roomId=\{roomId\} classId=\{null\} teacher enabled/)
  assert.match(studioRoute,/expectedId!==account\.id/)
  assert.match(studioCommands,/current\.id!==room\|\|current\.mode!=='open'\|\|current\.teacher!==true/)
  assert.match(liveClassroom,/searchParams\.get\('resumeRoom'\)/)
  assert.match(client,/fetch\('\/api\/live\/mesh-ice'/)
  assert.match(route,/p_action:'poll'/)
  assert.match(route,/VIBE_LIVE_TURN_SHARED_SECRET/)
})


test('normal and replacement End Class use canonical termination without Daily ejection',()=>{
  const source=read('../../components/live-classroom/LiveClassroom.tsx')
  assert.doesNotMatch(source,/closeRoomVoice|\/api\/live\/voice\//)
  assert.match(source,/const ended=await call\('end',previous\.id,previous\.version\) as Room\s*if\(ended\.status!=='ended'\)throw Error\(/)
  assert.match(source,/else next=await call\(action,id\?\?room\?\.id\?\?null,active\.current\?\.version\?\?null,requestPayload\) as Room/)
  assert.match(source,/accept\(next\)/)
  assert.match(source,/if\(action==='end'\)\{\s*removeDraft\(draftKey\.current\);draftKey\.current=null;setDraftBinding\(null\)/)
})
