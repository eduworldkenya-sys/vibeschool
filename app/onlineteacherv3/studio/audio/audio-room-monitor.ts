export type AudioRoom = {
  id: string
  teacher: boolean
  status: 'active' | 'paused' | 'ended'
  participants: { studentId: string; name: string; needsHelp: boolean }[]
}

type Result = { kind: 'room'; room: AudioRoom } | { kind: 'transient' | 'invalid' }
type Snapshot = { room: AudioRoom | null; unavailable: boolean }

// Only an explicitly classified transport failure may retain a recently
// authorized room. Disabled features, conflicts and malformed data fail closed.
export function classifyAudioRoom(status: number, body: unknown, roomId: string): Result {
  if (!body || typeof body !== 'object') return { kind: 'invalid' }
  const result = body as { ok?: unknown; message?: unknown; data?: AudioRoom }
  if (status === 503 && result.message === 'Studio temporarily unavailable. Refresh and try again.') {
    return { kind: 'transient' }
  }
  const room = result.data
  if (status !== 200 || result.ok !== true || room?.id !== roomId || room.teacher !== true ||
      !['active', 'paused', 'ended'].includes(room.status) || !Array.isArray(room.participants)) {
    return { kind: 'invalid' }
  }
  return { kind: 'room', room }
}

export const AUDIO_CONFIRMATION_MS = 12_000

// UI continuity only: the existing mesh RPC independently enforces access,
// speaking permissions and peer expiry. This deadline grants no authority.
export function createAudioRoomMonitor({
  now, schedule, cancel, publish,
}: {
  now: () => number
  schedule: (callback: () => void, delay: number) => number
  cancel: (timer: number) => void
  publish: (snapshot: Snapshot) => void
}) {
  let deadline = 0
  let timer: number | undefined
  let disposed = false
  let ended = false
  const clear = () => {
    if (timer !== undefined) cancel(timer)
    timer = undefined
  }
  const invalidate = () => {
    clear()
    deadline = 0
    if (!disposed) publish({ room: null, unavailable: true })
  }
  const checkExpiry = () => {
    if (!disposed && now() >= deadline) invalidate()
  }
  function accept(result: Result) {
    if (disposed || ended) return
    if (result.kind === 'transient') { checkExpiry(); return }
    if (result.kind !== 'room') { invalidate(); return }
    const room = result.room
    clear()
    if (room.status === 'ended') {
      ended = true
      invalidate()
      return
    }
    deadline = now() + AUDIO_CONFIRMATION_MS
    timer = schedule(checkExpiry, AUDIO_CONFIRMATION_MS)
    publish({ room, unavailable: false })
  }
  return {
    accept, checkExpiry,
    dispose() { disposed = true; clear(); deadline = 0 },
  }
}
