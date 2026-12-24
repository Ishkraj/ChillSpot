# RAG upgrade and review — change report

## Added
- `services/rag.js`, `models/propertyChunk.js`, `routes/assistant.js`, `views/assistant.ejs`, `public/js/assistant.js`: semantic retrieval, Gemini generation, source links, live structured filters.
- `init/indexRag.js`: reindex existing listings; optional cron reindex of changed listings.
- `services/bookingState.js`: transactional conditional status transitions and expiry.
- `models/notificationJob.js`, `services/notifications.js`: transactional email outbox and retry worker.
- `.env.example`, unit and optional replica-set integration tests.

## Fixed
- Concurrent host confirmation/expiry could release another successful transition's reservation slots; status and slot operations now commit together.
- New booking's slots and booking could become inconsistent on partial failure; now created in a transaction.
- Expiry job used a stale list of booking IDs to delete slots unconditionally; now operates on conditional per-booking transactions.
- CSRF form token was rejected as an unknown field by Joi; multipart global bypass narrowed.
- SMTP helpers swallowed errors; booking notifications now queued durably and retried; OTP send failure propagates.
- Listing image deletion accepted arbitrary Cloudinary public IDs; restricts to current listing's images.
- Feedback claim fields were absent from schema; added them and atomic feedback submit.
- Review writes and listing deletion had multi-document consistency gaps; moved database writes into transactions.
- Removed old unused non-atomic booking controller; corrected expired labels and null listing history display.
- Destructive sample seed now explicitly gated.

## Verified in sandbox
- Node v22.16.0: application JavaScript syntax checks passed.
- `npm test`: 8 passed, 0 failed (using dependencies supplied in original ZIP).
- `npm run test:integration`: 1 skipped (no disposable replica-set database configured).
- Clean `npm ci --offline` could not complete because the npm cache lacked a dependency; no live external APIs or original credentials were used.
- Live MongoDB transactions, Atlas index, Gemini generation, Brevo, Cloudinary, full browser E2E and dependency vulnerability audit remain unverified. See README before deployment.
