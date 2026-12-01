import CreatorCanvasSurface from '@/components/onlineteacherv3/CreatorCanvasSurface'
import LiveClassroom from '@/components/live-classroom/LiveClassroom'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '../account'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'VibeSchool Pro Studio', robots: { index: false, follow: false } }

export default async function V3StudioPage({searchParams}: {searchParams: Promise<{room?:string; join?:string; canvas?:string}>}) {
  const account = await readV3Account(await identityClient())
  if (!account) redirect('/onlineteacherv3')
  const {room, join, canvas} = await searchParams
  if(canvas==='1')return <CreatorCanvasSurface ownerId={account.id}/>
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true')
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p></main>
  const viewer = join === '1' || typeof room === 'string'
  // Same canonical editor, private material store, live room, and presentation authority as VibeClass.
  // The approved prototype remains unchanged until its shared-shell binding is coordinated.
  return <LiveClassroom key={account.id} classId={null} teacher={!viewer} back="/onlineteacherv3" instantEntry={!viewer} launchOnly />
}
