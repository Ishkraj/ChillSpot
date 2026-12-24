const Listing = require("../models/listing.js");
const Booking = require("../models/booking.js");
const ReservationSlot = require("../models/reservationSlot.js");
const { cloudinary } = require("../cloudConfig");

// =======================
// CONFIDENCE CALCULATOR
// =======================
async function calculateConfidence(listing) {
  let score = 75;

  // =======================
  // LISTING COMPLETENESS
  // =======================
  if (!listing.title || listing.title.length < 10) {
    score -= 5;
  }

  if (!listing.description || listing.description.length < 50) {
    score -= 10;
  } else if (listing.description.length >= 100) {
    score += 5;
  }

  if (!listing.location) {
    score -= 5;
  }

  if (!listing.category) {
    score -= 3;
  }

  // =======================
  // IMAGES
  // =======================
  const imageCount = listing.images?.length || 0;

  if (imageCount === 0) {
    score -= 15;
  } else if (imageCount === 1) {
    score -= 8;
  } else if (imageCount >= 3) {
    score += 5;
  } else {
    score += 2;
  }

  // =======================
  // NORMAL GUEST REVIEWS
  // =======================
  const reviews = listing.reviews || [];
  const reviewCount = reviews.length;

  if (reviewCount === 0) {
    score -= 5;
  } else if (reviewCount >= 3) {
    score += 3;
  }

  if (reviewCount >= 5) {
    score += 4;
  }

  // =======================
  // AVERAGE REVIEW RATING
  // =======================
  if (reviewCount > 0) {
    const totalRating = reviews.reduce(
      (sum, review) => sum + Number(review.rating || 0),
      0
    );

    const averageRating = totalRating / reviewCount;

    if (averageRating >= 4.5) {
      score += 8;
    } else if (averageRating >= 4) {
      score += 5;
    } else if (averageRating < 3) {
      score -= 8;
    } else if (averageRating < 3.5) {
      score -= 4;
    }
  }

  // =======================
  // OWNER / VERIFICATION
  // =======================
  if (listing.owner) {
    score += 5;
  }

  // =================================================
  // 🔥 REAL BOOKING FEEDBACK
  // =================================================

  const bookings = await Booking.find({
    listing: listing._id,
    status: "confirmed"
  });

  // =======================
  // HOST BEHAVIOUR
  // HIGH WEIGHT
  // =======================

  const hostFeedbacks = bookings
    .filter(
      (booking) =>
        booking.hostBehaviorFeedback &&
        booking.hostBehaviorFeedback.rating
    )
    .map(
      (booking) =>
        Number(booking.hostBehaviorFeedback.rating)
    );

  if (hostFeedbacks.length > 0) {
    const hostAverage =
      hostFeedbacks.reduce(
        (sum, rating) => sum + rating,
        0
      ) / hostFeedbacks.length;

    if (hostAverage >= 4.5) {
      score += 12;
    } else if (hostAverage >= 4) {
      score += 8;
    } else if (hostAverage >= 3) {
      score += 2;
    } else if (hostAverage >= 2) {
      score -= 8;
    } else {
      score -= 15;
    }
  }

  // =======================
  // PROPERTY ACCURACY
  // HIGH WEIGHT
  // =======================

  const propertyFeedbacks = bookings
    .filter(
      (booking) =>
        booking.propertyAccuracyFeedback &&
        booking.propertyAccuracyFeedback.rating
    )
    .map(
      (booking) =>
        Number(booking.propertyAccuracyFeedback.rating)
    );

  if (propertyFeedbacks.length > 0) {
    const propertyAverage =
      propertyFeedbacks.reduce(
        (sum, rating) => sum + rating,
        0
      ) / propertyFeedbacks.length;

    if (propertyAverage >= 4.5) {
      score += 15;
    } else if (propertyAverage >= 4) {
      score += 10;
    } else if (propertyAverage >= 3) {
      score += 2;
    } else if (propertyAverage >= 2) {
      score -= 10;
    } else {
      score -= 20;
    }
  }

  // =======================
  // FINAL SCORE
  // =======================
  return Math.max(
    0,
    Math.min(Math.round(score), 100)
  );
};


// =======================
// TRUST REASONS
// =======================
async function generateTrustReasons(listing) {
  let reasons = [];

  // =======================
  // DESCRIPTION
  // =======================
  if (listing.description && listing.description.length >= 100) {
    reasons.push("✔ Detailed listing information provided");
  } else if (listing.description && listing.description.length >= 50) {
    reasons.push("✔ Good listing description provided");
  } else {
    reasons.push("⚠ Description could be more detailed");
  }

  // =======================
  // IMAGES
  // =======================
  const imageCount = listing.images?.length || 0;

  if (imageCount >= 3) {
    reasons.push("✔ Multiple images uploaded");
  } else if (imageCount > 0) {
    reasons.push("⚠ Limited images uploaded");
  } else {
    reasons.push("❌ No images uploaded");
  }

  // =======================
  // NORMAL REVIEWS
  // =======================
  const reviewCount = listing.reviews?.length || 0;

  if (reviewCount >= 5) {
    reasons.push("✔ 5+ guest reviews available");
  } else if (reviewCount > 0) {
    reasons.push("✔ Guest reviews available");
  } else {
    reasons.push("⚠ No guest reviews yet");
  }

  // =======================
  // AVERAGE RATING
  // =======================
  if (reviewCount > 0) {
    const totalRating = listing.reviews.reduce(
      (sum, review) => sum + Number(review.rating || 0),
      0
    );

    const averageRating = totalRating / reviewCount;

    if (averageRating >= 4) {
      reasons.push(
        `✔ Strong guest rating (${averageRating.toFixed(1)}/5)`
      );
    } else if (averageRating < 3) {
      reasons.push(
        `⚠ Low guest rating (${averageRating.toFixed(1)}/5)`
      );
    }
  }

  // =================================================
  // 🔥 REAL BOOKING FEEDBACK
  // =================================================

  const bookings = await Booking.find({
    listing: listing._id,
    status: "confirmed"
  });

  // =======================
  // HOST BEHAVIOUR FEEDBACK
  // =======================
  const hostFeedbacks = bookings
    .filter(
      (booking) =>
        booking.hostBehaviorFeedback &&
        booking.hostBehaviorFeedback.rating
    )
    .map(
      (booking) =>
        Number(booking.hostBehaviorFeedback.rating)
    );

  if (hostFeedbacks.length > 0) {
    const hostAverage =
      hostFeedbacks.reduce(
        (sum, rating) => sum + rating,
        0
      ) / hostFeedbacks.length;

    if (hostAverage >= 4) {
      reasons.push(
        `✔ Guests rated host behaviour ${hostAverage.toFixed(1)}/5`
      );
    } else {
      reasons.push(
        `⚠ Guests rated host behaviour ${hostAverage.toFixed(1)}/5`
      );
    }
  }

  // =======================
  // PROPERTY ACCURACY FEEDBACK
  // =======================
  const propertyFeedbacks = bookings
    .filter(
      (booking) =>
        booking.propertyAccuracyFeedback &&
        booking.propertyAccuracyFeedback.rating
    )
    .map(
      (booking) =>
        Number(booking.propertyAccuracyFeedback.rating)
    );

  if (propertyFeedbacks.length > 0) {
    const propertyAverage =
      propertyFeedbacks.reduce(
        (sum, rating) => sum + rating,
        0
      ) / propertyFeedbacks.length;

    if (propertyAverage >= 4) {
      reasons.push(
        `✔ Guests rated property accuracy ${propertyAverage.toFixed(1)}/5`
      );
    } else {
      reasons.push(
        `⚠ Property accuracy rated ${propertyAverage.toFixed(1)}/5`
      );
    }
  }

  // =======================
  // OWNER
  // =======================
  if (listing.owner) {
    reasons.push("✔ Listing owner verified");
  }

  return reasons;
}


// =======================
// PAGINATION HELPER
// =======================
function getPagination(req) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 48);
  return { page, limit, skip: (page - 1) * limit };
}

function listingPagination({ page, limit, total, baseUrl, query = {} }) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    baseUrl,
    query,
  };
}

async function fetchPaginatedListings(filter, req) {
  const { page, limit, skip } = getPagination(req);
  const [listings, total] = await Promise.all([
    Listing.find(filter)
      .sort({ createdAt: -1 })
      .populate({ path: "reviews", select: "rating author", populate: { path: "author", select: "username" } })
      .skip(skip)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
  ]);
  for (const listing of listings) {
    const ratings = (listing.reviews || []).map((review) => Number(review.rating)).filter(Number.isFinite);
    listing.avgRating = ratings.length
      ? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1)
      : 0;
  }
  return { listings, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

// =======================
// ALL LISTINGS
// =======================
module.exports.index = async (req, res) => {
  const { listings, pagination } = await fetchPaginatedListings({}, req);
  res.render("listings/index.ejs", {
    listings,
    category: null,
    searchQuery: null,
    message: null,
    pagination: listingPagination({ ...pagination, baseUrl: "/listings" }),
  });
};

// =======================
// NEW FORM
// =======================
module.exports.renderNewForm = (req, res) => {
  res.render("listings/new.ejs");
};

// =======================
// SHOW LISTING
// =======================
module.exports.showListing = async (req, res) => {
  const { id } = req.params;
  const listing = await Listing.findById(id)
    .populate({ path: "reviews", populate: { path: "author" } })
    .populate("owner");

  if (!listing) {
    req.flash("error", "Listing you requested does not exist.");
    return res.redirect("/listings");
  }

  const confidenceScore = await calculateConfidence(listing);
  const trustReasons = await generateTrustReasons(listing);

  res.render("listings/show.ejs", {
    listing,
    confidenceScore,
    trustReasons,
    currUser: req.user,
  });
};

// =======================
// CATEGORY FILTER
// =======================
module.exports.filterByCategory = async (req, res) => {
  const { category } = req.params;
  const { listings, pagination } = await fetchPaginatedListings({ category }, req);

  res.render("listings/index.ejs", {
    listings,
    category,
    searchQuery: null,
    message: null,
    pagination: listingPagination({ ...pagination, baseUrl: `/listings/category/${encodeURIComponent(category)}`, query: {} }),
  });
};

// =======================
// SEARCH
// =======================
module.exports.searchListings = async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0,120) : "";
  if (!q) return res.redirect("/listings");

  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const { listings, pagination } = await fetchPaginatedListings({
    $or: [{ title: regex }, { location: regex }, { country: regex }],
  }, req);

  const message = listings.length === 0
    ? `No listings found for "${q}"`
    : `Showing page ${pagination.page} of ${pagination.totalPages || 1} for "${q}"`;

  res.render("listings/index.ejs", {
    listings,
    category: null,
    searchQuery: q,
    message,
    pagination: listingPagination({
      ...pagination,
      baseUrl: "/listings/search",
      query: { q },
    }),
  });
};

// =======================
// CREATE LISTING
// =======================
module.exports.createListing = async (req, res, next) => {
  try {
    const newListing = new Listing(req.body.listing);
    newListing.owner = req.user._id;
    newListing.images = req.files?.map((f) => ({ url: f.path, filename: f.filename })) || [];

    await require("../services/bookingState").transaction(async session=>{
      await require("../models/user").updateOne({_id:req.user._id},{$set:{isHost:true}},{session});
      await Listing.create([newListing.toObject()],{session});
    });

    req.flash("success", "New Listing Created!");
    res.redirect("/listings");
  } catch (err) {
    await Promise.allSettled((req.files||[]).map(f=>cloudinary.uploader.destroy(f.filename)));
    next(err);
  }
};

// =======================
// EDIT FORM
// =======================
module.exports.renderEditForm = async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) {
    req.flash("error", "Listing does not exist");
    return res.redirect("/listings");
  }
  res.render("listings/edit.ejs", { listing });
};

// =======================
// UPDATE LISTING
// =======================
module.exports.updateListing = async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) {
    req.flash("error", "Listing does not exist");
    return res.redirect("/listings");
  }

  Object.assign(listing, {
    title: req.body.listing.title,
    description: req.body.listing.description,
    amenities: req.body.listing.amenities,
    houseRules: req.body.listing.houseRules,
    cancellationPolicy: req.body.listing.cancellationPolicy,
    location: req.body.listing.location,
    mapLink: req.body.listing.mapLink,
    country: req.body.listing.country,
    category: req.body.listing.category,
    pricingType: req.body.listing.pricingType,
    price: req.body.listing.price || null,
    monthlyPrice: req.body.listing.monthlyPrice || null,
    maxGuests: Number(req.body.listing.maxGuests),
    isInstantBook: req.body.listing.isInstantBook === "true" || req.body.listing.isInstantBook === true,
  });

  if (req.body.deleteImages) {
    let filenames = [];
    try {
      filenames = Array.isArray(req.body.deleteImages)
        ? req.body.deleteImages
        : JSON.parse(req.body.deleteImages);
    } catch {
      req.flash("error", "Invalid image deletion data");
      return res.redirect(`/listings/${listing._id}/edit`);
    }

    if (!Array.isArray(filenames) || filenames.some(f => typeof f !== "string" || !listing.images.some(img => img.filename === f))) { req.flash("error", "Invalid image selection"); return res.redirect(`/listings/${listing._id}/edit`); }
    req.deletedImageNames = filenames;
    listing.images = listing.images.filter((img) => !filenames.includes(img.filename));
  }

  if (req.files?.length > 0) {
    listing.images.push(...req.files.map((f) => ({ url: f.path, filename: f.filename })));
  }

  listing.ragIndexDirty = true;
  await listing.save();
  await Promise.allSettled((req.deletedImageNames||[]).map(f=>cloudinary.uploader.destroy(f)));
  req.flash("success", "Listing Updated!");
  res.redirect(`/listings/${listing._id}`);
};

// =======================
// DELETE LISTING
// =======================
module.exports.destroyListing = async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) {
    req.flash("error", "Listing not found");
    return res.redirect("/listings");
  }

  const {transaction,active}=require('../services/bookingState');
  const Review=require('../models/review');
  const Chunk=require('../models/propertyChunk');
  const removed=await transaction(async session=>{
    const locked=await Listing.findOneAndUpdate({_id:listing._id,owner:req.user._id},{$inc:{bookingFence:1}},{session,new:true,timestamps:false});
    if(!locked)return false;
    // Preserve confirmed booking history; deletion of booked listings remains blocked.
    if(await Booking.exists({listing:listing._id,$or:[{status:'confirmed'},{status:'pending',...active(new Date())}]}).session(session))return false;
    await Listing.deleteOne({_id:listing._id},{session});
    await Review.deleteMany({listing:listing._id},{session});
    await ReservationSlot.deleteMany({listing:listing._id},{session});
    await Chunk.deleteMany({listing:listing._id},{session});
    // Keep rejected/expired booking records for audit history.
    return locked;
  });
  if(!removed){req.flash('error','Cannot delete a listing with confirmed or active bookings.');return res.redirect(`/listings/${listing._id}`);}
  await Promise.allSettled((removed.images||[]).map(img=>cloudinary.uploader.destroy(img.filename)));
  req.flash('success','Listing deleted!');res.redirect('/listings');
};
