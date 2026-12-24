const mongoose = require('mongoose');
const Booking = require('../models/booking');
const Slot = require('../models/reservationSlot');
const {enqueue} = require("./notifications");
const User = require("../models/user");
const Listing = require('../models/listing');
const {getBookingDays, hasLegacyConflict} = require('../utils/booking');
const HOLD = 30 * 60 * 1000;
function active(now) { return {$or:[{pendingExpiresAt:{$gt:now}},{pendingExpiresAt:null,createdAt:{$gt:new Date(+now-HOLD)}}]}; }
function overdue(now) { return {$or:[{pendingExpiresAt:{$lte:now}},{pendingExpiresAt:null,createdAt:{$lte:new Date(+now-HOLD)}}]}; }
async function transaction(fn) { return mongoose.connection.transaction(fn); }
async function transition(id, owner, target) {
  return transaction(async session => {
    const now = new Date();
    const current = await Booking.findById(id).session(session);
    if (!current || current.status !== 'pending') return null;
    const listing = await Listing.findById(current.listing).session(session);
    if (target !== 'expired' && (!listing || !listing.owner || !listing.owner.equals(owner))) return null;
    const updated = await Booking.findOneAndUpdate({_id:id,status:'pending',...(target==='expired'?overdue(now):active(now))}, {$set:{status:target,pendingExpiresAt:null,...(target==='confirmed'?{address:listing.location}:{})}}, {new:true,session});
    if (!updated) return null;
    if (target === 'confirmed') {
      if (await hasLegacyConflict({listingId:current.listing,start:current.checkIn,end:current.checkOut,excludeBookingId:id,session})) throw Object.assign(new Error('Dates are no longer available'),{statusCode:409});
      // Preserve existing unique slots and fill missing legacy nights atomically.
      const days=getBookingDays(current.checkIn,current.checkOut);
      const existing=await Slot.find({booking:id,listing:current.listing}).session(session).lean();
      const owned=new Set(existing.map(s=>+s.date));
      const missing=days.filter(date=>!owned.has(+date));
      await Slot.updateMany({booking:id,listing:current.listing},{$set:{expiresAt:null}},{session});
      if(missing.length) await Slot.insertMany(missing.map(date=>({listing:current.listing,date,booking:id,expiresAt:null})),{session});
    } else await Slot.deleteMany({booking:id},{session});
    const guest=await User.findById(current.user).select('email username').session(session);
    if(guest?.email && listing) await enqueue(id,target,{guestEmail:guest.email,guestName:guest.username,listingTitle:listing.title,address:listing.location,mapLink:listing.mapLink,checkIn:current.checkIn,checkOut:current.checkOut,guests:current.guests,totalPrice:current.totalPrice},session);
    return updated;
  });
}
async function expirePendingBookings() {
  const rows = await Booking.find({status:'pending',...overdue(new Date())}).select('_id').limit(200).lean();
  for (const row of rows) await transition(row._id,null,'expired');
}
module.exports={active,overdue,transaction,transition,expirePendingBookings};
