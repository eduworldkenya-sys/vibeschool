// The existing hash-addressed Studio bucket is the source of truth.
// This projection never creates, copies, renames or deletes storage objects.
import { PRIVATE_FILE_BUCKET, PRIVATE_FILE_EXTENSIONS, PRIVATE_FILE_LIMIT, PRIVATE_RECORDING_LIMIT, privateFilePath, validPrivateFile, validPrivateResource, privateResourcePath, privateResourceSignature, privateFileDigest, readPrivateResource } from './private-file.mjs'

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

// The metadata authority projects aliases and immutable physical references in
// a single owner-scoped page. No storage-list fallback (archived entries must
// not be resurrected, even if their bytes remain for saved lessons).
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const actions = new Set(['register','rename','duplicate','organize','archive','restore'])
function parseEntry(value,allowRecording=false) {
  if(!value || !uuidPattern.test(value.id) || !(allowRecording?validPrivateResource(value):validPrivateFile(value)) ||
    typeof value.filename!=='string' || !value.filename || value.filename.length>255 ||
    typeof value.folder!=='string' || value.folder.length>120 ||
    !(value.originalFilename===null || typeof value.originalFilename==='string')) throw Error('Invalid resource library response.')
  return value
}
export async function listPrivateResourceEntries(call,options={}) {
  const response=await call('list',options)
  const value=response.data
  if(response.error || value?.ok!==true || !Array.isArray(value.items) ||
    !Number.isSafeInteger(value.usageBytes) || value.usageBytes<0 ||
    !(value.nextOffset===null || Number.isSafeInteger(value.nextOffset)&&value.nextOffset>=0) ||
    value.items.length>RESOURCE_PAGE_SIZE) throw Error('Private resource library is unavailable.')
  return {items:value.items.map(row=>{
    const entry=parseEntry(row,options.includeRecordings===true)
    const limit=validPrivateFile(entry)?PRIVATE_FILE_LIMIT:PRIVATE_RECORDING_LIMIT
    if(!Number.isSafeInteger(entry.byteSize)||entry.byteSize<1||entry.byteSize>limit)throw Error('Invalid resource size.')
    return entry
  }),nextOffset:value.nextOffset,usageBytes:value.usageBytes}
}
export async function mutatePrivateResource(call,action,payload,allowRecording=false) {
  if(!actions.has(action))throw Error('Unsupported resource action.')
  const response=await call(action,payload)
  if(response.error || response.data?.ok!==true)throw Error('Resource operation failed. Check the file and retry.')
  return parseEntry(response.data,allowRecording)
}

// Rename changes only the canonical metadata entry. The immutable file
// reference must survive the operation unchanged.
export async function renamePrivateResource(call,entry,name) {
  const filename=name.trim()
  if (!entry || !uuidPattern.test(entry.id) || !validPrivateResource(entry)) throw Error('Invalid resource reference.')
  if (!filename || filename.length>255 || /[\u0000-\u001f\u007f-\u009f/\\]/.test(filename) ||
      filename==='.' || filename==='..') throw Error('Enter a file name up to 255 characters, without slashes or control characters.')
  const renamed=await mutatePrivateResource(call,'rename',{id:entry.id,name:filename},!validPrivateFile(entry))
  if (renamed.id!==entry.id || renamed.hash!==entry.hash || renamed.mime!==entry.mime || renamed.filename!==filename)
    throw Error('The rename could not be confirmed. Reload saved files before retrying.')
  return renamed
}

// Manage metadata aliases without copying or deleting the underlying private object.
// Duplicate operations retain their caller-provided idempotency key on retry.
export async function managePrivateResource(call,entry,action,options={}) {
  if (!entry || !uuidPattern.test(entry.id) || !validPrivateResource(entry)) throw Error('Invalid resource reference.')
  if (!['duplicate','organize','archive','restore'].includes(action)) throw Error('Unsupported resource action.')
  const payload={id:entry.id}
  if(action==='duplicate'){
    const name=typeof options.name==='string'?options.name.trim():''
    if(!name||name.length>255||/[\u0000-\u001f\u007f-\u009f/\\]/.test(name)||name==='.'||name==='..')throw Error('Enter a file name up to 255 characters, without slashes or control characters.')
    if(typeof options.operationId!=='string'||!uuidPattern.test(options.operationId))throw Error('Invalid copy operation.')
    Object.assign(payload,{name,operationId:options.operationId})
  }else if(action==='organize'){
    const folder=typeof options.folder==='string'?options.folder.trim():null
    if(folder===null||folder.length>120||/[\u0000-\u001f\u007f-\u009f/\\]/.test(folder)||folder==='.'||folder==='..')throw Error('Enter a folder name up to 120 characters, without slashes or control characters.')
    payload.folder=folder
  }
  const updated=await mutatePrivateResource(call,action,payload,!validPrivateFile(entry))
  if(updated.hash!==entry.hash||updated.mime!==entry.mime||
    (action==='duplicate'?(updated.id===entry.id||updated.filename!==payload.name||updated.archivedAt!==null):updated.id!==entry.id)||
    (action==='organize'&&updated.folder!==payload.folder)||
    (action==='archive'&&(typeof updated.archivedAt!=='string'||!updated.archivedAt))||
    (action==='restore'&&updated.archivedAt!==null))throw Error('Resource change could not be confirmed. Reload saved files before retrying.')
  return updated
}

// Shared uploader/status client. All byte limits are decided by the database,
// never by a client-only calculation or by the resource alias count.
export async function privateResourceQuota(call,action='status',payload={}) {
  if(!['status','reserve','cancel'].includes(action))throw Error('Unsupported storage operation.')
  const response=await call(action,payload)
  if(response.error)throw Error(response.error?.message==='Account storage quota exceeded'?'Account storage quota exceeded.':'Private storage is unavailable. Retry shortly.')
  const value=response.data
  if(value?.ok!==true||!['quotaBytes','usedBytes','reservedBytes','availableBytes'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0)||
    value.availableBytes!==Math.max(0,value.quotaBytes-value.usedBytes-value.reservedBytes))throw Error('Invalid storage quota response.')
  if(action==='reserve'&&(typeof value.alreadyStored!=='boolean'||(!value.alreadyStored&&typeof value.expiresAt!=='string')))throw Error('Invalid upload reservation.')
  return value
}

// The one canonical upload path: validate, reserve, immutable upload, verify
// downloaded digest, then register metadata. No direct/public storage fallback.
export async function savePrivateResource({storage,getOwner,quotaCall,libraryCall},file,expectedOwner,{allowRecording=false}={}){
  const mime=file?.type
  if(!validPrivateResource({hash:'0'.repeat(64),mime})||!allowRecording&&!Object.hasOwn(PRIVATE_FILE_EXTENSIONS,mime)||
    !(await privateResourceSignature(file,mime)))throw Error('Choose a valid supported file within its storage limit.')
  const owner=await getOwner()
  if(expectedOwner&&owner!==expectedOwner)throw Error('Account changed. File not uploaded.')
  const ref={hash:await privateFileDigest(file),mime},path=privateResourcePath(owner,ref)
  const assertOwner=async()=>{if(await getOwner()!==owner)throw Error('Account changed. Reopen the original account to recover the upload.')}
  await assertOwner()
  const quota=await privateResourceQuota(quotaCall,'reserve',{...ref,byteSize:file.size,expectedOwner:owner})
  await assertOwner()
  const saved=quota.alreadyStored?null:await storage.from(PRIVATE_FILE_BUCKET).upload(path,file,{contentType:mime,upsert:false,cacheControl:'0'})
  try{await readPrivateResource(storage,owner,ref)}catch{
    if(saved?.error)throw Error('Upload interrupted. Retry the same file to recover its reservation.')
    throw Error('Stored file could not be verified. Retry the same file.')
  }
  await assertOwner()
  const entry=await mutatePrivateResource(libraryCall,'register',{...ref,name:file.name,expectedOwner:owner},allowRecording)
  if(entry.hash!==ref.hash||entry.mime!==ref.mime||entry.archivedAt!==null)throw Error('File metadata could not be confirmed. Retry the same file.')
  await assertOwner()
  return ref
}
