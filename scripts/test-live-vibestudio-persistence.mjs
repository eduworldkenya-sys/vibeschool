import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const migration = read('../supabase/migrations/20261202140000_live_vibestudio_board_materials.sql')
const materialAuthority = read('../supabase/migrations/20261120132817_live_teacher_workspace.sql') + read('../supabase/migrations/20261124215629_live_teacher_material_versions.sql')
const library = read('../components/live-classroom/LiveTeachingLibrary.tsx')
const classroom = read('../components/live-classroom/LiveClassroom.tsx')
const commands = read('../lib/onlineteacherv3/studio-commands.ts')
const board = read('../components/live-classroom/LiveBoardProtocol.ts')

test('whiteboards extend the canonical private teacher-material and revision tables', () => {
  assert.match(migration, /ALTER TABLE vibe_live\.teacher_materials\s+ADD COLUMN(?: IF NOT EXISTS)? board_pages jsonb NOT NULL DEFAULT '\[\]'/)
  assert.match(migration, /ALTER TABLE vibe_live\.teacher_material_versions\s+ADD COLUMN(?: IF NOT EXISTS)? board_pages jsonb NOT NULL DEFAULT '\[\]'/)
  assert.match(migration, /Unexpected or incomplete materials migration state/)
  assert.match(migration, /Unexpected material projections/)
  assert.doesNotMatch(migration, /CREATE TABLE/i)
  assert.match(migration, /archive_teacher_material_version[\s\S]+OLD\.board_pages[\s\S]+teacher_material_versions/)
  assert.match(migration, /teacher_materials_board_pages_valid/)
  assert.match(migration, /teacher_material_versions_board_pages_valid/)
})

test('the existing materials command keeps owner and optimistic-revision checks while saving boards', () => {
  assert.match(migration, /pg_get_functiondef\('vibe_live\.command\(text,uuid,uuid,integer,jsonb\)'::regprocedure\)/)
  assert.match(materialAuthority, /expected_revision<>coalesce\(material_row\.revision,0\)/)
  assert.match(materialAuthority, /material_row\.owner_id<>caller/)
  assert.match(materialAuthority, /live_material_conflict/)
  assert.match(migration, /board_pages=case when p_payload \? 'boardPages' then excluded\.board_pages else vibe_live\.teacher_materials\.board_pages end/)
  assert.match(migration, /'boardPages',material_row\.board_pages/)
  assert.match(migration, /h\.board_pages/)
  assert.match(commands, /canonicalBoard\(value,false\)/)
  assert.match(commands, /boardPages:canonicalBoards/)
})

test('Studio autosaves whiteboards with slides and notes and validates files before classroom handoff', () => {
  assert.match(library, /boardPages:snapshot\.boardPages/)
  assert.match(library, /setTimeout\(\(\)=>void save\(\),1500\)/)
  assert.match(library, /validateStudioBoardFiles\(snapshot\.boardPages\)/)
  assert.match(library, /Private until presented/)
  assert.match(library, /onSave=\{\(\)=>void save\(\)\}/)
  assert.match(classroom, /validateStudioBoardFiles\(preparedDeck\.current\.boardPages\)/)
  assert.match(classroom, /preparedDeck\.current=\{title:material\.title,slides:material\.slides,boardPages:material\.boardPages\}/)
  assert.match(classroom, /setBoardPages\(material\.boardPages\.length\?material\.boardPages:\[''\]\)/)
})

test('prepared whiteboards can use the canonical released resource picker and preserve selection safety', () => {
  assert.match(library, /<LiveResourcePicker/)
  assert.match(library, /appendResourceObjects\(doc,page/)
  assert.match(board, /export function appendResourceObjects\(/)
  assert.match(library, /changeBoard\(next\)/)
})

test('partial and completed board migration recovery is safe and preserves owner-scoped board revisions', async () => {
  const {db,rpc,id,teacher,otherTeacher}=await createLiveFixture({skipBoardMaterialMigration:true})
  try {
    const boundary='-- Preserve whiteboard pages in every retained material revision.'
    const offset=migration.indexOf(boundary)
    assert.ok(offset>0,'migration retains a guarded schema-prefix boundary')
    const prefix=migration.slice(0,offset).replace(/^BEGIN;\s*/,'')+'\nCOMMIT;'
    await db.exec(prefix)
    await db.exec(migration)
    await db.exec(migration)

    const material=id(450)
    const slide={title:'Fractions',body:'Two quarters make one half.',diagram:'fraction-circle',theme:'forest',layout:'wide',font:'large',notes:'Private answer and presenter reminder'}
    const saved=await rpc(teacher,'materials_save',null,null,{id:material,title:'Fractions',revision:0,slides:[slide],boardPages:['']})
    assert.deepEqual(saved.boardPages,[''])
    await rpc(teacher,'materials_save',null,null,{id:material,title:'Fractions 2',revision:1,slides:[slide],boardPages:['','']})
    assert.deepEqual((await rpc(teacher,'materials_get',null,null,{id:material})).boardPages,['',''])
    assert.deepEqual((await rpc(teacher,'materials_versions',null,null,{id:material})).versions.map(v=>[v.revision,v.boardCount]),[[2,2],[1,1]])
    const legacy=await rpc(teacher,'materials_save',null,null,{id:material,title:'Fractions legacy',revision:2,slides:[slide]})
    assert.deepEqual(legacy.boardPages,['',''])
    assert.deepEqual((await rpc(teacher,'materials_version_get',null,null,{id:material,revision:1})).boardPages,[''])
    await assert.rejects(rpc(otherTeacher,'materials_get',null,null,{id:material}),/live_not_authorized/)
    await assert.rejects(rpc(teacher,'materials_save',null,null,{id:material,title:'Stale',revision:0,slides:[slide]}),/live_material_conflict/)
  } finally {
    await db.close()
  }
})
