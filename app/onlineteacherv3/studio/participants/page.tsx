import { identityClient } from '@/lib/identity/server'
import { isRoomId } from '@/lib/live/v3-join-route.mjs'
import { readV3Account } from '../../account'
import StudioParticipants from './StudioParticipants'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Classroom participants', robots: { index: false, follow: false } }

export default async function StudioParticipantsPage({searchParams}:{searchParams:Promise<{room?:string;view?:string}>}){
  const {room,view}=await searchParams
  const account=await readV3Account(await identityClient())
  if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true'||!account||!room||!isRoomId(room))return <p role="alert">Classroom participants are unavailable.</p>
  return <StudioParticipants key={account.id+':'+room} accountId={account.id} roomId={room} initialView={view==='roster'?'roster':'heatmap'}/>
}
