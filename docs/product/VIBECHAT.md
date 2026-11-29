# VibeChat — Canonical Product, Design and Engineering Contract

**Version:** 3.0 | **Date:** 29 November 2026 | **Status:** proposed normative implementation baseline, not production certification.
**Scope:** Standalone VibeChat; embedded VibeClass; VibeTutor and authorized school conversations.
**Tracking:** [Issue #2199](https://github.com/eduworldkenya-sys/vibeschool/issues/2199).

## 1. Product law and boundaries

- One messaging product, one canonical identity, one conversation and message record, one access authority, one delivery/unread history across every authorized surface. VibeClass hosts VibeChat; it does not own a second messenger.
- Before, during and after a lesson, authorized participants use the same conversation. Ending a class does not end its conversation. Group creation and reuse must be frictionless without widening access.
- Standalone VibeChat remains independent; VibeClass supplies session context and owns admission, audio, slides, whiteboard and teaching controls. Closing chat must never interrupt teaching.
- Use existing canonical services, components, storage and events. Names in this document denote responsibilities, not mandatory new services/files. No dual-write, parallel identity, duplicate inbox, unnecessary settings or separate live-chat persistence.
- Spoken classroom audio is not a text message or transcript. Recording/transcription, public learner discovery, arbitrary remote wallpapers, unrelated Teacher OS or audio-provider changes are out of scope.
- Use existing user-facing identity terminology from the canonical foundation. Do not rename database entities solely for branding.

## 2. Baseline and evidence

Repository inspection on 29 November 2026 identified the following starting points. Recheck current main and production before implementation; these observations are not current runtime certification.

| Existing source | Observed responsibility |
|---|---|
| `components/vibechat/VibeChat.tsx` | Direct/school/tuition threads, rich direct messages, history, typing and notification hooks |
| `components/vibechat/VibeChatGroups.tsx` | Groups, invitations, text messages, pagination/search, pin/mute/archive, report and leave/close |
| `components/vibechat/useVibeChatOutbox.ts` | Retry-safe send operation IDs and existing queue |
| `supabase/migrations/20261124235600_vibechat_groups.sql` | Group authority; inspect eligibility including adult-only restrictions |
| `components/live-classroom/LiveClassChat.tsx`, `LivePrivateChat.tsx` | Legacy independent live chat commands to replace safely |
| `components/live-classroom/VibeClassRoom.tsx` | Floating panel host to reuse |
| `docs/VIBECHAT_WEB_PUSH_RELEASE.md` | Protected push release prerequisites; not proof of closed-app delivery |

Prior read-only production inspection found the group create/list/messages/send, rich read/send, username search and acknowledgement RPCs present. Presence alone does not prove authorization, message delivery or group suitability for children. Prior deployment metadata showed commit `78cf887` (PR #2198); it is historical evidence, not a release target. No new runtime tests were performed for this document revision.

## 3. Delivery scope: avoid unnecessary complexity

| Tier | Deliverable | Release rule |
|---|---|---|
| P0 — launch | Shared text messenger, persistent class groups/new or reuse, eligible private threads, existing history, one-click live popup, server permissions/moderation, unread/in-app notifications, reliable retry and mobile layout | All P0 gates mandatory before replacing live chat |
| P1 — polish | Optional Mount Kenya and other bundled themes, authorized resource reference cards, compact group details and notification list, group Go Live/Join where current session routes support it | Independently verified; no placeholder controls; does not block P0 unless already supported behaviour regresses |
| P2 — additional media/delivery | New uploads, voice notes, unsupported rich group actions, device push and other media | Enable individually only after storage, safeguarding, permissions and actual delivery tests pass; preserve any already verified existing capabilities |

Keep existing supported school, tutor, enquiry, notice, group and direct messaging paths throughout. Do not build speculative abstractions or require users to complete a setup wizard just to chat. Do not gate a proven core release on optional cosmetics. No tier is a claim of implementation.

## 4. Canonical UX and reference layouts

The diagrams below are normative for region order and controls; the dimensional table governs sizing. Content and names are illustrative, not seeded users. Use existing icon library (SVG), semantic tokens and components; extend them instead of creating another design system.

```text
DESKTOP STANDALONE
+------------------------+--------------------------------------+
| VibeChat    Search New | Avatar  Grade 4 Maths   Go Live  ... |
| All Unread Groups Direct|--------------------------------------|
| Grade 4 Maths    3     |               Today                  |
|   Last message   21:42 | Mumbi (Teacher)                      |
| Science Club           | [Can you see the diagram?]           |
|   Worksheet      20:15 |                [Yes, teacher.] Sent  |
| ...                    | [Resource card  | Open]              |
|                        |--------------------------------------|
|                        | +  Write a message...         Send  |
+------------------------+--------------------------------------+
PHONE: Inbox -> Conversation -> Contextual details (Back restores prior state)
+------------------------------+
| Back  Grade 4 Maths      ... |
| Today                        |
| [Incoming message]           |
|             [Outgoing] Sent  |
|                              |
| +  Message...           Send |
+------------------------------+
LIVE: overlay, not a layout column
+---------------------------------------------------+
| VibeClass                           Live          |
|                                                   |
|   Full-size teaching canvas    +----------------+ |
|                                | VibeChat ... X | |
|                                | Class group v  | |
|                                | [Messages]     | |
|                                | + Message Send | |
|                                +----------------+ |
| Mic  Participants  Invite  VibeChat  Hands  More  |
+---------------------------------------------------+
```

| Surface | Layout contract |
|---|---|
| Desktop >=1024 CSS px | Full available height; 320px inbox rail (280–360px); conversation fills remaining width. Header 56px; search/filter row 40px; inbox rows min 72px. No permanent third rail. |
| Tablet 768–1023px | 280px rail only if remaining conversation >=360px; otherwise one pane. |
| Phone <768px | One pane; inbox -> conversation -> contextual details. Back restores search/filter/scroll and entry route. Dynamic viewport height and safe areas; no horizontal page scroll. |
| Live desktop | One dock action opens popup bottom-right, inset 16px from available canvas/dock. Default 360x480px; width 300–480px, height 320–640px clamped to available space. Header drag handle; corner resize; keyboard position/reset controls. |
| Live constrained viewport | Overlay/sheet instead of squeezed popup; keyboard-aware; close returns to same canvas, no navigation. |
| Group details | Contextual drawer: avatar/name, count, members, shared resources, permissions, notifications, wallpaper; hide unavailable or unauthorized actions. |
| Notification list | Compact list, All/Unread, mark read, authorized event action; reuse existing notification surface where possible. |
| Wallpaper picker | Preview, bundled theme grid, intensity, Apply/Cancel/Reset; no permanent additional panel. |

Fixed header/composer; only message history scrolls inside conversation, inbox list scrolls independently. Group selector in live defaults to associated class conversation, private/group switching explicit and authorized; reopen restores last authorized selection and draft, with current class always accessible. No route change or full app iframe. No legacy green panels, oversized management buttons or duplicate chat entrypoints. Closing does not change canvas geometry, slides, audio or session. Escape/outside-click dismiss menus; focus restored to triggering control. Popup close restores dock focus, does not terminate chat. Provide accessible names, visible focus, touch alternatives and reduced motion.

Inbox rows: avatar/initials or subject icon, title, one-line last authorized preview, time, real unread count, optional pin/mute/live state. Sort pinned first then most recent authorized activity, stable tie-break by ID. All/Unread/Groups/Direct; keep existing school/enquiry/notice access. Search authorized username or group; message search scoped to selected room. Empty, loading, offline, retry and revoked states must be distinct. No fake avatars, previews or participants.

## 5. Shared visual and interaction system

| Token | Light | Dark |
|---|---|---|
| Primary | #2563EB | #60A5FA |
| Shell, header, composer | #FFFFFF | #111827 |
| Message viewport | #F1F5F9 | #0F172A |
| Incoming bubble | #FFFFFF | #1E293B |
| Outgoing bubble | #DBEAFE | #1E3A5F |
| Text | #14263D | #F8FAFC |
| Secondary text | #475569 | #CBD5E1 |
| Border | #E2E8F0 | #334155 |
| Error | #B91C1C | #FCA5A5 |

Use semantic equivalents in the canonical theme when available; test foreground/background pairs to WCAG AA (4.5:1 normal text, 3:1 large text and relevant UI boundaries). System theme default; Light/Dark/System. Spacing 4/8/12/16/24px, body 14px, mobile input 16px, header 16px semibold, timestamp 11–12px. Bubble padding 8px vertical/12px horizontal, width max 78%, radius 12px with sender-side bottom corner 4px. Wrap long text; square-edge app shell; 20px icons in >=44px touch targets. Never convey status by colour alone.

Chronological messages, stable ID keys, date separators, unread boundary. Incoming left; own right. Sender name and optional textual teacher role at start of consecutive group run (within two minutes), not every bubble. Render reply quote, attachment, body, timestamp and confirmed status. Long press/right-click or focusable overflow reveals allowed reply/reaction/copy/edit/delete/report. Existing edit windows and tombstones apply; swipe reply optional, never the only route. Safe text rendering; no raw HTML. Never reveal hidden content in previews or quotes.

Composer: fixed, 8px padding, add icon only when supported, multiline input min 40/max 120px, Send, conditional voice action. Enter sends on desktop except during IME composition; Shift+Enter newline; mobile Send. Show reply/edit strip and cancel. Preserve draft per account/thread on switching/closing/failure; clear only once safely queued or explicitly discarded. Never expose another account's draft. Auto-scroll on own send or when within 80px of bottom; otherwise show new-message affordance. Paginate older history without jumping scroll. Keep input responsive during send/reconnect.

| Message state | Authoritative meaning |
|---|---|
| Pending / Sending | Local queue accepted / request in flight, not server delivery |
| Sent | Canonical server record persisted |
| Delivered / Read | Confirmed recipient-device / visible-content acknowledgement, only where supported |
| Failed | Retryable or terminal error; retry/cancel action, no false success |
| Edited / Deleted / Hidden | Server timestamp or safe tombstone; no protected body |
| Reported | Private acknowledgement, visible only to reporter/authorized moderator |

Group messages default to Sent; no fabricated group double ticks or aggregate read counts. Acknowledgement only when authorized content actually visible. Fetching hidden/background history is not reading. Unsupported actions hidden; revoked thread clears stale content and composer per access policy.

## 6. Group, membership and session contract

| Type | Creation/reuse |
|---|---|
| Recurring class | Create once at real group-class start or explicitly select authorized existing group |
| One-off class | New persistent group; optional personal archive after lesson |
| General group | Explicit authorized creation/invite/accept; existing eligibility rules |
| One-to-one | Reuse eligible direct conversation; no new group or forced contact permission |
| Breakout | Separate scoped membership; never leak to common group |

Persistent group identity, name, avatar, owner/roles, member status, preferences, history boundary. Group owner can manage allowed members, rename and invite through existing contracts. Default avatar initials/subject icon; custom upload only when authorized storage is supported. Show member count, live state if genuine, compact pinned resource strip only when supported/relevant. Invite/accept/decline, mute, pin, archive, leave, report and close are distinct actions. Archive is personal preference, not deletion. Leave removes own membership; closing group requires authorized owner and confirmation. End live is neither. Ownership transfer: do not invent a new transfer flow for P0; preserve current owner rules. If supported later, require eligible successor acceptance, atomic transfer and audit; prevent ownerless groups.

At real start, server atomically binds room to group; one binding per room, idempotent retries/concurrency. Explicit reuse requires authority, scope and history validation. Never infer reuse from name. No persistent creation for rehearsal, render, preview or refresh. For P0 permit at most one active live session per group; concurrent start returns existing authorized session or explicit conflict, never silently creates another. End class releases live binding state without deleting group mapping/history. Go Live/Join reuses existing live routes and admission; stale invitations fail safely. Do not add a separate session engine.

Live admission and persistent membership are distinct. Link possession never grants membership/history. Permanent learner membership only through verified class/guardian authority or appropriate consent; no automatic permanent guest addition. New members receive authorized join-boundary history by default; no automatic access to earlier messages. Temporary participant access must not leak past/future history or survive departure. If canonical scoped participation is unavailable, deny message access safely until supported rather than weakening rules. Revocation must stop access in both surfaces according to relevant membership/admission authority. Preserve existing adult-only group/discovery protections until independently verified class-specific authorization exists.

Teacher live posting restrictions apply at server send boundary to the associated conversation in both clients for the active session; no bypass via standalone. Preserve current teacher moderation/paused rules, authorized exceptions only. Group ownership rules remain in force; if teacher lacks authority to moderate selected group, disallow reuse instead of overriding ownership. Concurrent moderation uses authoritative committed state; restrictions win over stale sends, retries recheck permission. End/resume releases only corresponding live restriction, not permanent mute/block/closure. Preserve reporting evidence and breakout isolation.

## 7. Learning artifacts and media

P1 prefers authorized references to existing resources, not a new content platform or file duplication. P2 uploads/recording require verified backend support.

| Type | Presentation and open behavior |
|---|---|
| Text | Safe bubble/link; no raw HTML |
| Diagram/image | Thumbnail, alt text, authorized preview |
| PDF/worksheet | Name, type/size if known, existing viewer |
| Slides / whiteboard snapshot | Title, safe thumbnail, existing viewer |
| Quiz/activity / textbook / lesson | Title, subject/topic, existing practice/reader action |
| Voice note | Duration, user-initiated play/pause/seek; no autoplay |
| Live invite | Class title, authoritative state, authorized Join; expired after end |

Each resource card has type/icon, title, safe thumbnail if available and one Open action. Validate recipient scope at send, preview and open; revoked/deleted content displays unavailable without protected metadata. Use canonical resource IDs and storage; never publish a private resource merely by sharing its ID. No new attachment storage until existing limits, allowed MIME types, ownership, quota and retention are inventoried and tested. Reuse those authoritative limits; display them before selection, enforce server-side, reject unknown types/oversize, provide upload progress/cancel/retry and private scoped URLs. Scan according to existing policy; never execute uploaded files. Retain references under existing conversation retention; files follow canonical resource retention/deletion and legal hold. Orphan cleanup only via approved existing process; no invented retention period or destructive cleanup. If no verified policy exists, uploads remain disabled; authorized reference cards can ship separately.

Voice requires explicit permission, recording indicator/timer, stop/cancel, preview, send, playback. Permission denial returns to text. During live, hide recording until safe coordination with live microphone is verified. No voice-to-text or classroom recording implied. Captions/previews must not leak student work, answers or restricted data.

## 8. Wallpapers and personal identity

Plain default; optional Soft Blue, Mount Kenya (signature original silhouette), Highlands, Savanna, Mathematics, Science, Notebook. Original or licensed bundled optimized static assets, attribution where required; no remote tracking URL, animated wallpaper or video. Background is decorative behind bubbles only; header/composer and VibeClass canvas unchanged. Intensity 0–15%, default 8% on selection, safe contrast overlay. Preview locally, Apply/Cancel/Reset. Per-account/conversation preference using existing settings or documented account-isolated local fallback. System/light/dark, reduced motion, data-saving/no-wallpaper modes. Teachers cannot force others' wallpaper. Educational artifacts appear as messages or authorized pinned resources, not inaccessible background text.

## 9. Notification and realtime contract

One canonical event/invalidation path, using existing event IDs and preferences. No parallel live notification engine. Priorities below control presentation, never authorize sending or bypass mute/safeguarding.

| Event | Priority | In-app behavior | Action |
|---|---|---|---|
| Message (direct/group) | Normal | Actual unread count; compact alert only outside visible thread | Open conversation |
| Class started | Time-sensitive | One silent class alert during teaching; expire at end | Authorized Join |
| Group invite | Normal | Pending invitation, no membership granted | Join/decline |
| Teacher announcement | Important | Distinct label if supported; respect mute | Open thread |
| Resource shared | Normal | Treat as message event, not a duplicate alert | Open authorized card |
| Typing/presence | Ephemeral | Visible thread only, throttled/expiring | None; no push |
| Send failed | Local | Inline retry, no recipient alert | Retry/cancel |

Deduplicate per account/event/device across surfaces; resource message and notification are not two events. Suppress foreground toast if visible conversation; reconcile unread across both surfaces on read/reconnect. Badge actual count, 99+ above 99; dot only when unread confirmed and count unknown. Muting suppresses alerts, not unread. During teaching default silent, no sound/vibration/canvas obstruction; optional small dismissible private/class alert. Never alert blocked, deleted, already-read, revoked, signed-out or unauthorized recipients. Do not replay old toasts after reconnect. Mark read only on visibility and valid access. Use one scoped subscription with cleanup, bounded polling fallback, stale-response protection; no aggressive duplicate polling.

Web Push is opt-in user gesture, browser permission plus device registration, private subscription lifecycle, protected dispatch/credentials and bounded retries. Follow existing release checklist; generic lock-screen content without names or body. Open /vibechat or authorized deep link only after membership recheck; honor current route policy. Permission denial and unsupported devices retain in-app fallback. No claims of background push before actual supported device delivery, logout/shared-device cleanup and negative tests. No repeated permission prompts or forced push onboarding.

## 10. Security, data integrity and migration

Server-derived actor, tenant, room membership, role, admission and guardian authority; no client-trusted role/membership or service secrets. Deny by default; private messages never accessible to group members. RLS/grants and negative-path SQL tests mandatory. Scope and redact telemetry (IDs/status/timing only; no private message bodies, tokens or learner data). Preserve existing abuse reporting and safe contact discovery. Rate/length/volume limits derive from existing authoritative APIs; surface actionable failure and never bypass controls via second client.

Map legacy history through reviewed access-preserving migration or explicitly segregated authorized read-only archive. No silent backfill to broader groups, no duplicate writes, no destructive migration, no resetting messages. Keep in-flight sessions compatible; migration must be additive, reconstruction-tested and ledger-verified. Rollback: restore verified compatible UI/API path, disable new entry safely, preserve canonical records and mapping; no deletion or history loss. If incompatible, stop release and repair forward with verified recovery. Production mutation follows governed authority and protected pipeline.

## 11. Performance and reliability targets

These are proposed acceptance budgets, not measured performance or promises for every network. Record device/browser/network, dataset, commit, test method, sample count and p50/p95. Use representative mid-range Android and desktop, controlled 100ms RTT/5 Mbps down/1 Mbps up, 30 trials per relevant path, 100 conversations and paginated history fixture. Separately exercise offline, packet loss and reconnect. Cold and warm results reported separately.

| Metric | Acceptance budget |
|---|---|
| Warm popup shell | p95 <=200ms click-to-visible shell; backend may load with real indicator |
| Warm inbox first page | p95 <=1.5s from navigation to authorized rows |
| Cold inbox first page | p95 <=3s on defined profile, excluding user sign-in |
| Local send feedback | p95 <=200ms from submit to queued/in-flight UI |
| Online cross-surface delivery | p95 <=2s from server acceptance to recipient-visible message with active connection |
| Reconnect reconciliation | p95 <=5s after restored network/auth for latest page and unread state |
| Canvas displacement | 0 CSS px before/after open/close/drag/resize; no session/audio/slide change |
| Duplicate records, unauthorized exposure, lost accepted drafts | 0 in test cases |

Paginate and lazy-load history/previews; avoid full inbox reload per keystroke. Keep drafts when enqueue fails, retry with same operation ID, clear only after acknowledged queue; session/account isolation on logout. No unsupported offline promise beyond existing queue persistence. Budget failures require profiling and repair, not arbitrary metric changes. Slow/offline states remain usable and transparent; reconnect must not silently drop messages. Test keyboard, IME, screen readers, 200% zoom, reduced motion and safe areas.

## 12. Component and interface ownership

| Responsibility | Canonical owner / implementation rule |
|---|---|
| ConversationList, ConversationHeader | Shared VibeChat presentation using existing inbox and group contracts |
| MessageBubble, MessageComposer | Shared rendering, supported states/actions and existing outbox |
| GroupManager | Existing group membership/role authority; extend authorized class scope only |
| ArtifactCard | Existing resource resolver and viewer; typed safe references |
| NotificationEngine | Existing shared preferences/events/read authority |
| WallpaperEngine | Existing theme/settings infrastructure; presentation only |
| VibeChatPopup | VibeClass overlay host uses same conversation UI and passes authorized session context |

Resolve existing types/RPC contracts first; do not introduce speculative signatures or tables in this specification. Required semantic inputs: authenticated actor, conversation ID/kind, optional live session ID, message operation ID, supported payload. Server verifies all authority; result includes canonical message ID/state. Both surfaces consume same records and invalidation. Capability availability derived from verified server support, not a cosmetic flag pretending feature works.

## 13. Acceptance matrix and release gates

| Gate | Required evidence |
|---|---|
| P0 identity/group | New real class creates once on retry/concurrent start; rehearsal none; eligible reuse exact ID; unauthorized reuse denied; concurrent session conflict safe |
| P0 continuity | Two authorized accounts send from each surface; same persisted ID, same history after end, direct thread remains private; reconnect and retry same operation >=3 times yields one message |
| P0 authorization | Foreign tenant, blocked contact, unadmitted link holder, removed member, guardian-managed learner, stale grant, pre-join history, breakout and standalone moderation bypass denied; no metadata leakage |
| P0 UI | 320/390/768/1024/1440px, mobile keyboard, one-click dock open/close, drag/resize and accessible alternatives; fixed composer; canvas unchanged; back restores source |
| P0 states | Empty/loading/error/offline, revoked access, pending/sent/failed, true receipts only; IME, keyboard, 200% zoom; no lost accepted draft or stale account content |
| P0 notifications | Real unread, dedupe on reconnect and both surfaces, mute/read/revocation suppression, silent teaching |
| P0 reliability | Section 11 budgets and regression checks, no duplicate records; record actual test profile/results |
| P0 migration | Existing audience preserved, no destructive changes, active-session compatibility and tested recovery |
| P1 themes/resources | Contrast light/dark, local-only preference, canvas unchanged; allowed open and denied/revoked resource cases |
| P2 media/push | Each enabled type tested for size/type/access/retention and error path; voice permissions/live mic; actual closed-app delivery on each claimed platform, denial/logout/revocation/retry |

Execute applicable gate tests against exact candidate head. Mandatory repo preflight, typecheck, lint, unit, SQL authorization, integration and rendered UX tests; required CI green and independent security assurance when required. Optional unimplemented capability is explicitly deferred/disabled, not passed. No placeholder features. Record evidence per gate with SHA, run ID, result and artifact. Any regression or head movement invalidates affected evidence.

## 14. Governed delivery and change control

1. Enter Cyborg per `AGENTS.md`; compile/resume mission, verify repository/production truth, take scope lease, inventory existing contracts and security dependencies. Reconcile issue #2199 and concurrent work.
2. Isolated branch: shared shell and text rendering; canonical room mapping and authorization; legacy history/recovery; cross-surface realtime/unread/send. Preserve existing working features. P0 before optional enhancements.
3. Implement and test P1/P2 in independently gated increments. Reuse canonical components and services; do not invent dependencies to satisfy cosmetic ambitions.
4. Run preflight/negative paths/independent assurance where required, exact-head required CI, freshness and merge gate; merge exact verified head only. Apply approved migration in protected process; verify ledger and deploy via existing pipeline.
5. Verify production deployment ID/commit, authenticated teacher and learner on separate sessions/devices, real cross-surface message IDs and history, responsive UI and failures. Record privacy-safe screenshots/test evidence, rollback/recovery and remaining deferred capabilities. A green Vercel build is not a messaging test.

This document supersedes v2 as a single consolidated design proposal. No overlapping appendix or alternate implementation contract. Change normative defaults only through explicit documented review. Unverified implementation detail must be resolved against existing contracts; never invent a schema, permission or production result. Completion means the applicable gates have fresh evidence, not that a Markdown file exists. Release status remains unverified until tested.

## Normative design acceptance amendment — 30 November 2026

Inherit [Foundation](FOUNDATION.md) and [Canvas](CANVAS.md) design acceptance for embedded teaching interfaces. Preserve the canonical conversation/message authority, permissions, unread and notification semantics, not rejected visual layouts. A single compact chat icon with actual unread indication opens the authorized chat popup; hover/focus exposes the name, tap opens directly. Use the common overlay and icon-button primitives; keep necessary composer, recipient, message and moderation text. No permanent chat management sidebar in VibeClass, duplicate chat navigation or grouped editor that steals teaching space. Standalone VibeChat retains its appropriate conversation layout.

Verify real rendered common/private chat against approved references, including actual send/read/retry, preserved composer draft and IME, phone keyboard, authorized conversation switch, popup dismissal, unchanged canvas/audio and identical canonical message IDs across supported surfaces. Existing safe legacy paths remain until equivalent authorized behavior is verified. Green CI, a styled old panel or synthetic message previews cannot establish design acceptance. Reconcile the merged #2201/#2202 implementation evidence and issue #2199; do not claim all P0/P1/P2 gates complete merely because the PRs merged.
