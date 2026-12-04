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
 const [tab,setTab]=useState<'Posts'|'Resource¶»§q«^