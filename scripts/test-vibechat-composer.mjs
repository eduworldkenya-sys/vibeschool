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
