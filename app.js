if (process.env.NODE_ENV !== "production") {
  require("dotenv").config();
}
require("module-alias/register");

const express = require("express");
const app = express();
const mongoose = require("mongoose");
const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");
const ExpressError = require("./utils/ExpressError.js");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const flash = require("connect-flash");
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");
const Listing = require("./models/listing.js");
const Booking = require("./models/booking.js");
const ReservationSlot = require("./models/reservationSlot.js");
const { csrfToken, validateCsrf } = require("./middleware.js");

const listingRouter = require("./routes/listing.js");
const bookingRouter = require("./routes/booking");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");


const dbUrl = process.env.ATLASDB_URL;
const sessionSecret = process.env.SESSION_SECRET;

if (!dbUrl) throw new Error("ATLASDB_URL is missing. Copy .env.example to .env and configure it.");
if (!sessionSecret) throw new Error("SESSION_SECRET is missing. Copy .env.example to .env and configure it.");

if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

mongoose.connection.on("error", (err) => console.error("❌ MongoDB error:", err));

app.engine("ejs", ejsMate);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});

app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(express.json({ limit: "100kb" }));
app.use(methodOverride(req => {
  if(req.method === "POST" && typeof req.query._method === "string" && ["PUT","DELETE"].includes(req.query._method.toUpperCase())) return req.query._method.toUpperCase();
}));
app.use(express.static(path.join(__dirname, "public"), { maxAge: "7d" }));

const store = MongoStore.create({
  mongoUrl: dbUrl,
  crypto: { secret: sessionSecret },
  touchAfter: 24 * 3600,
});
store.on("error", (e) => console.error("❌ SESSION STORE ERROR", e));

app.use(session({
  store,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  },
}));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use((req,res,next)=>{res.locals.currUser=req.user;res.locals.hasPendingBooking=false;res.locals.success=[];res.locals.error=[];next();});
app.use(csrfToken);
app.use((req, res, next) => {
  // Multipart requests are parsed by multer at the route level before the
  // route-level CSRF middleware validates their body token.
  if (req.is("multipart/form-data") && ((req.method === "POST" && req.path === "/listings") || (req.method === "PUT" && /^\/listings\/[a-f0-9]{24}$/i.test(req.path)))) return next();
  return validateCsrf(req, res, next);
});

app.use(async (req, res, next) => {
  res.locals.success = req.flash("success");
  res.locals.error = req.flash("error");
  res.locals.currUser = req.user;
  res.locals.hasPendingBooking = false;

  if (req.user) {
    try {
      const listingIds = await Listing.find({ owner: req.user._id }).distinct("_id");
      res.locals.hasPendingBooking = Boolean(await Booking.exists({
        listing: { $in: listingIds },
        status: "pending",
        $or: [
          { pendingExpiresAt: { $gt: new Date() } },
          { pendingExpiresAt: null, createdAt: { $gt: new Date(Date.now() - 30 * 60 * 1000) } },
        ],
      }));
    } catch (err) {
      console.error("Notification Error:", err.message);
    }
  }
  next();
});

app.use("/assistant", require("./routes/assistant"));
app.use("/listings", listingRouter);
app.use("/bookings", bookingRouter);
app.use("/listings/:id/bookings", bookingRouter);
app.use("/listings/:id/reviews", reviewRouter);
app.use("/", userRouter);

app.get("/", (req, res) => res.redirect("/listings"));

app.all("*", (req, res, next) => {
  console.log("404 Route:", req.method, req.path);
  next(new ExpressError(404, "Page Not Found"));
});

app.use((err, req, res, next) => {
  console.error(err);
  const statusCode = err.statusCode || (["ValidationError","CastError"].includes(err.name) ? 400 : 500);
  const message = statusCode >= 500 ? "Something went wrong. Please try again." : (err.message || "Something went wrong");
  res.status(statusCode).render("error.ejs", { message });
});

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    await mongoose.connect(dbUrl);
    await ReservationSlot.init();
    await require("./models/propertyChunk").init();
    await require("./models/notificationJob").init();
    await Booking.init();
    await require("./models/review").init();
    await User.init();
    require("./jobs/feedbackReminder");
    const {drain} = require("./services/notifications");
    if (process.env.RAG_AUTO_INDEX === "true") require("node-cron").schedule("* * * * *", () => require("./services/rag").refreshNextListing().catch(e=>console.error("AI indexing failed",e.statusCode||e.name)), {noOverlap:true});
    require("node-cron").schedule("* * * * *", () => drain().catch(e=>console.error("Notification worker error",e.name)), {noOverlap:true});
    console.log("✅ MongoDB connected and booking uniqueness index is ready");
    app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err);
    process.exit(1);
  }
}

startServer();

module.exports = app;
