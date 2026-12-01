# VibeClass Discovery

## Canonical contract
- VibeClass homepage is the entrypoint for sessions; VibeTutor is the expert marketplace. Both reuse the existing identity, room lifecycle, admission and canonical join URL.
- Only genuinely active, intentionally discoverable sessions are displayed. No invented sessions, counts or credentials. Private invitations, school sessions, restricted accounts and classroom payloads must never leak into public discovery.
- Account roles do not determine participation; enforce eligibility and room-specific authority at the existing backend boundary. Preserve school isolation and host admission.
- Search title and host; provide accessible loading, empty, unavailable and retry states. Refresh foreground lists from the canonical authorized source; clear stale listings on errors. Stop polling when unmounted. No raw unrestricted realtime room feed.
- Upcoming/saved sessions, following and notifications reuse existing Online marketplace contracts. Avoid a second scheduler, notification engine or classroom store.

## First candidate scope
Native homepage active-session discovery, shared authenticated list/search and bounded 15-second foreground refresh. Preserve existing launch actions, blue theme and exact-room invitations. Signed-out visitors are prompted to authenticate; no new access grant or production feature activation in this slice.

## Remaining mandatory gates
1. Coordinate launch changes with open PR #2223 and ACCOUNT.md / issue #2220.
2. Implement minimal server-side anonymous projection with explicit public visibility, adult/safety eligibility, host consent, active lifecycle and bounded results; do not publish room internals, presence, school affiliation or private identifiers. Verify anonymous vs authenticated negative cases and visibility transitions before activation.
3. Public/followers/private controls must be backed by canonical room authority, not a cosmetic filter. Verify owner and follower boundaries, invitation access, ending and reconnect.
4. Verify upcoming/saved/following migrations, switches, alerts and exact-room joining in production. Background notifications and personalized ranking are separate later requirements.
5. Test two independent neutral accounts, desktop/mobile, search, empty/error, sign-out, refresh/end, denied admission, direct invitations, private and school exclusion; run exact-head CI and required assurance before merge. No production certification from this document.

## Evidence and limits
Initial base: 1d86aebc0a5daa3de0f02ca3b961394a63f5e161. PR #2225 merged, but its description documents migration and neutral-account dependencies. Local clone DNS failed; no local full build, supervisor execution or signed-in browser evidence. Do not treat this candidate as a completed launch.
