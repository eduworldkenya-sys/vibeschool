import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {KINDS,publicationMarker,searchText} from '../lib/pro-publishing/contract.mjs';
import {classroomJoinHref} from '../lib/live/v3-join-route.mjs';

const binding=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-binding.js',import.meta.url),'utf8');
const shellHtml=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8');
const sourceLoader=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-source.ts',import.meta.url),'utf8');
const routeSource=readFileSync(new URL('../app/onlineteacherv3/route.ts',import.meta.url),'utf8');
const id='00000000-0000-4000-8000-000000000001';
function response(status,body){return {status,ok:status>=200&&status<300,json:async()=>body}}
function harness(fetcher=async()=>response(200,{ok:true,items:[]})){
 const h={timer:null,document:{visibilityState:'visible',addEventListener(){}},setInterval(fn,ms){assert.equal(ms,15000);h.timer=fn},user:{id},route:'market',zoneTab:'For you',query:'',urls:[],actions:[],renders:0,alerts:[],fetch:fetcher,doAction(action){h.actions.push(action)},
  location:{assign(href){h.urls.push(href)}},renderProduct(){h.renders++},toast(x){h.alerts.push(x)},
  E(x){return String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'¶»§q«^