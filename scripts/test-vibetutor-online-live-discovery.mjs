import assert from 'node:assert/strict'
import {onlineLiveRooms,onlineLiveRoomHref,matchesOnlineLiveRoom} from '../components/vibetutor/OnlineLiveDiscovery.ts'
const id='00000000-0000-4000-8000-000000000001'
const valid={id,title:'Arbitrary creator topic',mode:'open',status:'active',own:false,canJoin:true,teacherName:'Host',waitingStatus:'pending'}
assert.deepEqual(onlineLiveRooms([valid,{...valid},null,{...valid,id:'bad'}]),[{id,title:valid.title,teacherName:'Host',waitingStatus:'pending'}])
for(const override of [{mode:'school'},{mode:'tuition'},{mode:'homeschool'},{status:'paused'},{status:'ended'},{own:true},{canJoin:false},{canJoin:undefined},{own:undefined},{title:''}])assert.deepEqual(onlineLiveRooms([{...valid,...override}]),[])
assert.deepEqual(onlineLiveRooms([{...valid,teacherName:undefined,waitingStatus:'unknown'}]),[{id,title:valid.title,teacherName:null,waitingStatus:null}])
assert.throws(()=>onlineLiveRooms(null))
assert.throws(()=>onlineLiveRoomHref('https://example.com'))
assert.equal(onlineLiveRoomHref(id),'/onlineteacherv3/join?room='+id)
console.log('PASS: public classroom discovery scope and canonical join path')

const [room]=onlineLiveRooms([valid])
assert.equal(matchesOnlineLiveRoom(room,'creator HOST'),true)
assert.equal(matchesOnlineLiveRoom(room,'  '),true)
assert.equal(matchesOnlineLiveRoom(room,'missing topic'),false)
assert.equal(matchesOnlineLiveRoom({...room,teacherName:null},'host'),false)
