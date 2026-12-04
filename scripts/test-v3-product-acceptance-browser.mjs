import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createRequire } from 'node:module'
import { bindV3CreatorShell } from '../lib/onlineteacherv3/creator-shell-source.ts'
import { bindV3CommunitiesShell } from '../lib/onlineteacherv3/communities-shell-source.ts'
import { bindV3SchedulingShell } from '../lib/onlineteacherv3/scheduling-shell-source.ts'
import { bindV3DiscoveryShell } from '../lib/onlineteacherv3/discovery-shell-source.ts'
import { bindV3PersonalShell } from '../lib/onlineteacherv3/personal-shell-source.ts'
import { bindV3AdultVerificationShell } from '../lib/onlineteacherv3/adult-verification-shell-source.ts'

// A real browser exercising the approved shell and all current production shell bindings.
// The HTTP fixture is deliberately read-only. No database/auth/production credit is awarded.
const { chromium } = createRequire(import.meta.url)((process.env.V3_ACCEPTANCE_MODULES || '/tmp/v3-qa/node_modules') + '/playwright')
const source = readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html', 'utf8')
const html = bindV3AdultVerificationShell(bindV3PersonalShell(bindV3DiscoveryShell(bindV3SchedulingShell(bindV3CommunitiesShell(bindV3CreatorShell(source)))))).replace('</head>', () => '<script>window.__v3Account=null;window.__v3Scope="vibe-v3:guest:";</script></head>')
const hashes = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => "'sha256-" + createHash('sha256').update(m[1]).digest('base64') + "'")
assert.equal(hashes.length, 5, 'Fixture must preserve production script count')
const requests = []
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (req.method === 'GET' && path === '/onlineteacherv3') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src " + hashes.join(' ') + "; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" })
    return res.end(html)
  }
  requests.push({ method: req.method, path })
  const publicReads = new Set(['/api/pro-publishing', '/api/onlineteacherv3/people', '/api/onlineteacherv3/discovery', '/api/onlineteacherv3/communities', '/api/onlineteacherv3/requests', '/api/onlineteacherv3/podcasts', '/api/onlineteacherv1/marketplace/listings'])
  const status = req.method !== 'GET' || path.startsWith('/api/onlineteacherv3/personal') ? 401 : publicReads.has(path) ? 200 : 501
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(status === 200 ? { ok: true, items: [], people: [], communities: [], requests: [], listings: [], podcasts: [] } : { ok: false, message: 'Not implemented in read-only browser fixture' }))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
const tabs = ['For you', 'Live', 'Upcoming', 'Minis', 'VibePods', 'People', 'Requests', 'Communities', 'Following']
const report = { evidenceScope: 'LOCAL_BOUND_SHELL_READ_ONLY_FIXTURE', productionAcceptance: 'UNTESTED', databasePersistence: 'UNTESTED', authenticatedJourneys: 'UNTESTED', results: [], inventories: [], pageErrors: [], fixtureRequests: requests }
const reportPath = process.env.V3_ACCEPTANCE_REPORT || 'artifacts/v3-product-acceptance.json'
const extraArgs = process.env.V3_ACCEPTANCE_SANDBOX === '1' ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-zygote', '--single-process'] : []
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 360, height: 780 }]) {
    const browser = await chromium.launch({ headless: true, args: extraArgs })
    try {
      const page = await browser.newPage({ viewport })
      page.on('pageerror', e => report.pageErrors.push({ width: viewport.width, message: e.message }))
      const action = id => page.locator('[data-do="' + id + '"]:visible').first()
      const route = async expected => {
        await page.locator('#pMain[aria-label="' + expected + '"]').waitFor({ state: 'visible', timeout: 5000 })
      }
      const snapshot = async id => {
        const controls = await page.evaluate(() => [...document.querySelectorAll('button,a,input,select,textarea,form,[role="tab"],[role="menuitem"]')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => ({ tag: e.tagName.toLowerCase(), action: e.getAttribute('data-do'), label: (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '').trim().slice(0, 120), disabled: e.matches(':disabled,[aria-disabled="true"]') })))
        report.inventories.push({ id, width: viewport.width, controls })
      }
      const check = async (id, fn) => {
        try { await fn(); await snapshot(id); report.results.push({ id, width: viewport.width, status: 'PASS' }) }
        catch (error) {
          const message=String(error.message)
          const blocked=/Target page, context or browser has been closed|Page crashed|browserType\.launch/.test(message)
          report.results.push({ id, width: viewport.width, status: blocked?'BLOCKED':'FAIL', error: message.slice(0, 800) })
        }
      }
      await check('guest.home', async () => {
        const response = await page.goto(origin + '/onlineteacherv3', { waitUntil: 'domcontentloaded' })
        assert.equal(response.status(), 200)
        await route('home')
        assert.equal(await action('start').count(), 1)
        assert.equal(await action('join-code').count(), 1)
      })
      await check('guest.zone', async () => {
        await action('go:market').click({ timeout: 5000 })
        await route('market')
        for (const tab of tabs) assert.equal(await action('hub-zone:' + tab).count(), 1, tab)
      })
      for (const tab of tabs) {
        await check('guest.zone.' + tab, async () => {
          await action('hub-zone:' + tab).click({ timeout: 5000 })
          await page.locator('[data-do="hub-zone:' + tab + '"][aria-pressed="true"]:visible').first().waitFor({ timeout: 5000 })
          await route('market')
        })
      }
      await check('guest.auth', async () => {
        await action('go:auth').click({ timeout: 5000 })
        await route('auth')
        await action('google-signin').waitFor({ state: 'visible', timeout: 5000 })
        // Do not start OAuth; no production identity is involved.
        await action('go:home').click({ timeout: 5000 })
        await route('home')
      })
      await check('guest.go-live-auth-guard', async () => {
        await action('start').click({ timeout: 5000 })
        await route('auth')
        await action('go:home').click({ timeout: 5000 })
        await route('home')
      })
      await check('guest.create-pods-disabled', async () => {
        await action('hub-create').click({ timeout: 5000 })
        for (const id of ['hub-start-pod', 'hub-new-pod', 'hub-new-mini', 'ad-manage']) {
          assert.equal(await action(id).count(), 0, id)
        }
        assert.equal(await page.locator('.pro-creategrid [data-do^="hub-publishing:create:"]:visible').count(), 0)
        for (const id of ['start', 'universal:tools', 'schedule-new', 'hub-new-request', 'hub-new-community']) {
          assert.ok(await page.locator('.pro-creategrid [data-do="' + id + '"]:visible').count(), id)
        }
        await page.keyboard.press('Escape')
      })
      await check('guest.no-horizontal-overflow', async () => {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
      })
    } finally { await browser.close() }
  }
} finally {
  await new Promise(resolve => server.close(resolve))
  mkdirSync(dirname(reportPath), { recursive: true })
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ scope: report.evidenceScope, passed: report.results.filter(x => x.status === 'PASS').length, failed: report.results.filter(x => x.status === 'FAIL').length, blocked: report.results.filter(x => x.status === 'BLOCKED').length, pageErrors: report.pageErrors, failures: report.results.filter(x => x.status !== 'PASS'), reportPath }, null, 2))
}
assert.equal(report.results.filter(x => x.status !== 'PASS').length, 0, 'Browser acceptance failed or blocked: see JSON report')
assert.equal(report.pageErrors.length, 0, 'Uncaught browser errors: see JSON report')
assert.equal(requests.filter(x => x.method !== 'GET').length, 0, 'Guest browser unexpectedly attempted a write')
