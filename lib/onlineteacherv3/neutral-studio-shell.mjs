import {createHash} from 'node:crypto'

// Reviewed structural/style bytes of the single original Studio source.
// Deliberate template/style changes must update these in the same reviewed PR.
const START='<body><div class="app" id="app">'
const END='<div class="menu" id="menu"'
const FRAGMENT_SHA='116d24438a96384e68e245e7bb8f5f0dc169a0f8223e1c626a26f4e5b61edc20'
const STYLE_SHA='13eb075288102f5c95d1aa06639f0d0a4fec4bbfe4de3f1f821454c833956849'
const NEUTRAL_SHA='c02e0787ce7b186c40b7b6ff693ac9d96ad0da78626dd3d27aff087061f8b32e'
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex')
const SLOTS=Object.freeze({
 app:'#app',work:'#work',rail:'.rail',center:'.center',stage:'#stage',
 right:'.right',header:'.top',title:'.title-edit',status:'#modeChip',
 clock:'#sessionClock',nav:'#nav',thumbs:'#thumbs',tools:'#tools',
 program:'#programStage',railHead:'.railhead',rightHead:'.righthead',
 inspector:'#inspector',stageFoot:'.stagefoot',footer:'#bottom'
})
const invalid=()=>new Error('Unreviewed Studio shell contract.')
function splitSource(source){
 if(typeof source!=='string'||source.split(START).length!==2||source.split(END).length!==2)throw invalid()
 const start=source.indexOf(START),end=source.indexOf(END,start)
 const style=source.match(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/i)
 if(end<start||!style||style.index>=start)throw invalid()
 const fragment=source.slice(start+6,end).trim(),css=style[1]
 if(sha(fragment)!==FRAGMENT_SHA||sha(css)!==STYLE_SHA)throw invalid()
 // CSS is reviewed and byte-pinned, not arbitrary HTML or remote CSS.
 // '>' is a legitimate child combinator in the approved stylesheet.
 if(/<|\\|url\s*\(|expression\s*\(|@(?!media\b)/i.test(css))throw invalid()
 return {fragment,css}
}
// This is a deliberately restricted parser of the exact hash-pinned original
// fragment, not a general untrusted-HTML sanitizer. Never parse the full page.
function parse(fragment){
 const root={tag:'',children:[]},stack=[root]
 let cursor=0
 for(const match of fragment.matchAll(/<\/?([a-z][a-z0-9-]*)(?:\s[^<>]*?)?>/gi)){
  if(match.index>cursor)stack.at(-1).children.push(fragment.slice(cursor,match.index))
  const raw=match[0],tag=match[1]
  if(raw.startsWith('</')){
   if(stack.length<2||stack.at(-1).tag!==tag||raw!=='</'+tag+'>')throw invalid()
   stack.pop()
  }else{
   const node={tag,raw,children:[],id:raw.match(/\sid="([^"]+)"/)?.[1],
    classes:(raw.match(/\sclass="([^"]+)"/)?.[1]||'').split(' ')}
   stack.at(-1).children.push(node)
   if(!['input','br','hr','img','meta','link'].includes(tag))stack.push(node)
  }
  cursor=match.index+raw.length
 }
 if(cursor!==fragment.length||stack.length!==1||root.children.length!==1||typeof root.children[0]==='string')throw invalid()
 return root.children[0]
}
function slotsFor(root){
 const nodes=[]
 function walk(node){if(typeof node==='string')return;nodes.push(node);node.children.forEach(walk)}
 walk(root)
 const slots={}
 for(const [key,selector] of Object.entries(SLOTS)){
  const hits=nodes.filter(node=>selector[0]==='#'?node.id===selector.slice(1):node.classes.includes(selector.slice(1)))
  if(hits.length!==1)throw invalid()
  slots[key]=hits[0]
 }
 if(slots.app!==root)throw invalid()
 return slots
}
export function extractNeutralStudioShell(source){
 const {fragment,css}=splitSource(source),root=parse(fragment),slots=slotsFor(root)
 const retained=new Set(Object.values(slots))
 const branches=new Set(['app','work','rail','center','stage','right','header'].map(key=>slots[key]))
 function emit(node){
  if(!retained.has(node)||!/^<(?:div|header|nav|main|aside|section|span|footer)(?:\s(?:class|id)="[A-Za-z0-9_ -]+"|\shidden)*>$/.test(node.raw))throw invalid()
  let content=branches.has(node)?node.children.filter(child=>typeof child!=='string'&&retained.has(child)).map(emit).join(''):''
  if(node===slots.header){
   const brand=node.children.find(child=>typeof child!=='string'&&child.classes.includes('brand'))
   const sep=node.children.find(child=>typeof child!=='string'&&child.classes.includes('sep'))
   const logo=brand?.children[0]
   if(brand?.raw!=='<div class="brand">'||brand.children.length!==2||logo?.raw!=='<span class="logo">'||
      logo.children.length!==0||brand.children[1]!=='VibeStudio'||sep?.raw!=='<span class="sep">'||sep.children.length!==0)throw invalid()
   content=brand.raw+logo.raw+'</span>'+brand.children[1]+'</div>'+sep.raw+'</span>'+content
  }
  return node.raw+content+'</'+node.tag+'>'
 }
 const html=emit(root)
 slotsFor(parse(html))
 if(sha(html)!==NEUTRAL_SHA)throw invalid()
 return {version:1,html,css,fragmentSha256:FRAGMENT_SHA,styleSha256:STYLE_SHA,htmlSha256:NEUTRAL_SHA}
}

// Transport contract stays free of identity, cookies, account bootstrap,
// room state, private drafts and authenticated creator bindings.
export function neutralStudioShellPayload(readSource){
 const headers={
  'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'private, no-store, max-age=0',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"
 }
 try{return {status:200,headers,body:JSON.stringify(extractNeutralStudioShell(readSource()))}}
 catch{return {status:503,headers,body:JSON.stringify({error:'Studio layout unavailable.'})}}
}
