(function (global) {
  'use strict';
  const parts = new Map(); let textPromise;
  function htmlText(html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    template.content.querySelectorAll('script,style,iframe,object,embed,svg,math').forEach(node => node.remove());
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const segments = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) segments.push(node.nodeValue);
    return segments.join(' ').replace(/\s+/g, ' ').trim();
  }
  function loadPart(part) {
    const p = String(part);
    if(!/^\d{1,3}$/.test(p))return Promise.reject(new Error('رقم كتاب غير صحيح'));
    if(!parts.has(p)){const pending=fetch('./Books/part'+p+'.json').then(r=>{if(!r.ok)throw new Error('تعذر فتح الكتاب');return r.json();});parts.set(p,pending);pending.catch(()=>{if(parts.get(p)===pending)parts.delete(p);});}
    return parts.get(p);
  }
  function loadTexts(){
    if(!textPromise){const pending=fetch('./texts.json').then(r=>{if(!r.ok)throw new Error('تعذر فتح المتون');return r.json();});textPromise=pending;pending.catch(()=>{if(textPromise===pending)textPromise=undefined;});}
    return textPromise;
  }
  function sourceKey(hit){ return String(hit.type==='t'?'T':'Q')+'-'+String(hit.part)+'-'+String(hit.id)+'-'+Number(hit.qi||0); }
  const digitsOf=x=>String(x??'').replace(/[\u0660-\u0669\u06f0-\u06f9]/g,d=>{const c=d.charCodeAt(0);return String(c>=0x6f0?c-0x6f0:c-0x660);});
  const samePart=(a,b)=>digitsOf(a)===digitsOf(b);
  async function resolve(hit){
    let question='',answer='',footnotes='',original;
    if(hit.type==='t'){
      const arr=await loadTexts();original=arr.find(x=>String(x.id)===String(hit.id) && samePart(x.part,hit.part));
      if(!original)throw new Error('المصدر لم يعد موجودًا في مكتبة التطبيق');
      answer=htmlText(original.content); footnotes=String(original.footnotes||'');
    } else {
      const arr=await loadPart(hit.part);
      original=arr.find(x=>String(x.id)===String(hit.id));
      if(!original)throw new Error('المسألة لم تعد موجودة في مكتبة التطبيق');
      const pair=Array.isArray(original.qa) ? original.qa[Number(hit.qi||0)] : undefined;
      if(!pair)throw new Error('المصدر غير متاح');
      question=String(pair.q||''); answer=String(pair.a||'');footnotes=String(original.footnotes||'');
    }
    const subquestion=Array.isArray(original.qa)&&original.qa.length>1?` — السؤال الفرعي ${Number(hit.qi||0)+1} من ${original.qa.length}`:'';
    const label=hit.type==='t' ? `${hit.title} — نص من الكتاب` : `${hit.title} — مسألة ${original.order??''}${subquestion}`;
    const normalize=x=>String(x||'').replace(/\s+/g,' ').trim();
    const originalText=normalize(answer),snippet=normalize(hit.snippet||'');
    if(!snippet||!originalText.includes(snippet)){
      const error=new Error('المقتطف المسترجع غير مطابق للنص الأصلي؛ استُبعد المصدر.');
      error.code='SOURCE_MISMATCH';throw error;
    }
    const excerpt=snippet;
    const heading=global.ManhajLibrary?.displayHeadingTitle
      ? global.ManhajLibrary.displayHeadingTitle(hit.heading||'')
      : (hit.heading||'');
    return {key:sourceKey(hit),type:hit.type,id:String(hit.id),part:String(hit.part),qi:Number(hit.qi||0),title:hit.title,label,heading,question,answer,footnotes,excerpt};
  }
  global.ManhajAssistantSources={resolve,sourceKey};
})(window);
