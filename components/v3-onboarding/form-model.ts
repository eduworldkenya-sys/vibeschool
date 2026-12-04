import { validateUsername } from '../../lib/identity/username'

// Suggestions are candidates only; the existing server availability check remains authoritative.
export function usernameSuggestions(displayName: string): string[] {
  const parts = displayName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? []
  const raw = parts.join('')
  const base = /^[a-z]/.test(raw) ? raw : 'viber' + raw
  const stem = base.length < 3 ? 'viber' + base : base
  const variants = [stem.slice(0, 24), parts.join('_').slice(0, 24), stem.slice(0, 22) + '01', stem.slice(0, 22) + '02']
  return [...new Set(variants.map(validateUsername).filter((candidate): candidate is string => candidate !== null))]
}

export const INTEREST_OPTIONS = [
  ['education', 'Education'], ['business', 'Business'], ['technology', 'Technology'],
  ['science', 'Science'], ['finance', 'Finance'], ['creative_arts', 'Creative arts'],
  ['music', 'Music'], ['lifestyle', 'Lifestyle'],
] as const
export function validateInterests(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > INTEREST_OPTIONS.length ||
      value.some(topic => typeof topic !== 'string' || !INTEREST_OPTIONS.some(([id]) => id === topic)) ||
      new Set(value).size !== value.length) return null
  return [...value]
}

// Presentation contract only. The authenticated server determines missing fields,
// policy versions, age eligibility, username availability and account ownership.
export type MissingFields = { displayName: boolean; username: boolean; birthDate: boolean; policies: boolean }
export type FormValues = { displayName: string; username: string; day: string; month: string; year: string; accepted: boolean; interests?: string[] }
export type OnboardingSubmission = { displayName?: string; username?: string; birthDate?: string; acceptedPolicies?: { terms: string; community: string; privacy: string }; interests?: string[] }
export type PolicyDocument = { label: string; href: string; version: string }
export type PolicyDocuments = { terms: PolicyDocument; community: PolicyDocument; privacy: PolicyDocument }
export type FormResult = { ok: true; submission: OnboardingSubmission } | { ok: false; message: string }

export function buildSubmission(missing: MissingFields, values: FormValues, policies: PolicyDocuments): FormResult {
  const submission: OnboardingSubmission = {}
  if (missing.displayName) {
    const name = values.displayName.trim()
    if (!name || name.length > 100) return { ok: false, message: 'Enter a display name of 1–100 characters.' }
    submission.displayName = name
  }
  if (missing.username) {
    const username = validateUsername(values.username)
    if (!username) return { ok: false, message: 'Choose 3–24 letters, digits or underscores, starting with a letter.' }
    submission.username = username
  }
  if (missing.birthDate) {
    const { day, month, year } = values
    if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return { ok: false, message: 'Choose your complete date of birth.' }
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
    if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== Number(day)) return { ok: false, message: 'Choose a valid calendar date.' }
    submission.birthDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  }
  if (missing.policies) {
    if (!values.accepted) return { ok: false, message: 'Please review and accept the required policies.' }
    const { terms, community, privacy } = policies
    if (!terms.version || !community.version || !privacy.version) return { ok: false, message: 'Current policy information is unavailable. Please refresh.' }
    submission.acceptedPolicies = { terms: terms.version, community: community.version, privacy: privacy.version }
  }
  if (values.interests !== undefined) {
    const interests = validateInterests(values.interests)
    if (interests === null) return { ok: false, message: 'Choose valid interests or skip this step.' }
    if (interests.length) submission.interests = interests
  }
  return { ok: true, submission }
}

// Navigation only; the server remains the eligibility and admission authority.
export function requiresClassroomOnboarding(state: {enabled:false}|{enabled:true;blocked:true}|{enabled:true;blocked:false;newAccount:boolean;initialComplete:boolean;missing:{birthDate:boolean}}): boolean {
  return state.enabled && (state.blocked || state.missing.birthDate || (state.newAccount && !state.initialComplete))
}
