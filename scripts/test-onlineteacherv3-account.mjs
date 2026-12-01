import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'
const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8')
const html=read('app/onlineteacherv3/VibeSchool-Pro-Universal.html')
const route=read('app/onlineteacherv3/route.ts')
const api=read('app/api/onlineteacherv3/account/route.ts')
const account=read('app/onlineteacherv3/account.ts')
test('V3 scripts compile and simulated account actions cannot grant identity',()=>{
 const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
 assert.equal(scripts.length,4)
 scripts.forEach(m=>new Script(m[1]))
 assert.doesNotMatch(html,/case'demo-account'|case'demo-custom'|user=read\('profile'|write\('profile',/)
 assert.match(html,/user=window\.__v3Account/)
 assert.match(html,/window\.__v3Scope/)
})
test('V3 identity stays server verified and personalized HTML is not cached',()=>{
 assert.match(route,/private, no-store/)
 assert.match(route,/force-dynamic/)
 assert.match(route,/createHash\('sha256'\)/)
 assert.match(account,/auth\.getUser\(\)/)
 assert.match(account,/get_my_auth_access_state/)
 assert.match(account,/email_verified === true/)
 assert.match(api,/body.expectedId !== account.id/)
 assert.match(api,/\.eq\('id', account.id\)/)
 assert.match(api,/vs_claim_my_username/)
 assert.match(api,/req.headers.get\('origin'\) !== req.nextUrl.origin/)
 assert.match(read('app/auth/callback/route.ts'),/next === '\/onlineteacherv3'/)
})
