import type { SupabaseClient } from '@supabase/supabase-js'
import type { PrivateFileRef } from './private-file.mjs'
export type PrivateResource = PrivateFileRef & {
 filename:string; byteSize:number; createdAt:string|null; updatedAt:string|null
}
export const RESOURCE_PAGE_SIZE: number
export function parsePrivateResource(row:unknown):PrivateResource|null
export function listPrivateResources(storage:SupabaseClient['storage'],owner:string,options?:{offset?:number;search?:string}):Promise<{items:PrivateResource[];nextOffset:number|null}>
