import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { normalizeJoinDestination } from '@/lib/live/v3-join-route.mjs'
import { readV3Onboarding, v3OnboardingEnabled } from '@/lib/onlineteacherv3/onboarding'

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
      const next = body.next === undefined || body.next === '/' || body.next === '/onlineteacherv3' ? '/' : normalizeJoinDestination(body.next)
      if (!next) return failure('Invalid classroom destination.', 400)
      redirect.searchParams.set('next', next)
      const { data, error } = await client.auth.signInWithOAuth({ provider: 'google',
        options: { redirectTo: redirect.href, skipBrowserRedirect: true } })
      if (error || !data.url) return failure('Google sign-in could not be started.', 503)
      return reply({ ok: true, url: data.url })
    }
    if (v3OnboardingEnabled()) {
      const onboarding = await readV3Onboarding(client)
      if (onboarding.enabled && (onboarding.blocked || (!onboarding.initialComplete && onboarding.newAccount))) return failure('Complete your VibeSchool account first.', 403)
    }
    if (body.action !== 'profile' && body.action !== 'claim-username' && body.action !== 'professional-profile') return failure('Unknown account action.', 400)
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
    if (body.action === 'professional-profile') {
      const p = body.professional
      if (!p || typeof p !== 'object' || Array.isArray(p) ||
        typeof p.headline !== 'string' || p.headline.length > 100 ||
        typeof p.qualifications !== 'string' || p.qualifications.length > 500 ||
        typeof p.subjects !== 'string' || p.subjects.length > 300 ||
        typeof p.skills !== 'string' || p.skills.length > 250 ||
        typeof p.location !== 'string' || p.location.length > 80 ||
        typeof p.available !== 'boolean' || typeof p.rate !== 'string' || p.rate.length > 80 ||
        typeof p.publicProfile !== 'boolean' || typeof p.link !== 'string' || p.link.length > 2048)
        return failure('Invalid professional profile.', 400)
      let link: string | null = null
      if (p.link.trim()) {
        try {
          const parsed = new URL(p.link.trim())
          if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password)
            return failure('Enter a valid public link.', 400)
          link = parsed.href
        } catch { return failure('Enter a valid public link.', 400) }
      }
      const username = account.handle.replace(/^@/, '') || null
      if (p.publicProfile && !username) return failure('Set your username before showing your profile in People.', 409)
      const publicName = account.name.trim()
      if (p.publicProfile && publicName.length < 2) return failure('Add a public name before showing your profile in People.', 409)
      const contactPattern = /(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})|(?:\+?\d[\d\s().-]{7,}\d)/i
      if (p.publicProfile && [publicName, p.headline, p.qualifications, p.subjects, p.skills, p.location, p.rate, p.link].some(value => contactPattern.test(value)))
        return failure('Remove email addresses or phone numbers from fields shown in People.', 400)
      const fields = {
        username,
        professional_public: p.publicProfile,
        professional_headline: p.headline.trim() || null,
        professional_qualifications: p.qualifications.trim() || null,
        professional_subjects: p.subjects.trim() || null,
        professional_skills: p.skills.trim() || null,
        professional_location: p.location.trim() || null,
        professional_available: p.available,
        professional_rate: p.rate.trim() || null,
        professional_link: link,
      }
      const { data: existing, error: lookupError } = await client.from('global_public_profiles')
        .select('profile_id,display_name,username').eq('profile_id', account.id).maybeSingle()
      if (lookupError) return failure('Professional profile could not be saved.', 503)
      const profileFields = existing
        ? { ...fields, username: username || existing.username, display_name: existing.display_name || (publicName.length >= 2 ? publicName : null) }
        : { ...fields, profile_id: account.id, display_name: publicName.length >= 2 ? publicName : null }
      const { error } = await client.from('global_public_profiles').upsert(
        { ...profileFields, profile_id: account.id }, { onConflict: 'profile_id' })
      if (error) return failure('Professional profile could not be saved.', 503)
      return reply({ ok: true, professional: {
        headline: p.headline.trim(), qualifications: p.qualifications.trim(), subjects: p.subjects.trim(),
        skills: p.skills.trim(), location: p.location.trim(),
        available: p.available, rate: p.rate.trim(), publicProfile: p.publicProfile, link: link || '',
      } })
    }
    if (typeof body.name !== 'string' || typeof body.bio !== 'string' ||
      !body.name.trim() || body.name.trim().length > 60 || body.bio.length > 300)
      return failure('Invalid display name or bio.', 400)
    const { data, error } = await client.from('profiles').update({ full_name: body.name.trim(), bio: body.bio })
      .eq('id', account.id).select('full_name,bio').single()
    if (error || !data) return failure('Profile could not be saved.', 503)
    return reply({ ok: true, name: data.full_name, bio: data.bio || '' })
  } catch (error) {
    if (error instanceof Error && error.message === 'identity_setup_unavailable')
      return failure('Your VibeSchool identity could not be set up. Refresh; if it still fails, sign out and sign in with Google again.', 503)
    return failure('Account service temporarily unavailable. Refresh to retry.', 503)
  }
}
