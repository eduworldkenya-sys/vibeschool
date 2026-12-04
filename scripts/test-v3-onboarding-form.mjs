import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSubmission as build, requiresClassroomOnboarding, usernameSuggestions, validateInterests } from '../components/v3-onboarding/form-model.ts'
const policies = { terms: { version: 'test-terms', href: '/legal/terms' }, community: { version: 'test-community', href: '/legal/aup' }, privacy: { version: 'test-privacy', href: '/legal/privacy' } }
const acceptedPolicies = { terms: 'test-terms', community: 'test-community', privacy: 'test-privacy' }
const buildSubmission = (missing, values) => build(missing, values, policies)
const all = { displayName: true, username: true, birthDate: true, policies: true }
const none = { displayName: false, username: false, birthDate: false, policies: false }
const valid = { displayName: ' John Kamau ', username: '@JohnKamau', year: '2000', month: '2', day: '29', accepted: true }
test('new signup submits only normalized editable fields and affirmative agreement', () => assert.deepEqual(buildSubmission(all, valid), { ok: true, submission: { displayName: 'John Kamau', username: 'johnkamau', birthDate: '2000-02-29', acceptedPolicies } }))
test('returning complete account cannot submit profile or age overwrites', () => assert.deepEqual(buildSubmission(none, valid), { ok: true, submission: {} }))
test('existing user missing only terms submits only affirmative acknowledgement', () => assert.deepEqual(buildSubmission({ ...none, policies: true }, valid), { ok: true, submission: { acceptedPolicies } }))
test('existing user missing only age submits only DOB', () => assert.deepEqual(buildSubmission({ ...none, birthDate: true }, valid), { ok: true, submission: { birthDate: '2000-02-29' } }))
test('rejects incomplete and impossible dates', () => { for (const changes of [{ day: '' }, { year: '2001' }, { month: '13' }, { day: '30' }, { month: '0' }]) assert.equal(buildSubmission(all, { ...valid, ...changes }).ok, false) })
test('rejects invalid usernames', () => { for (const username of ['a', '1john', 'bad name', 'x'.repeat(25)]) assert.equal(buildSubmission(all, { ...valid, username }).ok, false) })
test('rejects blank name and unaccepted policies', () => { assert.equal(buildSubmission(all, { ...valid, displayName: ' ' }).ok, false); assert.equal(buildSubmission(all, { ...valid, accepted: false }).ok, false) })
test('neutral date entry does not make an authoritative adult eligibility decision', () => assert.deepEqual(buildSubmission({ ...none, birthDate: true }, { ...valid, year: '2020' }), { ok: true, submission: { birthDate: '2020-02-29' } }))
test('rejects missing policy version instead of inventing consent', () => assert.equal(build(all, valid, { ...policies, privacy: { ...policies.privacy, version: '' } }).ok, false))

test('classroom navigation uses canonical onboarding only when required', () => {
  const existing={enabled:true,blocked:false,newAccount:false,initialComplete:true,missing:{birthDate:false}}
  assert.equal(requiresClassroomOnboarding({enabled:false}),false)
  assert.equal(requiresClassroomOnboarding({enabled:true,blocked:true}),true)
  assert.equal(requiresClassroomOnboarding(existing),false)
  assert.equal(requiresClassroomOnboarding({...existing,missing:{birthDate:true}}),true)
  assert.equal(requiresClassroomOnboarding({...existing,newAccount:true,initialComplete:false}),true)
})

test('username suggestions are valid, distinct and bounded', () => {
  for (const name of ['John Kamau', 'Élodie Njeri', '123', 'A', '', '名字', 'a'.repeat(100)]) {
    const candidates = usernameSuggestions(name)
    assert.ok(candidates.length > 0)
    assert.equal(new Set(candidates).size, candidates.length)
    for (const candidate of candidates) assert.match(candidate, /^[a-z][a-z0-9_]{2,23}$/)
  }
  assert.equal(usernameSuggestions('John Kamau')[0], 'johnkamau')
})

test('interests are optional and restricted to supported topics', () => {
  assert.deepEqual(validateInterests([]), [])
  assert.deepEqual(validateInterests(['education','science']), ['education','science'])
  for (const invalid of [null, 'science', ['science','science'], ['unknown'], [null], [1]]) assert.equal(validateInterests(invalid), null)
  assert.equal(buildSubmission(all, { ...valid, interests: [] }).ok, true)
  assert.equal('interests' in buildSubmission(all, { ...valid, interests: [] }).submission, false)
  assert.deepEqual(buildSubmission(all, { ...valid, interests: ['music'] }).submission.interests, ['music'])
  assert.equal(buildSubmission(all, { ...valid, interests: ['unknown'] }).ok, false)
})

import { publishedV3Policies, findPublishedPolicy, resolvePublishedPolicies } from '../components/v3-onboarding/policy-publication.ts'
const policyFixture=['terms','community','privacy'].map(kind=>({kind,version:'test-'+kind,effectiveDate:'2026-01-01',sections:[{heading:'Fixture',paragraphs:['Not a live policy.']}]}))
test('review drafts and unpublished policy sets cannot be accepted',()=>{
  assert.equal(publishedV3Policies.some(document=>document.version.includes('-review-')),false)
  assert.throws(()=>resolvePublishedPolicies(acceptedPolicies,[]),/onboarding_policy_not_published/)
})
test('policy links are version-specific and match the published text',()=>{
  const documents=resolvePublishedPolicies(acceptedPolicies,policyFixture)
  for(const kind of ['terms','community','privacy']){
    assert.equal(documents[kind].href,'/v3-onboarding/policies/'+kind+'/test-'+kind)
    assert.equal(findPublishedPolicy(kind,documents[kind].version,policyFixture),policyFixture.find(p=>p.kind===kind))
  }
})
test('unknown, duplicate, future, invalid, and malformed policies fail closed',()=>{
  assert.equal(findPublishedPolicy('terms','../test-terms',policyFixture),undefined)
  assert.equal(findPublishedPolicy('unknown','test-terms',policyFixture),undefined)
  for(const invalid of [[],[...policyFixture,policyFixture[0]],[{...policyFixture[0],effectiveDate:'2999-01-01'},...policyFixture.slice(1)],[{...policyFixture[0],effectiveDate:'2026-02-30'},...policyFixture.slice(1)],[{...policyFixture[0],sections:[]},...policyFixture.slice(1)]]){
    assert.throws(()=>resolvePublishedPolicies(acceptedPolicies,invalid),/onboarding_policy_not_published/)
  }
})
