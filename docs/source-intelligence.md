# Vikiii Source Intelligence

## Processing flow

Uploads are stored in the user's private `user-documents` bucket. Upload and note requests enqueue source analysis in the Postgres background queue; the worker extracts or normalizes the text and stores it in `source_items.extracted_text`. Gmail and Calendar syncs also enqueue analysis for changed source items. Other sources can still be analyzed manually from the Knowledge page.

When `GEMINI_API_KEY` is configured, the backend requests structured JSON from the configured Gemini model. It treats source contents as untrusted data, validates the JSON with Zod, and only accepts evidence excerpts that appear in the original source. If Gemini is not configured or the request/output fails validation, Vikiii uses the local rule-based extractor.

The local extractor looks for explicit action language and dates, including ISO dates, written month dates, `today`, `tomorrow`, and relative day counts. It does not infer a date from a bare date mention. Every generated discovery is labeled `ai_possibility`, includes the source title and a verbatim evidence excerpt, and asks the user to review it. It does not create tasks or perform external actions.

Discovery fingerprints include the source item, type, and normalized evidence excerpt. Existing discoveries are skipped, and the database unique index protects against concurrent duplicates.

## API

- `POST /api/v1/documents/upload` stores a new document and queues background analysis. Its response includes `queuedAnalysis`.
- `POST /api/v1/documents/:id/analyze` processes an owned document, note, email, calendar event, or other text source. It returns the updated source item, new discovery count, and skipped duplicate count.
- Creating or updating a note queues the same analysis pipeline and matching note-change automations.

All endpoints require the user's Supabase bearer token. Source items and discoveries are queried with the authenticated user ID and remain protected by RLS.

## Configuration and limits

- `GEMINI_API_KEY` is optional. It stays on the backend.
- `GEMINI_MODEL` defaults to `gemini-3.8-flash` and can be overridden for the deployed account.
- Extracted text is capped at 200,000 characters per source.
- Scanned image-only PDFs, OCR, password-protected PDFs, and time-zone-aware deadline resolution are not implemented yet.
- Rule-based extraction is intentionally conservative and may miss indirect commitments. Gemini output is also treated as a candidate and never as a confirmed obligation.

## Verification

Run `npm run typecheck`, `npm run test:backend`, and `npm run test:frontend` from the workspace root. Backend tests cover PDF/DOCX/TXT extraction, normalization, evidence/date extraction, and deduplication behavior. Live Gemini behavior requires a valid API key and is not part of the offline test suite.
