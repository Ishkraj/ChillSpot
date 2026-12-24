const mongoose = require("mongoose");
const { Schema } = mongoose;

const reservationSlotSchema = new Schema(
  {
    listing: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
      index: true,
    },
    date: {
      type: Date,
      required: true,
    },
    booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: false,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// The unique compound index is the concurrency guard: one listing can have
// only one reservation owner for a given calendar day.
reservationSlotSchema.index({ listing: 1, date: 1 }, { unique: true });
reservationSlotSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
reservationSlotSchema.index({ booking: 1 });

module.exports = mongoose.model("ReservationSlot", reservationSlotSchema);
