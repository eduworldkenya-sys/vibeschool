import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { validSameOriginMutation } from '@/lib/identity/origin'
import { validateInterests } from '@/components/v3-onboarding/form-model'
import { validateUsername } from '@/lib/identity/username'
import { readV3Onboarding, v3OnboardingEnabled, verifiedV3GoogleEmail } from '@/lib/onlineteacherv3/onboarding'

export const dynamic = 'force-dynamic'
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
const fail = (message: string, status: number) => reply({ ok: false, message }, status)
export async function POST(req: NextRequest) {
  if (!v3OnboardingEnabled()) return fail('Onboarding unavailable.', 404)
  if (!validSameOriginMutation(req) || !req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return fail('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 4096) return fail('Request too large.', 413)
    let body: any
    try { body = JSON.parse(raw) } catch { return fail('Invalid request.', 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Invalid request.', 400)
    const client = await identityClient()
    const { data: { user }, error } = await client.auth.getUser()
    if (error || !user || !verifiedV3GoogleEmail(user)) return fail('Sign in with Google to continue.', 401)
    if (body.expectedId !== user.id) return fail('Your account changed. Refresh before continuing.', 409)
    const state = await readV3Onboarding(client)
    if (!state.enabled) return fail('Onboarding unavailable.', 503)
    if (body.action === 'request-review') {
      if (!state.blocked) return fail('Your account no longer needs eligibility review. Refresh to continue.', 409)
      if (Object.keys(body).some(key => !['action', 'expectedId'].includes(key))) return fail('Invalid review request.', 400)
      const { data: caseId, error: reviewError } = await client.rpc('submit_contact_request', {
        p_category: 'account',
        p_subject: 'V3 account eligibility review',
        p_message: 'I am requesting review of my current V3 account eligibility classification. Please use the existing verified account and safeguarding records to determine whether correction is appropriate.',
      })
      if (reviewError || typeof caseId !== 'string' || !caseId) return fail('Could not request review. Try again or contact support.', 503)
      return reply({ ok: true, caseId })
    }
    if (state.blocked) return fail('This account is not eligible for the adult-only service. Contact support if this is incorrect.', 403)
    if (body.action === 'availability') {
      const username = typeof body.username === 'string' ? validateUsername(body.username) : null
      if (!username || !state.missing.username) return fail('Invalid username.', 400)
      const { data, error } = await client.rpc('v3_onboarding_username_available', { p_username: username })
      if (error || typeof data !== 'boolean') return fail('Unable to check availability.', 503)
      return reply({ ok: true, available: data })
    }
    if (body.action !== 'complete') return fail('Invalid action.', 400)
    const interests = body.interests === undefined ? undefined : validateInterests(body.interests)
    if (interests === null) return fail('Choose valid interests or skip this step.', 400)
    if (state.complete && interests === undefined) return reply({ ok: true })
    const username = typeof body.username === 'string' ? validateUsername(body.username) : null
    if (state.missing.username && !username) return fail('Choose a valid username.', 400)
    if (state.missing.displayName && (typeof body.displayName !== 'string' || !body.displayName.trim() || body.displayName.trim().length > 100)) return fail('Enter a display name.', 400)
    if (state.missing.birthDate && (typeof body.birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.birthDate))) return fail('Choose a valid date of birth.', 400)
    const args = { p_display_name: state.missing.displayName ? body.displayName : null, p_username: state.missing.username ? username : null, p_birth_date: state.missing.birthDate ? body.birthDate : null, p_versions: state.missing.policies ? body.acceptedPolicies ?? null : null }
    const { data, error: saveError } = interests === undefined
      ? await client.rpc('v3_complete_onboarding', args)
      : await client.rpc('v3_complete_onboarding_with_interests', { ...args, p_interests: interests })
    if (saveError?.code === '23505') return fail('Username unavailable. Choose another.', 409)
    if (saveError?.code === '22023' || saveError?.code === '22007' || saveError?.code === '22008') return fail('Please review your information and current policies, then try again.', 400)
    if (saveError) return fail('Could not save your information. Please try again.', 503)
    if (data?.code === 'age_blocked') return fail('This account is not eligible for the adult-only service. Contact support if this is incorrect.', 403)
    if (data?.ok !== true) return fail('Could not complete onboarding.', 503)
    return reply({ ok: true })
  } catch { return fail('Onboarding temporarily unavailable.', 503) }
}
