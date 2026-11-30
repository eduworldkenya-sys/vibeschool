import LiveClassroom from '@/components/live-classroom/LiveClassroom'
import VibeClassLaunch from '@/components/live-classroom/VibeClassLaunch'
import { identityClient } from '@/lib/identity/server'

export default async function OnlineTeacherV1() {
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') {
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p></main>
  }
  const client = await identityClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return <VibeClassLaunch />
  return <LiveClassroom classId={null} teacher back="/onlineteacherv1" instantEntry launchOnly />
}
