import {fitWorkspaceFrame,workspaceVisibleSize,type WorkspaceLayout} from '../../lib/live/workspace-fit.mjs'
import {clampOverlayPosition,overlayDragPosition,overlayKeyboardPosition,visibleOverlayBounds,type OverlayPoint} from './CanvasOverlayGeometry'

/** Bind a private, absolutely positioned overlay to its existing positioned workspace.
 * Consumers own open/close, content, focus return and business actions. No document writes.
 * Optional drag handle must be a dedicated focusable control, not a text field or action button.
 */
export function attachCanvasOverlay(workspace:HTMLElement, overlay:HTMLElement, handle:HTMLElement|null,preferred:OverlayPoint|null=null,onPositionChange?:(position:OverlayPoint|null)=>void){
 const mountedView=workspace.ownerDocument.defaultView
 if(!mountedView)throw new Error('Canvas overlay requires a mounted workspace')
 // Capture the validated window with a non-null type for nested event handlers.
 const view:Window=mountedView
 const viewport=view.visualViewport
 let position=preferred
 let drag:{id:number;grab:OverlayPoint;original:OverlayPoint|null}|null=null
 let disposed=false
 const initial={left:overlay.style.left,top:overlay.style.top,right:overlay.style.right,bottom:overlay.style.bottom,maxWidth:overlay.style.maxWidth,maxHeight:overlay.style.maxHeight,boxSizing:overlay.style.boxSizing,overflow:overlay.style.overflow}
 const dimensions=()=>({workspace:{width:workspace.clientWidth,height:workspace.clientHeight},overlay:{width:overlay.offsetWidth,height:overlay.offsetHeight}})
 // client coordinates -> local padding-box coordinates; support a scrolled host.
 const local=(x:number,y:number):OverlayPoint=>{
  const r=workspace.getBoundingClientRect()
  return {x:x-r.left-workspace.clientLeft+workspace.scrollLeft,y:y-r.top-workspace.clientTop+workspace.scrollTop}
 }
 const current=():OverlayPoint=>({x:overlay.offsetLeft,y:overlay.offsetTop})
 function reflow(){
  if(disposed)return
  const previousScroll={left:overlay.scrollLeft,top:overlay.scrollTop}
  Object.assign(overlay.style,initial)
  const {workspace:bounds}=dimensions()
  const scroll={x:workspace.scrollLeft,y:workspace.scrollTop}
  const origin=viewport?local(viewport.offsetLeft,viewport.offsetTop):scroll
  const visibleBounds=visibleOverlayBounds(bounds,origin,{width:viewport?.width??bounds.width,height:viewport?.height??bounds.height},scroll)
  if(!visibleBounds)return
  // Retain the design's stricter size limits, but make oversized controls
  // reachable inside a short keyboard/landscape viewport instead of clipping.
  const computed=view.getComputedStyle(overlay)
  const limit=(value:string,pixels:number)=>value==='none'||!value?`${pixels}px`:`min(${value}, ${pixels}px)`
  overlay.style.boxSizing='border-box'
  overlay.style.maxWidth=limit(computed.maxWidth,visibleBounds.width)
  overlay.style.maxHeight=limit(computed.maxHeight,visibleBounds.height)
  overlay.style.overflow='auto'
  overlay.scrollLeft=previousScroll.left;overlay.scrollTop=previousScroll.top
  const size={width:overlay.offsetWidth,height:overlay.offsetHeight}
  const {x:left,y:top}=visibleBounds
  const preferred=position??current()
  const visible=clampOverlayPosition({x:preferred.x-left,y:preferred.y-top},visibleBounds,size)
  const x=visible.x+left,y=visible.y+top
  if(!position&&x===preferred.x&&y===preferred.y)return
  overlay.style.left=`${x}px`;overlay.style.top=`${y}px`;overlay.style.right='auto';overlay.style.bottom='auto'
 }
 function apply(next:OverlayPoint){
  const d=dimensions()
  position=clampOverlayPosition(next,d.workspace,d.overlay)
  reflow()
 }
 function release(){
  const id=drag?.id;drag=null
  if(id!==undefined&&handle?.hasPointerCapture(id))handle.releasePointerCapture(id)
 }
 function down(e:PointerEvent){
  if(!handle||disposed||drag||!e.isPrimary||e.button!==0)return
  const p=local(e.clientX,e.clientY),at=current()
  try{handle.setPointerCapture(e.pointerId)}catch{return}
  drag={id:e.pointerId,grab:{x:p.x-at.x,y:p.y-at.y},original:position}
  e.preventDefault();e.stopPropagation();handle.focus({preventScroll:true})
 }
 function move(e:PointerEvent){
  if(drag?.id!==e.pointerId)return
  const d=dimensions();apply(overlayDragPosition(local(e.clientX,e.clientY),drag.grab,d.workspace,d.overlay))
  e.preventDefault();e.stopPropagation()
 }
 function end(e:PointerEvent){if(drag?.id===e.pointerId){release();onPositionChange?.(position);e.stopPropagation()}}
 function cancel(e:PointerEvent){
  if(drag?.id!==e.pointerId)return
  position=drag.original;release();reflow();e.stopPropagation()
 }
 function keyboard(e:KeyboardEvent){
  if(!handle||e.target!==handle||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.key==='Escape'&&drag){position=drag.original;release();reflow();e.preventDefault();e.stopPropagation();return}
  const d=dimensions(),next=overlayKeyboardPosition(current(),e.key,d.workspace,d.overlay,e.shiftKey?4:16)
  if(!next)return
  e.preventDefault();e.stopPropagation();apply(next);onPositionChange?.(position)
 }
 const observer=new ResizeObserver(reflow);observer.observe(workspace);observer.observe(overlay)
 handle?.addEventListener('pointerdown',down);handle?.addEventListener('pointermove',move)
 handle?.addEventListener('pointerup',end);handle?.addEventListener('pointercancel',cancel);handle?.addEventListener('lostpointercapture',cancel)
 handle?.addEventListener('keydown',keyboard);reflow()
 workspace.addEventListener('scroll',reflow);view.addEventListener('resize',reflow);viewport?.addEventListener('resize',reflow);viewport?.addEventListener('scroll',reflow)
 return {
  reset(){release();position=null;reflow();onPositionChange?.(null)},
  dispose(){if(disposed)return;release();disposed=true;observer.disconnect();workspace.removeEventListener('scroll',reflow);view.removeEventListener('resize',reflow);viewport?.removeEventListener('resize',reflow);viewport?.removeEventListener('scroll',reflow);handle?.removeEventListener('pointerdown',down);handle?.removeEventListener('pointermove',move);handle?.removeEventListener('pointerup',end);handle?.removeEventListener('pointercancel',cancel);handle?.removeEventListener('lostpointercapture',cancel);handle?.removeEventListener('keydown',keyboard);Object.assign(overlay.style,initial)}
 }
}

/** Fit an existing editable frame to its visible host without changing its document. */
export function attachWorkspaceFrame(host:HTMLElement,frame:HTMLElement,layout:WorkspaceLayout){
 const mountedView=host.ownerDocument.defaultView
 if(!mountedView)throw new Error('Workspace requires a mounted window')
 const view:Window=mountedView,viewport=view.visualViewport
 const initial={width:frame.style.width,height:frame.style.height}
 function reflow(){
  const size=workspaceVisibleSize(host,viewport)
  const fit=fitWorkspaceFrame(layout,size.width,size.height)
  if(fit){frame.style.width=fit.width+'px';frame.style.height=fit.height+'px'}
 }
 const observer=new ResizeObserver(reflow);observer.observe(host)
 view.addEventListener('resize',reflow);viewport?.addEventListener('resize',reflow);viewport?.addEventListener('scroll',reflow)
 reflow()
 return ()=>{observer.disconnect();view.removeEventListener('resize',reflow);viewport?.removeEventListener('resize',reflow);viewport?.removeEventListener('scroll',reflow);Object.assign(frame.style,initial)}
}
