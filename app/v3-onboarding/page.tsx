import { redirect } from 'next/navigation'
import Link from 'next/link'
import { identityClient } from '@/lib/identity/server'
import { onboardingDestination, onboardingPolicies, readV3Onboarding, v3OnboardingEnabled } from '@/lib/onlineteacherv3/onboarding'
import OnboardingClient from './OnboardingClient'
import AgeConfirmationForm from '@/app/onlineteacherv3/join/AgeConfirmationForm'
import { confirmClassroomAdultAge } from '@/lib/live/admission-error.mjs'
import { normalizeJoinDestination } from '@/lib/live/v3-join-route.mjs'
import { readV3Account } from '@/app/onlineteacherv3/account'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Create your profile | VibeSchool', robots: { index: false, follow: false } }
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; pilot?: string | string[] }> }) {
  const query = await searchParams
  const destination = onboardingDestination(typeof query.next === 'string' ? query.next : null)
  // The adult-only pilot needs a one-time self-declaration, not formal
  // registration or a classroom verification popup. Never bypass activated
  // onboarding; this branch is restricted to canonical room invitations.
  if (!v3OnboardingEnabled() && query.pilot === '1' && normalizeJoinDestination(destination)?.includes('?room=')) {
    const client = await identityClient()
    const {data:{user},error} = await client.auth.getUser()
    if (error && error.name !== 'AuthSessionMissingError') return <main><h1>Sign-in unavailable</h1><p role="alert">Refresh to try again.</p></main>
    if (!user) redirect(destination)
    let account
    try { account=await readV3Account(client) } catch { return <main><h1>Account unavailable</h1><p role="alert">Refresh to try again.</p></main> }
    if (!account || account.id !== user.id) return <main><h1>Account unavailable</h1><Link href="/auth/logout">Sign out</Link></main>
    const age=await client.rpc('vibe_live_learning_age',{p_confirm:false})
    if (age.error || !['eligible','blocked','confirm'].includes(age.data)) return <main><h1>Account unavailable</h1><p role="alert">Could not check pilot access. Refresh to try again.</p></main>
    if (age.data === 'eligible') redirect(destination)
    if (age.data === 'blocked') return <main><h1>Account not eligible</h1><p>Contact support if this classification is incorrect.</p><Link href="/auth/logout">Sign out</Link></main>
    const expectedUserId=user.id
    const selectedDestination=destination
    const confirmAge=async(formData:FormData):Promise<string|null>=>{
      'use server'
      if(v3OnboardingEnabled())return 'Please complete account onboarding before joining.'
      const failure=await confirmClassroomAdultAge(formData,expectedUserId,identityClient)
      if(failure!==null)return failure
      redirect(selectedDestination)
    }
    return <main style={{maxWidth:480,margin:'3rem auto',padding:24}}>
      <h1>VibeSchool pilot access</h1>
      <p>The current standalone pilot is for adults. Confirm once to continue with your existing account. No identity documents or new registration are required.</p>
      <AgeConfirmationForm confirmAge={confirmAge}/>
      <Link href="/vibeclass/join">Back to classrooms</Link>
    </main>
  }
  if (!v3OnboardingEnabled()) redirect(destination)
  const client = await identityClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect(destination)
  let state
  try { state = await readV3Onboarding(client) } catch { return <main><h1>Onboarding temporarily unavailable</h1><p>Refresh this page to try again.</p></main> }
  if (!state.enabled || (!state.blocked && state.complete)) redirect(destination)
  if (state.blocked) return <main><h1>Account not eligible</h1><p>Your account is not currently eligible. Contact support if this classification is incorrect.</p><Link href="/auth/logout">Sign out</Link></main>
  return <OnboardingClient destination={destination} newAccount={state.newAccount} missing={state.missing} initialDisplayName={state.initialDisplayName} policies={onboardingPolicies(state.versions)} currentYear={new Date().getUTCFullYear()} />
}
