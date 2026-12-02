// Isolated reference fixture. Not a production security boundary or renderer.
const catalog = Object.freeze([
  Object.freeze({id:'plant.leaf',version:1,name:'Leaf',tags:Object.freeze(['plant','leaf']),parts:Object.freeze([]),license:'CC0-1.0'}),
  Object.freeze({id:'plant.root',version:1,name:'Root',tags:Object.freeze(['plant','root']),parts:Object.freeze([]),license:'CC0-1.0'}),
  Object.freeze({id:'plant.whole',version:1,name:'Whole plant',tags:Object.freeze(['plant','biology','root','leaf']),parts:Object.freeze(['plant.leaf@1','plant.root@1']),license:'CC0-1.0'})
]);
const find=(ref)=>catalog.find(a=>`${a.id}@${a.version}`===ref);
export function search(query){if(typeof query!=='string'||!query.trim())return [];const q=query.trim().toLowerCase();return catalog.filter(a=>[a.name,...a.tags].some(t=>t.toLowerCase().includes(q)));}
export function instantiate(ref){const a=find(ref);if(!a)throw Error('unknown version');for(const p of a.parts)if(!find(p))throw Error('missing dependency');return Object.freeze({ref,revision:0,focus:'whole'});}
export function apply(state,command,role){if(role!=='teacher'&&role!=='learner-private')throw Error('unauthorized');if(!command||Object.keys(command).sort().join(',')!=='action,expectedRevision,value')throw Error('invalid command fields');if(command.expectedRevision!==state.revision)throw Error('stale revision');if(command.action!=='focus')throw Error('unsupported action');const a=find(state.ref);if(!a||!['whole',...a.parts].includes(command.value))throw Error('invalid target');return Object.freeze({...state,revision:state.revision+1,focus:command.value});}
export function projection(state){const asset=find(state.ref);if(!asset)throw Error('unknown asset');return {name:asset.name,focus:state.focus,revision:state.revision,parts:asset.parts.map(p=>({id:p,name:find(p).name,visible:state.focus==='whole'||state.focus===p}))};}
