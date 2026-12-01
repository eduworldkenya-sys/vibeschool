export type PrivateFileMime='application/pdf'|'image/jpeg'|'image/png'|'image/webp'
export type PrivateFileRef={hash:string;mime:PrivateFileMime}
export const PRIVATE_FILE_BUCKET:string
export const PRIVATE_FILE_LIMIT:number
export const PRIVATE_FILE_EXTENSIONS:Readonly<Record<PrivateFileMime,string>>
export function validPrivateFile(ref:unknown):ref is PrivateFileRef
export function privateFilePath(owner:string,ref:PrivateFileRef):string
export function privateFileDigest(blob:Blob):Promise<string>
export function privateFileSignature(blob:Blob,mime:PrivateFileMime):Promise<boolean>
export function readPrivateFile(storage:{from(bucket:string):{download(path:string):PromiseLike<{data:Blob|null;error:unknown}>}},owner:string,ref:PrivateFileRef):Promise<Blob>
