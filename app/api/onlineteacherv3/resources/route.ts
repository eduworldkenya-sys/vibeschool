import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { listPrivateResources } from '@/lib/live/private-resource-library.mjs'
import { validPrivateFile, readPrivateFile, privateFilePath } from '@/lib/live/private-file.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' }
const fail = (message: string, status: number) => NextResponse.json({ ok: false, message }, { status, headers })

// Existing account/session and storage RLS are authoritative. Never accept an
// owner ID or arbitrary storage path from the browser.
export async function GET(request: NextRequest) {
  try {
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)
    const query = request.nextUrl.searchParams
    if (query.has('hash') || query.has('mime')) {
      const ref = { hash: query.get('hash'), mime: query.get('mime') }
      if (!validPrivateFile(ref)) return fail('Invalid resource reference.', 400)
      try {
        const blob = await readPrivateFile(client.storage, account.id, ref)
        const filename = privateFilePath(account.id, ref).split('/')[1]
        return new Response(blob, { headers: { ...headers, 'Content-Type': ref.mime,
          'Content-Disposition': 'attachment; filename="' + filename + '"' } })
      } catch {
        return fail('Resource is unavailable.', 404)
      }
    }
    const rawOffset = query.get('offset') ?? '0'
    const search = query.get('search') ?? ''
    if (!/^\d{1,7}$/.test(rawOffset) || Number(rawOffset) > 1000000 ||
        search.length > 128 || !/^[a-z0-9. -]*$/i.test(search)) return fail('Invalid resource query.', 400)
    const page = await listPrivateResources(client.storage, account.id, { offset: Number(rawOffset), search })
    return NextResponse.json({ ok: true, ...page }, { headers })
  } catch {
    return fail('Private resource library is unavailable. Retry shortly.', 503)
  }
}
