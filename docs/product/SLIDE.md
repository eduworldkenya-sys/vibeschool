# VibeSchool — Canonical Slide Contract

**Revision:** 2.2 — 29 November 2026
**Status:** Proposed owner-directed stabilization standard; pending repository adoption and implementation verification.
**Scope:** Standalone VibeClass slide workspace, including private preparation and live teaching. Shared slide components must remain compatible with other VibeSchool surfaces.
**Related work:** GitHub issues #2139 and #1798; reconcile PRs #2190, #2196 and deployed #2197 before overlapping implementation.

## 0. Inheritance from FOUNDATION.md and CANVAS.md

[FOUNDATION.md](FOUNDATION.md) is the technical parent contract. [CANVAS.md](CANVAS.md) defines the shared editing and rendering experience on that foundation. SLIDE.md governs slide-specific identity, page bounds, deck organization and presentation integration. For shared viewport, object, tool, interaction, popup, history, persistence and rendering requirements, inherit CANVAS.md rather than create slide-specific duplicate systems. Where previous text describes a floating palette or settings, use the canonical draggable popup manager. Do not alter slide geometry when a popup opens, moves, minimizes or closes. No interactive object may open a separate management workspace or inline form requiring scrolling to edit. Use direct manipulation first; advanced properties appear in a bounded, movable contextual popup. Preserve shared content geometry, legacy compatibility and private versus presented state. Applicable foundation gates F01–F13, canvas gates C01–C12 and slide gates S01–S10 must be satisfied for stabilization acceptance; overlapping evidence may be reused when it proves each requirement. The actual full viewport must fill available space; a fixed logical page can be fitted with predictable letterboxing, never distorted to fill the viewport. These specifications do not themselves implement or enforce a freeze.

Foundation §§5, 8–10 own object registration, transaction/conflict behavior, document lifecycle, failure recovery, capacity decisions and reference benchmarks. Slide-specific save/reopen, live editing and deck operations must use these contracts without creating a second command, history, storage or synchronization authority. Apply the Foundation cross-contract gate applicability rules, including affected Whiteboard regression evidence; a narrower slide fix is not full foundation certification.

## 1. Purpose

A slide is a complete, directly editable teaching page with a stable identity and a defined logical page boundary. A presentation (deck) is an ordered collection of slides. A slide is not a form, a drawing rectangle inside a page, or a collection of permanent editor panels.

The educational purpose of slides is to organize, prepare, deliver, save and reuse a structured lesson. Each page can introduce an idea, explain a concept, demonstrate a process, provide a worked example, prompt a learner activity, support an assessment or summarize learning. These are possible purposes, not mandatory templates or reserved regions. A teacher may create slides before or during teaching, teach with a single slide, or teach without slides at all. A blank slide remains genuinely blank and editable. Slides are not restricted to text or static presentations: each may contain multiple independently editable teaching objects using supported capabilities.

Example: a fractions deck may progress from introduction to halves, quarters, comparison, worked examples, learner practice and summary. Do not force this sequence on every teacher.

The teacher should be able to open a blank slide and immediately write, draw, insert, move, explain and present without learning a complicated interface.

> The slide is the editor. Tools float above the slide; they never divide or resize it.

## 1.1. Architectural ownership: canvas, slide, whiteboard, presentation and classroom

| System | Owns | Must not own |
| --- | --- | --- |
| Canvas Engine | Shared object representation, editing, rendering, drawing, coordinate transforms, selection, tools and history. | Classroom lifecycle, slide ordering or authority to broadcast. |
| Slide | One bounded teaching page, its content and stable identity. | Classroom controls or the authority to publish itself. |
| Slide management | Deck identity, slide order, navigation, creation, duplication, deletion, persistence and import/export where supported. | Object editing or learner admission. |
| Whiteboard | Freeform explanation and demonstration, with its own board state and navigation. | The slide deck or automatic changes to its active page. |
| Presentation Stage | The authoritative currently shared content reference, revision, presentation state and learner projection. | Private drafts, editor chrome or session admission authority. |
| VibeClass | Private-ready and live session lifecycle, audio, learners, chat, admission and classroom controls. | Independent copies of teaching tools or slide rendering logic. |

The slide and whiteboard should reuse the canonical canvas engine and tools. Their document models and navigation may differ: slides have defined page boundaries and order; whiteboards support freeform working space, with expansion subject to validated existing protocol capabilities. Do not invent an infinite canvas, duplicate renderer, new storage authority or new session engine just to enforce this conceptual separation.

```text
VibeClass (session and classroom controls)
  ├── Teacher workspace (private preparation or authorized shared editing)
  │     ├── Slide deck → selected slide ──┐
  │     └── Whiteboard → selected board ──┤
  │                                       └── shared Canvas Engine
  └── Presentation Stage (authorized shared content)
        └── Learner view (content only, no private editor controls)
```

Documentation boundaries: `FOUNDATION.md` (technical foundation), `CANVAS.md` (shared editing experience), `SLIDE.md` (pages and deck management), `WHITEBOARD.md` (freeform working space), `PRESENTATION.md` (shared content and synchronization), `VIBECLASS.md` (classroom lifecycle). FOUNDATION.md, CANVAS.md, SLIDE.md and [WHITEBOARD.md](WHITEBOARD.md) are present in this local document set. PRESENTATION.md and VIBECLASS.md remain intended boundaries, not completed or adopted documents. This contract must remain compatible with the existing canonical architecture.

## 1.2. Teacher selection is not learner presentation

Maintain independent identities for the teacher's selected working content and the content currently shared with learners. A teacher may privately open or edit slide 6 while learners continue seeing slide 5. Opening tools, switching the private workspace, browsing thumbnails, preparing a whiteboard or importing a deck must never change learner content implicitly. While live, **Show to class** explicitly selects the content for the Presentation Stage; private preparation is permitted before broadcast, but presentation to learners requires an authorized live session. Explicit live editing of the shared item follows the existing authorized synchronization path, with clear shared-editing state and error recovery.

The Presentation Stage renders slides or whiteboards as appropriate and may support other existing content types (PDF, textbook, image, media, activities and supported web embeds). Only verified supported types may expose functional presentation controls; do not add placeholder actions. Learners see shared content, not private notes, answer keys, editing controls or unpublished objects. Learner rendering and teacher shared-content preview must preserve the same logical object geometry.

Switching from slide 5 to a whiteboard must preserve the deck, selected slide, draft and undo state. Return to slide 5 directly; returning to the private workspace does not itself change the shared stage. Explicitly present slide 5 to resume its learner projection. Reuse existing presentation history and room synchronization rather than creating another broadcast mechanism. Copying compatible objects or saving a board as a slide is a desired future capability only after compatibility, ownership and persistence are verified; it is not a reason to expand the current stabilization scope.

## 2. Non-negotiable visual contract

| Requirement | Canonical behavior |
| --- | --- |
| Default workspace | One clean, uninterrupted canvas occupying all available teaching space. |
| Blank slide | White by default; no compulsory title, placeholder, nested drawing box, kicker or separate content section. |
| Tools | One visible icon opens or dismisses the primary floating palette. |
| Tool palette | Compact, vertical or wrapping icons; no horizontal scrolling; movable or dockable to either side without resizing the canvas. |
| Settings and insertion | Available inside the floating tool system, not a form beneath the canvas. |
| Selection | Object-specific controls appear only when an object is selected or a relevant tool is active. |
| Slide navigation | Compact floating previous/next, count and slide-list controls; thumbnails hidden by default. |
| Classroom controls | Owned by VibeClass, not the slide. Compact and retrievable without splitting the slide. |
| Scrolling | No page/workspace scrollbar during normal slide editing. Long overlay menus may scroll within their own bounds. |
| Styling | White surfaces, restrained blue accents, readable icons, consistent controls, accessible focus and contrast. |
| Responsive | Same interaction model on phone, tablet, split-screen desktop and full desktop. |

## 3. Workspace and live lifecycle

VibeClass owns the session; the slide owns the teaching surface. Entering the classroom and broadcasting are different operations.

```text
Go Live (entry) → VibeClass ready / private → Start Live → VibeClass live
                           ↕                                  ↕
                      Same slide workspace and tools throughout
```

- Private preparation does not create a public broadcast, publish draft content or show a false LIVE indicator.
- Start Live explicitly creates or resumes the authorized live session. Preserve zero-learner hosting for eligible published tutors and existing admission controls.
- A teacher can speak without presenting a slide, and can choose to show a private draft to the class when ready.
- Starting or ending slide presentation does not end the classroom. Leaving the slide tool returns to the classroom.
- Private drafts and the currently shared slide are clearly distinguished. Edits to private content never leak to learners; explicitly editing shared content uses the existing authorized synchronization path.
- This describes the intended lifecycle, not a claim that the current production entry already works this way. Deliver lifecycle changes separately from geometry repair if needed to avoid regressions.

## 4. Canonical canvas model

- One slide may contain multiple independent objects: text, handwriting, shapes, photos, charts, diagrams and supported adjustable teaching instruments.
- Objects use stable identities and the existing canonical board/slide protocol. Reuse existing object manipulation, undo/redo and persistence; do not introduce a second renderer or data model.
- Text and titles are editable directly on the teaching surface. A new blank slide must not reserve a title band. Preserve meaningful titles and text from existing slides; never silently discard content during conversion.
- Select, move, resize, rotate, duplicate, delete, layer and lock objects wherever the existing model supports those operations. Unsupported operations are not represented as functional controls.
- Preserve logical coordinates and aspect ratio across editing, presentation, save/reopen and learner rendering. The canvas viewport fills its available container; fitting content must not distort shapes or break pointer-to-coordinate mapping. Any letterboxing is part of the viewport, not a separate editor panel.
- Zoom and pan operate on content; they do not resize the workspace. Fit/reset is available. Preserve accurate hit testing for pointer and touch at all supported zoom levels.
- Preserve old decks, imported materials, photos and supported legacy content variants. No destructive migration or conversion without an explicit user action and appropriate protection.

## 5. Tool access and interactions

### Primary palette

The primary palette exposes the existing common tools immediately after one click, without another mode-selection menu: select, hand/pan, pen, highlighter, eraser, text, shapes, insert, undo and redo. Tool selection is a direct action. More specialized choices may use a compact contextual flyout; avoid nested navigation.

### Contextual controls

| Selection or action | Relevant controls |
| --- | --- |
| Pen or highlighter | Colour and stroke width |
| Text | Text input and supported formatting |
| Shape | Supported fill, stroke and geometry |
| Chart, diagram or instrument | Supported data, properties and manipulation |
| Photo | Existing protected upload and supported image controls |
| Canvas/background | Plain, grid, ruled, zoom, fit and existing export actions |

- Keep insert, canvas settings and object properties within overlays. No inline settings disclosure below the slide.
- Text entry should focus predictably; clicking tools should not lose active edits or reset the slide.
- Escape dismisses the current overlay and restores focus where appropriate. Pointer/touch input remains usable outside overlays.
- Tool controls must be labelled for assistive technology, keyboard accessible and large enough for touch.
- Destructive actions such as clearing a slide retain the appropriate confirmation and undo behavior.

## 6. Navigation and state

- Keep slide list, adding slides, previous/next and presentation actions accessible without permanently occupying canvas space.
- Opening or closing the tool palette, thumbnails, insertion menu or object inspector must not change the canvas viewport geometry.
- Save, refresh, reconnect and switching slides preserve the appropriate draft and current shared-slide identity.
- Preserve private notes, assessment answer isolation, media permissions and classroom ownership checks.
- The observed 30-slide limit is not a design target. The board protocol separately caps pages at 30 and restricts object/text/payload capacity; these are not proof of every server or deck limit. Follow FOUNDATION.md §9 to trace all limits, validate compatibility and preserve data before changing any bound. Do not remove safety bounds by changing only a frontend button.
- Classroom connectivity and audio connectivity are separate states. The slide redesign must not claim to fix audio; maintain existing recovery controls and report truthful status.

## 6.1. Slide management contract

Separate deck operations from object tools. The slide-list overlay is hidden by default and opens/dismisses with one click; opening it must not resize the canvas. Thumbnails represent actual saved or draft content and show selected versus presented state distinctly. Provide direct previous/next navigation, current position and a clear Add slide action. Where supported, provide duplicate, reorder, delete, deck save/reopen, import/export and private preview in the management overlay or slide-specific context menu. Preserve stable slide identity when reordering, and distinguish object undo from deck-level changes. Destructive actions must use existing safeguards and preserve published history. No unsupported or inert buttons; missing capabilities are tracked outside the active stabilization scope.

## 7. Existing code and repair boundaries

The following source-level causes were identified in the earlier repository inspection. Recheck current main before implementing; paths or behavior may have changed.

| Component | Repair direction |
| --- | --- |
| `components/live-classroom/EditableSlideCanvas.tsx` | Own one floating palette and pass a stable tool host to existing controls. |
| `components/live-classroom/LiveSlideCanvas.tsx` | Avoid mandatory kicker/title/content partitions in the standalone editable variant; preserve learner and legacy rendering. |
| `components/live-classroom/LiveSlideBodyEditor.tsx` | Make the existing visual editor fill the available surface; avoid separate layout regions for tool controls. |
| `components/live-classroom/LiveObjectBoard.tsx` | Keep canvas, insertion/settings and selection controls correctly separated; portal overlays rather than placing controls below SVG. |
| `components/live-classroom/LiveClassroom.module.css` | Remove standalone nested drawing-height caps and overflow traps; use scoped full-height layout and responsive palette rules. |
| `components/live-classroom/LiveClassroom.tsx` | Preserve session ownership, slide identity, draft/present behavior and integration with classroom controls. |
| `scripts/test-live-classroom-browser.mjs` | Verify actual editable SVG viewport geometry, not merely the outer slide container. |

Do not globally alter shared styles in ways that break Minis, the whiteboard, legacy slide editor or learner projection. No new backend, duplicate teaching engine or permission bypass is justified by this layout change.

## 8. Acceptance gates

A change is not accepted merely because it looks better in a mock-up or because CI is green.

| Gate | Required evidence |
| --- | --- |
| S01 — Canvas | Actual editable drawing viewport fills available teaching space; no unnecessary nested box or reserved title band on a blank slide. |
| S02 — Tools | One click opens/closes primary palette; icons fit without horizontal scroll. |
| S03 — Geometry | Actual canvas bounding box stays unchanged when tools, thumbnails, insertion and selection controls open/close. |
| S04 — Responsiveness | Browser checks at 360 × 780, approximately 680px split desktop width, and full desktop; portrait and landscape where applicable. No workspace overflow. |
| S05 — Editing | Create, select, move and edit multiple supported objects; undo/redo; zoom/pan and pointer/touch coordinate accuracy. |
| S06 — Persistence | Save/reopen, refresh and reconnect; legacy deck and shared component compatibility; no lost or duplicated content. |
| S07 — Presentation | Private draft stays private; explicit presentation and authorized live editing synchronize correctly; slide identity and navigation remain intact. |
| S08 — Classroom | Ready/live state truthful; eligible zero-learner teacher can start; classroom remains active when closing slide tools; no permission regression. |
| S09 — Accessibility | Keyboard navigation, Escape, focus restoration, labelled controls, contrast and touch targets. |
| S10 — Release | Current-main reconciliation, repository governance, exact-head preflight and required CI, authenticated teacher/learner browser verification, merge and production smoke evidence. |

Test the real drawer/board surface rather than relying on the dimensions of an outer wrapper. Screenshot comparisons must include the blank state, tools open, insert/settings open, selected objects and an existing populated slide.

## 8.1. Mandatory measurable visual acceptance (release-blocking)

These rules refine S01–S10; they are not optional design suggestions. Test the actual rendered editor and its drawable SVG surface, not only the outer slide wrapper. Run against the approved implementation at mobile (360 × 780), split-screen desktop (680 × 650), full desktop (1440 × 900), and supported landscape viewports.

| Check | Pass condition |
| --- | --- |
| Available space | Canvas viewport fills 100% of the teaching area after minimal classroom chrome; allow at most 1 CSS pixel of measurement rounding per edge. No fixed-height nested drawing rectangle, decorative padding, reserved title band or inline settings. Preserve the logical slide aspect ratio using correct coordinate transforms; never stretch objects to fake coverage. |
| Blank state | No visible title placeholder, mandatory text region, content card or unnecessary instructional label. Start with an immediately editable clean canvas. |
| Tool access | Exactly one activation of the visible palette toggle reveals all primary tools; at most one additional activation selects a common tool. No intermediate menu or horizontal scrollbar. Specialized settings may have a contextual overlay. |
| Overlay geometry | Actual canvas viewport and drawable surface bounding rectangles remain unchanged (within 1 CSS pixel) when opening or closing tools, thumbnails, insertion/settings or selection controls, with the same viewport and zoom. Overlay state must not reflow the canvas. |
| Workspace overflow | No horizontal or vertical page/workspace scrolling during normal slide editing. Scroll is allowed only inside a bounded overlay when its contents cannot fit, and never horizontally in the primary palette. |
| Direct editing | Write or draw on the slide, insert supported objects directly onto it, select and manipulate them without navigating to separate editor forms. Existing titles/content must remain intact. |
| Live continuity | The same canvas, slide identity, draft and tool interactions remain available before and during broadcast; Start Live must not reset the slide or trigger a layout switch. Private drafts are not broadcast automatically. |
| Capability preservation | Demonstrate existing supported tools, save/reopen, undo/redo, zoom/pan, presentation and learner synchronization. No decorative, inert or silently removed controls. |

### Required browser proof

1. Capture the blank slide, palette closed, at each required viewport. Measure teaching-area and actual canvas bounds and workspace scroll dimensions.
2. Open the palette once, select a common tool once, close it and confirm the canvas bounds remain unchanged. Repeat for thumbnails, insert/settings and object-specific controls.
3. Create and edit a real populated slide with writing and multiple supported teaching objects; test pointer/touch placement, zoom, fit and undo/redo. Verify the populated slide remains full-area and does not introduce scrolling.
4. Verify private preparation → Start Live → present → edit shared slide → close tools → end class using authorized teacher and learner test sessions. Test zero-learner hosting as a separate positive case. Preserve privacy and correct live/audio status.
5. Record screenshot evidence, measurements, test output and the exact tested commit SHA. Compare with the owner-approved full-canvas design. CI alone, a mock-up, or a screenshot of the outer wrapper is not proof.

### Cross-workspace presentation proof (extends S05–S08)

- Prepare a multi-slide deck, select slide 5 and explicitly present it; select or edit slide 6 privately and confirm learners still see slide 5.
- Open and prepare a whiteboard privately; confirm slide 5 remains shared. Explicitly present the board, make an authorized shared edit and confirm learner synchronization without exposing private controls.
- Return directly to slide 5 with deck order, content and editing state intact; explicitly present it again. Confirm the same classroom session remains active throughout and the common tools retain their interaction model.
- Verify the same isolation on refresh/reconnect and when opening overlays; verify unauthorized presentation and edits are rejected. Preserve existing protocol limits and legacy content.

Any failed, missing or stale check blocks slide acceptance and release progression. Keep the freeze on unrelated slide features until the canonical foundation passes. Do not change the test to accommodate an inferior layout; repair the implementation or explicitly review a change to this contract.

## 9. Feature freeze and change control

Until the shared foundation and slide integration pass their applicable acceptance gates, prioritize layout consolidation, defect fixes, tests and compatibility. Do not add unrelated teaching capabilities, permanent panels, additional navigation systems or competing editors. Keep existing products operational.

Every future slide change must identify its canvas object, primary tool, contextual control or classroom-level responsibility. Extend the existing canonical component, document deviations and supply regression evidence. Changes to this contract require explicit review of the intended behavior, not silent drift through feature PRs.

This document is a specification, not a deployment, feature flag, or technical freeze enforcement. Repository adoption and release must follow `AGENTS.md` and the existing Cyborg governance process.

## Normative design acceptance amendment — 30 November 2026

Inherit Foundation and Canvas design acceptance, including independent Text and direct in-page rich text editing. Slide editing must expose the approved standalone tool families and contextual formatting on the page itself; no old form beside/below the slide, no duplicated text management section, no mandatory inspector or grouped text tool. Reuse the engine rather than rejected markup. Slide list, deck settings and notes are separate contextual operations, never a substitute for object editing. Preserve slide identity, content bounds, undo and private/public separation.

For every claimed text/tool completion, test the actual selected slide on desktop and phone: insert text at a point, edit existing text, format selection, dismiss toolbar, switch/reorder and return, save/reopen and present an authorized projection. Verify no private UI appears to Vibers, no editor remount or canvas shrink. Compare the real default/active states to the approved reference; a passing build with the rejected layout fails this gate. Reconcile Go Live with VibeClass's explicit single-action independent entry; opening private preparation does not start or publish a room.
