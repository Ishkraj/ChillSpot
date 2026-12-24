const router=require('express').Router();
const Joi=require('joi');
const {isLoggedIn,rateLimit}=require('../middleware');
const {search}=require('../services/rag');
const {autoFilters}=require('../services/assistantInput');
const {parseDateOnly}=require('../utils/booking');
const schema=Joi.object({question:Joi.string().trim().min(3).max(1000).required(),listingId:Joi.string().hex().length(24).allow(''),location:Joi.string().trim().max(100).allow(''),guests:Joi.number().integer().min(1).max(50),budget:Joi.number().positive().max(100000000),checkIn:Joi.string().allow(''),checkOut:Joi.string().allow(''),history:Joi.array().max(6).items(Joi.object({role:Joi.string().valid('user','assistant').required(),text:Joi.string().max(2000).required()})).default([]),_csrf:Joi.string().required()});
router.get('/',isLoggedIn,(req,res)=>res.render('assistant',{listingId:typeof req.query.listingId==='string'&&/^[a-f\d]{24}$/i.test(req.query.listingId)?req.query.listingId:''}));
router.post('/ask',isLoggedIn,rateLimit({windowMs:60000,max:6}),async(req,res)=>{
  const {error,value}=schema.validate(req.body);
  if(error) return res.status(400).json({answer:'Check your question and filters.'});
  if(value.checkIn||value.checkOut){const a=parseDateOnly(value.checkIn),b=parseDateOnly(value.checkOut),today=new Date();today.setUTCHours(0,0,0,0);if(!a||!b||a<today||b<=a||b-a>365*86400000)return res.status(400).json({answer:'Select valid future dates (maximum 365 nights).'});}
  try {const input=autoFilters(value);const result=await search(input);res.json({...result,appliedFilters:{location:input.location||null,budget:input.budget||null,guests:input.guests||null}});}catch(e){console.error('AI request failed:',e.statusCode||e.name);res.status(503).json({answer:'AI assistant is temporarily unavailable. Please try again or browse listings.'});}
});
module.exports=router;
