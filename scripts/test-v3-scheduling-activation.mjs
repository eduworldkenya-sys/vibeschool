import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const schedule=readFileSync('app/api/onlineteacherv1/marketplace/schedule/route.ts','utf8')
const bookings=readFileSync('app/api/onlineteacherv1/marketplace/bookings/route.ts','utf8')
assert.match(schedule,/VIBE_ONLINE_SCHEDULING_ENABLED==='true'/)
assert.doesNotMatch(schedule,/VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED/)
assert.match(bookings,/VIBE_ONLINE_SCHEDULING_ENABLED==='true'&&process\.env\.VIBE_ONLINE_PRIVATE_BOOKING_ENABLED==='true'/)
assert.doesNotMatch(bookings,/VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED/)
console.log('PASS: V3 scheduling and private appointments have isolated, fail-closed activation gates')
