import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// Keep the shared approved HTML owned by its other integration missions.
// This source binding executes inside the existing hashed product IIFE.
export function bindV3CommunitiesShell(source: string): string {
  const anchor = "applyTheme();if(restoreSignInReturn())return;go('home');"
  const samples = /^const sampleGroups=\[.*\];$/m
  const legacy = "const allItems=(type)=>"
  if (source.split(anchor).length !== 2 || !samples.test(source) || source.split(legacy).length !== 2) throw Error('Unexpected Communities shell anchors')
  const binding = readFileSync(join(process.cwd(), 'lib/onlineteacherv3/communities-shell-binding.js'), 'utf8')
  if (/<\/script/i.test(binding)) throw Error('Invalid Communities shell binding')
  return source.replace(samples, 'const sampleGroups=[];')
    .replace(legacy, "const allItems=(type)=>type==='groups'?[]:")
    .replace(anchor, () => binding + '\n;\n' + anchor)
}
