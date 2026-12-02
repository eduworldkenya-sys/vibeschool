// The existing hash-addressed Studio bucket is the source of truth.
// This projection never creates, copies, renames or deletes storage objects.
import { PRIVATE_FILE_BUCKET, PRIVATE_FILE_EXTENSIONS, PRIVATE_FILE_LIMIT, privateFilePath } from './private-file.mjs'

const mimeByExtension = Object.fromEntries(Object.entries(PRIVATE_FILE_EXTENSIONS).map(([mime, ext]) => [ext, mime]))
const ownerPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const filePattern = /^([0-9a-f]{64})\.(pdf|jpg|png|webp)$/
export const RESOURCE_PAGE_SIZE = 50

export function parsePrivateResource(row) {
  const match = typeof row?.name === 'string' && row.name.match(filePattern)
  if (!match || !row.id) return null
  const mime = mimeByExtension[match[2]]
  const size = row.metadata?.size
  if (!Number.isSafeInteger(size) || size < 1 || size > PRIVATE_FILE_LIMIT || row.metadata?.mimetype !== mime) return null
  return { hash: match[1], mime, filename: row.name, byteSize: size,
    createdAt: row.created_at ?? null, updatedAt: row.updated_at ?? null }
}

// Search is applied by storage before pagination, not to a truncated first page.
// Older objects have no trustworthy original display name; return their real
// filename instead of inventing a title. Renaming requires separate metadata.
export async function listPrivateResources(storage, owner, { offset = 0, search = '' } = {}) {
  if (!ownerPattern.test(owner) || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000 ||
      typeof search !== 'string' || search.length > 128 || !/^[a-z0-9. -]*$/i.test(search)) throw Error('Invalid resource query.')
  const result = await storage.from(PRIVATE_FILE_BUCKET).list(owner, {
    limit: RESOURCE_PAGE_SIZE + 1, offset,
    sortBy: { column: 'name', order: 'asc' }, ...(search ? { search: search.toLowerCase() } : {})
  })
  if (result.error || !Array.isArray(result.data)) throw Error('Private resource library is unavailable.')
  const rows = result.data.slice(0, RESOURCE_PAGE_SIZE)
  const items = rows.map(parsePrivateResource).filter(Boolean)
  // Assert every emitted reference uses the same canonical path contract.
  for (const item of items) privateFilePath(owner, item)
  return { items, nextOffset: result.data.length > RESOURCE_PAGE_SIZE ? offset + RESOURCE_PAGE_SIZE : null }
}
