'use client'

import { useEffect, useState } from 'react'
import { LiveVoice } from '@/components/live-classroom/LiveVoice'
import { classifyAudioRoom, createAudioRoomMonitor, type AudioRoom } from './audio-room-monitor'

type Props = { accountId: string; roomId: string; enabled: boolean }

export default function StudioAudio({ accountId, roomId, enabled }: Props) {
  if (!enabled) return <p role="status">Classroom microphone is unavailable.</p>
  // A new account or room must never inherit the previous authorized mount.
  return <AuthorizedAudio key={accountId + ':' + roomId} accountId={accountId} roomId={roomId} />
}

function AuthorizedAudio({ accountId, roomId }: Omit<Props, 'enabled'>) {
  const [room, setRoom] = useState<AudioRoom | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let mounted = true
    let pending = false
    let controller: AbortController | undefined
    const monitor = createAudioRoomMonitor({
      now: () => performance.now(),
      schedule: (callback, delay) => window.setTimeout(callback, delay),
      cancel: timer => window.clearTimeout(timer),
      publish: snapshot => { setRoom(snapshot.room); setUnavailable(snapshot.unavailable) },
    })
    async function refresh() {
      if (!mounted || pending) return
      pending = true
      const request = new AbortController()
      controller = request
      const timeout = window.setTimeout(() => request.abort(), 8000)
      try {
        const response = await fetch('/api/onlineteacherv3/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get', roomId, expectedId: accountId }),
          signal: request.signal,
        })
        const result: unknown = await response.json().catch(() => null)
        if (mounted) monitor.accept(classifyAudioRoom(response.status, result, roomId))
      } catch {
        if (mounted) monitor.accept({ kind: 'transient' })
      } finally {
        window.clearTimeout(timeout)
        pending = false
      }
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') {
        monitor.checkExpiry()
        void refresh()
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 4000)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      mounted = false
      monitor.dispose()
      controller?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [accountId, roomId])

  if (unavailable) return <p role="status">Classroom microphone is unavailable.</p>
  if (!room) return <p role="status">Connecting classroom microphone…</p>

  return <LiveVoice key={roomId} roomId={roomId} classId={null} teacher enabled
    status={room.status} learners={room.participants} onAcknowledge={async () => {}} compact />
}
