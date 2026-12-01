import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
const out=mkdtempSync(join(tmpdir(),'vibe-intel-'))
try{
 const modules=['engine','adaptive','closedLoop','learningAdapter','liveFeedback','followup','profile','loadPolicy','validation','index']
 const sources=modules.map(n=>'lib/vibe-intelligence/'+n+'.ts')
 const tsc=requireTsc()
 execFileSync(process.execPath,[tsc,'--strict','--target','es5','--lib','esnext,dom','--downlevelIteration','--skipLibCheck','--noEmit',...sources],{stdio:'inherit'})
 execFileSync(process.execPath,[tsc,'--strict','--target','es2022','--module','commonjs','--skipLibCheck','--outDir',out,...sources],{stdio:'inherit'})
 const require=createRequire(import.meta.url)
 const e=require(join(out,'engine.js')),a=require(join(out,'adaptive.js')),c=require(join(out,'closedLoop.js')),p=require(join(out,'profile.js')),f=require(join(out,'followup.js')),v=require(join(out,'validation.js')),l=require(join(out,'loadPolicy.js')),live=require(join(out,'liveFeedback.js'))
 const now=Date.parse('2026-12-01T00:00:00Z'),date=new Date(now).toISOString()
 const profile={...e.defaults,enabled:true,interests:[{topic:'mathematics',weight:10,updatedAt:date}],evidence:[],decisions:[],toolUsage:[]}
 assert.deepEqual(e.normalizeTopics([' Mathematics ','mathematics','Photographie!','Kiswahili']),['mathematics','photographie','kiswahili'])
 assert.deepEqual(e.matchedTopics('mathematics and private query',profile),['mathematics'])
 assert.deepEqual(e.matchedTopics('mathematics',e.defaults),[])
 const rooms=[{id:'a',title:'Cooking'},{id:'b',title:'Mathematics'},{id:'c',title:'Mathematics advanced',waitingStatus:'denied'}]
 assert.deepEqual(e.rank(rooms,'',profile,now).map(r=>r.id),['b','a','c'])
 assert.deepEqual(e.rank(rooms,'Cooking',profile,now).map(r=>r.id),['a'])
 const evidence=Array.from({length:4},(_,i)=>({id:'q'+i,skill:'fractions',correct:false,difficulty:2,observedAt:now-1000}))
 assert.equal(a.assessSkill('fractions',evidence,now).next,'review')
 assert.equal(a.assessSkill('fractions',Array(10).fill(evidence[0]),now).next,'check')
 const candidate={id:'00000000-0000-4000-8000-000000000001',title:'Review',skill:'fractions',level:1}
 assert.equal(f.followupResources({...profile,evidence},[candidate],now).length,1)
 assert.deepEqual(f.followupResources({...profile,evidence,enabled:false},[candidate],now),[])
 assert.deepEqual(f.followupResources({...profile,evidence},[{...candidate,level:3}],now),[])
 assert.equal(c.learnedTool('mixed',[{tool:'whiteboard',count:6,at:now}],now),'whiteboard')
 assert.equal(c.learnedTool('slides',[{tool:'whiteboard',count:6,at:now}],now),'slides')
 const cohort=Array.from({length:6},(_,i)=>({studentId:String(i),answer:'B. Two',needsHelp:false,connection:'recent'}))
 const activity={id:'q',kind:'quiz',revealed:true,answerKey:'A. One',body:'Choose.\nA. One\nB. Two'}
 assert.equal(live.liveFeedback(cohort,activity,true,25000,()=> 'incorrect').kind,'revisit')
 assert.equal(live.liveFeedback(cohort,activity,false,25000,()=> 'incorrect'),null)
 assert.equal(p.parseProfile({...profile,enabled:false,evidence}).evidence.length,0)
 assert.equal(p.parseProfile({...profile,evidence:[{...evidence[0],correct:'yes'}]}),null)
 assert.equal(v.parseAction({action:'evidence',correct:true}),null)
 assert.equal(l.shouldLoadProfile('a','a',true,false,true),false)
 assert.equal(l.shouldLoadProfile('a','b',false,true,true),true)
 console.log('Online intelligence: TypeScript ES5 compatibility, ranking, mastery, resource adaptation, teaching feedback and account safeguards passed')
}finally{rmSync(out,{recursive:true,force:true})}
function requireTsc(){return createRequire(import.meta.url).resolve('typescript/bin/tsc')}
