# RESOURCE — Canonical Teaching Resources Contract

Version 1 • 29 November 2026 • Proposed canonical product and integration contract; implementation and production certification are separate.

## 1. Purpose and boundaries

A teacher must find, preview, insert, present, save and reuse a teaching resource wherever teaching happens, without leaving the active context, shrinking the teaching canvas, losing edits or interrupting Viber participation. Preparation is optional. A teacher may start VibeClass empty, teach without resources, create material while teaching or reuse earlier work.

This contract governs the shared resource experience, not a new resource engine, content publication authority, curriculum authority, editor, presentation protocol, assessment engine, identity, storage or permission system. Read and reconcile the existing [Teaching Library linkage contract](../curriculum/TEACHING_LIBRARY_LINKAGE.md), [Live Classroom](live-classroom.md), [Live Production Studio](LIVE_PRODUCTION_STUDIO.md), [shared teaching tool foundation](../architecture/SHARED_TEACHING_TOOL_FOUNDATION.md), and the applicable Foundation, Canvas, Slides, Whiteboard, VibeClass and Presentation contracts at the implementation head. Resolve conflicts in the owning canonical layer; do not fork it. Educational resource slots remain optional. The existing post-secondary visibility restrictions, content rights, release controls and access boundaries remain intact.

## 2. Existing source-of-truth map

| Existing authority or component | Responsibility |
|---|---|
| learning_resources / learning_resource_versions | Canonical educational identity and immutable exact content versions; active/public alone does not prove certification |
| teaching_resource_links / scheme_lesson_resource_links | Authorized lesson and Scheme contextual links, not copies or inferred relationships |
| resources | Existing teacher-private/class-scoped supplementary material; preserve existing school ownership, RLS and sharing |
| LiveTeachingLibrary and materials_list/materials_get | Existing saved teaching presentations and revisions; inspect all existing command contracts before modifying |
| LiveStudioFiles / LiveClassFiles / live_classroom_assets | Existing private prepared-file and room-scoped upload/presentation paths; content hash and authorization preserved |
| LiveResourcePicker / LiveContentDrawer | Existing candidate components for convergence into a shared picker |
| TeacherResourceEditor / TeachingLibraryStructure | Existing personal authoring and curriculum discovery |
| Canvas / Slides / Whiteboard / existing tool registry | Editing, composition, rendering, tool definitions and state |
| VibeClass presentation authority | Explicit learner-facing current content and session permissions |
| Live Studio | Preparation and rehearsal orchestration, not separate resource ownership |

Do not flatten materially different storage or entitlement authorities into one table. Normalize authorized references at the interaction boundary using existing identities, source kind, exact version/revision where applicable, actual capabilities, safe metadata and provenance. Reuse existing types and APIs first. Do not synthesize IDs, readiness, thumbnails, answers, privileges or resource availability. Any demonstrably necessary schema extension requires evidence of the gap, compatible migration, RLS/negative tests and existing governance approval.

## 3. Resource model and actions

Resources may include saved presentations and individual slides, whiteboard snapshots, images, documents/PDFs, authorized video/audio, diagrams, interactive objects/templates, notes, textbooks, quizzes, exercises and links where supported. Educational purpose and file/media format are separate concepts. Reuse the existing fifteen optional Teaching Library slots for educational discovery; do not force them on uploads or personal material. Unsupported formats must be identified truthfully; a file attachment is not equivalent to an editable slide.

Expose only actions that the source, context, authorization and renderer actually support:
- Preview privately; insert into the active editable composition; add to lesson sequence; present explicitly; share explicitly; create/edit through the owning editor; duplicate, rename, favourite, organize or remove where supported.
- Insert is a private edit to the current draft by default. Add to lesson changes its planned sequence, not the public program. Present changes the authoritative public program only after an explicit teacher action and successful server acknowledgment. Sharing grants a separately authorized access scope; presenting is not permanent sharing.
- Use an immutable reference or deliberately authorized editable copy; preserve provenance and the original. Do not silently transform PDFs or PowerPoint into text-only content, discard formatting, or copy protected assets. Explain any lossy import and offer the original when supported.
- Existing teacher-only notes, draft content, answer keys and internal metadata remain private. A personal teaching draft is not an automatically certified library item.

## 4. One interaction component

Converge existing picker/drawer entry points into one reusable interaction contract with context-appropriate adapters. Avoid a second picker, upload flow or renderer. Available from VibeClass, Slides, Whiteboard and preparation wherever applicable. Standalone management remains optional for extensive organization; never route an online teacher into Teacher OS merely to retrieve a resource.

Default open: compact Recent results when genuine history exists, otherwise authorized available materials or useful empty state. One search field, simple Mine/Library/Recent filters, one Import control, contextual actions. Optional lesson-context filters are additive, never prerequisites. Favourites and folders are optional; hide unavailable actions. No compulsory grade, subject, school, class, folder, lesson plan or taxonomy for independent personal preparation. This does not authorize access to school-scoped resources in tuition or open rooms; inspect existing teacher-owned presentation/file paths and extend only the appropriate personal authority.

Search must query the authorized corpus rather than filter the first 80 results. Use bounded pagination, cancellation/stale-result protection, debounced input, real loading/empty/error states and permission-aware caching scoped to identity and context. Do not leak titles, thumbnails or counts from inaccessible resources; clear private cached state on sign-out, role/context change or revocation. Recent/favourite history uses actual authorized references and must not regrant access.

## 5. Canvas-preserving design

- Desktop: non-blocking compact floating overlay, movable, resizable within viewport, dismissible by close/Escape. Use canonical shared overlay, buttons, inputs, spacing, typography, icons, theme and focus patterns; do not build competing popup infrastructure. Prefer a safe initial position that avoids the active content. Restore the prior valid position, search and selection within the same authorized context. No fixed sidebar that reflows the canvas, nested full-screen editor, or stacked management dialogs.
- Phone: accessible compact dismissible sheet/overlay, safe-area and keyboard-aware sizing, no forced page navigation or document-level scroll. One bounded scrolling results area if content exceeds viewport; keep search/actions reachable. Preserve canvas state and restore focus on dismiss. Large previews may open in the same overlay with a local back action.
- Resource opening MUST NOT terminate board editing, reset slide index/selection, discard unsaved work, reconnect audio, pause teaching, change current learner presentation or alter canvas dimensions. Closing restores context. Dragging/resizing must never move the underlying slide objects.
- Use thumbnail or meaningful type icon, title and concise metadata. Avoid decorative controls, hardcoded theme colours, giant cards, repeated labels and complex nested selectors.
- Drag/drop, paste and keyboard shortcuts are accelerators, never required. A tap/click/keyboard alternative must achieve the same operation; accessible names, visible focus, appropriate focus behavior, target sizes and reduced-motion support are required.

## 6. Interaction budgets

Measure user actions starting inside the relevant teaching workspace; typed search text and native file chooser selection are not counted as app clicks. These are target budgets for common authorized, already-loaded resources, not excuses to skip safety checks.

| Task | Target |
|---|---|
| Insert a recent compatible resource | Open Resources, Insert (2) |
| Find and preview a resource | Open, search, select (2 clicks plus typing) |
| Present a known resource | Open, select/preview if needed, explicit Present (2–3) |
| Add an individual slide | Open, select slide, Add (3) |
| Import from device | Open/import or direct drop; choose file; preview/insert (2–3 app actions) |
| Dismiss and return to work | 1 |
| Create/edit from context | Open/select then appropriate existing editor; no unnecessary page hops |

Dangerous or permission-changing operations retain meaningful confirmation where needed. No hidden confirmation chains for routine insertion. Show truthful progress, retryable errors and clear success only after the owning operation succeeds.

## 7. Import, versions, permissions and resilience

Route a single Import entry point to the correct existing validator, parser and storage authority. Validate file signatures, supported types, configured size/complexity limits and authorization server-side as applicable. Preserve original bytes and metadata where authorized; deduplicate safely within the appropriate ownership scope, not across private users. No public buckets, long-lived public links, unsafe HTML, executable uploaded code, arbitrary external embeds or bypass of browser/provider security policies. Use safe existing renderers and rights-cleared content. Temporary preview URLs expire and are revoked/cleaned up; failed or cancelled imports do not create ghost entries. Reconcile session-scoped copies and retention against existing authority. External links may open safely where supported; do not promise arbitrary iframe embedding.

Pin the exact version or revision for delivery and historical references using existing version authority; if an existing source lacks this, document and repair the gap before claiming immutable delivery. Do not silently substitute a newer or inaccessible version. Keep original resource edits, live edits and explicit copies distinct; preserve history and referential integrity on delete. Never destroy shared/history-dependent assets via a UI shortcut. Recover from slow/offline networks without fake success, losing edits, replaying a publish command or leaving stale selected content. Only cached authorized data may be used under existing offline policy. Do not automatically present queued work upon reconnect.

For library resources, verify the exact certified version, publication/entitlement and contextual access; for teacher material, check ownership, school/class scope and explicit sharing; for session assets, check current session membership and action permissions. Recheck at use, not merely list time. A Viber must never receive teacher-only picker state, private preview, drafts, notes or answer keys. Reuse existing command/RLS policies; do not use elevated service-role clients to bypass access.

## 8. Evidence-backed gap register (main inspected 29 November 2026)

| Source | Verified code observation | Required repair |
|---|---|---|
| LiveResourcePicker.tsx | General catalogue query limits results to 80; search is client-side over loaded items | Authorized paginated search across eligible corpus |
| LiveResourcePicker.tsx | Supplementary resources queried only with classId and shared status | Preserve class scope; discover appropriate private personal assets through existing independent authority |
| LiveContentDrawer.tsx | Separate lesson/resources/presentation/upload tabs and distinct file controls | Unified interaction/search and import affordance, preserving valid source-specific operations |
| LiveClassroom.module.css | contentDrawer is a grid column/row; internal scrolling and hardcoded colours | Canvas-preserving canonical overlay and tokens |
| LiveClassroom.tsx | openContent clears board editing and other panels; legacy picker and library routes coexist | Preserve editing context and consolidate resource paths |
| LiveTeachingLibrary.tsx | resourceOpen early return replaces the editor; saved deck search and resource picker separate | Overlay instead of replacing editor, reuse material commands |
| TeacherResourceEditor.tsx | Requires class/subject assignment | Preserve school editor rules; independent teacher workflow without school dependency |
| LiveStudioFiles.tsx | Existing hash-addressed owner file upload, room copies and private previews | Reuse; preserve validation, ownership, dedup and room authorization |

These are source observations, not production incidents or evidence of live availability. Re-read at implementation head; reconcile concurrent changes before writing. The older live-classroom document includes historical limitations; do not treat them as current absence without verifying code and runtime.

## 9. Delivery priorities and non-goals

P0 — inventory and convergence of existing components; canvas-preserving overlay; context-safe retrieval; true authorized search; unified import; independent teacher personal-resource retrieval; safe preview, insertion, explicit presentation; recovery and negative authorization tests. Preserve all already-working resource paths until equivalent behavior is verified; remove obsolete paths only after parity.

P1 — genuine recent/favourites, individual slide and compatible object reuse, drag/drop and paste, performant thumbnail/native previews, optional organization refinements, accessibility and measured low-bandwidth improvements. Preserve keyboard/touch equivalence throughout.

P2 — optional folders and bulk operations when evidence justifies them; further supported media through existing capabilities. No speculative AI, marketplace, new publishing flow, recorder, assessment engine, storage service, compulsory classification, separate Studio, duplicate renderer or forced workflow.

## 10. Acceptance gates

1. Architecture: map every changed path to existing owner; no duplicate data authority, engine or editor; existing school and independent teacher paths remain distinct where permissions require.
2. Canvas: compare before/after stage bounds, current slide identity, draft, whiteboard state and selection on desktop/mobile; open/close/move/resize picker without disruption. No route change or loss of audio/public program.
3. Search: resource beyond old 80-item limit is discoverable; pagination, rapid search and cancellation do not show stale results; unauthorized entries/metadata absent; actual empty/error states.
4. Independent teacher: create/retrieve permitted personal resource without class/school/plan; cannot read another teacher's private resources or school material without grant.
5. Import: supported original file and editable import, corrupt/oversized/unsupported data, duplicate authorized bytes, cancellation and retry; preserve exact source, prevent orphan/ghost entries.
6. Preview and actions: preview/insert/add remain private; explicit present changes program only on acknowledgment; real Viber sees correct content; no draft/answer leakage; explicit share/revocation behaves correctly.
7. Versions: historical references remain consistent after edit/copy/delete; wrong version/root, retired/unreleased/unauthorized content denied; no implicit substitution.
8. Recovery: connection loss, reload, reconnect, late join, slow network, switching context and rapid repeated actions preserve state and do not republish automatically.
9. Accessibility/design: keyboard-only, touch, focus return, reduced motion, screen-reader labels and alternate drag/resize actions; responsive layout with keyboard open; no nested management screens; measured click budgets.
10. Release: use existing tests (including teaching library, resource authoring, live classroom and applicable canvas/presentation tests), add regressions covering verified gaps, typecheck/lint/build and exact-head required CI. Use current-main isolated branch, reconcile concurrent canonical docs, review applicable migration/security effects, merge only verified head under repository governance. Verify actual authorized teacher and Viber accounts in production before declaring production readiness. Record actual test results, device/browser, SHA, unresolved evidence and limitations. A documentation commit is not an implementation or release.

## 11. Reference patterns

Canva-style in-editor asset retrieval, Google Slides multi-source insertion, PowerPoint individual-slide reuse, Zoom existing whiteboard retrieval and Nearpod preparation-to-live workflow are design inspirations, not dependencies or feature-equivalence claims. Accessibility benchmark: [WCAG 2.2](https://www.w3.org/TR/WCAG22/), particularly alternatives to dragging, keyboard access, focus and target sizing.

## Final rule

Bring the resource to the teacher, never send the teacher away from teaching. Extend the existing canonical systems; make the normal path fast and obvious while maintaining explicit public presentation, privacy and version authority.

## Normative design acceptance amendment — 30 November 2026

Inherit [Foundation](../product/FOUNDATION.md) and [Canvas](../product/CANVAS.md) design acceptance. Reuse existing storage, authorized queries, file validation and renderers; do not keep a rejected drawer, form, category chain or resource-management screen simply because its backend works. The resource picker is one independent directly accessible tool that opens a compact overlay above the unchanged teaching canvas. It is not a grouped text editor or another creation workspace. Show actual searchable resources and meaningful preview, insert, present and share actions according to their distinct authority; do not hide critical actions or distinctions merely to minimize text.

Test real authorized search beyond the first loaded page, selection, preview, insertion into the active document, dismissal and recovery on desktop and phone. Show actual rendered states against the approved reference and prove selection, formatting, board/draft and audio remain intact. An attractive mockup or passing CI without the approved interaction and actual retrieval is not acceptance. Preserve all working paths until replacement parity is proven.
