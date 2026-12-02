import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic = 'force-dynamic'
function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' } })
}
function failure(message: string, status = 400) { return reply({ ok: false, message }, status) }
const usernamePattern = /^[a-z][a-z0-9_]{2,23}$/

export async function GET(req: NextRequest) {
  try {
    const client = await identityClient()
    const username = req.nextUrl.searchParams.get('username')?.trim().replace(/^@/, '')
    if (username !== undefined && username !== null) {
      if (!usernamePattern.test(username)) return failure('Invalid username.')
      const [{ data, error }, { data: details, error: detailsError }] = await Promise.all([
        client.rpc('global_get_public_professional_profile', { p_username: username }),
        client.rpc('global_get_public_professional_details', { p_username: username }),
      ])
      if (error || detailsError) return failure('Professional profiles are temporarily unavailable.', 503)
      const profile = Array.isArray(data) ? data[0] : data
      if (!profile) return failure('This professional profile is private or unavailable.', 404)
      const detail = Array.isArray(details) ? details[0] : details
      return reply({ ok: true, profile: {
        ...profile,
        qualifications: detail?.qualifications || '',
        subjects: detail?.subjects || '',
        publications: Array.isArray(detail?.publications) ? detail.publications : [],
        is_owner: detail?.is_owner === true,
      } })
    }
    const query = (req.nextUrl.searchParams.get('q') || '').trim().slice(0, 80)
    const { data, error } = await client.rpc('global_discover_professional_profiles', {
      p_query: query, p_limit: 30,
    })
    if (error) return failure('People are temporarily unavailable.', 503)
    return reply({ ok: true, people: Array.isArray(data) ? data : [] })
  } catch { return failure('People are temporarily unavailable.', 503) }
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return failure('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 2048) return failure('Request too large.', 413)
    let body
    try { body = JSON.parse(raw) } catch { return failure('Invalid request.', 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        !['follow', 'unfollow'].includes(body.action) ||
        typeof body.username !== 'string' || !usernamePattern.test(body.username) ||
        typeof body.expectedId !== 'string') return failure('Invalid request.', 400)
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return failure('Sign in again to continue.', 401)
    if (body.expectedId !== account.id) return failure('Your account changed. Refresh before continuing.', 409)
    const rpc = body.action === 'follow' ? 'global_follow_profile' : 'global_unfollow_profile'
    const { error } = await client.rpc(rpc, { p_username: body.username })
    if (error) return failure('Could not update the follow status. Refresh and try again.', 409)
    return reply({ ok: true, followed: body.action === 'follow' })
  } catch { return failure('People are temporarily unavailable.', 503) }
}
