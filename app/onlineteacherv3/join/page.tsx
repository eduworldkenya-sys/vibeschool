import Link from 'next/link'
import LiveClassroom from '@/components/live-classroom/LiveClassroom'
import { identityClient } from '@/lib/identity/server'
import { resolveRoomQuery } from '@/lib/live/v3-join-route.mjs'
import JoinPanel from './JoinPanel'
import { redirect } from 'next/navigation'
import { classroomJoinHref } from '@/lib/live/v3-join-route.mjs'

export const dynamic = 'force-dynamic'

export default async function JoinVibeClass({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true')
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p><Link href="/onlineteacherv3">Back to VibeSchool</Link></main>
  const params=await searchParams
  const {room,invalid}=resolveRoomQuery(params)
  if(!invalid&&room&&!params.room)redirect(classroomJoinHref(room))
  const client=await identityClient()
  const {data:{user},error}=await client.auth.getUser()
  if(error&&error.name!=='AuthSessionMissingError')return <main><h1>VibeClass</h1><p role="alert">Your account could not be verified. Refresh to try again.</p><Link href="/onlineteacherv3">Back to VibeSchool</Link></main>
  if(!room||invalid||!user)return <JoinPanel room={invalid?undefined:room??undefined} signedIn={!!user} invalid={invalid}/>
  // The canonical classroom RPC, not a URL or a browser role, controls admission.
  // Existing school learner sessions remain valid; no learner role is assigned here.
  return <LiveClassroom classId={null} teacher={false} back="/onlineteacherv3" launchOnly />
}
