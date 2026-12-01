import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic = 'force-dynamic'
function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' } })
}
function failure(message: string, status: number) { return reply({ ok: false, message }, status) }

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return failure('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 4096) return failure('Request too large.', 413)
    let body
    try { body = JSON.parse(raw) } catch { return failure('Invalid request.', 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return failure('Invalid request.', 400)
    const client = await identityClient()
    if (body.action === 'login') {
      const redirect = new URL('/auth/callback', req.nextUrl.origin)
      redirect.searchParams.set('intent', 'signin')
      redirect.searchParams.set('next', '/onlineteacherv3')
      const { data, error } = await client.auth.signInWithOAuth({ provider: 'google',
        options: { redirectTo: redirect.href, skipBrowserRedirect: true } })
      if (error || !data.url) return failure('Google sign-in could not be started.', 503)
      return reply({ ok: true, url: data.url })
    }
    if (body.action !== 'profile' && body.action !== 'claim-username') return failure('Unknown account action.', 400)
    const account = await readV3Account(client)
    if (!account) return failure('Sign in again to continue.', 401)
    if (body.expectedId !== account.id) return failure('Your account changed. Refresh before saving.', 409)
    if (body.action === 'claim-username') {
      if (typeof body.username !== 'string' || !/^[a-z][a-z0-9_]{2,23}$/.test(body.username))
        return failure('Enter a valid username.', 400)
      if (account.handle && account.handle !== '@' + body.username) return failure('Your username is already set.', 409)
      if (account.handle) return reply({ ok: true, username: body.username })
      const { data, error } = await client.rpc('vs_claim_my_username', { p_username: body.username })
      if (error || !data || data.username !== body.username) return failure('Username could not be claimed. Choose another or refresh.', 409)
      return reply({ ok: true, username: data.username })
    }
    if (typeof body.name !== 'string' || typeof body.bio !== 'string' ||
      !body.name.trim() || body.name.trim().length > 60 || body.bio.length > 300)
      return failure('Invalid display name or bio.', 400)
    const { data, error } = await client.from('profiles').update({ full_name: body.name.trim(), bio: body.bio })
      .eq('id', account.id).select('full_name,bio').single()
    if (error || !data) return failure('Profile could not be saved.', 503)
    return reply({ ok: true, name: data.full_name, bio: data.bio || '' })
  } catch { return failure('Account service temporarily unavailable.', 503) }
}
