import { getSupabaseClient } from '@/lib/supabase'
import { codeFromAvatar, vibeMePath, defaultCharacter } from '@/lib/vibeme'
import type { DayPart, DemoRequest, DemoTutor, Mode } from './data'

// Live listings only. A failed read is an error, never an empty result or demo fallback.

type TutorRow = {
  profile_id: string; display_name: string; levels: string[]; subjects: string[]
  teaching_mode: Mode; area: string | null; rate_kes: number | null; available_days: string[]
  dayparts: string[]; holiday_available: boolean; bio: string | null; avatar_url?: string | null
}
type RequestRow = {
  id: string; learner_label: string; note: string | null; levels: string[]; subjects: string[]
  teaching_mode: Mode; area: string | null; budget_kes: number | null; available_days: string[]
  dayparts: string[]; created_at: string
}

function initialsOf(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || 'VT'
}

export type SavedDiscoveryPreference = { subjects: string[]; levels: string[]; days: string[]; area: string; mode: Mode; amount: number }
export type LiveListings = {
  tutors: DemoTutor[]
  requests: DemoRequest[]
  signedIn: boolean
  learnerPreference?: SavedDiscoveryPreference
  tutorPreference?: SavedDiscoveryPreference
}

export async function fetchLiveListings(onlinePublication=false): Promise<LiveListings> {
  const client = getSupabaseClient()
  const [tutorsRes, sessionRes] = await Promise.all([
    onlinePublication
      ? fetch('/api/onlineteacherv1/marketplace/listings',{cache:'no-store'}).then(async response=>{
          if(!response.ok)throw new Error('Online tutor listings could not be loaded.')
          const result=await response.json()
          if(!Array.isArray(result.tutors))throw new Error('Invalid Online listings response.')
          return {data:result.tutors as TutorRow[],error:null}
        })
      : client.from('vibetutor_public_tutors').select('*').order('created_at', { ascending: false }),
    client.auth.getSession(),
  ])

  if (tutorsRes.error) throw new Error('Tutor listings could not be loaded.')
  // Public browsing must work even if an old/expired session cannot be checked.
  const signedIn = !sessionRes.error && !!sessionRes.data.session
  let requestRows: RequestRow[] = []

  // This is a narrowly allowlisted public projection; private request rows stay owner-only.
  {
    const requestsRes = await client.from('vibetutor_open_requests').select('id,learner_label,note,levels,subjects,teaching_mode,area,budget_kes,available_days,dayparts,created_at').order('created_at', { ascending: false })
    if (requestsRes.error) throw new Error('Learner requests could not be loaded.')
    requestRows = (requestsRes.data ?? []) as RequestRow[]
  }

  // The public listing contains only anonymized labels. Real learner names
  // are read separately under owner-only RLS, only for the verified signed-in
  // request owner, and are never written to the anonymous discovery view.
  const ownedNamesById = new Map<string, string>()
  let learnerPreference: SavedDiscoveryPreference | undefined
  let verifiedId: string | undefined
  if (signedIn) {
    const { data: verified, error: identityError } = await client.auth.getUser()
    if (!identityError && verified.user) {
      verifiedId = verified.user.id
      const { data: own } = await client.from('vibetutor_requests')
        .select('subjects,levels,available_days,area,teaching_mode,budget_kes')
        .eq('requester_id', verifiedId).eq('status', 'open')
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (own && ['online','physical','either'].includes(own.teaching_mode)) learnerPreference = {
        subjects: own.subjects, levels: own.levels, days: own.available_days, area: own.area ?? '', mode: own.teaching_mode as Mode, amount: own.budget_kes ?? 0,
      }
      const { data: mine, error: mineError } = await client.from('vibetutor_requests')
        .select('id,learner_label')
        .eq('requester_id', verified.user.id)
        .eq('status', 'open')
        .eq('public_preview', true)
      if (!mineError) {
        for (const request of mine ?? []) {
          const name = request.learner_label?.trim()
          if (name) ownedNamesById.set(request.id, name)
        }
      }
    }
  }

  const tutors: DemoTutor[] = ((tutorsRes.data ?? []) as TutorRow[]).map(row => ({
    id: row.profile_id, name: row.display_name, initials: initialsOf(row.display_name), avatarUrl: vibeMePath(codeFromAvatar(row.avatar_url) ?? defaultCharacter(row.profile_id)),
    subjects: row.subjects, levels: row.levels ?? [], mode: row.teaching_mode, area: row.area ?? '',
    rateKes: row.rate_kes ?? 0, holidayAvailable: row.holiday_available ?? false, days: row.available_days,
    bio: row.bio ?? '', experience: '', formatNote: '', real: true,
  }))
  const requests: DemoRequest[] = requestRows.map(row => ({
    id: row.id, learnerLabel: ownedNamesById.get(row.id) ?? row.learner_label, subjects: row.subjects, level: row.levels[0] ?? '',
    mode: row.teaching_mode, area: row.area ?? '', budgetKes: row.budget_kes ?? 0,
    days: row.available_days, dayparts: row.dayparts as DayPart[],
    postedDaysAgo: Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 86400000)),
    note: row.note ?? '', real: true,
  }))
  const myTutor = verifiedId ? tutors.find(t => t.id === verifiedId) : undefined
  const tutorPreference = myTutor ? { subjects: myTutor.subjects, levels: myTutor.levels, days: myTutor.days, area: myTutor.area, mode: myTutor.mode, amount: myTutor.rateKes } : undefined
  return { tutors, requests, signedIn, learnerPreference, tutorPreference }
}

export async function saveTutorListing(input: {
  name: string; levels: string[]; subjects: string[]; mode: Mode; area: string
  rate: string; days: string[]; phone: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseClient()
  const { data: userData, error: authError } = await client.auth.getUser()
  if (authError) return { ok: false, error: 'We could not verify your sign-in. Please try again.' }
  if (!userData.user) return { ok: false, error: 'Sign in to publish your listing.' }
  // Tutor public identity follows the verified Teacher OS account, not
  // a separately typed form value or stale local draft.
  const { data: profile, error: profileError } = await client.from('profiles')
    .select('full_name,role').eq('id', userData.user.id).maybeSingle()
  const officialName = profile?.full_name?.trim()
  if (profileError || profile?.role !== 'teacher' || !officialName)
    return { ok: false, error: 'Complete your teacher account name before publishing a tutor profile.' }
  const { error } = await client.from('vibetutor_tutors').upsert({
    profile_id: userData.user.id, display_name: officialName, levels: input.levels,
    subjects: input.subjects, teaching_mode: input.mode, area: input.area || null,
    rate_kes: Number(input.rate) || null, available_days: input.days, phone: input.phone,
    status: 'published', updated_at: new Date().toISOString(),
  }, { onConflict: 'profile_id' })
  return error ? { ok: false, error: 'Your listing could not be saved. Please try again.' } : { ok: true }
}

export async function saveLearnerRequest(input: {
  learner: string; levels: string[]; subjects: string[]; mode: Mode; area: string
  budget: string; days: string[]; phone: string; dayparts?: DayPart[]; publicPreview?: boolean
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseClient()
  const { data: userData, error: authError } = await client.auth.getUser()
  if (authError) return { ok: false, error: 'We could not verify your sign-in. Please try again.' }
  if (!userData.user) return { ok: false, error: 'Sign in to post your request.' }
  // No separate guardian-approval step. The posting adult owns the request and
  // receives tutor enquiries; learner names and phone numbers stay private.
  if (input.publicPreview) {
    const { data: profile, error: profileError } = await client.from('profiles')
      .select('role').eq('id', userData.user.id).maybeSingle()
    if (profileError || !['parent', 'teacher'].includes(profile?.role ?? ''))
      return { ok: false, error: 'Public requests must be posted from a verified parent or teacher account. You can still save a private request.' }
  }
  const { error } = await client.from('vibetutor_requests').insert({
    requester_id: userData.user.id, learner_label: input.learner.trim() || 'Learner',
    levels: input.levels, subjects: input.subjects, teaching_mode: input.mode,
    area: input.area || null, budget_kes: Number(input.budget) || null,
    available_days: input.days, dayparts: input.dayparts ?? [], public_preview: input.publicPreview === true,
    phone: input.phone, status: 'open', source: 'vibetutor',
  })
  if (!error) return { ok: true }
  if (error.code === '23503') return { ok: false, error: 'Your account profile is incomplete. Complete your VibeSchool profile before posting.' }
  if (error.code === '42501') return { ok: false, error: 'Your account is not authorized to post this request. Sign in again or contact support.' }
  if (error.code === '23514' || error.code === '22P02' || error.code === '22003') return { ok: false, error: 'Check your tuition details and budget before posting.' }
  return { ok: false, error: 'Your request could not be posted. Please try again.' }
}
