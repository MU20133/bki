# Changes in this version

Ported from the standalone bki.html tool, verified in the real UI (dev server, headless Chromium, AI routes mocked):

- Page-bottom scan of Reference 1 (footers + reference list): lib/text.ts footerScan, shown in the scan card, used by a check.
- Render audit: lib/audit.ts renders the finished publication in a hidden frame and checks real fonts, colors and width.
- N/A status: checks that do not apply are counted separately instead of as passes.
- Vector charts: pages with drawings but no embedded pictures are cropped to the drawn region.
- API calls retry once on network failure or a 5xx answer.
- Footer copied from the design sample: logo (cropped at 3x) + owner name, identical on every page; only the reference name changes (from the R1 file name). Editable owner box in the style contract. Three checks cover it.
- Font upload (.ttf .otf .woff .woff2): embedded as @font-face in the publication and on the disc.
- Scanned PDFs: new route app/api/ocr; Claude reads page images (4 per request, first 40 pages) and fills in text and footer.
- Compatibility: shim for Map.getOrInsertComputed (pdfjs-dist v6 needs it; older browsers lack it), in pdf-client.ts and prepended to public/pdf.worker.min.mjs.

Verified: `tsc --noEmit` clean; end-to-end run in the real UI (91/96 applicable checks pass with mocked AI answers).
Not verified: `next build` (the sandbox cannot reach Google Fonts) and live AI calls.
