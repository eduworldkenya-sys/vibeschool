import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'

// Next start on a full source checkout can conceal missing Vercel function
// assets. Verify the exact production output trace, not just source presence.
const manifest=resolve('.next/server/app/onlineteacherv3/route.js.nft.json')
const traced=new Set(JSON.parse(readFileSync(manifest,'utf8')).files.map(f=>resolve(dirname(manifest),f)))
const required=[
 'app/onlineteacherv3/VibeSchool-Pro-Universal.html',
 'lib/live/mesh-mic.mjs',
 'lib/live/v3-join-route.mjs',
 'lib/onlineteacherv3/creator-tools.mjs',
 'lib/onlineteacherv3/creator-shell-binding.js',
 'lib/onlineteacherv3/publishing-shell-binding.js',
 'lib/onlineteacherv3/studio-materials-model.mjs',
 'lib/onlineteacherv3/studio-materials-shell.js',
 'lib/onlineteacherv3/ads-shell-binding.js',
 'lib/onlineteacherv3/communities-shell-binding.js',
 'lib/onlineteacherv3/scheduling-client.mjs',
 'lib/onlineteacherv3/scheduling-shell-binding.js',
 'lib/onlineteacherv3/discovery-shell-binding.js',
 'lib/onlineteacherv3/personal-shell-binding.js',
]
for(const asset of required){
 assert.ok(existsSync(resolve(asset)),`Missing V3 runtime source: ${asset}`)
 assert.ok(traced.has(resolve(asset)),`Missing V3 function trace asset: ${asset}`)
}
console.log(`PASS: all ${required.length} required V3 shell assets in production function trace`)
