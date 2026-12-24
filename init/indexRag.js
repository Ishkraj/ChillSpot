require('dotenv').config();
const mongoose=require('mongoose');
const Listing=require('../models/listing');
const Chunk=require('../models/propertyChunk');
const {indexListing,fields}=require('../services/rag');
(async()=>{try{if(!process.env.ATLASDB_URL||!process.env.GEMINI_API_KEY)throw new Error('Configure database and Gemini credentials');await mongoose.connect(process.env.ATLASDB_URL);await Chunk.init();for await(const listing of Listing.find().select(fields).lean().cursor()){await indexListing(listing);console.log('Indexed',String(listing._id));}}catch(e){console.error('Indexing failed:',e.message);process.exitCode=1;}finally{await mongoose.disconnect();}})();
