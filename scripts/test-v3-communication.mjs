import test from 'node:test'
import assert from 'node:assert/strict'
import {runProChatCommand,ProChatError} from '../lib/vibechat/pro-bridge.mjs'
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const [a,b,c,room,school,group,op,msg]=[1,2,3,4,5,6,7,8].map(uid)
const fixtures=[
  {id:room,type:'direct',school_id:null,student_id:null,context_tag:'general',members:[a,b]},
  {id:school,type:'direct',school_id:uid(20),student_id:null,context_tag:'general',members:[a,b]},
  {id:group,type:'group',school_id:null,student_id:null,context_tag:'general',members:[a,b]}
]
function fixture(){
  const messages=new Map(), calls=[]
  return {calls,db(owner){
    return {from(table){
      assert.equal(table,'vc_threads')
      let result=fixtures.filter(r=>r.members.includes(owner))
      const q={select(){return q},is(k,v){result=result.filter(r=>r[k]===v);return q},eq(k,v){result=result.filter(r=>r[k]===v);return q},
        async in(k,v){return {data:result.filter(r=>v.includes(r[k])),error:null}}}
      return q
    },async rpc(name,p){
      calls.push({name,p,owner})
      let data
      switch(name){
        case 'vibechat_my_chat_peers':data=fixtures.filter(r=>r.type==='direct'&&r.members.includes(owner)).map(r=>({thread_id:r.id,handle:owner===a?'@peerb':'@peera',name:'Peer'}));break
        case 'vibechat_my_inbox_state':data=[{room_id:room,kind:'vc',unread:owner===b?messages.size:0}];break
        case 'vibechat_group_list':data=owner===c?[]:[{id:group,name:'Group'}];break
        case 'vibechat_search_handles':data=[{handle:'@peerb',display_name:'Peer B'}];break
        case 'vibechat_open_global_contact':return {data:null,error:{code:'PGRST202'}}
        case 'vibechat_message_page':case 'vibechat_group_messages':data=[...messages.values()].filter(m=>m.room===p.p_room).map(m=>({...m,mine:m.owner===owner}));break
        case 'vibechat_send_rich':case 'vibechat_group_send':
          assert.equal(p.p_owner,owner)
          if(!messages.has(p.p_operation)) messages.set(p.p_operation,{id:msg,room:p.p_room,owner,body:p.p_body})
          data=messages.get(p.p_operation).id;break
        case 'vibechat_pro_attachments':data=[];break
        case 'vibechat_ack_message':data=true;break
        default: throw Error('Unexpected RPC '+name)
      }
      return {data,error:null}
    }}
  }}
}
const command=(db,owner,action,fields={})=>runProChatCommand(db,owner,{expectedId:owner,action,...fields})
test('two identities: search, existing global open, send, recipient history and refresh, idempotent retry',async()=>{
  const f=fixture(), da=f.db(a), db=f.db(b)
  assert.equal((await command(da,a,'search',{query:'peerb'}))[0].handle,'@peerb')
  assert.deepEqual(await command(da,a,'open',{handle:'@peerb'}),{id:room,kind:'vc'})
  assert.equal(await command(da,a,'send',{room,operation:op,body:'Hello'}),msg)
  assert.equal(await command(da,a,'send',{room,operation:op,body:'Hello'}),msg)
  assert.equal((await command(db,b,'inbox')).find(x=>x.id===room).unread,1)
  const history=await command(f.db(b),b,'messages',{room})
  assert.equal(history.length,1);assert.equal(history[0].body,'Hello');assert.equal(history[0].mine,false)
  assert.equal(await command(db,b,'ack',{room,message:msg,read:true}),true)
})
test('school room, outsider and stale owner rejected before message RPC',async()=>{
  const f=fixture()
  await assert.rejects(command(f.db(a),a,'send',{room:school,operation:op,body:'no'}),e=>e instanceof ProChatError&&e.status===403)
  await assert.rejects(command(f.db(c),c,'messages',{room}),e=>e.status===403)
  await assert.rejects(runProChatCommand(f.db(a),a,{expectedId:b,action:'inbox'}),e=>e.status===403)
  assert.equal(f.calls.length,0)
})
test('new conversation fails closed rather than creating a school contact',async()=>{
  const f=fixture()
  await assert.rejects(command(f.db(a),a,'open',{handle:'unknown'}),e=>e.status===409)
  assert.ok(!f.calls.some(x=>x.name==='vibechat_open_or_request_contact'))
})
test('inbox only includes global rooms; invalid operations cannot send',async()=>{
  const f=fixture(), db=f.db(a)
  assert.deepEqual((await command(db,a,'inbox')).map(x=>x.id),[room,group])
  await assert.rejects(command(db,a,'send',{room,operation:'bad',body:'hello'}),e=>e.status===400)
  await assert.rejects(command(db,a,'messages',{room,before:'bad',beforeId:msg}),e=>e.status===400)
  assert.ok(!f.calls.some(x=>x.name==='vibechat_send_rich'))
})
test('group sends reuse canonical group authority',async()=>{
  const f=fixture()
  assert.equal(await command(f.db(a),a,'send',{room:group,operation:op,body:'group message'}),msg)
  assert.equal(f.calls.at(-1).name,'vibechat_group_send')
})
