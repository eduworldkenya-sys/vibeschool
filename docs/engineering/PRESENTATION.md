# PRESENTATION — Canonical Live Teaching Delivery Contract

Version 1 • 29 November 2026 • Proposed canonical contract. Implementation, release and production certification are separate.

## 1. Purpose and ownership

Presentation answers one question: what is each authorized Viber seeing right now? It connects creation to delivery. The teacher can begin with nothing, present any supported teaching material, teach naturally, switch to a demonstration and return without losing position or interrupting audio. Preparation, preview and a slide deck are optional.

One existing classroom session authority owns the published program. No new presentation engine, canvas, renderer, slide database, session, identity, signaling service, permissions system, or assessment authority. Reconcile this contract with [Live Classroom](live-classroom.md), [Live Production Studio](LIVE_PRODUCTION_STUDIO.md), [Teaching Library](../curriculum/TEACHING_LIBRARY_LINKAGE.md), [shared teaching tool foundation](../architecture/SHARED_TEACHING_TOOL_FOUNDATION.md), and the applicable Foundation, Canvas, Slides, Whiteboard, Resources, Viber and VibeClass contracts at the implementation head. Preserve existing content release, school, tuition and open-class authorization and post-secondary visibility boundaries.

| Layer | Owns |
|---|---|
| Canvas | Composition, object editing, rendering, coordinates and tools |
| Slides | Ordered deck, stable slide identity, private notes and navigation |
| Whiteboard | Free-form teaching content and drawing state |
| Resources | Authorized retrieval, import, versions and reuse |
| Presentation | Explicit public program, transitions, checkpoints, recovery and presentation controls |
| VibeClass | Session lifecycle, participants, admission, audio and communication |
| VibeStudio | Optional preparation, private rehearsal, sequencing |
| Assessment | Question/answer authorization, attempts and grades; no parallel scoring |

## 2. Existing authority map

- `LiveClassroom.tsx` and the existing scoped classroom command RPC (including scheduled-session compatible paths): authoritative room version/current prompt, publish, slide_update, get, present, room history, access checks and reconnect. Extend existing commands rather than adding a parallel broadcaster.
- `LiveSlideProtocol.ts`: bounded public projection and validation, private notes excluded, encoded visual and demonstration content. Reuse the existing protocol and server validators; preserve compatibility with saved decks and existing Mini slide consumers.
- `LiveSlideCanvas.tsx`, `EditableSlideCanvas`, existing board/tool renderers and `SharedPrompt`: shared content rendering and editing. Preview and program render the same authorized public projection; never expose the private draft object as the program.
- `LiveCurrentSlideEditor.tsx`: explicit current-slide live edit with debounce, optimistic expected-body comparison, pending draft recovery and feedback. The migration `20261127173000_live_classroom_slide_update.sql` adds the scoped update operation. Verify actual migration/flag state; source is not production proof.
- `LiveStageInk.tsx`: existing prompt-scoped annotation revision and contribution approval. Learner proposals stay private until teacher approval.
- `LiveContentDrawer`, `LiveResourcePicker`, `LiveStudioFiles`, `LiveFilePresentation` and existing reading surfaces: authorized material paths. Reuse rather than bypass.
- `LiveVoice`: session-scoped voice lifecycle, independent of teaching content. Preserve approved provider configuration and consent; do not change media-provider selection in presentation work.

## 3. State and explicit intent

Three states, one engine:
1. Edit: private draft, notes, future slides and resource browsing. Autosave does not publish.
2. Preview: optional private rendering of the exact proposed public projection. No learner access or program revision change.
3. Program (Now showing): last authoritative acknowledged content, visible only to currently entitled Vibers. An active classroom may have no presented content.

Present is an explicit action. Selecting a thumbnail, opening a resource, switching a private tab, rehearsing, editing a draft or reconnecting does not present. Next/Previous in the public navigation context are deliberate presentation actions; private navigation is clearly labeled. Avoid obligatory Preview -> Present steps: allow direct Present where content is ready.

Live editing is explicitly entered for the current scene. Clearly show Live edit, pending, shared, offline, conflict and failed states; changes apply to the same current scene identity after authorization and acknowledgment. Private editing remains default for other content. Stop live editing on room/scene switch, loss of authority or end; preserve recoverable private changes without silently publishing them on reconnect. No automatic replacement of a conflicting remote edit. Saved original/deck changes are separate from live program changes; preserve private notes and exact history.

Use existing room and prompt IDs, resource version/revision and stable slide/scene identifiers where available; distinguish current program identity from private selection and from history occurrence. Where stable identity is absent, repair the owning Slides/room contract with evidence; do not infer identity solely from slide number, matching text or equal deck length. Program mutations use authorized expected revision/current identity, validated payload and idempotent retry semantics. The acknowledgement must identify the actual applied content; stale, out-of-order or wrong-room replies must not update displayed state.

## 4. Content capability matrix

| Material | Native presentation | Editing / interaction |
|---|---|---|
| Slide | Canonical public composition | Private or explicitly live edit where supported |
| Whiteboard | Existing board renderer and state | Live drawing, undo/redo and explicitly authorized contributions |
| PDF / image | Existing authorized original file/page renderer | Zoom and annotation; no implicit lossy conversion |
| Textbook / notes | Authorized section/version or existing safe projection | Reading position, annotation where supported |
| Interactive object | Existing versioned tool renderer and validated state | Teacher demonstration; learner interaction only by explicit grant and supported mode |
| Quiz / exercise / poll | Existing activity projection | Existing response/reveal and scoring authority; no answer key leakage |
| Video / audio | Native synchronized media where verified | Play, pause, seek; handle browser autoplay and audio routing |
| Screen share | Optional consent-based browser capture where supported | Start/stop, clear sharing status; never capture private UI by default |
| Blank | Deliberately blank public teaching stage | Session and audio continue |

This matrix is a target contract, not a claim every row is implemented. Verify capabilities and authorization before exposing each action. Unsupported or invalid content receives a truthful accessible fallback; do not fake a renderer, discard content silently, or weaken file/asset limits. Native presentation is the default; screen sharing is optional, never a prerequisite for teaching.

## 5. Controls and space

Default classroom stage is the largest available canvas. No compulsory dual monitor, permanent preview pane, permanent slide rail or nested management screen. Reuse canonical design tokens, controls, floating panel/overlay primitives and canvas tools. Desktop controls can move, resize where appropriate, minimize or dismiss without reflowing the stage. Phone uses compact safe-area/keyboard-aware overlays. Show only relevant controls, with SVG icons, accessible names, tooltips and keyboard/touch equivalents. Keep Now showing and clear private/live status discoverable without occupying unnecessary height.

Core actions: Present, Next, Previous, Jump, Preview, Edit live, Return, Fullscreen. Contextual tools: annotate, pointer, spotlight, zoom, reveal, freeze, blank, media play/pause/seek. Optional transitions default to instant; respect reduced motion and never block a teaching action. Reuse canvas operations for geometry, pointer and reveal, not duplicate their state. Distinguish teacher-local zoom/pan from explicitly shared focus/viewport. Freeze holds last program while editing privately; Blank deliberately replaces public view temporarily; neither pauses microphone nor ends session. Room pause is a distinct existing VibeClass action with its own semantics; do not relabel it as Freeze.

Common action budgets from active teaching: next/previous 1 action; return to interrupted scene 1; present selected compatible content 1; private preview then present at most 2 after selection; close overlay 1. Opening resource or control menus does not force route change, scroll the whole app or close an active editor. Dragging is optional. Preserve unsaved changes and return focus on dismissal.

## 6. Switching and checkpoints

Before an intentional interruption, retain the existing authoritative scene/checkpoint identity, exact rendered revision, relevant public reveal/annotation state and viewport, plus teacher-private slide selection and draft separately. Switch to board, resource, interactive demonstration or activity without destroying the original. Return to the precise interrupted scene with its relevant state. Support nested interruptions only to the extent useful; no confusing history stack UI. Avoid selecting a one-slide resource or a different deck merely because numbering matches. Preserve original content and annotation scope across return; if existing republish semantics generate a new prompt ID, explicitly maintain correct checkpoint and ink association in the owning authority. Do not blindly replay a history prompt, create duplicate grading attempts or reuse stale asset grants.

History review is private unless the teacher deliberately presents an authorized historical scene. A Viber's independent reading viewport is not a shared teacher command. Return-to-scene must not mutate prior assessment responses or lesson completion evidence.

## 7. Synchronization, privacy and reliability

Use the existing room-scoped authorized get/command path as source of truth. Existing private realtime invalidation signals cause authoritative fetches; bounded adaptive polling remains fallback. Do not transmit private drafts, answer keys, notes or permissions through realtime broadcasts. Recheck membership and active host authority for each read/write, including scheduled sessions; revocation/end immediately blocks delivery and clears protected cached data. No elevated client privileges.

Apply monotonic room/presentation revisions; reject stale/duplicate/wrong-scene writes. Serialize/coalesce only operations that can safely be coalesced. Use scoped incremental updates for interaction/ink/viewport when supported and periodic authoritative snapshots; do not send entire documents on every pointer movement. Separate ephemeral pointer presence from durable teaching state. On reconnect, foreground, late join or refresh, obtain current authoritative program and applicable annotation/media state, not replay all prior commands. Retain permitted teacher-private work; do not automatically publish queued edits. Display real connection/ack status. A failed fetch or rejected change leaves last authorized acknowledged content visible only while permitted, not a fabricated success.

Voice and presentation have independent lifecycles: switching, previewing, freezing, blanking, annotating or changing aspect ratio must not remount voice, request microphone again or alter mute/speaking permission. End/revocation follows the existing voice shutdown path. Screen capture requires explicit user gesture/browser permission and visible stop controls; media autoplay rejection needs an actionable fallback. Do not claim frame-accurate media sync without measured evidence.

## 8. Performance and device targets

Targets for release measurement, not current guarantees: on a defined 4G-like test profile (150 ms RTT, 5 Mbps down/1 Mbps up), already-loaded native slide navigation visibly acknowledges and updates other connected Vibers within p95 1.5 seconds; lightweight overlay opening p95 200 ms after shell load; reconnect/late join current native scene p95 5 seconds after authorized connection restoration. Measure at least 30 transitions and 10 recovery cycles across representative desktop and Android devices; document actual network/browser, payload size, failures and p95. Heavy media gets separate measured startup and seek targets, progressive loading and clear status. Preserve logical aspect ratio and normalized coordinates across viewport sizes. No main-thread blocking imports or unbounded polling/history fetches. Test with a slower constrained network as well; failure should remain recoverable.

## 9. Verified source observations — main 29 November 2026

| Code | Observation | Required improvement / verification |
|---|---|---|
| LiveClassroom.tsx matchesPreparedPage / returnToPreparedSlide | Deck matching uses number, total and content; checkpoint uses sessionStorage and history fallback; return republishes body | Stable scene/checkpoint identity, exact annotation/viewport restoration; test equal-length decks and nested switches |
| LiveClassroom.tsx openContent/openSlides | Opening controls clears editingBoard and other state | Preserve context with canonical overlay and explicit mode changes only |
| LiveClassroom.tsx production panel | Private next/preview and program paths exist; alternative UI paths remain | Consolidate controls without forced dual monitor or duplicate renderers |
| LiveCurrentSlideEditor.tsx | 500 ms debounce, pending state in sessionStorage; canEditCurrentSlide excludes assessment/photo and unsupported encodings | Maintain conflict guards; verify supported types, recovery, typing, close/refresh and no private leakage; don't bypass exclusions |
| LiveStageInk.tsx | Prompt-scoped revision, 2.5-second polling and explicit Share marks/Submit drawing | Preserve approval; improve feedback/sync where needed using existing authority; test return/reconnect |
| LiveClassroom.tsx refresh/accept | Scoped get, version ordering, private realtime invalidation, adaptive polling | Retain; test delayed responses, reconnect, late join, revocation and performance at real class size |
| LiveSlideProtocol.ts | Explicit public projection removes notes; server update migration exists | Preserve public allowlist and validators; verify exact-head migration, feature flags and real learner view |
| LiveClassroom.tsx / LiveVoice | Voice component keyed by room in existing layouts | Measure uninterrupted voice across all presentation transitions; no provider replacement |

Re-read current main and concurrent PRs before implementation. These are source observations, not verified production failures or certification. Older design documents may describe historical limitations; check actual code, backend and flags before asserting availability.

## 10. Delivery priorities

P0 — one authoritative program and shared renderer; explicit private/public boundary; compact canvas-preserving controls; stable switching/return checkpoints; safe live edit and annotations; existing resource presentation paths; reconnect/late join, access, voice continuity, mobile and exact-head tests. Preserve current working functionality and retire redundant routes only after parity. No placeholders or speculative new engines.

P1 — contextual pointer/spotlight/zoom/reveal/freeze/blank, supported native mixed-media and media playback synchronization, measured bandwidth improvements, accessible transition preferences. Reuse owner capabilities and enable only after verification.

P2 — optional screen sharing and richer transitions when supported and justified; not a dependency for the initial teaching release. Recording/export follow the separate existing consent/recording scope. No mandatory production studio or new media stack.

## 11. Acceptance gates

1. One program authority, one shared renderer family, no new identity/session/storage/assessment authority. Map all affected paths and backward compatibility.
2. Teacher privately edits/previews next slide and opens resources while a real Viber sees unchanged current content; explicit Present updates only authorized public content after acknowledgment.
3. Slide -> board -> interactive tool -> return, including nested interruptions, equal-length decks, duplicate titles, reordered slides, annotated and scrolled content. Restore correct scene and position; no accidental extra assessment or lost notes.
4. Live edit typing, rapid updates, conflict, failed acknowledgment, offline, close, refresh, scene switch and end. No caret jump or auto-publish on reconnect; preserve original and private drafts; deny wrong room/version and unsupported body.
5. Host annotation and approved Viber contribution; unapproved marks invisible to other Vibers. Return and late join restore correct annotation scope; stale revision denied.
6. Join late, refresh host/Viber, drop realtime, reconnect, reordered/duplicate commands, hidden-tab foreground, revoked participant and ended room. Current authoritative content restored; private payloads absent.
7. Confirm microphone/voice connection, mute and speaking rights unchanged while switching, previewing, editing, freezing and blanking. End/revocation closes voice according to existing contract.
8. Desktop and phone: stage bounds unchanged by overlays, no forced route, correct aspect and coordinate mapping, touch/keyboard/screen reader access, reduced motion, focus restoration and click budgets.
9. Test authorized PDF/photo/textbook/tool/activity paths, invalid or expired file/version, missing renderer, rejected autoplay/capture permission where applicable; truthful fallback, no private assets or answers exposed.
10. Record measured latency, payload, reconnect, device and error evidence against section 8; repair regressions rather than accepting unmeasured claims.
11. Follow AGENTS.md and Cyborg: exact current-main candidate, scope reconciliation, targeted regression tests plus existing live/canvas/slide/ink/resource/voice tests, typecheck/lint/build, required exact-head CI, applicable migration and security approval. Merge only verified candidate; actual authorized teacher and Viber production checks and deployment evidence separate. No documentation-only claim of implementation/readiness.

## 12. Design references

OBS Studio Mode inspires optional private Preview/Program separation; PowerPoint Presenter View inspires private notes and upcoming content; Google Slides and Zoom inspire compact presenter controls, annotations and maximum stage; Nearpod inspires teacher-controlled pacing and learner participation. These are design patterns, not dependencies or parity claims. See [OBS documentation](https://obsproject.com/kb/), [Microsoft PowerPoint support](https://support.microsoft.com/powerpoint), [Google Slides help](https://support.google.com/docs/), [Zoom support](https://support.zoom.com/), [Nearpod help](https://nearpod.zendesk.com/), [MDN screen capture](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Capture_API), [MDN autoplay](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay), [Supabase Realtime](https://supabase.com/docs/guides/realtime), and [WCAG 2.2](https://www.w3.org/TR/WCAG22/). Validate relevant technical constraints during implementation.

## Final rule

The teacher owns what is presented; the canonical room owns what is actually shared; the canvas owns how it renders. Teaching must remain immediate, private preparation must remain private, and a Viber must receive the correct authorized program without interrupting the lesson.

## Normative design acceptance amendment — 30 November 2026

Inherit [Foundation](../product/FOUNDATION.md) and [Canvas](../product/CANVAS.md) design acceptance. Preserve existing authorized room/program commands and projections, not rejected control layouts. Use familiar independent icon-first presentation controls and contextual overlays, without permanent panels, mandatory dual monitors, nested settings or redundant icon labels. Opening or using private Text, Draw, Shapes, Instruments or Media tools must not resize, reset or publish the program. The actual rendered public output must faithfully represent supported edited content, including rich-text formatting; do not substitute an old text form or incompatible public renderer.

Acceptance requires real teacher/Viber browser evidence of private edit/preview, explicit publication, visible formatted text and manipulated objects, annotated scene switch and return, tool dismissal, audio continuity and reconnect. Compare the actual control and canvas states to the owner-approved reference; green CI without the approved live interaction is insufficient. Explicit state-changing or consequential actions remain unambiguous.
