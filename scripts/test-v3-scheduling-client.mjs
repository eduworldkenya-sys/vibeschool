import test from 'node:test'
import assert from 'node:assert/strict'
import {createSchedulingClient,normalizeSessionTime,localSessionTime,SchedulingError} from '../lib/onlineteacherv3/scheduling-client.mjs'
const id='00000000-0000-4000-8000-000000000001'
const response=(data,status=200)=>new Response(JSON.stringify(data),{status})
test('UTC normalization and invalid local dates',()=>{
  assert.equal(normalizeSessionTime('2027-01-01T09:00:00+03:00'),'2027-01-01T06:00:00.000Z')
  assert.throws(()=>normalizeSessionTime('2027-01-01T09:00'),SchedulingError)
  assert.throws(()=>localSessionTime('2027-02-30T09:00'),SchedulingError)
  assert.equal(localSessionTime('2027-01-01T09:00'),new Date('2027-01-01T09:00').toISOString())
})
test('real routes, anonymous/empty state and no caching',async()=>{
  const calls=[]
  const client=createSchedulingClient(async(url,opts)=>{
    calls.push([url,opts])
    return response(url.endsWith('/schedule')?{events:[],mine:[],rsvps:[],signedIn:false}:{bookings:[],signedIn:false})
  })
  assert.equal((await client.listSchedule()).signedIn,false)
  assert.deepEqual((await client.listAppointments()).bookings,[])
  assert.deepEqual(calls.map(c=>c[0]),['/api/onlineteacherv1/marketplace/schedule','/api/onlineteacherv1/marketplace/bookings'])
  assert.ok(calls.every(c=>c[1].cache==='no-store'&&c[1].credentials==='same-origin'))
})
test('503, unauthorized, malformed data and offline fail explicitly',async()=>{
  for(const status of [401,403,503]) await assert.rejects(createSchedulingClient(async()=>response({error:'Unavailable'},status)).listAppointments(),{status})
  await assert.rejects(createSchedulingClient(async()=>response({bookings:[]})).listAppointments(),{status:502})
  await assert.rejects(createSchedulingClient(async()=>{throw Error('offline')}).listSchedule(),{status:0})
})
test('create and request forward only allowlisted fields and normalized times',async()=>{
  const calls=[]
  const client=createSchedulingClient(async(url,opts)=>{
    calls.push([url,JSON.parse(opts.body)])
    return response({ok:true,result:{id}})
  })
  const starts_at=new Date(Date.now()+3600000).toISOString(),ends_at=new Date(Date.now()+7200000).toISOString()
  const input={title:' Lesson ',starts_at,ends_at,host_id:'forged',payment:true}
  assert.deepEqual(await client.updateSchedule({...input,action:'create'}),{id})
  assert.deepEqual(await client.updateAppointment({...input,id,action:'request'}),{id})
  assert.deepEqual(calls[0][1],{action:'create',title:'Lesson',description:'',starts_at,ends_at})
  assert.deepEqual(calls[1][1],{action:'request',id,title:'Lesson',starts_at,ends_at})
})
test('incomplete edits, unsupported actions, malformed identity and invalid duration never send',async()=>{
  const client=createSchedulingClient(async()=>{assert.fail('unexpected network call')})
  await assert.rejects(client.updateSchedule({action:'edit',id}),{status:400})
  await assert.rejects(client.updateSchedule({action:'pay',id}),{status:400})
  await assert.rejects(client.updateAppointment({action:'reschedule',id}),{status:400})
  await assert.rejects(client.updateAppointment({action:'accept',id:'fake'}),{status:400})
  await assert.rejects(client.updateSchedule({action:'create',title:'x',starts_at:'2020-01-01T10:00:00Z',ends_at:'2020-01-01T11:00:00Z'}),{status:400})
})
test('existing lifecycle commands and conflict errors are preserved',async()=>{
  const client=createSchedulingClient(async(_url,opts)=>{
    const body=JSON.parse(opts.body)
    assert.deepEqual(body,{action:body.action,id})
    return body.action==='cancel'?response({error:'Conflict'},409):response({ok:true,result:{id}})
  })
  for(const action of ['start','join_link','rsvp','unrsvp']) await client.updateSchedule({action,id})
  for(const action of ['accept','decline']) await client.updateAppointment({action,id})
  await assert.rejects(client.updateSchedule({action:'cancel',id}),{status:409})
  await assert.rejects(client.updateAppointment({action:'cancel',id}),{status:409})
})

test('session editing and rescheduling preserve explicit proposal versions',async()=>{
  const calls=[]
  const client=createSchedulingClient(async(url,opts)=>{
    calls.push(JSON.parse(opts.body))
    return response({ok:true,result:{id}})
  })
  const starts_at=new Date(Date.now()+3600000).toISOString(),ends_at=new Date(Date.now()+7200000).toISOString()
  await client.updateSchedule({action:'edit',id,title:'Updated',starts_at,ends_at})
  await client.updateAppointment({action:'reschedule',id,proposal_version:1,starts_at,ends_at})
  await client.updateAppointment({action:'accept',id,proposal_version:2})
  assert.deepEqual(calls[0],{action:'edit',id,title:'Updated',description:'',starts_at,ends_at})
  assert.deepEqual(calls[1],{action:'reschedule',id,proposal_version:1,starts_at,ends_at})
  assert.deepEqual(calls[2],{action:'accept',id,proposal_version:2})
})
