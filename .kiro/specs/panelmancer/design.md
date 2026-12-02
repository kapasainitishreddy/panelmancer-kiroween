# Design — Interactive comic revival studio

## Category proof
Convert legacy text card-stacks into mobile-first comics with linked panels and offline publishing

## Technical approach
Validate imported `::` card stacks, clickable navigation, standalone offline HTML, local storage, keyboard hotspots, security, inclusive creator UI.

## Restoration proof, editorial behavior and portable archive
- **Proof:** `compatibility.sourceGraph` stores a compact source snapshot (passage names, text fingerprints and exact link targets) at import. `proof.js` compares it with the current project and a fresh `exportTwee3` → `importTwee3` round-trip. It is evidence about the supported static graph, not runtime equivalence.
- **Behavior:** `behaviorRules` are bounded data (32 per project, 4 per panel, one boolean flag, two paths). `model.js` validates them and the offline reader interprets them with plain conditionals and `textContent`. No `eval`, `Function` constructor, imported scripts or source macro execution is used.
- **Archive:** `archive.js` writes a USTAR package using the existing BagIt 1.0 layout from RFC 8493, plus an integrity report. Import parses, path-checks, verifies BagIt manifests and verifies every payload checksum before returning data. The app assigns state only after the entire archive validates, so corruption is atomic.

## Standards and references
RFC 8493 informs the bag layout and Payload-Oxum/manifests. PREMIS informs the provenance vocabulary only; the archive does not claim full PREMIS conformance or digital signatures. The Twee 3 specification informs the round-trip serializer. Extwee 2.4.3 (MIT) remains the only vendored parser. No ZIP library or new runtime dependency is used.

## Route Rehearsal
`rehearsal.js` consumes the proof contract's source snapshot and the existing `exportTwee3` → `importTwee3` round-trip. A rehearsal stores three cursors (source, restored, re-imported) and advances through source choices by index, so duplicate labels remain distinct. Each hop records exact source/edited/round-trip targets and an explicit status. The first divergence is derived from those hops, not inferred. Path length is capped at 50 and reset/step-back are native buttons. The download is deterministic JSON with story/source hash, cursors, hops and statuses.

David Rosenthal's CLIR overview of emulation is design input only: it distinguishes preserving original behavior through emulation from access-oriented approaches. Route Rehearsal is explicitly the latter—a static comparison of recorded choices—and claims no emulation or standards compliance. The "Faxi" restoration-to-use outcome is a presentation reference only; no code or text is reused.

## User flow
1. Open without credentials.
2. Use a sample scenario to exercise the defining capability.
3. Change an input and observe a meaningful state transition.
4. Recover or undo where supported, then export a tangible result.

## Non-functional requirements
Accessible HTML controls, responsive layout, readable contrast, keyboard functionality, reduced-motion friendliness, deterministic test coverage, validation of user-imported data and no external paid services.

## MVP boundary
No undeclared AI generation, native Flash conversion or camera-based tracking. Shipping functionality is listed in the README.
