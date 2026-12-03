# Design — Interactive comic revival studio

## Category proof
Convert legacy text card-stacks into mobile-first comics with linked panels and offline publishing

## Technical approach
Validate imported `::` card stacks, clickable navigation, standalone offline HTML, local storage, keyboard hotspots, security, inclusive creator UI.

## Restoration proof, editorial behavior and portable archive
- **Proof:** `compatibility.sourceGraph` stores a compact source snapshot (passage names, text fingerprints and exact link targets) at import. `proof.js` compares it with the current project and a fresh `exportTwee3` → `importTwee3` round-trip. It is evidence about the supported static graph, not runtime equivalence.
- **Behavior:** `behaviorRules` are bounded data (32 per project, 4 per panel, one boolean flag, two paths). `model.js` validates them and the offline reader interprets them with plain conditionals and `textContent`. No `eval`, `Function` constructor, imported scripts or source macro execution is used.
- **Archive:** `archive.js` writes a USTAR package using the existing BagIt 1.0 layout from RFC 8493, plus an integrity report. Import parses, path-checks, verifies BagIt manifests and verifies every payload checksum before returning data. The app assigns state only after the entire archive validates, so corruption is atomic. The editor then shows an in-app preview with real title, passage/payload counts and inert-source inclusion; only explicit **Open archive** calls `replaceProject`, while Cancel, Escape, invalid and overlapping selections leave live and recovery untouched. Persistence failures show an inline warning and no success.

## Standards and references
RFC 8493 informs the bag layout and Payload-Oxum/manifests. PREMIS informs the provenance vocabulary only; the archive does not claim full PREMIS conformance or digital signatures. The Twee 3 specification informs the round-trip serializer. Extwee 2.4.3 (MIT) remains the only vendored parser. No ZIP library or new runtime dependency is used.

## Route Rehearsal
`rehearsal.js` consumes the proof contract's source snapshot and the existing `exportTwee3` → `importTwee3` round-trip. A rehearsal stores three cursors (source, restored, re-imported) and advances through source choices by index, so duplicate labels remain distinct. Each hop records exact source/edited/round-trip targets and an explicit status. The first divergence is derived from those hops, not inferred. Path length is capped at 50 and reset/step-back are native buttons. The download is deterministic JSON with story/source hash, cursors, hops and statuses.

Kaltman et al.'s CLIR overview of emulation is design input only: it distinguishes preserving original behavior through emulation from access-oriented approaches. Route Rehearsal is explicitly the latter—a static comparison of recorded choices—and claims no emulation or standards compliance. The "Faxi" restoration-to-use outcome is a presentation reference only; no code or text is reused.

## User flow
1. Open without credentials.
2. Use a sample scenario to exercise the defining capability.
3. Change an input and observe a meaningful state transition.
4. Recover or undo where supported, then export a tangible result.

## Non-functional requirements
Accessible HTML controls, responsive layout, readable contrast, keyboard functionality, reduced-motion friendliness, deterministic test coverage, validation of user-imported data and no external paid services.

## MVP boundary
No undeclared AI generation, native Flash conversion or camera-based tracking. Shipping functionality is listed in the README.
## Durable project recovery
`recovery.js` owns one localStorage slot (`kiroween.panelmancer.recovery.v1`) containing only a validated editable project, reason, timestamp and a source-attached boolean. `snapshotBeforeReplacement` validates the incoming project first, then the current draft, then writes the slot; failures abort replacement before live state changes. The app captures the exact prior slot bytes before replacement and restores them if the live save fails, including restoring a previously missing slot by removing the key. Rollback failures are reported explicitly. The app routes demo, sample, JSON, legacy, Twee/Twine 2 and archive replacements through the same helper. Recovery is a confirmed swap: the current draft moves into the slot and the snapshot returns. Raw archival source bytes are never written; the UI says when a source must be reattached. Quota or live-save failures leave the existing draft in place and give export guidance instead of a success message. Ordinary autosave and in-memory undo are unchanged.
## Ending route comparison
`endings.js` reuses `panelEdges`, the same authored-link/hotspot definition used by `auditProject` and `storyGraph`. It computes deterministic breadth-first shortest paths from the opening with visited-node cycle protection, identifies endings as passages with no authored edges, and reports the longest shared path prefix plus the exact split choices. The Story map hosts a compact read-only comparison; selections never call persistence or mutate the project. Unreachable endings, same-ending, one-ending and empty states are explicit. Editorial behavior rules and imported macros are out of scope and labeled as such.
## Reader postcards
`postcard.js` defines a versioned deterministic fingerprint over a documented text-and-route projection: story title plus each panel's id, title, text, link label/target pairs and optional hotspot label/target. Images, effects, notes, metadata and behavior rules are excluded. The fingerprint is a non-cryptographic change detector, not an authenticity claim. `buildStandaloneHtml` computes it before image inlining and embeds schema/version/key in the reader. The reader uses a per-passage action and one accessible dialog to write a note of at most 500 nonblank plain-text characters and explicitly download a JSON postcard. It uses no storage, network, tracking or auto-download. The author-side disclosure imports at most 16 KB through the File API, validates schema/version/note/fingerprint, shows the exact live passage only on a match, and offers a direct jump through the existing selection path. Stale or malformed cards never call persistence or recovery.
## Ariadne’s Missing Thread
`panelmancer/assets/twine1-ariadne-thread.html` is an original six-passage Twine 1 sample. It uses the existing importer, source view, repair model, route map, ending comparison and offline/postcard pipeline; it is not a separate demo state. The only broken route is `[[Follow the loose thread->Margin]]`. Before repair, `Dawn` is reachable and `Roof` is an unreachable intended ending; repairing to the named `Index` passage opens `Roof` while `repair.from` and the source view preserve `missing:Margin`. The opt-in button confirms before replacing the current project and records provenance/attribution in source notes. Plot inspiration is Plutarch, *Theseus* 19, with no copied translation. Faxi and GitHub Game Off's *Trail of Secrets* are presentation references only; no code, text or assets are reused.

## First-run sample choice
A `first-run` section under the hero heading holds two native buttons. `#firstRunRestore` and `#firstRunAriadne` call `.click()` on the existing `#twineHistorical` and `#twineAriadne` controls, so there is one implementation of each workflow, including its consent prompt and recovery-slot replacement. After import, `showRestorationSummary` focuses the first visible next step: the new `#restorationRouteBtn` (shown only when `auditProject` reports a broken route; it opens the route map and focuses the first unresolved choice) or `#restorationProofBtn`. The theme line frames the work as following an archivist’s thread to a real result. No repair is applied by this path; the user still chooses the repair target.
