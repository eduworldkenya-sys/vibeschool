import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const menu = readFileSync('components/live-classroom/VibeClassAccountMenu.tsx', 'utf8')
const launch = readFileSync('components/live-classroom/VibeClassLaunch.tsx', 'utf8')
assert.match(launch, /<VibeClassAccountMenu\s*\/>/)
assert.match(menu, /supabase\.auth\.getUser\(\)/)
assert.match(menu, /\.eq\('id', user\.id\)/)
assert.match(menu, /fetch\('\/auth\/logout'/)
assert.match(menu, /if \(!response\.ok \|\| !\(await response\.json\(\)\)\.ok\)/)
assert.doesNotMatch(menu, /service_role|localStorage|claim_my_initial_role|accountType/)
assert.match(menu, /<dialog/)
assert.match(menu, /aria-labelledby="vibeclass-account-title"/)
console.log('VibeClass authenticated account-menu source contract passed (not full authentication or authorization proof)')
