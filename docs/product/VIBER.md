# VIBER.md — Canonical Viber Specification

Status: Canonical product identity directive approved on 3 December 2026. Implementation and production acceptance of universal V3 participation remain release-gated. Trademark clearance remains pending.

Scope: Universal V3 account participation, existing live classroom, roster, class heatmap, individual Viber heatmap and learning evidence. VibeChat and VibeMesh retain their canonical engines.

## 1. Identity and purpose

VibeSchool V3 is a universal teaching and learning platform, not a school platform. A Viber is any learning participant, regardless of age, qualification, institution or educational background. A Teacher is an authorized knowledge provider. Viber and Teacher are participation modes, not mutually exclusive account types.

Use **Viber** (plural **Vibers**) instead of Learner in approved user-facing interfaces. One account, one canonical person identity, one profile; the same eligible account may learn or teach where authorized. Do not require existing users to register again, choose a school role, claim an institutional identity or create an artificial student record.

### V3 participation authority

- New verified Google sign-ins provision the existing canonical person identity idempotently and may enter V3 without claiming a school role. Existing eligible accounts must not be rejected merely for using a different supported authentication method.

- Every eligible authenticated account may access standalone V3 independently of its existing school, student, teacher, parent or independent role. New Google-authenticated accounts do not need school enrolment. Institutional roles neither restrict standalone access nor automatically confer privileged V3 capabilities.
- Resolve the authenticated account through the existing canonical `public.vs_identities` person relationship to the authenticated user and existing profile. Do not trust a client-selected identity, a display name, user-editable metadata or school role as standalone authority.
- Apply account status, age-appropriate safeguards, guardian/managed-learner restrictions, teaching permission, room scope and host-controlled admission independently of school affiliation. Unknown age or missing permission must not be interpreted as adult or teacher authorization.
- Standalone discovery, admission, membership, messaging, assessment, attendance, learning history, realtime and VibeMesh must use canonical account identity. Preserve actual institutional learner IDs and school/tuition/homeschool authorization as compatibility boundaries; do not use school infrastructure as standalone V3 authority.
- Extend the existing VibeClass participant and waiting authority and its dependent VibeChat, VibeMesh and evidence contracts. Preserve durable history and existing invitation compatibility. No new identity registry, duplicate classroom, shadow admission engine or dual-written message authority.
- Invitation and authentication establish navigation and account identity only. A valid URL is not admission. Host and participant access must be checked on every consequential server action, including rejoin, revocation and session termination.

Viber is a community name, not a separate product brand; trademark clearance remains pending.

## 2. Product principles

- Keep teaching and learning simple, familiar and fast.
- The canvas is the main classroom surface. Tools must not permanently reduce its size.
- Reuse existing VibeSchool capabilities before writing new ones.
- One classroom state, one identity, one source of attendance and assessment truth.
- No extra registration, permission screens, compulsory activities or analytics prerequisites for ordinary classroom participation beyond existing access rules.
- Do not build a feature merely because another platform has it. Solve an actual classroom problem.

## 3. Viber experience

A Viber joins, receives the current presentation, listens, requests to speak, raises a hand, participates in available activities and uses authorized VibeChat. Existing notes, resources, assessments and whiteboard capabilities remain available under their existing access rules.

The initial classroom experience needs only the teaching content, connection status, microphone controls, raise hand, chat and leave controls, where supported. Place secondary tools behind a single compact menu or contextual action. Do not introduce a new Viber dashboard or standalone application for this work.

Joining, refreshing or reconnecting should recover the current shared lesson without duplicate attendance or participation records. Preserve audio permissions and unfinished activity state where the existing engine supports them. Reuse the existing connection and recovery logic; fix demonstrated gaps instead of adding a second engine.

### Lifecycle and state rules

Keep these dimensions independent; map them to existing server fields and events rather than introducing a new lifecycle engine.

| Dimension | Required interpretation |
| --- | --- |
| Access | Invited/eligible, admitted, denied or revoked, as supported by existing admission authority. An invitation alone is not attendance. |
| Participation | Not yet joined, joined, left or removed, based on authoritative session membership/events. Rejoining does not create a new Viber identity. |
| Connection | Connected, reconnecting, disconnected or unknown; use only reliable current evidence. A joined record is not proof of live connectivity. |
| Session | Active, paused or ended; use the existing classroom session state. Ended sessions cannot be silently reopened by a client. |
| Interaction | Hand raised, response submitted, microphone permission and other supported actions are separate facts, not lifecycle states. |

A refresh or connection interruption is not a deliberate leave. Restore the current presentation and authorized participation on reconnect; never restore a revoked permission or unmute a microphone automatically. On removal or access revocation, stop unauthorized reads, actions and live subscriptions through the existing authority path. Clear stale private views when the user changes class or account. A Viber who leaves voluntarily may rejoin under the existing admission rules; a removed Viber must not bypass those rules. Attendance history is preserved according to existing policy.

## 4. VibeTutor management

One **Vibers** control opens a compact classroom panel with two views: **Vibers** and **Heatmap**. Use the existing overlay primitives; make the desktop panel draggable where supported and a dismissible sheet on small screens. It must not resize the teaching canvas or navigate away from live teaching. Close in one action.

The roster shows names, connection state, raised hands and available response status. Use the same filtered and authorized roster in both views; never derive identity from display names. Counts must identify their denominator (e.g. admitted vs connected). An empty class is valid, including teacher rehearsal where supported. Reuse existing invite, search, speaking permissions, hand clearing and removal actions. Do not build a separate management or requests application. Any destructive action follows existing confirmation and authorization rules.

Selecting a Viber opens their individual detail/heatmap in the same panel. An authorized Message action opens the existing VibeChat private conversation in place; it must not create an unrestricted contact or navigate away from teaching. Returning to the class view takes one action. Do not require a chain of dialogs.

## 5. Class heatmap — immediate classroom overview

Purpose: help a VibeTutor see who is present, who needs help and who has responded.

- Show one tile per authorized Viber in the session, using the same roster and live state as classroom management.
- Default to connection status; show hand/help requests alongside the tile, not as a replacement for connection status.
- When an existing activity or question is active, offer a response view showing not assigned, awaiting response, submitted or marked, as supported by real records.
- Where marked answers already exist, distinguish correct, incorrect, partially correct (if supported), and pending/unscored. Do not invent marking semantics.
- Provide a small legend, accessible text/icons, accurate counts and a clear indication when data is unavailable or stale.
- Do not use red/green alone, force mutually exclusive statuses, or infer engagement from microphone, camera or inactivity.

Use distinct status labels and a matching legend. Connection and response are separate views of the same roster; changing the view does not mutate classroom state. Only the current selected activity supplies its response/result status. If no activity is selected, show a neutral empty state rather than assigning every Viber a failing or unanswered status.

Keep the first release to connection and existing activity/response data. Add an understanding mode only if a real understanding-check event already exists or a separately approved small improvement introduces one. No additional mode is a prerequisite to releasing the heatmap.

## 6. Individual Viber heatmap — evidence for one person

Purpose: quickly understand what happened to a Viber during the current class.

Selecting a tile displays available attendance intervals, connection interruptions, activity responses, marked outcomes and hand/help requests. Use a compact timeline or status grid using the data that already exists. Show a summary of attendance, submitted activities and results where reliable. Show teacher feedback when the existing assessment system records it and authorizes access.

Missing information is unknown, not zero. A connection problem is not a learning problem. No response is not an incorrect answer. A hand raise is a request for attention, not necessarily evidence of misunderstanding.

Do not make a new historical analytics warehouse, long-term heatmap system or new event collection service a prerequisite. Existing authorized lesson history may be reused; expanded historical reporting is separate work only if needed.

## 7. Small extensions, only where justified

The following are useful enhancements, not new engines or release blockers:

| Capability | Minimal approach |
| --- | --- |
| Understanding check | Reuse an existing poll or activity to collect Understood / Not sure / Explain again. Optional, private to the teacher; never required to keep attending. |
| Private feedback | Use existing authorized assessment feedback or VibeChat. No duplicate messaging system. |
| Individual exercise | Reuse existing activity or canvas components with separate authorized per-Viber state if that capability exists. Never expose another Viber's answers or modify the teacher's shared canvas. If absent, defer until a real teaching requirement is approved. |
| Viber demonstration | Reuse existing speaking and whiteboard/presentation permissions. No separate stage engine. |
| Data saver and accessibility | Preserve existing audio-only and low-bandwidth behavior, keyboard controls and readable UI. Address demonstrated gaps using existing components. |
| Lesson review | Link existing authorized resources, responses and feedback; no separate portal or report engine. |

Breakout rooms, gamification, recognition, new recording, video systems, adaptive recommendations and independent learning applications are outside this update. Do not silently activate unfinished or unauthorized features.

## 8. Canonical data and synchronization

Inspect actual code before choosing implementation details. Reuse existing session membership, presence, attendance, activities, assessments and VibeChat. Both heatmaps are views of authoritative classroom data, not independent stores or separate scoring engines.

Prefer existing server-authorized events and queries. Deduplicate using existing identifiers and handle reconnects, out-of-order updates and stale state as appropriate. Add only the smallest necessary field, event or migration if a verified data gap prevents an essential feature; justify it in the change. No speculative schema, new database or generic analytics framework.

Attendance duration uses reliable recorded attendance intervals; mark uncertainty instead of guessing. Response rate = submitted eligible assigned activities / eligible assigned activities. Correctness rate = correctly marked responses / scored responses, where binary correctness is supported. For partial-credit systems, use their existing marks and label accordingly. Zero or unavailable denominators display N/A. Never fabricate activity, attendance or engagement scores.

Reuse existing subscriptions where possible. Avoid per-Viber polling, excessive writes and rendering strategies that disrupt audio, slides or the whiteboard. The teacher must be able to teach even if heatmap data is unavailable.

### Component ownership and integration boundaries

This is a responsibility map, not a mandate to create files or services. Resolve actual paths and data contracts at current main before editing. The existing code inspection identified `components/live-classroom/VibeClassRoom.tsx` as the classroom shell, `components/live-classroom/LiveClassChat.tsx` and `LivePrivateChat.tsx` as existing live chat views, and `components/vibechat/VibeChat.tsx` as the standalone messaging surface. These are discovery anchors, not proof of the current deployed revision.

| Responsibility | Canonical owner / reuse rule |
| --- | --- |
| Session, admission, permissions, shared content | Existing VibeClass engine and server-authorized session commands. |
| Viber identity | Existing canonical person identity for standalone V3; existing institutional learner and managed identity relationships for authorized compatibility. |
| Roster, presence, attendance | Existing classroom roster, connection state and attendance authority; distinguish them rather than conflate them. |
| Activities and marks | Existing classroom activity and assessment contracts; no second marking engine. |
| Class and individual heatmaps | Derived views within the existing roster overlay; no independent write authority. |
| Conversation, message IDs, unread state, retry, notifications | Canonical VibeChat contracts; see [integration issue #2199](https://github.com/eduworldkenya-sys/vibeschool/issues/2199). |
| Overlay and presentation | Existing classroom shell, overlay primitives and canvas; heatmap/chat cannot own or change presentation state. |

If a canonical component already exists, repair or extend it. If there is no reliable evidence source for a metric, mark it unavailable. Do not introduce a speculative component, table, event bus, parallel API or additional identity system. Record the actual implementation paths and any justified data change in the implementation PR, not a second specification.

### VibeChat contract

- VibeChat is the only user-facing classroom messaging experience. Follow the canonical VibeChat specification when adopted in the repository and the integration requirements in issue #2199; resolve contradictions before editing.
- The class chat and its corresponding VibeChat conversation must share authoritative conversation and message IDs, not copied or dual-written messages. An actual group class may automatically prepare an authorized conversation; reuse only an explicitly eligible existing group. Rehearsal must not create persistent groups just by opening the interface.
- Private messaging uses the existing authorized teacher–Viber relationship. Do not reuse adult-only group membership or general contact discovery for children without a verified classroom-specific authorization contract. Preserve admission, blocking, guardian, moderation and history-visibility rules.
- Reuse existing typing, unread, reconnect, retry and notification capabilities where supported. Never make background push permission a condition of joining or messaging in class. Do not expose private message bodies to heatmaps. Use only authorized existing participation signals, such as a classroom help request; no message-count engagement score.
- Until the canonical integration is implemented and verified, retain the existing safe classroom messaging path. Do not relabel a disconnected chat as integrated, silently discard history or block delivery of the Viber roster and heatmaps on unrelated messaging work. The VibeChat integration has its own release gate.

### Performance and failure isolation

Treat the following as initial engineering acceptance targets, not observed performance or new capacity limits. Reuse the supported classroom size and existing instrumentation; no new telemetry platform is required.

| Measure | Initial target / verification |
| --- | --- |
| Roster / heatmap toggle | Acknowledge a local click within 100 ms and render the available cached view within 300 ms p95 on a representative test device; show loading if fresh data is pending. |
| Data freshness | Apply an existing authorized state update within 1 second p95 of client receipt on the representative device. Measure server-to-screen latency separately; do not mislabel delayed or stale data as live. |
| Network and render cost | No new per-Viber polling, one additional persistent connection per Viber, or duplicated full roster fetch per tile; reuse shared state and bounded requests. Compare request counts against the baseline. |
| Teaching continuity | Open, switch, close and refresh the panel without resetting the shared slide, whiteboard, audio connection or lesson timer. No measurable regression in the existing teaching path beyond ordinary test variance. |
| Mobile | Test actual supported phone layout; no horizontal page overflow or permanent canvas shrink. Local scrolling inside a long roster is allowed. |

Use a repeatable baseline and candidate scenario on the same browser/device/network, with empty, one-Viber and representative multi-Viber classes. Capture sample size, device, network, candidate SHA, timings and any limitations. If a target is not measurable with available instrumentation, record the gap and use the smallest existing test mechanism; do not fabricate a pass or add instrumentation unrelated to the feature. Any material regression must be repaired or explicitly accepted through the existing release process.

Heatmap, chat and attendance failures are isolated from teaching. An unavailable analytics view displays a compact unavailable/stale state with retry using existing mechanisms; the canvas, audio and ordinary class controls continue to work where authorized. Do not show false zeroes, silently reuse another class's data or bypass access checks to preserve uptime. A real loss of classroom authorization still fails closed. The classroom must be able to start, teach and end without analytics or push services.

## 9. Privacy, authorization and safety

Preserve existing server-side session authorization and child/parent account boundaries. Teachers see only their authorized classes and Vibers. A Viber sees only their own permitted records; parents see only their managed children's permitted records. Do not expose individual performance to the classroom or include private message contents in heatmaps.

Do not add camera, gaze, facial, biometric, emotion or hidden attention monitoring. Do not publicly rank Vibers, penalize silence or disconnects, or require additional personal data for a heatmap. Retain data under existing applicable policies; assess new collection before implementing it. No new recording is required.

## 10. After class

Reuse the existing end-class summary and attendance/assessment records. Include reliable aggregate attendance and activity results if available; preserve access to authorized individual evidence. Stop live updates when the session ends. Do not require a separate reporting engine or perfect historical analytics to finish a class.

## 11. Scope and acceptance gates

### Initial delivery — essential

- [ ] User-facing Viber/Vibers naming is consistent; standalone V3 uses canonical account identity without mandatory student records, and existing institutional compatibility is preserved.
- [ ] The existing classroom join, leave, audio, hand raise, chat, slide and activity paths remain usable.
- [ ] One Vibers control opens the roster and class heatmap without shrinking or leaving the teaching canvas.
- [ ] Selecting a tile opens individual detail in the same workspace; return/close takes one action.
- [ ] Class counts and individual details match actual available records. Unknown, unanswered and incorrect are distinguishable.
- [ ] Refresh, reconnect, empty classes, session end and unauthorized cross-class access are tested.
- [ ] Desktop and phone layouts are usable; status is understandable without color alone.
- [ ] Heatmaps do not block teaching when data is stale or unavailable.
- [ ] Relevant repository tests, CI and production smoke verification are recorded before declaring the delivered scope complete.

Optional improvements in section 7 are not acceptance gates for initial delivery. A genuine safety or access-control defect must not be bypassed to meet a release target. Do not claim deferred or unverified features work.

### Mandatory universal V3 acceptance — #2319, #2321 and VibeAssurance #2322

- [ ] Existing eligible school student, teacher, parent and independent accounts, plus a new Google account with no institutional role, enter the approved V3 experience without duplicate profiles or student enrolment.
- [ ] An authorized Teacher can participate as a Viber using the same account, and a Viber without teaching permission cannot host or exercise privileged actions by changing mode or institutional role.
- [ ] Standalone admission, discovery, communication, attendance and learning history use canonical account identity, including leave, rejoin, termination and cross-device recovery; no synthetic student records.
- [ ] Suspended, anonymized, unauthenticated and unauthorized actors are denied as applicable. Unknown age, guardian restrictions, private records, school isolation and rejected admission remain protected by server-side checks.
- [ ] Verify real browser journeys, backend responses, persisted account-linked records and negative authorization tests with isolated fixtures. VibeAssurance must record exact candidate evidence; static checks alone cannot certify these gates.

### End-to-end release verification matrix

Run the applicable checks against the actual candidate revision, using distinct authorized test accounts (teacher, at least two Vibers, an outsider and a guardian-managed identity where that flow is supported). Use existing fixtures and test tooling; do not invent production data or use real children's records for test fixtures. Record observed outcomes, not just assertions that tests exist.

| Scenario | Required result |
| --- | --- |
| Teacher starts an empty or rehearsal class | No analytics prerequisite; no false Vibers, attendance or persistent chat group from preview. |
| Two Vibers join | Same authoritative roster in both views; joined vs connected clearly distinguished; current presentation visible. |
| Viber A raises hand; Viber B submits an answer | Correct independent tile states; counts reconcile with the relevant roster/activity. |
| Teacher reveals/marks an activity | Pending, unscored, incorrect and correct results are not conflated; no premature answer disclosure. |
| Select Viber A then Viber B | Correct scoped individual evidence; no leaked or stale detail from A; back/close in one action. |
| Refresh, connection loss and reconnect | Recover the current authorized lesson; no duplicate Viber, attendance interval or activity submission; microphone stays under existing permission and user control. |
| Leave, removal, revocation and foreign classroom access | Voluntary rejoin follows existing rules; removed/revoked/outsider reads and writes denied; private data cleared on authority/account change. |
| Analytics/notification service unavailable | Teaching continues; unavailable status and retry shown, no false activity or fabricated attendance. |
| End class | Existing end-class flow succeeds, live subscriptions stop, authorized historical evidence remains accessible as supported. |
| Desktop and phone | Roster and heatmaps remain accessible and dismissible; canvas and audio stay intact; keyboard and non-color statuses work. |
| VibeChat integration (separate release) | Same conversation/message IDs in both surfaces, no duplicate notification on retry, authorized history after class, moderation and negative access checks preserved. If integration is pending, verify the existing safe chat path instead and explicitly label the integration unverified. |

### Universal V3 launch acceptance (#2319 / #2321 / #2322)

| Scenario | Required result |
| --- | --- |
| Eligible authenticated account with no school/student record | Discover, request admission, join after approval and use permitted classroom controls under its canonical person identity; no artificial student created. |
| Teacher or parent account participating as Viber | Same account/profile/identity; no role conversion, duplicate roster or teaching privilege in another host's room. |
| Two admitted unrelated accounts | Correct isolated membership, VibeChat identity, responses, attendance/history and VibeMesh connectivity; no cross-account data. |
| Pending, rejected, removed or suspended account | Denied unauthorized room content, messaging, media, responses and history; no bypass by invite, refresh, role or alternate device. |
| Underage or age-unknown account / managed learner | Existing age and guardian authority enforced; no adult-only permission from institutional role or Google identity. |
| Existing school, tuition or homeschool learner | Existing scoped participation and history preserved; no access to an unrelated institutional room. |
| Departure, rejoin, class end | Canonical participant identity preserved, attendance deduplicated, admission rechecked, VibeMesh and VibeChat lifecycle consistent, ended class not reopened. |

The failing database scenarios must remain executable release regressions. Preserve the approved V3 interface and record genuine browser and database evidence through VibeAssurance (#2322). A positive route or sign-in result does not establish membership or any downstream capability.

All initial-scope mandatory checks require fresh evidence. Optional extensions are tested only when included. Follow the repository's existing exact-head CI, independent assurance when required, migration and release gates. A passed CI run alone does not establish multi-account production behavior.

## 12. Engineering workflow and change discipline

1. Read AGENTS.md and relevant existing classroom, canvas, identity, attendance, activity and chat contracts.
2. Map each essential requirement to working code, existing components or a demonstrated gap. Do not rebuild working features.
3. Implement the smallest coherent changes that deliver the Viber naming, roster, class heatmap and individual heatmap. Prefer existing components and data; preserve unrelated features and routes.
4. Test against actual session behavior, repair regressions, review the diff, merge when authorized and verify production. Clearly report what is implemented, what is deferred and what remains unverified.
5. Keep this file as the canonical product contract; avoid creating one specification, engine, table or service for every capability.

### Freeze and change control

The initial scope is closed to speculative additions. Implementation findings may refine an existing contract or repair a demonstrated gap without expanding the user journey. New features, schema/authority changes beyond the minimum, or new product surfaces require a specific justification and applicable repository approval. Do not convert optional work into release blockers. Maintain one requirement-to-evidence map in the existing PR/mission record; do not create a competing governance workflow. Changes to this contract must identify the reason and affected acceptance checks.

Document completeness means the required behavior, boundaries, ownership, failure handling and acceptance tests are defined. It does not mean code is implemented, tested, certified, merged or deployed. Those claims require current repository and runtime evidence.

Decision rule: if a change does not simplify classroom participation, help the teacher understand real classroom evidence, or resolve a demonstrated reliability or safety gap, it is not part of this update.

### Release scope decision — 29 November 2026

Assessment remains in scope: expose recorded live responses and existing workbook review status, including after class. Compute correctness only for exact explicitly keyed choices; polls, free-text responses and written-work review are not automatically scored. A response that is not recorded is not an incorrect answer. No new assessment, identity or attendance store. The existing first-join timestamp is evidence of joining; continuous attendance intervals and connection status require an authoritative lifecycle source and must remain unavailable until verified. Do not mislabel joining as continuous attendance. Formal exams, report cards and advanced analytics remain separate. This supersedes the earlier proposed deferral of assessment in PR #2200; it does not waive release gates.

### Presence implementation clarification

The existing participant row stores observed classroom-sync intervals. The authorized join and existing foreground sync supply server-clock observations (no new polling or identity). Writes are rate limited to one per four seconds per participant; gaps greater than twelve seconds are not counted. Presence-only writes do not broadcast invalidations. Connection labels indicate recent sync, interrupted sync, unknown, or ended, not media connectivity or attention. Pre-migration sessions have no invented history. Attendance is an observed estimate, not an official register; hidden-tab or network gaps remain unobserved. Only the authorized host can access individual intervals. The observed duration is projected from the same canonical intervals in each shared teacher roster update. The detailed interval list is an explicitly labelled on-demand snapshot; opening a Viber detail does not add periodic requests.
