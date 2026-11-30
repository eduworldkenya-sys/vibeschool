// Candidate helper for RESOURCE.md P0. No elevated permissions or new data authority.
export const RESOURCE_PAGE_SIZE = 40

export function resourcePageRange(page: number): [number, number] {
  if (!Number.isSafeInteger(page) || page < 0 || page > Math.floor((Number.MAX_SAFE_INTEGER - RESOURCE_PAGE_SIZE) / RESOURCE_PAGE_SIZE)) {
    throw new RangeError('Invalid resource page')
  }
  const from = page * RESOURCE_PAGE_SIZE
  // Supabase range is inclusive. Fetch one extra result to detect the next page.
  return [from, from + RESOURCE_PAGE_SIZE]
}

export function resourceSearchFilter(input: string, source: 'library' | 'class') {
  const fields = source === 'library' ? ['title', 'subject', 'grade'] : source === 'class' ? ['title', 'subject'] : null
  if (!fields) throw new TypeError('Unknown resource source')
  const term = input.trim()
  if (!term) return null
  // Escape SQL LIKE metacharacters, then quote the PostgREST value.
  // Asterisk remains the PostgREST wildcard alias; authorization is independent.
  const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`
  const quoted = '"' + like.replace(/[\\"]/g, '\\$&') + '"'
  return fields.map(field => `${field}.ilike.${quoted}`).join(',')
}

export function splitResourcePage<T>(rows: T[]) {
  return { items: rows.slice(0, RESOURCE_PAGE_SIZE), hasNext: rows.length > RESOURCE_PAGE_SIZE }
}

/** The inner join must return exactly one authorized certified version. */
export function certifiedVersionId(value: unknown, pinned?: string | null): string | null {
  if (!Array.isArray(value) || value.length !== 1) return null
  const row = value[0]
  if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id.trim()) return null
  if (pinned != null && row.id !== pinned) return null
  return row.id
}

/** Reject callbacks from requests that have been replaced or cancelled. */
export function resourceRequestIsCurrent(captured: number, latest: number, mounted: boolean): boolean {
  return mounted && captured === latest
}
