const express = require("express");
const {enqueue} = require("../services/notifications");
const {transaction, transition, overdue} = require("../services/bookingState");
const {getBookingDays} = require("../utils/booking");
const router = express.Router({ mergeParams: true });

const Booking = require("../models/booking");
const Listing = require("../models/listing");
const ReservationSlot = require("../models/reservationSlot");
const { isLoggedIn, validateFeedback, rateLimit } = require("../middleware");
const wrapAsync = require("../utils/wrapAsync");
const {
  PENDING_HOLD_MINUTES,
  parseDateOnly,
  calculateTotalPrice,
  hasLegacyConflict,
  isDuplicateKeyError,
} = require("../utils/booking");

function pagination(req) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
  return { page, limit, skip: (page - 1) * limit };
}


// ===============================
// CREATE BOOKING
// ===============================
router.post("/", isLoggedIn, rateLimit({windowMs:60000,max:10}), wrapAsync(async (req, res) => {
  const { id } = req.params;
  if (!id) return res.sendStatus(400);
  const listing = await Listing.findById(id).populate("owner");

  if (!listing || !listing.owner) {
    req.flash("error", "Listing is not available");
    return res.redirect("/listings");
  }

  if (listing.owner._id.equals(req.user._id)) {
    req.flash("error", "You cannot book your own listing");
    return res.redirect(`/listings/${id}`);
  }

  const { checkIn, checkOut } = req.body;
  const guests = Number(req.body.guests);
  const start = parseDateOnly(checkIn);
  const end = parseDateOnly(checkOut);

  if (!start || !end || end <= start) {
    req.flash("error", "Please select valid check-in and check-out dates");
    return res.redirect(`/listings/${id}`);
  }

  if (!Number.isInteger(guests) || guests < 1 || guests > listing.maxGuests) {
    req.flash("error", `Guests must be between 1 and ${listing.maxGuests}`);
    return res.redirect(`/listings/${id}`);
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (start < today) {
    req.flash("error", "Check-in date cannot be in the past");
    return res.redirect(`/listings/${id}`);
  }

  const days = Math.round((end - start) / (24 * 60 * 60 * 1000));
  if (days > 365) { req.flash("error", "Maximum stay is 365 nights"); return res.redirect(`/listings/${id}`); }
  let totalPrice;
  try {
    totalPrice = calculateTotalPrice({
      pricingType: listing.pricingType || "Daily",
      dailyPrice: listing.price,
      monthlyPrice: listing.monthlyPrice,
      days,
    });
  } catch (error) {
    req.flash("error", error.message);
    return res.redirect(`/listings/${id}`);
  }

  // Legacy check protects this new booking against existing bookings created
  // before reservation slots were introduced.
  if (await hasLegacyConflict({ listingId: id, start, end })) {
    req.flash("error", "These dates are already booked or reserved");
    return res.redirect(`/listings/${id}`);
  }

  const isInstant = Boolean(listing.isInstantBook);
  const pendingExpiresAt = isInstant
    ? null
    : new Date(Date.now() + PENDING_HOLD_MINUTES * 60 * 1000);

  // A temporary id lets us roll back any unique slots if booking creation fails.
  const booking = new Booking({
    listing: id,
    user: req.user._id,
    checkIn: start,
    checkOut: end,
    guests,
    totalPrice,
    status: isInstant ? "confirmed" : "pending",
    pendingExpiresAt,
    address: isInstant ? listing.location : undefined,
  });

  // Clean expired holds in separate committed transactions before attempting new slots.
  const stale = await Booking.find({listing:id,status:'pending',checkIn:{$lt:end},checkOut:{$gt:start},...overdue(new Date())}).select('_id').limit(200);
  for (const row of stale) await transition(row._id,null,'expired');
  try {
    await transaction(async session => {
      // Serialize listing deletion and booking creation. Recheck listing snapshot.
      const locked = await Listing.findOneAndUpdate({_id:id, updatedAt:listing.updatedAt}, {$inc:{bookingFence:1}}, {session,new:true,timestamps:false});
      if (!locked) throw Object.assign(new Error("Listing changed. Please refresh and try again."),{statusCode:409});
      if (await hasLegacyConflict({listingId:id,start,end,session})) throw Object.assign(new Error("Dates are no longer available"),{statusCode:409});
      await ReservationSlot.insertMany(getBookingDays(start,end).map(date=>({listing:id,date,booking:booking._id,expiresAt:pendingExpiresAt})),{session});
      // Use create rather than reusing a document across transaction retries.
      await Booking.create([booking.toObject()],{session});
      await enqueue(booking._id,isInstant?'confirmed':'request',{guestEmail:req.user.email,hostEmail:listing.owner.email,guestName:req.user.username,listingTitle:listing.title,address:listing.location,mapLink:listing.mapLink,checkIn:start,checkOut:end,guests,totalPrice},session);
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      req.flash("error", "Someone else just reserved one of these dates. Please choose different dates.");
      return res.redirect(`/listings/${id}`);
    }
    throw error;
  }

  req.flash("success", isInstant ? "Instant booking confirmed! Notification queued." : "Booking request sent! Dates held for 30 minutes.");
  return res.redirect("/bookings");
}));

// ===============================
// GUEST: MY BOOKINGS
// ===============================
router.get("/", isLoggedIn, wrapAsync(async (req, res) => {
  const { page, limit, skip } = pagination(req);
  const filter = { user: req.user._id };
  const [bookings, total] = await Promise.all([
    Booking.find(filter).populate("listing").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Booking.countDocuments(filter),
  ]);

  for (const b of bookings) if (b.status === "pending" && +(b.pendingExpiresAt || new Date(+b.createdAt+1800000)) <= Date.now()) b.status="expired";
  res.render("bookings/index", {
    bookings,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit), baseUrl: "/bookings" },
  });
}));

// ===============================
// HOST: BOOKING REQUESTS
// ===============================
router.get("/host", isLoggedIn, wrapAsync(async (req, res) => {
  const ownedListings = await Listing.find({ owner: req.user._id }).select("_id").lean();
  const listingIds = ownedListings.map((listing) => listing._id);
  const { page, limit, skip } = pagination(req);
  const filter = { listing: { $in: listingIds } };

  const [bookings, total] = await Promise.all([
    Booking.find(filter).populate("listing").populate("user").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Booking.countDocuments(filter),
  ]);

  for (const b of bookings) if (b.status === "pending" && +(b.pendingExpiresAt || new Date(+b.createdAt+1800000)) <= Date.now()) b.status="expired";
  res.render("bookings/host", {
    bookings,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit), baseUrl: "/bookings/host" },
  });
}));

// ===============================
// HOST: CONFIRM BOOKING
// ===============================
router.post("/:bookingId/confirm", isLoggedIn, wrapAsync(async (req, res) => {
  const booking = await Booking.findById(req.params.bookingId).populate("listing").populate("user");

  if (!booking || !booking.listing || !booking.listing.owner || !booking.listing.owner.equals(req.user._id)) {
    req.flash("error", "Not authorized");
    return res.redirect("/bookings/host");
  }

  let updated;
  try { updated = await transition(booking._id, req.user._id, "confirmed"); }
  catch (error) {
    if (!isDuplicateKeyError(error) && error.statusCode !== 409) throw error;
    req.flash("error", "Dates are no longer available");
    return res.redirect("/bookings/host");
  }
  if (!updated) { req.flash("error", "Booking expired or already changed"); return res.redirect("/bookings/host"); }
  req.flash("success", "Booking confirmed!");
  return res.redirect("/bookings/host");
}));

// ===============================
// HOST: REJECT BOOKING
// ===============================
router.post("/:bookingId/reject", isLoggedIn, wrapAsync(async (req, res) => {
  const booking = await Booking.findById(req.params.bookingId).populate("listing").populate("user");

  if (!booking || !booking.listing || !booking.listing.owner || !booking.listing.owner.equals(req.user._id)) {
    req.flash("error", "Not authorized");
    return res.redirect("/bookings/host");
  }

  const updated = await transition(booking._id, req.user._id, "rejected");
  if (!updated) { req.flash("error", "Booking expired or already changed"); return res.redirect("/bookings/host"); }
  req.flash("success", "Booking rejected and dates released");
  return res.redirect("/bookings/host");
}));

async function handleFeedback(req, res, type) {
  const booking = await Booking.findById(req.params.bookingId);
  if (!booking || !booking.user.equals(req.user._id)) {
    req.flash("error", "Not authorized");
    return res.redirect("/bookings");
  }

  if (booking.status !== "confirmed") {
    req.flash("error", "Feedback is available only for confirmed bookings");
    return res.redirect("/bookings");
  }

  const now = new Date();
  const checkDate = type === "host" ? booking.checkIn : booking.checkOut;
  if (now < checkDate) {
    req.flash("error", type === "host" ? "Host feedback is available from check-in date" : "Property feedback is available after check-out");
    return res.redirect("/bookings");
  }

  const field = type === "host" ? "hostBehaviorFeedback" : "propertyAccuracyFeedback";
  if (booking[field]?.submittedAt) {
    req.flash("error", "Feedback already submitted");
    return res.redirect("/bookings");
  }

  const saved = await Booking.findOneAndUpdate({_id:booking._id,user:req.user._id,status:'confirmed',[`${field}.submittedAt`]:null},{$set:{[field]:{rating:Number(req.body.rating),comment:String(req.body.comment||'').trim(),submittedAt:new Date()}}},{runValidators:true});
  if (!saved) { req.flash('error','Feedback already submitted'); return res.redirect('/bookings'); }
  req.flash("success", "Feedback submitted successfully!");
  return res.redirect("/bookings");
}

router.post("/:bookingId/host-feedback", isLoggedIn, validateFeedback, wrapAsync((req, res) => handleFeedback(req, res, "host")));
router.post("/:bookingId/property-feedback", isLoggedIn, validateFeedback, wrapAsync((req, res) => handleFeedback(req, res, "property")));

module.exports = router;
