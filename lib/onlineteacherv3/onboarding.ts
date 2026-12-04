import 'server-only'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { publicV3Destination } from '@/lib/auth-routing'
import { normalizeJoinDestination } from '@/lib/live/v3-join-route.mjs'
import type { MissingFields, PolicyDocuments } from '@/components/v3-onboarding/form-model'

type ActiveState = { enabled: true; blocked: false; newAccount: boolean; initialComplete: boolean; initialDisplayName: string; complete: boolean; missing: MissingFields; versions: { terms: string; community: string; privacy: string } }
export type V3OnboardingState = { enabled: false } | { enabled: true; blocked: true } | ActiveState
// Only accept provider-verified Google identity data returned by auth.getUser().
export function verifiedV3GoogleEmail(user: Pick<User, 'email' | 'email_confirmed_at' | 'identities'>): string | null {
  const email = user.email?.trim().toLowerCase()
  if (!email || !user.email_confirmed_at || !user.identities?.some(identity =>
    identity.provider === 'google' && identity.identity_data?.email_verified === true &&
    typeof identity.identity_data?.email === 'string' && identity.identity_data.email.trim().toLowerCase() === email
  )) return null
  return email
}
export const v3OnboardingEnabled = () => process.env.VIBE_V3_ONBOARDING_ENABLED === 'true'
export const onboardingDestination = (raw: string | null | undefined) => publicV3Destination(raw, normalizeJoinDestination) ?? '/'
export const onboardingPath = (destination: string) => `/v3-onboarding?next=${encodeURIComponent(onboardingDestination(destination))}`
export async function readV3Onboarding(client: SupabaseClient): Promise<V3OnboardingState> {
  if (!v3OnboardingEnabled()) return { enabled: false }
  const { data, error } = await client.rpc('v3_onboarding_state')
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('onboarding_unavailable')
  if (data.enabled === false) throw new Error('onboarding_release_not_configured')
  if (data.enabled !== true) throw new Error('onboarding_unavailable')
  if (data.blocked === true) return { enabled: true, blocked: true }
  if (data.blocked !== false || typeof data.complete !== 'boolean' || typeof data.newAccount !== 'boolean' || typeof data.initialComplete !== 'boolean' || typeof data.initialDisplayName !== 'string' || !data.missing || !data.versions || !['displayName','username','birthDate','policies'].every(k => typeof data.missing[k] === 'boolean') || !['terms','community','privacy'].every(k => typeof data.versions[k] === 'string' && data.versions[k].length > 0)) throw new Error('onboarding_unavailable')
  return { enabled: true, blocked: false, newAccount: data.newAccount, initialComplete: data.initialComplete, initialDisplayName: data.initialDisplayName, complete: data.complete, missing: { displayName: data.missing.displayName, username: data.missing.username, birthDate: data.missing.birthDate, policies: data.missing.policies }, versions: { terms: data.versions.terms, community: data.versions.community, privacy: data.versions.privacy } }
}
export function onboardingPolicies(versions: ActiveState['versions']): PolicyDocuments {
  return { terms: { label: 'Terms of Service', href: '/legal/terms', version: versions.terms }, community: { label: 'Community Guidelines', href: '/legal/aup', version: versions.community }, privacy: { label: 'Privacy Policy', href: '/legal/privacy', version: versions.privacy } }
}
