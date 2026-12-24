const crypto=require('node:crypto');
const Job=require('../models/notificationJob');
const mail=require('../utils/sendEmail');
const handlers={request:mail.sendNewBookingEmailToHost,confirmed:mail.sendBookingConfirmedEmail,rejected:mail.sendBookingRejectedEmail,expired:mail.sendBookingExpiredEmail};
async function enqueue(bookingId,kind,payload,session){await Job.updateOne({key:`${bookingId}:${kind}`},{$setOnInsert:{kind,payload}},{upsert:true,session,setDefaultsOnInsert:true});}
async function drain(){
  for(let i=0;i<20;i++){
    const now=new Date(),claim=crypto.randomUUID();
    const job=await Job.findOneAndUpdate({$or:[{status:'queued',nextAttemptAt:{$lte:now}},{status:'sending',leaseUntil:{$lte:now}}],attempts:{$lt:5}},{$set:{status:'sending',leaseUntil:new Date(+now+120000),claim},$inc:{attempts:1}},{new:true,sort:{nextAttemptAt:1}});
    if(!job) break;
    try{
      await handlers[job.kind](job.payload);
      await Job.updateOne({_id:job._id,claim,status:'sending'},{$set:{status:'sent',sentAt:new Date()},$unset:{payload:1,claim:1,leaseUntil:1,lastError:1}});
    }catch(e){
      await Job.updateOne({_id:job._id,claim,status:'sending'},{$set:{status:job.attempts>=5?'failed':'queued',nextAttemptAt:new Date(Date.now()+Math.min(3600000,60000*2**(job.attempts-1))),lastError:String(e.code||'EMAIL_ERROR').slice(0,100)},$unset:{claim:1,leaseUntil:1}});
    }
  }
  await Job.updateMany({status:'sending',leaseUntil:{$lte:new Date()},attempts:{$gte:5}},{$set:{status:'failed',lastError:'LEASE_EXPIRED'},$unset:{claim:1,leaseUntil:1}});
}
module.exports={enqueue,drain};
