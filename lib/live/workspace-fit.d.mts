export type WorkspaceLayout='wide'|'portrait'|'board'
export function workspaceContentRatio(layout:WorkspaceLayout):number
export function fitWorkspaceFrame(layout:WorkspaceLayout,width:number,height:number):{width:number;height:number}|null
export function workspaceVisibleSize(host:HTMLElement,viewport:VisualViewport|null):{width:number;height:number}
