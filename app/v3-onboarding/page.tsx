import { redirect } from 'next/navigation'
import Link from 'next/link'
import { identityClient } from '@/lib/identity/server'
import { onboardingDestination, onboardingPolicies, readV3Onboarding, v3OnboardingEnabled, verifiedV3GoogleEmail } from '@/lib/onlineteacherv3/onboarding'
import OnboardingClient from './OnboardingClient'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Create your profile | VibeSchool', robots: { index: false, follow: false } }
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const query = await searchParams
  const destination = onboardingDestination(typeof query.next === 'string' ? query.next : null)
  if (!v3OnboardingEnabled()) redirect(destination)
  const client = await identityClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user || !verifiedV3GoogleEmail(user)) redirect(destination)
  let state
  try { state = await readV3Onboarding(client) } catch { return <main><h1>Onboarding temporarily unavailable</h1><p>Refresh this page to try again.</p></main> }
  if (!state.enabled || (!state.blocked && state.complete)) redirect(destination)
  if (state.blocked) return <main><h1>Account not eligible</h1><p>Your account is not currently eligible. Contact support if this classification is incorrect.</p><Link href="/auth/logout">Sign out</Link></main>
  return <OnboardingClient expectedId={user.id} destination={destination} newAccount={state.newAccount} missing={state.missing} initialDisplayName={state.initialDisplayName} policies={onboardingPolicies(state.versions)} currentYear={new Date().getUTCFullYear()} />
}
