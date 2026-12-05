# V3 live classroom functional parity — proposed acceptance contract

Owner discussion draft, 4 December 2026. Baseline inspected: `5ab81d99a2eca417896f21c2c5bc26b346400ee1` (main). This document does not authorize a runtime change, migration, merge or deployment.

## Objective

Retain the approved V3 interface while recovering the working teaching and participation behavior reported by the owner in V1. Use V1 as a behavioral reference, not as a replacement UI or a second classroom engine. V3 is the public product. A universal Google account can teach or join as a Viber; role and permissions are session-scoped.

## Evidence and acceptance matrix

The owner reports microphone/audio regression, missing participant usernames, and nonfunctional classroom interaction in V3. These reports require independent reproduction and source tracing; they are not proof of a particular root cause. At the baseline, `app/onlineteacherv1/page.tsx` mounts the shared `LiveClassroom` with `instantEntry` and `launchOnly`; `app/onlineteacherv3/classroom-panel/page.tsx` mounts the authenticated/embedded `JoinPanel`. Trace the downstream V3 execution path before changing it.

| Capability | Required V3 result | Verification |
|---|---|---|
| Teacher start | Go Live creates one authoritative room; return to it without duplicate rooms | Two-account test; refresh and navigate away/back |
| Viber join | Invitation and discovery preserve room ID, waiting and admission; no legacy UI leak | Direct invitation, signed-in join, rejection, rejoin |
| Identity | Display the canonical username instead of a generic Viber label for identified participants | Verify teacher and Viber roster and waiting state |
| Audio | Teacher audible to Viber; authorized Viber microphone works, mute/unmute and speaking permission enforced | Actual two-device audio; compare V1 and V3 on same network and across networks; inspect signaling and ICE without logging secrets |
| Raise hand | Viber raises/lowers hand and teacher sees/handles it | Both clients reflect authoritative state; reconnect |
| Chat | Existing VibeChat carries authorized classroom messages | Send/receive and reconnect; unauthorized access denied |
| Teaching content | Shared slides, board, pointer and updates appear in V3 for both session roles | Test real content, phone portrait and desktop |
| End and recovery | Pause/resume, leave, reconnect and end synchronize; no lingering microphone | Disconnect/reconnect; end both clients; verify evidence |

## Execution order

1. Reproduce the owner-reported V1/V3 differences; record exact commit, room/session test context, platform and sanitized observations.
2. Map each action from approved V3 controls through identity, admission, canonical RPC/room events, media, shared workspace and persistence. Compare corresponding V1 behavior and identify the missing or incorrect binding. Do not copy legacy routes or create new engines.
3. Coordinate existing #2275 (first real lesson), #2310 (VibeMesh reliability/TURN), #2347 (continuity), #2352 (stabilization), and #2371 (legacy dependency audit). Resume or narrow their existing leases before editing overlapping files; this discussion document owns no runtime files.
4. Repair confirmed gaps in isolated, governed slices; preserve working admission, existing data, approved V3 HTML and applicable safeguards. Do not assume a TURN relay alone fixes all audio or UI regressions.
5. Require focused regression and negative-path tests, exact-head mandatory CI, applicable independent assurance/owner authorization and active-classroom safety before any merge/deploy. Real authenticated teacher/Viber acceptance on mobile and desktop remains mandatory to claim production classroom readiness.

## Non-goals

No V1/V2 restoration, parallel classroom or identity engine, simulated production acceptance, unrelated feature expansion, schema/eligibility changes, or unapproved production activation. This draft defines the scope for discussion; it does not claim that any feature has been repaired or runtime-tested.
