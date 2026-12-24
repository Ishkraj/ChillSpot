'use strict';
// Conservative, deterministic extraction. Explicit form filters always take precedence.
function autoFilters(input) {
  const out = {...input};
  const text = input.question || '';
  if (!out.budget) {
    const match = text.match(/\b(?:under|below|up to|max(?:imum)?|budget(?: of)?)\s*(?:₹|rs\.?\s*|inr\s*)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand)?(?=\s*(?:per\s+night|\/night|a\s+night|nightly|for\s+\d{1,2}\s+(?:guests|people|adults|persons)|[,.!?]|$))/i);
    if (match) {const n=Number(match[1].replace(/,/g,''))*(match[2]?1000:1);if(Number.isFinite(n)&&n>0&&n<=100000000)out.budget=n;}
  }
  if (!out.guests) {const m=text.match(/\b(?:for\s+)?(\d{1,2})\s+(?:guests|people|adults|persons)\b/i);if(m&&+m[1]>=1&&+m[1]<=50)out.guests=+m[1];}
  // Only explicit location clauses terminated by known delimiters. Never infer from arbitrary prose.
  if (!out.location && !out.listingId) {const m=text.match(/\b(?:stays?|properties|villas?|hotels?|cottages?|rooms?|places?|accommodation)\s+(?:in|near)\s+([\p{L}][\p{L} .'-]{1,59}?)(?=\s+(?:under|below|with|for|within|and|near)\b|[,!?]|\s*$)/iu);if(m)out.location=m[1].trim().replace(/\.$/,'');}
  if (/^(?:uttrakhand|uttaranchal)$/i.test(out.location||''))out.location='Uttarakhand';
  return out;
}
function retrievalQuestion(input) {
  // Follow-up context only for short or explicitly referential questions. Never use old AI answers as facts.
  const q=input.question;
  const previous=(input.history||[]).filter(x=>x.role==='user').slice(-2).map(x=>x.text);
  return previous.length && (/\b(it|that|those|them|there|these|they|same|first|second|cheaper|one|ones)\b/i.test(q)||q.split(/\s+/).length<5) ? [...previous,q].join('\n').slice(-3000) : q;
}
module.exports={autoFilters,retrievalQuestion};
