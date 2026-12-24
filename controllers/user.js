const crypto = require("crypto");
const User = require("../models/user");
const { sendOTP } = require("../utils/sendEmail");

const hashOtp = (otp) => crypto.createHmac("sha256",process.env.SESSION_SECRET).update(String(otp)).digest("hex");

module.exports.renderSignupForm = (req, res) => res.render("users/signup.ejs");

module.exports.signup = async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!username || username.length < 3 || username.length > 40 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || password.length < 8 || password.length > 128) {
      req.flash("error", "Please provide a valid username, email and password (minimum 8 characters).");
      return res.redirect("/signup");
    }

    const existing = await User.findOne({ email });
    if (existing && !existing.isVerified && existing.otpExpires <= new Date()) await User.deleteOne({_id:existing._id,isVerified:false,otpExpires:{$lte:new Date()}});
    else if (existing) {
      req.flash("error", existing.isVerified ? "Email already registered" : "Email is already awaiting verification. Please use that account or contact support.");
      return res.redirect("/signup");
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const newUser = new User({
      username,
      email,
      isVerified: false,
      otpHash: hashOtp(otp),
      otpExpires: new Date(Date.now() + 5 * 60 * 1000),
    });

    const registeredUser = await User.register(newUser, password);
    try {
      await sendOTP(email, otp);
    } catch (emailError) {
      await User.findByIdAndDelete(registeredUser._id);
      throw emailError;
    }

    req.session.tempUser = registeredUser._id.toString();
    req.flash("success", "OTP sent to your email");
    res.redirect("/verify-otp");
  } catch (error) {
    console.error("Signup Error:", error);
    req.flash("error", "Signup or OTP sending failed. Please try again.");
    res.redirect("/signup");
  }
};

module.exports.renderOTP = (req, res) => res.render("users/verifyOtp.ejs");

module.exports.verifyOTP = async (req, res) => {
  try {
    const otp = String(req.body.otp || "").trim();
    const user = await User.findById(req.session.tempUser);

    if (!user) {
      req.flash("error", "Verification session expired");
      return res.redirect("/signup");
    }

    if (!/^\d{6}$/.test(otp) || !user.otpHash || !user.otpExpires || user.otpExpires <= new Date() || hashOtp(otp) !== user.otpHash) {
      req.flash("error", "Invalid or expired OTP");
      return res.redirect("/verify-otp");
    }

    const verified=await User.findOneAndUpdate({_id:user._id,isVerified:false,otpHash:hashOtp(otp),otpExpires:{$gt:new Date()}},{$set:{isVerified:true},$unset:{otpHash:1,otpExpires:1}});
    if(!verified){req.flash("error","OTP already used or expired");return res.redirect("/login");}

    delete req.session.tempUser;
    req.flash("success", "Account verified! Login now");
    res.redirect("/login");
  } catch (error) {
    console.error("OTP Error:", error);
    req.flash("error", "OTP verification failed");
    res.redirect("/verify-otp");
  }
};

module.exports.renderLoginForm = (req, res) => res.render("users/login.ejs");

module.exports.Login = async (req, res, next) => {
  if (!req.user.isVerified) {
    return req.logout((err) => {
      if (err) return next(err);
      req.flash("error", "Please verify OTP first");
      res.redirect("/login");
    });
  }

  const redirectUrl = typeof res.locals.redirectUrl === "string" && /^\/(?![\/\\])/.test(res.locals.redirectUrl) ? res.locals.redirectUrl : "/listings";
  delete req.session.redirectUrl;
  req.flash("success", "Welcome back to ChillSpot!");
  res.redirect(redirectUrl);
};

module.exports.Logout = (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.flash("success", "You are logged out!");
    res.redirect("/listings");
  });
};
