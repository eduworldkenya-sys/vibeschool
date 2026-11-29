import {clampOverlayPosition,overlayDragPosition,overlayKeyboardPosition,type OverlayPoint} from './CanvasOverlayGeometry'

/** Bind a private, absolutely positioned overlay to its existing positioned workspace.
 * Consumers own open/close, content, focus return and business actions. No document writes.
 * The drag handle must be a dedicated focusable control, not a text field or action button.
 */
export function attachCanvasOverlay(workspace:HTMLElement, overlay:HTMLElement, handle:HTMLElement){
 const view=workspace.ownerDocument.defaultView
 if(!view)throw new Error('Canvas overlay requires a mounted workspace')
 let position:OverlayPoint|null=null
 let drag:{id:number;grab:OverlayPoint;origin:OverlayPoint}|null=null
 let disposed=false
 const initial={left:overlay.style.left,top:overlay.style.top,right:overlay.style.right,bottom:overlay.style.bottom}
 const dimensions=()=>({workspace:{width:workspace.clientWidth,height:workspace.clientHeight},overlay:{width:overlay.offsetWidth,height:overlay.offsetHeight}})
 // client coordinates -> local padding-box coordinates; support a scrolled host.
 const local=(x:number,y:number):OverlayPoint=>{
  const r=workspace.getBoundingClientRect()
  return {x:x-r.left-workspace.clientLeft+workspace.scrollLeft,y:y-r.top-workspace.clientTop+workspace.scrollTop}
 }
 const current=():OverlayPoint=>position??{x:overlay.offsetLeft,y:overlay.offsetTop}
 function apply(next:OverlayPoint){
  if(disposed)return
  const d=dimensions();position=clampOverlayPosition(next,d.workspace,d.overlay)
  overlay.style.left=`${position.x}px`;overlay.style.top=`${position.y}px`;overlay.style.right='auto';overlay.style.bottom='auto'
 }
 function release(){
  const id=drag?.id;drag=null
  if(id!==undefined&&handle.hasPointerCapture(id))handle.releasePointerCapture(id)
 }
 function down(e:PointerEvent){
  if(disposed||drag||!e.isPrimary||e.button!==0)return
  const p=local(e.clientX,e.clientY),at=current()
  try{handle.setPointerCapture(e.pointerId)}catch{return}
  drag={id:e.pointerId,grab:{x:p.x-at.x,y:p.y-at.y},origin:at}
  e.preventDefault();e.stopPropagation();handle.focus({preventScroll:true})
 }
 function move(e:PointerEvent){
  if(drag?.id!==e.pointerId)return
  const d=dimensions();apply(overlayDragPosition(local(e.clientX,e.clientY),drag.grab,d.workspace,d.overlay))
  e.preventDefault();e.stopPropagation()
 }
 function end(e:PointerEvent){if(drag?.id===e.pointerId){release();e.stopPropagation()}}
 function cancel(e:PointerEvent){
  if(drag?.id!==e.pointerId)return
  const origin=drag.origin;release();apply(origin);e.stopPropagation()
 }
 function keyboard(e:KeyboardEvent){
  if(e.target!==handle||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.key==='Escape'&&drag){const origin=drag.origin;release();apply(origin);e.preventDefault();e.stopPropagation();return}
  const d=dimensions(),next=overlayKeyboardPosition(current(),e.key,d.workspace,d.overlay,e.shiftKey?4:16)
  if(!next)return
  e.preventDefault();e.stopPropagation();apply(next)
 }
 function reflow(){if(position)apply(position)}
 const observer=new ResizeObserver(reflow);observer.observe(workspace);observer.observe(overlay)
 handle.addEventListener('pointerdown',down);handle.addEventListener('pointermove',move)
 handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',cancel);handle.addEventListener('lostpointercapture',cancel)
 handle.addEventListener('keydown',keyboard)
 view.addEventListener('resize',reflow);view.visualViewport?.addEventListener('resize',reflow)
 return {
  reset(){release();position=null;Object.assign(overlay.style,initial)},
  dispose(){if(disposed)return;release();disposed=true;observer.disconnect();view.removeEventListener('resize',reflow);view.visualViewport?.removeEventListener('resize',reflow);handle.removeEventListener('pointerdown',down);handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);handle.removeEventListener('lostpointercapture',cancel);handle.removeEventListener('keydown',keyboard);Object.assign(overlay.style,initial)}
 }
}
