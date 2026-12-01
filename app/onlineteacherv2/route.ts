import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { onlineIdentity } from './connection'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  let account: Awaited<ReturnType<typeof onlineIdentity>>['account'] = null
  try { account = (await onlineIdentity()).account } catch { /* Fail closed to guest. */ }
  const folder = join(process.cwd(), 'app', 'onlineteacherv2')
  const source = readFileSync(join(folder, 'VibeClass-Pro.html'), 'utf8')
  const bridge = readFileSync(join(folder, 'backend-bridge.js'), 'utf8') + '\n' + readFileSync(join(folder, 'native-live.js'), 'utf8') + '\n' + readFileSync(join(folder, 'native-materials-chat.js'), 'utf8')
  const scope = account ? createHash('sha256').update(account.id).digest('hex').slice(0, 32) : 'guest'
  // Do not let prototype storage or fake accounts cross real account boundaries.
  const bootstrap = JSON.stringify(account).replace(/</g, '\\u003c')
  const marker = "applyTheme();go('home');const hash="
  if (!source.includes(marker) || !source.includes("let user=read('profile',null)")) throw Error('V2 bridge anchor missing')
  const html = source
    .replaceAll('vibe-complete-', 'v2-' + scope + '-vibe-complete-')
    .replaceAll('vibestudio-pro-v1', 'v2-' + scope + '-vibestudio-pro-v1')
    .replaceAll('vibestudio-pro-boards-v2', 'v2-' + scope + '-vibestudio-pro-boards-v2')
    .replaceAll('vibe-hub-media-v1', 'v2-' + scope + '-vibe-hub-media-v1')
    .replace("let user=read('profile',null)", () => "let user=" + bootstrap + ";if(user){const localProfile=read('profile',{});user.handle=localProfile?.handle||'';user.bio=localProfile?.bio||''}let ignoredBootstrap=null")
    .replace(marker, () => bridge + '\n' + marker)
  const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi), m => "'sha256-" + createHash('sha256').update(m[1]).digest('base64') + "'")
  if (scripts.length !== 4) throw Error('Unexpected V2 script count')
  return new Response(html, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src " + scripts.join(' ') + "; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  } })
}
