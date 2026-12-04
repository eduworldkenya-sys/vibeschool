# V3 canonical person identity incident

**Incident:** V3-IDENTITY-2026-12-02
**State:** REPAIR CANDIDATE
**Environment:** VibeSchool production, Supabase project `yauqsxggtuxuykcbrtzf`
**Observed:** 2 December 2026, UTC and Africa/Nairobi
**Reporter:** Production investigation
**Mission:** `CYBORG-20261202083610-6d82cf`
**Base:** `5e89e9dde22a1a307fec05a2b2fc37366bea659a`

## Forward identity contract — 3 December 2026

The Google-only predicate described below is historical incident evidence, not the target V3 eligibility contract. Follow [VIBER.md](../product/VIBER.md) for universal account eligibility. Existing active eligible accounts must enter V3 regardless of institutional role or supported authentication method; a new verified Google account requires no school enrolment. Reuse the canonical person identity and profile. Separate entry eligibility from age, teaching, publishing, messaging, admission and institutional authorization. Do not globally weaken RLS or reuse an entry check as a privilege grant. Preserve the original incident evidence below.

## Impact and reproduction

The V3 page accepts a confirmed Google identity and an active, non-anonymized VibeSchool profile. Opportunity discovery succeeds, but creating an opportunity returns HTTP 403 with PostgreSQL's `Active VibeSchool Google account required` error. The database predicate also requires a `kind='person'` row in `public.vs_identities`.

Production SQL confirmed **25 active, confirmed Google accounts** without a canonical person identity. An aggregate check found 254 active profiles without one across all providers; only the 25 verified Google accounts satisfy V3's current Google entry check. The 25 affected accounts have no existing Global public username, no reserved-name collision, and no canonical-username collision. The repair creates no username for them.

## Evidence and causal chain

- Production `auth.users` has the `on_auth_user_created` trigger calling `public.handle_new_user()`.
- The current `handle_new_user()` inserts an active, role-unclaimed `public.profiles` row and records profile-provisioning errors, but does not create `public.vs_identities`.
- The unified identity migrations added `vs_identities`; `vs_claim_my_username()` creates a person row only after the owner chooses a username. V3 did not require a claimed username at account load, so users could enter V3 without either identity or handle.
- `private.vibezone_v3_account_active(uuid)` requires the active profile, the same authenticated actor, a canonical `person` identity, and a verified Google identity. `vibezone_create_opportunity` delegates to that predicate.
- Production discovery RPC returned HTTP 200, demonstrating that public discovery is separate from authenticated mutation authorization.
- Read-only production function/privilege inventory showed the helper is not executable by `anon` or `authenticated`; the VibeZone mutation RPCs are authenticated-only SECURITY DEFINER functions.

## V3 backend dependency audit

This is the production function inventory captured for the incident, not a grant to bypass their canonical checks.

| Function family | Person dependency and impact |
| --- | --- |
| VibeZone opportunity mutations: `vibezone_create_opportunity`, `vibezone_update_opportunity`, `vibezone_publish_opportunity`, `vibezone_close_opportunity`, `vibezone_set_opportunity_saved`, `vibezone_list_saved_opportunities`, `vibezone_contact_opportunity` | Directly gated through `private.vibezone_v3_account_active`; create also requires the owner's explicit, unique username before public publishing. |
| `vibezone_list_opportunities` | Public discovery still works; owner username is a left join and can be absent while identity is missing. |
| `global_discover_professional_profiles`, `global_get_public_professional_profile` | Use canonical identities/usernames to find and resolve public professional profiles. |
| `pro_get_public_portfolio` | Joins the canonical person and username when projecting a public portfolio. |
| `vibechat_my_discovery`, `vibechat_search_handles`, `vibechat_request_contact` | Use the canonical username/identity projection and existing contact-safety authority. |
| `pro_vibecommunities` | Checks the shared active V3 identity predicate, plus adult and VibeChat presence eligibility. |
| `mini_my_teacher_photo_profile` | Uses the person/username as a profile projection; it does not grant a role. |
| `vs_list_my_identities`, `vs_claim_my_username`, `vs_create_managed_learner` | Canonical identity authority and guardian identity consumers; username claiming remains explicit and managed learner constraints remain in force. |

The deployed V3 API routes also use `readV3Account()` before protected actions. VibeAds, VibeRequests, and scheduling have separate backend authorities; this repair does not weaken or replace them. The VibePods migration is present on the repository branch but was not present in the production migration ledger at investigation time.

## Classification, blast radius, and containment

**Classification:** blocking canonical dependency and identity/data-integrity incident. It affects V3 actions that require the canonical person row, while anonymous opportunity discovery and Google authentication continue to work. It does not establish a reason to broaden V3 access.

No authorization is bypassed. Public profile disclosure remains opt-in, usernames remain unique and user-chosen, account status and anonymization remain enforced, and school/learner/guardian roles continue to use existing authorities. The active VibeAds release candidate does not touch the chosen identity migration or account bootstrap files; its production migration remains separately gated.

## Repair candidate and recovery

The candidate adds one idempotent canonical provisioning function and one self-scoped authenticated recovery RPC, calls the provisioner from the existing auth-user profile trigger, and backfills only confirmed, active, non-anonymized Google profiles. Existing username claims are preserved. New rows have a null username until the owner claims one through the existing username RPC.

`readV3Account()` invokes self-provisioning after it verifies Google and active-account eligibility. Opportunity publishing opens an existing-style dialog to claim a unique username before the publish confirmation. Identity service failure gives a refresh/sign-out recovery message; missing username tells the owner exactly what to do. No HTML redesign is intended.

The forward migration is idempotent. Recovery is to roll back the application deployment if needed while retaining the additive identity rows; no existing identity or username is deleted. The migration itself can be rolled forward by reapplying the same guarded function definitions and idempotent backfill. Existing usernames and profile authority are untouched.

## Verification and closure conditions

Required before closure: unit and database regressions for existing/new/duplicate/unauthorized identity cases; opportunity contract and signed-in publication/discovery/save/edit/close proof; exact-head GitHub CI; migration and RLS/grant review; exact candidate merge; applied production migration; deployed commit verification; production count of zero eligible Google accounts missing person identity; and an authenticated end-to-end opportunity smoke test using the owner's consented account, with the test opportunity closed afterwards.

**Status remains open** until those production and runtime checks pass. A successful migration or merged PR alone is not closure evidence.
