import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'

const migration=readFileSync(new URL('../supabase/migrations/20261202151516_onlineteacherv3_professional_metrics.sql',import.meta.url),'utf8')
const account=readFileSync(new URL('../app/api/onlineteacherv3/account/route.ts',import.meta.url),'utf8')
const accountReader=readFileSync(new URL('../app/onlineteacherv3/account.ts',import.meta.url),'utf8')
const people=readFileSync(new URL('../app/api/onlineteacherv3/people/route.ts',import.meta.url),'utf8')
const metrics=readFileSync(new URL('../app/api/onlineteacherv3/creator-metrics/route.ts',import.meta.url),'utf8')
const panel=readFileSync(new URL('../lib/pro-publishing/ProPublishingPanel.tsx',import.meta.url),'utf8')
const shell=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')

test('profile qualifications and teaching subjects extend the canonical profile record',()=>{
 assert.match(migration,/alter table public\.global_public_profiles\s+add column professional_qualifications text,\s+add column professional_subjects text/i)
 assert.match(migration,/global_public_profiles_professional_qualifications_ck/)
 assert.match(migration,/global_public_profiles_professional_subjects_ck/)
 assert.match(account,/professional_qualifications: p\.qualifications\.trim\(\)/)
 assert.match(account,/professional_subjects: p\.subjects\.trim\(\)/)
 assert.match(accountReader,/professional_qualifications/)
 assert.match(accountReader,/professional_subjects/)
})

test('profile fields validate lengths and block public contact details',()=>{
 assert.match(account,/p\.qualifications\.length > 500/)
 assert.match(account,/p\.subjects\.length > 300/)
 assert.match(account,/\[publicName, p\.headline, p\.qualifications, p\.subjects, p\.skills, p\.location, p\.rate, p\.link\]/)
 assert.match(shell,/id="uQualifications"/)
 assert.match(shell,/id="uSubjects"/)
 assert.match(shell,/qualifications:\$\('uQualifications'\)\.value\.trim\(\)/)
 assert.match(shell,/subjects:\$\('uSubjects'\)\.value\.trim\(\)/)
})

test('public profile details only expose opted-in active professional data',()=>{
 assert.match(migration,/professional_public = true and pp\.username = i\.username/)
 assert.match(migration,/p\.account_status = 'active'::public\.account_status and p\.is_anonymized = false/)
 assert.match(people,/global_get_public_professional_details/)
 assert.match(people,/qualifications: detail\?\.qualifications \|\| ''/)
 assert.match(people,/subjects: detail\?\.subjects \|\| ''/)
})

test('creator metrics aggregate canonical views, saves and follows for auth.uid only',()=>{
 assert.match(migration,/v_owner uuid := auth\.uid\(\)/)
 assert.match(migration,/public\.vibe_publication_views/)
 assert.match(migration,/v\.viewer_id is not null/)
 assert.match(migration,/public\.vibe_workspace_items/)
 assert.match(migration,/public\.global_profile_follows/)
 assert.match(migration,/p\.author_id = v_owner/)
 assert.match(migration,/revoke all on function public\.v3_get_my_creator_metrics\(\) from public, anon, service_role/i)
 assert.match(migration,/grant execute on function public\.v3_get_my_creator_metrics\(\) to authenticated/i)
 assert.doesNotMatch(migration,/email|phone|viewer_id.*jsonb_build_object/i)
})

test('metrics API requires the canonical authenticated account and returns actionable service errors',()=>{
 assert.match(metrics,/readV3Account\(client\)/)
 assert.match(metrics,/Sign in to view creator performance/)
 assert.match(metrics,/v3_get_my_creator_metrics/)
 assert.match(metrics,/temporarily unavailable\. Retry in a moment/)
 assert.match(metrics,/Cache-Control.*private, no-store/)
})

test('publishing panel loads real performance data and identifies its scope',()=>{
 assert.match(panel,/\/api\/onlineteacherv3\/creator-metrics/)
 assert.match(panel,/Signed-in views/)
 assert.match(panel,/Anonymous reads are excluded/ )
 assert.match(panel,/Saves/)
 assert.match(panel,/Followers/)
 assert.match(panel,/Save engagement/)
 assert.match(panel,/Minis are not included/)
 assert.match(panel,/Recent publication activity/)
})
