import { NextResponse, type NextRequest } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { parseCreatorAnalyticsRange } from '@/lib/vibe-intelligence/creatorAnalytics'

export const dynamic = 'force-dynamic'

function reply(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie' },
  })
}

export async function GET(req: NextRequest) {
  try {
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return reply({ ok: false, message: 'Sign in to view creator performance.' }, 401)
    let range
    try { range = parseCreatorAnalyticsRange(req.nextUrl.searchParams) }
    catch { return reply({ ok: false, message: 'Use a valid UTC date range and day, week or month.' }, 400) }
    const { data, error } = range
      ? await client.rpc('v3_get_my_creator_metrics', range)
      : await client.rpc('v3_get_my_creator_metrics')
    if (error || !data || typeof data !== 'object' || Array.isArray(data))
      return reply({ ok: false, message: 'Creator performance is temporarily unavailable. Retry in a moment.' }, 503)
    return reply({ ok: true, metrics: data })
  } catch {
    return reply({ ok: false, message: 'Creator performance is temporarily unavailable. Retry in a moment.' }, 503)
  }
}
