import type { PolicyDocuments } from './form-model'

export const policyKinds = ['terms', 'community', 'privacy'] as const
export type PolicyKind = typeof policyKinds[number]
export type PolicyVersions = Record<PolicyKind, string>
export type PublishedPolicy = Readonly<{
  kind: PolicyKind
  version: string
  effectiveDate: string
  sections: readonly Readonly<{ heading: string; paragraphs: readonly string[] }>[]
}>
const labels = { terms: 'Terms of Service', community: 'Community Guidelines', privacy: 'Privacy Policy' } as const

// Append only: include only approved, effective, actually published documents.
// Do not import the review drafts or reuse an identifier for revised content.
// Empty until the owner/legal publication gate is satisfied.
export const publishedV3Policies: readonly PublishedPolicy[] = Object.freeze([])

export function findPublishedPolicy(kind: string, version: string, documents = publishedV3Policies): PublishedPolicy | undefined {
  if (!policyKinds.some(candidate => candidate === kind) || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(version)) return
  const matches = documents.filter(document => document.kind === kind && document.version === version)
  if (matches.length !== 1) return
  const document = matches[0]
  if (!/^\d{4}-\d{2}-\d{2}$/.test(document.effectiveDate)) return
  const effective = Date.parse(document.effectiveDate + 'T00:00:00Z')
  if (!Number.isFinite(effective) || new Date(effective).toISOString().slice(0, 10) !== document.effectiveDate || effective > Date.now()) return
  if (!document.sections.length || document.sections.some(section => !section.heading.trim() || !section.paragraphs.length || section.paragraphs.some(text => !text.trim()))) return
  return document
}

export function resolvePublishedPolicies(versions: PolicyVersions, documents = publishedV3Policies): PolicyDocuments {
  const result = {} as PolicyDocuments
  for (const kind of policyKinds) {
    const version = versions[kind]
    if (!findPublishedPolicy(kind, version, documents)) throw new Error('onboarding_policy_not_published')
    result[kind] = { label: labels[kind], href: '/v3-onboarding/policies/' + kind + '/' + version, version }
  }
  return result
}

export function policyTitle(kind: PolicyKind): string { return labels[kind] }
