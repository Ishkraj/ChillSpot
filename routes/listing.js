if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}

const express = require("express");
const router = express.Router();

const wrapAsync = require("../utils/wrapAsync.js");
const listingController = require("../controllers/listing.js");
const ReservationSlot = require("../models/reservationSlot.js");

const { isLoggedIn, isOwner, validateListing, validateCsrf, rateLimit } = require("../middleware.js");

const multer = require("multer");
const { cloudinary } = require("../cloudConfig.js");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 25, fieldSize: 15000, parts: 35 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype || !["image/jpeg","image/png","image/webp"].includes(file.mimetype)) {
      return cb(new Error("Only image files are allowed"));
    }
    cb(null, true);
  },
});

async function uploadValidated(req,res,next){
  const uploaded=[];
  try{
    for(const f of req.files||[]){
      const b=f.buffer;
      const valid=(b[0]===255&&b[1]===216&&b[2]===255)||(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))||(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP');
      if(!valid) throw Object.assign(new Error('Invalid image contents'),{statusCode:400});
      const info=await new Promise((resolve,reject)=>cloudinary.uploader.upload_stream({folder:'Airapp',resource_type:'image',allowed_formats:['jpeg','jpg','png','webp']},(err,data)=>err?reject(err):resolve(data)).end(b));
      uploaded.push({path:info.secure_url,filename:info.public_id});
    }
    req.files=uploaded;next();
  }catch(e){await Promise.allSettled(uploaded.map(f=>cloudinary.uploader.destroy(f.filename)));next(e);}
}
// =======================
// ALL LISTINGS
// =======================

router
  .route("/")
  .get(wrapAsync(listingController.index))
  .post(
    isLoggedIn,
    rateLimit({ windowMs: 60_000, max: 10 }),
    upload.array("listing[images]"),   // 🔥 FIRST multer
    validateCsrf,
    validateListing,
    uploadValidated,
    wrapAsync(listingController.createListing)
  );

// =======================
// NEW LISTING FORM
// =======================

router.get("/new", isLoggedIn, listingController.renderNewForm);

// =======================
// LISTING AVAILABILITY
// =======================
// Returns dates that are currently held by confirmed or active pending bookings.
// The calendar uses this only for UX; the booking backend remains the source of truth.
router.get("/:id/availability", isLoggedIn, wrapAsync(async (req, res) => {
  const now = new Date();

  const Booking=require('../models/booking');
  const {active}=require('../services/bookingState');
  const {getBookingDays}=require('../utils/booking');
  const today=new Date();today.setUTCHours(0,0,0,0);
  const horizon=new Date(+today+730*86400000);
  const bookings=await Booking.find({listing:req.params.id,checkOut:{$gt:today},checkIn:{$lt:horizon},$or:[{status:'confirmed'},{status:'pending',...active(now)}]}).select('checkIn checkOut status').lean();
  const blocked=new Set(),pending=new Set();
  for(const b of bookings) for(const d of getBookingDays(new Date(Math.max(+today,+b.checkIn)),new Date(Math.min(+horizon,+b.checkOut)))) (b.status==='confirmed'?blocked:pending).add(d.toISOString().slice(0,10));
  res.json({ blocked:[...blocked], pending:[...pending] });
}));

// =======================
// SEARCH
// =======================

router.get("/search", wrapAsync(listingController.searchListings));

// =======================
// SHOW / UPDATE / DELETE
// =======================

router
  .route("/:id")
  .get(isLoggedIn, wrapAsync(listingController.showListing))
  .put(
    isLoggedIn,
    wrapAsync(isOwner),
    rateLimit({ windowMs: 60_000, max: 10 }),
    upload.array("listing[images]"),   // 🔥 FIRST multer
    validateCsrf,
    validateListing,
    uploadValidated,
    wrapAsync(listingController.updateListing)
  )
  .delete(
    isLoggedIn,
    wrapAsync(isOwner),
    wrapAsync(listingController.destroyListing)
  );

// =======================
// EDIT FORM
// =======================

router.get(
  "/:id/edit",
  isLoggedIn,
  wrapAsync(isOwner),
  wrapAsync(listingController.renderEditForm)
);

// =======================
// CATEGORY FILTER
// =======================

router.get(
  "/category/:category",
  wrapAsync(listingController.filterByCategory)
);

module.exports = router;
