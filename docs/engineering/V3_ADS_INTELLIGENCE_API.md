# VibeSchool Pro — Ads and discovery API

The image-backed VibeAds pilot extends the canonical management contract. The approved HTML is unchanged; delivery remains default-off until commissioned. No payments, advertising scheduler or behavioural profiling.

## Common

Session cookie required. POST requires exact same-origin Origin and
X-Vibe-Account (the current authenticated account UUID). No client-supplied
owner, creator or target user ID is accepted for private activity. Responses
are private/no-store. Do not render creative as raw HTML.

## VibeAds

GET /api/onlineteacherv3/ads — {data: campaign[]}, up to 100 owned campaigns.
GET ?id=UUID — {data: campaign}; GET ?id=UUID&analytics=1 — {data:
{impressions, engagements, conversions}}. Campaign data uses database
snake_case keys (id, owner_id, title, objective, audience, creative,
starts_at, ends_at, status, review_note, reviewed_at, created_at, updated_at).

POST {action:"create",payload:{title,objective,audience,creative,startsAt,endsAt}}.
POST {action:"edit",id,payload: same complete payload}.
POST {action:"submit"|"pause"|"resume"|"cancel",id}.
Objective: awareness, engagement, conversion. Audience: only optional
contextual topic and language strings (no behavioural or demographic fields).
Schedules require ISO timestamps; edits to approved/paused campaigns return to
draft and require review again. Cancelled is terminal. Pending cannot be edited;
cancel or wait for review. Return {data:campaign}. Invalid transitions: 400.
Cross-account requests: 403.

Trusted backend only: vibeads_review(id,decision,note), vibeads_eligible(id),
vibeads_record_event(id,event UUID,kind), vibeads_review_queue(). No browser
moderation or event-ingestion endpoint. Never expose service-role credentials.
These functions are management/eligibility/test contracts, not a live advertising
system. A separate commissioned moderator workflow and delivery system would be
needed to activate delivery. Campaigns never appear in public discovery.

## VibeIntelligence

GET /api/onlineteacherv3/intelligence with X-Vibe-Account:
{enabled,searchHistory,recommendations:[{id,creator_id,creator_label,title,
subject,quality_score,like_count,save_count,learned_count,published_at,reason}]}.
Recommendations use canonical publicly visible Mini content, block filtering,
the existing Mini ranker, explicit interests, consent-epoch learning signals,
and creator/subject diversification. When no consent, ranking is contextual
quality/fairness only. Other content types need a future canonical candidate
adapter, after their respective publishing/communities/portfolio integrations.

POST {action:"preferences",enabled:true,topics:["mathematics"],
teachingFormat:"mixed",learningLevel:"any",language:""}.
Use canonical allowed formats slides/whiteboard/discussion/mixed and levels
any/beginner/intermediate/advanced. {action:"reset"} or preferences with
enabled:false clears personalization and V3-derived history/receipts.
Returns {profile}. The canonical preference record and feature flag are reused.
The flag is disabled by default; never enable it as part of deployment.
Verified-adult clearance is mandatory for behavioural discovery.

POST {action:"search",topic:"mathematics"} records at most one curated topic
per consent epoch and day; never transmit raw search queries. Accepted topics:
history, agriculture, physics, literature, mathematics, english, kiswahili,
science, creative arts, general knowledge. POST {action:"view"} records at most
one opt-in receipt per day, with no content ID or demographics. Both return
{recorded:boolean}; false means duplicate or ineligible. Existing canonical
Mini save/understood/not_interested interactions are consumed without creating
a duplicate interaction engine. Existing interaction endpoints remain responsible
for their own admission. Service-only analytics exposes a 30-day aggregate
suppressed below ten distinct eligible accounts, not user histories.
No new automated activation or tracking outside consent.

## Release prerequisites

Canonical 20261201090000_vibe_intelligence.sql and the Mini publication-version
and verified-adult helpers must be present before the discovery migration.
Do not substitute a simplified profile table or bypass the default-off flag.
Apply only reviewed exact migrations after release gates and verify the actual
production schema, RPC grants and two-account negative paths. Synthetic
PGlite tests are not signed-in production evidence.

## Image-backed free pilot (Issue #2276)

Authenticated same-origin multipart POST to /api/onlineteacherv3/ads accepts a JSON campaign field (action create/edit, title, advertiser, body, phone, CTA, start/end ISO timestamps, explicit permission confirmation, stable create request UUID) and JPEG/PNG/WebP image up to 3 MB. The server decodes, bounds and re-encodes to JPEG in private vibeads-creatives storage. Edits can retain their original image. Retrying the same create request and image returns the existing campaign; reuse with different content is rejected. Permission confirmation is persisted with the creative. Existing text-only management clients are compatible but their creatives are not deliverable. Old/unreferenced private assets need a later retention cleanup; they are not available to viewers.

GET ?view=review and JSON action review use active HQ founder authority, explicit review confirmation, canonical moderation and an atomic HQ audit entry. GET ?view=feed returns only limited approved, scheduled, active-owner, existing-image campaigns to verified-adult V3 viewers, when VIBE_ADS_DELIVERY_ENABLED=true is explicitly commissioned. GET ?view=image&id=...&scope=own|review|feed independently rechecks ownership, founder review or eligible delivery on every request. No public bucket or arbitrary media path. JSON actions hide/report store only viewer-controlled suppression/feedback; no impression tracking or behavioural ranking. WhatsApp uses a validated international telephone number and a clearly labelled advertisement card. No payment or automatic approval. Disable the server flag to stop delivery; pause/cancel remain available. No production activation or advertiser consent inferred from CI.
