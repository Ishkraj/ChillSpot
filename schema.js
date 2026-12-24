const Joi = require("joi");

const price = Joi.number().min(1).max(100000000);

module.exports.listingSchema = Joi.object({
  _csrf: Joi.string().optional(),
  listing: Joi.object({
    title: Joi.string().trim().min(3).max(120).required(),
    description: Joi.string().trim().min(20).max(5000).required(),
    amenities: Joi.string().trim().max(2000).allow("").optional(),
    houseRules: Joi.string().trim().max(2000).allow("").optional(),
    cancellationPolicy: Joi.string().trim().max(2000).allow("").optional(),
    pricingType: Joi.string().valid("Daily", "Monthly", "Both").required(),
    price: price.allow(null, "").optional(),
    monthlyPrice: price.allow(null, "").optional(),
    isInstantBook: Joi.boolean().optional(),
    location: Joi.string().trim().min(2).max(200).required(),
    mapLink: Joi.string().uri({ scheme: ["http", "https"] }).required(),
    category: Joi.string().trim().min(2).max(80).required(),
    country: Joi.string().trim().min(2).max(80).required(),
    maxGuests: Joi.number().integer().min(1).max(50).required(),
  })
    .required()
    .custom((value, helpers) => {
      if (["Daily", "Both"].includes(value.pricingType) && (!value.price || Number(value.price) <= 0)) {
        return helpers.message({ custom: "Daily price is required for this pricing type" });
      }
      if (["Monthly", "Both"].includes(value.pricingType) && (!value.monthlyPrice || Number(value.monthlyPrice) <= 0)) {
        return helpers.message({ custom: "Monthly price is required for this pricing type" });
      }
      return value;
    })
    .messages({ "custom": "{{#message}}" }),

  deleteImages: Joi.alternatives().try(
    Joi.array().items(Joi.string().max(500)),
    Joi.string().allow("")
  ).optional(),
});

module.exports.reviewSchema = Joi.object({
  _csrf: Joi.string().optional(),
  review: Joi.object({
    rating: Joi.number().integer().min(1).max(5).required(),
    comment: Joi.string().trim().min(2).max(2000).required(),
  }).required(),
});

module.exports.feedbackSchema = Joi.object({
  _csrf: Joi.string().optional(),
  rating: Joi.number().integer().min(1).max(5).required(),
  comment: Joi.string().trim().max(1000).allow("").default(""),
});
