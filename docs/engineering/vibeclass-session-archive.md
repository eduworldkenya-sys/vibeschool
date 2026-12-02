# VibeClass permanent session archive — independent backend slice

This additive migration extends the existing private vibe_live.sessions row and
authorized vibe_live.command RPC. It does not change the classroom engine,
VibeMesh, VibeChat, shared V3 creator or Personal shell, or resource authority.

## Contract
- Explicit new Go Live inserts record teaching_started_at with the database clock.
  Existing sessions retain NULL because no reliable actual-start evidence has
  been established for them.
- Authorized explicit End Class commits ended_at and status/version atomically
  under the existing room lock. A retry of an already ended room returns the
  current authorized projection without advancing its version or end time.
  Expiry is not evidence of an actual teaching end.
- The existing past_list projection keeps its compatibility creation timestamp
  startedAt and adds nullable teachingStartedAt, endedAt and durationSeconds.
- The existing get / end projection adds archive for the host or an authorized
  recorded participant, with session identity, title, server times, joinedCount
  (host only), attendance, publishedItems and actual recorded responses.
- Attendance contains the canonical first joinedAt and, when the presence
  migration is installed and an observation exists, lastSeenAt and observed
  attendance seconds. These are bounded observations, not proof of an exact
  leave time. leftAt remains NULL rather than inferring a departure.
- Response and attendance data use the current canonical scope checks;
  participants receive only their own records. No grants or private-note
  exposure are introduced.
- The existing history projection is publication evidence, not proof of
  presentation duration, delivery completion or assessment mastery.

## Remaining acceptance
The approved V3 summary and Personal history still need binding after the
shared mutation scope is released. Explicit leave/rejoin and device-aware
presence, actual delivery event timeline, private reflections and follow-up
resource workflow remain unimplemented by this slice. Existing resource
authority is owned by the separate Resource mission. Signed-in production
acceptance and exact-head release assurance are not implied by disposable tests.

## Regression
Run node scripts/test-vibeclass-session-archive.mjs with the existing pinned
PGlite fixture; repeat with VIBECLASS_TEST_PRESENCE=1. The isolated CI workflow
runs both variants. Tests exercise old unknown timestamps, actual server
timestamps, version-stale denial, repeated End Class, history recovery, two
real stored fixture responses, per-participant privacy, and access denial.
