# VibeSchool universal account — VibeClass launch contract

Owner decision: one person, one identity, one account. A user never chooses Teacher, Parent or Learner when creating a VibeClass account. The approved account HTML is the design authority for the launch shell, authentication dialogs and profile menu. The existing live-classroom engine remains the runtime authority.

## P0 — identity and authentication

- Preserve existing auth UUIDs, credentials, canonical profiles, school memberships, managed children, learner progress and messaging history. Existing roles are internal domain authorization only; no role conversion, duplicate profile or synthetic students record.
- Signup asks for display name, email, password or Google. Verify email; validate age/safety obligations when applicable without using occupation/account type as a proxy. Use existing Supabase Auth, PKCE callback, reset and logout. No arbitrary metadata may grant authority. Existing sign-in methods, including managed school credentials, must remain available without requiring account-type selection on the VibeClass launch path.
- A new role-neutral account may not gain Teacher OS, Parent OS, school membership, marketplace privileges or another person's records. Use canonical identity resolution; do not restore retired global self-service access indiscriminately.
- Keep the existing VibeClass Go Live launch screen. Auth and account settings use compact dialogs; no second dashboard. Resume the initiating action after successful auth, preserve valid invitation links, reject external redirect targets, and handle errors/verification/retry.
- Keep real authentication, session handling and account access fail-closed. Logout must affect only the current session and must not report success if the canonical service fails.

## P0 — live permissions

- Every eligible active identity can start a private room, subject to explicit safety and age safeguards, regardless of legacy role. No marketplace listing, school/class, booking or unrelated onboarding requirement. Go Live creates or resumes the canonical room.
- Host and Viber are per-room capabilities, derived from the authenticated profile, stored ownership and admission, not client flags or legacy account role. The same person can host one room and join another. Co-host delegation, if enabled, is explicit, scoped and revocable.
- Joining is not restricted to existing school students. Reconcile profile-based participation with the current student-keyed roster, responses, chat, media signaling, invitations, files and assessment bridges; preserve existing school-mode relations and privacy.
- Invite possession alone does not confer membership. Private rooms stay private, host admission and guardian/age protections remain effective; public discovery eligibility is separate from hosting. No anonymous hosting or restricted/anonymized account access.
- All existing live capabilities reuse the canonical room authority. No second live engine or messaging identity. Keep existing role/tenant controls for school, tuition, homeschool, Teacher OS and other protected domains.

## Verified baseline and release gates

At base 5902542a91d2d9c780c1b1366d9c18813f2219df: lib/auth-routing.ts restricts /onlineteacherv1 to teacher; middleware and auth callback resolve legacy roles and onboarding. The global-user self-service claim was explicitly retired by 20260925155000_retire_global_self_service_role.sql. The live pilot host predicate requires published tutor status for open rooms. Existing live participant and response tables reference students, so removing route or host checks alone does not deliver universal participation.

Track implementation in issue #2220; coordinate overlapping classroom and chat work. Require exact-head tests for existing teacher/parent/learner accounts and newly created neutral accounts, email and Google verification, recovery, safe deep links, hosting and joining from distinct profiles, cross-room denial, restricted/minor safeguards, legacy role isolation, media/chat/resources and reconnect. Run desktop/mobile browser proof and database migration/rebuild tests, required CI and independent assurance before release. Do not merge an incomplete authority expansion.

Initial implementation slice: authenticated account menu in the existing VibeClass launch screen, using the existing profile and current-session logout endpoint. This slice does not change signup, hosting, participant admission or production authorization.
