// VibeAds: one canonical persisted campaign authority. Never use prototype ads or local metrics.
;(()=>{
const root='/api/onlineteacherv3/ads',uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
adState={enabled:false,samples:false,campaigns:[],hidden:[],reports:[],cursor:0};
adOwnerDemo=false;
adTrack=function(){};
const state={owner:null,rows:[],reviewRows:[],feed:[],expires:0,pending:false,serial:0,saving:false};
function owner(){return user?.id||null}
function sync(){
 const current=owner();
 if(state.owner!==current){state.owner=current;state.rows=[];state.reviewRows=[];state.feed=[];state.expires=0;state.pending=false;state.saving=false;state.serial++}
 return current;
}
async function request(path='',body){
 const who=sync();if(!who)throw Error('Sign in first');
 const headers={'X-Vibe-Account':who};
 const options={credentials:'same-origin',headers};
 if(body!==undefined){options.method='POST';if(body instanceof FormData)options.body=body;else{headers['Content-Type']='application/json';options.body=JSON.stringify(body)}}
 const res=await fetch(root+path,options);
 let result;try{result=await res.json()}catch{throw Error('VibeAds unavailable')}
 if(who!==sync())throw Error('Account changed');
 if(!res.ok)throw Error(typeof result.error==='string'?result.error:'VibeAds unavailable');
 return result.data;
}
function valid(row){return row&&uuid.test(row.id)&&typeof row.title==='string'}
function details(row){
 if(!row)return null;
 let c=row.creative;
 if(typeof c==='string'){try{c=JSON.parse(c)}catch{return null}}
 if(!c||c.version!==1||c.permissionConfirmed!==true||typeof c.advertiser!=='string'||typeof c.body!=='string'||typeof c.cta!=='string'||typeof c.phone!=='string'||!/^[1-9][0-9]{7,14}$/.test(c.phone))return null;
 return c;
}
function image(row,scope){return '<img class="ad-upload" alt="Campaign image" data-v3-ad-image="'+E(row.id)+'" data-v3-ad-scope="'+scope+'">'}
function hydrate(container){
 for(const img of container.querySelectorAll('[data-v3-ad-image]')){
  if(img.dataset.requested)return;
  const id=img.dataset.v3AdImage,scope=img.dataset.v3AdScope,who=sync();
  if(!who||!uuid.test(id)||!['own','review','feed'].includes(scope))continue;
  img.dataset.requested='1';
  void (async()=>{
   try{
    const res=await fetch(root+'?view=image&scope='+scope+'&id='+encodeURIComponent(id),{credentials:'same-origin',headers:{'X-Vibe-Account':who}});
    if(!res.ok||res.headers.get('content-type')?.split(';')[0]!=='image/jpeg')return;
    const blob=await res.blob();
    if(who!==sync()||!img.isConnected||blob.size>3*1024*1024)return;
    const url=URL.createObjectURL(blob),cleanup=()=>URL.revokeObjectURL(url);
    img.addEventListener('load',cleanup,{once:true});img.addEventListener('error',cleanup,{once:true});img.src=url;
   }catch{/* No simulated media fallback. */}
  })();
 }
}
function card(row,scope){
 const c=scope==='feed'?row:details(row);
 if(!c)return '<p class="p-muted">This legacy campaign requires a valid image-backed creative.</p>';
 const live=scope==='feed';
 const contact=live&&/^[1-9][0-9]{7,14}$/.test(c.phone)?'<a class="ad-link" href="https://wa.me/'+E(c.phone)+'" target="_blank" rel="noopener noreferrer">'+E(c.cta)+'</a>':'<span class="p-muted">'+E(c.cta||'Contact')+'</span>';
 return '<article class="p-card pro-post ad-card"><div class="ad-head"><span class="ad-avatar">'+I('megaphone')+'</span><div><strong>'+E(c.advertiser)+'</strong><small>Advertisement'+(live?'':' · Preview')+'</small></div>'+(live?B('','more','ad-more:'+row.id,'icon'):'')+'</div><div class="ad-media">'+image(row,scope)+'</div><div class="ad-copy"><h3>'+E(row.title)+'</h3><p>'+E(c.body)+'</p>'+contact+'</div></article>';
}
function currentDialog(titleText,html){dialog(titleText,html);hydrate(D)}
function showError(e){toast(e instanceof Error?e.message:'VibeAds unavailable')}
async function loadManage(review=false){
 const who=sync();if(!who){guard('ad-manage:');return}
 const serial=++state.serial;
 currentDialog(review?'Campaign review':'My promotions','<p role="status">Loading campaigns…</p>');
 try{
  const data=await request(review?'?view=review':'');
  if(serial!==state.serial||who!==sync()||!D.open)return;
  const rows=Array.isArray(data)?data.filter(valid):[];
  if(review)state.reviewRows=rows;else state.rows=rows;
  let html='<div class="ad-dashboard"><div class="p-actions">'+(review?B('My campaigns','back','ad-manage'):B('New campaign','plus','ad-new','primary')+B('Review queue','settings','ad-owner'))+'</div><div class="ad-list">';
  html+=rows.map(r=>{
   const c=details(r),status=String(r.status||'unknown');
   let actions=B('Preview','eye',(review?'ad-review-preview:':'ad-preview:')+r.id);
   if(review)actions+=B('Review','check','ad-review-preview:'+r.id,'primary');
   else{
    if(r.pilot_request_id&&['draft','rejected','approved','paused'].includes(status))actions+=B('Edit','edit','ad-edit:'+r.id);
    if(r.pilot_request_id&&['draft','rejected'].includes(status))actions+=B('Submit','check','ad-submit-review:'+r.id,'primary');
    if(status==='approved')actions+=B('Pause','pause','ad-pause:'+r.id);
    if(status==='paused')actions+=B('Resume','play','ad-resume:'+r.id);
    if(status!=='cancelled')actions+=B('Cancel','close','ad-delete:'+r.id);
   }
   return '<div class="ad-listitem"><span class="ad-list-icon">'+I('megaphone')+'</span><div><strong>'+E(r.title)+'</strong><small>'+E(c?.advertiser||'Campaign')+' · '+E(status)+'</small></div><div class="ad-list-actions">'+actions+'</div></div>';
  }).join('')||'<p class="p-muted">No campaigns</p>';
  html+='</div><small class="p-muted">Free pilot · No payment or behavioural targeting. Only reviewed eligible campaigns can be delivered.</small></div>';
  currentDialog(review?'Campaign review':'My promotions',html);
 }catch(e){if(serial===state.serial&&who===sync()&&D.open)currentDialog(review?'Campaign review':'My promotions','<p>'+E(e.message||'Unavailable')+'</p>'+B('Retry','refresh',review?'ad-owner':'ad-manage')+B('Back','back','ad-manage'))}
}
function localDate(value){
 const date=new Date(value);return Number.isFinite(date.getTime())?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):'';
}
function form(row=null){
 if(!sync()){guard('ad-new:');return}
 state.serial++;
 const c=details(row),now=new Date(),end=new Date(now.getTime()+7*86400000);
 currentDialog(row?'Edit campaign':'New promotion','<div class="p-form ad-form">'
  +'<input type="hidden" id="v3AdRequest" value="'+E(row?'':crypto.randomUUID())+'">'
  +'<label>Advertiser<input id="v3AdName" maxlength="70" value="'+E(c?.advertiser||'')+'"></label>'
  +'<label>Headline<input id="v3AdTitle" maxlength="120" value="'+E(row?.title||'')+'"></label>'
  +'<label>Text<textarea id="v3AdBody" maxlength="500">'+E(c?.body||'')+'</textarea></label>'
  +'<label>WhatsApp number<input id="v3AdPhone" type="tel" placeholder="+254…" value="'+E(c?.phone?'+'+c.phone:'')+'"></label>'
  +'<label>Button<input id="v3AdCTA" maxlength="28" value="'+E(c?.cta||'Request a quotation')+'"></label>'
  +'<label>Image (JPEG, PNG or WebP up to 3 MB)<input id="v3AdMedia" type="file" accept="image/jpeg,image/png,image/webp"></label>'
  +(row&&c?'<small>Leave image blank to keep the existing creative.</small>'+image(row,'own'):'')
  +'<div class="ad-dates"><label>Start<input id="v3AdStart" type="datetime-local" value="'+E(localDate(row?.starts_at||now))+'"></label><label>End<input id="v3AdEnd" type="datetime-local" value="'+E(localDate(row?.ends_at||end))+'"></label></div>'
  +'<label class="ad-consent"><input type="checkbox" id="v3AdConsent"> I have permission to use the creative and contact number, and the claims are accurate.</label>'
  +'<div class="p-actions">'+B('Back','back','ad-manage')+B('Save draft','check','ad-submit:'+(row?.id||''),'primary')+'</div></div>');
}
async function save(id){
 if(state.saving)return;
 const who=sync(),v=key=>$(key)?.value.trim()||'';
 if(!who)return;
 const start=new Date(v('v3AdStart')),end=new Date(v('v3AdEnd')),file=$('v3AdMedia')?.files?.[0];
 if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start||!$('v3AdConsent')?.checked){toast('Confirm permission and choose valid dates.');return}
 const body={action:id?'edit':'create',id:id||undefined,requestId:id?undefined:v('v3AdRequest'),title:v('v3AdTitle'),advertiser:v('v3AdName'),body:v('v3AdBody'),phone:v('v3AdPhone'),cta:v('v3AdCTA'),startsAt:start.toISOString(),endsAt:end.toISOString(),permission:true};
 if(!body.title||!body.advertiser||!body.body||!body.phone||!body.cta||(!id&&!file)){toast('Complete all fields and select an image.');return}
 if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>3*1024*1024)){toast('Choose a JPEG, PNG or WebP image up to 3 MB.');return}
 const payload=new FormData();payload.append('campaign',JSON.stringify(body));if(file)payload.append('image',file);
 state.saving=true;
 try{await request('',payload);if(who===sync()){toast('Campaign draft saved');await loadManage(false)}}catch(e){if(who===sync())showError(e)}finally{if(who===sync())state.saving=false}
}
function preview(row,review){
 if(!row)return toast('Campaign unavailable');
 state.serial++;
 let html=card(row,review?'review':'own');
 if(review)html+='<div class="p-form"><label>Review note<textarea id="v3AdReviewNote" maxlength="1000" placeholder="Confirm accuracy, permission and suitability"></textarea></label><label class="ad-consent"><input type="checkbox" id="v3AdReviewConfirm"> I have reviewed this advertisement and its permission and accuracy.</label><div class="p-actions">'+B('Approve','check','ad-approve:'+row.id,'primary')+B('Reject','close','ad-reject:'+row.id,'danger')+'</div></div>';
 currentDialog('Campaign preview',html+B('Back','back',review?'ad-owner':'ad-manage'));
}
async function change(action,id,extra={},review=false){
 if(state.saving)return;
 const who=sync();if(!who||!uuid.test(id))return;
 state.saving=true;
 try{await request('',{action,id,...extra});if(who===sync()){state.expires=0;state.feed=[];toast(action==='submit'?'Submitted for review':'Campaign updated');await loadManage(review);renderProduct()}}catch(e){if(who===sync())showError(e)}finally{if(who===sync())state.saving=false}
}
async function hide(id,reason=null){
 const who=sync();if(!who||!uuid.test(id))return;
 try{await request('',{action:reason?'report':'hide',id,...(reason?{reason}:{})});if(who!==sync())return;state.feed=state.feed.filter(r=>r.id!==id);if(D.open)D.close();renderProduct();toast(reason?'Report received':'Advertisement hidden')}catch(e){if(who===sync())showError(e)}
}
adManage=function(review=false){void loadManage(review)};
adForm=function(row=null){form(row)};
adSubmit=function(id){return save(id)};
adAction=function(cmd,val){
 if(!cmd.startsWith('ad-'))return false;
 sync();
 const row=state.rows.find(x=>x.id===val),reviewRow=state.reviewRows.find(x=>x.id===val);
 switch(cmd){
  case'ad-manage':if(guard('ad-manage:'))void loadManage(false);break;
  case'ad-owner':if(guard('ad-owner:'))void loadManage(true);break;
  case'ad-new':if(guard('ad-new:'))form();break;
  case'ad-promote':toast('Use New campaign to create a real advertisement.');break;
  case'ad-edit':if(row)form(row);break;
  case'ad-submit':void save(val);break;
  case'ad-preview':preview(row,false);break;
  case'ad-review-preview':preview(reviewRow,true);break;
  case'ad-submit-review':void change('submit',val);break;
  case'ad-pause':void change('pause',val);break;
  case'ad-resume':void change('resume',val);break;
  case'ad-delete':if(row)currentDialog('Cancel campaign?',B('Cancel campaign','close','ad-confirm-delete:'+val,'danger')+B('Back','back','ad-manage'));break;
  case'ad-confirm-delete':void change('cancel',val);break;
  case'ad-approve':case'ad-reject':{
   const note=$('v3AdReviewNote')?.value.trim()||'';
   if(!reviewRow||!$('v3AdReviewConfirm')?.checked||note.length<3){toast('Confirm your review and enter a note.');break}
   void change('review',val,{confirm:true,decision:cmd==='ad-approve'?'approved':'rejected',note},true);break;
  }
  case'ad-more':if(state.feed.some(r=>r.id===val))currentDialog('Advertisement',B('Hide ad','close','ad-hide:'+val)+B('Report ad','flag','ad-report:'+val));break;
  case'ad-hide':void hide(val);break;
  case'ad-report':currentDialog('Report advertisement','<label>Reason<select id="v3AdReportReason"><option value="misleading">Misleading or inaccurate</option><option value="inappropriate">Inappropriate content</option><option value="unsafe">Unsafe or fraudulent</option><option value="other">Other</option></select></label>'+B('Report','flag','ad-report-save:'+val,'primary'));break;
  case'ad-report-save':void hide(val,$('v3AdReportReason')?.value||'other');break;
  default:toast('This prototype action is no longer available.');
 }
 return true;
};
function ensureFeed(){
 const who=sync();
 if(!who||offline||query||state.pending||state.expires>Date.now())return;
 state.pending=true;state.feed=[];state.expires=Date.now()+30000;
 void (async()=>{
  try{const rows=await request('?view=feed');if(who!==sync())return;state.feed=Array.isArray(rows)?rows.filter(r=>valid(r)&&typeof r.advertiser==='string'&&typeof r.body==='string'&&typeof r.cta==='string'&&typeof r.phone==='string'&&/^[1-9][0-9]{7,14}$/.test(r.phone)&&Date.parse(r.endsAt)>Date.now()):[]}
  catch{if(who===sync())state.feed=[]}
  finally{if(who===sync()){state.pending=false;if(route==='market'&&zoneTab==='For you'&&!query&&!offline)renderProduct()}}
 })();
}
const baseZone=hubZone;
hubZone=function(){
 const content=baseZone();
 if(zoneTab!=='For you'||!sync()||offline||query)return content;
 ensureFeed();
 const row=state.feed.find(r=>Date.parse(r.endsAt)>Date.now());
 return row&&content.endsWith('</div>')?content.slice(0,-6)+card(row,'feed')+'</div>':content;
};
const baseRender=renderProduct;
renderProduct=function(){sync();baseRender();hydrate(P)};
})();
