# Rebirth feature handoff — not a Kiro execution record

User-approved direction: turn old novels, archival writing and research into great visual/comic experiences. The baseline lives in `panelmancer/rebirth/`; historical Twine restoration remains in its parent directory.

Acceptance requirements: preserve source blocks and exact references; distinguish quotations from adaptations; invalidate review after editing; block reader publishing until rights and review are confirmed; disclose skipped source content; show actual PDF page provenance only; never invent scientific findings; export inspectable self-contained readers. Run `npm test` before and after changes.

Completed outside Kiro: three modes, review/edit/export, vector templates, local saves, import validation, optional PDF adapter and limited browser checks. 44 logic tests and 15 adapted in-memory browser checks pass. Actual PDF/CDN and real-origin browser testing remain open.

Next substantive Kiro work: vendor and test PDF.js against permitted real PDFs; add a permitted historic Twine sample; improve chapter selection without source loss; run real-device accessibility and publishing tests. Capture real specs, commands, changes and results. Do not backfill fictitious agent usage, screenshots or sessions. No GitHub Actions.
