# Panelmancer Rebirth 0.3

Old words. New worlds. A source-linked visual adaptation studio for novels, archives and research excerpts.

## Run
From `dark-universe/`, run `npm start`, then open `http://localhost:8080/panelmancer/rebirth/`. No npm install or API key is required for text/paste workflows. The old Twine 1 converter remains at `../`.

## Working baseline
Three modes; short sourced demonstrations; TXT/Markdown/paste/PDF/EPUB import; selected extractive storyboards; editable captions; source quotations with exact offsets; original schematic vector art; optional user-uploaded raster art; source metadata; comic/webtoon layouts; three palettes; panel reorder, removal and review (a removed panel keeps its source paragraph in the record, disclosed as uncovered); local saves; JSON backup/restore; review-gated, self-contained HTML export. The exported reader has native source disclosures and a print layout for browser Print → Save as PDF.

## Scope, not promises
This is an extractive/editorial baseline, not an automatic long-form illustrated adaptation. It selects at most 24 source paragraphs in reading order; omitted paragraphs remain disclosed. Template illustrations are conceptual, not source-specific AI art or historical evidence. Edited text is labeled adaptation. A review checkbox means the editor reviewed it, not that science was independently verified.

Text limits: 250,000 characters, 2,000 source blocks, 24 panels. Images: PNG/JPEG/WebP/AVIF; 1.4 MB per upload, 8 MB total encoded budget. Images and full source are included in JSON backups. JSON imports reset review flags and verify all references before replacing the current project.

## Optional PDF adapter
PDF.js 6.5.438 (Apache-2.0) loads from jsDelivr only after explicit consent. The browser requests the library and worker; it does not intentionally upload document bytes. PDFs are processed locally, capped at 10 MB and 60 pages. Pages with no usable text are reported; entirely image-only documents are rejected. No OCR, handwriting recognition or DOCX support is claimed. A synthetic two-page PDF fixture now exercises the real PDF.js CDN module and worker in the Playwright browser acceptance suite, including exact text extraction and page-number provenance. The browser test is committed but has not yet executed because GitHub Actions is failing before runner assignment. Adapter unit tests separately cover page limits, text limits, progress, cleanup and password errors.

## Built-in EPUB adapter
A zero-dependency EPUB reader imports reflowable EPUBs entirely locally: no library, CDN or network request is involved. Files are capped at 10 MB and 60 spine documents; every decompressed member is capped at 2 MB during decompression (zip-bomb guard); only stored and deflated entries are read. Spine order is treated as reading order and spine positions are disclosed as provenance, never as printed page numbers. Spine documents with no extractable text are reported by position and never silently dropped; metadata title and creator prefill the form when present. Embedded JPEG/PNG/WebP/AVIF images (up to 4, each under 1.4 MB) are extracted with their archive paths named as provenance; an image is auto-assigned only to a panel whose own spine document references it, matched to the panel nearest the image's reference position in that document (proximity is a fact read from the archive, never a claim that the image depicts the passage), and unreferenced images (covers, frontispieces) are never presented as scene art - they stay available for explicit editorial selection in the panel editor. SVG, GIF and oversized images are skipped and disclosed in the import note. DRM-protected books, fixed-layout pages and script content are not imported. Malformed archives and unsupported compression fail with explicit errors. Adapter behavior is covered by Node tests, and browser end-to-end import (including embedded-image reuse) is verified in Chromium.

## Rights and privacy
You must have rights to adapt and distribute source text and images. Age alone does not establish public-domain status. Rights declarations are self-reports, not legal determinations. Do not import sensitive records on a shared device. Text and images are saved in this browser when storage permits; clear-data removes this app's checkpoint, not files previously downloaded. External source links open only when requested. TXT/paste and exported readers need no external service.

## Provenance and research fidelity
Every panel points to a source block and exact substring. PDF pages are shown only when actual page metadata exists. Pasted text uses block IDs, never invented page numbers. Quotes cannot be silently edited; editorial adaptations remain side-by-side with evidence. Scientific uncertainty, figures and methods must be checked by a knowledgeable human. The software does not infer missing findings.

## Verification
84 Node tests across the full repository suite pass. 15 adapted, in-memory Chromium checks pass, including 390px mobile flows and actual HTML downloads. Localhost navigation was blocked by administrator policy, so live-origin persistence, real PDF.js/CDN extraction and cross-browser behavior remain unverified. No Kiro execution or contest submission is claimed.

## Evidence review
The editor highlights the exact cited span in its source block and shows a lexical word-overlap note for edited captions. The note is an aid only: it does not judge truth, and a faithful paraphrase can share few words. The **Sources** button downloads a Markdown evidence appendix listing every panel's source location, exact quotation or adaptation label, review state and overlap note.

## Scan images (OCR)
Import can read PNG, JPEG or WebP scans of **printed English text** with the Tesseract engine (Apache-2.0), which ships in `ocr/vendor/` and runs in your browser: no CDN, and the image is not uploaded. Each image becomes one numbered page, line wraps are joined, and the text lands in the source box as an uncorrected draft you must check before building. Blank pages and low-confidence pages are reported, never dropped silently. Limits: 20 images, 8 MB each, English only, no handwriting, no scanned-PDF input, and the WebAssembly SIMD build needs a current browser. Accuracy depends on the scan: it was checked on clean and degraded synthetic text, not on photographs of real archives.
