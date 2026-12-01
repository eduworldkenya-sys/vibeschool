// Canonical immutable private-file format shared by Studio and VibeChat.
// Byte validation and digest are identical for every authorized reference.
export const PRIVATE_FILE_BUCKET='vibe-live-studio-private'
export const PRIVATE_FILE_LIMIT=8*1024*1024
export const PRIVATE_FILE_EXTENSIONS=Object.freeze({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'})
export function validPrivateFile(ref) {
  return !!ref&&typeof ref.hash==='string'&&/^[0-9a-f]{64}$/.test(ref.hash)&&typeof ref.mime==='string'&&Object.hasOwn(PRIVATE_FILE_EXTENSIONS,ref.mime)
}
export function privateFilePath(owner,ref) {
  if(typeof owner!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner)||!validPrivateFile(ref))throw Error('Invalid private file reference.')
  return owner+'/'+ref.hash+'.'+PRIVATE_FILE_EXTENSIONS[ref.mime]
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
export async function readPrivateFile(storage,owner,ref) {
  const q=await storage.from(PRIVATE_FILE_BUCKET).download(privateFilePath(owner,ref))
  if(q.error||!q.data||!(await privateFileSignature(q.data,ref.mime))||await privateFileDigest(q.data)!==ref.hash)throw Error('Private file is unavailable or has changed.')
  return new Blob([q.data],{type:ref.mime})
}
