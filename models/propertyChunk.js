const mongoose = require('mongoose');
const schema = new mongoose.Schema({listing:{type:mongoose.Schema.Types.ObjectId,ref:'Listing',required:true},version:{type:String,required:true},ordinal:{type:Number,required:true},text:{type:String,required:true},embedding:{type:[Number],required:true}},{timestamps:true});
schema.index({listing:1,version:1,ordinal:1},{unique:true});
module.exports=mongoose.model('PropertyChunk',schema);
