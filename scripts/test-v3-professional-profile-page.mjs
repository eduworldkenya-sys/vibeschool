import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'

const page=readFileSync(new URL('../app/onlineteacherv3/profile/[username]/PublicPersonProfile.tsx',import.meta.url),'utf8')
const people=readFileSync(new URL('../app/api/onlineteacherv3/people/route.ts',import.meta.url),'utf8')
const migration=readFileSync(new URL('../supabase/migrations/20261202155852_onlineteacherv3_professional_metrics.sql',import.meta.url),'utf8')

test('V3 professional details render on the canonical profile page even when the wider Global profile is private',()=>{
 assert.match(page,/\/api\/onlineteacherv3\/people\?username=/)
 assert.match(page,/\}else if\(pro\)/)
 assert.match(page,/Qualifications:/)
 assert.match(page,/Teaching subjects:/)
 assert.match(page,/Contact through VibeChat/)
 assert.match(people,/publications: Array\.isArray\(detail\?\.publications\) \? detail\.publications : \[\]/)
 assert.match(people,/is_owner: detail\?\.is_owner === true/)
})

test('public profile combines canonical VibePress content and professional portfolio safely',()=>{
 assert.match(page,/proItems\.filter\(item=>!existingResources\.some\(x=>x\.id===item\.id\)\)/)
 assert.match(page,/\/api\/onlineteacherv3\/portfolio\?username=/)
 assert.match(page,/publication_id/)
 assert.match(migration,/publication\.status = 'published'/)
 assert.match(migration,/publication\.pricing->>'type' = 'free'/)
 assert.match(migration,/not coalesce\(publication\.cbc_aligned,false\)/)
 assert.match(people,/publications: Array\.isArray\(detail\?\.publications\)/)
})

test('professional contact opens the existing VibeChat route through canonical authority',()=>{
 assert.match(page,/fetch\('\/api\/vibechat\/pro'/)
 assert.match(page,/action:'open',handle:'@'\+professional\.username,expectedId:userId/)
 assert.match(page,/\/vibechat\?from=online-teacher&thread=vc:/)
 assert.match(page,/result\.ok!==true/)
})

test('public profile route stays in V3 with canonical authenticated identity',()=>{
 const route=readFileSync(new URL('../app/onlineteacherv3/profile/[username]/page.tsx',import.meta.url),'utf8')
 const binding=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-binding.js',import.meta.url),'utf8')
 assert.match(route,/readV3Account\(await identityClient\(\)\)/)
 assert.match(binding,/location.assign\('\/vibeschool\/profile\/'\+encodeURIComponent\(value\)\)/)
 assert.doesNotMatch(page,/useGlobalAuth|\/global\/signup/)
 assert.match(page,/expectedId:userId/)
 assert.match(page,/navigator.share/)
 assert.match(page,/ownProfile/)
})
test('V3 public alias resolves to the profile implementation, never to the retired homepage',async()=>{
 const {publicV3Destination,publicImplementationPath}=await import('../lib/auth-routing.ts')
 const {normalizeJoinDestination}=await import('../lib/live/v3-join-route.mjs')
 assert.equal(publicV3Destination('/onlineteacherv3/profile/teacher_1',normalizeJoinDestination),'/vibeschool/profile/teacher_1')
 assert.equal(publicV3Destination('/vibeschool/profile/teacher_1',normalizeJoinDestination),'/vibeschool/profile/teacher_1')
 assert.equal(publicImplementationPath('/vibeschool/profile/teacher_1'),'/onlineteacherv3/profile/teacher_1')
 assert.equal(publicV3Destination('/vibeschool/profile/../admin',normalizeJoinDestination),null)
 assert.equal(publicV3Destination('/global/u/teacher_1',normalizeJoinDestination),null)
})
