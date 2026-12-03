# How Panelmancer used Kiro

## Restoration workbench · December 3, 2026

Ergo in Kiro Web, on a new local branch `kiroween/restoration-workbench` from `origin/main` at `be5d2c6ad0acc6380c2bc1594cc593bf8d0ae4ed`. No push, PR, deployment, upload, paid service or new dependency.

**Change.** The editor now has a compact **Restoration workbench** beside the preservation report: **Inspect → Repair → Verify**, a computed status and one primary next action. Inspect reads the existing `compatibility.sourceGraph` and `sourceView` and lists macro/dynamic passages as unverified scope with the exact limitation. Repair lists only unresolved imported literal `missing:` links from `auditProject`; the explicit **Repair** action uses a native destination select limited to currently valid imported passages, labels the from-passage, original destination, choice and replacement, and shows labeled before/after. Selecting a destination is a session-only draft: no storage or project write occurs until **Apply repair**. Apply reuses `repairLink`, the existing undo history and `persist`; the Verify step immediately reuses `reimportProject`, `buildReleaseAudit` and `auditProject` to report reachability and round-trip results, and offers the existing CSV audit, editable Twee 3 export and Open passage. `restoreLink` and the existing undo toast reverse the repair while `sourceGraph`, `sourceView` and the original source stay intact. Empty projects, projects without a source snapshot, complete audits, macro scope, stale rows and stale destinations have explicit states/messages. The full editor, samples, classic *Dead Soul* attribution, Ariadne and all prior controls remain.

**Files.** `panelmancer/workbench.js` (pure selectors only: no parser, storage, repair or mutation), `panelmancer/app.js`, `panelmancer/index.html`, `panelmancer/polish.css`, `service-worker.js`, `tests/panelmancer-workbench.test.mjs`, `tests/panelmancer-workbench-wiring.test.mjs`, `tests/panelmancer-workbench.browser.cjs`, `tests/BROWSER_ACCEPTANCE.md`, `README.md`. Cache key is `panelmancer-20261203-restoration-workbench-v1`; `workbench.js` is in the offline allowlist.

**Actual results.** `npm test` passes 214/214 (including the new workbench unit and wiring regressions). `npm run build` passes. The new Chromium acceptance ran for real in this sandbox using the preinstalled Playwright module and Chromium (`NODE_PATH` to the local `@playwright/mcp` modules, `PLAYWRIGHT_BROWSERS_PATH=/inner_container/opt/playwright`): empty state, 390px keyboard repair with no write before Apply, immediate reachability/audit, source preservation, undo, audit CSV, Twee export, reload persistence, Twee re-import with zero broken/unreachable passages, empty/stale selection errors, and 1280px *Dead Soul* attribution/macro scope/complete verification all passed. Existing browser suites (workflows, first-run, release audit, route rehearsal, ending routes, postcard, Ariadne, beta reset) and the two-tab service-worker upgrade suite also passed against the same build. This is local Chromium evidence only, not physical-device, cross-browser or assistive-technology proof.

**Limits.** Only the supported literal-link subset is verified. Workbench destinations are limited to passages from the imported source; other retargeting remains in the full editor. Twee 3 is the editable source export, not the original Twine 1 runtime. No standards conformance, runtime equivalence or user-outcome claim is made.

## App worker upgrade gap · December 3, 2026

Model: Claude Opus 5.5 in Kiro Web, in a fresh local worktree from exact deployed `90d44f538a8250ef46858cb426fe57f52745dd7d` on `fix/worker-upgrade`. No network, dependency, push, deploy, PR or external service.

**Cause.** A returning in-app browser showed the pre-audit document on an ordinary reload. The deployed `service-worker.js` serves `index.html` cache-first and never called `skipWaiting`. A new worker therefore stayed waiting while any controlled tab was open, and a reload does not release it, so the old cached release kept serving.

**Fix.** The install handler pre-caches the full public allowlist with `cache:'reload'` requests, so a stale HTTP cache cannot supply old files. It calls `self.skipWaiting()` only after `addAll` succeeds. A failed install never activates, and the previous worker and cache keep serving. There is no `clients.claim()`, forced reload or storage access: open tabs keep their document and load the new release on their next navigation. `bootstrap.js` now shows "An updated app is installed. Your saved draft is kept; the update loads the next time you open or reload this page." when the worker activates, replacing the "close and reopen" notice. Tabs still running the deployed code show the old notice once during this first upgrade. The allowlist, fetch handler, controls and footage are unchanged. Cache key is `panelmancer-20261203-worker-upgrade-v1`.

**Tests.** `tests/panelmancer-worker-upgrade.test.mjs` (8 tests) runs the real `service-worker.js` in a simulated worker scope. It checks full-allowlist `reload` fetches and `skipWaiting` only after every file is stored. A 500 or a network outage leaves no partial cache, no `skipWaiting` and the old cache intact. `activate` removes only older Panelmancer caches. Navigation is served from the new cache online and offline. Query, non-allowlisted, cross-origin and POST requests bypass the cache. The worker and page code never touch storage or reload. Run against the deployed worker, the lifecycle tests fail as expected. `tests/panelmancer-worker-upgrade.browser.cjs` is the two-tab Chromium acceptance from the exact deployed worker (failed install, activation with both tabs open, next-navigation upgrade, draft and recovery slot byte-identical, offline tab, follow-up notice). Its built-in server was executed here with a stubbed `playwright` module: it serves the deployed worker from git, injects the release marker and refuses path traversal. Playwright and Chromium are not installed in this sandbox, so the browser flow itself is syntax-checked only. Full `npm test` 201/201.

**Limit.** After activation, an old tab that is still open uses the new worker for later requests. It could fetch a new copy of a file it loads lazily, such as the vendored PDF.js module, which is unchanged in this release.

## Preservation release audit · December 3, 2026

Model: Claude Opus 5.5 in Kiro Web, in a fresh local worktree from exact `a135ee494e6b77a1edd6377fb181d2f539a9a600` on `feat/release-audit`. Existing worktrees were left in place. No network, dependency, new asset, push, deploy, PR or external service.

**Change.** Restoration Proof now has a **Release audit** section after Route Rehearsal. New read-only module `panelmancer/audit.js` compares every verified literal source link with the current edit and a fresh Twee 3 round trip (the same `reimportProject` the proof already runs). Passage identity is the import-time source title, so renames and reorders keep identity; a renamed destination is not a retarget. Choices match in two passes (exact label + target + resolved state, then same label in order), so reordered or partly deleted duplicate labels are not misreported. `proof.js`'s label-first `diffEdges` was not reused for this reason. Statuses: preserved, retargeted, repaired, source-gap, broken, removed, added, plus newly-reachable/removed/added passages. Macro and dynamic passages become `macro-not-executed` / `unknown-dynamic` scope rows with `unverified-behavior` evidence; they are never counted as verified. The round trip is its own column (`match`, `changed`, `unavailable`, `n/a`). Each flagged row has **Open passage** and, for source passages, **Rehearse**, which starts the existing Route Rehearsal at that passage. **Download release audit (CSV)** writes RFC 4180 with CRLF records, no timestamp, a spreadsheet formula guard, at most 10,000 rows (it refuses rather than truncates), and story, source format, source SHA-256, edition fingerprint and schema `panelmancer-release-audit-v1` on every row. Opening the audit or downloading never writes storage. Cache key is `panelmancer-20261203-release-audit-v1`; `audit.js` is in the service-worker inventory.

**Observed results (Node, real fixtures).** *Dead Soul*: 20 preserved literal links, 4 macro-not-executed passages (Start, gone, You fail., sleep will not come), 0 round-trip changes, 24 CSV data rows. Ariadne before repair: 4 preserved, 1 source gap (`Stacks` · `Follow the loose thread` → `missing:Margin`). After repair to `Index`: 1 repaired from `Margin`, `Index` and `Roof` newly reachable, round trip matches; the source graph and source view still record `Margin`.

**Tests.** `tests/panelmancer-release-audit.test.mjs` (8 tests): Dead Soul, Ariadne before/after repair with the source unmodified, duplicate reorder/partial delete/real retarget, rename/delete/dangling id/added passage (round trip `unavailable` when the exporter refuses a dangling id), a round-trip discrepancy on an unchanged source gap, dynamic Twee scope, CSV escaping/formula guard/identity with LF- and CRLF-tolerant line splitting plus a CRLF assertion, and refusal of missing-source and over-limit exports. The wiring test pins the import, element ids, cache key and browser script. `tests/panelmancer-release-audit.browser.cjs` covers both samples in Chromium, including CSV download, rehearse, open passage and unchanged `kiroween.panelmancer.v2`. Full `npm test` 193/193. Playwright and a browser are not installed in this sandbox, so the browser script is syntax-checked only and left for Codex/local Chromium.

**Limits.** Only literal `[[...]]` links are verified evidence. Routes that macros or variables could create are reported as unknown scope, not as absent. Hotspots count toward current reachability (matching the existing audit) but are not choice rows. The edition fingerprint is the existing non-cryptographic postcard fingerprint, a change detector rather than an authenticity claim.

## First-run sample choice · December 3, 2026

Model: Claude Opus 5.5 in Kiro Web, in a fresh local worktree from exact `dfff151400032c2b67b8c797a00452d34ea9662c` on `feat/submission-polish`. No network, push, deploy, PR or external service.

**Change.** The first screen now has a two-item **Start with a sample** choice directly under the heading. **Restore Dead Soul (2013)** and **Repair Ariadne’s missing passage** are native buttons that call the existing `#twineHistorical` and `#twineAriadne` controls, so each keeps its existing consent prompt, recovery-slot replacement, importer and credit. Each has one purpose line (educators and preservation users; Twine authors). After import, the restoration summary now focuses the next real step: a new **Find the missing passage** button when the audit reports a broken route (it opens the route map and focuses the unresolved choice), otherwise **Open Restoration proof**. Focus previously landed on the sheet grip. Nothing is repaired automatically; the user still picks the repair target. The earlier focus-only “Restore a real 2013 story” link is replaced. Restoration proof, original source and credit, Route Rehearsal, Ariadne repair, ending comparison and downloads are unchanged. Cache key is `panelmancer-20261203-first-run-samples-v1`.

**Category fit, theme, audience.** Resurrection: the samples lead straight to reviving an old Twine 1 file (*Dead Soul*, 2013, CC BY 3.0) and to repairing a broken route in the same static-link subset. The myth theme is practical: an archivist’s thread that guides the user to the missing passage. Intended users are interactive-fiction authors, educators and small preservation archives. No user research, adoption or outcome is claimed.

**Tests.** `tests/panelmancer-first-run.browser.cjs` was rewritten for this flow at 390x844: both buttons fit the first screen with no horizontal overflow, keyboard start of each sample, consent prompts, 17/20 Dead Soul proof with credit and Rehearsal, Ariadne 6/6 passages, 4/4 supported links and one source gap, recovery slot holds the previous project, focus handoff to the unresolved route, no automatic repair (`missing:Margin` still live), then a user repair to Index and an ending comparison. The wiring test covers markup, delegation, focus order and the cache key. `npm test` 184/184, `npm run build` passes, `git diff --check` passes. All browser scripts are syntax-checked. Playwright and a browser are not installed in this sandbox, so the browser script was not executed here; it is ready for a local Chromium run.

## Ariadne’s Missing Thread · December 3, 2026

Amazon Ergo only, in a fresh worktree from exact `116f12b032d0629a9d8072b79bd472d805b14214` on `feat/ariadne-thread`. No network, push, deploy, PR or external service.

**Sample and workflow.** Added `panelmancer/assets/twine1-ariadne-thread.html`, an original six-passage Twine 1 story. Ariadne is a night-shift archivist; the Minotaur is a customer at Lost & Found, Floor ∞. The thread is a literal link. `Start` forks to `Returns` (which reaches the `Dawn` ending before repair) and `Stacks` (whose `Follow the loose thread` choice intentionally points to missing `Margin`). Repairing that preserved choice to the named `Index` passage opens the second ending, `Roof`. The source fixture is pinned by SHA-256 and is not modified; repair records keep `missing:Margin` in the source view and audit. The restoration summary reports 6 of 6 passages and 4 of 4 supported static links, with one separate source gap.

**Integration.** The opt-in **Restore Ariadne’s thread** button sits beside the existing samples with an explicit replacement confirmation and recovery-slot copy. It uses the existing importer, source view, link repair, route map, ending comparison, offline reader and postcard pipeline; no demo-only state or pretend repair was added. Dead Soul and Lighthouse Ledger remain available. The walkthrough states the goal: find Margin, repair to Index, compare Dawn/Roof, publish offline HTML and send a reader postcard. Cache key is `panelmancer-20261203-ariadne-thread-v1` and the fixture is in the service-worker inventory.

**Attribution.** Plot is original, inspired by the ancient Ariadne/Labyrinth account referenced by Plutarch, *Theseus* 19; no translation is copied. Illustrations are existing Panelmancer assets only. Faxi and GitHub Game Off's *Trail of Secrets* are presentation references only (specific-user revival and legible exploration); no code, text, assets or design elements were copied.

**Tests.** `tests/panelmancer-ariadne-thread.test.mjs` (3 tests) pins the fixture bytes, one missing `Margin` route, pre-repair Dawn/Roof availability, repair to Index with source/route preservation, ending paths and postcard-capable offline export. `tests/panelmancer-ariadne-thread.browser.cjs` is the runnable local path for the same workflow, including source view and offline reader. Wiring tests cover the button, cache and fixture. Full `npm test` 184/184, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked only and left for Codex/local Chromium.

Commit: this single local commit on `feat/ariadne-thread`; final report gives the full HEAD and bundle hashes. Honest estimate: roughly **3–6 Kiro bonus credits**, not actual metered burn.

## Postcard revalidation follow-up · December 3, 2026

Amazon Ergo only, in a fresh worktree from exact candidate `ebcd84948e6ddb5fdb2ad96cccdf82ca06a5e089`. Independent 390px Chromium found two ordering issues: a displayed Open passage jump still used the old match after the story title changed, and rapid file inputs could let an earlier async read replace a newer result.

**Fix.** `app.js` keeps the raw imported card text in the match closure. **Open passage** now re-runs `parsePostcard(raw, project)` against the current project before changing selection; a mismatch clears the note/button and shows the existing stale-edition message without a jump or storage write. A `postcardSelection` token makes file reads last-selection-wins: only the latest read may render a result or error. The happy path and no-write semantics are unchanged. Cache key is `panelmancer-20261203-postcards-revalidated-v1`.

**Tests.** The Node suite adds a title-change stale assertion. `tests/panelmancer-postcard.browser.cjs` now matches a card, changes the story title, selects another passage, clicks the already displayed Open passage, and verifies the stale message, cleared note, unchanged selection and unchanged storage. It then repeats the stale import and malformed checks. Full `npm test` 180/180, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked and left for local Chromium.

Commit: this single local commit on `fix/postcard-revalidation`; final report gives full HEAD and bundle hashes. Honest estimate: roughly **1–2 Kiro bonus credits**, not actual metered burn.

## Reader postcards · December 3, 2026

Amazon Ergo only, in a fresh worktree at exact `c91242d9a7863f7f7a86e375e9d64dccc95bc86f` on `feat/reader-postcards`. No network, push, deploy, PR or external service was used.

**Reader.** `buildStandaloneHtml` now computes a versioned fingerprint before image inlining and embeds schema/version/key in the offline comic. Each panel has a **Note on this passage** action opening one accessible dialog. The reader can write up to 500 nonblank plain-text characters and explicitly download a JSON postcard. Nothing is saved, sent, tracked or auto-downloaded; the reader sends the file themselves. The runtime uses no `localStorage`, `fetch`, eval or external request.

**Fingerprint.** `panelmancer/postcard.js` documents and implements a deterministic text-and-route projection: story title plus panel id, title, text, link label/target pairs and optional hotspot label/target. Images, effects, source notes, metadata and behavior rules are excluded. The key is `panelmancer-text-route-v1:` plus the existing synchronous pure `textFingerprint`; it is a non-cryptographic change detector, not an authenticity claim, and works from `file://` without Web Crypto.

**Author review.** The Story map has a **Review reader postcard** disclosure. It reads at most 16 KB through the File API, validates schema/version/fingerprint/note/passage, and shows the note plus exact live passage only on a match. A direct **Open passage** jump uses the existing selection path. Stale editions, missing passages and malformed files are distinct errors and never call persistence or recovery. All card/note text is rendered with `textContent`.

**Tests.** `tests/panelmancer-postcard.test.mjs` (6 tests) covers projection scope, determinism, note bounds, malformed/stale/missing-passage validation, embedded key/dialog, hostile HTML escaping, no storage/network and runtime syntax. `tests/panelmancer-postcard.browser.cjs` exports the real offline HTML, opens it via `file://`, writes/downloads a postcard, verifies no auto-download/external requests/storage, imports it in the studio, jumps to the passage, and checks stale/malformed errors with unchanged storage. Full `npm test` 180/180, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked and left for Codex/local Chromium. Cache key is `panelmancer-20261203-postcards-revalidated-v1`.

Commit: this single local commit on `feat/reader-postcards`; final report gives the full SHA and bundle hashes. Honest estimate: roughly **4–8 Kiro bonus credits**, not actual metered burn.

## Ending route comparison · December 2, 2026

Amazon Ergo only, from exact `26f7182010b65e392a385daf855900dcd69d6f72`. One self-contained Story map feature: pick two endings in the open comic and see the last shared passage, exact split choices and both shortest explicit paths. No push, deploy or PR.

**Model.** `panelmancer/endings.js` reuses `panelEdges`, the same authored-link/hotspot definition as `auditProject` and `storyGraph`. It computes deterministic breadth-first shortest paths from the opening with visited-node cycle protection, identifies endings by the audit definition, and returns the longest shared path prefix plus the two split steps. Unreachable, same, one-ending and empty states are explicit. The comparison is read-only: no persistence calls, no project mutation, no second editor. Editorial conditional rules and imported macros are labeled out of scope.

**UI.** The Story map now contains a compact **Compare ending routes** section with native selects and button, real passage titles/choice labels, hotspot labels, last-shared and split cards, both paths, and unavailable-ending copy. It uses existing light-theme styles, wraps to one column on mobile, and focuses the result on keyboard compare. Cache key is `panelmancer-20261202-ending-routes-v1`.

**Tests.** `tests/panelmancer-ending-routes.test.mjs` (5 tests) covers deterministic paths, cycle safety, exact split labels, hotspot steps, unreachable/same/one-ending/empty states and project immutability. `tests/panelmancer-ending-routes.browser.cjs` imports an original synthetic two-ending Twee at 390px, verifies the first split and both paths, checks the unavailable ending, proves localStorage is unchanged across selections, and reloads to confirm the draft survives. Full `npm test` 174/174, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked and ready for local Chromium; it was not executed here.

Commit: this single local commit; final report gives exact HEAD and bundle hashes. Honest estimate: roughly **3–6 Kiro bonus credits**, not actual metered burn.

## Archive dismissal ordering follow-up · December 2, 2026

Amazon Ergo only, from exact `ee05d8a2282bc3f18eea96e5e6f9fd16efbe2afd`. Real Chromium found a second ordering bug: after Cancel closed the preview, immediately selecting the file again never showed the preview. The queued `close` event incremented `archiveSelection` after the new request began, cancelling it.

**Fix.** Token invalidation is now synchronous in the deliberate dismissal paths. A shared `discardArchivePreview()` increments the selection token, clears pending data and closes the dialog. The Cancel button calls it directly; Escape calls it from the `cancel` event with `preventDefault()`. Invalid selections and successful Open also invalidate synchronously. The queued `close` listener now only restores focus when the dialog is still closed; it never mutates selection or pending data. A new file selected immediately after Cancel therefore keeps its token and opens when verified. No wait was added to the browser test. Cache key is `panelmancer-20261202-archive-preview-dismiss-v1`.

Verification: `npm test` 168/168, `npm run build` passes, `git diff --check` passes. The existing browser suite retains preview/latest-selection, immediate Cancel/Escape reselect, Open and corrupt scenarios; it is syntax-checked and ready for local Chromium, not executed here.

Commit: this single local commit; final report gives exact HEAD and bundle hashes. Honest estimate: roughly **1–2 Kiro bonus credits**, not actual metered burn.

## Archive selection race follow-up · December 2, 2026

Amazon Ergo only, from `f6189a3cf97ebceb4d24f25d2d1e7150df03bffa`. Real Chromium exposed a stale close-event race: selecting archive B while A's preview was open called `close()`, then reopened for B; the queued close event cleared B's pending archive and Open silently did nothing.

**Fix.** `app.js` no longer closes the preview when a newer file is selected. The modal stays open, shows `Checking archive…`, and disables **Open archive** while validation runs. The latest-selection token still wins. Dismissal (Cancel, Escape, invalid) increments the selection token in the `close` handler, so an in-flight read cannot reopen a dismissed dialog. `showArchivePreview` re-enables Open and hides the validating status only for the current token. `index.html` adds the status region. Cache key is `panelmancer-20261202-archive-preview-race-v1` with the pinned test updated.

**Regression.** `tests/panelmancer-workflows.browser.cjs` exports two distinct real TARs, opens A, selects B while A is visible, waits for B's title plus two animation frames, and confirms Open applies B. Existing Cancel/Escape/invalid/corruption checks remain. Full `npm test` 168/168, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked and ready for local Chromium; the race was reproduced and the fix is targeted at that exact sequence, not re-run here.

Commit: this single local commit; final report gives exact HEAD and bundle hashes. Honest estimate: roughly **1–2 Kiro bonus credits**, not actual metered burn.

## Archive preview · December 2, 2026

Amazon Ergo only, from exact `a8bb4e0d3e56f2dae3e6b4ac8ed3b0a29d50e9d4`. Portable archive import now verifies first, then asks before replacing the open comic.

**Behavior.** `index.html` adds an accessible `archivePreview` dialog using the existing restoration-dialog styles, a facts list and an inline error region. `app.js` reads and verifies the archive into an in-memory pending record, then shows the real title, passage count, payload count, archive size, integrity status and whether the inert original source is included. All values are rendered with `textContent`; archived HTML/source is never executed. **Open archive** calls the existing `replaceProject`, so recovery swap and exact-byte rollback are reused. Cancel, Escape, invalid files and overlapping selections leave live and recovery untouched; pending source bytes are discarded on dismissal. If persistence fails, the dialog stays open with an inline warning and no success message.

**Tests.** `tests/panelmancer-workflows.browser.cjs` now exports a real TAR, verifies preview metadata, checks Cancel and Escape leave localStorage byte-identical, then confirms Open archive restores the project and source. Corrupt archives still fail atomically. Wiring tests cover the dialog, controls and cache. Cache key is `panelmancer-20261202-archive-preview-v1`. Full `npm test` 168/168, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked and ready for local Chromium; it was not executed in this sandbox.

Commit: this single local commit; final report gives exact HEAD and bundle hashes. Honest estimate: roughly **2–4 Kiro bonus credits**, not actual metered burn.

## Beta reset no-op · December 2, 2026

Amazon Ergo only, from exact `36489236afd696911fd5f3aea198b275cdd1c688`. Real Chromium exposed a one-slot edge case: edit the title, Restore demo, then Restore demo again, and the second no-op replaced the only recovery snapshot with the demo. Reload + Recover returned THE LAST BROADCAST instead of the edited draft.

**Fix.** `model.js` adds `isCanonicalDemo`, a validated canonical comparison. The Restore demo handler now checks it with `!originalSource`; when the live project is already the unmodified demo and no raw source is attached, it shows "Already showing the demo. No replacement was made." and returns before any recovery write, live save, undo entry or replacement toast. A genuine edit (including an attached source) still goes through the existing validated replacement and recovery path. Other imports, quota rollback and one-slot swap behavior are unchanged.

**Regression.** `tests/panelmancer-beta-reset.browser.cjs` runs at 390x844: edit title, Restore demo twice, assert live and recovery localStorage bytes are unchanged after the second reset and no undo entry appears, reload and recover the edited draft, then make a genuine edit and confirm it is replaceable/recoverable. `tests/panelmancer-recovery.test.mjs` covers canonical-demo detection. Cache key is `panelmancer-20261202-beta-complete-v1`; the pinned test is updated.

Verification: `npm test` 167/167, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked and ready for local Chromium; it was not executed in this sandbox. Commit: this single local commit; final report gives exact HEAD and bundle hashes. Honest estimate: roughly **1–3 Kiro bonus credits**, not actual metered burn.

## Recovery rollback follow-up · December 2, 2026

Amazon Ergo only, from `d8a266b3445d061fc628d4578beb53eefcae0ae3`. Independent mobile Chromium passed the ordinary recovery loop, then exposed a fault-path loss: with A in the recovery slot and B active, a quota error only on the live key let replacement overwrite the slot with B before failing. The UI kept B, but A was gone.

**Fix.** `recovery.js` now exposes `readRecoveryBytes` and `restoreRecoveryBytes`, which preserve the exact prior slot string (or its absence). `replaceProject` captures those bytes before writing the new snapshot and, if the live save fails, restores them before reporting the failure. A previously missing slot is restored by removing the key. The recovery swap uses the same exact-byte rollback. If rollback itself fails, the toast says so and tells the user to export the in-tab draft immediately; no recovery success is shown. Cache key is `panelmancer-20261202-recovery-rollback-v1` with the pinned test updated.

**Tests.** Three focused regressions: the exact A/B/failed-live-save sequence restores A's bytes while B stays live, a missing slot is restored to missing, and a throwing rollback write is detectable. Full `npm test` 166/166, `npm run build` passes, `git diff --check` passes. This was a logic fix verified by the Node fault-injection tests; the independent Chromium run was reported by the user, not repeated here.

Commit: this single local commit; final report gives exact HEAD and bundle hashes. Honest estimate: roughly **1–3 Kiro bonus credits**, not actual metered burn.

## Durable project recovery · December 2, 2026

Amazon Ergo only, on `fix/project-recovery` from exact `9f73de121dcc67e3f163efb4101d66c0026d785e`. Customer-reported data-loss loop: rename a draft, reload, Restore demo, reload again, and the draft is gone because undo is memory-only. No push, deploy or PR.

**Implementation.** `panelmancer/recovery.js` owns one localStorage slot (`kiroween.panelmancer.recovery.v1`) containing a validated editable project, reason, timestamp and a source-attached boolean. `snapshotBeforeReplacement` validates the incoming project first, then the current draft, then writes the slot; any failure aborts replacement before live or recovery state changes. `app.js` routes Restore demo, Twine 1/sample, Twee/Twine 2, legacy card-stack, JSON and portable-archive replacements through one `replaceProject` helper, which also handles live-save failure by reverting memory and keeping the draft. A confirmed **Recover previous project** action performs a swap: the current draft moves into the slot and the snapshot returns. Repeat recovery swaps back. The raw archival source is never written; `originalSource` is cleared on recovery and the confirmation/result say when it must be reattached. Quota or live-save failures keep the existing draft and recommend JSON/portable-archive export instead of showing success. Ordinary autosave and in-memory undo are unchanged.

**UI/cache.** `index.html` adds the hidden-by-default native recovery button beside Restore demo. `service-worker.js` caches `recovery.js` and bumps `CACHE` to `panelmancer-20261202-beta-complete-v1`; the pinned wiring assertion is updated.

**Tests.** `tests/panelmancer-recovery.test.mjs` (6 tests) covers draft → demo → reload → recover → swap, raw-source exclusion, invalid incoming project leaving live/recovery untouched, quota failure preserving both states, and invalid snapshot handling. `tests/panelmancer-workflows-wiring.test.mjs` covers the button, helper and cache. Full `npm test` 163/163, `npm run build` passes, `git diff --check` passes. No browser run was needed for this storage-logic change; the existing local Chromium acceptance scripts remain the UI path.

Commit: this single local commit on `fix/project-recovery`; final report gives the exact HEAD and incremental bundle hashes. Honest estimate: roughly **3–6 Kiro bonus credits**, not actual metered burn.

## First-run restore shortcut · December 2, 2026

Amazon Ergo only, on `fix/first-run-restore-shortcut` from exact `0bea0d80f44418b403c85ac0f398ab2d85a16ec7`. Tightly scoped first-run usability fix; no push, deploy or PR.

- **First-screen shortcut.** `panelmancer/index.html` adds a native `Restore a real 2013 story` anchor in the hero using existing `.btn secondary` styles. It only navigates to and focuses the existing `#twineHistorical` button; it never calls the importer. `app.js` moves focus after the native anchor scroll without changing the open project.
- **No premature proof.** The toolbar Restoration proof button is now hidden unless the project has a source graph, and `render()` keeps that state in sync. Default projects no longer offer a proof with nothing to prove; imported/saved projects with a source snapshot keep it.
- **Summary handoff.** The restoration summary has an `Open Restoration proof` button that closes the summary, opens the existing proof dialog (with Route Rehearsal at the top), and focuses the proof close button. `Continue editing`, review, import, export and saved-project behavior are unchanged.
- **Regression coverage.** `tests/panelmancer-first-run.browser.cjs` runs at 390x844: shortcut visible in the first screen, proof hidden initially, keyboard activation leaves the in-memory title untouched, explicit sample import restores 17/20, and the summary handoff opens a focused proof with 17 passages and Route Rehearsal. Wiring assertions cover the new controls. Full `npm test` 157/157, `npm run build` passes, `git diff --check` passes. The browser script is syntax-checked but not executed here (no local Playwright/Chromium); it is ready for the local Chromium run.

Commit: this single local commit on `fix/first-run-restore-shortcut`; final report gives the exact HEAD and incremental bundle hashes. Honest estimate: roughly **1–3 Kiro bonus credits**, not actual metered burn.

## Route Rehearsal · December 2, 2026

Amazon Ergo only, on a new local `feat/route-rehearsal` branch from deployed `70d2347a5f81b25d7acda720e624ec5e34267899`. No push, publication, user contact or PR.

**Feature.** `panelmancer/rehearsal.js` adds a bounded playable rehearsal inside Restoration Proof. It reuses the proof contract's source snapshot and the existing Extwee-backed Twee export/re-import pipeline. Each hop compares the recorded source choice, the current edited link at the same index, and the Twee round-trip link. Duplicate choices are distinguished by index/order; broken and missing destinations are explicit. The first-divergence card names the exact choice. A repaired practice route keeps the source hop at `missing: Margin` while edited and round-trip hops show Harbor. The rehearsal never mutates the project/source, executes imported macros/HTML, or repairs automatically. Path length is capped at 50; reset and step-back are native keyboard-operable buttons; the deterministic JSON download records story, source hash when available, cursors, hops and statuses without a timestamp.

**UI.** `panelmancer/app.js` renders the rehearsal at the top of the proof dialog with the original lighthouse-shift line, responsive three-column hop cards (single column on mobile), empty state for missing source graphs, and native controls. `polish.css` supplies the layout; `service-worker.js` caches the new module.

**Tests.** `tests/panelmancer-route-rehearsal.test.mjs` (5 tests) covers Dead Soul equivalence, practice break/repair with source preservation, duplicate order and reorder divergence, bounded loops and empty state. `tests/panelmancer-route-rehearsal.browser.cjs` is the runnable local Chromium path for the same flows, including keyboard step-back/reset and downloads. `tests/panelmancer-workflows-wiring.test.mjs` covers module/cache wiring. Full `npm test` 156/156, `npm run build` passes, and HTTP smoke returns 200 for the app and `rehearsal.js`. The browser script is syntax-checked but not executed here; no Playwright/Chromium is installed and the remote Kiro browser is not retried.

**References.** Kaltman et al.'s CLIR Publication 194 (Eric Kaltman, Winnie Schwaid-Lindner, Drey Jonathan, Andrew Borman, Alex Garnett and Larry Masinter), https://www.clir.org/wp-content/uploads/sites/6/2025/07/An_Overview_of_Emulation_as_a_Preservation_Method_CLIRpub194.pdf, is design input for distinguishing emulation from access-oriented comparison. Direct PDF fetch returned HTTP 403; the CLIR summary and indexed primary text were consulted. No emulation or compliance claim is made. Faxi's restoration-to-use outcome is a presentation reference only; no code/text/assets reused. Extwee 2.4.3 remains MIT-licensed with `panelmancer/vendor/EXTWEE-LICENSE.txt` retained; no new runtime dependency or ZIP library.

**Commit/bundle.** Code and docs are committed locally on `feat/route-rehearsal`; the final report gives the exact HEAD. An incremental bundle from deployed base `70d2347a5f81b25d7acda720e624ec5e34267899` is written to `/tmp/panelmancer-kiroween-route-rehearsal.bundle` and base64-encoded to the untracked repo-root `panelmancer-kiroween-route-rehearsal.bundle.txt` with SHA-256.

Honest estimate: this bounded feature session was roughly **8–15 Kiro bonus credits**. The meter is not observable here, so this is an estimate, not actual burn.

## Focused verification follow-up · December 2, 2026

Amazon Ergo only, on exact `90fafa2f42a307bd3451ee55c6a6bec22f1d3187`. A local Chromium scratch run (reported by the user, not re-run here) showed the official Playwright script needed three precise corrections and exposed one metadata defect.

- **Official browser script:** uses the built-in `#twineHistorical` flow so the curated Dead Soul credit is present; asserts the actual `Creative Commons Attribution 3.0 Unported` text instead of a raw-upload `CC BY 3.0` string; opens the exported reader with `pathToFileURL(readerPath).href`. The 17/20 stats, author assertion, repair/branch/archive checks and corruption assertions remain.
- **Format metadata:** `inspectTwine1` now returns `format: 'Twine 1 HTML'`. Previously the live proof showed `Format: Unknown` because the field was only filled by later validation defaults. A proof regression asserts the format.
- **No license guessing:** a regression imports the raw fixture and asserts source-recorded authorship is present while the curated Creative Commons license is absent. Arbitrary uploads are never assigned the built-in Dead Soul license.

Verification: focused 19/19 and full `npm test` 151/151, `npm run build` passes, browser script syntax-checks. The local Chromium run that exercised all three workflows was the user's scratch run with these exact fixes; it was not repeated from this sandbox. This entry is part of the single follow-up commit on `feat/twee3-roundtrip-export`; the final report gives its SHA. No cloud-browser retry, push or publication.

Honest estimate: this was a small focused follow-up, roughly **1–3 Kiro bonus credits**. The meter is not observable here, so this is an estimate, not actual burn.

## Three review workflows · December 2, 2026

Amazon Ergo only, in the existing Kiro session, on `feat/twee3-roundtrip-export`. The starting point was verified before editing: branch `feat/twee3-roundtrip-export`, HEAD `c836b1e8769eb60161f8edef1d05be3a3d1e420d` (clean tree). Earlier commits are preserved.

### 1. Restoration Proof
- `panelmancer/model.js` now stores a compact `compatibility.sourceGraph` snapshot at import: passage names, 16-hex text fingerprints and exact link targets/missing flags. It is bounded by the existing 500-panel/16-link limits and survives JSON backup validation.
- `panelmancer/proof.js` compares that snapshot with the current restored project and a fresh `exportTwee3` → `importTwee3` round-trip. It reports preserved/edited/unresolved/added/missing passages, exact source/restored/re-imported edges, repair provenance, round-trip changes and source attribution (format, provenance, SHA-256, source notes). It never mutates the source or project.
- The editor's **Restoration proof** dialog is accessible (native dialog, focusable close, text status badges, filter, keyboard-operable details) and responsive (three-column desktop diff, single-column mobile). Empty and re-import-failure states are explicit. The permitted *Dead Soul* fixture is unchanged; its credit and license appear in the attribution.

### 2. Editorial boolean behavior
- `model.js` validates bounded rules: 32 per project, 4 per panel, one flag matching `[A-Za-z_][A-Za-z0-9_]{0,23}`, two paths with text up to 2,000 characters and an optional existing destination. Invalid flags, duplicate ids, unknown panels and over-limit text/rules throw; the existing project is untouched.
- The panel editor previews both paths and a flag toggle. `standalone.js` exports a declarative runtime with the same two-path UI, `textContent` rendering and plain conditionals. It contains no `eval`, `Function` constructor, imported scripts or original macro execution. Rules are marked editorial and are disclosed as non-executable in Twee notes. Deleting a panel removes its rules and clears branch targets to that panel.

### 3. Portable archive
- `panelmancer/archive.js` builds a USTAR package using the existing BagIt 1.0 layout (RFC 8493): `bagit.txt`, `bag-info.txt`, SHA-256 payload/tag manifests and Payload-Oxum. Payload adds the inert original source only after a permission confirmation, the offline reader, editable project, Twee source, credits, PROV-O/PREMIS-inspired provenance and a Panelmancer SHA-256 integrity report.
- Import is bounded (50 MB archive, 5 MB original source) and atomic. It checks safe relative paths, duplicates, USTAR structure, BagIt manifests, required files, integrity-report file list, every payload size/checksum and the editable project before returning data. The app assigns state only after full validation. A deliberately corrupted archive leaves the current project unchanged.
- No ZIP library or new runtime dependency was added. The archive is BagIt-style, not BagIt-certified; provenance is PREMIS-inspired, not full PREMIS conformance; checksums are not a digital signature.

### Verification and browser acceptance
- `npm test`: **150/150** (130 previous + 20 new: 6 proof, 5 behavior, 5 archive, 4 wiring/docs).
- `npm run build`: passes. `node --check` on changed modules and the browser script: passes.
- Local HTTP smoke: `/panelmancer/`, `proof.js`, `archive.js`, `standalone.js` return 200; proof, behavior and archive controls are present.
- New Node regressions cover Dead Soul 17/20 proof, edit/repair/round-trip-change detection, source-snapshot immutability and JSON round-trip, rule bounds and inert offline runtime (including syntax-checking the inline runtime and asserting no eval/Function), archive round-trip, original-source omission, corruption, traversal paths, oversize imports and missing required files.
- `tests/panelmancer-workflows.browser.cjs` plus `tests/BROWSER_ACCEPTANCE.md` provide the real local Chromium path: import Dead Soul, inspect proof and repair, author/test both flags in exported `file://` HTML, export/reopen in a fresh context, and reject a corrupted archive atomically. **It was not executed in this sandbox because Playwright and Chromium are not installed and the Kiro remote browser cannot reach the sandbox. The script is syntax-checked and documented for Codex to run against the exact commit; no cloud browser retry or emulated browser result is claimed.**

### References and licenses
- RFC 8493: https://www.rfc-editor.org/info/rfc8493/ — bag layout, Payload-Oxum and manifests. Direct fetch returned HTTP 403; the RFC Editor abstract and manifest model were checked through indexed primary text.
- PREMIS: https://www.loc.gov/standards/premis/ — Object/Event/Rights vocabulary only. Direct fetch returned HTTP 403; the PREMIS 3.0 Data Dictionary entity model was checked through indexed primary text. No conformance claim.
- Twee 3 specification and Twine 1 HTML output documentation (IFTF) informed the existing parser/serializer boundaries. Extwee 2.4.3 remains MIT-licensed with its notice retained. No specification text or Twine runtime was copied.

### Commit and credit estimate
- Code/tests/docs commit: `b16c206` on `feat/twee3-roundtrip-export`. This KIRO_USAGE entry is committed separately on the same branch; the final report gives both SHAs.
- No push, publish, deploy, submit, purchase, external model or remote browser retry.
- Honest estimate: this was a large three-workflow session. I estimate roughly **40–70 Kiro bonus credits**. The account meter is not observable here and lags, so this is an estimate, not actual burn. Previously verified category use was 23.29; even the top of this estimate keeps total use below the 250 ceiling.

## Twee export fidelity refinement · December 2, 2026

One evidence-based judge-focused refinement loop on the verified `feat/twee3-roundtrip-export` branch. Kiro Web with Amazon Ergo inspected the category spec, the new exporter, its tests and the committed diff, then reproduced one real export-fidelity defect before changing code.

**Reproduced gap.** For Twee 3 and Twine 2 imports, `compatibility.sourceView` already holds the plain passage text that `fromPassages` consumed. The exporter cleaned that text again as if it were a raw Twine 1 tiddler. Any passage containing macro or HTML markup therefore failed the exact-placement comparison and fell back to the safe-but-lossy heuristic. With a repeated label, the fallback appended a duplicate link line: a Twee passage `<<if $x>>fire<<endif>> You see fire. [[fire->Next]]` exported as `... You see fire. fire` plus a separate `[[fire->Next]]` line instead of restoring the link at its original position.

**Exact change.** `panelmancer/twee.js` now chooses source text by compatibility schema: `twine1-static-review-v1` raw text is still cleaned like the importer; `story-preservation-review-v1` raw text is used directly because it is already plain. The link-placement and comparison logic is otherwise unchanged. No new dependency, feature surface, or UI change.

**Regression coverage.** `tests/panelmancer-twee-export.test.mjs` adds two tests: a Twee 3 macro passage with a repeated label and a Twine 2 macro/HTML passage with a repeated label. Both assert the link is restored inline exactly once, no duplicate link line is appended, and the story round-trips through `importTwee3` unchanged.

**Verification.** `npm test` passes 130/130 (128 previous + 2 new), `npm run build` succeeds, `node --check panelmancer/twee.js` passes, and the local smoke server returns 200 for `/panelmancer/` and `/panelmancer/twee.js` with the export button present. The reproduction now exports `<<if $x>>fire<<endif>> You see fire. [[fire->Next]]` in place.

**Commit.** Code fix `9a3f551` on `feat/twee3-roundtrip-export` (the docs entry is a separate commit on the same branch). No push, publish, deploy, submit, purchase, external model or new runtime dependency.

**Honest Kiro credit estimate.** This was one small, focused refinement rather than the earlier full feature pass. I estimate low single-digit bonus credits (roughly 1–4), but the account meter is not observable from this sandbox and lags, so this is an estimate, not actual burn. Previously verified category use was 23.29; even the top of this estimate leaves total use far below the 776.71 additional headroom under the 800 ceiling.

## Twee 3 round-trip export · December 2, 2026

Kiro Web with Amazon Ergo added the missing return path to the living Twine ecosystem: **Export Twee 3**. Panelmancer could already preserve a restoration (JSON, BagIt) and make it readable (offline HTML); it could not give the story back as editable source. The new `panelmancer/twee.js` writes StoryTitle, StoryData (deterministic IFID, Harlowe, opening passage), passage tags and metadata, literal links and a private `Twine.private` notes passage with provenance, source notes, repairs and compatibility limits. It is original code written against the public Twee 3 specification; no Twine runtime or parser code was copied and no network dependency was added.

Kiro's implementation choices:
- **Exact link restoration:** for unedited imports, the exporter cleans the retained raw source text the same way as the importer and puts `[[label->target]]` back at the original positions. Edited or ambiguous labels fall back to appended link lines rather than risking a wrong inline link. Nothing is dropped.
- **Honest round-trip:** unresolved routes keep their original target names so they remain visible in Twine; repaired routes export their working destination while the notes record the missing original; hotspot-only navigation becomes one ordinary link; the private notes passage is excluded when Panelmancer re-imports the file.
- **Fail closed:** duplicate or reserved passage names, line-breaking titles, whitespace tags, `::` body lines and link text containing Twee-unsafe characters are reported with exact messages instead of being silently rewritten.
- **Safety warning:** when a Twee/Twine 2 import preserved macro or variable text, the app warns before export because Twine may execute that text.
- **Offline and accessible:** the export button sits with the other exports, is available from Cmd/Ctrl+K, uses the existing status toast and responsive controls, and the new module is in the service-worker cache. No loading state was faked; export is synchronous and errors are shown in the toast.

Kiro also extended Twee/Twine 2 imports with `compatibility.sourceView` so the exact-placement path works for those formats, not only Twine 1.

Verification in this session: `npm test` passes 128/128 (12 new Twee export regressions), and `npm run build` succeeds. New round-trip tests cover Dead Soul (17 passages, 20 links), the Twee 3 and Twine 2 examples, the synthetic 200-passage/500-link fixture, repairs, unresolved routes, hotspot fallback, metacharacter escaping, IFID stability, fail-closed cases and UI/offline wiring. The helper `tests/helpers/twine1-fixture-document.mjs` is an inert Node-only tiddler reader; browser acceptance still uses the real HTML parser.

Limits: this is Twee source export, not a Twine runtime, macro restoration or proof of fidelity. Twee structural limits are reported rather than rewritten. No deployment, publication, submission, purchase or visibility change was made. Credit use: the account meter is not observable from this sandbox and the meter lags, so exact spend is not claimed; the category ceiling is 800 bonus credits and no paid plan, top-up or other model was used.

## Guided restoration release pass · December 2, 2026

Kiro Web with Amazon Ergo added *The Lighthouse Ledger*, an original Twine 1 practice sample with one intentional missing route. It implemented the preservation summary, the handoff to the owning passage and repair control, and the Read mode shortcut. The credited *Dead Soul* fixture stayed byte-identical. The first cloud run stalled during verification. Ergo recovered the existing edits in the same sandbox, ran `npm test` and `npm run build`, and pushed commit `a49fee5`. Kiro reported 115 passing tests and a successful build. [Kiro session](https://app.kiro.dev/session/f4480114-bd92-4ac8-97b0-71af189c8c71) · [Draft PR](https://github.com/kapasainitishreddy/panelmancer-kiroween/pull/1)

Codex independently verified the Windows build and browser flow. Its review added the practice regression, paired undo with the original source attachment, added the practice story to the offline cache, and made the repair record visible in the downloaded reader. The account-wide meter rose 33.78 bonus credits during the Panelmancer-only interval. Earlier overlapping usage cannot be assigned to individual projects.

Private draft for the submission's Kiro fields. Every row says what was used and what was not.

| Kiro feature | Used? | How it was used | Why it mattered / evidence |
|---|---|---|---|
| Kiro CLI | Yes | Local `kiro-cli chat` requests, read-only file access, for drafts and reviews | Drafts were checked and corrected before anything was kept; see the entry-specific rows |
| Kiro Web | Yes | Bounded sessions (Nov 17, 22, 28) for design, independent test run and defect review | Independent verification of the private branch; one session found no defects, one design draft needed corrections |
| Kiro IDE / Crew | No | None recorded, none claimed | n/a |
| Specs | Authored, not executed | `.kiro/specs/panelmancer/` has requirements, design and tasks written for this product | Preparation artifacts. No spec-to-code generation is claimed. |
| Steering | Configured | `.kiro/steering/product-quality.md` | Configuration, not execution evidence |
| Agent hook | Configured | `.kiro/hooks/verify-on-change.json` runs the Node tests after a file save | Configuration; no hook execution log exists |
| Custom agent | Configured | `.kiro/agents/kiroween-quality.json` | Configuration; no execution log |
| MCP / powers | No | Not used | n/a |
| Property-based testing | Product tests only | No generator-based property tests for this entry. | Product evidence, not a Kiro feature claim |

## Entry-specific use
Whole-token long-passage splitting was drafted by Kiro CLI. The draft failed to hard-split long plain text and its tests asserted wrongly, so the idea was kept and the implementation and tests were rewritten by the assistant. A Kiro Web read-only review (Nov 28) covered in-editor branch-choice repair and found no concrete defects.

A further Kiro CLI read-only review (Dec 1, one request, it hit the time limit but wrote its findings) asked for functional defects in import, Read mode and offline export. It returned claims that did not hold up: that Read-mode choice buttons do nothing (they work; recorded play-throughs follow choices through different passages), that the macro list names every passage (its own text says a later filter narrows it), and that the offline reader hides the touch hotspot for imported stories (that is the deliberate duplicate-suppression, the text branch buttons stay). No change was made from that review.

A second Dec 1 Kiro CLI request (read-only) drafted `tests/panelmancer-legacy-guards.test.mjs` (tests of `cleanPassageText` and the `importTwee3` input guards). First run: 11 passed, 1 failed. The failing test was Kiro's mistake (it expected 2 removed tags for a bold and an italic pair; opening and closing tags each count, so 4). The assistant corrected it and added one stricter text assertion. Assistant mutation checks then broke the code 8 ways: the corrected tests caught 6; one more (trailing space before a newline) was caught only by a test the assistant added (marked in the file); the last (byte-order-mark stripping) changes no behaviour because the header check already tolerates it, so it is not tested. Eleven tests are Kiro's, one is the assistant's, one assertion is the assistant's correction. No product code was changed.

A third Dec 1 Kiro CLI request (read-only) drafted the collapse of long source-compatibility warning lists in the preservation report (more than three notes fold into one counted details block). Kiro's CSS was written for a dark palette and did not fit the light app, so the assistant rewrote the style in `polish.css`, moved the logic into a named `warningsHtml` function in `app.js`, dropped "(show)" from the summary (it stayed after opening), and wrote `tests/panelmancer-warning-collapse.test.mjs` (4 tests, assistant work; a threshold mutation is caught). Checked in a real browser on the bundled 2013 story: 10 notes collapse closed and open on click. Kiro's part: the fold idea and the first template fragment. Assistant's part: the working style, function, tests and verification.

A fourth Dec 1 Kiro CLI request (read-only) audited the editing flow and claimed the Delete panel button gives no hint that undo exists, proposing a confirm dialog. That did not hold: deleting a panel shows a "Panel deleted" toast with an Undo button, and the assistant checked in a browser that Undo restores the panel (4 panels, 3 after delete, 4 after Undo). A confirm on top of working undo would add friction, so nothing was changed.

## Models and credits
Requests used Kiro CLI and Kiro Web. Credits came from the included hackathon bonus pool. No paid plan, top-up or upgrade was used. The account meter lags, so exact spend is not claimed.

## Limits
These are Kiro-assisted, assistant-corrected contributions, not Kiro authorship of any whole product. Judges decide whether Kiro use is sufficient. Only listed use is claimed.

## Source inspector and hostile-export check (assistant work)
- Assistant-written: per-panel "View source passage" (original name, recovered raw text as plain text, choices with missing targets marked, macro/dynamic limitation notes) and a reader note on passages with unexecuted logic. Tests: tests/panelmancer-source-view.test.mjs (3), tests/panelmancer-hostile-export.test.mjs (4).
- The hostile-input test found a real hole: the offline reader's chapter list put the raw panel id into an href (attribute breakout for stories over 12 panels). Fixed by escaping id and title; the test fails without the fix. No Kiro request was used for this step.

## Sources (assistant-opened, per Sai's request)
Twee 3 spec (IFTF), Extwee (MIT), RFC 8493 were opened and are listed in the README. No Kiro request used for this step. No research paper was found that this feature depends on, so none is cited.

## Reversible link repair and source hash (Kiro draft, assistant implementation)
- Assistant-written: `repairLink`, `restoreLink`, `repairedLinks` in model.js, the Repair link and Restore original controls in the source view, the repair list in the preservation report, and the SHA-256 of the imported text in useTwine.
- Kiro CLI drafted tests/panelmancer-link-repair.test.mjs (13 tests, read-only request). Assistant mutation checks: six deliberate breaks of model.js (no repair record, repairing a non-missing link, repairing to an unknown panel, keeping repair after restore, accepting any repair origin, loose hash pattern) each made at least one test fail.
- Browser check by the assistant: a Dead Soul copy with one added broken [[link]]. Repair retargeted it to Start and showed the original name; Restore original brought the missing marker back. The displayed hash equalled sha256sum of the file.
- Limit: the hash covers the imported text as read. It does not claim the import is faithful, only which file was read. Repairs are a reviewer's choice and are recorded, never silent.

## Unresolved-choices list (Dec 2, assistant work, no Kiro used)
Kiro was signed out. The assistant added a list of unresolved choices to the route map (each with an Open passage button; text built with DOM text, not innerHTML), plus tests/panelmancer-audit-issues.test.mjs (4 tests, one mutation check: removing the panel id from audit entries fails 2). Browser check: a Dead Soul copy with one added broken link shows it in the list, the map says "1 unresolved", Open passage selects the owning passage (that passage was already selected, so the selection step proves little).

## Windows EOL fixture guarantee and restoration flow regression tests (Dec 2, 2026)
**Problem:** Twine 1 historical fixture (Dead Soul 2013) SHA-256 test fails on Windows if git's `core.autocrlf` converts LF line endings to CRLF during checkout, changing the fixture bytes and invalidating the hash verification.

**Diagnosis:** File committed with LF (Unix) endings; on Windows with `core.autocrlf=true`, git converts LF to CRLF (1,563 bytes added), changing the SHA-256 hash from `ff2126a9...` to `4897318b...`, causing test failure.

**Fix:** Added `.gitattributes` with `panelmancer/assets/twine1-dead-soul.html binary` directive. The `binary` attribute preserves LF endings by preventing EOL conversion on Windows, ensuring fixture bytes remain byte-identical across platforms. Test verifies no CRLF present.

**Regression Coverage:** Added 11 targeted tests in `tests/twine1-restoration-flow.test.mjs`:
- **Audit workflow**: broken route detection, audit contract verification, unresolved choice guidance
- **Preservation lifecycle**: metadata persistence through JSON round-trip, source view linking, link repair record tracking
- **Graph rendering**: story graph visualization, node/edge structure, audit integration
- **Export**: static reader link verification, preservation report survival, schema versioning
- **Multi-platform**: EOL handling across Windows/Linux/Mac, passage cleanup with link preservation, progress guidance

**Coverage specifics:** 
- 10 audit/export/graph workflow tests: verify the real Twine 1 restoration → audit → repair → export flow contracts
- 1 platform-specific test: confirms `.gitattributes` enforces LF preservation, preventing future Windows failures
- Tests pass on both import-free contracts (using demo project) and fixture structure verification
- No DOM dependencies; all tests run in Node.js test runner

**Verification:** All 114 tests pass (103 original + 11 new restoration flow + 1 fixture structure). npm build succeeds. Reproduction confirmed on current checkout—no Windows simulation needed; `.gitattributes` is the platform-independent fix.
## Restoration summary modal with accessible counts and navigation (Dec 2, 2026)

**User-visible improvement:** After successful Twine 1 historical import (e.g., Dead Soul 2013 button click), a modal dialog appears showing real restoration counts and status before the editor regains focus.

**Features:**
- Displays preserved/restored counts: "17 of 17 passages", "20 of 20 links"
- Route status indicator: "Ready" or "X broken link(s)" (from real audit)
- Two buttons: "Review preservation report" (scrolls to full audit), "Continue editing" (closes dialog)
- Accessible labels describe completion state (e.g., "Story restored successfully with all routes valid")
- Keyboard focus: modal receives focus, Escape closes it; buttons restore editor focus appropriately

**Code changes:**
- `panelmancer/index.html`: Added `<dialog>` element with restoration summary container
- `panelmancer/app.js`: Added `showRestorationSummary()` function; updated `useTwine()` to show it on success
- `panelmancer/polish.css`: Added dialog styling (light theme, 300–420px width, smooth backdrop blur)
- `README.md`: Removed broken before-after.png image embed (file doesn't exist in standalone repo), retained verified Dead Soul import facts
- `tests/twine1-restoration-flow.test.mjs`: Added 1 focused test verifying summary contract (counts, status labels, accessibility)

**Failure paths preserved:**
- User cancels preflight confirmation → current project unchanged, no dialog shown
- Import file read error → toast message, current project unchanged
- DOM elements missing (dialog, stats div) → function returns early, no visual change
- Success → modal shows with real data from compatibility.preservation metadata

**Verification:** All 115 tests pass (103 original + 12 from restoration flow suite). npm build succeeds. Whitespace validated (git diff --check passes). No main branch, deployment, or visibility changes.

**Actual contribution:** Modal UI/UX, counts binding to real preservation data, accessible focus/announcement semantics, button navigation logic, test contract verification. Restoration summary concept and specification from follow-up request; implementation fully realized in this session.
