import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runProChatCommand, ProChatError } from '../lib/vibechat/pro-bridge.mjs'

const owner = '00000000-0000-4000-8000-000000000001'
const peer = '00000000-0000-4000-8000-000000000002'
const direct = '00000000-0000-4000-8000-000000000003'
const group = '00000000-0000-4000-8000-000000000004'
const school = '00000000-0000-4000-8000-000000000005'
const other = '00000000-0000-4000-8000-000000000006'
const operation = '00000000-0000-4000-8000-000000000007'
const message = '00000000-0000-4000-8000-000000000008'
const fixture = [
  {id: direct, type:'direct', school_id:null, student_id:null, context_tag:'general'},
  {id: group, type:'group', school_id:null, student_id:null, context_tag:'general'},
  {id: school, type:'direct', school_id:peer, student_id:null, context_tag:'general'},
  {id: other, type:'group', school_id:null, student_id:null, context_tag:'live-online'}
]
function dbFixture(overrides = {}) {
  const calls = [], queries = []
  const responses = {
    vibechat_my_chat_peers:[{thread_id:direct,name:'Peer',handle:'@peer'},{thread_id:school,name:'School peer'}],
    vibechat_my_inbox_state:[{kind:'vc',room_id:direct,unread:2,preview:'hello'},{kind:'vc',room_id:school,unread:4}],
    vibechat_group_list:[{id:group,name:'Group',unread:3},{id:other,name:'Classroom'}],
    vibechat_message_page:[{id:message,body:'real content'}],
    vibechat_group_messages:[{id:mess¶»§q«^