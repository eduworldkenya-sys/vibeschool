// Personal workspace reads and writes stay on the authenticated profile identity.
const v3WorkspaceOwnerId=()=>window.__v3Account?.id===user?.id?window.__v3Account.id:'';
const v3WorkspaceTabs=[['saved','Saved publications'],['reading','Reading progress'],['activity','Activity & history'],['resources','Resource library'],['notifications','Notifications'],['preferences','Preferences']];
let v3WorkspaceOwner='',v3WorkspaceTab='saved',v3WorkspaceStates=Object.create(null);
function v3WorkspaceState(section){
 const owner=v3WorkspaceOwnerId();
 if(owner!==v3WorkspaceOwner){v3WorkspaceOwner=owner;v3WorkspaceStates=Object.create(null)}
 return v3WorkspaceStates[section]||(v3WorkspaceStates[section]={status:'idle',items:[],preferences:null,error:'',seq:0});
}
function v3WorkspaceRender(){if(['workspace','saved','history','notifications','settings'].includes(route))renderProduct()}
function v3WorkspaceLoad(section,force=false){
 const state=v3WorkspaceState(section),owner=v3WorkspaceOwnerId();
 if(!owner){state.status='unauthorized';state.items=[];state.preferences=null;state.error='Sign in to use your Personal Workspace.';v3WorkspaceRender();return}
 if(!force&&state.status!=='idle')return;
 const seq=++state.seq;state.status='loading';state.error='';
 void (async()=>{
  try{
   const response=await fetch('/api/onlineteacherv3/workspace?section='+encodeURIComponent(section),{credentials:'same-origin',cache:'no-store'});
   if(owner!==v3WorkspaceOwnerId()||seq!==state.seq)return;
   if(response.status===401||response.status===403){state.status='unauthorized';state.items=[];state.preferences=null}
   else if(!response.ok)throw Error('Personal Workspace is temporarily unavailable.');
   else{
    const data=await response.json();if(!data||data.ok!==true||data.section!==section)throw Error('Personal Workspace is temporarily unavailable.');
    if(section==='preferences')state.preferences=data.preferences;
    else if(Array.isArray(data.items))state.items=data.items;else throw Error('Personal Workspace is temporarily unavailable.');
    state.status='ready';
   }
  }catch(error){if(owner===v3WorkspaceOwnerId()&&seq===state.seq){state.status='error';state.items=[];state.preferences=null;state.error=error?.message||'Personal Workspace is temporarily unavailable.'}}
  if(owner===v3WorkspaceOwnerId()&&seq===state.seq)v3WorkspaceRender();
 })();
}
function v3WorkspaceError(state,section){
 if(state.status==='loading'||state.status==='idle')return '<div class="p-card" role="status" aria-live="polite">Loading your '+E(section)+'…</div>';
 if(state.status==='unauthorized')return '<div class="p-card" role="status"><p>Sign in to use your Personal Workspace.</p>'+B('Sign in','user','go:auth','primary')+'</div>';
 if(state.status==='error')return '<div class="p-card" role="alert"><p>'+E(state.error||'Personal Workspace is temporarily unavailable.')+'</p>'+B('Retry','refresh','workspace-retry:'+section)+'</div>';
 return '';
}
function v3WorkspaceHref(publication){
 const id=publication?.publication_id||publication?.id;
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return '';
 return publication?.format==='vibetextbook'?'/read/textbook/'+encodeURIComponent(id):'/global/read/publication/'+encodeURIComponent(id);
}
function v3WorkspaceRows(section,items){
 if(section==='saved')return '<div class="p-grid">'+(items.map(item=>'<article class="p-card hub-tile"><h3>'+E(item.title||'Saved publication')+'</h3><p class="p-muted">'+E([item.cbc_grade,item.cbc_subject].filter(Boolean).join(' · ')||'Publication')+'</p><small>Saved '+E(item.saved_at?new Date(item.saved_at).toLocaleDateString():'')+'</small><div class="p-actions">'+(v3WorkspaceHref(item)?B('Open','right','workspace-open:'+v3WorkspaceHref(item),'primary'):'')+B('Remove','trash','workspace-remove-save:'+item.publication_id)+'</div></article>').join('')||'<div class="p-card">No saved publications yet. Save a publication from VibeZone to keep it here.</div>')+'</div>';
 if(section==='reading')return '<div class="p-grid">'+(items.map(item=>'<article class="p-card hub-tile"><h3>'+E(item.title||'VibeTextbook')+'</h3><p class="p-muted">'+E([item.cbc_grade,item.cbc_subject,item.current_chapter_title].filter(Boolean).join(' · '))+'</p><div class="p-row"><strong>'+E(item.progress_percent||0)+'% read</strong><span>'+E(item.completed?'Completed':'In progress')+'</span></div><small>Last read '+E(item.last_read_at?new Date(item.last_read_at).toLocaleDateString():'')+'</small><div class="p-actions">'+B('Continue reading','book','workspace-open:/read/textbook/'+encodeURIComponent(item.publication_id),'primary')+'</div></article>').join('')||'<div class="p-card">Your reading progress will appear after you read a VibeTextbook.</div>')+'</div>';
 if(section==='activity')return '<div class="p-card">'+(items.map(item=>'<div class="p-row"><span class="p-initial">'+I('book')+'</span><div><strong>'+E(item.publication?.title||'Reading activity')+'</strong><small>'+E(item.chapter?.title||'Chapter')+' · '+E(item.max_progress_percent||0)+'% · '+E(Math.max(0,Math.round((item.active_seconds||0)/60)))+' min</small></div><small>'+E(item.last_active_at?new Date(item.last_active_at).toLocaleString():'')+'</small>'+(v3WorkspaceHref({publication_id:item.publication_id,format:item.publication?.format})?B('Review','right','workspace-open:'+v3WorkspaceHref({publication_id:item.publication_id,format:item.publication?.format})):'')+'</div>').join('')||'<div class="p-row">No reading activity has been recorded yet.</div>')+'</div>';
 if(section==='resources')return '<div class="p-grid">'+(items.map(item=>'<article class="p-card hub-tile"><h3>'+E(item.title||'Untitled resource')+'</h3><p class="p-muted">'+E([item.grade,item.subject].filter(Boolean).join(' · ')||item.source_type||'Personal resource')+'</p><small>'+E(item.status||'Available')+' · Updated '+E(item.updated_at?new Date(item.updated_at).toLocaleDateString():'')+'</small>'+(item.publication_id&&v3WorkspaceHref({publication_id:item.publication_id,format:item.format})?'<div class="p-actions">'+B('Open','right','workspace-open:'+v3WorkspaceHref({publication_id:item.publication_id,format:item.format}),'primary')+'</div>':'')+'</article>').join('')||'<div class="p-card">No personal resources are in your library yet.</div>')+'</div>';
 if(section==='notifications')return '<div class="p-card">'+(items.map(item=>'<div class="p-row"><span class="p-initial">'+I('bell')+'</span><div><strong>'+E(item.title||'Update')+'</strong><small>'+E(item.body||item.type||'')+' · '+E(item.created_at?new Date(item.created_at).toLocaleString():'')+'</small></div>'+(!item.is_read?B('Mark read','check','workspace-mark-read:'+item.id):'<span class="p-status">Read</span>')+'</div>').join('')||'<div class="p-row">No account notifications.</div>')+'</div>';
 return '';
}
function v3WorkspacePreferences(state){
 const pref=state.preferences||{theme:'light',language:'en',notificationsEnabled:true};
 return '<div class="p-card p-form" style="max-width:650px"><label>Appearance<select id="v3WorkspaceTheme"><option value="light" '+(pref.theme==='light'?'selected':'')+'>Light</option><option value="dark" '+(pref.theme==='dark'?'selected':'')+'>Dark</option></select></label><label>Language preference<select id="v3WorkspaceLanguage"><option value="en" '+(pref.language==='en'?'selected':'')+'>English</option><option value="sw" '+(pref.language==='sw'?'selected':'')+'>Kiswahili</option></select></label><label class="hub-check"><input id="v3WorkspaceNotifications" type="checkbox" '+(pref.notificationsEnabled?'checked':'')+'> Keep account notifications enabled</label><div class="p-actions">'+B('Save preferences','save','workspace-save-preferences','primary')+'</div><p class="p-muted">Preferences are saved to your VibeSchool account.</p></div>';
}
function v3WorkspacePage(section){
 v3WorkspaceTab=section;const state=v3WorkspaceState(section);v3WorkspaceLoad(section);
 const tabs=v3WorkspaceTabs.map(([key,label])=>B(label,null,'workspace-tab:'+key,key===section?'selected':'')).join('');
 const body=section==='preferences'?(state.status==='ready'?v3WorkspacePreferences(state):v3WorkspaceError(state,'preferences')):(v3WorkspaceError(state,section)||v3WorkspaceRows(section,state.items));
 const actions=section==='notifications'&&state.status==='ready'&&state.items.some(item=>!item.is_read)?B('Mark all read','check','workspace-mark-all-read'):'';
 return '<div class="p-wrap">'+title('Personal Workspace','Your saved publications, learning activity, resources and account settings.',actions)+'<nav class="p-chips" aria-label="Personal Workspace">'+tabs+'</nav><section aria-live="polite">'+body+'</section></div>';
}
const v3WorkspaceBasePage=page;
page=function(){
 if(route==='workspace')return v3WorkspacePage(v3WorkspaceTab);
 if(route==='saved')return v3WorkspacePage('saved');
 if(route==='history')return v3WorkspacePage('activity');
 if(route==='notifications')return v3WorkspacePage('notifications');
 if(route==='settings')return v3WorkspacePage('preferences');
 return v3WorkspaceBasePage();
};
const v3WorkspaceBaseRender=renderProduct;
renderProduct=function(){
 v3WorkspaceBaseRender();
 const bottom=P.querySelector('.pro-navbottom');
 if(bottom&&!bottom.querySelector('[data-do="go:workspace"]')){
  const button=document.createElement('button');button.type='button';button.dataset.do='go:workspace';button.innerHTML=I('user')+'<span>Personal Workspace</span>';bottom.prepend(button);
 }
 const bell=P.querySelector('.p-header [data-do="go:notifications"]');
 if(bell)for(const node of [...bell.childNodes])if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim())node.remove();
};
const v3WorkspaceBaseHome=hubHome;
hubHome=function(){
 const html=v3WorkspaceBaseHome();
 return html.replace(/(<div class="pro-shortcuts">[\s\S]*?)(<\/div>)/,(_all,inside,close)=>inside+B('Personal Workspace','user','go:workspace')+close);
};
const v3WorkspaceBaseMarkup=v3DiscoveryMarkup;
v3DiscoveryMarkup=function(key){
 const html=v3WorkspaceBaseMarkup(key);
 if(!['feed','minis','following'].includes(key))return html;
 return html.replace(/(<button\b(?=[^>]*data-do="hub-discovery:open:(mini|ebook|guide|article|video):([0-9a-f]{8}-[0-9a-f-]{27,})")[^>]*>[\s\S]*?<\/button>)/gi,(_all,button,_kind,id)=>button+B('Save','bookmark','workspace-save-publication:'+id));
};
async function v3WorkspacePost(action,payload={}){
 const owner=v3WorkspaceOwnerId();if(!owner){toast('Sign in to use your Personal Workspace.');return false}
 try{
  const response=await fetch('/api/onlineteacherv3/workspace',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,expectedId:owner,...payload})});
  if(owner!==v3WorkspaceOwnerId())throw Error('Account changed. Refresh to continue.');
  const data=await response.json();if(!response.ok||!data?.ok)throw Error(data?.message||'Personal Workspace is temporarily unavailable.');return true;
 }catch(error){toast(error?.message||'Personal Workspace is temporarily unavailable.');return false}
}
const v3WorkspaceBaseAction=hubAction;
hubAction=function(cmd,val){
 if(cmd==='workspace-tab'&&v3WorkspaceTabs.some(([key])=>key===val)){v3WorkspaceTab=val;route='workspace';renderProduct();return true}
 if(cmd==='workspace-retry'){v3WorkspaceLoad(val,true);return true}
 if(cmd==='workspace-open'){if(typeof val==='string'&&val.startsWith('/')&&!val.startsWith('//'))location.assign(val);return true}
 if(cmd==='workspace-save-publication'){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val))return true;
  void v3WorkspacePost('save_publication',{publicationId:val,saved:true}).then(ok=>{if(ok){toast('Publication saved to your library.');v3WorkspaceLoad('saved',true)}});return true;
 }
 if(cmd==='workspace-remove-save'){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val))return true;
  void v3WorkspacePost('save_publication',{publicationId:val,saved:false}).then(ok=>{if(ok){toast('Publication removed.');v3WorkspaceLoad('saved',true)}});return true;
 }
 if(cmd==='workspace-mark-read'){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val))return true;
  void v3WorkspacePost('mark_notification_read',{notificationId:val}).then(ok=>{if(ok)v3WorkspaceLoad('notifications',true)});return true;
 }
 if(cmd==='workspace-mark-all-read'){
  void v3WorkspacePost('mark_notifications_read').then(ok=>{if(ok)v3WorkspaceLoad('notifications',true)});return true;
 }
 if(cmd==='workspace-save-preferences'){
  const preferences={theme:$('v3WorkspaceTheme')?.value,language:$('v3WorkspaceLanguage')?.value,notificationsEnabled:Boolean($('v3WorkspaceNotifications')?.checked)};
  void v3WorkspacePost('preferences',{preferences}).then(ok=>{if(ok){const state=v3WorkspaceState('preferences');state.preferences=preferences;state.status='ready';prefs={...prefs,theme:preferences.theme,language:preferences.language==='sw'?'Kiswahili':'English',notifications:preferences.notificationsEnabled};applyTheme();toast('Preferences saved to your VibeSchool account.');renderProduct()}});return true;
 }
 if(cmd==='hub-discovery'){
  const [action,...parts]=val.split(':');
  if(action==='save'){const publicationId=parts.at(-1);return hubAction('workspace-save-publication',publicationId)}
 }
 return v3WorkspaceBaseAction(cmd,val);
};
