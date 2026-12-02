import 'server-only'
import { identityClient } from '@/lib/identity/server'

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
  const email = user.email?.trim().toLowerCase()
  if (!email || !user.email_confirmed_at || !user.identities?.some(identity =>
    identity.provider === 'google' && identity.identity_data?.email_verified === true &&
    String(identity.identity_data?.email ?? '').trim().toLowerCase() === email)) return null
  const { data: access, error: accessError } = await client.rpc('get_my_auth_access_state')
  if (accessError || !access || typeof access !== 'object' || Array.isArray(access)) throw new Error('access_unavailable')
  if (access.account_status !== 'active' || access.is_anonymized !== false ||
    (!access.role && access.reason_code !== 'ROLE_UNCLAIMED')) return null
  const { error: identityProvisionError } = await client.rpc('vs_ensure_my_person_identity')
  if (identityProvisionError) throw new Error('identity_setup_unavailable')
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
