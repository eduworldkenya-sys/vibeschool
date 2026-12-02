import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic = 'force-dynamic'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const usernamePattern = /^[a-z][a-z0-9_]{2,23}$/
const columns = 'id,kind,title,description,publication_id,is_public,created_at,updated_at'
function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}
function fail(message: string, status = 400) { return reply({ ok: false, message }, status) }

export async function GET(req: NextRequest) {
  try {
    const client = await identityClient()
    const username = req.nextUrl.searchParams.get('username')
    if (username !== null) {
      if (!usernamePattern.test(username)) return fail('Invalid username.')
      const { data, error } = await client.rpc('pro_get_public_portfolio', { p_username: username })
      if (error) return fail('Public portfolio temporarily unavailable.', 503)
      return reply({ ok: true, items: data ?? [] })
    }
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)
    const [items, evidence] = await Promise.all([
      client.from('pro_professional_portfolio').select(columns).eq('owner_id', account.id).order('created_at', { ascending: false }),
      client.from('vibe_publications').select('id,title,status').eq('author_id', account.id).order('updated_at', { ascending: false }),
    ])
    if (items.error || evidence.error) return fail('Portfolio temporarily unavailable.', 503)
    return reply({ ok: true, items: items.data ?? [], evidence: evidence.data ?? [] })
  } catch { return fail('Portfolio temporarily unavailable.', 503) }
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin || !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return fail('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 12000) return fail('Request too large.', 413)
    let body
    try { body = JSON.parse(raw) } catch { return fail('Invalid request.') }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !['create','update','remove'].includes(body.action) || typeof body.expectedId !== 'string') return fail('Invalid request.')
    if (body.action !== 'create' && (typeof body.id !== 'string' || !uuid.test(body.id))) return fail('Invalid item.')
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)
    if (account.id !== body.expectedId) return fail('Your account changed. Refresh before continuing.', 409)
    if (body.action === 'remove') {
      const { data, error } = await client.from('pro_professional_portfolio').delete().eq('owner_id', account.id).eq('id', body.id).select('id').maybeSingle()
      if (error || !data) return fail('Item unavailable or could not be removed.', 409)
      return reply({ ok: true })
    }
    if (!['work_sample','project','achievement'].includes(body.kind) || typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120 || typeof body.description !== 'string' || body.description.length > 2000 || typeof body.is_public !== 'boolean' || (body.publication_id !== null && (typeof body.publication_id !== 'string' || !uuid.test(body.publication_id)))) return fail('Check the title, evidence and visibility.')
    if (body.is_public && !account.professional.publicProfile) return fail('Enable your public professional profile first.', 409)
    const fields = { kind: body.kind, title: body.title.trim(), description: body.description.trim(), publication_id: body.publication_id, is_public: body.is_public }
    const query = body.action === 'create'
      ? client.from('pro_professional_portfolio').insert({ ...fields, owner_id: account.id })
      : client.from('pro_professional_portfolio').update(fields).eq('owner_id', account.id).eq('id', body.id)
    const { data, error } = await query.select(columns).maybeSingle()
    if (error || !data) return fail('Could not save this item. Check ownership, visibility and public contact details.', 409)
    return reply({ ok: true, item: data })
  } catch { return fail('Portfolio temporarily unavailable.', 503) }
}

