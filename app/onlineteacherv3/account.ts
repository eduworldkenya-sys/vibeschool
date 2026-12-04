import 'server-only'
import { identityClient } from '@/lib/identity/server'
import { readV3Onboarding, v3OnboardingEnabled } from '@/lib/onlineteacherv3/onboarding'

export type V3ProfessionalProfile = {
  headline: string; qualifications: string; subjects: string; skills: string; location: string; available: boolean;
  rate: string; publicProfile: boolean; link: string;
}
export type V3Account = {
  id: string; name: string; email: string; handle: string; bio: string;
  professional: V3ProfessionalProfile;
}
export async function readV3Account(client: Awaited<ReturnType<typeof identityClient>>): Promise<V3Account | null> {
  const { data: { user }, error } = await client.auth.getUser()
  if (error && error.name !== 'AuthSessionMissingError') throw new Error('session_unavailable')
  if (!user) return null
  // Supabase verifies the account, not an institutional role or OAuth provider.
  // Preserve the confirmed-contact requirement for the existing email account flow.
  const email = user.email?.trim().toLowerCase()
  if (!email || !user.email_confirmed_at) return null
  const { data: access, error: accessError } = await client.rpc('get_my_auth_access_state')
  if (accessError || !access || typeof access !== 'object' || Array.isArray(access)) throw new Error('access_unavailable')
  if (access.authenticated !== true || access.account_status !== 'active' ||
    access.is_anonymized !== false) return null
  const { error: identityProvisionError } = await client.rpc('vs_ensure_my_person_identity')
  if (identityProvisionError) throw new Error('identity_setup_unavailable')
  if (v3OnboardingEnabled()) {
    const onboarding = await readV3Onboarding(client)
    if (onboarding.enabled && (onboarding.blocked || (onboarding.newAccount && !onboarding.initialComplete))) return null
  }
  const [{ data: profile, error: profileError }, { data: identity, error: identityError }, { data: professional, error: professionalError }] = await Promise.all([
    client.from('profiles').select('full_name,bio').eq('id', user.id).maybeSingle(),
    client.from('vs_identities').select('username').eq('auth_user_id', user.id).maybeSingle(),
    client.from('global_public_profiles').select('*').eq('profile_id', user.id).maybeSingle(),
  ])
  if (profileError || identityError || professionalError || !profile) throw new Error('profile_unavailable')
  return { id: user.id, email, name: profile.full_name?.trim() || email.split('@')[0],
    bio: profile.bio || '', handle: identity?.username ? '@' + identity.username : '',
    professional: {
      headline: professional?.professional_headline || '', skills: professional?.professional_skills || '',
      qualifications: (professional as (typeof professional & { professional_qualifications?: string }) | null)?.professional_qualifications || '',
      subjects: (professional as (typeof professional & { professional_subjects?: string }) | null)?.professional_subjects || '',
      location: professional?.professional_location || '', available: professional?.professional_available || false,
      rate: professional?.professional_rate || '', publicProfile: professional?.professional_public || false,
      link: professional?.professional_link || '',
    } }
}
