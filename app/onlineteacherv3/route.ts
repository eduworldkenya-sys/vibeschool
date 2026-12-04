import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from './account'
import { bindV3PublicShare, bindV3OfficialPublicPaths } from '@/lib/auth-routing'
import { bindV3CommunitiesShell } from '@/lib/onlineteacherv3/communities-shell-source'
import { bindV3CreatorShell } from '@/lib/onlineteacherv3/creator-shell-source'
import { bindV3SchedulingShell } from '@/lib/onlineteacherv3/scheduling-shell-source'
import { bindV3DiscoveryShell } from '@/lib/onlineteacherv3/discovery-shell-source'
import { bindV3PersonalShell } from '@/lib/onlineteacherv3/personal-shell-source'
import { bindV3AdultVerificationShell } from '@/lib/onlineteacherv3/adult-verification-shell-source'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const baseHeaders = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store, max-age=0',
    'Vary': 'Cookie',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
  }
  try {
    const account = await readV3Account(await identityClient())
    const source = bindV3PublicShare(readFileSync(join(process.cwd(), 'app', 'onlineteacherv3', 'VibeSchool-Pro-Universal.html'), 'utf8'))
    // Escape HTML delimiters before embedding; hash the trusted scripts.
    const json = JSON.stringify(account).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
    const bootstrap = '<script>window.__v3Account=' + json + ';window.__v3Scope="vibe-v3:"+(window.__v3Account?.id||"guest")+":";</script>'
    const html = bindV3OfficialPublicPaths(bindV3AdultVerificationShell(bindV3PersonalShell(bindV3DiscoveryShell(bindV3SchedulingShell(bindV3CommunitiesShell(bindV3CreatorShell(source))))))).replace('</head>', () => bootstrap + '</head>')
    const hashes = Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi), match =>
      "'sha256-" + createHash('sha256').update(match[1]).digest('base64') + "'")
    if (hashes.length !== 5) throw new Error('unexpected_script_count')
    return new Response(html, { headers: { ...baseHeaders,
      'Content-Security-Policy': "default-src 'none'; script-src " + hashes.join(' ') + "; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    } })
  } catch {
    return new Response('Account service temporarily unavailable. Refresh to try again.', { status: 503, headers: { ...baseHeaders,
      'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': "default-src 'none'" } })
  }
}
