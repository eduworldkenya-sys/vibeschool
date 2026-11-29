import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
const classroom=readFileSync('components/live-classroom/LiveClassroom.tsx','utf8')
const start=classroom.indexOf('if(immersive&&room&&launchOnly&&teacher)')
const end=classroom.indexOf('if(immersive&&room){',start)
const focused=classroom.slice(start,end)
test('standalone routes share the launch-only canonical classroom',()=>{
 for(const path of ['app/onlineteacherv1/page.tsx','app/onlineteacherv1/live/page.tsx']){
  assert.match(readFileSync(path,'utf8'),/instantEntry launchOnly/)
 }
 assert.ok(start>0&&end>start)
})
test('focused workspace retains canonical slide and session actions without other teaching panels',()=>{
 for(const name of ['EditableSlideCanvas','LiveCurrentSlideEditor','presentSlide(slideIndex)','syncCurrentSlide','LiveVoice','ExecutiveDialog','createPortal(stage,document.body)'])assert.ok(focused.includes(name),name)
 assert.match(focused,/allowActivities=\{false\}/)
 for(const name of ['ExecutiveCommandPalette','TeachingLibrary','openContent(','chooseMode(','studioReturn','setCommandOpen','LiveResourcePicker'])assert.ok(!focused.includes(name),name)
})
test('viewport layout reserves remaining space for the canvas',()=>{
 const css=readFileSync('components/live-classroom/LiveClassroom.module.css','utf8')
 assert.match(css,/\.slidesOnly\{[^}]*height:100dvh[^}]*overflow:hidden/)
 assert.match(css,/\.slidesOnlyGrid\{flex:1;min-height:0/)
})
