import { identityClient } from '@/lib/identity/server'
import { isRoomId } from '@/lib/live/v3-join-route.mjs'
import { readV3Account } from '../../account'
import StudioAudio from './StudioAudio'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Classroom microphone', robots: { index: false, follow: false } }

export default async function StudioAudioPage({ searchParams }: { searchParams: Promise<{ room?: string }> }) {
  const { room } = await searchParams
  const account = await readV3Account(await identityClient())
  if (!account || !room || !isRoomId(room)) return <p role="alert">Classroom microphone is unavailable.</p>

  return <StudioAudio accountId={account.id} roomId={room}
    enabled={process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED === 'true' && process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED === 'true'} />
}
