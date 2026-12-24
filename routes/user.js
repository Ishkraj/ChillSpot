const express = require("express");
const router = express.Router();

const User = require("../models/user.js");
const passport = require("passport");
const wrapAsync = require("../utils/wrapAsync.js");

const { saveRedirectUrl, isLoggedIn, validateCsrf, rateLimit } = require("../middleware.js");
const userController = require("../controllers/user.js");


// ======================
// SIGNUP
// ======================
router
  .route("/signup")
  .get(userController.renderSignupForm)
  .post(rateLimit({ windowMs: 10 * 60_000, max: 5 }), validateCsrf, wrapAsync(userController.signup));


// ======================
// OTP VERIFY (NEW)
// ======================
router
  .route("/verify-otp")
  .get(userController.renderOTP)
  .post(rateLimit({ windowMs: 10 * 60_000, max: 10 }), validateCsrf, wrapAsync(userController.verifyOTP));


// ======================
// LOGIN
// ======================
router
  .route("/login")
  .get(userController.renderLoginForm)
  .post(
    rateLimit({ windowMs: 10 * 60_000, max: 10 }),
    validateCsrf,
    saveRedirectUrl,
    passport.authenticate("local", {
      failureRedirect: "/login",
      failureFlash: true,
    }),
    userController.Login
  );


// ======================
// LOGOUT
// ======================
router.post("/logout", isLoggedIn, validateCsrf, userController.Logout);


// ======================
// PROFILE
// ======================
router.get("/profile", isLoggedIn, (req, res) => {
  res.render("users/profile", {
    user: req.user,
  });
});


module.exports = router;
