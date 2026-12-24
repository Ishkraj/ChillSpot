const express = require("express");
const router = express.Router({ mergeParams: true });
const wrapAsync = require("../utils/wrapAsync.js");
const reviewController = require("../controllers/review.js");
const { reviewSchema } = require("../schema.js");
const { isLoggedIn, isReviewAuthor, validateCsrf, rateLimit } = require("../middleware");

function validateReview(req, res, next) {
  const { error } = reviewSchema.validate(req.body);
  if (error) {
    req.flash("error", error.details.map((el) => el.message).join(", "));
    return res.redirect(`/listings/${req.params.id}`);
  }
  next();
}

router.post(
  "/",
  isLoggedIn,
  rateLimit({ windowMs: 60_000, max: 5 }),
  validateCsrf,
  validateReview,
  wrapAsync(reviewController.createReview)
);

router.delete(
  "/:reviewId",
  isLoggedIn,
  validateCsrf,
  wrapAsync(isReviewAuthor),
  wrapAsync(reviewController.destroyReview)
);

module.exports = router;
