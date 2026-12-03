# Requirements — Interactive comic revival studio

Category: **Resurrection**
Audience: comic creators and archivists.

Goal: Convert legacy text card-stacks into mobile-first comics with linked panels and offline publishing.

- **R1.** When a creator imports a :: card-stack text file, the app creates 1–24 editable, linked comic panels without claiming native SWF conversion.
- **R2.** When a creator changes a panel or hotspot, the app saves it locally and updates the reading preview.
- **R3.** When an artist inserts a sourced creature template, the app uses new explanatory writing, not unlicensed modern art.
- **R4.** When the creator exports offline HTML, the output has all selected images embedded and linked interactive choices.
- **R5.** When a user loads a malformed file or disallowed image, the app shows a visible error and preserves the existing project.
- **R6.** Restoration Proof compares the imported source snapshot, the current restored graph and a fresh Twee 3 re-import passage by passage and edge by edge. It traces preserved, edited, unresolved, added and missing states with exact link targets, source attribution and a round-trip check, without mutating the source or the project.
- **R7.** Authors can add bounded editorial boolean rules (one flag, two authored paths) to a passage, preview both paths, and test them in the exported offline HTML runtime. Rules are marked editorial, original markup stays inert, and no eval, script import or arbitrary code is permitted. Invalid rules fail closed.
- **R12.** Reader postcards let a reader attach a bounded private note to an exact passage in the exported offline HTML and deliberately download a small JSON file. The card is stamped with a deterministic versioned text-and-route fingerprint. The author workspace imports it with a strict size limit and shows the note only when the live project matches; stale or malformed cards never write draft/recovery state. No tracking, browser feedback storage, external calls or auto-download.

Original work only. Public-source research must be attributed. Documentation should distinguish shipped implementation from planned Kiro work.
