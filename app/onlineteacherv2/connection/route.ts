import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { onlineLiveRooms } from '@/components/vibetutor/OnlineLiveDiscovery'
import { onlineIdentity } from '../connection'
import { v2LiveCommand, V2LiveError } from '../live-command'
import { DELETE as closeCanonicalVoice } from '@/app/api/live/voice/[sessionId]/route'

export const dynamic = 'force-dynamic'
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET() {
  try {
    const { client, account } = await onlineIdentity()
    if (!account) return reply({ account: null, rooms: [], status: 'signed-out' })
    if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') return reply({ account, rooms: [], status: 'unavailable' })
    const { data, error } = await client.rpc('vibe_live_command', { p_action: 'list', p_class_id: null, p_session_id: null, p_version: null, p_payload: { host: false } })
    if (error) return reply({ account, rooms: [], status: 'unavailable' })
    return reply({ account, rooms: onlineLiveRooms(data), status: 'ready' })
  } catch { return reply({ error: 'Connection unavailable' }, 503) }
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin || !req.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'Invalid request' }, 403)
  try {
    const body = await req.text()
    if (body.length > 180000) return reply({ error: 'Request too large' }, 413)
    const input = JSON.parse(body)
    if (input.action === 'google') {
      const client = await identityClient()
      const callback = new URL('/auth/callback', req.nextUrl.origin)
      callback.searchParams.set('intent', 'signin')
      callback.searchParams.set('next', '/onlineteacherv2')
      const { data, error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback.href, skipBrowserRedirect: true } })
      if (error || !data.url) return reply({ error: 'Google sign-in unavailable' }, 503)
      return reply({ url: data.url })
    }
    if (typeof input?.action === 'string' && input.action.startsWith('live-')) {
      const { client, account } = await onlineIdentity()
      if (!account) return reply({ error: 'Sign in again' },401)
      const result = await v2LiveCommand(client,input,account.id)
      if (input.action === 'live-end' && 'status' in result && result.status === 'ended' && 'id' in result && typeof result.id === 'string' &&
          process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED === 'true') {
        // Reuse the existing media ejection endpoint, which independently verifies
        // the verified caller, ended room and commissioned provider permissions.
        let closed = false
        try {
          const { data: { session } } = await client.auth.getSession()
          if (session?.user.id === account.id) {
            const url = new URL('/api/live/voice/'+encodeURIComponent(result.id),req.nextUrl.origin)
            const voiceRequest = new NextRequest(url,{method:'DELETE',headers:{
              origin:req.nextUrl.origin,host:req.nextUrl.host,authorization:'Bearer '+session.access_token,
            }})
            closed = (await closeCanonicalVoice(voiceRequest,{params:Promise.resolve({sessionId:result.id})})).ok
          }
        } catch { /* Classroom is already ended; report media uncertainty separately. */ }
        return reply({...result,voiceCleanup:closed?'closed':'unconfirmed'})
      }
      return reply(result)
    }
    if (input.action !== 'profile') return reply({ error: 'Unsupported action' }, 400)
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (!name || name.length > 60) return reply({ error: 'Enter a display name (1–60 characters)' }, 400)
    const { client, account } = await onlineIdentity()
    if (!account) return reply({ error: 'Sign in again' }, 401)
    const { data, error } = await client.from('profiles').update({ full_name: name }).eq('id', account.id).select('full_name').single()
    if (error || !data) return reply({ error: 'Profile could not be saved' }, 503)
    return reply({ name: data.full_name })
  } catch (error) {
    if (error instanceof V2LiveError) return reply({ error: error.message },error.status)
    return reply({ error: 'Connection unavailable' },503)
  }
}
