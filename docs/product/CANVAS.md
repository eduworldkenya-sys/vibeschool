# VibeSchool — Canonical Canvas Engine Contract

**Revision:** 2.2 — 29 November 2026  
**Status:** Proposed canonical shared editing and UX contract, pending repository adoption and implementation evidence.  
**Scope:** Shared VibeCanvas engine used by Slides and Whiteboard; other consumers (Minis, textbook diagrams) adopt compatible interfaces only after validation.  
**Authority:** Subordinate to repository AGENTS.md, Cyborg governance, security and existing canonical architecture. Inherits the technical architecture, migration and foundation gates of [FOUNDATION.md](FOUNDATION.md). Consumer contracts [SLIDE.md](SLIDE.md) and [WHITEBOARD.md](WHITEBOARD.md) inherit this editing contract. This specification does not authorize a competing engine, production activation, or removal of existing features.

> The canvas is permanent. Controls are temporary, movable and retrievable. Interactive objects are used and edited where they appear. No scrolling away from an object to manage it.

## 1. Purpose and boundaries

VibeCanvas provides one visual editing, interaction and rendering foundation for teaching. It must allow a teacher to open a blank surface and immediately draw, write, insert, manipulate and demonstrate content. A slide is a bounded, ordered teaching page; a whiteboard is a freeform working surface. Neither requires its own independent object editor. The presentation system chooses the authorized content that learners see; VibeClass owns classroom lifecycle, admissions, audio, chat and learners. Opening a private workspace, popup, or draft must never implicitly publish it.

| Layer | Owns | Does not own |
| --- | --- | --- |
| Foundation | Technical document primitives, rendering, camera, commands, input, transactions, history and persistence | Product navigation, classroom admission or deck/board organization |
| Canvas | Shared teacher-facing editing experience, tool access, direct interaction, overlays and UX/performance acceptance | Separate technical implementation, deck sequence, classroom authority or broadcast admission |
| Slide | Page size, identity, order, deck operations and reusable lesson structure | Separate drawing or instrument engine |
| Whiteboard | Freeform board policy, board identity and navigation | Separate common tools or slide deck ownership |
| Presentation | Authorized shared content reference, revision, projection and synchronization | Private notes, controls or classroom admission |
| VibeClass | Ready/live lifecycle, classroom communication and authority | Independent canvas engine |

Reuse existing protocols, renderer, storage, session commands and authorization where suitable. First audit their actual capabilities. An infinite board, third-party SDK, new schema or new synchronization backend is not a prerequisite to correcting the workspace.

The owning technical definitions in [FOUNDATION.md](FOUNDATION.md) §§4–10 govern the shared implementation, including the minimal object registration contract, transaction and conflict semantics, document lifecycle, failure recovery and capacity procedure. Apply these through the existing shared engine; do not introduce separate Canvas-owned storage, transactions or tool registration. This document owns the shared editing experience, not a second technical source of truth.

## 2. Canonical engine modules

[FOUNDATION.md §3](FOUNDATION.md#3-twelve-logical-foundation-responsibilities) is the authoritative engineering responsibility map (twelve logical systems). The following is a UX-facing summary, not an alternate module inventory or a prescription to create new files or microservices. Consolidate into existing canonical components where possible.

| Module | Required responsibility |
| --- | --- |
| Viewport/camera | Measure available surface; map screen to world/page coordinates; pan, zoom, fit, resize, bounds |
| Document/object model | Stable identities, validated geometry and typed payloads, ordering, grouping, versioning |
| Renderer | One consistent content projection for editing, previews, presentation and supported exports |
| Input/interaction | Pointer/touch/stylus/keyboard, hit testing, gesture arbitration, selection, manipulation |
| Tool registry | One inventory of supported editing tools and instruments; no duplicated or inert controls |
| Floating popup manager | Independent overlay positioning, lifecycle, drag, minimize, dismissal, focus and responsive constraints |
| Text editing | Inline editing, formatting, composition, caret, selection, paste and math support where verified |
| Transaction/history | Atomic commands, gesture coalescing, undo/redo, dirty state, error rollback |
| Persistence/recovery | Durable acknowledged revisions, nonblocking autosave, retry, restore, migration and limits |
| Media/adapters | Validated imports, authorized assets, supported playback and portable export |
| Presentation adapter | Integrate existing authorized shared-content commands and learner rendering without granting broadcast authority |

## 3. Geometry and workspace invariant (P0)

Three independent layers:

1. **Viewport:** available teaching rectangle after minimal host/classroom chrome. Canvas DOM surface fills it, without nested fixed-height drawing boxes, decorative padding or workspace scrollbars.
2. **Content:** logical world/page geometry, including stable object coordinates and camera transform. Fixed pages retain aspect ratio and may letterbox predictably; whiteboard expansion is subject to verified protocol support. Never stretch mathematical content or change its proportions to simulate coverage.
3. **Interaction overlay:** teacher-only screen-space controls, handles, menus and draggable popups, positioned outside normal document flow. Camera zoom does not enlarge toolbar chrome. Popup position does not affect document geometry or hit testing.

Maintain consistent invertible screen/world transforms through zoom, pan, resize, device pixel ratio and rotation where supported. Handle pointer capture, cancellation and multi-touch without stuck gestures. Fit changes camera, not object coordinates. Layout measurements and responsive safe areas must account for mobile visual viewport, orientation, virtual keyboard and host boundaries. Use a shared coordinate conversion implementation rather than per-tool approximations.

The viewport is full-area even when a bounded slide is fitted with letterboxing. Do not confuse viewport coverage with stretching the drawable logical page. Blank slides have no compulsory title band, separate body card or inline form. Existing content, including titles, must be preserved during conversion.

## 4. Universal object contract (P0)

Each registered object type declares a validated, versioned descriptor compatible with the canonical existing schema. These are logical fields/capabilities, not an instruction to change wire format blindly.

| Contract | Requirement |
| --- | --- |
| Identity | Stable object ID, type, schema version; stable across edits/reconnect |
| Geometry | Position, dimensions, supported rotation/transforms, z-order and bounds |
| Payload | Type-specific validated properties and references; explicit defaults and ranges |
| Rendering | Content-only representation, editor rendering where necessary, consistent learner output |
| Hit testing | Object bounds plus instrument-specific interaction regions |
| Editing | Declared capabilities and property definitions; commands through shared transaction/history |
| Interaction | Direct handles/actions; explicit separation between object manipulation and instrument use |
| Accessibility | Accessible label, keyboard/tap alternatives, focus behavior and meaningful value feedback |
| Persistence | Serialization, migration, asset ownership and limits; safe round-trip |
| Export | Supported representation or explicit truthful unsupported state |
| Permissions | Authorized content access and modification; never grant authority merely by rendering a control |

Common operations (select, move, resize, rotate, duplicate, delete, lock, layer, align, group, copy/paste and multi-select) belong to the engine, with capability flags where inappropriate. Each instrument implements only its specialized behavior. Unknown or unsupported types must fail safely with a meaningful fallback; do not discard existing content silently. Add new types only with validation, compatibility, round-trip, interaction and learner projection tests. No plugin may create an independent editor or override session authorization.

## 5. Direct interactive objects (P0)

**Prohibited:** placing instrument settings below the canvas, opening a separate management page or section for each object, requiring workspace scrolling to edit an object, or forcing users through a general inspector for ordinary teaching gestures.

- Insert a supported interactive object directly into the visible canvas, with sensible position/size and focus. Inserting never silently replaces content or adds another slide.
- **Use:** perform the teaching gesture directly (move clock hands, shade fractions, drag ruler endpoints, adjust a protractor, press calculator keys, move counters).
- **Select:** expose standard transform handles and shared object actions. Distinguish instrument interaction from dragging the whole object; use clear handles or explicit mode with visible feedback. Do not require a mode toggle for every ordinary gesture.
- **Properties:** advanced settings appear in a compact anchored, movable popup. Deselect or close hides contextual controls without deleting or resetting the object. Allow pinned properties when intentionally requested.
- Multiple independent instruments coexist; selecting one does not reset the others. Changes are visible immediately, with coherent undo and authorization for shared updates.
- Tables should edit cells inline; charts may need a bounded floating data editor; complex dialogs may temporarily occupy more of a small screen but must remain dismissible and preserve the underlying canvas. No additional workspace navigation.

## 6. Canonical draggable popup engine (P0)

One popup manager serves primary tool palette, object properties, text formatting, media picker, colors, canvas settings and other editor/consumer overlays such as slide management. It owns positioning, stacking, focus, drag and dismissal; consumer actions remain in their respective domains. A new teaching instrument supplies property descriptors or bounded custom controls, not its own popup system.

### Required behavior

- One click/tap on the persistent tool icon retrieves/dismisses the primary palette; one additional activation selects a common tool. Use familiar SVG icons with accessible labels. Primary tools fit without horizontal scrolling.
- Overlay the canvas, never participate in its flow or reduce drawable bounds. Contextual controls open near their object where practical and avoid obstructing key content. User can relocate them immediately.
- Drag via designated header/handle using pointer capture; moving the popup cannot draw on canvas, move an object or change document history. Clamp to visible safe bounds; recompute on resize, orientation and keyboard changes. Preserve an accessible handle and close action.
- Support minimize, restore, close, bring-to-front, reset position and optional pin/dock/snap/resize where useful. Docking still overlays rather than splits the canvas. Save per-user preferences locally/through existing settings policy, not in shared document payload. Recover offscreen positions on reopen.
- Provide keyboard positioning or tap alternatives to dragging; Escape dismisses the top eligible popup, focus returns appropriately, modal focus trapping only for genuine modal dialogs. Avoid hidden focusable controls, surprise focus stealing, conflicting keyboard shortcuts and click-through drawing.
- On phones use compact floating controls or bounded adaptive overlay/sheet where necessary; do not force desktop dimensions. Internal vertical scrolling is permitted only for inherently long lists or complex settings that cannot fit; no page/workspace scrolling, no nested scroll traps, no horizontal primary palette scrollbar. Core object edits must not require scrolling within a popup either.
- Teacher-only overlay state must never appear in the learner projection, exported teaching content, or shared document revision. Handle concurrent open popups without uncontrolled stacking; one active contextual properties popup by default.

## 7. Tools and editing

Primary palette: select, pan, pen, highlighter, eraser, text, shapes, insert, undo/redo; expose only working supported capabilities. Zoom/fit and canvas settings remain immediately retrievable. Specialized items (media, charts, tables, equations, subject instruments) are discoverable through a shared registry/insert picker, with search or categories as inventory grows. No repeated category navigation for common tools.

Shared object operations and contextual formatting must not be replicated in each consumer. Use direct text entry where text appears; protect caret, selection and IME composition through autosave and remote updates. Desired text capabilities include font, size, bold, italic, underline, color, alignment, lists, superscript/subscript and editable math. Do not claim unsupported formatting or math is implemented. Preserve content on paste and sanitize imported rich text.

Tool modes and gestures must have clear visible feedback. Escape cancels active gestures where safe; undo coalesces a completed drag/stroke into a sensible transaction rather than one history entry per pointer event. Touch pan/pinch, stylus and mouse interactions must not accidentally create or erase content. Ensure keyboard editing shortcuts do not intercept text inputs. All existing supported actions must remain reachable.

## 8. State, persistence and synchronization (P0)

| State | Ownership and visibility |
| --- | --- |
| Document | Typed persistent content and revisions; authorized document access only |
| Editor session | Selection, active tool, camera, popup positions and temporary input state; private to editor |
| Draft | Teacher preparation, private notes and unpublished changes; private until explicit authorized presentation |
| Presented | Server-authoritative currently shared content ID and revision; authorized learners see only the appropriate projection |

Use canonical storage and existing classroom authorization. Separate document identity from session identity, active private selection and presented reference. Start Live is an explicit authorized classroom action, not a canvas operation. Editing a draft or opening a whiteboard must not switch the learner stage. In shared edit mode, only authorized changes to the current revision are published; stale writes and unauthorized writes must be rejected or reconciled with clear feedback. Prevent late packets from overwriting newer revisions or switching the stage. Reconnect to authoritative current shared content and reconcile local unsaved edits without silently overwriting another revision. Do not leak private notes, answers, editor chrome, asset credentials or drafts.

Autosave must be nonblocking and debounced/coalesced as appropriate; typing and pointer feedback continue while network requests are in flight. Never reset an editor from stale save responses. Track pending/acknowledged/failed state truthfully. Recover acknowledged work on refresh; preserve recoverable unsent drafts using an approved storage mechanism and disclose unsaved state if recovery is not guaranteed. Retain stable IDs across edit/save/reopen, validate imports and migrations, preserve old supported content, and reject unsupported or oversized payloads without truncation. Existing limits require measured capacity and compatible backend/protocol changes before increase; never change only UI validation. The observed VBOARD1 constraints (3,500 serialized characters, 40 objects, 180 characters per text object, 30 board pages, 320×220 logical viewBox) are documented with source evidence in FOUNDATION.md §2. Follow its §9 capacity, compatibility and migration rules; do not interpret these ceilings as desired product limits.

## 9. Rendering, media and quality (P1 after foundation)

Render content consistently across editor, thumbnail, learner view and supported export. Exclude controls from output. Use appropriate rendering optimizations (cull offscreen objects, avoid unnecessary rerenders, cache expensive geometry, throttle transient sync) based on profiling rather than speculative replacement. Keep pointer feedback local and responsive; avoid broadcasting every raw pointer event. Preserve final committed state and intermediate teaching feedback where the existing transport supports it safely.

Support existing authorized images, diagrams, math models, charts and other assets with their actual capabilities. PDF, audio/video, import/export, rich charts/tables, grouping and advanced animations are desired where suitable; audit first and track missing features separately. External embed support depends on permissions, CSP and provider restrictions. Never expose protected classroom images through an unauthorized export or public asset URL.

Security and accessibility apply at every phase: validate untrusted payloads, sanitize text/assets, enforce ownership/RLS/session authority, avoid dangerous embedded scripts, retain visible focus, readable contrast, accessible labels and non-drag alternatives. Treat WCAG 2.2 AA as an accessibility design target; compliance requires actual audit.

## 10. Research-derived design guidance

These are public documentation references for engineering review, not a claim that VibeSchool already implements their features or that another SDK should replace existing code. Verify current licenses, terms, API versions and compatibility before adopting dependencies.

| Reference | Lesson |
| --- | --- |
| [tldraw SDK documentation](https://tldraw.dev/) | Shared object/shape extension contracts, camera/geometry, editor session separation and centralized editing |
| [Excalidraw](https://excalidraw.com/) and [source](https://github.com/excalidraw/excalidraw) | Minimal canvas UI, direct drawing, command access and recovery |
| [Figma Help Center](https://help.figma.com/) | Precise object selection, keyboard operations and contextual editing |
| [Miro Help Center](https://help.miro.com/) | Contextual tools and organized navigation |
| [GeoGebra documentation](https://geogebra.github.io/docs/manual/en/) | Direct mathematical object manipulation and dependent geometry |
| [Microsoft PowerPoint support](https://support.microsoft.com/powerpoint) | Presenter/audience separation and private notes |
| [Konva](https://konvajs.org/docs/overview.html) | Rendering, transformations and hit-testing patterns |
| [Floating UI](https://floating-ui.com/docs/react) | Anchored overlays, placement and viewport boundaries |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Accessible focus, target size and alternatives to dragging (2.5.7) |

The recommendation is to consolidate VibeSchool's existing engine first. Third-party adoption is a separate evidence-based architectural decision with license review, migration/rollback, accessibility, performance and data/privacy checks.

## 11. Mandatory acceptance gates

Foundation gates F01–F13 in [FOUNDATION.md](FOUNDATION.md#12-foundation-acceptance-gates-release-blocking) are prerequisites; C01–C12 verify the shared editing experience. Follow the Foundation cross-contract applicability and completion-evidence rules, including affected S/W consumer regressions. Reuse exact-head evidence when it satisfies multiple gates, but neither set substitutes for another. Full stabilization requires all 47 gates; a narrower repair proves only its verified scope.

These are proposed release-blocking standards for the targeted stabilization scope, not current measurements or a demand to implement every future capability before fixing layout. Existing verified capabilities must be preserved. Unsupported new capabilities remain inactive and tracked; missing foundational P0 evidence blocks acceptance.

| Gate | Required proof |
| --- | --- |
| C01 — Full viewport | Actual editing viewport covers 100% of available teaching area, within 1 CSS px rounding; no nested capped board. Logical page geometry is preserved. |
| C02 — Overlay invariant | Opening/closing/moving/minimizing tools, settings, selection and management overlays changes actual viewport/drawable bounds by at most 1 CSS px at fixed camera and screen size. No workspace scrollbar. |
| C03 — Access | One activation opens primary tools; one additional selects common tool. No horizontal overflow; all supported actions reachable. |
| C04 — Interactive use | Insert at least two supported instruments plus text; use each directly, transform independently, adjust advanced properties via popup; no separate section or scrolling to edit. |
| C05 — Popup robustness | Drag, clamp, minimize, restore, dismiss, reposition with keyboard/tap; focus returns; test screen resize, rotation, virtual keyboard and overlapping popups. No document mutation from popup movement. |
| C06 — Geometry | Pointer/touch/stylus where available; zoom/pan/fit and page mapping tested; no incorrect placement, stretching or stuck gestures. |
| C07 — History/text | Draw, type, edit, transform, undo/redo; preserve caret and IME through save; gesture transactions and failure recovery verified. |
| C08 — Persistence | Save/reopen and refresh; all acknowledged changes survive; pending/failure state accurate; legacy data and object IDs preserved; invalid/oversize payload rejected. |
| C09 — Privacy/live | Private draft and popup state not visible to learners; explicit presentation, authorized edit, stale/unauthorized rejection, reconnect and slide↔board continuity tested with teacher/learner. |
| C10 — Responsive/accessibility | 360×780, 680×650 split desktop, 1440×900 desktop and supported landscape; keyboard, focus, labels, contrast, non-drag alternatives; prefer 44×44 CSS px touch targets, satisfy applicable WCAG minimums. |
| C11 — Performance | Instrument drawing, dragging, zoom, editing and sync on documented reference devices/networks. Report p50/p95, sample size, workload and failures; compare to targets and baseline. |
| C12 — Governance/release | Current-main audit, scope lease, isolated changes, exact-head preflight/CI, regression screenshots/metrics, authenticated browser smoke, merge and production verification under AGENTS.md. |

### Initial performance targets (to validate, not current production facts)

- Smooth local manipulation: target 60 FPS on documented capable reference device (approximately 16.7 ms/frame); report frame-time percentiles and dropped frames.
- Input-to-visible-response target p95 under 50 ms for common local edits; document hardware/browser and workload.
- Authorized settled live content update target p95 under 300 ms on a defined stable test network; distinguish local rendering, transport, server acceptance and learner rendering. Reconnection and degraded network must remain correct even when latency exceeds target.
- Zero lost acknowledged revisions; zero unintended draft/control exposure; zero viewport reflow from popup actions.
- Establish reference small/typical/stress documents based on actual production limits and supported objects. Record performance budgets before broad rollout; do not claim targets met without measurements. If an aspirational latency target is not achievable, document evidence, repair where practical and obtain explicit contract review rather than silently relaxing it.

### Required browser scenarios

Capture real default blank, populated, tools-open, interactive-use, selected-object and properties-popup states across required viewport sizes. Measure actual SVG/canvas and drawable region, workspace scroll dimensions and geometry before/after overlay changes. Use real supported object manipulation, not just clicks on outer wrappers. Test mobile keyboard and touch where available. Demonstrate save/reopen, refresh and shared editing with authorized test accounts and explicit private/presented separation. Record exact commit, environment, test data, screenshots and test outputs. Mockups and green CI alone are not acceptance evidence.

## 12. Implementation sequence and freeze

Follow FOUNDATION.md §13 for the engineering sequence. The steps below summarize the shared editing scope, not a competing implementation plan.

1. Inventory actual current main, production behavior, open overlapping PRs and consumers. Trace existing board protocol, object renderer, editable slide, settings/selection panels, tool registry, synchronization and tests. Reconcile earlier work (#2139, #1798 and overlapping PRs #2190/#2196/#2197; verify freshness). Identify shared-engine versus consumer-specific defects. Do not guess status from past chat.
2. Obtain governed mission scope/lease; use existing canonical implementation. Stabilize viewport geometry and independent overlays first. Remove inline management from active teaching workspace without removing tools.
3. Consolidate common selection/object tools, direct interactive use and property popup contract. Fix input and autosave defects in scope, preserve legacy content and authorization.
4. Verify engine independently and through Slides and Whiteboard; preserve other consumers via compatibility tests. Only after foundation passes, integrate remaining presentation lifecycle changes with existing authority and verify teacher/learner flows.
5. Resume feature expansion incrementally after foundational acceptance. Advanced instruments and media enhancements remain backlog, not prerequisites for making the existing workspace usable.

No feature expansion, new competing editor, unverified controls or unrelated redesign until stabilization passes. Keep existing services operational. Changes to the contract require explicit review and regression evidence. Technical freeze, repository adoption and production implementation are separate actions and have not been performed merely by writing this document.

## Normative tool design amendment — 30 November 2026

Inherit the Foundation design acceptance amendment. The teacher must get the approved interaction, not an old editor presented with new colors or headings. Separate the visible tool families: Select, Draw, Text, Shapes, Instruments and Media are distinct directly accessible actions; Text is not buried inside Draw, Shapes, an insert/settings group or a legacy form. This is visible interaction separation, not separate data engines. Maintain the approved isolated VibeCanvas Lab (#2209) as a reference candidate; do not automatically publish or substitute it for production. Keep existing production tools intact during isolated evaluation, then replace the rejected UI only through a verified integration.

**Text tool — mandatory acceptance:** activating Text then clicking/tapping the canvas creates or focuses the actual editable text object at that position. Type directly where the text appears, not in an external text input, property sheet or management panel. Selecting existing text enables in-place editing; preserve caret, selection, IME, multiline input and keyboard/paste behavior. Provide a separate compact floating text-formatting toolbar (font family, font size, bold, italic, underline, text color, alignment; additional approved supported formatting where verified). Formatting applies to the selected range or whole selected object as appropriate, retains editable text, and must survive save/reopen, undo/redo and authorized public rendering. Expose only controls implemented end to end; unsupported requirements remain open rather than decorative buttons. The toolbar may reposition/dismiss without losing selection or resizing canvas; no secondary text editor, permanent settings panel, scroll-to-edit or duplicated tool grouping. Apply the same direct-use/independent-tool quality to drawing, shapes, instruments and media.

Acceptance requires observed insertion, existing-object edit, range formatting, multiline and IME, selection/caret continuity while formatting and saving, keyboard/touch, cancel/undo/redo, reopen, authorized public projection and no canvas geometry change within the existing 1 CSS px tolerance. Desktop and phone screenshots/recordings must show the actual interaction against the approved reference; test keyboard-open and no-hover operation. Icon-first common controls follow Foundation; text is retained where it conveys essential meaning. Green CI or a screenshot of a toolbar is not evidence of working formatting. If the required new experience is absent, the tool remains incomplete.
