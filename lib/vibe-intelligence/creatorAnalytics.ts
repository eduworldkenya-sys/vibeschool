export type AnalyticsGrain = 'day' | 'week' | 'month'
export type AnalyticsRange = { p_from: string; p_to: string; p_grain: AnalyticsGrain }

/** An explicit UTC half-open range. An omitted range preserves the legacy API. */
export function parseCreatorAnalyticsRange(params: URLSearchParams, now = new Date()): AnalyticsRange | null {
  const keys = ['from', 'to', 'grain']
  if (!keys.some(key => params.has(key))) return null
  if (keys.some(key => params.getAll(key).length !== 1)) throw Error('Provide one from, to and grain.')
  const from = params.get('from')!, to = params.get('to')!, grain = params.get('grain')
  const date = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('Use YYYY-MM-DD dates.')
    const parsed = new Date(value + 'T00:00:00.000Z')
    if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) throw Error('Invalid date.')
    return parsed.valueOf()
  }
  const start = date(from), end = date(to)
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  if (end <= start || end - start > 366 * 86400000 || end > tomorrow) throw Error('Choose a valid range of at most 366 days.')
  if (grain !== 'day' && grain !== 'week' && grain !== 'month') throw Error('Choose day, week or month.')
  return { p_from: from, p_to: to, p_grain: grain }
}
