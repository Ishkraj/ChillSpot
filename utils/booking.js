const ReservationSlot = require("../models/reservationSlot");
const Booking = require("../models/booking");

const DAY_MS = 24 * 60 * 60 * 1000;
const PENDING_HOLD_MINUTES = 30;

function parseDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function getBookingDays(start, end) {
  const days = [];
  for (let cursor = new Date(start); cursor < end; cursor = new Date(cursor.getTime() + DAY_MS)) {
    days.push(new Date(cursor));
  }
  return days;
}

function calculateTotalPrice({ pricingType, dailyPrice, monthlyPrice, days }) {
  const daily = Number(dailyPrice);
  const monthly = Number(monthlyPrice);

  if (!Number.isFinite(days) || days <= 0) throw new Error("Invalid booking duration");

  if (pricingType === "Monthly") {
    if (!Number.isFinite(monthly) || monthly <= 0) throw new Error("Monthly price is not configured");
    return Math.ceil(days / 30) * monthly;
  }

  if (pricingType === "Both") {
    if (days >= 30) {
      if (!Number.isFinite(monthly) || monthly <= 0) throw new Error("Monthly price is not configured");
      const months = Math.floor(days / 30);
      const extraDays = days % 30;
      const extra = extraDays === 0 ? 0 : (() => {
        if (!Number.isFinite(daily) || daily <= 0) throw new Error("Daily price is not configured");
        return extraDays * daily;
      })();
      return months * monthly + extra;
    }

    if (!Number.isFinite(daily) || daily <= 0) throw new Error("Daily price is not configured");
    return days * daily;
  }

  if (!Number.isFinite(daily) || daily <= 0) throw new Error("Daily price is not configured");
  return days * daily;
}

async function hasLegacyConflict({ listingId, start, end, excludeBookingId, session }) {
  const now = new Date();
  const query = {
    listing: listingId,
    ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
    checkIn: { $lt: end },
    checkOut: { $gt: start },
    $or: [
      { status: "confirmed" },
      {
        status: "pending",
        $or: [
          { pendingExpiresAt: { $gt: now } },
          { pendingExpiresAt: null, createdAt: { $gt: new Date(now.getTime() - PENDING_HOLD_MINUTES * 60 * 1000) } },
        ],
      },
    ],
  };

  return Booking.exists(query).session(session || null);
}

async function reserveCalendarDays({ listingId, bookingId, start, end, expiresAt = null }) {
  const dates = getBookingDays(start, end);
  const docs = dates.map((date) => ({
    listing: listingId,
    date,
    booking: bookingId,
    expiresAt,
  }));

  try {
    await ReservationSlot.insertMany(docs, { ordered: true });
    return docs;
  } catch (error) {
    // Roll back slots inserted by this request if another request won a day.
    await ReservationSlot.deleteMany({ booking: bookingId });
    throw error;
  }
}

async function releaseBookingSlots(bookingId) {
  await ReservationSlot.deleteMany({ booking: bookingId });
}

function isDuplicateKeyError(error) {
  if (!error) return false;
  if (error.code === 11000) return true;
  if (Array.isArray(error.writeErrors) && error.writeErrors.some((entry) => entry.code === 11000)) return true;
  return false;
}

module.exports = {
  DAY_MS,
  PENDING_HOLD_MINUTES,
  parseDateOnly,
  getBookingDays,
  calculateTotalPrice,
  hasLegacyConflict,
  reserveCalendarDays,
  releaseBookingSlots,
  isDuplicateKeyError,
};
