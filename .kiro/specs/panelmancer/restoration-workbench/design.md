# Design — Restoration workbench

## Reuse
`panelmancer/workbench.js` is a pure selector module over `compatibility.sourceGraph`, `compatibility.sourceView`, `auditProject`, `repairedLinks` and the postcard text/route fingerprint. It owns no storage, parser or mutation. `app.js` renders the workbench and calls the existing `repairLink`, `restoreLink`, `remember` undo history, `persist`, `reimportProject`, `buildReleaseAudit`, `releaseAuditCsv`, `exportTwee3` and `showRestorationProof`.

## Flow
- **Inspect** shows format, provenance, source passage/literal-link counts and unverified macro/dynamic scope with exact limitations.
- **Repair** shows only unresolved imported literal `missing:` rows that map back to a source passage. The inline form uses a native select of still-existing imported destinations; its draft is session state only. Apply validates again, then repairs and immediately verifies. Repaired rows show before/after, **Restore original** and **Open passage**.
- **Verify** recomputes reachability and the three-graph release audit, including the Twee round-trip, and exposes CSV/Twee downloads plus the resulting passage. The primary action follows the state: import, repair, review other route issues, verify, or download the audit.
- A verification signature covers the postcard text/route fingerprint and a fingerprint of the source graph, so a changed story returns to "run Verify" rather than claiming a stale pass.

## Safety and accessibility
No project/storage write occurs before Apply. `validateRepair` rejects stale rows/destinations; the UI resets the select and shows a field-level `role="alert"` message. Scope rows never execute. Existing `.audit`/`.btn`/`.pill` styling, visible `:focus-visible`, 44px targets and single-column mobile wrapping are reused. Cache `panelmancer-20261203-restoration-workbench-v1` includes the new module.