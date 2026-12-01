import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { miniVoiceEnabled } from '@/lib/minis/voice-release'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const reads = new Set(["list", "get", "episodes", "get_episode", "invitations", "guests", "participation", "polls", "playback"])
const writes = new Set(["create", "update", "create_episode", "edit_episode", "publish_episode", "unpublish_episode", "invite_guest", "respond_guest", "remove_guest", "join_listener", "leave_listener", "create_poll", "close_poll", "vote", "react", "start_live", "join_live", "attach_audio", "withdraw_audio"])
const reply = (value: unknown, status = 200) => NextResponse.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
})
const fail = (message: string, status: number) => reply({ ok: false, message }, status)

async function invoke(action: string, data: Record<string, unknown>, expectedId?: unknown, write = false) {
  try {
    if ((action === 'playback' || action === 'publish_episode') && !miniVoiceEnabled()) return fail('Audio is not available.', 503)
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)
    if (write && expectedId !== account.id) return fail('Your account changed. Refresh before continuing.', 409)
    const { data: result, error } = await client.rpc('pro_vibepods', { p_action: action, p_data: data })
    if (error) {
      if (error.code === '42501') return fail('Not authorized.', 403)
      if (error.code === '23505') return fail('This action was already submitted.', 409)
      if (error.code === '0A000') return fail('Live audio is not available.', 503)
      if (['22023','22P02','22007','22008','23502','23503','23514'].includes(error.code))
        return fail('Invalid request.', 400)
      return fail('Service temporarily unavailable.', 503)
    }
    if (action === 'playback') {
      if (!miniVoiceEnabled()) return fail('Audio is not available.', 503)
      const path = result?.audio_path
      if (typeof path !== 'string' || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.wav$/i.test(path))
        return fail('Audio is not available.', 503)
      const { data: signed, error: storageError } = await client.storage.from('mini-voice').createSignedUrl(path, 60)
      if (storageError || !signed?.signedUrl) return fail('Audio is not available.', 503)
      return reply({ ok: true, result: { url: signed.signedUrl, expiresIn: 60 } })
    }
    return reply({ ok: true, result })
  } catch { return fail('Service temporarily unavailable.', 503) }
}

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get('action') ?? 'list'
  if (!reads.has(action)) return fail('Invalid action.', 400)
  const data: Record<string, unknown> = {}
  for (const key of ['communityId','podcastId','episodeId']) {
    const value = req.nextUrl.searchParams.get(key)
    if (value !== null) data[key] = value
  }
  return invoke(action, data)
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return fail('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 12000) return fail('Request too large.', 413)
    const body = JSON.parse(raw)
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        typeof body.action !== 'string' || !writes.has(body.action) ||
        !body.data || typeof body.data !== 'object' || Array.isArray(body.data))
      return fail('Invalid request.', 400)
    return invoke(body.action, body.data, body.expectedId, true)
  } catch { return fail('Invalid request.', 400) }
}
