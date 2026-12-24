const mongoose=require('mongoose');
const schema=new mongoose.Schema({key:{type:String,required:true,unique:true},kind:{type:String,enum:['request','confirmed','rejected','expired'],required:true},payload:{type:mongoose.Schema.Types.Mixed,required:true},status:{type:String,enum:['queued','sending','sent','failed'],default:'queued'},attempts:{type:Number,default:0},nextAttemptAt:{type:Date,default:Date.now},leaseUntil:Date,claim: String,lastError:String,sentAt:Date},{timestamps:true});
schema.index({status:1,nextAttemptAt:1,leaseUntil:1});
module.exports=mongoose.model('NotificationJob',schema);
