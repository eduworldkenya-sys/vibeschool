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
export type PrivateRecordingMime='audio/webm'|'audio/mp4'|'audio/ogg'|'video/webm'|'video/mp4'
export type PrivateResourceRef={hash:string;mime:PrivateFileMime|PrivateRecordingMime}
export const PRIVATE_RECORDING_LIMIT:number
export const PRIVATE_RECORDING_EXTENSIONS:Readonly<Record<PrivateRecordingMime,string>>
export function validPrivateResource(ref:unknown):ref is PrivateResourceRef
export function privateResourcePath(owner:string,ref:PrivateResourceRef):string
export function privateResourceSignature(blob:Blob,mime:PrivateResourceRef['mime']):Promise<boolean>
export function readPrivateResource(storage:{from(bucket:string):{download(path:string):PromiseLike<{data:Blob|null;error:unknown}>}},owner:string,ref:PrivateResourceRef):Promise<Blob>
export function recordingResourceFile(preview:{blob:Blob;name:string;metadata:{source:string}}):File
