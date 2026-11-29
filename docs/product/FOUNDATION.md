# VibeSchool — VibeCanvas Foundation Engineering Contract

**Revision:** 1.3 — 29 November 2026  
**Status:** Proposed canonical contract; specification strengthened against the seven-gap review. Ready for repository review, not adopted, implemented or certified.  
**Scope:** Shared visual editor foundation used by Slides and Whiteboard, with compatibility for existing Minis and other consumers.  
**Authority:** Subordinate to AGENTS.md, Cyborg governance, security, authorization and repository canonical architecture. This is the technical parent of [CANVAS.md](CANVAS.md), which is the UX parent of [SLIDE.md](SLIDE.md) and [WHITEBOARD.md](WHITEBOARD.md). The contracts do not authorize a competing engine, deployment or weakening existing safeguards.

> Build the foundation once. Each teaching object implements its specialized behaviour, not another editor. The workspace never reflows to accommodate editing controls.

## 1. Contract boundaries and precedence

| Contract | Owns | Does not own |
| --- | --- | --- |
| FOUNDATION.md | Technical invariants, object and document contracts, interaction architecture, storage, compatibility, verification | Classroom lifecycle, deck operations, product navigation |
| CANVAS.md | Shared editing experience, tool access, popup behaviour, direct object use, visual acceptance | Separate technical implementation or broadcast authority |
| SLIDE.md | Bounded pages, deck management, slide-specific presentation integration | Duplicate object renderer, editor or popup system |
| [WHITEBOARD.md](WHITEBOARD.md) | Board identity and freeform workspace policy | A second engine |
| Future PRESENTATION.md | Authorized content selection, published revision and learner projection | Private editing or classroom admission |
| Future VIBECLASS.md | Ready/live session lifecycle, audio, communication, admission | Object editing or rendering |

The four present files form a hierarchy, not four engines. The aligned document set is FOUNDATION 1.3, CANVAS 2.2, SLIDE 2.2 and WHITEBOARD 1.1. These revisions identify the reviewed package; they are not a runtime version lock or an additional certification mechanism. Technical conflicts must be resolved against this foundation and repository governance; consumer requirements may add constraints but not weaken shared invariants. Future documents are named boundaries, not existing files. No feature expansion until applicable foundational gates pass. Existing services remain operational.

### Single ownership and change rule

FOUNDATION.md is the sole technical authority within this document set for common object registration, commands, geometry, interaction states, transactions, persistence, compatibility and recovery. CANVAS.md owns the shared teacher-facing interaction contract and its UX/performance targets. SLIDE.md and WHITEBOARD.md own only their document organization, workspace-specific behavior and presentation integration. Repeated descriptions are application guidance, not competing implementations or independently adjustable rules. Shared changes update the owning contract first, then impacted references and consumer-specific acceptance evidence. Where statements conflict, preserve repository governance and security, reconcile the owning contract explicitly, and do not silently select a weaker rule. Do not introduce new modules or services merely to mirror the document hierarchy.

## 2. Verified source baseline and unknowns

The prior read-only inspection of `main` on 29 November 2026 found the following. These are source observations, not runtime measurements or a current deployment certification. Re-fetch current main, exact commit, production routes and overlapping PRs before making changes.

| Existing source | Observed foundation | Repair direction |
| --- | --- | --- |
| [LiveBoardProtocol.ts](https://github.com/eduworldkenya-sys/vibeschool/blob/main/components/live-classroom/LiveBoardProtocol.ts) (blob `91041c28569cb7027e802824363502d744f4bd64`) | VBOARD1 validated object/page serialization; stable ID, geometry, style, image refs and adjustable demo payload | Preserve decoder; establish versioned canonical document contract and capacity plan |
| [LiveObjectBoard.tsx](https://github.com/eduworldkenya-sys/vibeschool/blob/main/components/live-classroom/LiveObjectBoard.tsx) (blob `3b6b2368920ccd707735c5c52eb16e92c439597e`) | SVG renderer, inverse screen CTM, selection, pointer capture, zoom, pan, drag, resize, drawing, object operations; contextual controls and settings in normal flow | Retain working geometry and rendering; extract shared interaction commands; move controls to overlay layer |
| [LiveSlideBodyEditor.tsx](https://github.com/eduworldkenya-sys/vibeschool/blob/main/components/live-classroom/LiveSlideBodyEditor.tsx) (blob `f585d08bfe55d82b84847bd71c9591ebc7b094b4`) | Visual conversion, validation, local undo/redo snapshots, portal for some controls | Consolidate transaction/history, preserve legacy variants, remove nested layout |
| [EditableSlideCanvas.tsx](https://github.com/eduworldkenya-sys/vibeschool/blob/main/components/live-classroom/EditableSlideCanvas.tsx) (blob `70ca50a15432825bddfc2b4f68d758c20dbaea79`) | Floating palette toggle and left/right position | Replace fragmented overlay management with one movable, bounded manager |
| `LiveSlideCanvas.tsx`, `LiveClassroom.module.css` | Earlier inspection found reserved title/body and capped board height | Verify fresh CSS and wrappers; remove restrictive standalone layout without global regressions |
| `LiveSlideProtocol.ts`, `LiveClassroom.tsx`, `scripts/test-live-classroom-browser.mjs` | Existing slide/presentation contracts and browser tests | Trace actual authorization, persistence, projection and regression coverage; do not invent alternative authorities |

Observed limits in VBOARD1: 3,500 serialized characters (not bytes); at most 40 objects; 180 characters per text object; 30 board pages; base viewBox 320×220; bounded object geometry and 1–4× zoom in editor. Path validation allows 480 coordinate entries (240 pairs), while the observed freehand gesture accumulates fewer than 100 sampled points. These bounds serve real validation and transport purposes; they are neither a quality target nor a license to bypass security. Fixed page coordinates are not inherently a defect. The 3,500-character envelope may be exhausted before 40 objects. Board page limits do not by themselves prove every deck or server limit.

Unknown until verified: database/command payload limits, asset storage constraints, effective production limits, full consumer dependency map, actual latency and performance, concurrent save behavior, and existing whiteboard/Minis route behavior. Do not convert these unknowns into claims of absence or completion.

## 3. Twelve logical foundation responsibilities

These are ownership boundaries, not a mandatory file tree, separate services or a mandate to rewrite working code.

| Responsibility | Required interface or invariant |
| --- | --- |
| F-A Viewport | Host measurement, camera, world/page ↔ screen transforms, pan/zoom/fit, safe areas |
| F-B Object model | Validated typed objects, stable IDs, geometry, ordering, type capabilities, versioning |
| F-C Renderer | Shared content projection, hit geometry, editor overlays separated, protected assets |
| F-D Input manager | Normalize pointer, touch, stylus and keyboard; capture, cancellation, focus |
| F-E Interaction states | Explicit tool/gesture state and command arbitration; direct instrument use distinct from transforms |
| F-F Tool registry | One tool and object inventory; capability metadata, search, shortcuts, availability and permissions |
| F-G Popup manager | Screen-space overlay registry, drag, placement, stacking, focus, dismissal, responsive recovery |
| F-H Text engine | Inline editing, caret/selection, formatting, IME, clipboard, keyboard ownership |
| F-I Transactions/history | Validated atomic commands, local preview, commit, undo/redo, error handling |
| F-J Document store | Authoritative editable content state, revisions, subscriptions, per-document identity |
| F-K Persistence | Save queue, acknowledgements, recovery, migration, transport/asset adapters |
| F-L Performance | Measured rendering, input, memory, storage and sync budgets; bounded workloads |

Media and presentation integrate through existing authorized adapters. Classroom permission and live lifecycle stay with VibeClass. The editor controller coordinates these responsibilities and exposes shared commands; it is not a second data authority or a single oversized React component.

## 4. Geometry, renderer and viewport (P0)

Maintain three independent layers: host viewport, content world/page, screen-space interaction overlay. The host supplies available dimensions after minimal application controls. The viewport and editing surface fill that space within 1 CSS pixel per edge. Fixed pages may letterbox; preserve geometry rather than distort shapes. Freeform expansion is a board policy requiring protocol support, not a requirement to fake an infinite surface.

- Use one invertible coordinate transformation for input and rendering; preserve the existing inverse SVG CTM approach where suitable. Account for letterboxing, device pixel ratio, resize, rotation, zoom and pan. Test round-trip screen/world conversions and hit testing at edges, on rotated objects and across touch/pointer input.
- Camera state is private editor state, not object geometry. Fit changes the camera only. Popup positions are in screen space and do not scale with content.
- Opening, moving or closing any overlay must preserve actual viewport and drawable geometry (within 1 CSS pixel with camera/host unchanged). No normal workspace scrollbar or nested fixed-height drawing area. On mobile keyboard/orientation changes, recalculate the actual available viewport and keep controls reachable; no false claim that host dimensions never change.
- Shared renderer consumes the validated document; editor handles, selection, popups and private controls are an independent projection. Learner view and export use the authorized content-only representation. Retain image permissions and legacy rendering.

## 5. Object registration and document model (P0)

Each object type declares stable identity, schema version, geometry, validated payload, defaults, capabilities, render/hit-test functions, instrument-specific handles, property descriptors, accessibility semantics, asset dependencies, serialization/migration and supported export behavior. This is an interface specification, not a new wire format. Use a registry or equivalent existing abstraction; no unvalidated plugin code in documents.

The shared engine provides creation, selection, move, resize, rotation, duplication, lock, delete, layer, history and save where supported. Multi-select, grouping, alignment, copy/paste and related advanced commands must use the same model when implemented. Capability flags must be truthful. A ruler supplies ruler-specific geometry, measurement and direct interaction; it must not own another drag/resize, management or save system.

### Minimal registration contract

The following illustrative TypeScript expresses the minimum extension boundary, not a new API, schema, dependency or required file structure. Adapt it to the existing types and renderer; optional hooks are supplied only for supported capabilities.

```ts
interface ObjectDefinition<Payload> {
  kind: string
  version: number
  defaults(): Payload
  validate(value: unknown): value is Payload
  render(object: RegisteredObject<Payload>, context: RenderContext): RenderOutput
  // Optional; shared defaults apply when suitable.
  hitTest?(object: RegisteredObject<Payload>, point: WorldPoint): boolean
  properties?: readonly PropertyDescriptor[]
  handles?: readonly InstrumentHandle[]
  migrate?(value: unknown, fromVersion: number): Payload
  capabilities: ObjectCapabilities
}
```

`RegisteredObject` represents the existing shared identity, geometry, ordering and typed payload; context exposes the existing renderer and authorized asset resolution, not raw write access. Property descriptors specify label, value type, validation and command binding. Instrument handles declare their hit regions and gesture semantics; their edits dispatch shared validated commands. Common transforms, selection, history, save and projection remain engine-owned. Registering a ruler must require only its definition and teaching logic, not another save handler, popup manager or editing screen. Verify one additional supported object through the same extension path; unknown kinds are never executable code. Do not create a plugin marketplace or dynamically load untrusted scripts.

Each document has stable identity, versioned validated content, revision and ordered object collection. Slide/deck identity and order are consumer responsibilities; object IDs stay stable across save, reopen, reconnect and migration. References must be valid within their authorized ownership boundary. Unknown type or invalid data receives a safe fallback or explicit rejection with recoverable original data; do not silently drop content. Grouping/dependency features must reject cycles and preserve references when implemented.

## 6. Input, interaction and text (P0)

Use explicit interaction states such as idle, drawing, selecting, transforming, using instrument, editing text, panning/pinching and manipulating overlay. They describe behavior, not a mandated library. Only one owner handles a given gesture; popup events must not propagate into drawing or object movement. Release capture and clear transient state on cancellation, lost capture, interruption or unmount. Distinguish tap, drag, long press and multi-touch intentionally; do not assume touch has hover.

Interaction modes for objects: **use** (operate instrument), **select** (move/resize/rotate it), **properties** (advanced adjustments). Direct ruler endpoints, clock hands, fraction shading and counter movement take precedence within their interaction regions; transform handles move the whole object. Use context cues and safe explicit modes where needed, not repeated mode switching for ordinary actions. Test that manipulating instrument values does not move it, and vice versa.

Text edits happen where content appears. Protect cursor, selection and ongoing IME composition; no autosave or remote response may reset active text. Keep formatting in contextual overlay; typing shortcuts must not trigger canvas delete or undo accidentally. Preserve accessible keyboard editing, paste sanitization and fallback rendering. Retain existing plain text and supported styles; rich text/equations require compatibility evidence, not fabricated controls.

## 7. Tool and draggable popup manager (P0)

Use a single registry and overlay manager with private session state. Tool activation and popup display are different commands. Primary palette toggle opens immediately; one further action activates a common tool. Specialized insertion uses a compact searchable picker as required. No separate tool-management screens, forms beneath instruments, or persistent panels that squeeze the viewport.

Popup descriptor: stable overlay ID, role, anchor or preferred position, bounds, active/hidden/minimized/pinned state where supported, stacking, focus return target and dismissal policy. The overlay manager handles automatic placement, drag via a dedicated handle, edge clamping, move-to-edge/keyboard alternatives, close, minimize/restore, reset position and collision handling. Persist position preferences per editor/device as appropriate; recover safely from stale coordinates. Recalculate on resize, orientation or mobile keyboard. Resizable overlays may have bounded internal scroll only when necessary; no horizontal primary toolbar overflow or workspace scrolling. Advanced actions can be a bounded dialog on a small screen. Keep active editing focus intact, prevent accidental drawing through overlay, and never share overlay state with learners.

## 8. Transactions, history, document state and persistence (P0)

One command path validates mutations and applies them atomically. Pointer moves provide local preview; a completed gesture commits a coherent transaction. Canceled gestures restore committed content. Separate history from ephemeral camera/selection/popup changes; opening a popup must never create a document history entry. Undo/redo targets the appropriate document and validates resulting state. New mutations invalidate redo appropriately. Do not restore stale snapshots over newer authorized edits. Default to existing authorized single-writer semantics; multi-writer collaboration is not required by this contract.

### Transaction and conflict semantics

| Event | Required result |
| --- | --- |
| Begin gesture or text edit | Bind the operation to document/object identity and current revision; keep transient changes local. |
| Complete | Validate the full command and commit once to the editable document; record one reversible logical action (coalesce continuous typing or gesture samples). A no-op creates no history entry. |
| Escape, lost capture, unmount or canceled gesture | Discard only the uncommitted preview; preserve prior commits and pending saves; release input ownership. |
| Validation or local command failure | Keep prior valid state, show actionable error, preserve recoverable user input where safe; no partial write or history entry. |
| Undo/redo | Apply a validated inverse or compatible snapshot to the current document; if incompatible with newer changes, refuse safely rather than overwrite them. |
| Stale server revision, concurrent tab or remote edit | Do not overwrite the newer authoritative revision. Fetch current state, retain the conflicting local draft, and allow explicit retry/reapply or discard using existing UX. Automatically reapply only where proven conflict-free and authorized. |
| Duplicate or delayed acknowledgement | Match document identity and operation/revision; ignore obsolete responses. Retry with the existing idempotency mechanism, or verify committed state before retrying if none exists. |

An accepted local command is not yet a durable server save. History describes local committed edits; saving/saved indicators describe durability. Revision checks must occur at the authoritative write boundary where applicable, not solely in client code. Avoid introducing CRDTs, distributed locks or a new event store unless independently justified and approved.

| State | Rule |
| --- | --- |
| Document | Persistent content and revision; one canonical writable authority |
| Editor | Private camera, selection, popups, transient gestures and text focus |
| Draft | Unpublished preparation and private notes; never implicitly presented |
| Presented | Server-authoritative shared content identity and revision, visible only to authorized learners |

Keep saves asynchronous and nonblocking. Use revision-aware acknowledgements, coalescing and ordered writes; reject stale responses and avoid resetting the editor. Expose saving/saved/failed state truthfully; retain recoverable unsent drafts using approved storage and avoid persisting sensitive assets in inappropriate local stores. Reconnect reconciles authoritative state and local pending edits without silent overwrite. Acknowledged changes must survive refresh. For presentation, reuse existing authorized commands, reject stale/unauthorized edits, preserve current slide identity and do not expose private data. Avoid claiming real-time multi-user coediting unless verified.

### Document lifecycle and failure recovery

| Lifecycle | Required behavior |
| --- | --- |
| Create/open | Consumer supplies identity and authorized scope; validate the stored version before rendering. Initialize an empty document only for explicit creation, never as a silent fallback for failed loading. |
| Edit/save | Keep local working state responsive; save the latest valid revision through the existing persistence adapter. Acknowledge only confirmed durable writes. Pending changes stay recoverable where existing approved storage permits. |
| Reopen/reconnect | Load authoritative content, compare pending revisions and resolve conflicts as above. Restore valid private editor preferences separately; never republish a draft implicitly. |
| Copy/export | Use authorized content; create distinct identity for an explicit copy and preserve/remap references as required. Export excludes private overlays, hidden answers and unauthorized assets. |
| Delete/clear | Consumer owns authorization and intent; distinguish clearing objects from deleting a document. Confirm destructive actions as appropriate, respect retention and reference policies, and prevent stale save queues from recreating deleted content. No new retention service is required. |

| Failure | Required visible behavior |
| --- | --- |
| Renderer or unsupported object fails | Preserve original data; show localized fallback with a useful explanation; leave other valid objects usable when safe. Never save a fallback as if it were the original. |
| Save fails or connection drops | Mark unsaved/failed accurately, retain local changes when safe, offer retry; do not block drawing or typing merely because a request is pending. Warn before leaving if pending changes cannot be recovered. |
| Session expires or permission is revoked | Stop unauthorized writes, sync and protected asset access; use existing reauthentication/access-denied flow. Local recovery must remain within ownership and security policy. |
| Live update rejected or delayed | Keep last authorized learner projection; teacher sees sharing state distinct from save state and can retry/reconcile. Never label an unconfirmed revision as presented. |
| Asset unavailable | Show a non-destructive placeholder; retry only via authorized resolution. Preserve valid references and do not disclose protected URLs. |

Use existing error/status components and logging, with concise user-facing messages and no private content in diagnostic logs. No separate recovery application or mandatory new database.

## 9. Capacity, compatibility and migration (P0)

Do not remove existing validators or simply increase frontend constants. First trace document → slide envelope → client/server command → persistence → broadcast → learner decoder, including limits, quotas and permissions. Measure realistic text, ink, charts and multiple instruments; record where current limits are reached. Establish justified document/object/text/path/page/asset budgets, deterministic errors, no silent truncation and no indefinite unbounded resource use.

If a schema change is required, define a versioned format and migration plan with legacy VBOARD1 read compatibility, stable IDs, explicit mapping of geometry/styles/demo data, authorized media references and legacy slide variants. Consider incremental operations or external document references only after confirming existing authority and transport contracts. Do not introduce an independent storage backend as a shortcut. Use fixtures and round-trip tests; compare rendered content and object identities; verify old clients and Minis, rollback/read compatibility, migration idempotency and safe error behavior. Backend/RLS/data migration changes require applicable governance and explicit authorization. Keep originals recoverable. Do not claim larger capacities until end-to-end tests pass.

### Capacity acceptance procedure

1. Inventory actual limits at each boundary: logical coordinates, objects, text, path samples, serialized characters and encoded bytes, pages, assets, server/request limits, persistence, transport and learner decode. Record source, unit and exact SHA/environment; distinguish hard security bounds from incidental UI restrictions.
2. Build representative fixtures: short text and shapes; a full worked lesson page with text, ink, image and multiple supported instruments; an extended whiteboard explanation; and legacy VBOARD1. Record size at each boundary and first failing operation. Include non-ASCII text, long ink paths and authorized asset references.
3. Select the smallest compatible change that accommodates the representative workload. If current bounds prevent that workload, record the failing requirement and propose measured budgets based on workload plus headroom, server limits and resource tests. Do not guess production quotas or remove safeguards. A budget decision must record proposed value, rationale, boundary owner, test evidence and any required migration/approval.
4. Exercise just below, at and above each changed limit; verify deterministic rejection without silent stroke truncation, partial save, corrupt document or learner failure. Round-trip save/reopen, refresh, presentation and legacy compatibility. If an ink sampling cap is reached, safely segment or simplify only with fidelity tests, or visibly reject the operation and preserve prior content.
5. Record before/after capacity and rollback strategy. Existing data remains readable; larger writes are enabled only after compatible consumers and authorized server support are verified. Until then keep current enforced bounds and disclose the limitation.

A realistic workload failure is a blocker to the affected capability, not a reason to impose new arbitrary restrictions on all consumers.

## 10. Performance, accessibility and security

Profile existing SVG renderer before deciding on another rendering technology. Measure pointer-to-paint, frame timing, long tasks, memory and input response for documented small/typical/stress workloads. Avoid expensive serialization/validation on every raw pointer sample where a safe local preview and validated commit suffice; preserve bounded input and final committed state. Use selective subscriptions/rendering and caches where measurement justifies them. Do not trade correctness, accurate geometry or learner privacy for speed.

Initial targets are defined once in CANVAS.md §11: 60 FPS on reference hardware, p95 local input response under 50 ms, p95 authorized live update under 300 ms on a defined stable network; zero acknowledged lost revisions. These are proposed budgets, not achieved results. Report workload, device, browser, sample size, p50/p95, dropped frames, failures and network conditions. Test degraded connections for correctness independent of speed.

### Repeatable reference benchmark

Use the existing browser-test harness and profiler where possible. Before first implementation, record exact device model, CPU/RAM, OS, browser/version, display refresh rate and viewport. Reference classes: a supported modest Android phone (prefer 4 GB RAM), a typical laptop, and a desktop split-screen case. These are selection criteria, not claims that such devices have been tested. Emulation may prove layout but cannot substitute for physical-device performance. Reuse the same selected devices and fixtures for baseline and candidate; explain substitutions.

| Workload | Repeatable scenario |
| --- | --- |
| Small | Text, rectangle, authorized image and supported ruler: insert, move, resize, use, undo/redo and reopen. |
| Typical | Representative worked lesson/whiteboard fixture from §9: repeated ink, text, object manipulation, popup drag, zoom and pan. |
| Stress | Largest supported valid fixture and attempted over-limit operation; repeated editing, save/reopen and recovery, with assets authorized. |
| Live | Teacher/learner pair: publish, make settled edits, switch slide/board, disconnect/reconnect and verify revision identity. |

For reproducibility use at least three measured runs per available device/workload and at least 30 discrete interaction or settled-update samples for p95 latency where practical; report missing coverage, sample counts and cold/warm conditions. Measure pointer event to visible paint, frame intervals during manipulation (not idle FPS), and teacher settled commit to learner visible revision using synchronized clocks or a shared harness. Record memory trends and errors over repeated cycles; no invented fixed memory cap. Suggested controlled stable-network profile for comparison: 50 ms RTT, 10 Mbps down/5 Mbps up, no injected loss; degraded profile: 200 ms RTT, 1 Mbps down/up and a deliberate disconnect/reconnect. Record measured rather than assumed conditions; local emulation is not proof of production latency. The CANVAS.md targets remain authoritative; report actual failures and investigate regressions before release. Do not add a performance service or new telemetry platform solely for these tests.

Accessible controls include labels, visible focus, sufficient contrast, keyboard/tap alternatives to dragging, and target sizing per CANVAS.md. Sanitize content, validate imports/commands server-side as applicable, preserve ownership/RLS/room authority, never expose protected image URLs or private notes in export/learner projection. Do not weaken safeguards to make tests pass.

## 11. Reference engineering patterns

Use public documentation as research references, not an instruction to install an SDK or a claim of current VibeSchool support. Verify licensing, version and compatibility before dependency decisions.

- [tldraw editor architecture](https://tldraw.dev/sdk-features/editor): centralized editor commands and extensibility.
- [Konva overview](https://konvajs.org/docs/overview.html): transformation, rendering and hit-testing patterns.
- [Floating UI](https://floating-ui.com/docs/react): anchor positioning and viewport-aware overlays; dragging/lifecycle still require a shared manager.
- [Excalidraw source](https://github.com/excalidraw/excalidraw): minimal editing experience and configurable UI.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/): keyboard access, focus, target sizing and non-drag alternatives.

Default decision: retain and consolidate existing engine. No third-party replacement is approved by this contract.

## 12. Foundation acceptance gates (release-blocking)

All applicable gates require exact-head evidence. A foundational defect cannot be waived merely because a slide looks acceptable. Tests should use existing supported fixtures first: text, rectangle, authorized image and interactive ruler; then at least one additional supported instrument, legacy content, multiple objects and consumer integration. A missing required capability must be reported, not simulated by an inert control.

| Gate | Required proof |
| --- | --- |
| F01 Viewport and coordinates | Full-area real SVG/canvas, transform round-trips and accurate placement across required screen sizes, zoom, pan, rotation and fit; overlays change bounds ≤1 CSS px |
| F02 Model and validation | Stable IDs, typed valid payloads, round-trip, rejected malformed/duplicate/oversized data, supported legacy fixtures preserved |
| F03 Renderer | Consistent object geometry in editor, preview, learner projection and supported exports; private controls/assets excluded |
| F04 Input | Pointer, touch, keyboard and stylus where available; capture/cancel, pinch and focus; no stuck gestures or unintended drawings |
| F05 Interaction | Direct instrument use vs object transform, independent selection of multiple objects, cancellation, locks and invalid action rejection |
| F06 Registry | One shared common action path, working tools, declared capabilities; no new standalone editor per instrument |
| F07 Overlays | One-click retrieval; drag/close/minimize/restore/reset; edge clamping, focus, keyboard alternative, mobile keyboard, no layout reflow or horizontal palette overflow |
| F08 Text | In-place entry and formatting, IME/caret retained during save, clipboard sanitization, undo and reopen |
| F09 Transactions | Coherent gesture undo/redo; cancellation, failed validation, conflict recovery, duplicate/delayed acknowledgement, no history for private overlays; §8 scenario evidence |
| F10 Document and capacity | §9 boundary inventory, fixtures and justified budgets; below/at/above-limit tests; migration/legacy compatibility, no truncation or unauthorized asset access |
| F11 Persistence and sync | §8 lifecycle/failure matrix including save/reopen, refresh/reconnect, clear/delete and stale retry where supported, failed save, concurrent/stale revision cases; private draft and learner projection isolation |
| F12 Performance/accessibility | §10 repeatable device/workload metrics against CANVAS.md budgets, keyboard and non-drag alternatives, responsive evidence, truthful unsupported status |
| F13 Integration/release | Existing Slides, Whiteboard and affected Minis compatibility; authorized teacher/learner tests; current-main scope lease, required preflight/CI, independent assurance when required, exact-head merge and production verification |

Browser matrix: 360×780 mobile, 680×650 split-screen, 1440×900 desktop, supported landscape, touch/virtual keyboard where available. Capture actual canvas and overlay bounds, workspace scroll dimensions, before/after screenshots, test commands/results, exact SHA, environment and measured workloads. Run applicable C01–C12, S01–S10 and W01–W12 in addition to these gates. For shared-foundation changes, cover both Slides and Whiteboard; affected Minis and other existing consumers require compatibility regression checks, not invented product gates. Reuse evidence for overlapping requirements only if it proves both. No mockup, outer-wrapper measurement, historical CI or screenshot alone certifies the foundation.

### Cross-contract gate applicability

| Change scope | Applicable acceptance proof |
| --- | --- |
| Shared foundation or Canvas behavior | F01–F13 and C01–C12; affected Slide and Whiteboard gates, including their cross-workspace and compatibility scenarios; affected existing consumers regression-tested |
| Slide-specific behavior | S01–S10 and affected F/C gates; Whiteboard integration regressions when shared behavior or switching is affected |
| Whiteboard-specific behavior | W01–W12 and affected F/C gates; Slide integration regressions when shared behavior or switching is affected |
| Complete foundation stabilization | All 47 gates (13 F + 12 C + 10 S + 12 W), with shared evidence where it actually proves each gate |

For a narrow repair, use the existing governance process to document impact and evidence-backed applicability; this does not certify the full stabilization or authorize feature expansion. In particular, a visual-only fix does not certify persistence, live authority or recovery. No additional gate identifiers or duplicate evidence system are introduced here.

### Completion evidence and scope control

Use one evidence record per applicable gate in the existing Cyborg/PR workflow: gate ID, applicability and reason, exact candidate SHA, fixture/environment, test command or browser steps, expected and actual result, evidence reference, PASS/FAIL/BLOCKED or evidence-backed N/A where permitted. Reuse evidence across F/C/S/W gates only when the same observation proves each invariant. Pending, stale or unverified mandatory evidence is not PASS; N/A must not hide a required capability. Record defects and blockers under the existing governance process; do not introduce a separate certification system. No numerical specification rating can substitute for these gates.

## 13. Implementation order and change control

1. Current truth: inspect AGENTS.md/Cyborg, exact main, overlapping PRs/issues, actual routes, all consumers, protocol and backend constraints. Acquire scope lease and record requirements; preserve unrelated concurrent work.
2. Stabilize viewport, renderer boundaries and common coordinates. Verify actual drawable surface. No global CSS regression.
3. Consolidate document/object commands, registry and input state around existing code; do not unnecessarily replace the renderer or data authority.
4. Implement one shared overlay manager and direct interactive controls; remove inline management from active workspaces. Repair text focus and transaction handling.
5. Reconcile history, saves, revisions and capacity. Migrate only if evidence requires it and all authority/compatibility gates permit it.
6. Test foundation independently with fixtures, then integrate Slides and Whiteboard without duplicates. Verify Minis compatibility and presentation continuity; keep advanced additions frozen until applicable gates pass.
7. Follow exact-head CI, review and merge gates, post-merge checks and authenticated production smoke; record remaining blockers honestly. Resume feature expansion only with verified foundation acceptance.

Changes to these contracts require explicit review, impact assessment and regression evidence. Keep the twelve responsibilities logical: prefer small shared helpers and existing components over a new abstraction for every term. Do not require a new framework, rendering engine, database, microservice, collaboration protocol or registry infrastructure beyond what the verified problem needs. A narrowly scoped repair that satisfies the same invariant is valid. Existing working features must remain usable during staged stabilization; report missing capabilities without adding inert controls.

Revision 1.2 closed the seven identified specification gaps: transaction/conflict semantics, capacity decision procedure, document lifecycle, minimal object registration, repeatable benchmarks, failure handling, and explicit Whiteboard release gate coverage. Revision 1.3 aligns the four contracts, establishes single ownership and clarifies gate applicability. Neither revision establishes any new implementation or production-readiness claim. This specification is not a technical freeze, PR, scope lease, implementation or deployment. Keep all existing services operational and preserve existing permissions.

## Normative design acceptance amendment — 30 November 2026

**Reuse working infrastructure, not rejected user interfaces.** Architectural reuse means retaining validated document models, commands, transactions, rendering, authorization, persistence and compatibility. It does not require retaining existing JSX, settings panels, navigation, labels, tool groupings or visual appearance. Replace rejected interaction patterns even when their existing code passes tests. A deliberately isolated design prototype (see #2209) may validate a new interaction without changing existing editors; it is not a second production engine, canonical storage path or permission authority. Integrate only its approved, verified interaction pattern through the owning engine.

Design evidence is a mandatory release gate in addition to security and CI. Record exact owner-approved reference artifact/revision, task, viewport and candidate SHA; show the real rendered default, hover/focus, selected, active edit, popup, result, dismissal and recovery states where applicable. Test actual actions, content, coordinates, history, save/reopen and live projection, not static screenshot resemblance or wrappers alone. An owner-rejected layout fails even if all automated tests pass. No substituted old panel, disguised legacy form, hidden duplicate tool group, unsupported placeholder or cosmetic-only restyle may be certified as completion. If a reference conflicts with authorization, accessibility or existing protocol safety, preserve safety and explicitly reconcile the design; never silently substitute a rejected interface.

One shared accessible SVG icon-button, tooltip and overlay foundation; familiar icons without permanent duplicate labels in compact toolbars. Labels on hover and keyboard focus; click/tap activates the actual action or opens its named popup without an extra discovery tap. Touch alternatives, screen-reader names, focus, state and 44 CSS px target goal remain. Important actions, warnings, confirmations and ambiguous labels stay explicit. Domain tools own their distinct UX but use these primitives. CANVAS.md owns specific tool layout and interaction, including independent Text. Use exact reference artifacts when available and verify approved visual changes with real desktop/mobile browser evidence. Do not infer approval from silence or CI.
