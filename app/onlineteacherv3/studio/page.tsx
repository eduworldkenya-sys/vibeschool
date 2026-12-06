import CreatorCanvasSurface from '@/components/onlineteacherv3/CreatorCanvasSurface'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '../account'
import { redirect } from 'next/navigation'
import { classroomJoinHref, isRoomId } from '@/lib/live/v3-join-route.mjs'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'VibeSchool Pro Studio', robots: { index: false, follow: false } }

export default async function V3StudioPage({searchParams}: {searchParams: Promise<{room?:string; join?:string; canvas?:string; resumeRoom?:string}>}) {
  const {room, join, canvas, resumeRoom}=await searchParams
  if(canvas==='1'&&room===undefined&&join===undefined&&resumeRoom===undefined){
    const account=await readV3Account(await identityClient())
    if(!account)redirect('/onlineteacherv3')
    return <CreatorCanvasSurface ownerId={account.id}/>
  }
  if(resumeRoom!==undefined){
    if(!isRoomId(resumeRoom)||room!==undefined||join!==undefined)redirect('/onlineteacherv3')
    redirect('/onlineteacherv3?resumeRoom='+encodeURIComponent(resumeRoom))
  }
  if(room!==undefined||join==='1')redirect(classroomJoinHref(isRoomId(room)?room:undefined))
  redirect('/onlineteacherv3')
}
