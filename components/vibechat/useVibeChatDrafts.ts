'use client'

import {useCallback,useEffect,useRef,useState} from 'react'

export type DraftState={owner:string;values:ReadonlyMap<string,string>}
export function emptyDrafts(owner:string):DraftState{return {owner,values:new Map()}}
export function readDraft(state:DraftState,owner:string,key:string|null):string {
  return owner&&key&&state.owner===owner?state.values.get(key)??'':''
}
export function writeDraft(state:DraftState,owner:string,key:string|null,value:string):DraftState {
  if(!owner||!key)return state
  const values=new Map(state.owner===owner?state.values:[])
  if(value)values.set(key,value)
  else values.delete(key)
  return {owner,values}
}

/** Retain text only in the mounted account's memory. Never persist private drafts in shared browser storage. */
export function useVibeChatDrafts(owner:string){
  const [state,setState]=useState<DraftState>(()=>emptyDrafts(owner))
  const currentOwner=useRef(owner)
  currentOwner.current=owner
  useEffect(()=>{setState(previous=>previous.owner===owner?previous:emptyDrafts(owner))},[owner])
  const read=useCallback((key:string|null)=>readDraft(state,owner,key),[state,owner])
  const write=useCallback((key:string|null,value:string)=>{
    if(currentOwner.current!==owner)return
    setState(previous=>currentOwner.current===owner?writeDraft(previous,owner,key,value):previous)
  },[owner])
  return {read,write}
}
