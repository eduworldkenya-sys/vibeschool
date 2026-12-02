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

The universal admission diagnostic reuses `createLiveFixture` and actual canonical SQL. Run `node scripts/test-v3-universal-viber-db.mjs` (strict). CI invokes the new diagnostic with explicit `--report-only` so this known P0 product failure remains visible in its own JSON evidence and can be fixed independently by #2319; fixture setup failures still fail CI. This is not a launch certification or a waiver of the universal identity requirement. The registry retains the known defect and the missing full admission/participation lifecycle. Remove the known defect only after passing strict verification on the integrated implementation and refresh the evidence. The existing browser job remains strict; desktop click interception is a product finding rather than a reason to weaken its assertion.
