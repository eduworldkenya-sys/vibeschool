'use client'
import {useState} from 'react'
import {youtubeEmbedUrl,youtubeWatchUrl} from './contract.mjs'
export function YouTubePublicationVideo({url,title='YouTube video'}:{url:string;title?:string}){
 const [loaded,setLoaded]=useState<string|null>(null)
 const src=youtubeEmbedUrl(url),watch=youtubeWatchUrl(url)
 if(!src||!watch)return null
 return <div style={{width:'100%'}}>
  {loaded===src?<iframe src={src} title={title} style={{width:'100%',aspectRatio:'16 / 9',border:0}} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen/>:
  <button type="button" onClick={()=>setLoaded(src)} style={{width:'100%',aspectRatio:'16 / 9',background:'#101826',color:'white',border:0,cursor:'pointer'}}>Play on YouTube</button>}
  <a href={watch} target="_blank" rel="noopener noreferrer" style={{display:'inline-block',marginTop:6,color:'var(--publication-accent, #60A5FA)'}}>Open on YouTube</a>
 </div>
}
