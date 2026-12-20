(function (global,document){
  'use strict';
  const UI=global.ManhajUI;
  const AI=global.ManhajAssistantAI, Sources=global.ManhajAssistantSources, Copy=global.ManhajAssistantCopy, Intent=global.ManhajAssistantIntent;
  if(!AI||!Sources||!Copy||!Intent){console.error('Noor Assistant dependencies missing');return;}
  const ICONS={
    book:'<svg viewBox="0 0 24 24"><path d="M12 7.5C9.4 5.8 6.5 5 3 5v14c3.6 0 6.5.8 9 2 2.5-1.2 5.4-2 9-2V5c-3.5 0-6.4.8-9 2.5Z"/><path d="M12 7.5V21"/></svg>',
    send:'<svg viewBox="0 0 24 24"><path d="m5 12 14-8-4 16-3.2-6-6.8-2Z"/><path d="M19 4 11.8 14"/></svg>',
    back:'<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
    x:'<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    sparkbook:'<svg viewBox="0 0 32 32"><path d="M15.5 12.5c-3.8-2.4-7.3-3.1-11.5-2.9v14.7c4.6-.2 8 .5 11.5 2.7 3.5-2.2 7-2.9 11.5-2.7V9.6c-3.7-.2-6.4.4-9.3 1.9"/><path d="M15.5 12.5V27"/><path d="m24 2 .9 2.5L27.5 5.5 25 6.4 24 9l-1-2.6-2.5-.9 2.5-1Z"/><path d="m8.2 3 .5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5Z"/></svg>',
    shield:'<svg viewBox="0 0 24 24"><path d="m12 3 8 4v5c0 5-3.7 7.7-8 9-4.3-1.3-8-4-8-9V7l8-4Z"/><path d="m9 12 2 2 4-4"/></svg>',
    copy:'<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    tick:'<svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>'
  };
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  function button(cls,label,fn){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;}
  function icon(name){const e=el('span','na-icon');e.innerHTML=ICONS[name];e.setAttribute('aria-hidden','true');return e;}
  const launcher=document.getElementById('homeAssistantCard');
  if(!launcher)return;
  launcher.addEventListener('click',open);
  const screen=el('dialog','full-dialog');
  screen.id='noorAssistant';
  screen.setAttribute('aria-labelledby','noorAssistantTitle');
  const top=el('div','na-top');
  const back=button('na-back','',close);back.autofocus=true;back.setAttribute('aria-label','الرجوع إلى التطبيق');back.append(icon('back'));
  const avatar=el('div','na-avatar');avatar.append(icon('sparkbook'));
  const brand=el('div','na-brand');const heading=el('h2','','مساعد منهج النور');heading.id='noorAssistantTitle';brand.append(heading,el('p','','بحث في المصادر الأصلية'));
  top.append(back,avatar,brand,el('div','na-privacy','جلسة مؤقتة'));
  const thread=el('div','na-thread');thread.setAttribute('role','log');thread.setAttribute('aria-live','polite');
  const inner=el('div','na-inner');thread.append(inner);
  const hero=el('div','na-hero');
  const heroIcon=el('div','na-hero-icon');heroIcon.append(icon('sparkbook'));
  hero.append(heroIcon,el('div','na-eyebrow','المساعد الذكي'),el('h3','','ما السؤال الذي تبحث عن جوابه؟'),el('p','','ابحث في مؤلفات السيد الشهيد محمد محمد الصدر (قدس سره)، واطّلع على الأدلة والنصوص الأصلية.'),el('div','na-hero-sub','مصادر أصلية  ·  جلسة مؤقتة'));
  inner.append(hero);
  const bottom=el('div','na-bottom'), composer=el('form','na-compose');
  const entry=el('textarea');entry.rows=1;entry.maxLength=1800;entry.placeholder='اكتب سؤالك هنا...';entry.setAttribute('aria-label','اكتب سؤالك');
  const send=el('button','na-send');send.type='submit';send.disabled=true;send.setAttribute('aria-label','إرسال السؤال');send.append(icon('send'));
  composer.append(entry,send);
  bottom.append(composer,el('div','na-hint','الفصحى المبسطة أفضل، ونفهم المرادفات والأخطاء الإملائية أيضًا.'));
  const quoteDialog=el('dialog','sheet na-source-dialog');
  quoteDialog.setAttribute('aria-labelledby','noorSourceTitle');
  const qBar=el('div','sheet-header na-source-bar');
  const titleWrap=el('div','sheet-title');
  const qTitle=el('h2');qTitle.id='noorSourceTitle';
  titleWrap.append(el('p','eyebrow','الرجوع إلى الكتاب'),qTitle);
  const qClose=button('icon-button','',()=>UI.closeDialog(quoteDialog));
  qClose.autofocus=true;
  qClose.setAttribute('aria-label','إغلاق النص الأصلي');
  qClose.append(UI.icon('close'));
  qBar.append(titleWrap,qClose);
  const qBody=el('div','sheet-scroll na-source-body');
  quoteDialog.append(qBar,qBody);
  screen.append(top,thread,bottom,quoteDialog);
  document.body.append(screen);
  let worker,workerId=0,workerRequests=new Map(),busy=false,abort=null,sessions=[];
  const scrollBottom=()=>{thread.scrollTop=thread.scrollHeight;};
  function requestWorker(type,payload,signal){
    if(!worker){worker=new Worker('./noor-assistant/search-worker.js');worker.onmessage=e=>{
      const {requestId,ok,result,error}=e.data||{};const job=workerRequests.get(requestId);if(!job)return;
      workerRequests.delete(requestId);ok?job.resolve(result):job.reject(new Error(error||'فشل البحث في المكتبة'));
    };worker.onerror=()=>{for(const j of workerRequests.values())j.reject(new Error('تعذر تشغيل محرك البحث'));workerRequests.clear();worker.terminate();worker=null;};}
    const requestId=++workerId;
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(new Error('أُلغيت العملية'));return;}
      const handler=()=>{workerRequests.delete(requestId);worker?.postMessage({type:'cancel',requestId});reject(new Error('أُلغيت العملية'));};
      signal?.addEventListener('abort',handler,{once:true});
      workerRequests.set(requestId,{resolve:v=>{signal?.removeEventListener('abort',handler);resolve(v);},reject:e=>{signal?.removeEventListener('abort',handler);reject(e);}});
      worker.postMessage({type,requestId,payload});
    });
  }
  function open(){
    if(screen.open)return;
    UI.openDialog(screen,()=>abort?.abort());
    requestWorker('init').catch(()=>{});
    global.requestAnimationFrame(scrollBottom);
  }
  function close(){ UI.closeDialog(screen); }

  function showSource(source){
    qTitle.textContent=source.label;
    qBody.replaceChildren();
    if(source.heading)qBody.append(el('div','na-source-topic','الباب: '+source.heading));
    if(source.question){
      const question=el('section','na-source-section');
      question.append(el('h4','','السؤال الأصلي'),el('p','',source.question));qBody.append(question);
    }
    const answer=el('section','na-source-section');
    answer.append(el('h4','',source.type==='t'?'النص الأصلي':'الجواب الأصلي'));
    const original=el('p','na-source-original');
    const cap=30000;
    original.textContent=source.answer.length>cap?source.answer.slice(0,cap)+'…':source.answer;
    answer.append(original);
    if(source.answer.length>cap){
      const more=button('na-show-all','إظهار النص كاملًا',()=>{
        const expanded=more.getAttribute('aria-expanded')==='true';
        original.textContent=expanded?source.answer.slice(0,cap)+'…':source.answer;
        more.textContent=expanded?'إظهار النص كاملًا':'اختصار النص';
        more.setAttribute('aria-expanded',String(!expanded));
      });
      more.setAttribute('aria-expanded','false');answer.append(more);
    }
    qBody.append(answer);
    if(source.displayExcerpt||source.excerpt){
      const highlight=el('div','na-source-excerpt');
      highlight.append(el('div','na-excerpt-heading',source.supportExplicit?'العبارة الداعمة من النص الأصلي':'مقتطف من النص الأصلي'),el('p','',source.displayExcerpt||source.excerpt));
      qBody.append(highlight);
    }
    if(source.footnotes){const notes=el('section','na-source-section');notes.append(el('h4','','الهوامش'),el('p','',source.footnotes));qBody.append(notes);}
    UI.openDialog(quoteDialog);
    qBody.scrollTop=0;
  }
  entry.addEventListener('input',()=>{
    entry.style.height='auto';
    entry.style.height=Math.min(128,entry.scrollHeight)+'px';
    send.disabled=!busy&&!entry.value.trim();
  });
  entry.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!busy)composer.requestSubmit();}});
  composer.addEventListener('submit',e=>{e.preventDefault();if(busy){abort?.abort();return;}const question=entry.value.trim();if(question)ask(question);});
  function loading(session,message){session.status.replaceChildren(el('span','na-spinner'),el('span','',message));session.status.className='na-state';}
  function doneStatus(session,txt){session.status.replaceChildren(el('span','',txt));}
  function createSession(question){
    if(hero.isConnected)hero.remove();
    for(const prior of sessions){prior.node.classList.add('na-old');prior.node.classList.remove('na-expanded');prior.toggle.textContent='عرض الإجابة السابقة';}
    const node=el('article','na-session'),heading=el('div','na-old-heading');
    const toggle=button('na-toggle-old','عرض الإجابة السابقة',()=>{const expanded=node.classList.toggle('na-expanded');toggle.textContent=expanded?'إخفاء الإجابة السابقة':'عرض الإجابة السابقة';});
    heading.append(el('span','','سؤال منتهٍ'),toggle);
    const message=el('div','na-question',question),result=el('div','na-result');
    const title=el('div','na-result-title');title.append(icon('book'),el('span','','من كتب منهج النور')); 
    const status=el('div','na-state');result.append(title,status);node.append(heading,message,result);inner.append(node);
    const session={node,result,status,toggle,question};sessions.push(session);if(sessions.length>20){const oldest=sessions.shift();oldest?.node.remove();}scrollBottom();return session;
  }
  function focusExcerpt(text,query,critical,max=600){
    const terms=[...(Array.isArray(critical)?critical:[]),...String(query).split(/\s+/)]
      .map(x=>x.replace(/[؟?!،.]/g,'').trim()).filter(x=>x.length>=3);
    let best=0,weight=0;
    for(const term of terms){
      const positions=[text.indexOf(term),text.indexOf(term.replace(/^ال/,''))].filter(i=>i>=0);
      for(const i of positions){const w=(term.length>4?2:1)+(i<120?1:0);if(w>weight){best=i;weight=w;}}
    }
    const start=Math.max(0,Math.min(best-125,text.length-max));
    return (start?'…':'')+text.slice(start,start+max)+(start+max<text.length?'…':'');
  }
  function candidatePrompt(question,candidates,plan,intent){
    return JSON.stringify({question,purpose:intent,focus:plan.critical||[],facets:plan.facets||[],candidates:candidates.map((x,i)=>({n:i+1,book:x.title,source_kind:/منهج الصالحين|الصراط القويم/.test(x.title)?'مصدر أساسي (رسالة المؤلف العملية)':'مصدر آخر',section:x.heading,question:x.question.slice(0,320),...(x.generatedQuestion?{generated_title:x.generatedQuestion,generated_title_is_search_only:true}:{}),passage:focusExcerpt(x.snippet,question,plan.critical,630),score:x.score}))});
  }
  function safeKind(kind){return ['direct','derived','mixed','insufficient','ambiguous'].includes(kind)?kind:'insufficient';}
  function effectiveKind(paragraphs){
    const kinds=new Set(paragraphs.map(p=>p.kind));
    return kinds.has('direct')&&kinds.has('derived')?'mixed':kinds.has('derived')?'derived':kinds.has('direct')?'direct':'insufficient';
  }
  function validate(answer,evidence){
    const kind=safeKind(answer?.kind),paras=Array.isArray(answer?.paragraphs)?answer.paragraphs.slice(0,18):[];
    const allowed=new Set(evidence.map(x=>x.shortId)),result=[];
    for(const p of paras){
      const text=String(p?.text||'').replace(/\[\s*S\s*\d+\s*\]/gi,'').trim();if(!text||text.length>2800)continue;
      const ids=Array.isArray(p.source_ids)?[...new Set(p.source_ids.map(String).filter(id=>allowed.has(id)))]:[];
      if(['direct','derived','mixed'].includes(kind)&&!ids.length)continue;
      result.push({text,kind:['direct','derived'].includes(p.kind)?p.kind:(kind==='derived'?'derived':'direct'),source_ids:ids,support_quotes:Array.isArray(p.support_quotes)?p.support_quotes.filter(q=>q&&ids.includes(String(q.source_id))).slice(0,18).map(q=>({source_id:String(q.source_id),quote:String(q.quote||'').slice(0,1000)})):[]});
    }
    if(['insufficient','ambiguous'].includes(kind))return {kind,paragraphs:[{text:kind==='ambiguous'?'السؤال يحتمل أكثر من معنى يؤثر في الجواب، ولا تكفي النصوص المتاحة لحسم المقصود. يُرجى توضيح السؤال.':'لم أعثر بعد البحث في المصادر المتاحة على دليل كافٍ لصياغة جواب موثق عن هذه الحالة.',kind,source_ids:[]}],note:''};
    if(!result.length)throw new Error('لا تتضمن الإجابة استشهادات صالحة من الكتب الأصلية.');
    return {kind:effectiveKind(result),paragraphs:result,note:String(answer?.note||'').slice(0,600)};
  }
  const FABRICATION_MARKERS=/لا يسند|غير مسند|بلا مصدر|يناقض|يخالف النص|مختلق|اختلق|لا تستند|تناقض/;
  function auditBlocksAnswer(draft,audit){
    const rejectList=Array.isArray(audit?.reject_indices)?audit.reject_indices:[];
    const reject=new Set(rejectList.filter(n=>Number.isInteger(n)));
    const auditKind=safeKind(audit?.kind);
    const byIndex=new Map();
    if(Array.isArray(audit?.classification))for(const c of audit.classification){if(Number.isInteger(c.index)&&['direct','derived'].includes(c.kind))byIndex.set(c.index,c.kind);}
    draft.paragraphs.forEach((p,i)=>{
      const classified=byIndex.get(i);
      if(classified)p.kind=classified;
      else if(draft.paragraphs.length===1&&['direct','derived'].includes(auditKind))p.kind=auditKind;
      else if(auditKind==='derived')p.kind='derived';
    });
    const survivors=draft.paragraphs.filter((_,i)=>!reject.has(i));
    if(!survivors.length)return true;
    if(audit?.approved!==true){
      const problems=(Array.isArray(audit?.problems)?audit.problems:[]).map(String).join(' ');
      if(FABRICATION_MARKERS.test(problems))return true;
    }
    draft.paragraphs=survivors;
    draft.kind=effectiveKind(draft.paragraphs);
    return false;
  }
  function intro(kind){return {direct:'حكم ورد في النصوص',derived:'استنتاج من النصوص',mixed:'نصوص صريحة مع توضيح استنتاجي',insufficient:'لم أجد دليلًا كافيًا',ambiguous:'السؤال يحتاج إلى توضيح'}[kind];}
  function arabicRef(id){
    const digits=String(id).replace(/^S/i,'');
    return digits.replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }
  function renderAnswer(session,answer,evidence){
    const support=Copy.collectSupport(session.question,answer,evidence);
    for(const src of evidence){const info=support.get(src.shortId);if(info){src.displayExcerpt=info.passages.join('\n…\n');src.supportExplicit=info.explicit;}}
    session.status.remove();
    const kind=el('div','na-kind'+(['derived','mixed'].includes(answer.kind)?' na-inferred':''),intro(answer.kind));session.result.append(kind);
    const used=new Map();
    for(const para of answer.paragraphs){
      for(const id of para.source_ids){const source=evidence.find(s=>s.shortId===id);if(source)used.set(id,source);}
    }
    const L=global.ManhajLibrary;
    const sourceGroups=[],groupByKey=new Map();
    for(const src of used.values()){
      const key=L&&src.type==='q'&&L.verbatimTextKey(src.question)
        ?'V|'+L.verbatimTextKey(src.question)+'|'+L.verbatimTextKey(src.answer)
        :'U|'+src.key;
      let group=groupByKey.get(key);
      if(!group){group={main:src,others:[],sids:[]};groupByKey.set(key,group);sourceGroups.push(group);}
      else group.others.push(src);
      group.sids.push(src.shortId);
    }
    const displayNumber=new Map();
    sourceGroups.forEach((group,index)=>{for(const sid of group.sids)displayNumber.set(sid,index+1);});
    const displayRef=sid=>'['+arabicRef(String(displayNumber.get(sid)??''))+']';
    for(const para of answer.paragraphs){
      const wrap=el('div','na-answer-block'+(para.kind==='derived'?' na-is-derived':''));
      if(para.kind==='derived')wrap.append(el('div','na-inference-marker','توضيح استنتاجي'));
      const paragraph=el('p','na-paragraph',para.text);
      for(const id of para.source_ids){const source=evidence.find(s=>s.shortId===id);if(!source)continue;
        const cite=button('na-cite',displayRef(id),()=>showSource(source));cite.title='عرض المصدر الأصلي: '+source.label;cite.setAttribute('aria-label','عرض المصدر '+source.label);paragraph.append(' ',cite);}
      wrap.append(paragraph);session.result.append(wrap);
    }
    if(['derived','mixed'].includes(answer.kind))session.result.append(el('div','na-note','صاغ المساعد التوضيحات الاستنتاجية. راجع النصوص الأصلية لمعرفة نص الفتوى.'));
    if(answer.note)session.result.append(el('div','na-note',answer.note));
    if(used.size){
      const panel=el('div','na-sources'),head=el('div','na-sources-head');head.append(icon('shield'),el('span','','المصادر الأصلية ('+sourceGroups.length+')'));panel.append(head);
      const ul=el('ul');
      for(const group of sourceGroups){
        const source=group.main;
        const li=el('li','na-source-row'),label=el('div','na-source-label',displayRef(source.shortId)+' '+source.label+(source.heading?' · '+source.heading:'')),acts=el('div','na-source-actions');
        if(group.others.length){
          const dups=el('div','na-source-dups');
          dups.append(el('span','na-source-dups-title','وردت بنفس السؤال والجواب حرفيًا أيضًا في:'));
          for(const other of group.others){
            const row=el('span','na-source-dup');
            row.append(el('span','',other.label+(other.heading?' · '+other.heading:'')),button('na-src-btn','عرض المسألة',()=>showSource(other)));
            dups.append(row);
          }
          label.append(dups);
        }
        acts.append(button('na-src-btn na-src-primary','عرض المسألة',()=>showSource(source)));
        li.append(label,acts);ul.append(li);
      }
      panel.append(ul);session.result.append(panel);
    }
    if(used.size){
      const orderedUsed=sourceGroups.flatMap(group=>[group.main,...group.others]);
      const copyBar=el('div','na-copy-bar');
      const copyButton=button('na-copy-all','',async()=>{
        const text=Copy.formatExport(session.question,answer,orderedUsed);
        copyButton.disabled=true;
        try{
          await Copy.copyText(text,document,global.navigator);
          copyButton.replaceChildren(icon('tick'),el('span','','تم النسخ'));
          copyButton.classList.add('na-copied');
        }catch(error){
          copyButton.replaceChildren(icon('copy'),el('span','','تعذر النسخ — حاول مجددًا'));
        }finally{
          global.setTimeout(()=>{copyButton.replaceChildren(icon('copy'),el('span','','نسخ السؤال والجواب والمصادر'));copyButton.classList.remove('na-copied');copyButton.disabled=false;},2300);
        }
      });
      copyButton.setAttribute('aria-label','نسخ سؤال المستخدم وجواب المساعد والسؤال والجواب الأصليين كاملين من المصادر');
      copyButton.append(icon('copy'),el('span','','نسخ السؤال والجواب والمصادر'));
      copyBar.append(copyButton);session.result.append(copyBar);
    }
    scrollBottom();
  }
  function statusOnly(session,kind,message){renderAnswer(session,{kind,paragraphs:[{text:message,kind,source_ids:[]}],note:''},[]);}
  function showFailure(session,message){
    session.result.replaceChildren();
    const heading=el('div','na-result-title');heading.append(icon('book'),el('span','','تعذر إكمال معالجة السؤال'));
    const warning=el('div','na-state na-error',message);
    const retry=button('na-retry','إعادة المحاولة',()=>{if(!busy)ask(session.question,session);});
    retry.setAttribute('aria-label','إعادة معالجة السؤال نفسه');
    session.result.append(heading,warning,retry);
    session.status=warning;scrollBottom();
  }

  function selectHits(selection,candidates){
    return Array.isArray(selection?.ids)?[...new Set(selection.ids.map(Number))].map(n=>candidates[n-1]).filter(Boolean).slice(0,14):[];
  }
  function makeCandidates(hits){
    const result=[],seen=new Set(),perPart=new Map();
    for(const hit of hits){const key=hit.type+'|'+hit.id+'|'+hit.qi+'|'+hit.segment;
      if(seen.has(key))continue;const count=perPart.get(hit.part)||0;
      if(count>=12&&result.length>=48)continue;
      seen.add(key);perPart.set(hit.part,count+1);result.push(hit);
      if(result.length>=96)break;
    }
    return result;
  }
  async function findCandidates(question,plan,signal,extraQueries=[]){
    const searches=[{question,variants:plan.variants||[],concepts:plan.concepts||[],critical:plan.critical||[],limit:145}];
    for(const facet of (Array.isArray(plan.facets)?plan.facets:[]).slice(0,4))if(typeof facet==='string')searches.push({question:facet,concepts:plan.concepts||[],critical:plan.critical||[],limit:24});
    for(const sub of extraQueries.slice(0,9))if(typeof sub==='string')searches.push({question:sub,concepts:plan.concepts||[],critical:plan.critical||[],limit:24});
    const sets=await requestWorker('searchBatch',searches,signal);
    const all=[],seen=new Set();const add=h=>{const id=h.type+'|'+h.id+'|'+h.qi+'|'+h.segment;if(!seen.has(id)){seen.add(id);all.push(h);}};
    sets[0].slice(0,42).forEach(add);
    for(const pack of sets.slice(1))pack.slice(0,6).forEach(add);
    sets[0].slice(42,90).forEach(add);
    for(const pack of sets.slice(1))pack.slice(6,24).forEach(add);
    sets[0].slice(90).forEach(add);
    return makeCandidates(all);
  }
  async function ask(question,reuseSession){
    const session=reuseSession||createSession(question);if(reuseSession){session.result.replaceChildren();session.status=el('div','na-state');const title=el('div','na-result-title');title.append(icon('book'),el('span','','من كتب منهج النور'));session.result.append(title,session.status);session.node.classList.remove('na-old');session.node.classList.add('na-expanded');inner.append(session.node);}
    entry.value='';entry.style.height='auto';busy=true;abort=new AbortController();const signal=abort.signal;const myController=abort;
    let deadlineExceeded=false;const deadline=setTimeout(()=>{deadlineExceeded=true;abort?.abort();},210000);
    const purpose=Intent.analyze(question);
    const stagePurpose={...purpose,needsClarification:false,clarification:''};
    send.disabled=false;send.classList.add('na-cancel');send.replaceChildren(icon('x'));send.setAttribute('aria-label','إلغاء عملية البحث');
    try{
      if(!navigator.onLine){showFailure(session,'المساعد يحتاج إلى اتصال بالإنترنت. الكتب متاحة للقراءة دون اتصال، ويمكن إعادة محاولة السؤال بعد عودة الشبكة.');return;}
      loading(session,'أحلل السؤال والقيود وأبحث عن المصطلحات ذات الصلة...');
      const plan=await AI.request(AI.PREPARE,JSON.stringify({question,purpose:stagePurpose,...(purpose.needsClarification?{clarification_hint_post_retrieval_only:purpose.clarification}:{})}),signal);
      if(signal.aborted)return;
      plan.clear=true;plan.ambiguity='';
      let extraQueries=[],triedSources=new Set(),reason='',success=false,verificationFailure=false,qualityFailure=false,selectionNote='',lastDraft=null,lastEvidence=null;
      for(let attempt=0;attempt<2;attempt++){
        if(attempt===1){
          loading(session,'أوسّع البحث بعبارات أخرى للتحقق من أدلة إضافية...');
          const expansion=await AI.request(AI.REQUERY,JSON.stringify({question,purpose:stagePurpose,original_search:plan,reason,used_source_labels:[...triedSources]}),signal,.1);
          extraQueries=Array.isArray(expansion.queries)?expansion.queries.slice(0,9):[];
          plan.concepts=[...new Set([...(Array.isArray(plan.concepts)?plan.concepts:[]),...(Array.isArray(expansion.concepts)?expansion.concepts:[])])].slice(0,30);
        }
        loading(session,attempt===0?'أبحث في الكتب والنصوص الأصلية...':'أراجع نتائج البحث الموسع...');
        const candidates=await findCandidates(question,plan,signal,extraQueries);
        if(!candidates.length){reason='لا توجد نتائج استرجاع ملائمة حتى الآن';continue;}
        loading(session,'أطابق النصوص مع موضوع السؤال وشروطه...');
        const selected=await AI.request(AI.SELECT,candidatePrompt(question,candidates,plan,stagePurpose),signal);
        if(signal.aborted)return;
        const chosen=selectHits(selected,candidates);
        if(!chosen.length){reason=String(selected.gaps||'لم تعثر مرحلة اختيار المصادر على دليل مباشر');continue;}
        loading(session,'أراجع النصوص الأصلية وأعد إجابة مع مصادرها...');
        const evidence=[],observed=new Set();
        for(const hit of chosen){const key=Sources.sourceKey(hit);if(observed.has(key))continue;observed.add(key);let source;try{source=await Sources.resolve(hit);}catch(error){if(error?.code==='SOURCE_MISMATCH'){verificationFailure=true;console.warn('[مساعد منهج النور] استبعاد استشهاد لم يطابق المصدر الأصلي');continue;}throw error;}source.shortId='S'+(evidence.length+1);evidence.push(source);triedSources.add(source.label);}
        if(!evidence.length){reason='لم تتطابق المقتطفات المسترجعة مع المصادر الأصلية';continue;}
        const payload={question,purpose:stagePurpose,question_is_clear:true,ambiguity:'',...(selectionNote?{selection_note:selectionNote}:{}),necessary_facets:plan.facets||[],retrieval_gaps:selected.gaps||'',evidence:evidence.map(s=>({id:s.shortId,book:s.title,label:s.label,heading:s.heading,question:s.question.slice(0,1400),passage:s.excerpt.slice(0,2600),footnotes:s.footnotes.slice(0,450)}))};
        const answer=validate(await AI.request(AI.ANSWER,JSON.stringify(payload),signal,.06),evidence);
        if(signal.aborted)return;
        if(['direct','derived','mixed'].includes(answer.kind)){
          lastDraft=answer;lastEvidence=evidence;
          const salvageDraft=()=>{
            renderAnswer(session,{...lastDraft,note:((lastDraft.note||'')+' تنبيه: عُرض هذا الجواب دون استكمال تدقيق الصياغة في هذه المحاولة؛ راجع النصوص الأصلية.').trim()},lastEvidence);
            success=true;
          };
          try{Intent.check(answer,question,evidence,stagePurpose);}catch(err){
            if(err?.code==='LANGUAGE'&&attempt===1&&lastDraft){salvageDraft();break;}
            if(err?.code==='LANGUAGE'||err?.code==='SCOPE'){qualityFailure=true;reason=err.message;continue;}throw err;}
          loading(session,'أدقق صحة كل فقرة وتصنيفها قبل عرض الجواب...');
          const audit=await AI.request(AI.AUDIT,JSON.stringify({question,purpose:stagePurpose,answer,evidence:payload.evidence}),signal,0);
          if(signal.aborted)return;
          if(auditBlocksAnswer(answer,audit)){reason='رفض تدقيق النصوص الإجابة الحالية: '+String((audit.problems||[]).join('، ')).slice(0,400);continue;}
          try{Intent.check(answer,question,evidence,stagePurpose);}catch(err){
            if(err?.code==='LANGUAGE'&&attempt===1&&lastDraft){salvageDraft();break;}
            if(err?.code==='LANGUAGE'||err?.code==='SCOPE'){qualityFailure=true;reason=err.message;continue;}throw err;}
          renderAnswer(session,answer,evidence);success=true;break;
        }
        if(evidence.length&&attempt===0){
          selectionNote='تنبيه تصحيحي ملزم: اختارت مرحلة اختيار المصادر الأدلة المرفقة بوصفها مصادر حاكمة لهذا السؤال، ووجود مصدر حاكم واحد على الأقل يوجب الجواب بـdirect أو derived أو mixed؛ ما نقص من أوجه ثانوية يُذكر في note حدًّا للجواب، ولا يبرر تصنيف insufficient أو ambiguous.';
          reason='صُنّف الجواب غير كافٍ رغم وجود أدلة حاكمة مختارة؛ أُعيدت الصياغة بتنبيه تصحيحي';
          continue;
        }
        reason='المصادر المختارة لم تكف للإجابة: '+String(selected.gaps||answer.kind);
        if(attempt===1){renderAnswer(session,answer,evidence);success=true;break;}
      }
      if(!success&&verificationFailure)showFailure(session,'تعذر التحقق من تطابق بعض أدلة الفهرس مع نصوص الكتب الأصلية؛ يرجى تحديث التطبيق وإعادة المحاولة.');
      else if(!success&&qualityFailure)showFailure(session,'تعذر إعداد جواب موثق بصياغة منضبطة في هذه المحاولة. يمكنك إعادة السؤال دون تغيير صيغته.');
      else if(!success&&purpose.needsClarification)statusOnly(session,'ambiguous',purpose.clarification);
      else if(!success)statusOnly(session,'insufficient','راجعت عدة صيغ للسؤال داخل المكتبة، لكن لم أجد نصوصًا كافية تثبت جوابًا مناسبًا بجميع شروطه، لذلك لن أقدم حكمًا غير موثق.');
    }catch(error){
      if(deadlineExceeded)showFailure(session,'استغرقت معالجة السؤال وقتًا أطول من المسموح؛ يمكنك إعادة المحاولة.');
      else if(signal.aborted)showFailure(session,'أُلغيت عملية البحث. يمكنك إعادة المحاولة وقتما تشاء.');
      else {console.warn('[مساعد منهج النور] تعذرت معالجة الطلب:',String(error?.code||'UNEXPECTED'));showFailure(session,String(error?.message||'حدث خلل تقني أثناء معالجة السؤال. يرجى إعادة المحاولة.'));}
    }finally{
      clearTimeout(deadline);
      if(abort===myController){busy=false;abort=null;send.classList.remove('na-cancel');send.replaceChildren(icon('send'));send.setAttribute('aria-label','إرسال السؤال');send.disabled=!entry.value.trim();}
    }
  }
  global.ManhajAssistant={open,close};
})(window,document);
