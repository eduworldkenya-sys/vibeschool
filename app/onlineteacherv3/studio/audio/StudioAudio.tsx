'use client'

import { useEffect, useState } from 'react'
import { LiveVoice } from '@/components/live-classroom/LiveVoice'

type Room = {
  id: string
  teacher: boolean
  status: 'active' | 'paused' | 'ended'
  participants: { studentId: string; name: string; needsHelp: boolean }[]
}

export default function StudioAudio({ accountId, roomId, enabled }: { accountId: string; roomId: string; enabled: boolean }) {
  const [room, setRoom] = useState<Room | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let mounted = true
    let pending = false
    let controller: AbortController | undefined
    async function refresh() {
      if (pending) return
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
        const result = await response.json()
        const current: Room | undefined = result.data
        if (!response.ok || !result.ok || current?.id !== roomId || current.teacher !== true ||
            !['active', 'paused', 'ended'].includes(current.status) || !Array.isArray(current.participants)) {
          throw new Error('Classroom microphone is unavailable')
        }
        if (mounted) { setRoom(current); setUnavailable(false) }
      } catch {
        if (mounted) { setRoom(null); setUnavailable(true) }
      } finally {
        window.clearTimeout(timeout)
        pending = false
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 4000)
    return () => { mounted = false; controller?.abort(); window.clearInterval(timer) }
  }, [accountId, enabled, roomId])

  if (!enabled || unavailable || room?.status === 'ended') return <p role="status">Classroom microphone is unavailable.</p>
  if (!room) return <p role="status">Connecting classroom microphone…</p>

  return <LiveVoice key={roomId} roomId={roomId} classId={null} teacher enabled
    status={room.status} learners={room.participants} onAcknowledge={async () => {}} compact />
}
