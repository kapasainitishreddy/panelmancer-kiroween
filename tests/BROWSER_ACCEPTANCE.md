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
3. **Portable archive** — exports a `.tar`, reopens it in a fresh browser
   context, verifies the restored project and inert original source, then
   flips a byte in a copy and confirms the import fails while the current
   project remains unchanged.

No network beyond the local base URL is used. The script does not start a
server, deploy, publish, or submit anything.