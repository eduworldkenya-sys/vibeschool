import { spawnSync } from 'node:child_process'

const intent = process.argv[2] || process.env.CYBORG_MISSION
if (!intent) throw new Error('Mission intent required')
const type = process.argv[3]
const result = spawnSync(process.execPath,
  ['scripts/cyborg-supervisor.mjs', 'compile-template', intent, ...(type ? [type] : [])],
  { stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
