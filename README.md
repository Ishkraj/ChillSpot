# ChillSpot — AI-powered vacation rental platform

Express, MongoDB/Mongoose, EJS, Passport, Cloudinary, Nodemailer/Brevo, Gemini RAG.

## Run locally

1. Install Node.js 22.16 or compatible Node 22 release.
2. Copy `.env.example` to `.env` (`copy .env.example .env` in Windows CMD; `cp .env.example .env` in Bash).
3. Fill in your **own newly rotated** MongoDB, session, Cloudinary and SMTP credentials. MongoDB Atlas or a local replica set is required for transactions; a standalone mongod is not supported by the changed booking/review/listing write paths.
4. Obtain a Gemini API key from https://aistudio.google.com/apikey. Set `GEMINI_API_KEY`. Choose available model IDs in `GEMINI_CHAT_MODEL` and `GEMINI_EMBEDDING_MODEL` if the defaults are not enabled on your account. The embedding implementation uses the `embedContent` endpoint, retrieval task types, and 768 dimensions; a different embedding model must support these parameters.
5. Run:

```bash
npm ci
npm run rag:index
npm start
```

Open http://localhost:3000. Sign in, use **Ask AI** in the navbar or **Ask AI about this property** on a listing. The AI feature fails gracefully if no API key is configured; the ordinary booking platform does not require Gemini. `npm run rag:index` is optional for a single property (on-demand indexing) but required to populate all existing listings for global search. Run it after listing changes, or opt into `RAG_AUTO_INDEX=true` to process one dirty listing per minute. Indexing sends public listing content to Google and may incur API costs. Do not add private host/guest data to listing descriptions.

## RAG pipeline

- Public property title/location/category, description, amenities, house rules and cancellation policy are split into field-specific chunks of at most 800 description characters plus a title header, with up to 100 characters overlap. Hosts may fill the three new optional fields in listing forms. No amenities/policies are invented for older listings.
- Gemini `embedContent` produces 768-dimensional vectors, stored in MongoDB collection `propertychunks` with listing ID, ordinal and content/model fingerprint. A unique compound index makes repeat indexing idempotent. Stale versions are excluded at retrieval time. Reindexing a listing with the same content reuses stored vectors.
- User queries use `RETRIEVAL_QUERY`; document chunks use `RETRIEVAL_DOCUMENT`. Rank by cosine similarity, minimum score 0.25, top 6 chunks. These are starting parameters, not benchmarked optimal values.
- Optional Atlas vector retrieval or exact cosine retrieval (default). Exact mode needs no Atlas Search index and is bounded to at most 100 candidate listings. For a larger catalog, narrow filters; a production implementation should use a globally scalable retrieval/filtering pipeline.
- Explicit form filters handle location, per-night budget, guests, check-in/out. Prices and availability are read from current MongoDB records using existing pricing and overlap logic, not stored in the vector index. The natural-language question alone does not apply hard filters; enter them in the form. Availability is a snapshot, never a reservation. Monthly-only properties are excluded when a nightly budget is entered.
- Retrieved excerpts and current public listing facts are passed to Gemini for a grounded response. Source links and calculated totals come from the server, not model-generated URLs. No booking mutations are exposed to the model. The UI renders plain text to avoid model-generated HTML execution. Prompt instructions and source isolation reduce hallucinations/prompt injection but cannot guarantee factual accuracy. The assistant is single-turn; no persistent chat history.

### Optional Atlas Vector Search

In Atlas, open the `propertychunks` collection's Search/Vector Search index editor and create a **Vector Search** index named `chillspot_rag` using this JSON. Wait for the index to be ready, then set `RAG_ATLAS_INDEX=chillspot_rag` and restart. If not configured, the app uses exact cosine search. Atlas index updates are eventually consistent.

```json
{
  "fields": [
    {"type":"vector","path":"embedding","numDimensions":768,"similarity":"cosine"},
    {"type":"filter","path":"listing"},
    {"type":"filter","path":"version"}
  ]
}
```

Gemini docs: https://ai.google.dev/gemini-api/docs/embeddings and https://ai.google.dev/api/generate-content

## Booking and notification changes

Reservation slots use a unique `(listing,date)` index, one per occupied night, checkout exclusive. Booking creation, slot insertion and notification enqueue are in a MongoDB transaction. Host confirmation/rejection and expiry use a conditional `findOneAndUpdate` on pending state and its deadline, and modify slots in the same transaction. Confirmation preserves existing slots, clears expiry and fills any missing legacy nights atomically. The losing request never deletes a confirmed booking's slots. Legacy overlap checks still protect existing booking records. A listing write fence serializes new booking creation with listing deletion. Manual holds last 30 minutes; a cron task runs every minute and release logic is conditional and transactional. Expiry may also be processed before a new reservation. Dashboard and calendar use active-state logic even if TTL deletion is delayed.

A MongoDB transactional outbox (`notificationjobs`) handles request/confirmation/rejection/expiry emails. The booking transaction creates a unique `bookingId:event` job. The cron worker claims jobs atomically using leases, retries with exponential backoff (up to five attempts), and records failure. It avoids a separate Redis service; this is **not BullMQ or Kafka**. SMTP cannot guarantee exactly-once email delivery after a worker crash between delivery and acknowledgement. OTP and existing feedback reminder email paths are separate. Monitor failed jobs, and implement operational redrive/retention policies before a production rollout. Keep workers running on an always-on host; in-process cron stops when the application sleeps.

## Security and correctness changes

CSRF token accepted by Joi form validation and strictly checked; multipart payloads cannot bypass unrelated routes. Listing uploads are validated before Cloudinary upload, limited in size/count/type and checked for file signatures. Only images belonging to that listing may be deleted. Image/database changes are not fully transactional across Cloudinary. OTP email failure is propagated, expired signup can be retried, OTP hash uses keyed HMAC, verification is conditional. Review writes and feedback updates are atomic. Added feedback reminder claim fields. The sample seed no longer deletes existing listings. Added a 365-night limit, bounded per-process rate limiter, verified-user checks and safe redirects. Removed obsolete unused booking controller. Existing Confidence Meter, Instant Booking, hybrid pricing and host/guest dashboards are retained.

## Tests and deployment checklist

```bash
npm test
# Optional: set MONGO_TEST_URL to a disposable replica set connection first
npm run test:integration
```

Unit tests cover date/pricing rules, chunking, cosine ranking, versioning, filters, deadline predicates, CSRF, and EJS compilation. The integration test creates a randomly named disposable DB, verifies concurrent slot insertion, double-confirm, expiry and notification outbox behavior, and drops that DB. It is skipped without `MONGO_TEST_URL`.

Before upgrading a live database: back up data, stage with a copied dataset, inspect legacy duplicate bookings/slots and orphaned records, verify unique indexes can build, and test real booking races, Gemini retrieval, SMTP, Cloudinary upload and auth in staging. Existing confirmed booking history is preserved; deleting a listing with any confirmed booking remains disallowed. Stale chunks are excluded by fingerprint but require a future retention/cleanup policy. The in-memory rate limit is per process; use a distributed limiter for multi-instance deployments. RAG requires evaluation on actual data and adversarial prompts. Dependencies were not upgraded or vulnerability-audited in this pass; run `npm audit` and address compatible updates separately. There is no guarantee that all latent bugs/security flaws have been eliminated.

## Credentials

The uploaded archive contained `.env`; the revised archive excludes it, all actual credentials, `.git`, and `node_modules`. Rotate the original MongoDB credentials, Cloudinary keys, Brevo SMTP credentials and session secret before reusing/deploying the project. Reinstall dependencies with `npm ci`.
