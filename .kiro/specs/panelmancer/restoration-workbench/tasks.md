# Tasks — Restoration workbench (actual result)

- [x] Add pure source-gap/destination/status selectors and the Inspect → Repair → Verify workbench in the editor.
- [x] Wire Apply/undo/restore to the existing repair command; keep source provenance and original source bytes.
- [x] Add immediate reachability/release-audit verification, CSV/Twee downloads, Open passage, empty/complete/stale states and responsive accessible styling.
- [x] Add focused unit/wiring regressions and a 390px/desktop browser acceptance; run existing browser smoke and the two-tab worker upgrade.
- [x] Record the actual change and observed results here, in `docs/KIRO_USAGE.md`, README and `tests/BROWSER_ACCEPTANCE.md`.

Observed local Chromium evidence (not a physical-device or AT claim):

- Ariadne: one source gap (`Stacks` / `Follow the loose thread` / `Margin`); no write before Apply; Apply to `Index` gives 0 broken, 0 unreachable, 1 repaired, round-trip match and `Index, Roof` newly reachable; undo restores `missing:Margin`; source view still holds `[[Follow the loose thread->Margin]]`.
- Downloaded CSV row keeps `missing:Margin,Index,Index,match,newly-reachable,verified-static,Margin`; Twee export contains `[[Follow the loose thread->Index]]`; reload keeps the repair; Twee re-import has zero broken/unreachable passages.
- Empty/no-provenance state has no fake rows. Empty Apply shows a field error; deleting the selected destination resets it with a message. *Dead Soul* at 1280px keeps CC BY attribution, names four macro-scope passages and verifies 20 preserved links with round-trip match.
- Existing browser suites and the two-tab worker upgrade passed against this build.