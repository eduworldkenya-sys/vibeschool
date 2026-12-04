// Viewport-only geometry. Never changes a saved slide, object or board.
export function workspaceContentRatio(layout) {
 return layout==='portrait'?3/4:layout==='board'?320/220:16/9
}
export function fitWorkspaceFrame(layout,width,height) {
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null
 const ratio=workspaceContentRatio(layout)
 const w=Math.min(width,height*ratio)
 return {width:w,height:w/ratio}
}
export function workspaceVisibleSize(host,viewport) {
 const width=host.clientWidth,height=host.clientHeight
 if(!viewport)return {width,height}
 const r=host.getBoundingClientRect()
 const x=r.left+host.clientLeft,y=r.top+host.clientTop
 return {width:Math.max(0,Math.min(x+width,viewport.offsetLeft+viewport.width)-Math.max(x,viewport.offsetLeft)),height:Math.max(0,Math.min(y+height,viewport.offsetTop+viewport.height)-Math.max(y,viewport.offsetTop))}
}
