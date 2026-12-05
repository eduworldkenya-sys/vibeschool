// Canonical immutable private-file format shared by Studio and VibeChat.
// Byte validation and digest are identical for every authorized reference.
export const PRIVATE_FILE_BUCKET='vibe-live-studio-private'
export const PRIVATE_FILE_LIMIT=8*1024*1024
export const PRIVATE_FILE_EXTENSIONS=Object.freeze({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'})
// Recordings share the same immutable object authority, but are NOT valid
// document/image references for existing slides, chat or publication readers.
export const PRIVATE_RECORDING_LIMIT=32*1024*1024
export const PRIVATE_RECORDING_EXTENSIONS=Object.freeze({'audio/webm':'weba','audio/mp4':'m4a','audio/ogg':'ogg','video/webm':'webm','video/mp4':'mp4'})
const RESOURCE_EXTENSIONS=Object.freeze({...PRIVATE_FILE_EXTENSIONS,...PRIVATE_RECORDING_EXTENSIONS})
export function validPrivateResource(ref){
  return !!ref&&typeof ref.hash==='string'&&/^[0-9a-f]{64}$/.test(ref.hash)&&typeof ref.mime==='string'&&Object.hasOwn(RESOURCE_EXTENSIONS,ref.mime)
}
export function privateResourcePath(owner,ref){
  if(typeof owner!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner)||!validPrivateResource(ref))throw Error('Invalid private file reference.')
  return owner+'/'+ref.hash+'.'+RESOURCE_EXTENSIONS[ref.mime]
}
export function validPrivateFile(ref) {
  return !!ref&&typeof ref.hash==='string'&&/^[0-9a-f]{64}$/.test(ref.hash)&&typeof ref.mime==='string'&&Object.hasOwn(PRIVATE_FILE_EXTENSIONS,ref.mime)
}
export function privateFilePath(owner,ref) {
  if(typeof owner!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner)||!validPrivateFile(ref))throw Error('Invalid private file reference.')
  return privateResourcePath(owner,ref)
}
export async function privateFileDigest(blob) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function privateFileSignature(blob,mime) {
  if(!blob||blob.size<1||blob.size>PRIVATE_FILE_LIMIT||!Object.hasOwn(PRIVATE_FILE_EXTENSIONS,mime))return false
  const b=new Uint8Array(await blob.slice(0,16).arrayBuffer())
  const begins=(a,offset=0)=>a.every((v,i)=>b[i+offset]===v)
  return mime==='application/pdf'?begins([37,80,68,70,45]):mime==='image/jpeg'?begins([255,216,255]):mime==='image/png'?begins([137,80,78,71,13,10,26,10]):begins([82,73,70,70])&&begins([87,69,66,80],8)
}
// Container header checks are not codec decoding; owner-bound digest
// verification remains mandatory. Never interpret these bytes as HTML.
export async function privateResourceSignature(blob,mime){
  if(Object.hasOwn(PRIVATE_FILE_EXTENSIONS,mime))return privateFileSignature(blob,mime)
  if(!blob||blob.size<12||blob.size>PRIVATE_RECORDING_LIMIT||!Object.hasOwn(PRIVATE_RECORDING_EXTENSIONS,mime))return false
  const b=new Uint8Array(await blob.slice(0,4096).arrayBuffer())
  const begins=(a,offset=0)=>a.every((v,i)=>b[i+offset]===v)
  if(mime.endsWith('/webm'))return begins([26,69,223,163])&&new TextDecoder().decode(b).includes('webm')
  if(mime.endsWith('/mp4'))return begins([102,116,121,112],4)&&new DataView(b.buffer).getUint32(0)>=12
  return mime==='audio/ogg'&&begins([79,103,103,83,0])
}
export async function readPrivateResource(storage,owner,ref){
  const q=await storage.from(PRIVATE_FILE_BUCKET).download(privateResourcePath(owner,ref))
  if(q.error||!q.data||!(await privateResourceSignature(q.data,ref.mime))||await privateFileDigest(q.data)!==ref.hash)throw Error('Private file is unavailable or has changed.')
  return new Blob([q.data],{type:ref.mime})
}
export async function readPrivateFile(storage,owner,ref) {
  if(!validPrivateFile(ref))throw Error('Invalid private file reference.')
  return readPrivateResource(storage,owner,ref)
}
export function recordingResourceFile(preview){
  if(!(preview?.blob instanceof Blob)||typeof preview.name!=='string')throw Error('No completed recording.')
  const mime=preview.blob.type.toLowerCase().split(';')[0].trim(),source=preview.metadata?.source
  if(!Object.hasOwn(PRIVATE_RECORDING_EXTENSIONS,mime)||!(source==='mic'&&mime.startsWith('audio/')||source==='camera'&&mime.startsWith('video/')))throw Error('Unsupported recording format.')
  if(preview.blob.size<1||preview.blob.size>PRIVATE_RECORDING_LIMIT)throw Error('Recording is too large for permanent storage. Download it instead.')
  const name=preview.name.replace(/\.[a-z0-9]+$/i,'')+'.'+PRIVATE_RECORDING_EXTENSIONS[mime]
  return new File([preview.blob],name,{type:mime})
}
