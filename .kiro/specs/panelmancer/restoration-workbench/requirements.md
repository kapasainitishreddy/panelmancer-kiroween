# Requirements — Restoration workbench final pass

Category: **Resurrection**. Scope: the existing Panelmancer editor/audit, not a new product or parser.

- **RW1.** From the editor/audit, present a short **Inspect → Repair → Verify** progression with a primary next action and a computed status derived from the authoritative source graph, current graph and audit.
- **RW2.** In supported unresolved imported literal-link rows, expose an explicit **Repair** action with a native destination control limited to currently valid imported passages. Identify the from-passage, original destination, choice label when available and replacement destination, with clearly labeled before/after. Only **Apply repair** saves; Cancel/selection writes nothing.
- **RW3.** Reuse the existing `repairLink`/`restoreLink` command, undo history, source snapshot, release audit, CSV and Twee 3 export. Keep original provenance and the original source view; never execute macro/dynamic scope. Surface those rows' exact limitation in Inspect.
- **RW4.** After Apply, immediately recompute reachability and the release audit, allow undo/restore, download the audit or editable source export, and open the resulting passage. Preserve attribution, classic sample, Ariadne, full editor, keyboard operation, layouts and persistence across reload.
- **RW5.** Provide clear empty/complete states for projects without a source snapshot and audits with no actionable links. Invalid or stale selections show a field-level message or reset. WCAG 2.2 focus, target size and error identification apply; mobile stacks at about 390px.
- **Out of scope.** Macro execution, a second parser, automatic repair, new dependencies, deployment, upload or any network service.