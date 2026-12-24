const crypto = require("crypto");
const Listing = require("./models/listing.js");
const Review = require("./models/review.js");
const { listingSchema, reviewSchema, feedbackSchema } = require("./schema.js");

module.exports.isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated() || !req.user?.isVerified) {
    if (req.method === "GET" && /^\/(?!\/)/.test(req.originalUrl)) req.session.redirectUrl = req.originalUrl;
    req.flash("error", "You must be logged in first!");
    return res.redirect("/login");
  }
  next();
};

module.exports.saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) res.locals.redirectUrl = req.session.redirectUrl;
  next();
};

module.exports.isOwner = async (req, res, next) => {
  const listing = await Listing.findById(req.params.id).select("owner");
  if (!listing) {
    req.flash("error", "Listing not found");
    return res.redirect("/listings");
  }
  if (!listing.owner || !listing.owner.equals(req.user._id)) {
    req.flash("error", "You are not the owner of this listing");
    return res.redirect(`/listings/${req.params.id}`);
  }
  next();
};

module.exports.validateListing = (req, res, next) => {
  const { error, value } = listingSchema.validate(req.body);
  if (error) {
    const msg = error.details.map((el) => el.message).join(", ");
    req.flash("error", msg);
    return res.redirect("/listings");
  }
  req.body = value;
  next();
};

module.exports.validateReview = (req, res, next) => {
  const { error } = reviewSchema.validate(req.body);
  if (error) {
    const msg = error.details.map((el) => el.message).join(", ");
    req.flash("error", msg);
    return res.redirect("/listings");
  }
  next();
};

module.exports.validateFeedback = (req, res, next) => {
  const { error } = feedbackSchema.validate(req.body);
  if (error) {
    req.flash("error", error.details.map((el) => el.message).join(", "));
    return res.redirect("/bookings");
  }
  next();
};

module.exports.isReviewAuthor = async (req, res, next) => {
  const review = await Review.findById(req.params.reviewId).select("author");
  if (!review || !review.author || !review.author.equals(req.user._id)) {
    req.flash("error", "You are not allowed to do this!");
    return res.redirect("/listings");
  }
  next();
};

// Lightweight CSRF protection for this server-rendered application.
module.exports.csrfToken = (req, res, next) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  next();
};

module.exports.validateCsrf = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const expected = req.session.csrfToken;
  const supplied = req.body?._csrf;
  if (typeof expected !== "string" || typeof supplied !== "string" || !/^[a-f0-9]{64}$/.test(supplied) || supplied.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(403).render("error.ejs", { message: "Invalid or expired security token. Please refresh the page and try again." });
  }
  next();
};

// Small per-process rate limiter for sensitive endpoints. Production deployments
// can replace this with a shared Redis-backed limiter without changing routes.
module.exports.rateLimit = ({ windowMs = 60_000, max = 20 } = {}) => {
  const hits = new Map();
  return (req, res, next) => {
    const key = String(req.user?._id || req.ip);
    const now = Date.now();
    if (hits.size >= 10000) { for (const [k,v] of hits) if(now-v.start>=windowMs) hits.delete(k); if(hits.size>=10000 && !hits.has(key)) return res.status(429).send("Too many requests"); }
    const current = hits.get(key);
    if (!current || now - current.start >= windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    current.count += 1;
    if (current.count > max) {
      return res.status(429).send("Too many requests. Please try again later.");
    }
    next();
  };
};
