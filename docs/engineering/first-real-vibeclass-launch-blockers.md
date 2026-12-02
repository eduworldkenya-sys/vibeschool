# First Real VibeClass — Launch Blocker Register

**Mission:** CYBORG-20261202092318-69f0da
**Product surface:** V3 (`/onlineteacherv3`)
**Baseline:** `c4ef7af5538fea3fa82f1f556ba1fddfa035a641`
**Status:** NOT CERTIFIED — no two-account production class has been observed.

This register tracks only the minimum journey for one real teacher and one authorized Viber. A green build or fixture-backed classroom test does not close a production blocker.

## Essential first-class gates

| ID | Requirement | Current evidence/status | Closure evidence |
| --- | --- | --- | --- |
| VC-P0-01 | Teacher can sign in through the canonical V3 identity flow. | V3 route calls `readV3Account`; current production sign-in has not been completed in this mission. | Signed-in teacher account shown in an authenticated production browser session. |
| VC-P0-02 | Teacher prepares slides and whiteboard in the approved V3 workspace. | Current main includes VibeStudio persistence at `84f01be`; durable backend preparation and recovery are implemented, but authenticated production save, refresh and reopen remain unverified. | Teacher creates or opens prepared material, refreshes, and recovers it from the canonical backend. |
| VC-P0-03 | Starting a class creates a real canonical classroom. | V3 adapter calls `/api/onlineteacherv3/studio` and the canonical `vibe_live_command`; fixture-backed tests exist. | Production class ID and authenticated start response recorded. |
| VC-P0-04 | Shared invitation opens that exact class for a Viber. | **REPAIRED IN CANDIDATE current candidate:** invitation uses `resumeRoom`, matching `LiveClassroom` recovery. Regression failed on the baseline and passes after the repair. Production link handoff remains unverified. | Exact invite opened in a separate authenticated learner browser and resolved to the same room ID. |
| VC-P0-05 | Only an independently authorized Viber can wait, join and be admitted. | Student entry uses `useStudent`; canonical class command enforces room access. No two-account production authorization test has run. | Authorized Viber admitted; unauthorized account denied; both results captured. |
| VC-P0-06 | Teacher and Viber exchange real VibeMesh audio. | **BLOCKED BY V3 BINDING:** VibeMesh mission PR #2290 reports the approved V3 HTML shell does not mount React `LiveVoice`. The existing VibeMesh transport and fixture tests do not prove the V3 teacher can exchange audio. No real two-device production audio evidence exists. | Two separate authenticated clients exchange audible speech; mic failure and reconnect behavior are recorded. |
| VC-P0-07 | Slides and whiteboard synchronize to the admitted Viber. | Existing V3 transport publishes through the canonical classroom command; current automated evidence uses disposable fixtures. | Viber sees the exact teacher slide and whiteboard updates in the live production room. |
| VC-P0-08 | Viber can raise a hand and participate in moderated class chat. | Canonical classroom controls and V3 host chat/waiting actions exist. Cross-account production behavior is unverified. | Viber hand is visible to teacher; chat message appears once, can be moderated, and is scoped to that class. |
| VC-P0-09 | Ending the class retains session evidence. | End uses the canonical command; a durable, teacher-readable production summary has not been proven. | Ended room, presented content and participation/chat evidence remain retrievable after refresh. |
| VC-P0-10 | Recovery, authorization and synchronization survive expected failures. | No independent production browser test yet for refresh, microphone denial, interruption/reconnect or cross-account access. | Two-account production run records refresh recovery, denied microphone state, network interruption/reconnection, authorization and synchronized updates. |
| VC-P0-11 | V3 classroom UI does not run local participant or network simulations. | **PARTIALLY GUARDED IN CANDIDATE current candidate:** V3 action guard routes join attempts to `/student/live` and blocks local demo admission, hand-raise and offline-toggle actions. Audit of all composed and visible classroom affordances remains open. | Composed production HTML and rendered authenticated UI contain no path that creates fabricated attendees, local admission, local hand state or simulated connectivity. |
| VC-P0-12 | Grade 4 Fractions lesson is ready for a controlled pilot. | Deferred until VC-P0-01–VC-P0-10 pass. | Lesson content and delivery are loaded from canonical VibeStudio materials and reviewed before the controlled class. |

## Later improvements

These do not block the first class unless a production trial shows they prevent the essential journey:

- Recording and export.
- Broader multimedia presentation and advanced interactive tools.
- Expanded device-selection, mobile-layout and restrictive-network optimization beyond the tested pilot devices.
- Additional VibeStudio editing and collaboration improvements outside the slides/whiteboard needed for this lesson.

## Evidence rules

- `IMPLEMENTED`, fixture tests and GitHub CI are tracked separately from production proof.
- A gate closes only with evidence for the exact merged and deployed V3 candidate.
- Identity provisioning work remains with PR #2284; VibeMesh transport and V3 audio binding remain with PR #2290; VibeStudio persistence implementation remains with its dedicated mission. Main `84f01be` already uses the canonical publication and scheduling migration paths. This register records those dependencies without duplicating implementation.
- Any candidate-head movement invalidates affected CI and runtime evidence until refreshed.

## Current release integration status

- The earlier **Live Classroom Pilot** failure on head `38f2928` came from the obsolete publication migration path. Current main includes the VibeStudio integration at `84f01be`, which corrects both publication and scheduling fixture paths to the canonical migrations; the V3 candidate is reconciled with the latest main successor.
- The invitation regression runs in a dedicated GitHub Actions contract workflow. The shared **Live Classroom Pilot** workflow remains under VibeStudio scope and is unchanged in this candidate. Its main-triggered run passed on `b69d7b7` (Actions run `46859540732`), exercising the corrected migration fixtures and integrated classroom contracts. The exact PR head does not have a separate Live Classroom Pilot run; its V3 invite behavior is covered by the dedicated exact-head workflow.
- Real V3 audio remains an essential open gate: VibeMesh mission PR #2290 reports the approved V3 HTML shell does not mount `LiveVoice`. Coordinate that binding with the VibeMesh owner; do not treat fixture audio or CI as production audio evidence.
