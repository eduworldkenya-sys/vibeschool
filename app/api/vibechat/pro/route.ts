import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { ProChatError, runProChatCommand } from '@/lib/vibechat/pro-bridge.mjs'

export const dynamic = 'force-dynamic'
function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' } })
}
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return reply({ ok: false, message: 'Invalid request origin.' }, 403)
  try {
    const raw = await req.text()
    if (raw.length > 8192) return reply({ ok: false, message: 'Invalid communication request.' }, 400)
    let command: unknown
    try { command = JSON.parse(raw) } catch { return reply({ ok: false, message: 'Invalid communication request.' }, 400) }
    const db = await identityClient()
    const account = await readV3Account(db)
    if (!account) return reply({ ok: false, message: 'Sign in required.' }, 401)
    const data = await runProChatCommand(db, account.id, command)
    return reply({ ok: true, data })
  } catch (error) {
    if (error instanceof ProChatError) return reply({ ok: false, message: error.message }, error.status)
    return reply({ ok: false, message: 'Communication temporarily unavailable.' }, 503)
  }
}
