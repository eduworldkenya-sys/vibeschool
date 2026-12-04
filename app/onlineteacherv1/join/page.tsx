import { redirect } from 'next/navigation'
import { classroomJoinHref, resolveRoomQuery } from '@/lib/live/v3-join-route.mjs'

/** Keep issued invitations valid while retiring the old public join screen. */
export default async function LegacyJoinVibeClass({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const {room,invalid}=resolveRoomQuery(await searchParams)
  redirect(invalid?classroomJoinHref()+'?invalid=1':classroomJoinHref(room))
}
