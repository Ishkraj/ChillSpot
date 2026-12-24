const mongoose = require("mongoose");
const { Schema } = mongoose;

const reviewSchema = new Schema({
  listing: {
    type: Schema.Types.ObjectId,
    ref: "Listing",
    required: true,
    index: true,
  },
  comment: { type: String, trim: true, maxlength: 2000 },
  rating: { type: Number, min: 1, max: 5, required: true },
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  createdAt: { type: Date, default: Date.now },
});

reviewSchema.index({ listing: 1, author: 1 }, { unique: true });
reviewSchema.index({ listing: 1, createdAt: -1 });

module.exports = mongoose.model("Review", reviewSchema);
