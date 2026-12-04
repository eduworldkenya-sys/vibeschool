import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { readPublishing, writePublishing } from '@/lib/pro-publishing/server'
import type { Database } from '@/lib/database.types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const reply = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
})
const fail = (message: string, status = 400) => reply({ ok: false, message }, status)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const rpcItems = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const result = value as { ok?: unknown; items?: unknown }
  return result.ok === true && Array.isArray(result.items) ? result.items : null
}
const rpcSaved = (value: unknown, saved: boolean) => Boolean(value && typeof value === 'object' &&
  !Array.isArray(value) && (value as { ok?: unknown; saved?: unknown }).ok === true &&
  (value as { saved?: unknown }).saved === saved)
const preferences = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  if (input.theme !== undefined && !['light', 'dark', 'system'].includes(String(input.theme))) return null
  if (input.language !== undefined && !['English', 'Kiswahili'].includes(String(input.language))) return null
  if (input.notifications !== undefined && typeof input.notifications !== 'boolean') return null
  if (input.privacy !== undefined && (!input.privacy || typeof input.privacy !== 'object' || Array.isArray(input.privacy))) return null
  return {
    ...(input.theme !== undefined ? { theme: input.theme } : {}),
    ...(input.language !== undefined ? { language: input.language } : {}),
    ...(input.notifications !== undefined ? { notifications: input.notifications } : {}),
    ...(input.privacy !== undefined ? { privacy: input.privacy } : {}),
  }
}

export async function GET() {
  try {
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)

    const [saved, miniSaved, reading, notifications, profile, activity, resources, history, vibeChatPush] = await Promise.all([
      client.rpc('get_saved_publications', { limit_input: 100 }),
      readPublishing(client, new URLSearchParams('action=saved&kind=mini')),
      client.rpc('get_continue_reading', { limit_input: 100 }),
      client.from('notifications').select('id,title,body,type,related_id,is_read,created_at')
        .eq('user_id', account.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(100),
      client.from('profiles').select('account_preferences,notification_prefs').eq('id', account.id).maybeSingle(),
      client.from('vibe_reading_sessions')
        .select('id,publication_id,chapter_id,started_at,last_active_at,ended_at,active_seconds,max_progress_percent,completed_at')
        .eq('viewer_id', account.id).order('last_active_at', { ascending: false }).limit(50),
      client.from('learning_resources')
        .select('id,title,description,source_type,publication_id,chapter_id,grade,subject,status,visibility,updated_at')
        .eq('created_by', account.id).order('updated_at', { ascending: false }).limit(50),
      client.rpc.call(client, 'get_v3_personal_reading_history', { limit_input: 50 }),
      client.rpc('vibechat_notification_preferences', {}),
    ])
    // The canonical Live RPC returns only ended sessions the caller hosted or
    // attended through an eligible, explicitly linked learner identity. Keep
    // the two authorization modes separate; never infer a school identity.
    const [hostedSessions, attendedSessions] = await Promise.all([
      client.rpc('vibe_live_command', { p_action: 'past_list', p_class_id: null, p_session_id: null, p_version: null, p_payload: { host: true } }),
      client.rpc('vibe_live_command', { p_action: 'past_list', p_class_id: null, p_session_id: null, p_version: null, p_payload: { host: false } }),
    ])
    const savedItems = rpcItems(saved.data), readingItems = rpcItems(reading.data)
    const historyValue = history.data && typeof history.data === 'object' && !Array.isArray(history.data)
      ? history.data as { ok?: unknown; stats?: unknown; last_visited?: unknown }
      : null
    if (saved.error || reading.error || notifications.error || profile.error || activity.error || resources.error || history.error || vibeChatPush.error ||
        !savedItems || !readingItems || !historyValue || historyValue.ok !== true)
      return fail('Your personal workspace is temporarily unavailable.', 503)
    if (typeof vibeChatPush.data !== 'boolean') return fail('Your notification preferences are temporarily unavailable.', 503)
    const liveResults = [hostedSessions, attendedSessions]
    if (liveResults.some(result => result.error && result.error.code !== '42501'))
      return fail('Your session history is temporarily unavailable.', 503)
    if (liveResults.some(result => !result.error && !Array.isArray(result.data)))
      return fail('Your session history is temporarily unavailable.', 503)
    const sessionRows = liveResults.flatMap(result => {
      if (result.error?.code === '42501') return []
      return Array.isArray(result.data) ? result.data : []
    }).filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item))
    const sessionHistory = [...new Map(sessionRows.filter(item =>
      typeof item.id === 'string' && typeof item.title === 'string' &&
      typeof item.startedAt === 'string' && Number.isFinite(Date.parse(item.startedAt)) &&
      ['school', 'tuition', 'homeschool', 'open'].includes(String(item.mode)) && item.status === 'ended'
    ).map(item => [String(item.id), item])).values()]

    const savedMiniItems = miniSaved.items.filter((item) => item && typeof item === 'object' && !Array.isArray(item) &&
      (item as { kind?: unknown }).kind === 'mini')

    const sessions = activity.data ?? []
    const publicationIds = [...new Set(sessions.map(item => item.publication_id))]
    const chapterIds = [...new Set(sessions.map(item => item.chapter_id))]
    const [publicationResult, chapterResult] = await Promise.all([
      client.from('vibe_publications').select('id,title,cover_url,format,status').in('id', publicationIds).eq('status', 'published'),
      client.from('vibe_chapters').select('id,title,number,publication_id,status').in('id', chapterIds).eq('status', 'published'),
    ])
    if (publicationResult.error || chapterResult.error)
      return fail('Your reading history is temporarily unavailable.', 503)

    type PublicationMetadata = Pick<Database['public']['Tables']['vibe_publications']['Row'], 'id' | 'title' | 'cover_url' | 'format' | 'status'>
    type ChapterMetadata = Pick<Database['public']['Tables']['vibe_chapters']['Row'], 'id' | 'title' | 'number' | 'publication_id' | 'status'>
    const publicationById = new Map<string, PublicationMetadata>(
      (publicationResult.data ?? []).map((item): [string, PublicationMetadata] => [item.id, item]),
    )
    const chapterById = new Map<string, ChapterMetadata>(
      (chapterResult.data ?? []).map((item): [string, ChapterMetadata] => [item.id, item]),
    )
    const readingActivity = sessions.filter(item => publicationById.has(item.publication_id) && chapterById.has(item.chapter_id))
      .map(item => ({ ...item, publication: publicationById.get(item.publication_id), chapter: chapterById.get(item.chapter_id) }))

    return reply({ ok: true, saved: [...savedItems, ...savedMiniItems], reading: readingItems,
      activity: readingActivity, sessions: sessionHistory, resources: resources.data ?? [],
      readingStats: historyValue.stats ?? null, lastVisited: historyValue.last_visited ?? null,
      notifications: notifications.data ?? [], unreadCount: (notifications.data ?? []).filter(n => !n.is_read).length,
      vibeChatPush: vibeChatPush.data,
      preferences: profile.data?.account_preferences ?? {}, notificationPreferences: profile.data?.notification_prefs ?? {} })
  } catch { return fail('Your personal workspace is temporarily unavailable.', 503) }
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return fail('Invalid request origin.', 403)
  try {
    const raw = await req.text()
    if (raw.length > 4096) return fail('Request too large.', 413)
    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('Invalid request.')
      body = parsed as Record<string, unknown>
    } catch { return fail('Invalid request.') }

    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.', 401)
    if (body.expectedId !== account.id) return fail('Your account changed. Refresh before continuing.', 409)

    if (body.action === 'save-publication') {
      if (typeof body.id !== 'string' || !uuid.test(body.id) || typeof body.saved !== 'boolean') return fail('Invalid saved item.')
      const { data: existing, error: lookupError } = await client.from('vibe_saved_items').select('id')
        .eq('viewer_id', account.id).eq('publication_id', body.id).is('chapter_id', null).maybeSingle()
      if (lookupError) return fail('Saved publications are temporarily unavailable.', 503)
      const exists = !!existing
      if (exists === body.saved) return reply({ ok: true, saved: body.saved })
      const result = await client.rpc('toggle_saved_publication', { publication_id_input: body.id })
      if (result.error || !rpcSaved(result.data, body.saved))
        return fail('The saved list could not be updated. Refresh and try again.', 409)
      return reply({ ok: true, saved: body.saved })
    }

    if (body.action === 'save-mini') {
      if (typeof body.id !== 'string' || !uuid.test(body.id) || typeof body.saved !== 'boolean') return fail('Invalid saved item.')
      const result = await writePublishing(client, {
        action: 'save', kind: 'mini', id: body.id, saved: body.saved, expectedId: account.id,
      })
      if (result.saved !== body.saved) return fail('The saved Mini could not be updated. Refresh and try again.', 409)
      return reply({ ok: true, saved: body.saved })
    }

    if (body.action === 'reading-progress') {
      if (typeof body.publicationId !== 'string' || !uuid.test(body.publicationId) ||
          typeof body.chapterId !== 'string' || !uuid.test(body.chapterId) ||
          typeof body.progress !== 'number' || !Number.isInteger(body.progress) || body.progress < 0 || body.progress > 100 ||
          (body.position !== null && !['object', 'number', 'string', 'boolean'].includes(typeof body.position)))
        return fail('Invalid reading progress.')
      const { data, error } = await client.rpc('record_reading_progress', {
        publication_id_input: body.publicationId, chapter_id_input: body.chapterId,
        progress_percent_input: body.progress,
        position_input: body.position as Database['public']['Functions']['record_reading_progress']['Args']['position_input'],
        reset_input: false,
      })
      if (error || !data || typeof data !== 'object' || Array.isArray(data) || (data as { ok?: unknown }).ok !== true)
        return fail('Reading progress could not be saved. Try again.', 409)
      return reply({ ok: true })
    }

    if (body.action === 'read-notification') {
      if (typeof body.id !== 'string' || !uuid.test(body.id)) return fail('Invalid notification.')
      const { error } = await client.from('notifications').update({ is_read: true })
        .eq('id', body.id).eq('user_id', account.id).is('deleted_at', null)
      if (error) return fail('The notification could not be updated. Try again.', 409)
      return reply({ ok: true })
    }

    if (body.action === 'read-all-notifications') {
      const { error } = await client.from('notifications').update({ is_read: true })
        .eq('user_id', account.id).eq('is_read', false).is('deleted_at', null)
      if (error) return fail('Notifications could not be updated. Try again.', 409)
      return reply({ ok: true })
    }

    if (body.action === 'vibechat-push-preferences') {
      if (typeof body.enabled !== 'boolean') return fail('Invalid VibeChat notification preference.')
      const { data, error } = await client.rpc('vibechat_notification_preferences', { p_enabled: body.enabled })
      if (error || data !== body.enabled) return fail('VibeChat push preferences could not be saved. Try again.', 409)
      return reply({ ok: true, enabled: data })
    }

    if (body.action === 'preferences') {
      const value = preferences(body.value)
      if (!value || !Object.keys(value).length) return fail('Invalid account preferences.')
      const { data: current, error: readError } = await client.from('profiles').select('account_preferences')
        .eq('id', account.id).maybeSingle()
      if (readError || !current) return fail('Account preferences are temporarily unavailable.', 503)
      const { error } = await client.from('profiles').update({
        account_preferences: { ...(current.account_preferences as Record<string, unknown> ?? {}), ...value },
      }).eq('id', account.id)
      if (error) return fail('Account preferences could not be saved. Try again.', 409)
      return reply({ ok: true })
    }
    return fail('Unknown personal workspace action.')
  } catch { return fail('Your personal workspace is temporarily unavailable.', 503) }
}
