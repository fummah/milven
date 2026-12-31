# Milven PDF Processing Lifecycle

This document describes the shared lifecycle for uploaded PDF resources:

- Formula Book Master (volume level)
- Module Note PDFs (volume level)
- Summary Sheet Master uploaded PDFs (learning-module level)

PowerPoint processing (`Milven Slides`) keeps its own renderer-specific pipeline and uses the same publication readiness rules.

## Processing status (separate from publication)

| Status | Meaning |
| --- | --- |
| `UPLOADED` | Original PDF is safely stored and queued for processing. |
| `PROCESSING` | Worker is reading the PDF and detecting its page count. |
| `INDEXING` | Worker is extracting page text and persisting confirmed page outcomes. |
| `READY` | Every page has been accounted for and the final index is committed. |
| `FAILED` | Processing failed; the error is stored in `processingError` and can be retried. |

Publication status is independent: a document can be `READY` while still `DRAFT`, and re-indexing a published document preserves its publication state until a successful replacement is committed.

## Search text policy

- Text extraction runs through Poppler (`pdftotext` / `pdfinfo`) in production, with the existing `pdf-parse` parser as a fallback for development environments without Poppler.
- Extraction failures are isolated per page when a document-level extraction fails; one bad font/encoding does not have to discard the whole book.
- Each page records `extractionStatus`: `INDEXED`, `OCR`, `NO_TEXT` or `FAILED`.
- Blank, cover, formula-image and image-only pages are recorded as `NO_TEXT` (or `OCR` when Tesseract recovers text). They remain viewable as rendered images.
- A document becomes `READY` once all physical pages have been processed. Pages without searchable text do not keep it in processing forever. They are listed in `processingWarning`.
- A PDF that cannot be opened, is encrypted, or has zero pages fails processing (`FAILED`) and can be retried.
- OCR is attempted only when `tesseract` and `pdftoppm` are available, bounded by `PDF_OCR_MAX_PAGES` (default 25). Disable with `PDF_OCR_ENABLED=0`.

## Progress, retry and restart recovery

- `pendingPageCount` is the total for a replacement PDF (or `pageCount` for initial uploads).
- `indexedPageCount` is updated in batches while pages are processed and equals the total when complete.
- `searchablePageCount` gives the number of pages with searchable text.
- Admin lists poll while documents are `UPLOADED`, `PROCESSING` or `INDEXING`, pause when the tab is hidden, back off on HTTP 429, and stop on `READY` / `FAILED`.
- `Retry Processing` / `Re-index PDF` reuses the original stored PDF, preserves academic mappings, existing pages, thumbnails and publication status, and rejects duplicate active jobs.
- Jobs are persisted through database status. On API startup the worker reconciles records: documents whose persisted pages are complete and whose original PDF exists are verified to `READY` (with searchability counts recalculated); incomplete or interrupted documents are resumed by re-indexing. Jobs stalled beyond the timeout are marked `FAILED` rather than remaining in processing forever.
- Retries are bounded by `*_MAX_ATTEMPTS` (default 3); administrators can explicitly reset a failed job with Retry Processing.

## Publication validation

Publishing is blocked only when the document is not genuinely ready, with specific messages:

- `Search indexing is still in progress: 18 of 24 pages.`
- `PDF processing is still in progress. Wait for indexing to finish before publishing.`
- `PDF indexing failed. Retry processing to continue.`
- `PDF has no indexed pages yet. Re-index the PDF before publishing.`

Once a document is `READY` (even as a `DRAFT`), publishing succeeds immediately. Existing `PUBLISHED` documents can be edited or re-indexed without losing their publication status.

## Smart Reader navigation metadata

During indexing the worker also extracts Smart Reader navigation metadata (outline/bookmarks, destinations, safe link annotations with coordinates, page dimensions/rotation and word boxes for exact search highlights) using the existing `pdfjs-dist` dependency. It is stored in the additive `PdfNavigationDocument`, `PdfNavigationPage` and `PdfSectionMapping` tables. Re-indexing replaces navigation metadata atomically while preserving administrator section mappings. Existing READY documents without navigation metadata are back-filled from their original stored PDF by startup reconciliation without changing their processing or publication status. See `docs/smart-reader.md`.

## Deployment

The migration `apps/server/prisma/migrations/20261229_pdf_processing_lifecycle` adds progress counters and page extraction status columns, and `apps/server/prisma/migrations/20261231_smart_reader_navigation` adds Smart Reader navigation tables. Apply them with the existing API deployment workflow (`npx prisma migrate deploy` inside the API container) and restart the API service. The startup reconciliation then runs automatically; incomplete records can also be restarted from the admin resource list using Retry Processing / Re-index PDF.
