# ChillSpot AI Assistant v2

## Apply to an existing RAG-upgraded project
Stop the server. Back up the project and keep your existing `.env`, `.git`, database and `node_modules`. Extract the patch ZIP **into the project root** (the folder containing `app.js`); replace files when asked. The patch contains only assistant files, favicon correction and tests. No package dependencies or environment variables changed. Existing embeddings do not need regeneration for this UI update. Run `npm test`, then `npm start`, then hard-refresh `/assistant` (Ctrl+Shift+R). Existing RAG setup and production secrets still apply. Do not run the seed script.

## Changes
- Responsive conversation interface, dark mode, loading state, new chat, optional structured filters, and safe text-based Markdown rendering (headings, lists, bold, inline code; no arbitrary HTML).
- Public listing cards with Cloudinary images where present, current daily/monthly price, total for selected dates and property links. Cards are referenced sources, not necessarily confirmed matches for every requested amenity.
- Bounded in-page history (last six messages sent with each question); history resets on refresh/new chat. It aids follow-up retrieval; only current retrieved source data is evidence.
- Conservative deterministic extraction for common English location/budget/guest patterns; explicit fields override inferred values. Extracted filters are visible and persist until cleared or edited. Dates must still be entered explicitly. This is not a full natural-language parser. Current retrieval still uses existing semantic search and similarity threshold.
- Existing host amenities/house rules/cancellation fields are reused. Unknown pet policies remain unknown until hosts supply data and embeddings refresh.
- Fix missing favicon reference using existing icon. Chrome DevTools well-known 404 is unrelated and not suppressed.

## Test manually
1. Ask `Find stays in Goa under ₹5000 per night for 2 guests`. Open Trip filters and check extracted values. Try clearing them before a different search.
2. Ask a descriptive question, then `Does it allow pets?`; check against actual property data. For a precise question about one listing, use its property-specific Ask AI entry point.
3. Set explicit check-in/check-out and confirm total/availability against listing page. No booking occurs through AI.
4. Verify cards, mobile layout, dark mode, new chat, safe text formatting and error/retry behaviour. Cloudinary images are displayed only from HTTPS res.cloudinary.com URLs.

## Verification limits
12 Node tests passed using dependencies from the original project in the local test environment; EJS compilation and JavaScript syntax verified. No live Gemini/MongoDB/SMTP calls or browser end-to-end validation were performed. No database migration or secret change is introduced by this patch. Existing booking fixes from the RAG-upgraded base remain unchanged.
