import type { SupabaseClient } from '@supabase/supabase-js'
import type { PrivateFileRef } from './private-file.mjs'
export type PrivateResource = PrivateFileRef & {
 filename:string; byteSize:number; createdAt:string|null; updatedAt:string|null
}
export const RESOURCE_PAGE_SIZE: number
export function parsePrivateResource(row:unknown):PrivateResource|null
export function listPrivateResources(storage:SupabaseClient['storage'],owner:string,options?:{offset?:number;search?:string}):Promise<{items:PrivateResource[];nextOffset:number|null}>
export type PrivateResourceEntry = PrivateResource & {id:string;originalFilename:string|null;folder:string;archivedAt:string|null}
export type PrivateResourceAction = 'register'|'rename'|'duplicate'|'organize'|'archive'|'restore'
export type PrivateResourceQuery = {offset?:number;search?:string;mime?:string;folder?:string;archived?:boolean}
export type PrivateResourceRpc = (action:string,payload:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>
export function listPrivateResourceEntries(call:PrivateResourceRpc,options?:PrivateResourceQuery):Promise<{items:PrivateResourceEntry[];nextOffset:number|null;usageBytes:number}>
export function mutatePrivateResource(call:PrivateResourceRpc,action:PrivateResourceAction,payload:Record<string,unknown>):Promise<Pick<PrivateResourceEntry,'id'|'hash'|'mime'|'filename'|'originalFilename'|'folder'|'archivedAt'>>
export function renamePrivateResource(call:PrivateResourceRpc,entry:Pick<PrivateResourceEntry,'id'|'hash'|'mime'>,name:string):ReturnType<typeof mutatePrivateResource>
export function managePrivateResource(call:PrivateResourceRpc,entry:Pick<PrivateResourceEntry,'id'|'hash'|'mime'>,action:'duplicate'|'organize'|'archive'|'restore',options?:{name?:string;folder?:string;operationId?:string}):ReturnType<typeof mutatePrivateResource>
export type PrivateResourceQuota = {ok:true;quotaBytes:number;usedBytes:number;reservedBytes:number;availableBytes:number;alreadyStored?:boolean;expiresAt?:string}
export function privateResourceQuota(call:PrivateResourceRpc,action?:'status'|'reserve'|'cancel',payload?:Record<string,unknown>):Promise<PrivateResourceQuota>
