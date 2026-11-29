import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {emptyDrafts,readDraft,writeDraft} from '../components/vibechat/useVibeChatDrafts.ts'
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('drafts are account and conversation scoped, including group and direct rooms',()=>{
  let state=emptyDrafts('a')
  state=writeDraft(state,'a','vc:1','direct')
  state=writeDraft(state,'a','group:1','group')
  assert.equal(readDraft(state,'a','vc:1'),'direct')
  assert.equal(readDraft(state,'a','group:1'),'group')
  assert.equal(readDraft(state,'b','vc:1'),'')
  assert.equal(readDraft(state,'','vc:1'),'')
  state=writeDraft(state,'b','vc:1','new')
  assert.equal(readDraft(state,'a','group:1'),'')
  assert.equal(readDraft(state,'b','vc:1'),'new')
  state=writeDraft(state,'b','vc:1','')
  assert.equal(readDraft(state,'b','vc:1'),'')
})
test('both existing surfaces share one composer and do not clear drafts on conversation selection',()=>{
  const direct=read('components/vibechat/VibeChat.tsx')
  const groups=read('components/vibechat/VibeChatGroups.tsx')
  const composer=read('components/vibechat/VibeChatComposer.tsx')
  assert.match(direct,/<VibeChatComposer/)
  assert.match(groups,/<VibeChatComposer/)
  assert.match(direct,/drafts=useVibeChatDrafts\(uid\)/)
  assert.match(direct,/drafts=\{drafts\}/)
  assert.doesNotMatch(direct,/setActive\(chat.key\);setBody/)
  assert.match(groups,/drafts.read\(draftKey\)/)
  assert.doesNotMatch(groups,/setPageBusy\(false\);setBody/)
  assert.match(composer,/nativeEvent.isComposing/)
  assert.match(composer,/event.shiftKey/)
  assert.match(composer,/requestSubmit\(\)/)
})

test('existing direct and group messages reuse the canonical bubble without changing message actions',()=>{
 const direct=read('components/vibechat/VibeChat.tsx')
 const groups=read('components/vibechat/VibeChatGroups.tsx')
 const bubble=read('components/vibechat/VibeChatMessageBubble.tsx')
 const css=read('components/vibechat/VibeChat.module.css')
 for(const surface of [direct,groups]){
  assert.match(surface,/<VibeChatMessageBubble key=/)
  assert.doesNotMatch(surface,/className=\{styles\.bubble/)
  assert.match(surface,/outbox.retry/)
 }
 assert.match(bubble,/mine\?'outgoing':'incoming'/)
 assert.match(css,/--vc-outgoing:#dbeafe/)
 assert.match(css,/--vc-outgoing:#1e3a5f/)
 assert.match(css,/max-width:min\(78%,550px\)/)
})

test('live common and private chat share the canonical presentation but preserve existing server gates',()=>{
 const common=read('components/live-classroom/LiveClassChat.tsx')
 const direct=read('components/live-classroom/LivePrivateChat.tsx')
 const composer=read('components/vibechat/VibeChatComposer.tsx')
 const roomCss=read('components/live-classroom/VibeClassRoom.module.css')
 for(const surface of [common,direct]){
   assert.match(surface,/<VibeChatComposer/)
   assert.match(surface,/<VibeChatMessageBubble/)
   assert.match(surface,/status!=='active'/)
 }
 assert.match(common,/maxLength=\{500\}/)
 assert.match(direct,/maxLength=\{1000\}/)
 assert.match(composer,/maxLength=\{maxLength\}/)
 for(const action of ['chat_hide','chat_report','chat_toggle'])assert.ok(common.includes("command('"+action+"'"))
 for(const action of ['dm_read','dm_typing'])assert.ok(direct.includes("command('"+action+"'"))
 const queue=read('components/vibechat/useVibeChatOutbox.ts')
 for(const surface of [common,direct])assert.match(surface,/useLiveChatOutbox/)
 assert.match(queue,/command\(kind==='group'\?'chat_send':'dm_send'/)
 assert.match(queue,/requestId:item\.id,queueOwner:item\.owner/)
 assert.match(roomCss,/\.popup\[data-panel=chat\]\{width:min\(360px/)
 assert.match(roomCss,/overflow:hidden;display:flex;flex-direction:column/)
})

test('live class group read acknowledgement uses canonical IDs and focused visible state',()=>{
 const common=read('components/live-classroom/LiveClassChat.tsx')
 assert.match(common,/m.canonical===true&&!m.hidden/)
 assert.match(common,/document.visibilityState!=='visible'\|\|!document.hasFocus\(\)/)
 assert.match(common,/rpc\('vibechat_group_ack',\{p_room:conversation.id,p_message:latest.id\}\)/)
 assert.match(common,/acknowledged.current===key/)
})
