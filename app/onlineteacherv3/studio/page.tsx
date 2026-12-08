import CreatorCanvasSurface from '@/components/onlineteacherv3/CreatorCanvasSurface'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '../account'
import { redirect } from 'next/navigation'
import { classroomJoinHref, isRoomId } from '@/lib/live/v3-join-route.mjs'
import {runStudioCommand} from '@/lib/onlineteacherv3/studio-commands'
import {hostProgram} from '@/lib/onlineteacherv3/host-program'
import HostProgram from '@/components/onlineteacherv3/HostProgram'
import {NativeHostedClassroom} from '@/components/live-classroom/LiveClassroom'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'VibeSchool Pro Studio', robots: { index: false, follow: false } }

export default async function V3StudioPage({searchParams}: {searchParams: Promise<{room?:string; join?:string; canvas?:string; resumeRoom?:string; hostRoom?:string; programRoom?:string; programPrompt?:string; programRevision?:string}>}) {
  const {room, join, canvas, resumeRoom,hostRoom,programRoom,programPrompt,programRevision}=await searchParams
  if(hostRoom!==undefined){
    const unavailable=<main><p role="alert">Classroom access is unavailable.</p><a href="/onlineteacherv3">Back to VibeSchool</a></main>
    if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true'||!isRoomId(hostRoom)||room!==undefined||join!==undefined||canvas!==undefined||resumeRoom!==undefined||programRoom!==undefined||programPrompt!==undefined||programRevision!==undefined)return unavailable
    try{
      const client=await identityClient(),account=await readV3Account(client)
      if(!account)return unavailable
      const state=await runStudioCommand({action:'get',roomId:hostRoom},async(action,id,version,payload)=>{
        const {data,error}=await client.rpc('vibe_live_command',{p_action:action,p_session_id:id,p_version:version,p_payload:payload,p_class_id:null})
        if(error)throw error
        return data
      })
      if(!state||typeof state!=='object'||Array.isArray(state))return unavailable
      const snapshot=state as Record<string,unknown>
      if(snapshot.id!==hostRoom||snapshot.teacher!==true||snapshot.mode!=='open'||!['active','paused'].includes(String(snapshot.status)))return unavailable
      return <NativeHostedClassroom room={hostRoom} expectedId={account.id} username={account.handle||null}/>
    }catch{return unavailable}
  }
  if(programRoom!==undefined||programPrompt!==undefined||programRevision!==undefined){
    const unavailable=<p role="status">Shared program is unavailable. Return to the classroom and retry.</p>
    if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true'||room!==undefined||join!==undefined||canvas!==undefined||resumeRoom!==undefined||
      !isRoomId(programRoom)||!isRoomId(programPrompt)||typeof programRevision!=='string'||!/^\d{1,10}$/.test(programRevision))return unavailable
    try{
      const client=await identityClient(),account=await readV3Account(client)
      if(!account)return unavailable
      const state=await runStudioCommand({action:'get',roomId:programRoom},async(action,id,version,payload)=>{
        const {data,error}=await client.rpc('vibe_live_command',{p_action:action,p_session_id:id,p_version:version,p_payload:payload,p_class_id:null})
        if(error)throw error
        return data
      })
      const prompt=hostProgram(state,programRoom,programPrompt)
      return prompt?<HostProgram roomId={programRoom} prompt={prompt}/>:unavailable
    }catch{return unavailable}
  }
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
