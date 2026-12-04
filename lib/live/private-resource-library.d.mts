import type { SupabaseClient } from '@supabase/supabase-js'
import type { PrivateFileRef, PrivateResourceRef } from './private-file.mjs'
export type PrivateResource<R extends PrivateResourceRef=PrivateFileRef> = R & {
 filename:string; byteSize:number; createdAt:string|null; updatedAt:string|null
}
export const RESOURCE_PAGE_SIZE: number
export function parsePrivateResource(row:unknown):PrivateResource|null
export function listPrivateResources(storage:SupabaseClient['storage'],owner:string,options?:{offset?:number;search?:string}):Promise<{items:PrivateResource[];nextOffset:number|null}>
export type PrivateResourceEntry<R extends PrivateResourceRef=PrivateFileRef> = PrivateResource<R> & {id:string;originalFilename:string|null;folder:string;archivedAt:string|null}
export type PrivateResourceAction = 'register'|'rename'|'duplicate'|'organize'|'archive'|'restore'
export type PrivateResourceQuery = {offset?:number;search?:string;mime?:string;folder?:string;archived?:boolean;includeRecordings?:boolean}
export type PrivateResourceRpc = (action:string,payload:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>
export function listPrivateResourceEntries(call:PrivateResourceRpc,options?:PrivateResourceQuery & {includeRecordings?:false}):Promise<{items:PrivateResourceEntry[];nextOffset:number|null;usageBytes:number}>
export function listPrivateResourceEntries(call:PrivateResourceRpc,options:PrivateResourceQuery):Promise<{items:PrivateResourceEntry<PrivateResourceRef>[];nextOffset:number|null;usageBytes:number}>
type MutationReceipt<R extends PrivateResourceRef> = Pick<PrivateResourceEntry<R>,'id'|'hash'|'mime'|'filename'|'originalFilename'|'folder'|'archivedAt'>
export function mutatePrivateResource(call:PrivateResourceRpc,action:PrivateResourceAction,payload:Record<string,unknown>,allowRecording?:false):Promise<MutationReceipt<PrivateFileRef>>
export function mutatePrivateResource(call:PrivateResourceRpc,action:PrivateResourceAction,payload:Record<string,unknown>,allowRecording:boolean):Promise<MutationReceipt<PrivateResourceRef>>
export function renamePrivateResource<R extends PrivateResourceRef>(call:PrivateResourceRpc,entry:Pick<PrivateResourceEntry<R>,'id'|'hash'|'mime'>,name:string):Promise<MutationReceipt<R>>
export function managePrivateResource<R extends PrivateResourceRef>(call:PrivateResourceRpc,entry:Pick<PrivateResourceEntry<R>,'id'|'hash'|'mime'>,action:'duplicate'|'organize'|'archive'|'restore',options?:{name?:string;folder?:string;operationId?:string}):Promise<MutationReceipt<R>>
export type PrivateResourceQuota = {ok:true;quotaBytes:number;usedBytes:number;reservedBytes:number;availableBytes:number;alreadyStored?:boolean;expiresAt?:string}
export function privateResourceQuota(call:PrivateResourceRpc,action?:'status'|'reserve'|'cancel',payload?:Record<string,unknown>):Promise<PrivateResourceQuota>
export function savePrivateResource(dependencies:{storage:SupabaseClient['storage'];getOwner:()=>Promise<string>;quotaCall:PrivateResourceRpc;libraryCall:PrivateResourceRpc},file:File,expectedOwner?:string,options?:{allowRecording?:boolean}):Promise<import('./private-file.mjs').PrivateResourceRef>
