import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
const classroom=readFileSync('components/live-classroom/LiveClassroom.tsx','utf8')
const start=classroom.indexOf('if(launchOnly&&instantEntry&&teacher&&!classId&&immersive&&room&&!scheduledBooking)')
const end=classroom.indexOf('if(immersive&&room){',start)
const focused=classroom.slice(start,end)
test('standalone routes share the launch-only canonical classroom',()=>{
 assert.match(readFileSync('app/onlineteacherv1/page.tsx','utf8'),/instantEntry launchOnly/)
 assert.match(readFileSync('app/onlineteacherv1/live/page.tsx','utf8'),/from '..\/page'/)
 assert.ok(start>0&&end>start)
})
test('focused workspace retains the canonical room, slide and session actions without other teaching panels',()=>{
 for(const name of ['VibeClassRoom','VibeCanvasSlide','LiveCurrentSlideEditor labTools','presentSlide(slideIndex)','syncCurrentSlide','LiveVoice onVoicePanel','onAdmission','onResume','resourceOverlay','LiveContentDrawer compact'])assert.ok(focused.includes(name),name)
 assert.ok(!focused.includes('<EditableSlideCanvas'))
 assert.ok(focused.includes('<ObjectBoard labTools'))
 const dock=readFileSync('components/live-classroom/VibeCanvasDock.tsx','utf8')
 for(const name of ['Select','Draw','Text','Shapes','Instruments','Media'])assert.ok(dock.includes("'"+name+"'"),name)
 for(const name of ['ExecutiveCommandPalette','TeachingLibrary','openContent(','studioReturn','setCommandOpen','LiveResourcePicker'])assert.ok(!focused.includes(name),name)
})
test('viewport layout reserves remaining space for slides',()=>{
 const css=readFileSync('components/live-classroom/LiveClassroom.module.css','utf8')
 const room=readFileSync('components/live-classroom/VibeClassRoom.module.css','utf8')
 assert.match(css,/\.vibeSlides\{[^}]*height:100%[^}]*overflow:hidden/)
 assert.match(css,/\.vibeSlideGrid\{flex:1;min-height:0/)
 assert.match(room,/\.room\{height:100dvh/)
})

test('whiteboard uses canonical board state and sharing; resources are an overlay',()=>{
 for(const name of ['Whiteboard workspace','ObjectBoard','changeBoard','switchBoardPage','publishBoard','undoBoard','redoBoard'])assert.ok(focused.includes(name),name)
 assert.deepEqual([...focused.matchAll(/chooseMode\('([^']+)'\)/g)].map(match=>match[1]),['board'])
 const room=readFileSync('components/live-classroom/VibeClassRoom.tsx','utf8')
 assert.ok(room.includes("onOpenWorkspace('board')"))
 assert.ok(room.includes("onOpenWorkspace('slides')"))
 assert.match(focused,/!online\|\|room\.status!=='active'\|\|!board\.trim\(\)/)
 const css=readFileSync('components/live-classroom/LiveClassroom.module.css','utf8')
 assert.match(css,/\.objectBoard\[data-floating-tools\]>\.board\{[^}]*max-height:none/)
})

test('Teaching Studio entry and live shell use real actions, not prototype simulations',()=>{
 const launch=readFileSync('components/live-classroom/VibeClassLaunch.tsx','utf8')
 const shell=readFileSync('components/live-classroom/VibeClassRoom.tsx','utf8')
 const css=readFileSync('components/live-classroom/VibeClassRoom.module.css','utf8')
 assert.match(launch,/Open private studio/)
 assert.match(launch,/onGoLive\(preparedTitle\|\|''\)/)
 assert.match(launch,/onGoLive\(sessionTitle\.trim\(\)\)/)
 assert.match(launch,/\/onlineteacherv1\/join/)
 assert.match(shell,/label="Open slides workspace"[^\n]*onOpenWorkspace\('slides'\)/)
 assert.match(shell,/label="Open whiteboard workspace"[^\n]*onOpenWorkspace\('board'\)/)
 assert.match(shell,/Nothing is being presented/)
 assert.match(css,/--studio-bg:#f1f4f8/)
 assert.match(css,/\.dockWrap,\.dockWrap\[data-docked=true\]\{width:100%/)
})
