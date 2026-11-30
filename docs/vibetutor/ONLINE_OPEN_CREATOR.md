# VibeTutor Online: open creator profile contract

- One authenticated identity and the existing `vibetutor_tutors` listing per profile ID.
- Titles, experience and expertise are self-described in the biography; topics are free-form strings using the existing subjects field. No profession taxonomy, profession role, licence-based account type or school level is required by the Online profile editor.
- Discover derives topic filters from actual public listings. No keyword classification determines a user's profession or permissions.
- Existing school listings, school workflows, and roles remain unchanged. The current public tutor view is shared by both interfaces. Until surface isolation is implemented and verified, new Online drafts are written with source `online_vibetutor` and status `paused`. Existing listings are protected from overwrite by the Online draft route.
- The draft route uses the canonical identity session, active non-anonymized profile, same-origin POST and existing owner RLS. No new privileges or public data grants are added. No payment or publication activation.

## Required before enabling public profile publishing

1. Inspect all readers of the canonical public tutor view and all writers of listings. Preserve existing listing visibility and permissions. Use the existing listing storage; introduce only a generic surface-visibility distinction, not a second marketplace or profession database. Decide how existing tutors opt into Online updates while preserving school listings.
2. Enforce account eligibility, source/visibility and publishing authorization in the database, not just the frontend; retain existing owner isolation and protect restricted/minor accounts. Make public projections explicitly allowlisted. Do not expose private phone, account or credential data.
3. Add generic title metadata only if needed independently of the existing biography; do not infer or verify professions as a publishing gate. Apply ordinary fraud, impersonation, illegal/harmful content, privacy and reporting rules.
4. Verify anonymous and signed-in discovery; new and existing accounts with no teacher role; arbitrary topics; owner-only drafts; cross-account write denial; invalid payloads; restricted accounts; legacy school visibility; mobile/desktop; canonical VibeClass/VibeChat handoffs. Verify publishing in a non-production database before deployment.

The current slice does not claim that profiles can be published from neutral accounts, that private bookings work, or that the marketplace is ready for production. No database migration has been applied.

## Isolation candidate (next slice)

`online-publication.candidate.sql` adds one generic visibility flag to the existing listing, holds legacy status at paused for new Online-only creators, rejects changing an Online-only row into a school listing, and exposes an allowlisted Online public view. Existing public school listings with online teaching remain discoverable through that view. New listings use the same identity and table, and do not grant legacy school publication or tuition access. No profession category is stored. New public creators use the existing verified-adult clearance as a proposed age-safety control; this is not a check of professional credentials. The proposed reuse of Mini creator age clearance needs explicit review for suitability to general Online accounts before activation.

The route and frontend support publish/unpublish behind `VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED=true`. Default is off. Do not enable until the candidate has been generated into an ordered migration via the repository migration tooling, tested in a disposable database, and installed through the authorized release path. Note that the feature switch gates the application endpoints, not direct database writes; the migration itself is consequential and must not be installed prematurely.

Required database integration cases: existing published legacy row remains in both discovery surfaces; existing physical-only listing stays out of Online; new Online draft is absent from both public views; eligible Online publication is visible only in Online; owner unpublish hides it; a revoked clearance or inactive/anonymized account hides it; cross-account edits, Online-to-legacy source conversion and legacy published status for Online-only rows are rejected; anonymous base-table access and private fields are denied. Verify legacy tuition invitation/interest/chat authority remains unchanged. Also test existing account collisions, arbitrary topics, and retries. Existing legacy listing editing in Online remains read-only; a safe shared editing workflow is still needed.

No migration was installed, no feature switch was enabled, no CI/runtime result is claimed. Reconcile the branch against current main before final verification.

## Public class scheduling slice

`online-schedule.candidate.sql` stores public event metadata under the existing private VibeClass schema. School tuition bookings still use accepted student invitations; they are not reused for a role-neutral announcement. No new classroom, media, admission, payment or messaging engine is introduced. The existing public creator eligibility and host authority govern scheduling, with owner-only cancellation, bounded times, per-host overlap prevention and public projection. Upcoming events are announcements, not seat reservations. Live attendance is through the existing marketplace live discovery and VibeClass admission. Event-to-room binding, automatic expiry/attendance coordination, private reservations and cross-surface timetable conflicts remain separate release requirements. No automatic hosting or payments are enabled.

The schedule, publication and contact SQL candidates must be tested in order, converted to repository-managed migrations, and verified before enabling the common publication switch. The disposable regression now covers scheduling and consent-aware expert contact; these additions require exact-head CI results. A previous contact fixture failed due to a malformed dollar delimiter and was corrected; the new result is not presumed green.

## Scheduled room handoff

The host explicitly starts the event within its start window through the canonical VibeClass command, with a durable one-event/one-room binding, no unrelated active-room reuse and idempotent resume. Public discovery exposes only a live boolean. Authenticated joining resolves the bound room only through the canonical learner list and retains normal admission. A started event cannot be cancelled as an announcement; the host ends the actual classroom instead. The host enters the existing launch page and resumes the live studio using Go Live. Private reservations and full canonical room integration testing remain outstanding. The fixture now exercises binding and denial, but uses a stand-in room command; do not treat it as end-to-end production proof.

## Public saved classes

An authenticated active account may save and remove upcoming public classes through the existing schedule command. RSVP records are private to the account, idempotent, and never a paid seat reservation or an admission grant. Cancelled or ended events are excluded. No participant list is publicly exposed. This is not a substitute for private appointment scheduling; private bookings need an identity-based audience contract integrated with canonical VibeClass admission before being enabled. The exact prior commit be587e5 passed the isolated marketplace and real classroom command steps before these changes; full current-head verification is pending.

## Following and live alerts

Online follows reuse public.global_profile_follows, without granting chat or room admission. The signed-in foreground marketplace polls the canonical room discovery every 15 seconds for eligible active public sessions from followed creators or saved classes. Alerts are dismissible and vanish when a room is ended or eligibility is lost. No new push infrastructure or background notification delivery is introduced. Follow/alert changes are candidates until exact-head tests and migrations pass.

## Private appointments and safety boundary

Private appointment metadata is separate from public announcements but uses the existing account and VibeChat consent authority, the same scheduling lock namespace, and owner/participant-only request/accept/decline/cancel actions. Public and accepted private appointments cannot overlap for either participant. No payment, school identity, or private-room admission grant is created by a booking. The separate VIBE_ONLINE_PRIVATE_BOOKING_ENABLED switch remains off: a genuine universal private-room participant contract is still needed, since current canonical room participant identity is student-record based. Do not describe the appointment workflow as completed private delivery. The publication trigger additionally prevents non-teacher legacy publication after deletion/recreation and filters inactive legacy accounts from the Online view.
