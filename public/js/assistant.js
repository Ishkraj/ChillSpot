'use strict';
(() => {
  const form = document.getElementById('ai-form');
  if (!form) return;
  const thread = document.getElementById('ai-thread'), question = document.getElementById('ai-question'), send = document.getElementById('ai-send'), reset = document.getElementById('ai-reset'), status = document.getElementById('ai-status');
  const welcome = document.getElementById('ai-welcome');
  const filterKeys = ['location','budget','guests','checkIn','checkOut'];
  let history = [], busy = false;
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
  function bottom() { thread.scrollTop = thread.scrollHeight; }
  // Small, deliberately limited Markdown renderer. Model output is always text, never HTML.
  function inline(node, text) {
    for (const part of String(text).split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)) {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) node.append(el('strong','',part.slice(2,-2)));
      else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) node.append(el('code','',part.slice(1,-1)));
      else node.append(document.createTextNode(part));
    }
  }
  function markdown(node,text) {
    let list = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim(); if (!line) { list = null; continue; }
      const bullet = line.match(/^[-*]\s+(.+)$/), ordered = line.match(/^\d+\.\s+(.+)$/);
      if (bullet || ordered) { const tag = bullet ? 'ul' : 'ol'; if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag); node.append(list); } const item = el('li'); inline(item,(bullet||ordered)[1]); list.append(item); continue; }
      list = null; const heading = line.match(/^#{1,6}\s+(.+)$/); const p = el(heading?'h3':'p'); inline(p,heading?heading[1]:line); node.append(p);
    }
  }
  function cards(node, sources) {
    if (!Array.isArray(sources)) return;
    const grid = el('div','ai-sources');
    for (const s of sources.slice(0,6)) {
      if (!s || !/^[a-f\d]{24}$/i.test(s.id)) continue;
      const card = el('article','ai-card');
      if (typeof s.image === 'string') { try { const url = new URL(s.image); if (url.protocol === 'https:' && url.hostname === 'res.cloudinary.com') { const img = el('img'); img.src = url.href; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.addEventListener('error',()=>img.remove()); card.append(img); } } catch {} }
      const body = el('div','ai-card-body'); body.append(el('div','ai-card-title',s.title||'Property'));
      if (s.location) body.append(el('div','ai-card-meta',s.location));
      const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
      if (typeof s.price === 'number' && s.price > 0 && s.pricingType !== 'Monthly') body.append(el('div','ai-card-price',money(s.price)+' / night'));
      else if (typeof s.monthlyPrice === 'number' && s.monthlyPrice > 0) body.append(el('div','ai-card-price',money(s.monthlyPrice)+' / month'));
      if (typeof s.totalPrice === 'number') body.append(el('div','ai-card-meta',money(s.totalPrice)+' total for selected dates'));
      const link=el('a','ai-card-link','View property →'); link.href='/listings/'+s.id; body.append(link); card.append(body); grid.append(card);
    }
    if(grid.children.length) {node.append(el('div','ai-source-label','Properties referenced in this answer — not necessarily matches for every preference'));node.append(grid);}
  }
  function message(role,text) {
    welcome.hidden=true; const row=el('div','ai-message '+role), content=el('div','ai-content');
    if(role==='assistant') row.append(el('span','ai-avatar','✦'));
    row.append(content); if(text) {if(role==='user') content.textContent=text;else markdown(content,text);} thread.append(row); bottom(); return content;
  }
  function summarize(){const n=filterKeys.filter(k=>form.elements[k].value).length;document.getElementById('ai-filter-summary').textContent=n?`${n} active`:'Optional';}
  function resize(){question.style.height='auto';question.style.height=Math.min(question.scrollHeight,140)+'px';}
  form.addEventListener('input',()=>{summarize();resize();});
  document.getElementById('ai-clear').addEventListener('click',()=>{filterKeys.forEach(k=>form.elements[k].value='');history=[];summarize();status.textContent='Filters cleared. Previous context reset.';});
  reset.addEventListener('click',()=>{if(busy)return;history=[];thread.querySelectorAll('.ai-message').forEach(n=>n.remove());welcome.hidden=false;question.value='';filterKeys.forEach(k=>form.elements[k].value='');summarize();resize();status.textContent='';question.focus();});
  form.querySelectorAll('[data-question]').forEach(btn=>btn.addEventListener('click',()=>{question.value=btn.dataset.question;form.requestSubmit();}));
  question.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!busy)form.requestSubmit();}});
  form.addEventListener('submit',async e=>{
    e.preventDefault(); if(busy)return;const text=question.value.trim();if(text.length<3)return;
    const body=Object.fromEntries(new FormData(form));body.question=text;body.history=history.slice(-6);for(const k of ['budget','guests'])if(!body[k])delete body[k];
    busy=true;send.disabled=reset.disabled=true;document.getElementById('ai-clear').disabled=true;filterKeys.forEach(k=>form.elements[k].disabled=true);status.textContent='Searching ChillSpot listings…';message('user',text);question.value='';resize();
    const content=message('assistant');const dots=el('div','ai-thinking');dots.setAttribute('aria-label','Thinking');for(let i=0;i<3;i++)dots.append(el('span'));content.append(dots);bottom();
    try{
      const res=await fetch('/assistant/ask',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
      if(!res.headers.get('content-type')?.includes('application/json'))throw new Error('Non JSON response');
      const data=await res.json();content.replaceChildren();const answer=typeof data.answer==='string'?data.answer:'Unable to answer.';markdown(content,answer);cards(content,data.sources);
      if(res.ok){history.push({role:'user',text},{role:'assistant',text:answer.slice(0,2000)});history=history.slice(-6);if(data.appliedFilters){for(const k of ['location','budget','guests'])if(data.appliedFilters[k]!=null)form.elements[k].value=data.appliedFilters[k];summarize();}status.textContent='';}else{status.textContent='Request could not be completed. You can retry.';question.value=text;resize();}
    }catch{content.replaceChildren();markdown(content,'Could not reach the assistant. Check your connection or sign in again, then retry.');question.value=text;resize();status.textContent='Request failed.';}
    finally{busy=false;send.disabled=reset.disabled=false;document.getElementById('ai-clear').disabled=false;filterKeys.forEach(k=>form.elements[k].disabled=false);bottom();question.focus();}
  });
})();
