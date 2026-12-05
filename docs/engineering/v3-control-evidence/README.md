# V3 control connection handoff

VibeAssurance issue #2322 owns this control-level extension to the feature registry. The [connection registry](../v3-control-connections.json) records source traces and identifies missing evidence. Null trace fields record gaps. This candidate is partial and carries no product or production acceptance.

## Reproduce

- `node scripts/test-v3-control-connections.mjs` checks registry integrity and reports unmapped observations. Its `--strict` mode fails while control coverage remains incomplete.
- `node --experimental-strip-types scripts/audit-v3-control-connections.mjs` uses the existing pinned Playwright runner. Set `V3_ACCEPTANCE_MODULES` to its node_modules directory. The probe uses an anonymous browser with production writes blocked. Run against the recorded source revision to reproduce the byte-for-byte document comparison. `V3_CONTROL_REPORT` changes the evidence output path.
- `node scripts/test-v3-universal-viber-db.mjs` runs the existing disposable canonical SQL admission tests. `TEST_V3_BROWSER=1 node scripts/test-v3-communication-db.mjs` also exercises the existing two-context communication fixture. Follow the existing V3 workflows for pinned test packages. The communication fixture uses fixture auth and realtime transport with the original shell and canonical SQL. It demonstrates message history across reload and separate users within that fixture.

## Findings for integration

- The production guest HTML matches the recorded main revision's composition, including every injected adapter. Chromium exercised all nine VibeZone tabs and inspected all 14 Create menu entries on both viewports. Live Pod and Episode creation were disabled on both. Browser evidence records observed controls, including the inert Studio backdrop. Guest reads and visible UI transitions do not establish authenticated writes or durable persistence.
- VibePods still renders sample room controls through the prototype handler. Legacy report submission explicitly stores the report locally and does not notify moderators. The legacy Hide creator path mutates browser storage and rerenders the feed. Legacy feed preferences also persist on this device only. The publishing adapter intercepts Mini reporting and takes the user to the canonical reader. The legacy findings therefore apply to fallback paths and need role-specific browser reproduction.
- The Studio microphone and recording handlers examined here use local capture. The recording callback exports a local file. The Studio share action points to V2. Creator metrics has an API on main, while #2317 owns the shell integration.
- Reuse #2311 for private resources, #2313 for the classroom archive, #2314 for recording, #2317 for creator analytics, and #2326 for communication acceptance wiring. The Cyborg lease for the approved HTML is held by the #2326 mission. Reconcile or narrow that lease with its owner before editing the shared shell. The branch deliberately leaves the existing assets, adapters, and release flags intact.
- Continue with authenticated disposable journeys on the full composed shell. Connect the browser through the actual API to canonical SQL and storage, checking the resulting UI and persisted records after reload and in a fresh context. A passing SQL fixture or guest tab click provides only the evidence recorded for that fixture or observation.

Cyborg mission `CYBORG-20261203091741-3b2965` records the partial candidate and unresolved boundary. Integration and release are reserved for the normal ChatGPT handoff.
