import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Serve the owner's original standalone frontend, not a reconstructed UI.
// This route deliberately does not integrate with authentication, APIs or data.
export const dynamic = 'force-static'
export const runtime = 'nodejs'

export function GET() {
  const html = readFileSync(join(process.cwd(), 'app', 'onlineteacherv3', 'VibeSchool-Pro-Universal.html'), 'utf8')
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; script-src 'sha256-gEN2ER/wk3ObCKNwZsxdQtajupYKcV7FJWbTTjk4j/8=' 'sha256-Of1Fvl7+si7P5VTF9jtOIYF82tKzRsZfv5oMsWXyj2I=' 'sha256-VcQo6p5dlJGpDGGpoKoYjOn4a/0Y6zZguIBYd2ZcTes=' 'sha256-Wpro7KJ/T07UZS0G60eIAGDxmMuQhJZJYb5WvzTfL8I='; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    },
  })
}
