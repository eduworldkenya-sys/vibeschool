import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const reads = new Set(["list", "get", "members", "discussions", "reports", "candidates"])
const writes = new Set(["create", "update", "join", "leave", "invite", "set_role", "ban", "unban", "post", "moderate", "report"])
const reply = (value: unknown, status = 200) => NextResponse.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
})
const fail = (message: string, status: number) => reply({ ok: false, message }, status)

async function invoke(action: string, data: Record<string, unknown>, expectedId?: unknown, write = false) {
  try {
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)
    if (write && expectedId !== account.id) return fail('Your account changed. Refresh before continuing.', 409)
    // Authorize the moderator/owner using the existing Communities RPC before
    // returning accepted VibeChat contacts. No new identity lookup or grants.
    if (action === 'candidates') {
      const authorization = await client.rpc('pro_vibecommunities', { p_action: 'members', p_data: data })
      if (authorization.error) return fail(authorization.error.code === '42501' ? 'Not authorized.' : 'Service temporarily unavailable.', authorization.error.code === '42501' ? 403 : 503)
      const candidates = await client.rpc('vibechat_group_candidates')
      if (candidates.error) return fail('Contacts temporarily unavailable.', 503)
      return reply({ ok: true, result: candidates.data })
    }
    const { data: result, error } = await client.rpc('pro_vibecommunities', { p_action: action, p_data: data })
    if (error) {
      if (error.code === '42501') return fail('Not authorized.', 403)
      if (error.code === '23505') return fail('This action was already submitted.', 409)
      if (error.code === '0A000') return fail('Live audio is not available.', 503)
      if (['22023','22P02','22007','22008','23502','23503','23514'].includes(error.code))
        return fail('Invalid request.', 400)
      return fail('Service temporarily unavailable.', 503)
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
