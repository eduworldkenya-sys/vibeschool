import {NextRequest, NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import {makeMeshIceServers} from '@/lib/live/mesh-turn.mjs'

export const runtime='nodejs'
export const dynamic='force-dynamic'

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{
  'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
}})

function validOrigin(req:NextRequest){
  const origin=req.headers.get('origin'),host=req.headers.get('host')
  if(!origin||!host)return false
  try{const url=new URL(origin);return url.origin===origin&&url.protocol==='https:'&&url.host===host}catch{return false}
}

export async function POST(req:NextRequest){
  try{
    if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true'||process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED!=='true')
      return reply({error:'Classroom audio is unavailable.'},503)
    if(!validOrigin(req)||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
      return reply({error:'Invalid request origin.'},403)
    const authorization=req.headers.get('authorization')??''
    if(!/^Bearer \S+$/.test(authorization))return reply({error:'Sign in to use classroom audio.'},401)
    const raw=await req.text()
    if(raw.length>1200)return reply({error:'Invalid ICE request.'},400)
    let body:unknown
    try{body=JSON.parse(raw)}catch{return reply({error:'Invalid ICE request.'},400)}
    if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'Invalid ICE request.'},400)
    const input=body as Record<string,unknown>
    if(Object.keys(input).some(key=>!['roomId','classId','clientId'].includes(key))||
       typeof input.roomId!=='string'||!UUID.test(input.roomId)||
       !(input.classId===null||typeof input.classId==='string'&&UUID.test(input.classId))||
       typeof input.clientId!=='string'||!UUID.test(input.clientId))
      return reply({error:'Invalid ICE request.'},400)

    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if(!url||!anon)return reply({error:'Classroom audio authorization is unavailable.'},503)
    const db=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:authorization}}})
    const {data:{user},error:userError}=await db.auth.getUser(authorization.slice(7))
    if(userError||!user)return reply({error:'Sign in to use classroom audio.'},401)

    // Reuse the live mesh lease as the admission proof. The SQL function checks
    // room, role, learner identity, class access, and the specific device lease.
    const {data:state,error}=await db.rpc('vibe_live_mesh',{
      p_room:input.roomId,p_class:input.classId,p_action:'poll',p_client:input.clientId,
      p_epoch:null,p_sdp:null,p_target:null,
    })
    if(error||!state||typeof state!=='object'||
       !['teacher','learner'].includes((state as {role?:unknown}).role as string)||
       (state as {fallback?:unknown}).fallback!==false)
      return reply({error:'This account is not admitted to the active VibeMesh room.'},403)

    const ice=makeMeshIceServers({
      urls:process.env.VIBE_LIVE_TURN_URLS??'',
      sharedSecret:process.env.VIBE_LIVE_TURN_SHARED_SECRET??'',
      subject:user.id,
    })
    return reply(ice)
  }catch{
    return reply({error:'Classroom audio configuration could not be loaded.'},503)
  }
}
