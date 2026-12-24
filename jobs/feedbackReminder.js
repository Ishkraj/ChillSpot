const cron = require("node-cron");

const Booking = require("../models/booking");
const ReservationSlot = require("../models/reservationSlot");

const {
  sendHostBehaviorFeedbackEmail,
  sendPropertyAccuracyFeedbackEmail
} = require("../utils/sendEmail");




// Release expired manual-approval holds so abandoned requests do not block dates.
const {expirePendingBookings} = require("../services/bookingState");

// ===============================
// CHECK-IN / CHECK-OUT FEEDBACK
// ===============================
async function sendFeedbackReminders() {
  try {

    console.log("🧪 Feedback reminder test started...");

    const now = new Date();

    console.log(
      "Current server date:",
      now.toString()
    );

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);


    // ==========================================
    // CHECK-IN TODAY
    // ==========================================

    const checkInBookings = await Booking.find({
      status: "confirmed",

      checkIn: {
        $gte: startOfToday,
        $lte: endOfToday
      },

      hostBehaviorEmailSent: { $ne: true },
      $or: [
        { hostBehaviorEmailClaimedAt: null },
        { hostBehaviorEmailClaimedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } }
      ]

    })
      .populate("listing")
      .populate("user");


    console.log(
      "📥 Check-in bookings found:",
      checkInBookings.length
    );


    for (const booking of checkInBookings) {

      const claimed = await Booking.findOneAndUpdate(
        { _id: booking._id, hostBehaviorEmailSent: { $ne: true }, $or: [{ hostBehaviorEmailClaimedAt: null }, { hostBehaviorEmailClaimedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } }] },
        { $set: { hostBehaviorEmailClaimedAt: new Date() } },
        { new: true }
      );
      if (!claimed) continue;

      if (!booking.user?.email || !booking.listing) {

        console.log(
          `⚠️ Missing user email or listing for booking ${booking._id}`
        );
        await Booking.findByIdAndUpdate(booking._id, { $set: { hostBehaviorEmailClaimedAt: null } });
        continue;
      }


      console.log(
        `📧 Sending host behaviour email for booking ${booking._id}...`
      );


      const emailSent =
        await sendHostBehaviorFeedbackEmail({

          guestEmail:
            booking.user.email,

          guestName:
            booking.user.username,

          listingTitle:
            booking.listing.title

        });


      // Only mark as sent if email was successful
      if (emailSent) {

        await Booking.findByIdAndUpdate(booking._id, { $set: { hostBehaviorEmailSent: true, hostBehaviorEmailClaimedAt: null } });


        console.log(
          `✅ Host feedback email processed for booking ${booking._id}`
        );

      } else {

        await Booking.findByIdAndUpdate(booking._id, { $set: { hostBehaviorEmailClaimedAt: null } });
        console.log(
          `❌ Host feedback email failed for booking ${booking._id}`
        );

      }
    }


    // ==========================================
    // CHECK-OUT TODAY
    // ==========================================

    const checkOutBookings = await Booking.find({
      status: "confirmed",

      checkOut: {
        $gte: startOfToday,
        $lte: endOfToday
      },

      propertyAccuracyEmailSent: { $ne: true },
      $or: [
        { propertyAccuracyEmailClaimedAt: null },
        { propertyAccuracyEmailClaimedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } }
      ]

    })
      .populate("listing")
      .populate("user");


    console.log(
      "📤 Check-out bookings found:",
      checkOutBookings.length
    );


    for (const booking of checkOutBookings) {

      const claimed = await Booking.findOneAndUpdate(
        { _id: booking._id, propertyAccuracyEmailSent: { $ne: true }, $or: [{ propertyAccuracyEmailClaimedAt: null }, { propertyAccuracyEmailClaimedAt: { $lt: new Date(Date.now() - 15 * 60 * 1000) } }] },
        { $set: { propertyAccuracyEmailClaimedAt: new Date() } },
        { new: true }
      );
      if (!claimed) continue;

      if (!booking.user?.email || !booking.listing) {

        console.log(
          `⚠️ Missing user email or listing for booking ${booking._id}`
        );

        await Booking.findByIdAndUpdate(booking._id, { $set: { propertyAccuracyEmailClaimedAt: null } });
        continue;
      }


      console.log(
        `📧 Sending property accuracy email for booking ${booking._id}...`
      );


      const emailSent =
        await sendPropertyAccuracyFeedbackEmail({

          guestEmail:
            booking.user.email,

          guestName:
            booking.user.username,

          listingTitle:
            booking.listing.title

        });


      // Only mark as sent if email was successful
      if (emailSent) {

        await Booking.findByIdAndUpdate(booking._id, { $set: { propertyAccuracyEmailSent: true, propertyAccuracyEmailClaimedAt: null } });


        console.log(
          `✅ Property feedback email processed for booking ${booking._id}`
        );

      } else {
        await Booking.findByIdAndUpdate(booking._id, { $set: { propertyAccuracyEmailClaimedAt: null } });
        console.log(
          `❌ Property feedback email failed for booking ${booking._id}`
        );

      }
    }


    console.log(
      "✅ Feedback reminder process completed."
    );

  } catch (error) {

    console.log(
      "❌ Feedback reminder error:",
      error
    );

  }
}


// ==========================================
// RUN EVERY DAY AT 9:00 AM
// ==========================================
cron.schedule("* * * * *", () => expirePendingBookings().catch((error) => console.error("Booking expiry error:", error.name)), {noOverlap:true});

cron.schedule("0 9 * * *", () => {

  console.log(
    "🔔 Running ChillSpot feedback reminder..."
  );

  sendFeedbackReminders();

});


module.exports = {
  sendFeedbackReminders,
  expirePendingBookings
};