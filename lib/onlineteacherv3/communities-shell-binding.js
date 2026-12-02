// Canonical Communities API only. Never restore community data from hub-v3.
const vcCommunityEndpoint='/api/onlineteacherv3/communities';
const vcUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
let vcOwner='',vcEpoch=0,vcList=null,vcDetail=null,vcListError='',vcDetailError='',vcListPending=false,vcDetailPending='',vcBusy=false,vcFilter='',vcDraftId=null,vcPostId=null,vcPostBody='';
function vcAccount(){
 const id=user?.id===window.__v3Account?.id&&vcUuid(user?.id)?user.id:'';
 if(id!==vcOwner){vcOwner=id;vcEpoch++;vcList=null;vcDetail=null;vcListError='';vcDetailError='';vcListPending=false;vcDetailPending='';vcBusy=false;vcDraftId=null;vcPostId=null;vcPostBody='';vcFilter=''}
 return id
}
function vcError(e){return e?.message||'Communities temporarily unavailable.'}
async function vcCall(action,data={},write=false){
 const id=vcAccount(),epoch=vcEpoch;
 if(!id)throw Error('Sign in to use Communities.');
 const options={credentials:'same-origin',cache:'no-store'};
 let url=vcCommunityEndpoint;
 if(write){options.method='POST';options.headers={'Content-Type':'application/json'};options.body=JSON.stringify({action,expectedId:id,data})}
 else url+='?'+new URLSearchParams({action,...data});
 const response=await fetch(url,options);
 if(vcAccount()!==id||vcEpoch!==epoch)throw Error('Account changed. Refresh to continue.');
 if(response.status===401||response.status===403)throw Object.assign(Error(response.status===401?'Sign in again to continue.':'Communities is unavailable for this account or you do not have permission.'),{status:response.status});
 const json=await response.json();
 if(!response.ok||!json.ok)throw Error(json.message||'Communities temporarily unavailable.');
 return json.result
}
function vcIsViewing(){return route==='communities'||route==='market'&&zoneTab==='Communities'}
function vcPaint(){if(vcIsViewing()&&!D.open)renderProduct()}
function vcState(message,retry){return '<div class="p-card" role="status"><p>'+E(message)+'</p>'+(retry?B('Retry',null,retry):'')+'</div>'}
function vcSignedOut(){return '<div class="p-card"><p>Sign in to discover Communities. Adult eligibility is required.</p>'+B('Sign in',null,'go:auth','primary')+'</div>'}
async function vcLoadList(){
 if(!vcAccount()||vcListPending)return;
 const epoch=vcEpoch;vcListPending=true;vcListError='';
 try{const result=await vcCall('list');if(epoch===vcEpoch)vcList=Array.isArray(result)?result:[]}
 catch(e){if(epoch===vcEpoch){vcList=null;vcListError=vcError(e)}}
 finally{if(epoch===vcEpoch){vcListPending=false;vcPaint()}}
}
async function vcLoadDetail(id){
 if(!vcAccount()||!vcUuid(id)||vcDetailPending===id)return;
 const epoch=vcEpoch;vcDetailPending=id;vcDetailError='';vcDetail=null;
 try{
  const group=await vcCall('get',{communityId:id});
  if(!group||group.id!==id)throw Error('Community unavailable.');
  const joined=group.status==='joined',admin=joined&&['owner','moderator'].includes(group.role);
  const [discussions,members,reports]=await Promise.all([
   joined?vcCall('discussions',{communityId:id}):[],
   admin?vcCall('members',{communityId:id}):[],
   admin?vcCall('reports',{communityId:id}):[]
  ]);
  if(epoch===vcEpoch&&communityId===id)vcDetail={group,discussions,members,reports}
 }catch(e){if(epoch===vcEpoch&&communityId===id)vcDetailError=vcError(e)}
 finally{if(epoch===vcEpoch&&vcDetailPending===id){vcDetailPending='';vcPaint()}}
}
function vcCard(g){
 return '<article class="p-card hub-tile"><div class="hub-groupcover">'+I('users')+'<span>'+E(g.visibility==='private'?'Private':'Public')+'</span></div><h3>'+E(g.name)+'</h3><p class="hub-clamp">'+E(g.description)+'</p><div class="p-actions">'+(g.status==='joined'?badge(g.role==='owner'?'Owner':g.role==='moderator'?'Moderator':'Joined'):g.status==='invited'?badge('Invited'):'')+B('Open','right','vc-open:'+g.id,'primary')+'</div></article>'
}
function vcListView(){
 const id=vcAccount();
 let content;
 if(!id)content=vcSignedOut();
 else if(vcListError)content=vcState(vcListError,'vc-retry');
 else if(!vcList){if(!vcListPending)void vcLoadList();content=vcState('Loading communities…')}
 else {
  const filter=vcFilter.trim().toLowerCase();
  const groups=vcList.filter(g=>vcUuid(g.id)&&(!filter||[g.name,g.description].some(v=>String(v||'').toLowerCase().includes(filter))));
  content='<div class="p-form"><label>Search communities<input id="vcQuery" maxlength="100" value="'+E(vcFilter)+'"></label><div class="p-actions">'+B('Search','search','vc-search')+B('Clear',null,'vc-clear')+B('Refresh',null,'vc-retry')+'</div></div>'+(groups.length?hubGrid(groups.map(vcCard)):vcState(filter?'No matching communities.':'No communities available.'));
 }
 return '<div class="p-wrap pro-zone">'+title('VibeZone','')+zoneTabs('Communities')+content+'</div>'
}
function vcDetailView(){
 const back=B('Communities','back','vc-back');
 if(!vcAccount())return '<div class="p-wrap">'+title('Communities','',back)+vcSignedOut()+'</div>';
 if(!vcUuid(communityId))return '<div class="p-wrap">'+title('Communities','',back)+vcState('Community unavailable.')+'</div>';
 if(vcDetailError)return '<div class="p-wrap">'+title('Communities','',back)+vcState(vcDetailError,'vc-detail-retry')+'</div>';
 if(!vcDetail||vcDetail.group.id!==communityId){if(vcDetailPending!==communityId)void vcLoadDetail(communityId);return '<div class="p-wrap">'+title('Communities','',back)+vcState('Loading community…')+'</div>'}
 const {group:g,discussions,members,reports}=vcDetail,joined=g.status==='joined',owner=joined&&g.role==='owner',admin=owner||joined&&g.role==='moderator';
 const actions=(owner?B('Edit','edit','vc-edit'):joined?B('Leave community','users','vc-leave'):g.status==='invited'||g.visibility==='public'?B(g.status==='invited'?'Accept invitation':'Join community','plus','vc-join','primary'):'')+(admin?B('Invite','plus','vc-invite'):'')+B('Refresh',null,'vc-detail-retry');
 const posts=discussions.map(d=>'<article class="p-card"><small>'+E(d.author_id===vcOwner?'You':'Community member')+' · '+E(new Date(d.created_at).toLocaleString())+'</small><p class="hub-prewrap">'+E(d.body)+'</p>'+(d.hidden?badge('Hidden'):'')+'<div class="p-actions">'+(!d.hidden&&d.author_id!==vcOwner?B('Report',null,'vc-report:'+d.id):'')+(admin?B(d.hidden?'Restore':'Hide',null,'vc-moderate:'+d.id+':'+String(!d.hidden)):'')+'</div></article>').join('');
 const directory=admin?section('Members','',members.map(m=>'<article class="p-card"><strong>'+E(m.user_id===vcOwner?'You':m.user_id)+'</strong><p>'+E(m.role)+' · '+E(m.status)+'</p><div class="p-actions">'+(owner&&m.status==='joined'&&m.role!=='owner'?B(m.role==='moderator'?'Make member':'Make moderator',null,'vc-role:'+m.user_id+':'+(m.role==='moderator'?'member':'moderator')):'')+(m.role!=='owner'&&m.status!=='banned'&&(owner||m.role==='member')?B('Ban',null,'vc-ban:'+m.user_id,'danger'):'')+(owner&&m.status==='banned'?B('Unban',null,'vc-unban:'+m.user_id):'')+'</div></article>').join('')||vcState('No members available.'))+section('Reports','',reports.map(r=>'<div class="p-card"><p>'+E(r.reason)+'</p><small>Discussion '+E(r.discussion_id)+'</small>'+B('Hide discussion',null,'vc-moderate:'+r.discussion_id+':true')+'</div>').join('')||vcState('No reports.')):'';
 const discussion=joined?section('Community discussion','',(posts||vcState('No discussions yet.'))+'<div class="p-card p-form"><label>Share an idea<textarea id="vcPost" maxlength="4000">'+E(vcPostBody)+'</textarea></label>'+B('Post','send','vc-post','primary')+'</div>'):vcState('Join this community to participate in discussions.');
 return '<div class="p-wrap">'+title(g.name,'',back)+'<section class="p-card hub-community"><div class="hub-groupcover">'+I('users')+'<h2>'+E(g.name)+'</h2></div><p class="hub-prewrap">'+E(g.description)+'</p>'+badge(g.visibility)+' '+(joined?badge(g.role):g.status==='invited'?badge('Invited'):'')+'<div class="p-actions">'+actions+'</div></section>'+discussion+directory+'</div>'
}
function vcForm(g){
 if(!g)vcDraftId=crypto.randomUUID();
 dialog(g?'Edit community':'Create community','<div class="p-form"><label>Name<input id="vcName" maxlength="100" value="'+E(g?.name||'')+'"></label><label>About<textarea id="vcAbout" maxlength="2000">'+E(g?.description||'')+'</textarea></label><label>Visibility<select id="vcVisibility"><option value="public" '+(g?.visibility==='public'?'selected':'')+'>Public</option><option value="private" '+(g?.visibility!=='public'?'selected':'')+'>Private · invitation only</option></select></label>'+B(g?'Save':'Create community','plus',g?'vc-save-edit':'vc-save-create','primary')+'</div>')
}
async function vcMutate(action,data,after){
 if(vcBusy||!vcAccount())return;
 const epoch=vcEpoch;vcBusy=true;
 try{await vcCall(action,data,true);if(epoch!==vcEpoch)return;if(D.open)D.close();vcList=null;vcListError='';vcDetail=null;vcDetailError='';after?.();if(vcIsViewing())renderProduct();toast('Saved')}
 catch(e){if(epoch===vcEpoch)toast(vcError(e))}
 finally{if(epoch===vcEpoch)vcBusy=false}
}
async function vcInvite(){
 const id=communityId,epoch=vcEpoch;
 dialog('Invite accepted contacts',vcState('Loading contacts…'));
 try{const rows=await vcCall('candidates',{communityId:id});
 if(epoch!==vcEpoch||communityId!==id||!D.open)return;
 dialog('Invite accepted contacts','<div class="p-form">'+(rows.length?rows.filter(x=>vcUuid(x.id)).map(x=>'<div class="p-card"><strong>'+E(x.name)+'</strong><p>'+E(x.handle||'')+'</p>'+B('Invite','plus','vc-send-invite:'+x.id,'primary')+'</div>').join(''):vcState('No accepted VibeChat contacts available.'))+'</div>')
 }catch(e){if(epoch===vcEpoch&&communityId===id&&D.open)dialog('Invite accepted contacts',vcState(vcError(e),'vc-invite'))}
}
const vcOldZone=hubZone,vcOldAction=hubAction;
hubZone=function(){return zoneTab==='Communities'?vcListView():vcOldZone()};
hubCommunities=vcDetailView;
hubAction=function(cmd,val){
 if(cmd==='hub-new-community'){if(vcAccount())vcForm();else go('auth');return true}
 if(cmd==='hub-community'){cmd='vc-open'}
 if(cmd==='hub-communities-back'){cmd='vc-back'}
 // Block all prototype-only community mutations, including stale controls.
 if(['hub-community-save','hub-join','hub-community-schedule'].includes(cmd)||route==='communities'&&cmd==='hub-comment'||cmd==='hub-share'&&val.startsWith('groups:'))return true;
 if(!cmd.startsWith('vc-'))return vcOldAction(cmd,val);
 if(!vcAccount()){go('auth');return true}
 const [id,arg]=val.split(':'),g=vcDetail?.group,base={communityId};
 switch(cmd){
 case 'vc-search':vcFilter=$('vcQuery')?.value||'';renderProduct();break;
 case 'vc-clear':vcFilter='';renderProduct();break;
 case 'vc-retry':vcList=null;vcListError='';renderProduct();break;
 case 'vc-open':if(vcUuid(id)){communityId=id;vcDetail=null;vcDetailError='';vcPostId=null;vcPostBody='';go('communities')}break;
 case 'vc-back':communityId=null;vcDetail=null;vcDetailError='';vcPostId=null;vcPostBody='';go('communities');break;
 case 'vc-detail-retry':vcDetail=null;vcDetailError='';renderProduct();break;
 case 'vc-edit':if(g?.role==='owner')vcForm(g);break;
 case 'vc-save-create':case 'vc-save-edit':{
  const name=$('vcName')?.value.trim(),description=$('vcAbout')?.value||'',visibility=$('vcVisibility')?.value;
  if(!name||!['public','private'].includes(visibility)){toast('Enter a name and visibility.');break}
  const create=cmd==='vc-save-create',target=create?vcDraftId:communityId;
  if(vcUuid(target))void vcMutate(create?'create':'update',{communityId:target,name,description,visibility},()=>{vcDraftId=null;communityId=target;go('communities')});break}
 case 'vc-join':void vcMutate('join',base);break;
 case 'vc-leave':void vcMutate('leave',base,()=>{communityId=null;go('communities')});break;
 case 'vc-post':{
  const body=$('vcPost')?.value.trim();if(!body){toast('Write a message first.');break}
  if(!vcPostId||vcPostBody!==body)vcPostId=crypto.randomUUID();vcPostBody=body;
  void vcMutate('post',{...base,discussionId:vcPostId,body},()=>{vcPostId=null;vcPostBody=''});break}
 case 'vc-invite':void vcInvite();break;
 case 'vc-send-invite':if(vcUuid(id))void vcMutate('invite',{...base,userId:id});break;
 case 'vc-role':if(vcUuid(id))void vcMutate('set_role',{...base,userId:id,role:arg});break;
 case 'vc-ban':case 'vc-unban':if(vcUuid(id))void vcMutate(cmd.slice(3),{...base,userId:id});break;
 case 'vc-report':if(vcUuid(id))dialog('Report discussion','<div class="p-form"><label>Reason<select id="vcReason"><option value="unsafe">Unsafe</option><option value="harassment">Harassment</option><option value="spam">Spam</option><option value="personal_information">Personal information</option><option value="other">Other</option></select></label>'+B('Report',null,'vc-submit-report:'+id,'primary')+'</div>');break;
 case 'vc-submit-report':if(vcUuid(id))void vcMutate('report',{...base,discussionId:id,reason:$('vcReason')?.value});break;
 case 'vc-moderate':if(vcUuid(id))void vcMutate('moderate',{...base,discussionId:id,hidden:arg==='true'});break;
 }
 return true
};
