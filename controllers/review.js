const Listing = require("../models/listing");
const Review = require("../models/review");
const Booking = require("../models/booking");

module.exports.createReview = async (req, res) => {
  const listing = await Listing.findById(req.params.id).select("reviews");
  if (!listing) {
    req.flash("error", "Listing not found");
    return res.redirect("/listings");
  }

  const hasStayed = await Booking.exists({
    listing: listing._id,
    user: req.user._id,
    status: "confirmed",
    checkOut: { $lte: new Date() },
  });

  if (!hasStayed) {
    req.flash("error", "Only guests with a completed confirmed stay can review this listing.");
    return res.redirect(`/listings/${listing._id}`);
  }

  const existing = await Review.exists({ listing: listing._id, author: req.user._id });
  if (existing) {
    req.flash("error", "You have already reviewed this listing.");
    return res.redirect(`/listings/${listing._id}`);
  }

  const newReview = new Review({
    listing: listing._id,
    author: req.user._id,
    rating: req.body.review.rating,
    comment: req.body.review.comment,
  });

  try {
    await require("../services/bookingState").transaction(async session=>{
      const changed=await Listing.findByIdAndUpdate(listing._id,{$addToSet:{reviews:newReview._id}},{session});
      if(!changed) throw new Error("Listing removed");
      await Review.create([newReview.toObject()],{session});
    });
  } catch (error) {
    if (error.code === 11000) {
      req.flash("error", "You have already reviewed this listing.");
      return res.redirect(`/listings/${listing._id}`);
    }
    throw error;
  }

  req.flash("success", "New Review Created!");
  res.redirect(`/listings/${listing._id}`);
};

module.exports.destroyReview = async (req, res) => {
  const { id, reviewId } = req.params;
  const review = await Review.findOne({ _id: reviewId, listing: id, author: req.user._id });

  if (!review) {
    req.flash("error", "You are not allowed to delete this review.");
    return res.redirect(`/listings/${id}`);
  }

  await require("../services/bookingState").transaction(async session=>{
    await Listing.findByIdAndUpdate(id,{$pull:{reviews:reviewId}},{session});
    await Review.deleteOne({_id:reviewId,author:req.user._id,listing:id},{session});
  });

  req.flash("success", "Review Deleted!");
  res.redirect(`/listings/${id}`);
};
