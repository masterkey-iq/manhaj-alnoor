(function(global){
  'use strict';
  const digits=n=>String(n).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  const tidy=s=>String(s||'').replace(/\s+/g,' ').trim();
  function matchingQuote(source,raw){
    const quote=tidy(raw),original=tidy(source.answer||''),evidence=tidy(source.excerpt||'');
    return quote.length>=8&&quote.length<=950&&original.includes(quote)&&evidence.includes(quote)?quote:'';
  }
  function relevantExcerpt(source,paragraph,question){
    const excerpt=tidy(source.excerpt||''),answer=tidy(source.answer||'');
    if(!excerpt||!answer.includes(excerpt))return '';
    if(excerpt.length<=470)return excerpt;
    const terms=new Set(tidy(String(paragraph||'')+' '+String(question||'')).split(/[^\u0621-\u064a\w]+/).filter(x=>x.length>=4&&!['الذي','التي','وهذا','عليه','أيضا','المسألة'].includes(x)));
    let best=0,bestScore=-1;
    for(let start=0;start<excerpt.length;start+=170){
      const window=excerpt.slice(start,start+460);let score=0;
      for(const term of terms)if(window.includes(term))score+=Math.min(5,term.length);
      score-=start*.00015;
      if(score>bestScore){bestScore=score;best=start;}
    }
    const selected=excerpt.slice(best,best+460).trim();
    return (best?'…':'')+selected+(best+460<excerpt.length?'…':'');
  }
  function collectSupport(question,answer,sources){
    const out=new Map();
    for(const paragraph of (answer?.paragraphs||[])){
      for(const id of (paragraph.source_ids||[])){
        const source=sources.find(s=>s.shortId===id);if(!source)continue;
        if(!out.has(id))out.set(id,{source,passages:[],explicit:true});
        const info=out.get(id);
        const requested=Array.isArray(paragraph.support_quotes)?paragraph.support_quotes:[];
        const verified=requested.filter(x=>String(x?.source_id)===id).map(x=>matchingQuote(source,x?.quote)).filter(Boolean);
        const chosen=verified.length?verified: [relevantExcerpt(source,paragraph.text,question)].filter(Boolean);
        for(const value of chosen.slice(0,2))if(!info.passages.includes(value)&&info.passages.length<4)info.passages.push(value);
        if(!verified.length)info.explicit=false;
      }
    }
    return out;
  }
  const SECTION_DIVIDER='════════════════════════';
  const SOURCE_DIVIDER='────────────────────────';
  function formatExport(question,answer,sources){
    const lines=['مساعد منهج النور',SECTION_DIVIDER,'','سؤال المستخدم:',String(question||'').trim(),'',SECTION_DIVIDER,'','جواب المساعد:'];
    const collected=collectSupport(question,answer,sources);
    const cited=sources.filter(source=>collected.has(source.shortId));
    const displayNumber=new Map();
    cited.forEach((source,index)=>displayNumber.set(source.shortId,index+1));
    const displayRef=id=>'['+digits(displayNumber.get(id)??'')+']';
    for(const p of (answer?.paragraphs||[])){
      const marks=[];
      for(const id of p.source_ids||[]){if(collected.has(id))marks.push(displayRef(id));}
      if(p.kind==='derived')lines.push('[توضيح استنتاجي — ليس نصًا صريحًا]');
      lines.push(String(p.text||'').trim()+(marks.length?' '+marks.join(' '):''),'');
    }
    if(answer?.note)lines.push('تنبيه:',String(answer.note).trim(),'');
    if(answer?.kind==='derived'||answer?.kind==='mixed')lines.push('تنبيه: الأجزاء الاستنتاجية من صياغة المساعد، وليست نصوصًا حرفية من المرجع.','');
    if(cited.length){
      lines.push(SECTION_DIVIDER,'','المصادر الأصلية — السؤال والجواب كاملين:','');
      cited.forEach((source,index)=>{
        if(index>0)lines.push(SOURCE_DIVIDER,'');
        const info=collected.get(source.shortId);
        const ref=displayRef(source.shortId);
        lines.push(ref+' '+String(source.label||source.title||'المصدر').trim()+(source.heading?' — '+String(source.heading).trim():''),'');
        const originalQuestion=String(source.question||'').trim();
        const originalAnswer=String(source.answer||'').trim();
        if(source.type!=='t'&&originalQuestion)lines.push('السؤال الأصلي:',originalQuestion,'');
        if(originalAnswer)lines.push(source.type==='t'?'النص الأصلي:':'الجواب الأصلي:',originalAnswer,'');
        if(info&&info.passages.length){
          for(const passage of info.passages)lines.push((info.explicit?'العبارة الداعمة الموثقة: ':'مقتطف من الدليل الأصلي: ')+passage);
          lines.push('');
        }else if(!originalAnswer){
          lines.push('راجع النص الأصلي في التطبيق؛ لم يمكن تحديد مقتطف موثوق للنسخ.','');
        }
        const footnotes=String(source.footnotes||'').trim();
        if(footnotes)lines.push('الهوامش:',footnotes,'');
      });
    }
    lines.push(SECTION_DIVIDER,'','أُعدّ الجواب بواسطة مساعد منهج النور اعتمادًا على النصوص الموجودة في مكتبة التطبيق.');
    return lines.join('\n').trim();
  }
  async function copyText(text,doc=global.document,nav=global.navigator){
    if(nav?.clipboard && typeof nav.clipboard.writeText==='function'){
      try{await nav.clipboard.writeText(text);return;}catch(_error){}
    }
    if(!doc||typeof doc.execCommand!=='function')throw new Error('النسخ غير متاح');
    const focused=doc.activeElement;
    const selection=doc.getSelection?.();
    const ranges=[];
    if(selection)for(let i=0;i<selection.rangeCount;i++)ranges.push(selection.getRangeAt(i).cloneRange());
    const area=doc.createElement('textarea');
    area.value=text;area.readOnly=true;area.setAttribute('aria-hidden','true');area.setAttribute('tabindex','-1');
    area.style.cssText='position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
    (focused?.closest?.('dialog[open]') || doc.body).appendChild(area);
    let ok=false;
    try{area.focus({preventScroll:true});area.select();area.setSelectionRange(0,area.value.length);ok=doc.execCommand('copy');}
    finally{
      area.remove();
      try{selection?.removeAllRanges();ranges.forEach(range=>selection.addRange(range));}catch(_e){}
      try{focused?.focus({preventScroll:true});}catch(_e){}
    }
    if(!ok)throw new Error('تعذر النسخ');
  }
  global.ManhajAssistantCopy={formatExport,copyText,collectSupport};
})(typeof window!=='undefined'?window:globalThis);
