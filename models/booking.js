const mongoose = require("mongoose");

const { Schema } = mongoose;

const feedbackSchema = new Schema(
  {
    rating: { type: Number, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000 },
    submittedAt: Date,
  },
  { _id: false }
);

const bookingSchema = new Schema(
  {
    listing: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
      index: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, required: true },
    guests: { type: Number, required: true, min: 1, integer: true },
    totalPrice: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "rejected", "expired"],
      default: "pending",
      index: true,
    },
    pendingExpiresAt: { type: Date, default: null, index: true },
    address: { type: String, trim: true },
    hostBehaviorEmailClaimedAt: Date,
    propertyAccuracyEmailClaimedAt: Date,
    hostBehaviorEmailSent: { type: Boolean, default: false },
    propertyAccuracyEmailSent: { type: Boolean, default: false },
    hostBehaviorFeedback: feedbackSchema,
    propertyAccuracyFeedback: feedbackSchema,
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

bookingSchema.index({ user: 1, createdAt: -1 });
bookingSchema.index({ listing: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ listing: 1, pendingExpiresAt: 1 });

bookingSchema.pre("validate", function (next) {
  if (this.checkIn && this.checkOut && this.checkOut <= this.checkIn) {
    return next(new Error("Check-out must be after check-in"));
  }
  next();
});

module.exports = mongoose.model("Booking", bookingSchema);
