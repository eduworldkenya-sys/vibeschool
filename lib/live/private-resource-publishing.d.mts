import type { SupabaseClient } from '@supabase/supabase-js'
import type { PrivateResourceEntry } from './private-resource-library.mjs'
export function reusePrivatePublicationImage(storage:SupabaseClient['storage'],owner:string,entry:PrivateResourceEntry,getOwner:()=>Promise<string|null>,saveDraft:(file:File)=>Promise<string>,stillCurrent:()=>boolean):Promise<string>
