# Panelmancer
**Kiroween 2026 · Resurrection · Independent product**

> **Stories you can touch again.** Revive old Twine 1 story files that modern phones render badly, check what carried over, and export an offline touch reader. Made for interactive-fiction authors and archivists.

## What problem does it solve?
Classic interactive-story files can be difficult to use on modern mobile devices. Old books and academic documents are also hard to explore visually. Panelmancer gives writers, educators and archivists a modern, editable presentation **without erasing the original source**.

**The category connection is technological, not just thematic:** the **Legacy Studio** imports a bounded, documented subset of old *Twine 1* HTML and `::` card-stack scripts, preserves static branches, audits links and exports a working modern interactive reader. **Rebirth Studio** extends the concept to evidence-linked storyboards for printed source material. Old books alone are not obsolete technology; organizer approval of this category interpretation is not yet confirmed.

## Before and after (real file, real phone width)
![Dead Soul (2013) at 390 px: the original page, then Panelmancer's import and live reader](docs/before-after.png)

Left: the unchanged story page of *Dead Soul* (2013) by Ms. Tea, opened at phone width. The story is licensed CC BY 3.0 (see ATTRIBUTION.md; one third-party contact email was removed from a template comment). Middle and right: the same file imported into Panelmancer, with 17 passages as panels, the link audit and a touch reader. The reader art is Panelmancer's own generated placeholder scenery, not from the story. Six passages contain macros that are not restored, and the import asks for consent before it replaces your project.

## What is claimed, and the evidence
| Claim | Evidence | Limit |
|---|---|---|
| Revives old Twine 1 HTML and `::` card stacks | tests/twine1-historical (fixtures), twine1-dead-soul, twine1-scale (import runs) | Static links only; no macros, variables or scripts |
| Audits links and reports what will not carry over | tests/panelmancer-links, long-passages, hardening | Heuristic warning, not proof of fidelity |
| Exports an offline reader and a BagIt archive | tests/preservation (reader), test_panelmancer.mjs (BagIt), preservation_browser.py | The original file should be kept and compared |
| Returns the restored story to editable Twee 3 source | tests/panelmancer-twee-export.test.mjs (round-trips Dead Soul, Twee 3, Twine 2 and the 200-passage fixture) | Structural Twee limits are reported, never silently rewritten; macros preserved as text may become active in Twine |
| Extends to source-linked storyboards for books | `rebirth/`, tests/rebirth | Secondary feature; old books alone are not obsolete technology |

## Restoration-first workflow

**Start here.** The top of `/panelmancer/` offers two samples. **Restore Dead Soul (2013)** is for educators and preservation users: a credited CC BY 3.0 Twine 1 story restored as a static copy with a restoration proof. **Repair Ariadne’s missing passage** is for Twine authors: an original story with one broken route you repair yourself before comparing both endings. Both ask before replacing your project, keep your draft in the recovery slot, and move focus to the next real step. Nothing is repaired automatically.

**Judge walkthrough.** Restore *Dead Soul* with **Restore Dead Soul (2013)** or **Try a real 2013 story**, then review its 17 of 17 passages and 20 of 20 supported links. Use **Practice a broken route (new sample)** for *The Lighthouse Ledger*, an original story with one deliberately unavailable passage. Open its issue, link the choice to **Harbor**, follow the result in **Read mode**, and open the downloaded HTML. The report and reader record the original destination and the repair.

1. Open `/panelmancer/` and try the historical-format example, or import an unobfuscated Twine 1 HTML file you have permission to adapt.
2. Review the compatibility preflight. Detected macros, scripts, media, styling and dynamic-link markers require consent before a static copy replaces your current project. Cancel leaves it unchanged.
3. Inspect the preservation report, then repair flagged routes in the editor: each panel lists its restored branch choices, unresolved targets are marked and can be retargeted, relabeled, added or removed, and the report and route map update as you edit. Download the JSON audit alongside your source file. The **Route map** button draws the branching story graph: one row per step from the opening, unresolved routes as dashed red links and boxes, unreachable panels dimmed, endings marked; selecting a box opens that panel in the editor.
4. Export an offline reader. Compatibility limits stay with browser saves, JSON backups and the reader. Choose **Export Twee 3** to download editable Twee 3 source (passages, tags, metadata, links and the opening passage) that opens in Twine, so the restored story can keep living outside Panelmancer. The export keeps unresolved routes visible, records reviewer repairs and source notes in a private notes passage, and warns before macro text that Panelmancer did not run could become active in Twine.

The scanner is a heuristic warning system, not a proof of fidelity. Static links are the supported subset; conditions, variables, scripts, original media and original styling are not restored. Preserve and compare the original file. A clean scan does not certify the whole original runtime.

Existing Twine converters such as [Twiddle](https://klembot.github.io/twiddle/) already handle format migration. Panelmancer's intended value is a reviewed, source-aware touch-reader adaptation, not a claim to have invented Twine conversion. That value still needs user validation.

## Secondary book studio walkthrough
1. Open `/panelmancer/rebirth/` and choose one of the three curated examples: *Frankenstein*, a historical letter or Hooke's *Micrographia*.
2. Inspect a generated storyboard panel; click **Trace to original** to compare the caption with the exact source excerpt.
3. Edit a caption. It becomes an explicitly labeled editorial adaptation and must be reviewed again.
4. Approve the panels, confirm rights and **Publish reader** to download a standalone, offline HTML comic.
5. Visit `/panelmancer/` to import a historical-format Twine 1 example and compare the original passages with the modern touch reader.

### Ariadne’s Missing Thread
An original, runnable Twine 1 sample for the restoration workflow: [twine1-ariadne-thread.html](assets/twine1-ariadne-thread.html). Ariadne is a night-shift archivist; the Minotaur is a customer at **Lost & Found, Floor ∞**. The thread is a literal link.

1. Choose **Restore Ariadne’s thread** and confirm the replacement. Your current draft goes to the recovery slot first.
2. Goal: find the broken `Follow the loose thread` route to the missing `Margin`, repair it to the named `Index` passage, and compare the **Dawn** and **Roof** endings in the route map.
3. Before repair, Dawn is reachable and Roof is unavailable. After repair, both paths are explicit and the source view still preserves `[[Follow the loose thread->Margin]]`.
4. Publish the offline HTML. The reader can write a private postcard note on any passage and download it for the author.

The plot is original and inspired by the ancient account of Ariadne and the Labyrinth (Plutarch, *Theseus* 19); no translation is copied. Illustrations are existing Panelmancer assets. The historical *Dead Soul* and *Lighthouse Ledger* examples remain available.

## Review workflows: proof, behavior, portable archive

### Restoration Proof
1. Choose **Try a real 2013 story** and accept the static-copy review. The permitted *Dead Soul* fixture keeps its bytes and credit; nothing in the proof edits the source.
2. Choose **Restoration proof**. The dialog compares the import-time source snapshot, your current restored graph, and a fresh Twee 3 re-import. It shows preserved/edited/unresolved/added/missing passages, exact link targets, round-trip changes, source format, SHA-256 and source notes.
3. Use **Practice a broken route (new sample)**, open the proof to see the unresolved `Margin` route, repair it to **Harbor**, then reopen the proof. The route is now an editorial edit and the original missing target remains visible.

### Route Rehearsal
1. In **Restoration proof**, choose **Start passage** and **Start rehearsal**. The lighthouse-shift framing is only context: the rehearsal itself is a static comparison of recorded choices.
2. Click the actual recorded choices. Each hop shows the source, edited and Twee round-trip targets, with duplicate choices kept in recorded order. The first divergence card names the exact choice; a broken route is shown as going dark, never auto-repaired.
3. Use **Step back** and **Reset** (native keyboard-operable buttons), then **Download rehearsal** for a deterministic JSON record of story/source hash (when available), cursors, hops and statuses. Path length is capped at 50 hops.
4. On *Dead Soul*, a supported route stays equivalent. On the practice story, `Follow the missing page` shows `missing: Margin`; after the real editor repair, the same rehearsal shows the edited and round-trip hops at **Harbor** while the source hop remains `missing: Margin`.

### Reader postcards
1. In the exported offline HTML, choose **Note on this passage** on any panel, write up to 500 plain-text characters, then **Download postcard**. Nothing is saved or sent; send the JSON file to the author yourself.
2. In the studio, open **Route map → Review reader postcard** and choose the JSON file (16 KB limit). A matching fingerprint shows the note and an **Open passage** jump. Stale editions and malformed files are rejected without draft or recovery writes.
3. The versioned fingerprint covers story title plus each panel's id, title, text, link label/target pairs and optional hotspot label/target. Images, effects, notes, metadata and behavior rules are excluded. It is a deterministic non-cryptographic change detector, not a security or authenticity claim.

### Compare ending routes
1. Open **Route map**, then use **Compare ending routes**. Pick two endings to see the last shared passage, the exact authored choices where the routes split, and both shortest explicit paths from the opening.
2. Paths use valid static choices and hotspots, are deterministic and cycle-safe, and show real passage titles and choice labels. Unreachable endings are marked; one-ending and empty stories explain what is needed.
3. The comparison is read-only. Changing selections never writes editor state or storage, and editorial conditional rules and imported macros are explicitly out of scope.

### Editorial boolean behavior
1. Open **Editorial behavior rules** in the panel editor and choose **Add boolean rule**.
2. Give the rule a flag name, a label, and true/false path text. Optionally choose a destination for either path. Rules are bounded (4 per panel, 32 per project) and marked editorial; source macros and scripts remain inert.
3. Toggle the preview flag to test both paths in the editor. Export **Publish offline HTML**: the reader includes a declarative runtime with both branches and flag toggles. It uses no `eval`, `Function` constructor, imported scripts or original macro execution.

### Portable archive
1. Choose **Export portable archive**. If the original source is attached, confirm that you have permission to include it; otherwise the archive records that it was not included.
2. The `.tar` package contains the inert original source (when permitted), offline reader, editable project JSON, Twee source, credits, provenance and a SHA-256 integrity report in a BagIt 1.0-style layout.
3. In a fresh browser session, choose **Import portable archive**. After integrity verification, an in-app preview shows the real title, passage and payload counts, and whether the inert original source is included. **Open archive** applies it; **Cancel** or Escape leaves the live project and recovery slot untouched. The app verifies paths, BagIt manifests and every payload checksum before replacing any state. A deliberately corrupted archive is rejected with the current project unchanged.

Local browser acceptance for all three workflows is documented in `tests/BROWSER_ACCEPTANCE.md` and run with `node tests/panelmancer-workflows.browser.cjs` against a local server. It is intended for Codex/local Chromium because the Kiro remote browser cannot reach this sandbox. No cloud browser result is claimed here.

### Same-browser project recovery
1. Rename or edit a project, then choose **Restore demo** or import another source. Panelmancer first writes a validated recovery copy of the current editable project.
2. If a valid recovery copy exists, **Recover previous project** appears. Confirm to swap: the current draft moves into the recovery slot and the previous project returns. Repeat to switch back.
3. The slot stores editable project JSON only, never the separately imported raw archival source. If a source was attached, the confirmation and result say it must be reattached for archive exports.
4. If storage is full or unavailable, replacement/recovery stops, the existing draft stays in place, and the message recommends exporting JSON or a portable archive. If a live save fails after the slot was updated, the exact previous slot bytes are restored; if that rollback also fails, the app says so and asks for an immediate export. Choosing **Restore demo** while the unmodified demo is already open is a true no-op: it does not touch the recovery slot, write storage or create an undo entry.

## Shipped features
| Area | What works |
| --- | --- |
| **Legacy restoration** | Static Twine 1 passages and `::` story cards, branching links, unresolved-link reporting with in-editor choice repair (retarget, relabel, add or remove branch choices), mobile touch hotspots, offline reader export, Restoration Proof source/restored/re-imported diff. |
| **Books → visuals** | Novel, archive and research modes; paste, TXT/Markdown imports and selected paragraph-to-panel storyboards with editorial panel removal disclosed as uncovered source. |
| **Source integrity** | Exact quotation offsets, source-block links, coverage/omission notices, explicit editorial adaptations and per-panel review. |
| **Editor** | Captions, chapter/panel ordering, notes, creator-supplied raster artwork, three palettes and comic/webtoon layouts. |
| **Publishing** | Offline HTML with citations; print-to-PDF via the browser; local saves and JSON backup/restore; Twee 3 round-trip export; bounded portable archive with inert original, offline reader, editable project and SHA-256 integrity report. |
| **Interface** | Cmd/Ctrl+K command search, shortcut hints, undoable actions, accessible editing, responsive typography, reduced-motion and depth preferences. |
| **PDF import** | Consent-gated PDF.js 6.5.438 text-layer adapter. Independent release builds vendor the official npm tarball, verify its SHA-512 SRI, and package the local module, worker, CMaps, standard fonts, optional WASM decoders and Apache-2.0 license; source checkout uses a pinned jsDelivr fallback. |

## Quick start
From the parent mono-repository:
```sh
npm test
npm start
# http://localhost:8080/panelmancer/rebirth/
# Historic format converter: http://localhost:8080/panelmancer/
```

From the separately generated **Panelmancer** package:
```sh
npm test
npm start
npm run build    # creates public/ for static hosting
```
Node 20+. No npm install or account needed for text workflows. The independent package build downloads and integrity-checks the pinned PDF.js distribution from npm. Fonts have system fallbacks.

## Demonstration for Resurrection judges (under 3 minutes)
**Problem (0:00–0:25):** historical Twine 1 passages and lost touch interactions. **Revival (0:25–1:05):** import a permitted legacy story, preserve its branches, reveal route diagnostics, export a working interactive reader and a Twee 3 source file that reopens in Twine. **New usefulness (1:05–2:05):** open Rebirth, convert a classic/research excerpt into editable panels, inspect exact citations, review and export the reader. **Engineering evidence (2:05–2:40):** show actual Kiro-based development once it exists, tests and limits. Present a real historic work with appropriate rights, not an invented recovered artifact. The bundled genuine historical files are `assets/twine1-drift-game1.html` and `assets/twine1-drift-game2.html` (mystor's CC0 2017 Twine 1 experiment); both import end-to-end through the real importer, including paragraph-aware splitting of over-limit passages, but they are tiny technical demos rather than narratives. For a genuine historical narrative, the bundled CC BY 3.0 `assets/twine1-dead-soul.html` (Ms. Tea, 2013) imports end-to-end with all 17 passages and 20 links intact; see the source-credits section.

## Architecture and open source
Browser-native JavaScript ES modules and CSS, no backend. The two studios live under `panelmancer/` and `panelmancer/rebirth/`. Source models enforce bounded inputs and review checks. Source and artwork provenance are documented in `ATTRIBUTION.md`. The shared interaction layer contains a licensed **Glisse** MIT spring adaptation; see `shared/product-ui/vendor/glisse/LICENSE`. The packaged app also includes the optional external PDF.js integration.

## Known limitations
- **Not** fully automatic novel-to-professional-manhua conversion, handwriting recognition, OCR of anything but printed English scans, arbitrary scanned-PDF conversion, full-book conversion or AI-generated character-consistent artwork.
- PDF import reads text layers only; scanned PDFs remain unsupported. The independent package build vendors a pinned local PDF.js module, worker, CMaps and standard fonts after verifying the npm tarball's SHA-512 SRI. The source checkout uses the pinned jsDelivr fallback only after opt-in. The real two-page fixture is exercised by the independent-package browser suite, including a second import while offline; that suite must pass on the current head before claiming release verification.
- The built-in storyboards select limited passages; omitted source paragraphs are disclosed.
- A rights declaration is self-reported. It is not a copyright clearance or scientific fact-check.
- The bundled genuine historical Twine 1 files are a small CC0 2017 technical experiment (mystor's multi-twine-drifting), included as format-restoration evidence, and the CC BY 3.0 historical narrative **Dead Soul** (2013) by Ms. Tea described below, bundled unchanged with credit under its license grant; the older `twine1-demo.html` is newly authored fixture data in the old format. `assets/twine1-scale-synthetic.html` is an author-built synthetic scale fixture (200 passages) for importer scale testing; it is not a historical work and is never presented as one.
- Input bounds are enforced and disclosed, never silently truncated: Twine 1 HTML up to 2 MB, card-stack text up to 200 KB, project JSON up to 14 MB, up to 500 panels after long-passage splitting, passage text up to 8,000 characters per panel (longer passages split at paragraph boundaries with continue links), up to 16 links per panel (a denser passage or panel is rejected with its exact link count, never silently trimmed), and PNG/JPEG/WebP/AVIF panel art up to 2 MB per upload (JSON restores accept data-URI art up to 3 MB per panel). The panel list includes a title filter for navigating large graphs.
- Twine 1 macros and scripts are never executed. Macro markup (timed, conditional or printed behavior) is removed from the displayed prose while the enclosed story text is kept; every affected passage is named in the import warnings and in the preservation report's not-executed list. The import is a full static story graph with branching links, not complete Twine runtime compatibility.
- Twine 1 stories import as complete story graphs: every passage becomes a panel, nothing is capped, sampled or excerpted. A 500-panel resource guard (for in-browser editing, local saves and the offline export) declines larger stories with their exact size and leaves the current project untouched; the story is never truncated. A synthetic 200-passage, 500-link fixture imports end-to-end in the browser in about a tenth of a second with zero broken links, and every link survives JSON backups and the offline export. Projects saved from the earlier excerpt flow still load: links to deliberately omitted passages are reported separately from genuinely broken links, and excerpt metadata persists through JSON backups and the offline export.
- Restoration Proof compares the supported static graph, not the original runtime. Source text shown in the proof comes from the stored `sourceView` snapshot (capped at 4,000 characters per passage) and is a fingerprint-backed comparison; the untouched original file remains authoritative. A re-import check can fail when a Twee structural limit prevents export, and that failure is shown rather than hidden.
- Route Rehearsal is a bounded static comparison of recorded choices, not emulation or runtime restoration. It never executes imported macros/HTML and never repairs automatically. Duplicate choices are compared by recorded index. The deterministic download identifies the story and source hash when available, plus each visited passage/choice hop and status; it omits timestamps so repeated runs are comparable.
- Editorial behavior rules are user-authored declarative data, not recovered legacy behavior. They are bounded (4 per panel, 32 per project), marked editorial, and interpreted by a small offline runtime with no `eval`, `Function` constructor, script import or arbitrary code. Source macros and scripts remain inert.
- The portable archive uses a BagIt 1.0-style USTAR layout and RFC 8493 manifests, plus a Panelmancer SHA-256 integrity report and PREMIS-inspired provenance. It is not BagIt-certified, fully PREMIS-conformant, digitally signed or an authenticity guarantee. Original source inclusion requires a permission confirmation and is stored as inert bytes; import verifies paths, manifests, sizes and checksums before changing state, with a 50 MB archive ceiling and a 5 MB original-source ceiling.
- Desktop Chromium, Firefox and WebKit primary workflows have recorded author-run checks. Physical phones, assistive technology, deployed static files and cross-browser offline use remain outside that proof; recorded in the internal validation records.

## Competition status
The entry is under private release review. Kiro Web implemented the import summary, fixed platform-sensitive test failures, and added the guided repair workflow with a repeatable sample. See `docs/KIRO_USAGE.md` in the repository for Kiro evidence and verification.

Further reading: `docs/PRODUCT_POLISH_AUDIT.md`, `docs/PRODUCT_DESIGN_CONTRACT.md`, `panelmancer/rebirth/README.md`, and official rules: https://kiroween.devpost.com/rules .

## Source credits and a real historical narrative check

Twine 1 `StoryAuthor` text is preserved as credits recorded in the source file, not as verified authorship. The editor's plain-text source notes can hold the source URL, license or permission, and changes. Notes survive JSON backup, browser reload, restoration-report download and offline-reader export. No license is inferred from an import. Notes longer than 6,000 characters are rejected rather than silently cutting credits. Review the notes before sharing any adaptation.

The bundled **Dead Soul** (2013), a short narrative about Gogol, death and writing, is the original file (one contact email and the excluded timedinsert script passage removed, see ATTRIBUTION.md) from the [author repository](https://github.com/mistydemeo/deadsoul), whose [README](https://github.com/mistydemeo/deadsoul/blob/master/README.md) identifies Ms. Tea and licenses the story under CC BY 3.0, explicitly excluding Leon Arnott's timedinsert macro implementation. The bundled copy at `assets/twine1-dead-soul.html` is the upstream [deadsouls.html](https://github.com/mistydemeo/deadsoul/blob/master/deadsouls.html) with those two recorded edits (a pinned-sha256 test guards the exact bytes) and loads through the editor's "Try a real 2013 story" button, which records the author credit, source, CC BY 3.0 link, macro exception and adaptation changes in the source notes automatically.

Observed result at 390 and 1280 px: all 17 story passages and 20 literal links import and export, with zero unresolved or unreachable static routes. The 22 source records also contain two metadata records, two script records and one stylesheet. The importer warns about six macro-bearing records, two scripts and a stylesheet; it does not run those scripts or reproduce timed text, source layout or original artwork. This is a static adaptation, **not a faithful runtime restoration**, a recovered lost work, or proof that all Twine stories work. Source/license/change notes are preserved in the exported reader.

To repeat: click "Try a real 2013 story" (or import the bundled file through the Twine 1 file picker), review and accept the compatibility limits, then compare the route report and offline reader. Keep the original unchanged. Do not describe placeholder artwork as the author's work.

Regression: `python tests/preservation_browser.py --base-url http://127.0.0.1:8080` (Playwright and Chromium required). The regression also verifies notes survive reload/report export and script-like note text stays inert in the offline reader.


## Progress, November 17, 2026

- Done: restoration-first entry, supported-subset compatibility review, source notes, inert reader export and long-link regressions; desktop Chromium/Firefox/WebKit workflows recorded.
- Unfinished: final eligibility/rights review, sufficient genuine Kiro-use qualification and approved public entry materials. Independent feedback and physical-device checks are useful acceptance work, not universal formal contest rules.
- Next: preserve this design; close the stated release gaps without inventing authorship, adoption or compliance. Recorded validation scope is kept in the internal development records, which are not part of this publication. No new runtime change or test execution is implied by this documentation update.

## Private acceptance checkpoint - November 18, 2026

Done: the independent package tests and static build pass. Desktop Chromium, Firefox and WebKit load this product's final `public/` pages after online service-worker installation, then offline navigation. This checks app-shell/cache completeness on localhost, not every workflow, cold offline installation or physical-device Safari. Original design and artwork are unchanged. Reproduce the cross-product check from the development root with `python tests/release-offline-browser.py` after building all four packages.

Unfinished: artwork-source/usage evidence, final category/Kiro sufficiency judgment, approved public source/video and judge access, and actual submission. Solo/no-restricted-ties are entrant declarations, not an asset-rights certificate. Next: keep private implementation and release evidence accurate; do not publish, deploy, submit or issue another Kiro request without the required approval.

### Readability and semantics checkpoint - November 18


## Manual image/gradient text review - November 18




Next: no actionable private implementation defect remains from these specific checks. Rights/source terms, public source/video/judge access approvals, the blocked remaining Devpost drafts and final submission remain separate gates. Do not repeat those site attempts or issue another Kiro request without a new authorized signal.


## Media packaging checkpoint, November 19, 2026

Done: final static builds now include and cache `ATTRIBUTION.md` and `MEDIA_REVIEW.json`, not only source-package notices. Standalone packages exclude unused cross-product paintings and embedded previews. The development source and all visible artwork/design remain unchanged. Media inventory integrity and complete review evidence are separate checks: private builds work while the strict public-media check remains blocked. No rights were inferred from filenames, a generated-image label or an MIT code license.

Verified: the fresh full development suite passes 288/288, zero failures/skips. All four independent static builds pass structural verification. Chromium, Firefox and WebKit each navigate nine product pages from installed offline caches, including actual offline retrieval of the two notices. Forge Lab also builds/queries its matrix offline. These are local-origin desktop checks after online installation, not physical-device or hosted acceptance.

Unfinished: media-source/input/usage evidence, category and Kiro-use judgment, final release approval, public source/video, judge access and final submission. Every detected media record is still unreviewed. Strict evidence preflight intentionally fails. Next: collect actual source evidence or show an approved replacement preview before changing art, then recheck the intended release scope. No extra generation, paid service, Kiro request, deployment or submission was executed.


## Preservation diff

After importing Twine 1 HTML, the Preservation Report now compares the source passage graph with the restored static graph. It reports original/restored passage counts, supported literal links retained, omitted passages, unresolved targets, changed links and macros not executed. The report persists in the project compatibility record and travels with the JSON/offline-reader metadata. This is a static graph comparison, not equivalence with the original Twine runtime; scripts, variables, macros, styles and embedded media remain unsupported unless explicitly handled by another reviewed workflow.


## More formats and archival handoff

Panelmancer also imports **Twee 3** source and **Twine 2 HTML** through the vendored Extwee 2.4.3 MIT parser, with a one-token UMD wrapper adjustment to `globalThis` for ES-module loading (`vendor/extwee.core.min.js`). The parser is used only to read source structure; imported story JavaScript, stylesheets, macros and variables are never executed. Inline HTML formatting is reduced to plain text, and embedded media is not silently attached to the reader; both are listed in the compatibility report. Source passage tags and metadata are retained in the editable project and JSON backup. The original file is attached to the preservation export when imported during the current editor session. The route map lists every unresolved choice with an Open passage button. A choice that points at a passage missing from the source can be repaired to another panel from the source view; the original target is kept, shown, listed in the preservation report and restorable. The source view also shows the SHA-256 of the imported text as read (UTF-8); it identifies the file read and does not claim the import is faithful.

**Export Twee 3** closes the round trip. The restored passages, tags, source metadata, literal links and opening passage are written as Twee 3 source that can be opened and edited in Twine, so a revived story is not locked inside Panelmancer. Link markup is put back at its original position when the source text is unchanged; edited or ambiguous labels are appended as separate link lines rather than risking a link in the wrong sentence. Unresolved routes keep their original target names so they remain visible in Twine, reviewer repairs are listed in a private `Twine.private` notes passage, and hotspot-only navigation becomes an ordinary link. The export fails closed on duplicate or reserved passage names, line-breaking titles, whitespace tags, `::` body lines and link text that Twee cannot represent safely. If a Twee/Twine 2 import preserved macro or variable text, the app warns before export because Twine may execute that text. Round-trip regressions cover Dead Soul (17 passages, 20 links), the Twee 3 and Twine 2 examples, and the synthetic 200-passage, 500-link fixture.

**Export BagIt preservation archive** creates a USTAR `.tar` transport archive whose extracted root is a BagIt 1.0 directory, with `bagit.txt`, `bag-info.txt`, SHA-256 payload and tag manifests, the restored project, a PROV-O/PREMIS-inspired provenance record, a preservation report, source notes and (when attached) the original source file. The app verifies the USTAR checksums and BagIt manifests before downloading. This is a tarred BagIt package; extract it into its own directory to use the standard bag layout. If the original source is not attached to the current session, the bag explicitly says so rather than pretending the restored copy is the original. This implements the BagIt 1.0 packaging model; it is a static preservation package, not a complete emulator or runtime reconstruction.

Extwee's MIT notice is retained in `vendor/EXTWEE-LICENSE.txt` and the mono-repository `ATTRIBUTION.md`.


BagIt checksums establish payload and tag-file integrity against the included manifests; they do **not** authenticate the creator or prevent an attacker who can rewrite both payload and manifests. The archive is not digitally signed. Preserve a trusted copy of its manifest or use a separate signing system when authenticity is required. The provenance JSON is PROV-O/PREMIS-inspired metadata, not a claim of full PREMIS conformance.

## Sources consulted

- Twee 3 Specification v3.0.2, IFTF Twine specs repository: https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md. Read to check passage headers, tag/metacharacter escaping and StoryData fields for the Twee 3 round-trip export. No specification text is copied. Its licence was not independently verified.
- Extwee (Dan Cox), MIT licence per its npm listing: https://www.npmjs.com/package/extwee. The Twee 3 parser used by the importer.
- RFC 8493, The BagIt File Packaging Format (V1.0): https://www.rfc-editor.org/rfc/rfc8493. The portable archive follows its bag layout, Payload-Oxum and SHA-256 manifest model; it is not a claim of BagIt certification. Direct fetch returned HTTP 403 in this sandbox, so the RFC Editor abstract and manifest model were checked through indexed primary text instead.
- PREMIS Data Dictionary, Library of Congress: https://www.loc.gov/standards/premis/ . Used only as preservation-metadata vocabulary for the provenance record; no full PREMIS conformance is claimed. Direct fetch returned HTTP 403 in this sandbox; the PREMIS 3.0 Data Dictionary entity model (Object, Event, Rights) was checked through indexed primary text.
- Twine 1 HTML output documentation, IFTF: https://github.com/iftechfoundation/twine-specs/blob/master/twine-1-htmloutput-doc.md. The importer independently implements the documented static subset; no Twine runtime is copied or executed.
- No ZIP library or new runtime dependency was needed: the archive uses the project's existing original USTAR writer. Extwee 2.4.3 remains MIT-licensed; its notice is retained in `panelmancer/vendor/EXTWEE-LICENSE.txt`.
- Kaltman et al., *An Overview of Emulation as a Preservation Method*, CLIR Publication 194 (2025): https://www.clir.org/wp-content/uploads/sites/6/2025/07/An_Overview_of_Emulation_as_a_Preservation_Method_CLIRpub194.pdf. Design input only: it distinguishes emulation of original behavior from access-oriented preservation. Route Rehearsal is explicitly a static comparison, not emulation, and no compliance claim is made. Direct PDF fetch returned HTTP 403 in this sandbox; the CLIR summary and indexed primary text were consulted instead.
- Faxi's restoration-to-use outcome is a presentation reference only. No code, text or assets were reused.
- The Twine 1 source-passage view is original code written for this project; no code was taken from Twine.
