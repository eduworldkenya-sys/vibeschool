import { identityClient } from '@/lib/identity/server'
import { isRoomId } from '@/lib/live/v3-join-route.mjs'
import JoinPanel from '../join/JoinPanel'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Join Class', robots: { index: false, follow: false } }

export default async function ClassroomPanel({ searchParams }: { searchParams: Promise<{ room?: string }> }) {
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') return <p role="status">Classroom discovery is unavailable.</p>
  const client = await identityClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (error && error.name !== 'AuthSessionMissingError') return <p role="alert">Could not verify your account. Reopen Join Class to retry.</p>

  const { room } = await searchParams
  return <JoinPanel room={isRoomId(room) ? room : undefined} signedIn={!!user} embedded />
}
