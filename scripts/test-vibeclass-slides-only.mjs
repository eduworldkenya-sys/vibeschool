import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
const classroom=readFileSync('components/live-classroom/LiveClassroom.tsx','utf8')
const start=classroom.indexOf('if(launchOnly&&instantEntry&&teacher&&!classId&&immersive&&room&&!scheduledBooking)')
const end=classroom.indexOf('if(immersive&&room){',start)
const focused=classroom.slice(start,end)
test('standalone routes share the launch-only canonical classroom',()=>{
 for(const path of ['app/onlineteacherv1/page.tsx','app/onlineteacherv1/live/page.tsx'])assert.match(readFileSync(path,'utf8'),/instantEntry launchOnly/)
 assert.ok(start>0&&end>start)
})
test('focused workspace retains the canonical room, slide and session actions without other teaching panels',()=>{
 for(const name of ['VibeClassRoom','EditableSlideCanvas','LiveCurrentSlideEditor','presentSlide(slideIndex)','syncCurrentSlide','LiveVoice compact simple','onAdmission','onResume'])assert.ok(focused.includes(name),name)
 assert.match(focused,/allowActivities=\{false\}/)
 for(const name of ['ExecutiveCommandPalette','TeachingLibrary','openContent(','studioReturn','setCommandOpen','LiveResourcePicker'])assert.ok(!focused.includes(name),name)
})
test('viewport layout reserves remaining space for slides',()=>{
 const css=readFileSync('components/live-classroom/LiveClassroom.module.css','utf8')
 const room=readFileSync('components/live-classroom/VibeClassRoom.module.css','utf8')
 assert.match(css,/\.vibeSlides\{[^}]*height:100%[^}]*overflow:hidden/)
 assert.match(css,/\.vibeSlideGrid\{flex:1;min-height:0/)
 assert.match(room,/\.room\{height:100dvh/)
})

test('whiteboard is the only additional teaching workspace and uses canonical board state and sharing',()=>{
 for(const name of ['Whiteboard workspace','ObjectBoard','changeBoard','switchBoardPage','publishBoard','undoBoard','redoBoard'])assert.ok(focused.includes(name),name)
 assert.deepEqual([...focused.matchAll(/chooseMode\('([^']+)'\)/g)].map(match=>match[1]),['board','board'])
 const room=readFileSync('components/live-classroom/VibeClassRoom.tsx','utf8')
 assert.ok(room.includes("onOpenWorkspace('board')"))
 assert.ok(room.includes("onOpenWorkspace('slides')"))
 assert.match(focused,/!online\|\|room\.status!=='active'\|\|!board\.trim\(\)/)
 const css=readFileSync('components/live-classroom/LiveClassroom.module.css','utf8')
 assert.match(css,/\.objectBoard\[data-floating-tools\]>\.board\{[^}]*max-height:none/)
})
