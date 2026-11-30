import OnlineMarketplace from '@/components/vibetutor/OnlineMarketplace'
import LiveClassroom from '@/components/live-classroom/LiveClassroom'
import VibeClassLaunch from '@/components/live-classroom/VibeClassLaunch'
import { identityClient } from '@/lib/identity/server'

export default async function OnlineTeacherV1({searchParams}: {searchParams: Promise<{marketplace?:string}>}) {
  const {marketplace}=await searchParams
  if(marketplace==='1')return <OnlineMarketplace publishingEnabled={process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'} privateBookingEnabled={process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'&&process.env.VIBE_ONLINE_PRIVATE_BOOKING_ENABLED==='true'}/>
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') {
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p></main>
  }
  const client = await identityClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return <VibeClassLaunch />
  return <LiveClassroom classId={null} teacher back="/onlineteacherv1" instantEntry launchOnly />
}
