// Only run against a disposable MongoDB replica set. Creates/drops a random test DB.
require('dotenv').config();
const test=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const Listing=require('../models/listing');
const Booking=require('../models/booking');
const Slot=require('../models/reservationSlot');
const Job=require('../models/notificationJob');
const User=require('../models/user');
const {transaction,transition}=require('../services/bookingState');
const {getBookingDays}=require('../utils/booking');
test('replica-set integration: concurrent reservations, double confirm, expiry and outbox',{skip:!process.env.MONGO_TEST_URL,timeout:120000},async()=>{
  const dbName='chillspot_test_'+new mongoose.Types.ObjectId();
  await mongoose.connect(process.env.MONGO_TEST_URL,{dbName,serverSelectionTimeoutMS:10000});
  try{
    await Promise.all([Listing.init(),Booking.init(),Slot.init(),Job.init(),User.init()]);
    const host=await User.create({username:'host',email:'host@example.test',isVerified:true});
    const guest=await User.create({username:'guest',email:'guest@example.test',isVerified:true});
    const listing=await Listing.create({title:'Test villa',owner:host._id,price:1000,maxGuests:4});
    const start=new Date('2035-01-10'),end=new Date('2035-01-15');
    async function create(expires){return transaction(async session=>{
      const [b]=await Booking.create([{listing:listing._id,user:guest._id,checkIn:start,checkOut:end,guests:1,totalPrice:5000,status:'pending',pendingExpiresAt:expires}],{session});
      await Slot.insertMany(getBookingDays(start,end).map(date=>({listing:listing._id,date,booking:b._id,expiresAt:expires})),{session});return b;
    });}
    const results=await Promise.allSettled([create(new Date(Date.now()+1800000)),create(new Date(Date.now()+1800000))]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const booking=results.find(r=>r.status==='fulfilled').value;
    assert.equal(await Booking.countDocuments(),1);
    const confirms=await Promise.all([transition(booking._id,host._id,'confirmed'),transition(booking._id,host._id,'confirmed')]);
    assert.equal(confirms.filter(Boolean).length,1);
    assert.equal(await Slot.countDocuments({booking:booking._id,expiresAt:null}),5);
    assert.equal(await Job.countDocuments({kind:'confirmed'}),1);
    assert.equal(await transition(booking._id,null,'expired'),null);
    await Slot.deleteMany({booking:booking._id});await Booking.deleteOne({_id:booking._id});
    const stale=await create(new Date(Date.now()-1000));
    assert.equal(await transition(stale._id,host._id,'confirmed'),null);
    assert.ok(await transition(stale._id,null,'expired'));
    assert.equal(await Slot.countDocuments({booking:stale._id}),0);
    assert.equal(await Job.countDocuments({kind:'expired'}),1);
  }finally{await mongoose.connection.dropDatabase();await mongoose.disconnect();}
});
