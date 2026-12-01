import 'server-only'
import { identityClient } from '@/lib/identity/server'

// Same verified Google + active identity contract as the canonical online callback.
export async function onlineIdentity() {
  const client = await identityClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) return { client, account: null }
  const email = user.email?.trim().toLowerCase()
  if (!email || !user.email_confirmed_at || !user.identities?.some(i =>
    i.provider === 'google' && i.identity_data?.email_verified === true &&
    String(i.identity_data?.email ?? '').trim().toLowerCase() === email)) return { client, account: null }
  const { data: access, error: accessError } = await client.rpc('get_my_auth_access_state')
  if (accessError || !access || access.account_status !== 'active' || access.is_anonymized !== false ||
      (!access.role && access.reason_code !== 'ROLE_UNCLAIMED')) return { client, account: null }
  const { data: profile, error: profileError } = await client.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  if (profileError) throw new Error('Profile unavailable')
  return { client, account: { id: user.id, name: profile?.full_name?.trim() || email.split('@')[0], email } }
}
