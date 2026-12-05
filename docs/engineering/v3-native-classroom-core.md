# V3 native classroom command adapter — first slice

Programme #2381; reserved mission CYBORG-20261205063734-a670dc, checkpoint 13acc2c44b47da236ffc7cda373333f044228614. This adapter uses the existing authenticated identity client and public vibe_live_command RPC, not a new database or competing engine. Includes the reserved private username projection migration; no deployment or UI binding is included. The reservation is now adopted on main through #2332.

## Contract v0

POST /api/onlineteacherv3/classroom, same-origin JSON, authenticated account, expectedId from V3 account. All room/device/target identifiers are validated UUIDs. The caller cannot supply host, mode, class ID, identity or arbitrary RPC payload. Teacher/Viber is derived from the stored room via the canonical RPC. Start is open mode, public or unlisted. The RPC remains the authority for every mutation, eligibility and membership. Error response: {ok:false,code}; 401 sign-in, 403 access/denied, 409 account/state/admission/ended conflict, 503 temporary or feature disabled.

| Action | Additional fields | Result |
|---|---|---|
| start | title, optional discoveryVisibility | hosting session |
| wait_request, wait_status | roomId | not_requested/pending/admitted/denied |
| join | roomId, presenceDeviceId | registered session only after canonical join |
| get | roomId, presenceDeviceId | server role, room state/version, capabilities |
| wait_list | roomId | canonical waiting target IDs/names/timestamps |
| wait_decide | roomId, studentId, admit | decided |
| help, lower | roomId, presenceDeviceId | canonical updated session |
| ack | roomId, studentId | canonical updated session |
| leave | roomId, presenceDeviceId | left |
| end | roomId, version | ended (already-ended replay is safe) |

Use one stable random device UUID per browser session. An admitted wait result is NOT registered participation. Chat 5 should call join after admission only during an active invitation intent; after explicit leave, return requires deliberate join. Never autojoin on get. Registered means the RPC authorized membership, not that media is connected or presence is currently recent. Chat 3 separately determines actual connectivity; Chat 4 uses authorized content/version and retains existing content commands. End dominates terminal state. The waiting target is the canonical RPC studentId key (may be legacy student or person identity); do not substitute the account UUID, invent usernames, or infer person identity. Successful HTTP responses include a separate identity object {personId, username}, read for the authenticated account through self-only vs_identities RLS (username is null if unclaimed). A person ID is not necessarily the participant key for a legacy student. The private participant_directory view now prefers the standalone person username, then display_name, then Viber for an unclaimed name. Legacy student names and all eligibility and access checks are unchanged. Do not widen identity RLS or use service-role reads. The adapter returns the teacher-only canonical participant roster (key, name, needsHelp, connection, joinedAt, lastSeenAt); Viber gets only own needsHelp and handAckAt. No private answers, notes or message fields are projected. End overrides roster connection and hand state. Recent presence is not proof of working audio. The adapter intentionally returns narrow metadata rather than teacher-private content. It is not a full classroom UI or media/content implementation. A same-room authorized pre-read before mutations protects against accidental non-open writes; the underlying RPC can still record its normal authorized presence observation on get. SQL is the final race-safe authorization and version authority.

## Tests and rollout

Run npm install --prefix /tmp/live-test --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.14, then node --experimental-strip-types --test scripts/test-v3-native-classroom-core.mjs (Node 22+). The suite exercises the production HTTP handler with synthetic authenticated principals and real committed SQL in a disposable PGlite fixture, including identity self-read policy, distinct account/person UUIDs, correct own usernames, minor/denied/unrelated account rejection, admission before membership, idempotent registration, canonical participant row, host-only hand acknowledgment, device leave/read/rejoin, versioned end and terminal rejection. The suite applies the actual reserved username migration and checks host waiting/roster username projection, unclaimed-name fallback, legacy-name preservation, private view permissions and live username changes; public and unlisted room creation are verified against SQL. No production credentials, schema writes, actual OAuth/browser entry, media, or deployment acceptance. The framework route itself still delegates to the existing V3 account resolver; HTTP handler tests do not simulate Google sign-in. The route is not wired into the approved workspace in this slice. Do not claim native classroom acceptance until Chat 5 integrates it and real two-account testing succeeds. No legacy product imports are introduced.
