import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'

import { bindV3OfficialPublicPaths, bindV3PublicShare } from '../lib/auth-routing.ts'
import { bindV3CreatorShell } from '../lib/onlineteacherv3/creator-shell-source.ts'
import { bindV3CommunitiesShell } from '../lib/onlineteacherv3/communities-shell-source.ts'
import { bindV3SchedulingShell } from '../lib/onlineteacherv3/scheduling-shell-source.ts'
import { bindV3DiscoveryShell } from '../lib/onlineteacherv3/discovery-shell-source.ts'
import { bindV3PersonalShell } from '../lib/onlineteacherv3/personal-shell-source.ts'
import { bindV3AdultVerificationShell } from '../lib/onlineteacherv3/adult-verification-shell-source.ts'

const registry = JSON.parse(readFileSync(new URL('../docs/engineering/v3-control-connections.json', import.meta.url)))
const modules = process.env.V3_ACCEPTANCE_MODULES || '/tmp/v3-qa/node_modules'
const { chromium } = createRequire(import.meta.url)(modules + '/playwright')
const url = 'https://vibeschool.co.ke/'
const executablePath = process.env.V3_CHROMIUM_PATH
const output = process.env.V3_CONTROL_REPORT || 'artifacts/v3-control-observations.json'
const sha = value => createHash('sha256').update(value).digest('hex')
const approved = readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html', 'utf8')
const composed = [
  bindV3CreatorShell, bindV3CommunitiesShell, bindV3SchedulingShell,
  bindV3DiscoveryShell, bindV3PersonalShell, bindV3AdultVerificationShell,
  bindV3OfficialPublicPaths,
].reduce((html, bind) => bind(html), bindV3PublicShare(approved)).replace('</head>', () =>
  '<script>window.__v3Account=null;window.__v3Scope="vibe-v3:"+(window.__v3Account?.id||"guest")+":";</script></head>')
const report = {
  scope: 'PRODUCTION_GUEST_READ_ONLY',
  observedAt: new Date().toISOString(),
  url,
  expectedShellDigest: sha(composed),
  controls: [],
  contexts: [],
}
const controlsByFingerprint = new Map()
const browser = await chromium.launch({ headless: true, executablePath })
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 360, height: 780 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' })
    const run = { viewport, snapshots: [], interactions: [], reads: [], blockedRequests: [], pageErrors: [] }
    report.contexts.push(run)
    // Keep the probe anonymous and read-only even if an action changes on deploy.
    await context.route('**/*', async route => {
      const request = route.request()
      const target = new URL(request.url())
      if (target.origin === new URL(url).origin && ['GET', 'HEAD'].includes(request.method()) &&
          !target.pathname.startsWith('/auth/') && !target.pathname.startsWith('/api/auth/')) return route.continue()
      if (target.origin === new URL(url).origin) run.blockedRequests.push({ method: request.method(), path: target.pathname })
      return route.abort()
    })
    try {
      const page = await context.newPage()
      page.on('pageerror', error => run.pageErrors.push(error.name))
      page.on('response', response => {
        const target = new URL(response.url())
        if (target.pathname.startsWith('/api/')) run.reads.push({ path: target.pathname, status: response.status() })
      })
      const snapshot = async id => {
        const controls = await page.evaluate(() => [...document.querySelectorAll(
          'button,a[href],input,select,textarea,form,dialog,[contenteditable],[role="button"],[role="tab"],[role="menuitem"],[data-do],[data-u],[data-cmd],summary,audio[controls],video[controls]'
        )].filter(element => element.getClientRects().length && getComputedStyle(element).visibility === 'visible').map(element => ({
          tag: element.localName,
          id: element.id || null,
          action: element.getAttribute('data-do'),
          tool: element.getAttribute('data-u'),
          command: element.getAttribute('data-cmd'),
          label: (element.getAttribute('aria-label') || element.getAttribute('placeholder') ||
            (element.matches('button,summary,[role="tab"],[role="menuitem"]') ? element.textContent : '') || '').trim().slice(0, 100),
          inert: Boolean(element.closest('[inert]')),
          disabled: element.matches(':disabled,[aria-disabled="true"]'),
        })))
        const inventory = controls.map(control => {
          const fingerprint = JSON.stringify(control)
          if (!controlsByFingerprint.has(fingerprint)) {
            controlsByFingerprint.set(fingerprint, report.controls.length)
            report.controls.push(control)
          }
          return controlsByFingerprint.get(fingerprint)
        })
        run.snapshots.push({ id, controls: inventory })
      }
      const check = async (id, action) => {
        try {
          await action()
          await snapshot(id)
          run.interactions.push({ id, status: 'PASS' })
        } catch (error) {
          run.interactions.push({ id, status: 'FAIL', error: String(error.message).slice(0, 500) })
        }
      }
      const control = action => page.locator('[data-do=' + JSON.stringify(action) + ']:visible').first()
      const main = route => page.locator('#pMain[aria-label=' + JSON.stringify(route) + ']').waitFor({ timeout: 5000 })
      const click = action => control(action).click({ timeout: 5000 })
      const load = async () => {
        const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
        assert.equal(response.status(), 200)
        const html = await response.text()
        const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1])
        const policy = response.headers()['content-security-policy']
        assert.ok(scripts.length > 0)
        assert.ok(scripts.every(script => policy?.includes("'sha256-" + createHash('sha256').update(script).digest('base64') + "'")))
        run.document = { url: response.url(), digest: sha(html), scripts: scripts.map(sha) }
        assert.equal(run.document.url, url, 'Production root redirected away from the official entry')
        assert.equal(run.document.digest, report.expectedShellDigest, 'Production shell differs from the checked-out composition')
        await main('home')
      }
      await check('home', load)
      await check('zone', async () => { await click('go:market'); await main('market') })
      for (const tab of registry.zoneTabs) {
        await check('zone.' + tab, async () => {
          await click('hub-zone:' + tab)
          await page.locator('[data-do=' + JSON.stringify('hub-zone:' + tab) + '][aria-pressed="true"]:visible').first().waitFor({ timeout: 5000 })
        })
      }
      await check('reload.home', load)
      await check('create', async () => {
        await click('hub-create')
        for (const { action, disabled } of registry.createMenu) {
          await control(action).waitFor({ timeout: 5000 })
          assert.equal(await control(action).isDisabled(), disabled, action)
        }
      })
      await check('go-live.guest-gate', async () => {
        await page.keyboard.press('Escape')
        await click('start')
        await main('auth')
      })
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
}
for (const run of report.contexts) {
  assert.equal(run.pageErrors.length, 0, output)
  assert.equal(run.blockedRequests.length, 0, output)
  assert.ok(run.interactions.every(item => item.status === 'PASS'), output)
}
