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
 assert.match(migration,/not coalesce\(publication\.cbc_aligned,false¶»§q«^