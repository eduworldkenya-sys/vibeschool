# VIBESTUDIO — Canonical Preparation, Production and Rehearsal

Version 1 | 29 November 2026 | Proposed canonical consolidation of LIVE_PRODUCTION_STUDIO.md. Specification only; implementation and production verification are separate.

## 1. Mission and boundaries

One teacher, one reusable teaching project, one preparation experience, one existing execution engine. VibeStudio is the private workflow for preparing a lesson, producing teaching materials, arranging the sequence, previewing and rehearsing, then handing the exact authorized project to VibeClass. Preparation is optional; Go Live must remain immediate and able to start with zero Vibers and no prepared material wherever existing host authorization permits. No compulsory school, class, timetable, curriculum, lesson plan, duration, resource count or rehearsal.

Preparation means deciding what and how to teach; production means creating or assembling the material. Both occur in the same workspace, not separate apps. VibeStudio is not a second canvas, slide editor, whiteboard, resource engine, presenter, classroom, voice provider, publishing service, assessment system or database authority. Reconcile with Foundation, Canvas, Slides, Whiteboard, Resources, Presentation, Viber, VibeChat and VibeClass contracts at the implementation head; the pending RESOURCE.md and PRESENTATION.md candidates (#2203, #2204) are not yet merged authority. Preserve the existing [Teaching Library contract](../curriculum/TEACHING_LIBRARY_LINKAGE.md), [Live Classroom](live-classroom.md), [shared teaching tool foundation](../architecture/SHARED_TEACHING_TOOL_FOUNDATION.md), and actual Lesson Plan authority.

## 2. Existing architecture — reuse first

| Existing component / authority | Responsibility |
|---|---|
| LiveTeachingLibrary.tsx | Saved project/deck discovery, revision saves, import, edit, private notes and flow |
| vibe_live.teacher_materials and teacher_material_versions | Owner-scoped saved decks and revisions via materials_* commands |
| vibe_live.teacher_workspace | Existing session-local private draft authority via workspace_* commands |
| LiveSlideProtocol / EditableSlideCanvas / SlideCanvas | Private/public projection, compatible sequence, composition and rendering |
| LiveStudioFiles / LiveStudioResourceValidation / LiveResourcePicker / LiveContentDrawer | Authorized files, exact resource versions, import/retrieval and validation |
| LiveStudioRehearsal / StudioRehearsal | Two existing local rehearsal implementations; converge rather than add a third |
| LiveClassroom / VibeClassLaunch / VibeClassRoom | Existing session start, resume, delivery and end |
| vibe_live_plan_presentation | Existing authorized school Lesson Plan attachment; optional, not independent-teacher requirement |
| TeachingToolsLibrary and shared tool registry | Existing interactive teaching models, not Studio-specific clones |
| Existing assessment and attendance authorities | Actual live evidence only; simulated responses are never records |

Do not flatten materially distinct draft, material, room, resource or lesson-plan authorities. Inspect all current commands, validation, RLS and migration history before editing. Extend the appropriate owner only where a demonstrated gap requires it; no speculative schema, duplicated identities or storage. Saved projects should remain compatible with existing JSON imports and other existing consumers of slide protocols.

## 3. Single workspace and natural journey

Normal flow: New or Open -> Create/Arrange -> optional Preview/Rehearse -> Go Live. A teacher may skip any preparation step and may return to the same project for later reuse.

The independent Online Teacher launch currently intentionally exposes only Go Live. Preserve that minimal launch until the owner explicitly approves displaying a Studio entry. Preparation integration should be independently testable through existing authorized paths; when commissioned, expose one optional Prepare entry, not an expanded dashboard or forced onboarding. Never route the standalone teacher into normal Teacher OS simply to prepare or retrieve material.

School path: optional authorized curriculum/Scheme occurrence -> canonical Lesson Plan -> private Studio material -> optional rehearsal -> VibeClass -> actual assessment evidence. Independent teacher: blank or existing project -> optional rehearsal -> VibeClass. Both use the same relevant editor and session engine; school-specific links never grant access to other contexts. Plan stages/objectives are guidance, never proof of completion or achievement.

Default workspace: full-size canonical canvas, compact header (project title, truthful save status, Rehearse, Go Live), minimal navigation and contextual toolbar. Retrieve resources, slides, notes, timeline/flow and tools as movable, dismissible overlays; no permanent management panels or nested editors. Use canonical buttons, inputs, icons, typography, theme, spacing, keyboard controls and mobile safe-area sheets. Keep stage bounds unchanged; preserve selected object, undo history, slide and unsaved work when a popup opens. One bounded scroll region when needed, not whole-app scrolling. No compulsory dragging; provide click/tap/keyboard alternatives.

## 4. Creation and organization

- Start blank, open existing material, duplicate an editable copy or import using the canonical resource picker and import paths. Allow optional templates from actual compatible resources, no fake inventory.
- Use native mixed composition: text, images, diagrams, interactive models, whiteboard, textbook, document, question, poll, video, audio and animation when the existing renderer and authority support them. Do not promise unsupported formats, falsely claim import fidelity or invent an editor for each resource.
- Arrange and reorder scenes using the existing Slides sequence and stable identity contract. Optional stage timing, objectives, teaching notes, prepared questions, answers and resource versions are private metadata; preserve note/answer boundaries and immutable source references. Do not guess curriculum IDs or use a title as authority.
- Manual progression by default. Optional reveal or timed/activity cues require explicit teacher control, safe cancellation and no automatic room start or question publication. Advanced effects are secondary to manual delivery.
- Import native VibeSchool decks, existing PowerPoint/PDF conversions and original photo/PDF paths. Clearly distinguish editable text extraction from original fidelity. Reuse validators, file storage and exact-version rights checks. Never silently discard media/layout or duplicate bytes across private owners.
- Save/duplicate/reuse through existing material commands. Export only supported formats and actual fidelity; private notes/answers excluded by default, teacher-only inclusion requires deliberate authorization. Keep content publishing, recording, replay and formal assessment separate.

## 5. Persistence and reliability

Use the existing owner-scoped material ID and acknowledged revision, not a second project identifier or database. Keep the private working draft and selected scene distinct from the saved material revision and currently presented room program. Autosave may debounce but must never replace freshly typed text, steal focus, move the caret, remount the editor, reset selection or overwrite concurrent edits. Ordinary saves do not disable editing. Serialize saves, acknowledge only the submitted generation, retain newer dirty edits and truthfully distinguish Saving / Saved / Offline draft / Conflict / Retry. Preserve the existing delayed-save regression test.

Persist recoverable authorized private drafts through the appropriate existing workspace/storage mechanism; browser recovery, failed network and reload must not silently lose unsaved work. Scope any local cache to account and project, clear on role/account change or revocation, and respect existing offline policy. Conflict recovery must retain the user's work, offer latest or recovered copy, never silently overwrite server material. Launch must use the exact acknowledged or deliberately selected validated revision, not an outdated in-memory deck; recover selected preparation by existing durable reference after refresh, without starting or publishing automatically.

Existing limits (30 slides, 40 saved materials, up to 10 earlier material versions and current payload/file budgets) are observed safeguards, not new product requirements. Investigate actual constraints and measure safe scaling before changing; no arbitrary new caps or unsafe deletion of limits. Existing version pruning must not invalidate historical/pinned lesson delivery references; preserve a valid snapshot through the owning authority.

## 6. One canonical private rehearsal

Converge the existing two rehearsal components and retain their useful capabilities: local timer, per-stage planned timing, restart, learner preview, teacher notes, simulated activity responses, edit-current-scene return and microphone permission check. Use the same canvas/public projection and compatible controls as VibeClass; do not create a fake classroom backend. A separate deliberate teacher-only live test may use the real classroom under normal authority; it is not private rehearsal.

Rehearsal supports the full 40-minute lesson: navigate, reveal, board/interactive demonstrations, resources, mock activity response/reveal and return to scene. Show actual elapsed time, optional planned timing and clear local-only status; do not fabricate participation or score. Rehearsal preview must accurately show supported material and flag anything requiring live-room entitlement/materialization (including room photo references). Preparation checks distinguish encodable content, accessible exact resources, file availability and device permissions; none proves real learner delivery.

Test microphone only on explicit action, release all tracks after the check, report permission/device failure accurately. A local test is not proof of WebRTC connectivity or remote audibility. No fake learners, attendance, assessment results, analytics, session creation, public share, automatic publication, recording or notifications from rehearsal. Rehearsal exit restores project and selected scene without discarding work.

## 7. Live handoff

Go Live is an explicit session action, not saving a draft or rehearsing. Validate exact project revision, resources, file references, host/admission permissions and actual existing capabilities; offer a clear actionable error or allow deliberate blank teaching when material is unavailable. Use the existing session creation/resume path and Join Live link. Do not create a parallel room or end an existing room without its explicit authorized lifecycle action.

Carry exact project/sequence identity, prepared private notes, stage durations and permitted material references to the current session draft through existing authorities. Teacher chooses what to present using the canonical Presentation contract; opening a room does not publish private content or reveal answers. The actual acknowledged public projection alone is visible to Vibers. Live editing/board/voice/chat remain VibeClass operations; no duplicate studio session state. Switching between preparation and teaching during a session cannot reconnect voice, close the room, reset current program or lose working draft. Ending class must preserve appropriate reusable materials and actual evidence without automatic publication.

## 8. Measurable interaction and performance targets

Targets, not existing measurements: new blank project from Studio entry <= 2 app actions; open recent project <= 2; insert compatible recent resource <= 2; optional rehearsal start from project 1; return to editor 1; explicit Go Live from a ready project 1 (existing meaningful admission or conflict prompts remain). No required setup checklist or extra preview confirmation. Common control overlays p95 <= 200 ms after shell load; ordinary typing remains responsive (target p95 input-to-paint <= 100 ms on representative Android and desktop); save acknowledgment p95 <= 2 seconds after submission for a representative native 12-slide deck on 150 ms RTT, 5 Mbps down/1 Mbps up, excluding configured debounce. Test large/complex allowed decks and constrained networks separately; show progress and preserve drafts. Record actual payload sizes, failures, network/device and sample counts; measure at least 30 saves/overlay operations and 10 recovery cycles. Do not use targets as artificial admission limits.

## 9. Verified source gaps — main 29 November 2026

| Source | Observation and required repair |
|---|---|
| app/onlineteacherv1/page.tsx; VibeClassLaunch.tsx; LiveClassroom.tsx | launchOnly bypasses prior Studio entry; preserve owner-approved minimal launch, define optional commissioned integration |
| LiveTeachingLibrary.tsx | Separate Slides/Resources/Tools/Flow/Notes tabs; resourceOpen early return replaces editor; converge to contextual shared overlays |
| LiveTeachingLibrary.tsx save | Generation-aware 1500 ms debounce and revision handling exist; beforeunload warning is not durable recovery; verify browser/connection recovery |
| LiveClassroom.tsx preparedDeck | In-memory material handoff with validation; restore by authorized durable exact project reference, not ephemeral selection alone |
| LiveStudioRehearsal.tsx / StudioRehearsal.tsx | Two implementations split timing, notes, simulated responses and microphone test; consolidate and prove actual rehearsal parity |
| LiveSlideProtocol.ts | Timing, activities, resources/files packed into bounded private notes; reconcile structured metadata if necessary with backwards-compatible owner validation; no private data leakage |
| LivePresentationImport / LiveTeachingLibrary | Editable PowerPoint/PDF text extraction is not original layout fidelity; distinguish original and conversion |
| teacher workspace/material/version migrations | Existing owner scope, 30-slide/40-material and ten-history limits; preserve authorization, investigate justified scaling and durable historical references |
| test-live-studio-autosave-regression.mjs | Delayed-save typing, failure/retry and edit availability are covered; keep and extend with real browser tests |

These are source observations, not production incidents or readiness evidence. Re-read current main, flags, database migrations, concurrent slide work (#2140, #2144) and pending documents before implementation. Earlier docs may describe historical limitations; verify actual current behaviour.

## 10. Priorities and launch scope

P0: consolidate existing preparation UI; canonical canvas and resource picker; reliable private draft save/recovery; one local rehearsal; exact revision handoff; native photo/PDF presentation and recovery; voice/mic reliability; actual full 40-minute teacher-only scenario, desktop/mobile usability and real authorized Viber testing. Preserve existing working functionality, exact permissions and launch-only entry until approved. No AI features or placeholder controls.

P1: reusable templates/sequences, import/export fidelity, richer rehearsal timing and readiness feedback, verified mixed media/reveal and measured low-bandwidth performance. Advanced production controls are opt-in.

P2: richer transitions, animation, audio mixer, consent-based recording/replay and synchronized video export, as separately authorized and verified. Recording never default; preserve explicit consent, authorized replay/access, retention and deletion. Do not introduce media infrastructure merely to complete this document.

Preserved owner decision of 28 November 2026: standalone post-class teacher reflection, next-lesson preparation integration and classroom-opening timer deferred to January 2027 / after December online teaching launch ([issue #2168](https://github.com/eduworldkenya-sys/vibeschool/issues/2168)). Retain existing school reflection and first-shared-page timer; no reflection migration or activation in this scope. Existing plan stages are private guidance, not evidence of delivery; durable stage/objective evidence follows actual authorized assessment/delivery records. Deferral does not waive production checks.

## 11. Acceptance gates

1. Architecture: one project owner, one canvas/renderer and rehearsal workflow, existing session and resource authorities; no duplicate editors, database, identity or permission paths.
2. Entry: blank Go Live unchanged; optional preparation does not require school/class/plan, and approved standalone paths never leak into Teacher OS. Existing school attachment retains access rules.
3. Create/import/reuse: 12-slide Grade 4 fractions project with mixed supported components, private notes, 3 quizzes, 40 minutes planned, exact versioned resources and original PDF/photo. Open, reorder, duplicate and edit without content loss. Unsupported/corrupt/expired assets fail safely.
4. Autosave: delayed/reordered acknowledgments, rapid typing, failed save/retry, reload, offline recovery and conflicting tabs; latest text, selection, caret, draft identity and revisions preserved. Unauthorized users cannot retrieve materials or versions.
5. Interface: desktop/phone safe-area keyboard and accessible focus, no compulsory scrolling/dragging or reflowed canvas; measure click budgets. Popup close and rehearsal exit restore same scene and edits.
6. Rehearsal: run the entire 40-minute lesson locally with 0 Vibers; timers, board return, interactive activity, preview and mic permission/release. No session, attendance, score, recording or publication writes; simulated data clearly local.
7. Handoff: exact saved revision selected, refresh recovery, stale/denied resource and save conflicts; explicit Go Live enters existing authorized room without auto-publishing. Real Viber sees only public projection; notes and answers private.
8. Live continuity: teacher opens preparation during class, returns to actual current scene, edits privately/live as permitted, reconnects and ends; voice and current program unaffected by private navigation; correct evidence and reusable resources retained.
9. Performance: record actual device/network, sample count and latency against section 8; verify constrained connection, large allowed materials, no unrecoverable loss.
10. Governed release: inspect AGENTS.md/Cyborg, reconcile concurrent docs, preserve existing autosave, live resources, teaching library, slide/board, voice and lesson bridge tests; add browser/authorization regressions; typecheck/lint/build, exact-head required CI, verified merge and approved migrations if necessary. Actual authorized teacher and Viber production tests and deployment evidence required before claiming production readiness.

## 12. Design references

[PowerPoint rehearsal timings](https://support.microsoft.com/en-us/powerpoint/training/rehearse-and-time-the-delivery-of-a-presentation), [Canva presentation modes](https://www.canva.com/help/presentation-modes/), and [OBS Studio overview](https://obsproject.com/kb/OBS-Studio-Overview) inform optional rehearsal, private notes and private/public separation. Nearpod-style integrated activity preparation is a design inspiration, not an external dependency or feature parity claim. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) guides keyboard/touch alternatives, focus and target sizes.

## Final rule

Create once, rehearse privately, teach directly. Bring tools to the teacher without adding barriers, preserve the exact authorized material and keep actual delivery separate from preparation. The existing canonical systems remain the owners.

## Normative design acceptance amendment — 30 November 2026

Inherit [Foundation](../product/FOUNDATION.md) and [Canvas](../product/CANVAS.md) design acceptance. The same approved independent tool families, direct text editing and standalone floating formatting toolbar apply to preparation and rehearsal; no separate text form, old management group or duplicate editor is acceptable. Retain the existing material owner, save/revision commands and rendering authority, while replacing rejected UX. Resources, scene navigation, notes and flow are contextual; they cannot replace or shrink the editing canvas. Go Live and consequential status/actions remain explicit, and public standalone entry remains minimal until approved.

Show actual preparation and rehearsal browser states on desktop and phone against the approved reference. Prove direct text formatting, independent object tools, save/reopen, private preview, return to edit and exact-revision live handoff. The teacher must be able to execute the complete lesson without encountering the rejected editor or navigation. A mockup, fixture-only pass or saved deck existing is not proof of the approved experience.
