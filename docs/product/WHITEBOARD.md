# VibeSchool — Canonical Whiteboard Contract

**Revision:** 1.1 — 29 November 2026  
**Status:** Proposed canonical consumer contract; pending repository adoption, implementation and verification.  
**Scope:** Whiteboard preparation and live teaching in VibeClass, with reuse of the shared VibeCanvas engine.  
**Authority:** Subordinate to AGENTS.md, Cyborg governance, security and existing canonical architecture. Inherits [FOUNDATION.md](FOUNDATION.md) (technical architecture) and [CANVAS.md](CANVAS.md) (editing experience). Coordinates with [SLIDE.md](SLIDE.md) (structured teaching pages). This contract does not authorize new broadcast authority, a second editor, database changes or production activation.

> The whiteboard is a freeform teaching surface. Write, draw, demonstrate and explain immediately. The canvas stays in place; tools and management float above it.

## 1. Purpose

The whiteboard is for spontaneous teaching: solving equations step by step, sketching a diagram, explaining a misconception, working through a learner's answer, brainstorming or manipulating a teaching instrument. A teacher can begin with a blank board without preparing slides. A board may also be prepared privately, saved and reused when the existing storage and permissions support that workflow.

Unlike a slide, a whiteboard is not an ordered lesson presentation page with a compulsory aspect ratio, title or transition. Freeform refers to how teachers work, not a claim of unlimited coordinates or storage. Existing finite boards and board pages are valid; expandable or infinite workspace behavior requires a verified compatible foundation.

Example: while presenting slide 5 of a fractions lesson, the teacher opens a whiteboard, draws two fraction bars, explains why their denominators differ and returns directly to slide 5. The deck and board retain their own content and editing state. VibeClass remains the same session throughout.

## 2. Ownership and canonical architecture

| Layer | Owns | Must not own |
| --- | --- | --- |
| FOUNDATION.md | Object/document contracts, renderer, input, geometry, transactions, storage, migration and performance | Whiteboard navigation or classroom lifecycle |
| CANVAS.md | Shared tools, direct manipulation, contextual editing and draggable popups | Board-specific identity or management |
| WHITEBOARD.md | Board identity, freeform workspace policy, page/navigation behavior, board-specific management and presentation integration | A duplicate editor, renderer, tool registry, history engine, popup manager or broadcast channel |
| SLIDE.md | Bounded pages, deck sequence, slide management and presentation integration | Whiteboard state |
| Presentation Stage | Authorized shared content reference, revision and learner projection | Private editor state or live admission authority |
| VibeClass | Ready/live state, admission, audio, chat and classroom controls | Independent drawing tools or content authority |

```text
FOUNDATION.md → CANVAS.md
                 ├── SLIDE.md (structured teaching pages)
                 └── WHITEBOARD.md (freeform teaching boards)
                          ↓
             Presentation Stage (authorized content only)
                          ↓
                   VibeClass learners
```

These are logical responsibilities, not new services or mandatory routes. Reuse the existing canonical implementation and authorized presentation commands. Presentation and VibeClass remain existing system boundaries; separate PRESENTATION.md and VIBECLASS.md are not included in this local document set.

## 3. Default workspace and geometry (P0)

- Open directly to the working board. A new board is blank and immediately drawable. No compulsory title, instructions, decorative card, nested drawing rectangle or permanent sidebar.
- The actual canvas viewport fills 100% of the available teaching area after minimal classroom chrome, within 1 CSS pixel per edge. Use the Foundation coordinate system; do not stretch content or break pointer mapping to fake coverage.
- Show only minimal retrievable controls: primary tool toggle, board management toggle and compact navigation/fit actions where applicable. Default board-management and advanced settings overlays are closed.
- No workspace scrolling in normal teaching. Pan and zoom navigate content, not the web page. Opening, moving, minimizing, restoring or closing overlays must not change drawable geometry at unchanged camera and host dimensions.
- Plain, grid and ruled backgrounds use supported existing document settings. Additional backgrounds, pages or expansion are subject to the shared protocol and verified capacity. Grid alignment and snapping are optional where supported, never imposed.
- Preserve document coordinates, object proportions and input accuracy across viewport resizing, zoom, pinch, landscape, mobile keyboard and learner rendering. A bounded logical board may be fitted predictably; a future expandable board must have explicit safe bounds, persistence and navigation semantics.

## 4. Shared tools and direct interactive editing (P0)

All common tools inherit CANVAS.md. One activation reveals the primary palette, and one additional activation selects a common tool. No horizontally scrolling palette or mandatory nested menu for basic drawing.

| Tool category | Expected experience |
| --- | --- |
| Drawing | Pen, highlighter, eraser, shapes, arrows and lines through the canonical tool registry |
| Text | Edit where text appears; shared formatting, caret, keyboard and IME handling |
| Objects | Select, move, resize, rotate, duplicate, lock, layer and delete using the shared commands where supported |
| Teaching instruments | Insert directly on the board; use instrument handles or controls without leaving it |
| Media and diagrams | Use the existing compatible insertion/asset adapters and permission checks |
| History | Shared undo/redo with sensible stroke and gesture transactions |
| Camera | Pan, zoom and fit through the shared viewport controller |

For example, adjust ruler endpoints directly, change an angle with instrument-specific handles, move a clock hand or shade a fraction model where these capabilities are verified. Keep use, selection/transform and advanced properties distinct. Unsupported desired capabilities must be tracked and not represented as functional controls. Do not open a separate editing route or an inline settings form underneath the board.

## 5. Canonical floating popup system (P0)

All whiteboard palettes, object properties, insert pickers, backgrounds and management use the shared popup manager in FOUNDATION.md and CANVAS.md. No whiteboard-specific implementation of drag, stacking, placement or focus management.

- Popups overlay the canvas, can be repositioned within the visible workspace, and support dismiss, minimize, restore, keyboard/tap alternatives and reset position according to the shared contract.
- Object properties initially anchor near the selected object when possible. They can be moved away to reveal teaching content; closing a popup does not delete or reset the object.
- Keep interactive controls visible and reachable on small screens and when the virtual keyboard opens. Only bounded popup content may scroll if necessary; no scroll-to-edit workflow, horizontal primary-palette overflow or document reflow.
- Popup movement does not mutate document geometry or create history entries. Popup position, camera, selected object and active tool are private editor state; no private editing chrome is sent to learners or included in exports.

## 6. Board management — independent of object editing

Board management organizes working surfaces. It does not edit individual objects or manage the classroom. A board has a stable identity; if the existing implementation is paged, page identity and navigation must be preserved across save, reopen and reconnect. Reconcile current page identifiers with the actual protocol before changing the data model.

| Action | Required behavior |
| --- | --- |
| Open whiteboard | Restore the current working board in the same classroom workspace; create a blank board when no board exists and creation is permitted |
| New board/page | Explicit action; do not erase or silently replace existing work; verify capacity and save state |
| Navigate | Direct previous/next or board picker where applicable; display actual current position |
| Board list | One-click dismissible overlay; show current and presented board/page separately |
| Rename, duplicate, delete | Expose only where supported; use stable identity and explicit safeguards for destructive operations |
| Clear board/page | Explicit scope, confirmation where appropriate, and undo/recovery according to supported policy; never delete published history implicitly |
| Save/reopen | Preserve supported editable objects, page/board identity, backgrounds and authorized assets |
| Export | Content only, using verified supported formats and existing asset permissions; no teacher overlays |
| Return to slides/classroom | Restore the previous working context without ending the room or discarding the board |

Board management stays hidden by default. It must not introduce slide deck transitions, compulsory slide titles or a second object management interface. Reordering pages, copying objects across workspaces, saving a board as a slide and distributing after-class board resources are conditional extensions, not prerequisites for the current foundation stabilization. Verify compatibility and authorization before activation.

## 7. Teacher workspace and live presentation (P0)

The board must work in the same workspace before and during broadcast. Entering VibeClass is distinct from Start Live; private board preparation does not implicitly start a public class or publish content. Existing eligible zero-learner hosting and admission safeguards remain intact.

```text
VibeClass ready → Open whiteboard privately → Prepare
       ↓ Start Live (explicit authorized classroom action)
VibeClass live  → Show to class (explicit board presentation)
               → Authorized shared edits → Learner projection
               → Return to prior working slide/board (private selection)
               → Show to class (explicit change of presented content)
```

Track the teacher's working content and the learner-facing presented content independently. Opening a board while a slide is presented leaves the learner stage unchanged until explicitly switched. Show truthful private/shared-editing status. When a board is explicitly presented, the shared renderer projects its authorized revision, not the teacher's viewport chrome, popups, unpublished material or private notes. Authorized shared edits follow the existing version-checked session command; ordinary draft changes remain private. Reject stale, unauthorized or ended-session writes, and recover to the authoritative shared revision on reconnect.

Returning to slide 5 restores the prior deck, selected page, unsaved draft where recoverable, editor history and camera where supported. It does not implicitly present slide 5. Reopening the board restores its own working context. Ending or hiding board presentation must not disconnect audio or end the classroom. Classroom connectivity and audio connectivity remain separate, truthful VibeClass states.

Learners see the content with preserved geometry and appropriate fitting. Teacher-only editing is the default. Learner annotation or collaborative whiteboarding requires a separate explicit authorization, role policy, conflict model and verification; it is not granted by this document.

## 8. Data, persistence, capacity and compatibility (P0)

Inherit [FOUNDATION.md](FOUNDATION.md) §§5, 8–10 for object registration, transaction/conflict behavior, document lifecycle, failure recovery, capacity decisions, migration and reference benchmarks. Board-specific management uses these existing shared commands and persistence interfaces. Do not build a separate whiteboard persistence or undo/redo system. Maintain document identity separate from room identity, private selection and shared presentation. Use nonblocking saves, truthful pending/saved/failed indicators and recovery of acknowledged changes. Reconcile unsent work without overwriting newer revisions. A save acknowledgement must not reset an active pen gesture, text caret, selected object or popup state.

The prior source audit in FOUNDATION.md §2 recorded VBOARD1 constraints: 3,500 serialized characters, at most 40 objects, 180 characters per text object, up to 30 board pages and 320×220 logical base coordinates. These are observed source limits, not target capacities or fresh production measurements. A fixed finite board is not automatically defective. Show real capacity errors without silently truncating strokes or content; do not bypass existing limits in the UI. Before expanding capacity or introducing infinite navigation, trace validators, server commands, storage, transport, rendering, recovery, backward compatibility and security end to end. Preserve supported legacy boards, slides, image references and learner projections.

## 9. Existing implementation audit and repair boundary

The earlier shared-engine audit in FOUNDATION.md identifies `LiveBoardProtocol.ts`, `LiveObjectBoard.tsx`, `LiveSlideBodyEditor.tsx`, `EditableSlideCanvas.tsx`, `LiveSlideCanvas.tsx` and shared CSS as relevant evidence. It establishes a reusable object model, renderer, pointer transforms, drawing and object operations, but also identifies in-flow settings and selection controls. It does not establish current whiteboard route readiness or all board-specific capabilities.

Before mutation, trace the current whiteboard entry, host container, board identity/page operations, persistence, room commands, permission checks, learner renderer and browser tests from current main. Check overlapping PRs and exact deployment. Fix shared foundation defects once; use a scoped consumer adapter only for board-specific policy. Preserve slide and Minis compatibility. Do not invent a route, new engine or database authority solely to implement this contract.

## 10. Whiteboard acceptance gates (release-blocking)

Applicable F01–F13 and C01–C12 are prerequisites. These board-specific W01–W12 gates extend rather than replace them. Follow the Foundation cross-contract applicability and completion-evidence rules, including affected Slide regressions. A narrow board repair is not certification of the full foundation. Shared exact-head evidence may satisfy multiple gates when it proves each requirement. Future optional capabilities are not counted as implemented or required to expand stabilization scope.

| Gate | Required proof |
| --- | --- |
| W01 — Blank board | Actual drawable viewport fills available space; immediately draw without mandatory setup or title |
| W02 — Tool access | One click reveals tools; one more selects common tool; no workspace scroll or palette horizontal overflow |
| W03 — Overlay invariant | Tools, object properties, insert and management popups drag/minimize/close/restore without changing canvas bounds beyond 1 CSS px at fixed camera and host |
| W04 — Freeform geometry | Pan/zoom/fit, accurate strokes and object placement, touch/pointer cancellation and background changes; verify supported finite/expandable board policy |
| W05 — Shared objects | Text, rectangle, image and supported adjustable ruler share canonical commands; independent manipulation, direct instrument use, no scrolling to properties |
| W06 — Management | New/open/navigate/clear and other verified operations preserve identity and unrelated work; capacity and destructive-action safeguards work |
| W07 — History | Undo/redo of strokes, edits, object transforms and supported board changes; no interrupted text or duplicate gesture commits |
| W08 — Persistence | Save/reopen, refresh, offline/degraded-network recovery and explicit failure handling; acknowledged edits survive; legacy boards and assets retained |
| W09 — Live stage | Private board remains private; explicit presentation and authorized edits synchronize; stale and unauthorized writes rejected; reconnect restores shared revision |
| W10 — Workspace switching | Present slide 5, open board privately, present board, explain, return to slide 5 and explicitly resume presentation; preserve room, audio state, deck, board and working history |
| W11 — Responsive/accessibility/performance | 360×780 mobile, 680×650 split desktop, 1440×900 desktop and supported landscape; keyboard/tap alternatives, focus, touch targets, IME, measurable Foundation/Canvas performance targets |
| W12 — Release evidence | Current-main audit, scope lease, exact-head preflight and CI, actual browser screenshots/metrics, authenticated teacher/learner negative and positive tests, merge and production smoke under AGENTS.md |

### Required browser scenarios

1. Open a blank board at each reference viewport; measure real editable surface and workspace scroll dimensions. Draw a stroke immediately.
2. Open, move, minimize, restore and close primary palette, board list and selected-object popup. Verify drawable bounds and object coordinates remain unchanged. Test touch, keyboard reposition and mobile virtual keyboard.
3. Insert text, a rectangle, an authorized image and a supported adjustable ruler; use each, select and transform independently, undo/redo, save and reopen. Test invalid/oversized data and interrupted pointer gestures without silent loss.
4. Run slide → private board → explicit board presentation → shared edit → return to slide → explicit slide presentation with authorized teacher and learner accounts. Test reconnect, stale revisions, denied access, private draft isolation and no teacher controls in learner output. Verify existing classroom and audio status are not reset by workspace changes.
5. Record exact SHA, screenshots, measured canvas bounds, timings, test results and any unsupported capabilities. CI alone or a mock-up does not prove acceptance.

## 11. Implementation sequence and feature freeze

1. Reconcile current repository truth and overlapping work under governance; verify existing board and slide dependencies.
2. Stabilize FOUNDATION.md responsibilities and CANVAS.md shared editing gates using a small reference set of objects. Repair geometry, overlay, direct manipulation, save and history at the shared layer.
3. Connect the existing Whiteboard consumer to the canonical foundation; remove board-specific inline management and preserve supported navigation and data.
4. Verify private/live stage integration and continuity with SLIDE.md using the existing authorized session mechanism.
5. Pass applicable foundation, canvas, slide-cross-workspace and W gates; release through the governed exact-head process.

Freeze unrelated whiteboard feature expansion during stabilization while retaining existing services. No competing tool palettes, editing engines, popup managers, renderers or session mechanisms. Future changes must identify their ownership boundary, preserve compatibility and supply regression evidence. This specification is not a code implementation, feature flag, repository adoption or certification.

## Normative design acceptance amendment — 30 November 2026

Inherit Foundation and Canvas design acceptance. Do not treat a legacy board form, grouped text/drawing tool or settings strip as acceptable merely because it shares the underlying renderer. Provide the same independent Text action and in-board editing with contextual formatting as Slides; Draw, Shapes, Instruments and Media remain directly accessible tool families. Board-specific navigation and page management must not own object editing or open a second editor. Popups do not shrink or reflow the board.

Verify real insertion and formatting at the target board coordinate, direct instrument manipulation, drawing, undo/redo, page switch/return, save/reopen, touch/keyboard and live projection. Show actual browser states compared to the approved reference; a tool that exists but exposes the rejected interaction fails acceptance. Preserve existing board and permission paths while evaluating replacement UX; integrate only through the shared authority. Private board access is separate from the one explicit Go Live action and explicit presentation.
