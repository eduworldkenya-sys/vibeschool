# VibeAssurance

Canonical product verification contract — issue #2322. Subordinate to Cyborg; no independent governance, scheduler, release or certification authority. This is an incremental first implementation, not product-wide certification.

## Registry and evidence

`docs/engineering/v3-feature-registry.json` is the canonical machine-readable journey registry. Each stable feature ID declares priority, canonical authority, required scenarios, mapped existing tests and explicit coverage gaps. The human completion register is its supporting narrative. A mapped test is not a passing test. Expand the registry to every actual rendered control, including conditionally available, authenticated, disabled, error, and responsive states, with explicit exclusions. The initial registry is journey-level only.

Run `node scripts/test-v3-feature-registry.mjs` to validate IDs, test paths and CI references and produce `artifacts/v3-feature-coverage.json`. Its normal mode validates registry integrity and reports known gaps without blocking independent slices; `--strict` fails when declared gaps or missing CI mappings remain. Neither mode certifies product behavior. Guest Playwright output is separate: `artifacts/v3-product-acceptance.json`. Actual isolated SQL evidence reuses the existing Live Classroom Pilot and V3 Person Identity suites; do not duplicate them. Record individual run URL, exact SHA, environment, observation time, identity class and outcome. Runtime crashes are BLOCKED; product assertions are FAIL. Mark VERIFIED only with applicable fresh real browser/API/database assertions; mark PARTIAL, BROKEN, BLOCKED, UNTESTED, DISABLED or STALE as warranted. Main or dependency movement invalidates affected evidence. Production acceptance is separate from all local/CI fixtures.

## Universal Viber

Every eligible authenticated account is eligible for V3 without school enrollment. Viber and Teacher are participation modes, not roles that grant permission. Test a new Google account, non-school adult with no artificial student row, dual-context Teacher acting as Viber, age-restricted account and school-scoped identities. Verify discovery, invitations, teacher-controlled admission and rejection, classroom participation, messaging, attendance/history, leave/rejoin/end and cross-account/institution denial with authoritative persistence. Existing independent-learner fixtures do not by themselves prove universal account participation. Any demonstrated required legacy enrollment or privilege bypass is P0; coordinate #2319/#2321 rather than duplicate repair.

## Release and defects

Use Cyborg mission/lease and exact-head release gates. P0 security/data loss/launch; P1 core feature failure; P2 usability. Route overlapping fixes to the active owner and link the defect and regression test. Preserve approved UI. Release independently proven slices even while broader assurance remains incomplete. HQ/telemetry is deferred until real evidence exists. No production test identities or personal data, simulated backend credit, paid testing service, or automatic runtime activation.

## Initial regression evidence

The universal admission regression reuses the shared canonical SQL fixture and runs strictly via `node scripts/test-v3-universal-viber-db.mjs`. CI does not exempt expected failures. The integrated candidate passed all five isolated cases; production acceptance and the wider admission/participation lifecycle still require evidence. The browser job remains strict; desktop click interception is a product finding rather than a reason to weaken its assertion. Live Pod and Episode creation are temporarily disabled while canonical backend persistence is unverified. Existing drafts are retained; this is containment, not backend verification.


## Guest navigation and communication coverage

The desktop VibeZone click interception observed in GitHub run [46987223949](https://github.com/eduworldkenya-sys/vibeschool/actions/runs/46987223949) was repaired in `59ff8ffa6`. The exact integrated V3 candidate `fbb6a6f7c7960301237b62820cba95be66836b90` passed [Guest acceptance](https://github.com/eduworldkenya-sys/vibeschool/actions/runs/47004168532). A separate Chromium run of the same bound shell passed 30 cases with no page errors, including VibeZone navigation on desktop and mobile. Public homepage cutover remains blocked by deployment recovery.

The V3 communication workflow runs the existing database fixture and its two-browser companion together. Successful local proof covered messaging, typing, unread/history, attachments and access isolation using disposable identities and storage. Production Google sign-in, Web Push and the first real classroom require their own acceptance evidence.
