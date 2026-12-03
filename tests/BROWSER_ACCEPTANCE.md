# Local browser acceptance

The Kiro remote browser cannot reach this sandbox. These checks are therefore
provided as a plain Playwright script for a local Chromium run against the
exact committed checkout. They are not a substitute for physical-device or
assistive-technology testing.

## One-time setup

```sh
npm install --no-save playwright
npx playwright install chromium
```

## Run

Terminal 1, from the repository root:

```sh
npm start
```

Terminal 2:

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-workflows.browser.cjs
```

Optional environment:

- `PANELMANCER_BROWSER_HEADLESS=0` — watch the run.
- `PANELMANCER_BROWSER_TIMEOUT=30000` — per-action timeout in milliseconds.

The script exits 0 only after all three workflows pass:

1. **Restoration Proof** — imports the permitted *Dead Soul* fixture, checks
   17 preserved passages and 20 source links, then rehearses the practice
   repair and confirms the proof records the original missing target.
2. **Editorial boolean behavior** — authors a bounded rule, previews both
   paths in the editor, exports the offline reader, and toggles/follows both
   branches in the exported `file://` HTML. It also checks that the reader
   contains no `eval(` or `new Function(`.
3. **Portable archive** — exports two real `.tar` files, verifies preview metadata, checks Cancel and Escape leave live/recovery untouched, and selects the second archive while the first preview is open to prove the latest selection wins after validation. It then confirms explicit **Open archive** restores the chosen project and inert original source, and flips a byte in a copy to confirm atomic rejection.

No network beyond the local base URL is used. The script does not start a
server, deploy, publish, or submit anything.
## Route Rehearsal acceptance

The same setup runs the focused Route Rehearsal path:

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-route-rehearsal.browser.cjs
```

It verifies:

1. *Dead Soul* starts at `Start`, follows the recorded `Dead Souls` choice,
   and shows source, edited and Twee round-trip hops as `preserved` with no
   first-divergence card. Step-back and reset work from the keyboard, and the
   downloaded JSON records the story and preserved hop.
2. *The Lighthouse Ledger* practice starts at `Ledger`, follows `Follow the
   missing page`, and shows the route going dark at `missing: Margin`. After
   the real editor repair to **Harbor**, the same rehearsal shows an `edited`
   hop, the original source hop still reads `missing: Margin`, the edited and
   round-trip hops read `Harbor`, and the first-divergence card names the
   exact choice. The downloaded JSON records `reason: "repaired"` and all
   three targets.

The rehearsal is a static comparison, not emulation: it never executes
imported macros/HTML and never repairs a route automatically.
## First-run sample choice acceptance (390x844)

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-first-run.browser.cjs
```

Confirms both sample buttons fit the first 390x844 screen with no horizontal
overflow and that Restoration proof stays hidden for the default project. By
keyboard it starts *Dead Soul* (existing consent prompt, 17/17 passages and
20/20 links), checks focus lands on **Open Restoration proof**, then in the
proof dialog with the curated CC BY 3.0 credit and Route Rehearsal. It then
starts Ariadne (consent naming the recovery slot, 6/6 passages, 4/4 supported
links, one separate source gap), checks focus moves through **Find the missing
passage** to the unresolved route, verifies the live project still points to
`missing:Margin`, performs the user repair to Index, and compares both endings.

## Beta reset no-op acceptance (390x844)

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-beta-reset.browser.cjs
```

This regression edits the title, chooses **Restore demo** twice, and asserts
the second reset is a true no-op: live and recovery localStorage bytes are
unchanged and no undo entry appears. After reload, **Recover previous project**
restores the edited draft. It then makes a genuine edit, replaces again, and
confirms that edit is recoverable. This guards the one-slot recovery contract
against a repeated demo reset overwriting the only prior draft.
## Ending route comparison (390x844)

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-ending-routes.browser.cjs
```

This imports an original synthetic two-ending Twee story at 390px, opens the
Story map, and compares **Dawn End** with **Dusk End** using the keyboard. It
verifies the last shared passage (`Common`), the two authored split choices,
both full paths, and the unavailable `Lost` ending. It also snapshots
localStorage before and after comparison to prove that changing selections
never writes editor state, then reloads to confirm the draft survives.
## Reader postcard round-trip

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-postcard.browser.cjs
```

This exports the offline reader, opens the local `file://` HTML, writes a
private note on a selected passage, and downloads the JSON postcard. It
verifies the embedded fingerprint, passage id and note, no external requests,
no reader localStorage use and no auto-download. Back in the studio it imports
the postcard, checks the exact live passage and note, jumps through the
existing selection path, and confirms draft/recovery storage is unchanged.
It then checks stale-edition and malformed-file errors with no storage writes.
## Ariadne’s Missing Thread

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-ariadne-thread.browser.cjs
```

This loads the original sample and confirms the summary reads 6 of 6 passages,
4 of 4 supported static links, and one separate source gap. It shows that Roof
is unavailable before repair. It repairs the preserved `Follow the loose thread`
route to `Index`, verifies both split choices and paths, checks the source view
still contains `[[Follow the loose thread->Margin]]`, then exports the offline
reader and confirms the postcard dialog is available.
## Release audit

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-release-audit.browser.cjs
```

This opens Restoration Proof on *Dead Soul* and checks the release audit reads
20 preserved links, 4 macro-not-executed passages and 0 round-trip changes. It
downloads the CSV and checks the fixed header, CRLF records, 24 data rows and the
source SHA-256 and schema on every row, and confirms `kiroween.panelmancer.v2`
is unchanged. On Ariadne it checks 4 preserved and 1 source gap, repairs
`Follow the loose thread` to `Index`, confirms the source view still holds
`Margin`, then checks 1 repaired row (`missing:Margin → Index`), `Index` and
`Roof` newly reachable, the matching CSV row, **Rehearse** starting at Stacks,
and **Open passage** selecting Stacks in the editor.
## App worker upgrade (two open tabs)

```sh
node tests/panelmancer-worker-upgrade.browser.cjs
```

This script starts its own local server (no `PANELMANCER_BASE_URL`) and reads
the exact deployed worker with `git show 90d44f5:service-worker.js`, so `git`
must be on PATH. It saves a draft and a recovery slot under the deployed worker
in two tabs, then serves the current release with `panelmancer/audit.js`
failing: the new worker becomes redundant and the old document still loads,
also offline. With every file available, the new worker activates while both
tabs stay open and unreloaded; the next reload in each tab shows the new
document, the draft and recovery slot are byte-identical, the cache holds
exactly the public allowlist, and a fresh offline tab opens the new release.
A follow-up release then checks the in-page update notice in both tabs.
## Restoration workbench (390x844 and desktop)

```sh
PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-workbench.browser.cjs
```

This exercises the focused **Inspect → Repair → Verify** loop in the editor:

1. A default editor project has a clear no-source empty state and no fake repair
   rows; the full editor remains usable.
2. On *Ariadne’s Missing Thread* at 390px, the keyboard opens the one supported
   source-gap row, shows passage, original destination, choice, replacement and
   labeled before/after, and confirms selecting a destination writes nothing.
   **Apply repair** saves through the existing repair command, recomputes
   reachability and the release audit, and opens the resulting passage with
   `[[Follow the loose thread->Margin]]` still in the source view. Undo restores
   the exact prior project. The audit CSV and Twee 3 source are downloaded, the
   repair survives reload and is verified again, and re-importing the exported
   Twee reaches `Index` with zero broken or unreachable passages.
3. Empty Apply shows a field-level error. Deleting the chosen destination resets
   the stale selection with a field message; a fresh valid choice can then be
   applied. At 1280px the historical *Dead Soul* sample keeps its CC BY 3.0
   attribution, names four macro-not-executed scope rows, shows the complete
   no-actionable-links state, and verifies 20 preserved literal links with a
   matching Twee round trip. Existing sample, export and proof controls remain.

The script also checks the visible keyboard focus handoff and mobile layout;
it does not replace physical-device or assistive-technology testing.
