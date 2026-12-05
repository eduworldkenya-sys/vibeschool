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

## Second backend slice

The subsequent additive migration requires the existing canonical presence
migration. It adds explicit account-level leave and rejoin evidence. The
server records a deliberate departure once and resumes observation only on
an explicit join. Silent network loss is never written as a confirmed leave.
Existing bounded observed intervals remain the attendance duration authority;
the archive exposes their individual spans and the known class closure time,
without treating termination as proof of departure. A leave from one device
is an account-level action, not a measurement of other device connections.

Actual prompt transitions now append server-timestamped delivery events
referencing canonical prompt IDs, kinds and presentation sequence; scroll
updates do not create additional deliveries. For historical sessions
deliveryRecordingStartedAt is null (incomplete evidence), even if a later
transition is recorded. Activity publication is not proof of completion.
Existing response records remain authoritative.

Private reflections use the same room command, archive_reflection_save,
with owner-only authorization, an independent revision check, idempotent
same-text retry and a host-only projection. The learner projection excludes
reflection text and revision. No new authority, table or grants are introduced.

Regression: scripts/test-vibeclass-archive-attendance.mjs runs against the
existing presence migration, testing explicit leave/rejoin, idempotency,
bounded observed intervals, delivery transitions, role isolation, reflection
conflicts and privacy. Actual user-facing leave and summary integration remain
pending coordination of the shared classroom and V3 shell scopes. No
production presence migration or archive migration has been applied by this
mission. Production schema readback on December 2, 2026 showed the existing
presence columns absent: reconcile the canonical migration ledger and verify
the presence authority before applying the new attendance migration.

The archive also projects currently shared canonical classroom asset IDs
and metadata, through the existing room-access authority, and session-linked
study assignment IDs through the existing owner/recipient authorization.
Unshared drafts, revoked assignments (for Vibers), storage paths, answer
keys and other learners' records are excluded. The resource library mission
(#2311) remains authoritative for reusable resource metadata and file
access. The projection is a current-access inventory, not proof of
historical shares that were later revoked. The canonical study command
currently rejects open-room follow-up creation; do not bypass it. Creating
open-room follow-up and preserving revoked resource event history remain
pending.

Production migration ledger readback also found no registered version for
the existing Viber evidence/presence pair (20261129194203 and
20261129200004). Verify and reconcile those exact dependencies through
the migration release authority before any archive deployment.

## Final integration: dependency order and device-aware evidence

Production read-only inspection on December 2 found neither migration
20261129194203 nor 20261129200004 registered, neither Viber evidence nor
observePresence in the canonical command, and neither presence column.
The roster and final projection anchors each matched once, the broadcast
anchor matched once, and workbook, study, classroom asset and presentation
dependencies exist. Apply the existing evidence migration, then presence,
then 20261202193200 and 20261202195000 only after release authorization and
fresh drift checks. Do not replay a migration whose ledger and schema
already establish application. The disposable test exercises that order.

The unmerged attendance migration now accepts an optional room-local
presenceDeviceId on join, observed get and leave. Device observation
tokens remain private on the existing participant row; the canonical
multirange combines observed intervals without counting overlapping devices
twice. Leaving one device does not mean all known devices departed. Silent
interruptions are not departures. No time is inferred from a silent gap.
Old clients without tokens continue to use the account-level legacy lane.
The client integration belongs to the shared LiveClassroom scope held by
VibeMesh #2318; do not mutate that file while the scope is active.

The existing Studio command supports owner-scoped archive_list with title,
UTC creation-date filters, and bounded pagination, archive_get, and
archive_reflection_save. The room's existing ownership check is retained.
The canonical study authority permits open-class create_from_room only
from an ended room owned by the caller, assigning only to actual admitted
and currently eligible participants. Direct arbitrary open assignments
remain denied. Existing revocation and learner material access apply.

## Approved V3 archive binding

The existing creator shell injects archive-shell-binding.js in the approved
IIFE and uses the canonical Studio endpoint. The active summary does not
read local prototype session counters. It obtains the current authoritative
version before End Class, recovers a lost acknowledgement through get,
and renders actual server timestamps, observed intervals, distinct
presentation/activity prompts, recorded answers and currently accessible
resource references. Historical missing timestamps and incomplete
delivery totals display Not recorded. The approved four summary tabs,
export and return controls are retained; Past classes is also accessible
from the Go Live modal, with server-side title/UTC-date filters and
pagination. Reflections are saved through the revision-checked owner
command and are held in memory, not draft storage. Export is a teacher
private export. Existing study assignments are created and revoked via
the canonical study RPC, using only saved material revisions and admitted
eligible Vibers. No private presenter notes are exposed.

The actual Chromium regression uses the approved bound shell, disposable
PostgreSQL with synthetic teacher/Viber identities, the real command
transport and separate desktop/phone browser contexts. It verifies actual
End Class after a version change, real attendance and delivery, private
reflection persistence, open-class assignment/revocation, cross-context
archive recovery and historical unknown values. This is not authenticated
production acceptance. The overlapping creator-shell-binding.js file is
left unchanged for recording PR #2314; the archive injection overrides the
old prototype functions in the same IIFE. The Personal workspace and
LiveClassroom.tsx remain out of scope while their active missions hold
leases. Coordinate #2318 for actual learner device token and leave binding,
and #2311 for reusable resource metadata. No release or migration is
authorized solely by these tests.
