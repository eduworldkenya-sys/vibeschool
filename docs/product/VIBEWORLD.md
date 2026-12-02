# VibeWorld — Open Executable Knowledge Foundation

**Revision:** 0.1 — 2 December 2026  
**Status:** Proposed contract and isolated reference implementation; not adopted, merged, deployed or certified.  
**Proposed repository location:** `docs/product/VIBEWORLD.md`  
**Authority:** AGENTS.md and Cyborg; FOUNDATION.md and CANVAS.md own the common editor, object registration, geometry, commands, transaction/history, persistence and rendering contracts. VibeWorld extends them with reusable domain assets and validated behaviour. It does not grant broadcast, publishing, data access, AI spend or production activation authority.

> Build once. Contribute openly. Discover intelligently. Demonstrate interactively. Teach everywhere.

## 1. Mission

Create an open, searchable bank of executable representations of the real world: objects, assemblies, environments, behaviours, simulations and learning experiences. Teachers, learners and AI can reuse, combine and manipulate these assets in real time. The user experiences VibeSchool, not a mandatory new application. Contributors may use a library and authoring interface within existing Creator Studio. VibeWorld is not a foundation AI model, a second Canvas, or a video-only generator.

## 2. Ownership boundaries

| Layer | Responsibility |
| --- | --- |
| VibeWorld | Asset manifests, semantic discovery, dependency resolution, validated domain behaviour, simulation state and capability declarations |
| Canonical Foundation / Canvas | Common object model, editor, geometry, renderer, transactions, history, input, persistence and projection |
| VibeIntelligence | Knowledge retrieval, natural-language interpretation, teaching decisions and model routing |
| VibeClass / Presentation | Classroom lifecycle, permissions, authorized synchronization, private versus presented state |
| Creator Studio | Authoring, preview, contribution and approved publishing workflows |
| VibePress / Learn | Licensed source material, teaching sequence and learner-facing experience |
| VibeExams / learning records | Authoritative assessment and mastery evidence; World events are inputs, not a second gradebook |

These are logical boundaries, not new microservices. Inspect existing implementation, schemas, registries, and active mutation leases before deciding paths. Preserve legacy content and existing consumer contracts. No duplicate renderer, editor, identity, storage authority or broadcast service.

## 3. Asset model

Asset types: primitive, object, assembly, environment, behaviour, simulation and teaching experience. A complete car can depend on wheels, engine and transmission. A body can depend on organs and systems; a plant can depend on roots, leaves and reproductive structures. Contributors can improve individual parts without rebuilding the whole assembly. Asset instances have independent mutable state; immutable versioned definitions are reusable. Stable IDs, namespaced semantic component IDs and version-pinned dependencies are mandatory. 2D first; 3D through compatible adapters after proof of demand and performance.

Required manifest fields: schema version, stable asset ID, immutable asset version, kind, name, semantic tags, source/provenance, creator attribution, license and permissions, dependency versions, component tree, resource references, typed variable definitions with units/defaults/ranges, available actions with parameter and role constraints, behaviour identifiers, accessible labels, source citations, validation status, and supported presentation/export modes. Maintain a distinction between geometry resources, explanatory knowledge and numerical models. Never assume an accurate-looking model is scientifically correct.

Use JSON declarative manifests, validated against a versioned schema; do not allow arbitrary scripts, expressions, URLs, network calls, executable HTML or unreviewed plugins inside contributions. Existing approved renderer handles visual primitives. Behaviour IDs resolve only to reviewed, bounded implementations; user-defined rules can later use a constrained declarative language after independent security validation. License compatibility applies transitively to dependencies. Reject cycles, missing versions, resource bombs and unsupported types. Untrusted assets remain quarantined; no automatic public publishing.

## 4. Contribution lifecycle

Draft → local preview → validate schema, resources, dependencies and licenses → technical review → subject-expert review where claims or simulation accuracy matter → authorized publication → immutable release → discovery/reuse → improvement proposal / new version → deprecation or revocation. Open participation does not mean all content is immediately trusted. Preserve attribution and provenance, record review scope, allow derivative contributions only when licenses permit, support takedown and abuse reports. Contributors control whether assets are openly licensed or restricted; no implicit transfer of intellectual property. Paid marketplace is deferred and disabled. Teachers should be able to compose without coding; skilled developers and artists can contribute through the same manifest contract.

## 5. Retrieval and composition

Index only eligible approved versions by concepts, component names, synonyms, learning objectives, language, grade, accessibility, supported actions and license. Start with deterministic search; add semantic embeddings only after measured benefit and permission filtering. Search must apply access control before returning content or snippets. Retrieve pinned assets rather than inventing scientific models. Resolve compatible units, coordinate systems and dependencies; preserve attribution in the composed scene. Missing asset: show a truthful unsupported result or request a draft contribution, never fabricate a validated asset. Cache public immutable versions by content hash; do not leak private cache entries.

## 6. Execution and AI control

Teacher, learner and AI use the same authorized action interface. Natural language becomes a typed command referencing current scene, asset instance, expected revision and allowed capability. Example: "show the heart" -> isolate a registered component; "double voltage" -> a bounded numeric update. AI is an untrusted proposer, not an authority. Server/session authority validates role, scope, revision, schema, ranges, limits and capability; canonical transactions apply atomically. Rejected commands change nothing. Command identity/idempotency, bounded queue, acknowledgements and revision reconciliation prevent duplicate or stale updates. Teacher retains live presentation control. Learner exploration is private unless teacher explicitly grants a bounded shared interaction. Cancel interrupted narration and stale generated actions. Preserve original lesson anchor so questions can branch and return.

Instant local changes use deterministic code; AI is needed only for interpretation, novel explanation or planning. No AI call per frame. Compute scientific values using verified equations and explicit assumptions; avoid presenting an illustrative animation as a validated physical simulation. Runtime supports pause, step, reset, inspect, highlight, isolate and typed domain actions where registered. Respect reduced motion, keyboard access, screen-reader summaries, low-bandwidth fallback, device limits and safe resource budgets.

## 7. Book-to-world pipeline

Authorized book/teacher notes → extract concepts, source spans and learning objectives → retrieve approved assets → produce a versioned scene/teaching plan → validate claims, objectives, units and commands → teacher preview and approve → present or publish through existing authority. Keep citations and original text references. A learner question can change scene state, request a different view, create a supported example, or branch to an alternative explanation; then return to the original lesson. Novel unsupported scenes remain drafts until verified. Do not ingest unauthorized textbooks or send private material to external models without appropriate permission.

## 8. Learning intelligence and privacy

Capture minimal purpose-limited events: asset/version, objective, action category, prediction/response evidence, feedback and assessment outcome; use existing authenticated learning-record infrastructure. Separate operational logs from learning records. Avoid raw voice, transcripts or personal identifiers in shared research datasets by default. Children's data is protected; apply appropriate legal basis, access rules, retention, deletion, guardian requirements, consent and de-identification. Never sell identifiable learner data. A click or time-on-task is not mastery. Validate teaching improvements using independent assessment, retention and appropriate comparison groups. No global personalization, ads or model training on user data by default.

## 9. Model independence and cost

Expose a provider-neutral structured action interface and a deterministic fallback. No mandatory AI subscription for manual simulation, asset retrieval or playback. External or self-hosted models may be connected only through existing governed model gateway and spend authority. Cache reusable approved assets, not private model responses. Record model and version for generated proposals. Establish latency, failure and cost baselines before promising scale.

## 10. Delivery sequence and release gates

P0-A: Audit existing Worlds/video generator, Canvas contracts and implementation, registry, Creator Studio, presentation and asset storage; compile Cyborg mission and lease; document exact reuse map. P0-B: adopt compatible manifest/schema and validation; create deterministic version-pinned asset registry, dependency resolution, action validation and a Canvas adapter. P0-C: ship one reviewed reference asset (e.g. fraction groups or simple plant anatomy), then demonstrate search, composition, direct input, safe action rejection, state recovery and teacher/learner projection. P1: contribution review, license-aware search, asset composition, additional human body/vehicle/plant systems and a licensed passage-to-world compiler. P2: governed natural-language action control, interruption/resume, voice and adaptive lesson integration. P3: measured learning evidence and external read/execute API/MCP subject to security and commercial authority.

| Gate | Acceptance evidence |
| --- | --- |
| W01 Canonical reuse | Exact-main source audit; no duplicate authority, editor or renderer; applicable Foundation/Canvas gates satisfied |
| W02 Manifest | Valid/invalid fixtures, version/units/ranges, unknown fields and unsupported types rejected |
| W03 Library | Version pinning, dependency DAG/cycle/missing-resource rejection, license/provenance, permission-filtered discovery |
| W04 Actions | Role checks, stale revision, duplicate/retry, invalid parameters, atomic rejection and reset/replay proof |
| W05 Safety | No arbitrary code execution, unsafe URLs, unbounded resources, private data leakage or implicit publishing |
| W06 Accuracy | Independent subject review and reproducible golden numerical/visual fixtures; limitations visible |
| W07 Experience | Real-time controls, keyboard/mobile, accessibility, interruption and scene continuity |
| W08 Integration | Canonical Canvas and presentation parity, authorized teacher/Viber synchronization and private/public isolation |
| W09 Contribution | Draft/review/publish/revoke/attribution and derivative-license controls |
| W10 Operations | Measured latency/memory/cost, offline and failure states, no fabricated fallback data |
| W11 Release | Cyborg ledger, exact-head CI, applicable assurance, merge and deployment proof only when separately authorized |

No production schema, publication, AI spend, marketplace or global personalization activation is authorized by this contract. No gate is passed by the isolated starter alone. Existing unrelated missions must be preserved.

## 11. First proof of concept

A local, dependency-free reference fixture demonstrates an asset bank with a parent plant and reusable leaf/root assets, independently instantiated state, typed actions, deterministic projection and rejected unknown/unauthorized/stale commands. It exposes a content-only projection as data, not a proposed second production renderer. It intentionally omits real identity, remote storage, content reviews, AI, natural-language control, production Canvas adapter, synchronization, robust asset dependency handling and research-grade simulations. Port only compatible behaviour into the canonical system after the reuse audit.
