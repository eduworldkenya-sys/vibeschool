import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const kinds = ['Job', 'Project', 'Service', 'Internship', 'Consultation'] as const
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const reply = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
})
const failure = (message: string, status = 400, code?: string) => reply({ ok: false, message, ...(code ? { code } : {}) }, status)
const identityFailure = () => failure(
  'Your VibeSchool identity could not be set up. Refresh this page; if it still fails, sign out and sign in with Google again.',
  503, 'identity_setup_unavailable',
)
const isCanonicalIdentityFailure = (error: { message?: string } | null) =>
  typeof error?.message === 'string' && /Active VibeSchool Google account required|canonical person identity/i.test(error.message)
const kindValue = (value: unknown) => typeof value === 'string'
  ? kinds.find(kind => kind.toLowerCase() === value.toLowerCase())?.toLowerCase() ?? null
  : null

export async function GET(req: NextRequest) {
  const saved = req.nextUrl.searchParams.get('saved') === '1'
  const kind = req.nextUrl.searchParams.get('kind')
  const normalizedKind = kind && kind !== 'All' ? kindValue(kind) : null
  if (kind && kind !== 'All' && !normalizedKind) return failure('Invalid opportunity type.')
  const query = (req.nextUrl.searchParams.get('q') || '').trim().slice(0, 80)
  try {
    const client = await identityClient()
    if (saved) {
      const account = await readV3Account(client)
      if (!account) return failure('Sign in again to continue.', 401)
      const { data, error } = await client.rpc('vibezone_list_saved_opportunities', {
        p_limit: 100, p_offset: 0,
      })
      if (error) return failure('Saved opportunities are temporarily unavailable.', 503)
      return reply({ ok: true, opportunities: Array.isArray(data) ? data : [] })
    }
    const { data, error } = await client.rpc('vibezone_list_opportunities', {
      p_kind: normalizedKind, p_query: query, p_limit: 100, p_offset: 0,
    })
    if (error) return failure('Opportunities are temporarily unavailable.', 503)
    return reply({ ok: true, opportunities: Array.isArray(data) ? data : [] })
  } catch { return failure('Opportunities are temporarily unavailable.', 503) }
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return failure('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 4096) return failure('Request too large.', 413)
    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return failure('Invalid request.', 400)
      body = parsed as Record<string, unknown>
    } catch { return failure('Invalid request.', 400) }

    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return failure('Sign in again to continue.', 401)
    if (body.expectedId !== account.id) return failure('Your account changed. Refresh before continuing.', 409)

    if (body.action === 'create' && !account.handle) return failure(
      'Choose a unique username in Your account before publishing an opportunity.', 409, 'username_required',
    )

    if (body.action === 'create' || body.action === 'update') {
      const kind = kindValue(body.kind)
      if (!kind || typeof body.title !== 'string' || typeof body.details !== 'string' ||
          typeof body.expertise !== 'string' || body.title.trim().length < 1 || body.title.length > 100 ||
          body.details.trim().length < 1 || body.details.length > 1200 || body.expertise.length > 80)
        return failure('Enter a valid type, title, details and skill or topic.')

      if (body.action === 'create') {
        if (typeof body.requestId !== 'string' || !uuid.test(body.requestId)) return failure('Invalid publish request.')
        const confirmed = body.confirmed === true
        const { data, error } = await client.rpc('vibezone_create_opportunity', {
          p_expected_owner_id: account.id, p_request_id: body.requestId,
          p_kind: kind, p_title: body.title, p_details: body.details,
          p_expertise: body.expertise, p_publish: true, p_confirmed: confirmed,
        })
        if (isCanonicalIdentityFailure(error)) return identityFailure()
        if (error || typeof data !== 'string') return failure(
          confirmed ? 'The opportunity could not be published. Check the details and try again.' : 'Publishing confirmation is required.',
          error ? 409 : 503,
        )
        return reply({ ok: true, id: data })
      }

      if (typeof body.id !== 'string' || !uuid.test(body.id)) return failure('Invalid opportunity.')
      const { data, error } = await client.rpc('vibezone_update_opportunity', {
        p_expected_owner_id: account.id, p_id: body.id, p_kind: kind,
        p_title: body.title, p_details: body.details, p_expertise: body.expertise,
      })
      if (isCanonicalIdentityFailure(error)) return identityFailure()
      if (error || data !== true) return failure('The opportunity could not be updated. Refresh and try again.', 409)
      return reply({ ok: true })
    }

    if (body.action === 'save') {
      if (typeof body.id !== 'string' || !uuid.test(body.id) || typeof body.saved !== 'boolean')
        return failure('Invalid save request.')
      const { data, error } = await client.rpc('vibezone_set_opportunity_saved', {
        p_opportunity_id: body.id, p_saved: body.saved,
      })
      if (isCanonicalIdentityFailure(error)) return identityFailure()
      if (error || data !== body.saved) return failure('The saved list could not be updated. Refresh and try again.', 409)
      return reply({ ok: true, saved: data })
    }

    if (body.action === 'close') {
      if (typeof body.id !== 'string' || !uuid.test(body.id)) return failure('Invalid opportunity.')
      const { data, error } = await client.rpc('vibezone_close_opportunity', {
        p_expected_owner_id: account.id, p_id: body.id, p_confirmed: body.confirmed === true,
      })
      if (isCanonicalIdentityFailure(error)) return identityFailure()
      if (error || data !== true) return failure('The opportunity could not be closed. Refresh and try again.', 409)
      return reply({ ok: true, status: 'closed' })
    }

    if (body.action === 'contact') {
      if (typeof body.id !== 'string' || !uuid.test(body.id)) return failure('Invalid opportunity.')
      const { data, error } = await client.rpc('vibezone_contact_opportunity', { p_opportunity_id: body.id })
      if (isCanonicalIdentityFailure(error)) return identityFailure()
      if (error) return failure('This opportunity is not available for contact through VibeChat.', 403)
      return reply({ ok: true, threadId: typeof data === 'string' ? data : null, pending: data == null })
    }

    return failure('Unknown opportunity action.')
  } catch (error) {
    if (error instanceof Error && error.message === 'identity_setup_unavailable') return identityFailure()
    return failure('Opportunities are temporarily unavailable. Refresh to retry.', 503, 'opportunities_unavailable')
  }
}
