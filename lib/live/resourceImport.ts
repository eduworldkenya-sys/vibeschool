/** Routes existing import paths; this is not a parser or an authorization gate. */
export const RESOURCE_IMPORT_ACCEPT = '.json,.pptx,.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp'
export type ResourceImportKind = 'pdf' | 'image' | 'presentation' | 'json'
export type ResourceImportMode = 'original' | 'editable'
const pptxMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const extensions: Record<string, { kind: ResourceImportKind; mime: string }> = {
  pdf: {kind:'pdf',mime:'application/pdf'},
  jpg: {kind:'image',mime:'image/jpeg'}, jpeg: {kind:'image',mime:'image/jpeg'},
  png: {kind:'image',mime:'image/png'}, webp: {kind:'image',mime:'image/webp'},
  pptx: {kind:'presentation',mime:pptxMime}, json: {kind:'json',mime:'application/json'},
}
export function resourceImportKind(file: Pick<File,'name'|'type'|'size'>): ResourceImportKind {
  const ext = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  const expected = Object.hasOwn(extensions,ext) ? extensions[ext] : undefined
  if (!expected || !Number.isFinite(file.size) || file.size < 1) throw Error('Choose a supported, non-empty resource file.')
  const type = file.type.toLowerCase()
  if (type && type !== 'application/octet-stream' && type !== expected.mime && !(ext==='json' && type==='text/plain')) throw Error('File type does not match its extension.')
  return expected.kind
}
export function resourceImportRoute(kind: ResourceImportKind, mode?: ResourceImportMode): 'upload' | 'presentation' {
  if (kind==='pdf') {
    if (mode==='original') return 'upload'
    if (mode==='editable') return 'presentation'
    throw Error('Choose how to use this PDF.')
  }
  if (mode!==undefined) throw Error('Import mode is only available for PDFs.')
  if (kind==='image') return 'upload'
  if (kind==='presentation'||kind==='json') return 'presentation'
  throw Error('Unsupported resource.')
}
/** Normalize generic OS MIME metadata only; the existing upload validator checks bytes. */
export function originalImportFile(file: File): File {
  const kind=resourceImportKind(file)
  if(kind!=='pdf'&&kind!=='image') throw Error('Original file preview is not supported for this format.')
  const ext=file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  const mime=extensions[ext].mime
  return file.type===mime?file:new File([file],file.name,{type:mime,lastModified:file.lastModified})
}
