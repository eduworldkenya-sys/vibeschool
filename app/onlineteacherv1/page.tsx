import OnlineMarketplace from '@/components/vibetutor/OnlineMarketplace'
import LiveClassroom from '@/components/live-classroom/LiveClassroom'
import VibeClassLaunch from '@/components/live-classroom/VibeClassLaunch'
import { identityClient } from '@/lib/identity/server'

export default async function OnlineTeacherV1({searchParams}: {searchParams: Promise<{account?:string;marketplace?:string}>}) {
  const {account,marketplace}=await searchParams
  if(marketplace==='1'&&account!=='reset')return <OnlineMarketplace publishingEnabled={process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'}/>
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') {
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p></main>
  }
  const client = await identityClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) return <VibeClassLaunch />
  if(account==='reset')return <VibeClassLaunch accountRecovery/>
  return <LiveClassroom classId={null} teacher back="/onlineteacherv1" instantEntry launchOnly />
}
