# VIBECLASS — Canonical Live Classroom Integration

Version 1 | 29 November 2026 | Proposed canonical integration contract; documentation is not implementation or production certification.

## 1. Purpose and ownership

VibeClass is the live teaching environment from explicit Go Live to acknowledged End Class. The teacher teaches natively inside VibeClass, with or without prepared materials and with zero Vibers if permitted by the existing host authorization. A learner is called a Viber in user-facing classroom language (plural Vibers); preserve existing identity, schema, protocol keys and permissions.

One classroom session authority, one identity per participant, one canonical canvas/renderer family, one resource picker, one presentation authority, one communication path and one active authorized audio lifecycle. No duplicate engines, classroom databases, identity systems, editors, assessment systems, chat or permission models.

| Contract | Owns |
|---|---|
| Foundation | Shared design components, overlays, infrastructure and invariants |
| Canvas | Composition, object manipulation, direct instruments, transactions and rendering |
| Slides / Whiteboard | Sequence and free-form teaching content respectively |
| Resources | Authorized discovery, import, reuse and versions |
| Presentation | Explicit public program, switching, private preview and recovery |
| VibeStudio | Optional preparation, production and local rehearsal |
| Viber | Identity, participation, attendance evidence and assessment heatmaps |
| VibeChat | Authorized classroom and private communication |
| VibeClass | Session lifecycle, admission, teacher controls, audio lifecycle and integration |
| Existing assessment / Lesson Plan | Actual learning evidence and instructional authority, not duplicated |

Reconcile these contracts at the implementation head; pending RESOURCE (#2203), PRESENTATION (#2204), VIBESTUDIO (#2206), Viber (#2200), Foundation/Canvas and VibeChat work are not assumed merged. Preserve [live-classroom.md](live-classroom.md) as historical technical evidence and established safeguards; reconcile conflicts in their owning contract rather than inventing parallel policy. Preserve post-secondary mute and all school, tuition, scheduled, open-class and homeschool admission rules.

## 2. Existing infrastructure — extend, do not replace

- app/onlineteacherv1/page.tsx, VibeClassLaunch.tsx, VibeClassRoom.tsx: minimal independent Go Live entry and live shell.
- LiveClassroom.tsx: existing scoped room command, authoritative version/current prompt, private realtime invalidation, authorized polling fallback, draft workspace, invitation, waiting room, host/participant admission, recovery and end.
- LiveSlideProtocol, SlideCanvas, EditableSlideCanvas, board/tool renderers, LiveStageInk: existing content and public projection paths.
- LiveTeachingLibrary, teacher_materials/material_versions, teacher_workspace and existing resource/file commands: prepared and private/session assets.
- LiveVoice / MeshLiveVoice: existing VibeMesh WebRTC default in source; Daily only if explicitly enabled by approved configuration. Do not silently activate a provider or modify consent/permissions. Actual production flag, signaling, TURN and connection state must be verified separately.
- ClassroomManager, participant projection, LiveWorkbook, LiveClassChat, EndedTeacherWorkspace and existing assessment/attendance paths: reuse authorized evidence and communication, not a new roster or grade engine.

## 3. Classroom lifecycle

1. Go Live directly creates or resumes an authorized existing room. The public standalone entry remains Go Live only until owner approves adding optional preparation. No mandatory setup form, title, school, class, slide, Viber, resource or lesson plan for an eligible independent host. Do not bypass server authorization. Scheduled/school rooms retain actual booking/class eligibility.
2. Invite using the existing room link; share by deliberate copy/share. A link is not an access grant. Open rooms use existing waiting-room admission; scheduled and school contexts retain exact authorized membership. Admission, decline and revocation are server-checked; stale lists are not proof of access.
3. Teach immediately using the full canvas, native presentation and optional audio. Show a truthful live/paused/offline/reconnecting state. Opening tools, previews, chat and roster never changes the public program or disconnects audio.
4. Interact via raised hands, teacher-controlled speaking, chat, approved contributions, activities and authorized assessment. No mandatory interaction or attendance threshold.
5. End Class is deliberate, confirmed and server-acknowledged. On failure remain in truthful pending/error state with safe retry; do not pretend ended or create another room. On acknowledged end, revoke active delivery/speaking access and stop tracks, connections and session subscriptions through existing lifecycle, preserving authorized history and evidence.
6. Show a compact actual lesson summary (shared content, activities actually run, available response/evidence totals, authorized resources and follow-up). Distinguish joined, present now and attendance duration; unknown evidence remains unknown. Do not fabricate scores or participation. Preserve reusable materials privately. No automatic publication, recording or next lesson.

## 4. Icon-first interface — mandatory design rule

Recognizable action controls in compact teaching toolbars, docks, roster rows and canvas controls use a familiar consistent canonical SVG icon, not an icon plus a permanently repeated word. Use existing icon system (Lucide where already canonical), one shared icon-button/tooltip component and established design tokens. Do not implement one-off hover logic per feature. Toolbars should be visually quiet, compact and discoverable. Do not replace all labels indiscriminately: retain clear text for Go Live, End Class, consequential/destructive actions and confirmations, critical status/errors, ambiguous controls, forms, menu/popup headings and actions whose meaning depends on context. Names, numbers and essential evidence are not redundant labels.

| Control | Default compact view | Contextual name/action |
|---|---|---|
| Raised hands (teacher) | Hand SVG + actual nonzero pending count; active state | Raised hands (N); opens pending list |
| Raise/lower hand (Viber) | Hand SVG; pressed/raised state | Raise hand / Lower hand; one tap toggles |
| Microphone | Mic/MicOff SVG with real mute/connection state | Mute / Unmute or permission-specific status |
| Vibers | Users SVG + authorized count with correct semantics | Open Vibers, waiting room and actual evidence |
| Chat | Message SVG + actual unread count when supported | Open classroom chat |
| Invite | Link SVG | Invite Vibers / copy authorized link |
| Slides / board / resources | Familiar presentation, pen, folder SVGs | Open owning workspace |
| More / fullscreen / retrieve dock | Standard ellipsis, maximize/minimize, chevron | Relevant explicit action |

Desktop: tooltip on pointer hover and keyboard focus, no activation by hover. Accessible name always available to assistive technology; use native buttons and meaningful aria-label, aria-pressed for toggles, aria-expanded for popups, and descriptive text where needed. Decorative SVG is aria-hidden. Tooltip is dismissible (Escape), hoverable and persistent while hovered/focused; avoid title-only tooltips. Mobile: first tap performs the expected action or opens the named popup; no mandatory first tap just to discover label. Optional long press or accessible controls help explains icons without activating actions; long press is never the sole discovery/access path. Provide an optional labeled-controls accessibility preference through existing settings if needed, not a new account authority.

Aim for 44 x 44 CSS-pixel touch targets even with compact 20–24px glyphs; meet WCAG 2.2 target size, contrast, focus and keyboard requirements. Never communicate mute, connection, hand or admission solely by color. Show real count/state with accessible text and restrained live announcements, no fabricated counts or constant repeated announcements. Do not shrink hit targets to gain canvas space. Critical disabled state explains why via accessible nearby feedback. Tooltips and popups do not reflow the stage or cover their trigger unnecessarily.

Raised hand is a persistent request, not a temporary decorative reaction. Use existing needsHelp/acknowledgment authority; do not invent another hand store. Count actual authorized outstanding requests, not all who have ever raised a hand. Teacher taps hand icon to see requesters and available actions, acknowledges through existing command; granting speech is separate, explicit and never automatically activates a Viber microphone. Viber can lower own hand. Pending/failure/reconnect state remains truthful; do not optimistically clear without reconciliation. Preserve request state on late join/reconnect and avoid double-counting. Acknowledge ordering based on actual timestamp only if available; don't invent request times.

## 5. Canvas-first design and teaching

Use the owner-approved blue/light visual direction, canonical theme tokens and full available stage, not hardcoded deep navy or decorative management chrome. Keep compact status and explicit End Class discoverable. No permanent sidebar, compulsory slide rail, dual preview panels or stacked management UI. Toolbar and noncritical controls hide/retrieve easily; keep critical session controls reachable. Use shared draggable/resizable/dismissible contextual popup infrastructure with safe viewport bounds, focus return, keyboard/touch alternatives, mobile safe-area/keyboard support and one bounded scroll region when necessary. No full-page scrolling during teaching. Preserve logical canvas dimensions, active object, selection, draft, undo history, public scene and audio while opening/closing any tool.

Use canonical native canvas for slides, whiteboard, PDFs/photos, interactive instruments, text and activities when supported. Native presentation synchronizes authorized content/state, not a continuous video of the teacher screen; private interface never automatically appears to Vibers. Screen sharing is optional for external apps and websites, only with supported browser capture, explicit user permission, visible sharing state and stop controls. Video likewise optional and only enabled when verified. No fake controls for unsupported media.

Teacher can switch from a slide to board, interactive demonstration or authorized resource and return to exact scene, revision, relevant annotations and viewport; follow Presentation checkpoint contract. Private creation and preview never change public output. Explicit Present or deliberate public Next/Previous updates after server acknowledgment; live editing is explicit, uses current authorized scene and existing validation. Preserve accessibility and learner independent viewing where supported.

## 6. Audio, connectivity and admission

Reuse existing VibeMesh WebRTC voice integration as default source direction. Do not enable Daily fallback unless approved and explicitly configured. No provider-specific UI required for ordinary operation. One-tap mic toggle once permissions exist, clear pending/listening/muted/speaking/disconnected state, browser permission and autoplay recovery, appropriate speaker/device controls and low-bandwidth audio-only teaching. Join listening without requiring camera or microphone permission. Teacher controls who may speak; participants start muted and voluntarily enable mic only after grant. Lowering a hand/acknowledging it is not speech permission. End turn/revoke prevents publication and releases relevant tracks. Do not confuse local camera preview or mic permission success with transmitted media.

Opening chat, slides, board, resources, preparation or switching program must not remount voice, reconnect, change mute or grant status. Network drop/reconnect restores authorized room/program and audio using existing bounded recovery; retain mic-muted safety on uncertain permission or reconnect. Recheck actual membership and provider token/signaling grants; no access from invite URL alone. Verify actual remote audibility on separate accounts and real devices, not just successful signaling.

Existing private realtime messages are invalidation signals, not content or admission authority. Authorized scoped get/command is authoritative; adaptive polling remains fallback. Reject stale/wrong-room revisions, serialize conflicting mutations, reconcile ambiguous retries, stop/clear on revocation. Late join fetches current program and relevant state; never replay a history of public mutations. Separate browser online flag, backend synchronization and media connectivity; do not present an online browser as proof of live connection. A joined roster is not current presence or duration. Preserve private drafts through appropriate scoped storage. Do not expose protected content after sign-out/revocation. No automatic publishing queued private work on reconnect.

## 7. Communication, participation and evidence

One VibeChat authority and one Viber identity. Use existing authorized classroom chat, private messaging, typing/unread state and teacher moderation where supported. No duplicate messenger or external contact requirement. Protect private messages, teacher notes, answer keys, draft work and minors' data from unrelated participants. Teacher opens the roster, waiting requests, raised hands and evidence through contextual views; reuse ClassroomManager and pending Viber contract instead of copying roster logic into another store.

Heatmaps derive from actual scoped activity and assessment records. Explicitly distinguish attendance/connection, hand requests, activity response, scored evidence and unknown. No scoring of free text/polls by inference. No attendance duration without actual intervals or equivalent verified evidence. No fabricated rankings, synthetic participation or automatic completion. Formal exams/report cards remain their own authorities. Simulated rehearsal must not generate real Viber data.

## 8. Source observations — main inspected 29 November 2026

| Source | Finding and required action |
|---|---|
| VibeClassLaunch.tsx, onlineteacherv1/page.tsx | Minimal Go Live already exists; preserve it and existing server permission checks |
| VibeClassRoom.tsx:76–80 | Learners, Invite, Chat, Hands, More repeat text beside icons; replace in compact dock with accessible icon-first shared controls; retain meaningful counts |
| VibeClassRoom.tsx:90–94 | Hand acknowledgment and waiting room exist; retain actual authority, keep clear labels inside consequential/contextual popup actions |
| VibeClassRoom.tsx:21–50,86 | Anchored single popup with resize/outside handling exists; converge to Foundation overlay, preserve focus and implement mobile alternatives |
| VibeClassRoom.module.css | Multiple cascaded shell styles, wrap/padding, hardcoded gradients and colors; converge tokens and full-stage constraints without undersized targets |
| VibeClassRoom.tsx:53–67 | Timer is local view elapsed, not authoritative class start or attendance; retain accurate semantics; do not introduce deferred timer |
| LiveClassroom.tsx:1341–1400,1619–1633 | Minimal shell and legacy/scheduled layouts coexist, ended workspace already exists; converge shared interaction incrementally, preserve context-specific permissions and actual evidence |
| LiveVoice.tsx export | VibeMesh default and explicit Daily flag fallback exist in source; verify deployed flags, audio and end/revocation; no automatic fallback activation |
| LiveClassroom.tsx refresh/accept | Private invalidation and version-aware scoped fetch exist; retain, test slow/reordered/revoked and media-state truthfulness |
| LiveClassroom.tsx participant projection | needsHelp boolean and joined roster available; no inferred presence duration; reconcile #2200 with actual evidence |

Observations are code evidence, not production failures or proof of live commissioning. Re-read exact implementation head, concurrent PRs, migrations and actual feature flags.

## 9. Implementation order and scope

P0: preserve direct Go Live and authorized admission; canonical compact icon toolbar and popup; full canvas; native teaching and explicit presentation; hand/roster/chat integration; VibeMesh voice continuity and mute/recovery; PDF/photo and exact checkpoint return; end and actual summary; mobile/desktop and negative authorization tests. Do not remove a working legacy path until equivalent authorized behavior is verified.

P1: approved optional Studio entry/handoff, actual Viber heatmap/assessment evidence, contextual interaction refinements, accessibility and measured low-bandwidth improvements. Viber assessment remains in scope as agreed; no duplicate assessment engine or unverified analytics.

P2: optional supported camera/screen share, advanced production, recording/replay/export only after explicit authorization, consent and verification. No AI feature, compulsory recording or speculative media infrastructure. Preserve 28 November deferral in #2168: standalone reflection, next-lesson preparation integration and classroom-opening timer after December launch; keep existing school reflection and first-shared-page timer. Do not use deferrals to waive required reliability.

## 10. Acceptance gates and measurable targets

1. Start authorized blank class in one Go Live action from approved entry; no minimum Vibers/preparation. Resume correct active room after refresh; deny cross-mode and unauthorized creation/admission; no duplicate room after repeated action.
2. Common icons show no repeated persistent text, have keyboard/screen-reader names, accurate state and accessible tooltip; verify hover, focus, Escape, touch and optional labeled discovery. 44px target goal, WCAG contrast and focus. End Class and consequential confirmations remain explicit. No hidden unsupported actions.
3. Hand request -> accurate count -> open roster -> acknowledge; lower own hand, reconnect, simultaneous requests and denied grant. No auto unmute. Verify actual authorized state with two separate accounts.
4. Stage bounds unchanged when opening/closing/moving tools; keyboard and phone safe areas, no body scroll, no selection/draft loss; common tool opening one action, overlay dismissal one. p95 overlay paint <= 200ms after shell load on defined device profile.
5. Native slide/board/tool/resource/activity delivery with private preview unchanged; exact return including ink; late join/current state and wrong-room/expired asset denial. Existing Presentation targets apply (p95 native update <=1.5s and recovery <=5s on defined 4G-like profile), not current measured claims.
6. Teacher and Viber audio in real authorized accounts: listen, deliberate mic grant/mute, no interruption when switching tools, network loss/permission denial/recovery, reconnect safe mute, end/revoke closes access. Measure actual remote audio and errors, not just local mic permission. Do not claim unsupported media.
7. Chat/typing/unread, waiting room, participant and assessment views respect permissions. Negative tests for outsider, revoked member, wrong room, teacher-only data and private answer leakage. Actual evidence vs unknown, no fabricated attendance or grade.
8. End class server acknowledgment, failure/retry, all participant/media cleanup, protected history and accurate summary; no accidental recording, publishing, new session or evidence from rehearsal.
9. Full 40-minute teacher-only Grade 4 fractions scenario (12 slides, 3 activities), then real teacher/Viber multi-device scenario. Measure common latency on desktop/Android with 150ms RTT, 5 Mbps down/1 Mbps up and a constrained profile; record actual p95, sample sizes, errors and limitations. Include mobile keyboard, refresh and accessibility. Targets are test expectations, not launch claims.
10. Governed release under AGENTS.md/Cyborg, reconcile exact-head overlapping PRs, existing classroom, voice, chat, slide/board, ink, resources, lesson bridge and relevant Viber tests; add real browser/authorization regressions, typecheck/lint/build, required CI, migration/production review and exact-head merge. Verify production flags and authorized teacher/Viber journeys; report actual evidence and unresolved blockers. Documentation alone does not establish implementation, merge or availability.

## 11. Research references

- [Zoom non-verbal feedback](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063323): persistent raised hands, reaction counts and host acknowledgment patterns.
- [Teams meeting controls](https://support.microsoft.com/en-au/teams/meetings/use-meeting-controls-in-microsoft-teams) and [keyboard shortcuts](https://support.microsoft.com/en-us/accessibility/teams/keyboard-shortcuts-for-microsoft-teams): contextual actions and accessible alternative operation.
- [Nearpod Live Participation](https://support.renaissance.com/s/article/Teach-in-Live-Participation-mode-with-Nearpod-1752690133172?language=en_US): teacher-paced native teaching and real activity responses.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and [hover/focus guidance](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus): tooltip persistence/dismissal, keyboard, accessible names and targets.

Patterns are inspiration, not external dependencies or claims of feature parity.

## Final rule

One live classroom, maximum teaching space, familiar icons without redundant words, explicit actions, reliable voice and native synchronized content. Every existing canonical system retains its responsibility. The teacher teaches; VibeClass coordinates.

## Normative design acceptance amendment — 30 November 2026

Inherit [Foundation](../product/FOUNDATION.md) and [Canvas](../product/CANVAS.md) design acceptance for every classroom tool. Familiar microphone, Vibers, raised-hand, chat, slides, whiteboard and resource icons do not repeat permanent text labels; hover/focus reveals accessible names, tap activates or opens the named popup. Keep real status/counts, explicit Go Live/End Class and consequential prompts. Do not shrink touch targets to save space. Do not reuse a rejected management panel, grouped text tool or legacy editor just to retain its callbacks. The Text tool is independent and edits on the actual canvas with its own contextual floating formatting toolbar; the other tool families remain independently accessible.

Preserve the existing authorized session, audio and document command authorities. An isolated lab may prove an approved new UX without altering production; it is not a replacement classroom or second engine. Integrate only verified interactions. Inspect actual teacher and Viber browser states against the approved reference (including phone/keyboard), exercise real controls, direct typing/formatting, tools, popup close, public projection, chat/hand/mic, scene return and end class. No visual acceptance by CI, mockups, toolbar screenshots or owner silence. An owner-rejected interface remains an open release defect even when functional tests pass. Reconcile #2209 and #2210 as implementation candidates, not proof of all gates.
