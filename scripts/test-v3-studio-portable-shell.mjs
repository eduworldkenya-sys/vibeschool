import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync,existsSync} from 'node:fs'
import vm from 'node:vm'
const repoSource=new URL('../lib/onlineteacherv3/studio-portable-shell.js',import.meta.url)
const source=readFileSync(existsSync(repoSource)?repoSource:new URL('./studio-portable-shell.js',import.meta.url),'utf8')
class Element {
 constructor(){this.children=[];this.isConnected=true;this.value='';this.textContent='';this.disabled=false;this.checked=false}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
}
function harness({save=true,importResult,exportResult}={}){
 let fields={},calls=[],installed=[],downloads=[],toasts=[]
 const deck={format:'vibeschool-slides',version:1,title:'Imported',slides:[{title:'A',body:'Content',notes:'Private'}]}
 const c=vm.createContext({P:{hidden:true},view:'draft',studioMode:'prepare',v3MaterialReady:true,v3MaterialEpoch:1,v3MaterialId:'old',v3MaterialRevision:5,v3MaterialSaved:'old',v3MaterialFault:false,surface:'slides',window:{__v3Account:{id:'owner'}},crypto:{randomUUID:()=> 'new-id'},TextEncoder,Blob,
  toast:m=>toasts.push(m),modal:(_title,markup)=>{fields=Object.fromEntries([...markup.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));if(fields.v3PortableInstall)fields.v3PortableInstall.disabled=true},$:id=>fields[id],document:{createElement:()=>new Element()},newSlide:()=>{},esc:s=>s,v3TextForMaterial:s=>s,
  v3MaterialToDecks:m=>({presentation:{title:m.title,slides:m.slides},boards:{slides:[]}}),v3MaterialProjection:(p)=>p,v3DraftPayload:()=>({title:'Current',slides:deck.slides}),v3SaveMaterial:async flag=>{calls.push(['save',flag]);return save},v3LiveCall:async(action,payload)=>{calls.push([action,payload]);return action==='portable_export'?(exportResult?await exportResult():{json:'{"slides":[]}'}):importResult?await importResult():deck},v3InstallDecks:next=>installed.push(next),v3RecoveryWrite:()=>calls.push(['recovery']),closeModal:()=>{for(const el of Object.values(fields))el.isConnected=false},downloadBlob:(blob,name)=>downloads.push({blob,name}),switchSurface:()=>{}})
 vm.runInContext(source,c)
 return {c,fields:()=>fields,calls,installed,downloads,toasts,deck}
}
test('invalid JSON is reported without API, save or installation',async()=>{
 const h=harness();h.c.v3PortableImportModal();const f=h.fields();f.v3PortableText.value='not json';await f.v3PortableValidate.onclick();assert.match(f.v3PortableStatus.textContent,/Invalid JSON/);assert.equal(f.v3PortableInstall.disabled,true);assert.equal(h.calls.length,0);assert.equal(h.installed.length,0)
})
test('validation previews without mutation, then imports a new material after saving the existing one',async()=>{
 const h=harness();h.c.v3PortableImportModal();const f=h.fields();f.v3PortableText.value=JSON.stringify(h.deck);await f.v3PortableValidate.onclick();assert.equal(h.installed.length,0);assert.equal(f.v3PortableInstall.disabled,false);assert.match(f.v3PortableStatus.textContent,/validated/);await f.v3PortableInstall.onclick();assert.equal(h.installed.length,1);assert.equal(h.c.v3MaterialId,'new-id');assert.deepEqual(h.calls.map(a=>a[0]),['portable_import','save','recovery','save'])
})
test('failure saving current lesson leaves its material ID and deck intact',async()=>{
 const h=harness({save:false});h.c.v3PortableImportModal();const f=h.fields();f.v3PortableText.value=JSON.stringify(h.deck);await f.v3PortableValidate.onclick();await f.v3PortableInstall.onclick();assert.equal(h.c.v3MaterialId,'old');assert.equal(h.installed.length,0);assert.match(f.v3PortableStatus.textContent,/could not be saved/)
})
test('input changes invalidate an outstanding validation result',async()=>{
 let resolve;const result=new Promise(r=>resolve=r);const h=harness({importResult:()=>result});h.c.v3PortableImportModal();const f=h.fields();f.v3PortableText.value=JSON.stringify(h.deck);const pending=f.v3PortableValidate.onclick();f.v3PortableText.value='changed';f.v3PortableText.oninput();resolve(h.deck);await pending;assert.equal(f.v3PortableInstall.disabled,true);assert.equal(h.installed.length,0)
})
test('export requires explicit private notes opt-in and downloads server-validated JSON',async()=>{
 const h=harness();h.c.v3PortableExportModal();const f=h.fields();await f.v3PortableExport.onclick();assert.equal(h.calls[0][1].includeNotes,false);assert.equal(h.downloads.length,1);f.v3PortableNotes.checked=true;await f.v3PortableExport.onclick();assert.equal(h.calls[1][1].includeNotes,true)
})

test('account change during validation prevents importing previous account data',async()=>{
 let resolve;const h=harness({importResult:()=>new Promise(r=>resolve=r)});h.c.v3PortableImportModal();const f=h.fields();f.v3PortableText.value=JSON.stringify(h.deck);const pending=f.v3PortableValidate.onclick();h.c.window.__v3Account.id='other';resolve(h.deck);await pending;assert.equal(f.v3PortableInstall.disabled,true);assert.match(f.v3PortableStatus.textContent,/account changed/);assert.equal(h.installed.length,0)
})
test('material change after preview prevents replacing the new active lesson',async()=>{
 const h=harness();h.c.v3PortableImportModal();const f=h.fields();f.v3PortableText.value=JSON.stringify(h.deck);await f.v3PortableValidate.onclick();h.c.v3MaterialId='other-material';await f.v3PortableInstall.onclick();assert.equal(h.installed.length,0);assert.equal(h.calls.length,1);assert.match(f.v3PortableStatus.textContent,/account changed/)
})
test('private export response is discarded after account change',async()=>{
 let resolve;const h=harness({exportResult:()=>new Promise(r=>resolve=r)});h.c.v3PortableExportModal();const f=h.fields();f.v3PortableNotes.checked=true;const pending=f.v3PortableExport.onclick();h.c.window.__v3Account.id='other';resolve({json:'private'});await pending;assert.equal(h.downloads.length,0);assert.match(f.v3PortableExportStatus.textContent,/Export cancelled/)
})
