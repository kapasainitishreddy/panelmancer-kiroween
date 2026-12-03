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
- **R13.** Ariadne’s Missing Thread is an original opt-in Twine 1 sample: one intentional missing destination (`Margin`), a real fork, and two endings. One route completes before repair; repairing the preserved route label to `Index` reaches the second. It uses the existing importer, repair, route map, ending comparison and offline/postcard export. It never replaces a draft without confirmation and never alters the source fixture.
- **R14.** The first screen offers a two-item sample choice under the heading: restore the credited 2013 *Dead Soul* story, or repair Ariadne’s missing passage. Each is a native keyboard-operable button that starts the existing sample workflow (same consent prompt, recovery slot and importer), fits at 390px, and moves focus to the next real step: the Restoration proof for a complete restoration, or the missing route when one exists. Nothing is repaired automatically.

Original work only. Public-source research must be attributed. Documentation should distinguish shipped implementation from planned Kiro work.
