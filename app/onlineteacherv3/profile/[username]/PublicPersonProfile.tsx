"use client";
import React,{useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {supabase} from '@/lib/supabase';

type Profile={profile_id:string;username:string;display_name:string;bio:string|null;avatar_url:string|null;role_label:string|null;county:string|null;institution:string|null;follower_count:number|null;following_count:number|null;is_following:boolean};
type Item={id:string;kind:string;title:string;description?:string|null;view_count?:number;href?:string};
type Content={posts:Item[];resources:Item[];videos:Item[];activity:{kind:string;title:string;created_at:string}[]};
type Professional={username:string;headline:string|null;qualifications:string;subjects:string;skills:string|null;available:boolean;rate:string|null;link:string|null;is_following:boolean;is_owner:boolean;publications:Item[]};
type PortfolioItem={id:string;kind:string;title:string;description:string;publication_id:string|null};
const MUTED='#526174',ACCENT='#2563eb',BORDER='1px solid #e3e7ef';

export default function PublicPersonProfile({username,userId}:{username:string;userId:string|null}){
 const router=useRouter();
 const [profile,setProfile]=useState<Profile|null>(null),[content,setContent]=useState<Content|null>(null);
 const [professional,setProfessional]=useState<Professional|null>(null),[portfolio,setPortfolio]=useState<PortfolioItem[]>([]),[contactBusy,setContactBusy]=useState(false);
 const [tab,setTab]=useState<'Posts'|'Resources'|'Videos'|'About'|'Activity'>('Posts');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [portfolioError,setPortfolioError]=useState(false);
 const ownProfile=Boolean(userId&&(professional?.is_owner||profile?.profile_id===userId));
 useEffect(()=>{let active=true;async function load(){
  const [p,c,professionalResponse]=await Promise.all([
   supabase.rpc('global_get_public_profile',{p_username:username}),
   supabase.rpc('global_get_public_profile_content',{p_username:username}),
   fetch('/api/onlineteacherv3/people?username='+encodeURIComponent(username),{cache:'no-store'}).then(async response=>response.ok?await response.json():null).catch(()=>null),
  ]);
  if(!active)return;
  const pro=professionalResponse?.ok===true?professionalResponse.profile as Professional:null;
  if(pro)setProfessional(pro);
  if(!p.error&&p.data?.length&&!c.error&&c.data){
   setProfile({...p.data[0] as Profile,...(pro?{is_following:pro.is_following}:{})});
   const existing=c.data as Content,existingResources=Array.isArray(existing.resources)?existing.resources:[],proItems=pro?.publications||[];
   setContent({...existing,resources:[...existingResources,...proItems.filter(item=>!existingResources.some(x=>x.id===item.id))]});
  }else if(pro){
   setProfile({profile_id:pro.is_owner?userId||'':'',username:pro.username,display_name:professionalResponse.profile.display_name||'VibeSchool professional',bio:null,avatar_url:professionalResponse.profile.avatar_url||null,role_label:pro.headline,county:null,institution:null,follower_count:null,following_count:null,is_following:pro.is_following});
   setContent({posts:[],resources:pro.publications||[],videos:[],activity:[]});
  }else{setError('This profile is private or does not exist.');setLoading(false);return}
  if(pro){
   const response=await fetch('/api/onlineteacherv3/portfolio?username='+encodeURIComponent(username),{cache:'no-store'}).catch(()=>null);
   if(response?.ok){const body=await response.json();if(active&&body.ok===true&&Array.isArray(body.items))setPortfolio(body.items as PortfolioItem[]);else if(active)setPortfolioError(true)}else if(active)setPortfolioError(true);
  }
  if(active)setLoading(false);
 }load().catch(()=>{if(active){setError('Could not load this profile.');setLoading(false)}});return()=>{active=false}},[username,userId]);
 async function signIn(){
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/onlineteacherv3/account',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login'})});
   const result=await response.json();
   if(!response.ok||result.ok!==true||typeof result.url!=='string')throw Error('Google sign-in could not be started.');
   window.location.assign(result.url);
  }catch{setError('Google sign-in could not be started. Please try again.');setBusy(false)}
 }
 async function follow(){if(!profile||busy||ownProfile)return;if(!userId){await signIn();return}setBusy(true);setError('');
  try{
   const response=await fetch('/api/onlineteacherv3/people',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:profile.is_following?'unfollow':'follow',username,expectedId:userId})});
   const result=await response.json();
   if(!response.ok||result.ok!==true||typeof result.followed!=='boolean')throw Error('Could not update follow status. Refresh and try again.');
   setProfile(p=>p?{...p,is_following:result.followed,follower_count:p.follower_count===null?null:Math.max(0,p.follower_count+(result.followed===p.is_following?0:result.followed?1:-1))}:p);
  }catch{setError('Could not update follow status. Refresh and try again.')}
  finally{setBusy(false)}
 }
 async function share(){try{if(navigator.share)await navigator.share({title:profile?.display_name||'VibeSchool profile',url:window.location.href});else if(navigator.clipboard)await navigator.clipboard.writeText(window.location.href);else setError('Sharing is not available on this device.')}catch{/* dismissed */}}
 async function contactProfessional(){
  if(!professional||contactBusy||busy||ownProfile)return;
  if(!userId){await signIn();return}
  setContactBusy(true);setError('');
  try{
   const response=await fetch('/api/vibechat/pro',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'open',handle:'@'+professional.username,expectedId:userId})});
   const result=await response.json();
   if(!response.ok||result.ok!==true||typeof result.data?.id!=='string')throw Error(result.message||'VibeChat could not open this contact.');
   router.push('/vibechat?from=online-teacher&thread=vc:'+encodeURIComponent(result.data.id));
  }catch(e){setError(e instanceof Error?e.message:'VibeChat is temporarily unavailable. Please retry.')}
  finally{setContactBusy(false)}
 }
 if(loading)return <div style={{minHeight:'60dvh',display:'grid',placeItems:'center',color:ACCENT}}>Loading profile…</div>;
 if(!profile||!content)return <main style={{minHeight:'60dvh',display:'grid',placeItems:'center',textAlign:'center',color:'#182233',padding:24}}><div><h1>Profile unavailable</h1><p style={{color:MUTED}}>{error}</p><button onClick={()=>router.push('/onlineteacherv3')} style={{background:ACCENT,color:'#fff',border:0,borderRadius:9,padding:'11px 18px',fontWeight:800}}>Explore VibeSchool</button></div></main>;
 const list=tab==='Posts'?content.posts:tab==='Resources'?content.resources:tab==='Videos'?content.videos:[];
 const initials=profile.display_name.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();
 return <main style={{color:'#182233',display:'grid',gap:18,padding:'16px 16px 100px',maxWidth:720,margin:'0 auto',overflowWrap:'anywhere',background:'#fff'}}>
  <Link href="/onlineteacherv3" style={{color:ACCENT,fontWeight:700}}>← VibeSchool</Link>
  <header style={{display:'flex',gap:14,alignItems:'center'}}>
   {profile.avatar_url?<img src={profile.avatar_url} alt="" style={{width:72,height:72,borderRadius:'50%',objectFit:'cover'}}/>:<div style={{width:72,height:72,borderRadius:'50%',display:'grid',placeItems:'center',background:ACCENT,color:'#fff',fontWeight:900,fontSize:23}}>{initials}</div>}
   <div style={{minWidth:0,flex:1}}><h1 style={{fontSize:21,fontWeight:850,margin:0}}>{profile.display_name}</h1><div style={{color:MUTED,fontSize:12,marginTop:4}}>@{profile.username}</div><div style={{color:MUTED,fontSize:12,marginTop:3}}>{[profile.role_label,profile.county,profile.institution].filter(Boolean).join(' · ')}</div></div>
  </header>
  {profile.bio&&<p style={{color:'#182233',fontSize:14,lineHeight:1.6,margin:0}}>{profile.bio}</p>}
  {professional&&<section aria-label="Professional profile" style={{display:'grid',gap:8,border:BORDER,borderRadius:12,padding:14,background:'#f8fafc'}}>
   <h2 style={{fontSize:15,margin:0}}>Professional profile</h2>
   {professional.headline&&<p style={{margin:0}}>{professional.headline}</p>}
   {professional.qualifications&&<p style={{color:MUTED,margin:0}}><strong style={{color:'#182233'}}>Qualifications:</strong> {professional.qualifications}</p>}
   {professional.subjects&&<p style={{color:MUTED,margin:0}}><strong style={{color:'#182233'}}>Teaching subjects:</strong> {professional.subjects}</p>}
   {professional.skills&&<p style={{color:MUTED,margin:0}}><strong style={{color:'#182233'}}>Skills:</strong> {professional.skills}</p>}
   {professional.available&&<p style={{color:ACCENT,margin:0}}>Available for work</p>}
   {professional.link&&<a href={professional.link} target="_blank" rel="noreferrer" style={{color:ACCENT}}>Public professional link</a>}
   {portfolioError&&<p role="status">Portfolio temporarily unavailable. Refresh to retry.</p>}
   {portfolio.length>0&&<div><strong>Portfolio</strong>{portfolio.map(item=><div key={item.id} style={{color:MUTED,fontSize:12,marginTop:5}}>{item.title}{item.description?' · '+item.description:''}</div>)}</div>}
   <button onClick={()=>void contactProfessional()} disabled={contactBusy||busy||ownProfile} style={{background:ACCENT,color:'#fff',border:0,borderRadius:9,padding:'10px 14px',fontWeight:850,opacity:contactBusy||ownProfile?0.65:1}}>{contactBusy?'Opening VibeChat…':ownProfile?'Your profile':'Contact through VibeChat'}</button>
  </section>}
  <div style={{display:'flex',gap:10,alignItems:'center'}}>
   <button onClick={follow} disabled={busy||ownProfile} style={{flex:1,border:0,borderRadius:10,padding:12,background:profile.is_following?'#e3e7ef':ACCENT,color:profile.is_following?'#182233':'#fff',fontWeight:850,opacity:busy||ownProfile?0.6:1}}>{ownProfile?'Your profile':busy?'Please wait…':profile.is_following?'Following':'Follow'}</button>
   <button onClick={share} style={{border:BORDER,borderRadius:10,padding:'11px 14px',background:'transparent',color:'#182233',fontWeight:700}}>Share</button>
  </div>
  {profile.follower_count!==null&&profile.following_count!==null&&<div style={{display:'flex',gap:24,color:MUTED,fontSize:12}}><span><strong style={{color:'#182233'}}>{profile.follower_count}</strong> followers</span><span><strong style={{color:'#182233'}}>{profile.following_count}</strong> following</span></div>}
  {error&&<p role="alert" style={{color:'#ff8c8c',fontSize:12,margin:0}}>{error}</p>}
  <section style={{borderTop:BORDER,paddingTop:14}}>
   <nav style={{display:'flex',gap:6,overflowX:'auto',paddingBottom:10}}>{(['Posts','Resources','Videos','About','Activity'] as const).map(t=><button key={t} onClick={()=>setTab(t)} style={{whiteSpace:'nowrap',border:BORDER,borderRadius:20,padding:'7px 11px',background:tab===t?ACCENT:'transparent',color:tab===t?'#fff':MUTED,fontSize:11,fontWeight:800}}>{t}</button>)}</nav>
   {tab==='About'?<p style={{color:MUTED,fontSize:13,lineHeight:1.65,margin:0}}>{[profile.bio,profile.role_label,profile.county,profile.institution].filter(Boolean).join(' · ')||'No public introduction yet.'}</p>:tab==='Activity'?content.activity.length?<div style={{display:'grid',gap:12}}>{content.activity.map((a,i)=><div key={a.kind+i} style={{borderBottom:BORDER,paddingBottom:10}}><div style={{fontSize:13}}>{a.title}</div><div style={{color:MUTED,fontSize:11,marginTop:4}}>{a.kind==='published_story'?'Published a story':'Published a learning resource'} · {a.created_at?new Date(a.created_at).toLocaleDateString():''}</div></div>)}</div>:<p style={{color:MUTED,fontSize:13}}>No public activity yet.</p>:list.length?<div style={{display:'grid',gap:10}}>{list.map(x=><button key={x.id} onClick={()=>x.href&&x.href.startsWith('/global/read/')&&!x.href.includes('\\')&&router.push(x.href)} style={{textAlign:'left',background:'#f8fafc',color:'#182233',border:BORDER,borderRadius:12,padding:13,display:'grid',gap:5}}><span style={{fontSize:13,fontWeight:750}}>{x.title}</span>{x.description&&<span style={{color:MUTED,fontSize:12,lineHeight:1.45}}>{x.description}</span>}<span style={{color:MUTED,fontSize:11}}>{x.kind}{typeof x.view_count==='number'?' · '+x.view_count+' views':''}</span></button>)}</div>:<p style={{color:MUTED,fontSize:13}}>No {tab.toLowerCase()} published yet.</p>}
  </section>
 </main>
}
