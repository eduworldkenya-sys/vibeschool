import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
const src=readFileSync(new URL('../components/live-classroom/LiveTeachingLibrary.tsx',import.meta.url),'utf8')
const css=readFileSync(new URL('../components/live-classroom/VibeStudioPro.module.css',import.meta.url),'utf8')
test('online-only fixed viewport uses the existing draft and canonical canvas',()=>{
 assert.match(src,/if\(onClose&&vibeStudio&&edit&&slide\)/)
 const view=src.slice(src.indexOf('if(onClose&&vibeStudio&&edit&&slide)'),src.indexOf('return <div className={styles.teachingLibrary}>'))
 for(const value of ['VibeCanvasSlide','AssessmentEditor','PrivateSlideFields','StudioFilePreview','SlidePrintPreview','save(true)','setStudioMinutes','setSlideActivity','TeachingToolsLibrary','attachFile(file)','studioZoomRequest','canUseVibeCanvas'])assert.ok(view.includes(value),value)
 assert.match(css,/height:100dvh;min-height:0;overflow:hidden/)
 assert.match(css,/grid-template-columns:175px minmax\(0,1fr\) 285px/)
 assert.match(css,/@media\(max-width:760px\)/)
 assert.doesNotMatch(view,/localStorage|dangerouslySetInnerHTML|materials_save/)
})
