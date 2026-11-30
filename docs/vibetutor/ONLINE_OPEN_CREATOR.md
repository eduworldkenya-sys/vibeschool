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
