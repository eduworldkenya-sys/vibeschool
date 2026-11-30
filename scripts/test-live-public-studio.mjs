import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLiveFixture } from './live-classroom-test-fixture.mjs'

test('an active parent hosts and an independent adult joins without a school or tutor link', async () => {
  const { db, rpc, parent, cpa, otherTeacher } = await createLiveFixture({ publicStudio: true })
  try {
    const command = (actor, action, room = null, version = null, payload = {}) =>
      rpc(actor, action, room, version, payload, null)
    await db.query("update independent_learner_identities set age_band='adult' where user_id=$1", [cpa])
    const room = await command(parent, 'start', null, null, { mode: 'open', title: 'Digital photography' })
    assert.equal(room.mode, 'open')
    assert.equal(room.teacher, true)
    await assert.rejects(command(cpa, 'join', room.id), /live_waiting_approval_required/)
    assert.equal((await command(cpa, 'wait_request', room.id)).status, 'pending')
    const waiting = await command(parent, 'wait_list', room.id)
    assert.equal(waiting.requests.length, 1)
    await assert.rejects(
      command(otherTeacher, 'wait_decide', room.id, null, { studentId: waiting.requests[0].studentId, admit: true }),
      /live_not_authorized|live_teacher_required/,
    )
    await command(parent, 'wait_decide', room.id, null, { studentId: waiting.requests[0].studentId, admit: true })
    assert.equal((await command(cpa, 'join', room.id)).teacher, false)
    await assert.rejects(command(cpa, 'publish', room.id, null, { kind: 'teach', body: 'test' }), /live_teacher_required/)
    await db.query("update profiles set account_status='suspended' where id=$1", [parent])
    await assert.rejects(command(parent, 'get', room.id), /live_not_authorized/)
  } finally {
    await db.close()
  }
})
