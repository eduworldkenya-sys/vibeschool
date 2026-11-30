import VibeClassLaunch from '@/components/live-classroom/VibeClassLaunch'
import LiveClassroom from '@/components/live-classroom/LiveClassroom'
import { identityClient } from '@/lib/identity/server'

export default async function JoinVibeClass({ searchParams }: { searchParams: Promise<{ room?: string }> }) {
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') {
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p></main>
  }
  const client = await identityClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) {
    const { room } = await searchParams
    const destination = room && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(room)
      ? '/onlineteacherv1/join?room=' + room : '/onlineteacherv1/join'
    return <VibeClassLaunch initialJoinDestination={destination}/>
  }
  return <LiveClassroom classId={null} teacher={false} back="/onlineteacherv1" launchOnly />
}
