export type ProKind='ebook'|'guide'|'article'|'video'
export const KINDS:Readonly<Record<ProKind,'ebook'|'vibepress'>>
export function isId(value:unknown):value is string
export function publicationMarker(kind:ProKind):string
export function publicationKind(row:unknown):ProKind|null
export function publicPublication(row:unknown):boolean
export function readerPath(kind:ProKind|'mini',id:string):string
export function searchText(value:unknown):string
export function youtubeVideoId(value:unknown):string|null
export function youtubeWatchUrl(value:unknown):string|null
export function youtubeEmbedUrl(value:unknown):string|null
export function draftInput(body:unknown):{id:string;kind:ProKind;title:string;description:string;video:string|null}
