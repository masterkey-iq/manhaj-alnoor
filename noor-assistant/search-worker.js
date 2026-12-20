'use strict';
let docs=[],titles=new Map(),postings=new Map(),vocabulary=[],typoBuckets=new Map(),readyPromise,genTitles=[],docHeadings=[];
const STOP=new Set('ما ماذا من في على الى إلى عن هل هو هي هم هذا هذه ذلك تلك كيف لماذا متى اين أين الذي التي الذين انه ان إن اذا إذا كان تكون يكون ويكون قد مع بعد قبل عند لدى بين حول حيث وما فما وهل ولم بل او أو ام أم ثم و لها له فيه فيها منه منها بها بهم اي أي سؤال سؤالا اريد أريد أعرف اعرف اذكر اشرح توضيح حكم حكمه حكمها يجوز و حكم اللي الي هاي هاذ هذي ذاك شنو شكو ماكو هواي هوايه چا جا لعد ابد خوش زين يعني بس همين ذيچ هيچ لا لو لم لن كل شلون وين اكو ليش علمود بعدين اروح اجي'.split(' '));
function norm(s){return String(s||'').toLowerCase().normalize('NFKC').replace(/[ً-ٰٟـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ى/g,'ي').replace(/ة/g,'ه')
 .replace(/چلاب/g,'كلاب').replace(/چلب/g,'كلب')
 .replace(/چ/g,'ج').replace(/گ/g,'ك').replace(/پ/g,'ب').replace(/ڤ/g,'ف').replace(/ڕ/g,'ر').replace(/ڵ/g,'ل').replace(/ھ/g,'ه').replace(/ے/g,'ي')
 .replace(/[^\u0621-\u064a\d\s]/g,' ').replace(/\s+/g,' ').trim();}
function stem(s){s=norm(s);if(s.length>=5&&s.startsWith('وال'))s=s.slice(3);else if(s.length>=5&&/^(بال|كال|فال)/.test(s))s=s.slice(3);else if(s.length>=5&&s.startsWith('ال'))s=s.slice(2);else if(s.length>=5&&/^[وف]/.test(s))s=s.slice(1);if(s.length>=6&&/(يات|ات|ون|ين)$/.test(s))s=s.replace(/(يات|ات|ون|ين)$/,'');return DIALECT_TOKENS.get(s)??s;}
const PLURALS=new Map(Object.entries({مسائل:'مساله',احكام:'حكم',كتب:'كتاب',فتاوي:'فتوي',ادله:'دليل',اقوال:'قول',شروط:'شرط',اركان:'ركن',نواقض:'ناقض',فرائض:'فريضه',عبادات:'عباده',معاملات:'معامله',مستحبات:'مستحب',واجبات:'واجب',محرمات:'محرم',مكروهات:'مكروه',مبطلات:'مبطل',اولاد:'ولد',ابناء:'ابن',اموال:'مال',امور:'امر',اشياء:'شي',اوقات:'وقت',ايام:'يوم',سنوات:'سنه',اخوه:'اخ',اخوات:'اخت',اصحاب:'صاحب',انبياء:'نبي',اولياء:'ولي',فقهاء:'فقيه',علماء:'عالم',ائمه:'امام',شهداء:'شهيد',اموات:'ميت',مرضي:'مريض',يتامي:'يتيم',نساء:'مراه',رجال:'رجل',اطفال:'طفل',مساجد:'مسجد',مدارس:'مدرسه',مصارف:'مصرف',اسواق:'سوق',ابواب:'باب',فصول:'فصل',مقاصد:'مقصد',حقوق:'حق',حدود:'حد',اخطاء:'خطا',ادعيه:'دعاء',احاديث:'حديث',ايات:'ايه',سور:'سوره',انفس:'نفس',ارواح:'روح',اعضاء:'عضو',دماء:'دم',لحوم:'لحم',اطعمه:'طعام',اشربه:'شراب',ثياب:'ثوب',نقود:'نقد',عملات:'عمله',انواع:'نوع',احوال:'حال',اعمال:'عمل',اقسام:'قسم',اسباب:'سبب',روايات:'روايه',زيارات:'زياره',قبور:'قبر',زوجات:'زوجه',بنات:'بنت',امهات:'ام',اباء:'اب',تجار:'تاجر',عمال:'عامل',طلاب:'طالب',مراجع:'مرجع'}));
const DIALECT_TOKENS=new Map(Object.entries({كتل:'قتل',يكتل:'قتل',اكتل:'قتل',تكتل:'قتل',نكتل:'قتل',انكتل:'قتل',كتلت:'قتل',سواقه:'سياقه',يسوق:'سياقه',يتوضي:'وضوء',يتوضا:'وضوء',توضيت:'وضوء',اتوضي:'وضوء',يسبح:'غسل',تسبح:'غسل',سبحت:'غسل',يشتغل:'عمل',اشتغل:'عمل',شغله:'عمل',يخابر:'هاتف',خابر:'هاتف',مخابره:'هاتف',طياره:'طائره',دكتور:'طبيب',مستشفي:'طبيب',جوعان:'جوع',عطشان:'عطش',هسه:'الان',باچر:'غدا'}));
function tokenize(s){return norm(s).split(' ').map(x=>DIALECT_TOKENS.get(x)??PLURALS.get(x)??x).filter(x=>x.length>=2&&!STOP.has(x));}
function cleanRulingText(text){return String(text||'').replace(/\s+/g,' ').replace(/^(?:بسمه تعالى|بسم الله الرحمن الرحيم|الجواب|ج)\s*[:：]?\s*/,'').trim();}
function capClause(s,max){if(s.length<=max)return s;const cut=s.slice(0,max);const comma=Math.max(cut.lastIndexOf('،'),cut.lastIndexOf(','));if(comma>=Math.floor(max*.45))return cut.slice(0,comma).trim();const space=cut.lastIndexOf(' ');return (space>0?cut.slice(0,space):cut).trim();}
const HEADING_STARTERS=new Set(['ينقسم','يجب','تجب','يجوز','تجوز','وهو','وهي','إن','إذا','اذا','يتعين','يكفي','تكفي','يصح','ينبغي','حكمه','وحكمه','الأحوط','الاحوط','لا','لم','كان','يكون','تكون','وفيه','وفيها','وهناك']);
function splitInternalHeading(text){
 if(!/^(?:المقصد|المبحث|المطلب|فصل|باب|كتاب|المقدمة|تمهيد)(?=\s|$)/.test(text))return{heading:'',rest:text};
 const words=text.split(' ');
 let start=0;
 for(let i=1;i<Math.min(words.length,12);i++){if(/^(?:فصل|المقصد|المبحث|المطلب)$/.test(words[i]??''))start=i;}
 let end=words.length;
 for(let i=start+2;i<Math.min(words.length,start+11);i++){const w=words[i]??'';if(HEADING_STARTERS.has(w)||/[.؛؟]$/.test(w)){end=/[.؛؟]$/.test(w)?i+1:i;break;}end=i+1;}
 const heading=words.slice(start,end).join(' ').replace(/[.؛]+$/,'').trim();
 const rest=words.slice(end).join(' ').trim();
 if(heading.length>80||(rest&&heading.length>rest.length&&heading.length>40))return{heading:'',rest:text};
 return{heading,rest};
}
function headingQuestion(heading){
 const topic=heading.replace(/^(?:المقصد|المبحث|المطلب)\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+في\s+/,'').replace(/^(?:فصل|باب|كتاب)\s+في\s+/,'').replace(/^(?:فصل|باب|كتاب)\s+/,'').trim();
 if(topic.length<3)return '';
 return topic.startsWith('حكم')?`ما ${topic}؟`:`ما حكم ${topic}؟`;
}
function firstSentence(text){
 const m=text.match(/^[^.؟!؛\n]{10,}?[.؟!؛](?=\s|$)/);
 const raw=(m?m[0]:text.slice(0,170)).replace(/[.؟!؛]+$/,'').trim();
 return raw.replace(/\s*\([٠-٩0-9]*\)\s*$/,'').trim();
}
const RULING_VERB=/^(لا\s+)?(يجوز|تجوز|يجب|تجب|يحرم|تحرم|يكفي|تكفي|يصح|تصح|يجزي|تجزي|يحل|تحل|يتعين|تتعين|ينبغي|يكره|تكره|يستحب|تستحب)(?=[\s،؛:.؟]|$)/;
function questionForm(sentence){
 let s=sentence.trim();
 if(s.length<8)return '';
 s=s.replace(/^ف(?=لا\s|يجوز|يجب|يحرم|يكفي|يصح|يتعين)/,'');
 s=s.replace(/^(?:و)?كما\s+(?=لا\s)/,'');
 const def=s.match(/^(.{2,60}?)\s+(هو|هي)\s+/);
 if(def&&!/[،:]/.test(def[1]??''))return `ما ${def[2]} ${(def[1]??'').trim()}؟`;
 const laBas=s.match(/^لا\s+بأس\s+(?:بأن|أن|ب)\s*(.+)$/);
 if(laBas)return `هل يجوز ${capClause(laBas[1]??'',120)}؟`;
 if(RULING_VERB.test(s))return `هل ${capClause(s.replace(/^لا\s+/,''),130)}؟`;
 const ahwat=s.match(/^(?:الأحوط|الاحوط)(?:\s+(?:وجوباً|وجوبا|استحباباً|استحبابا))?\s+(.+)$/);
 if(ahwat)return `ما حكم ${capClause(ahwat[1]??'',110)}؟`;
 if(/^(?:إذا|اذا|لو|إن|ان)\s/.test(s))return `ما الحكم ${capClause(s,130)}؟`;
 if(/^حكم\s/.test(s))return `ما ${capClause(s,110)}؟`;
 return `ما حكم ${capClause(s,100)}؟`;
}
function generatedQuestionFor(answer){
 const text=cleanRulingText(answer);
 if(text.length<10)return '';
 const{heading,rest}=splitInternalHeading(text);
 const parts=[];
 if(heading){const hq=headingQuestion(heading);if(hq)parts.push(hq);}
 const body=rest||(heading?'':text);
 if(body){const q=questionForm(firstSentence(body));if(q&&!parts.some(p=>p.replace(/؟$/,'')===q.replace(/؟$/,'')))parts.push(q);}
 return parts.join(' ').slice(0,240).trim();
}
function displayHeadingTitle(raw){const t=String(raw??'').replace(/\s+/g,' ').trim();return t==='كتاب الح'?'كتاب الحج':t;}
const FAMILIES=[
 {keys:'زواج تزوج يتزوج الزوج الزوجين زوجة تزويج نكاح انكحة عقد',terms:'الزواج النكاح التزويج العقد الزوجان الزوجين المتزوجين يعقد عقد الزواج',weight:0.82},
 {keys:'رضيعة رضيع الرضيعة الطفلة طفله اطفال طفولة الصغيرة صغيره الصغيران',terms:'الصغيرة الصغير الطفل طفلا طفلة الأطفال القاصر الصغر العمر بلوغ البلوغ الصغيرين',weight:1.05},
 {keys:'قتل القتل يقتل ذبح ايذاء اذى تعذيب',terms:'القتل قتل إيذاء أذى ضرر غير مضرة لا بأس إزهاق',weight:0.62},
 {keys:'قط قطة قطط قطه قطه القطط القطط الكلب كلاب الكلاب',terms:'الحيوان الحيوانات حيوان الحيوان غير المضرة غير المؤذية إيذاء الحيوانات قتل الحيوانات',weight:1.04},
 {keys:'حيوان الحيوانات الحيوان الحشرات',terms:'الحيوانات الحيوان الحشرات إيذاء الحيوانات',weight:0.65},
 {keys:'شطرنج الشطرنج',terms:'الشطرنج لعب الشطرنج القمار اللهو الألعاب',weight:0.85},
 {keys:'الهاتف جوال هاتف موبايل المحمول الموبايل هاتفه تلفون تليفون',terms:'الكومبيوتر الكمبيوتر الحاسوب الإلكتروني الإلكترونية الالعاب الالكترونية عبر الشاشة',weight:0.78},
 {keys:'الكومبيوتر الكمبيوتر الحاسوب الحاسب الكتروني الإلكترونية',terms:'الحاسوب الكمبيوتر الكومبيوتر جهاز الهاتف الشاشة',weight:0.65},
 {keys:'الصلاة صلاه صلاتي يصلي الصلوات',terms:'الصلاة الصلوات صلاة يصلي المصلي',weight:0.55},
 {keys:'السهو نسيان نسيت نسي النسيان',terms:'نسيان سهو شك الصلاة الناسي',weight:0.65},
 {keys:'الماء ميه مياة مياه',terms:'الماء المياه الطهارة',weight:0.55},
 {keys:'الخمس خمس',terms:'الخمس سهم السادة الحقوق الشرعية',weight:0.55},
 {keys:'حلال حل جائز الجواز المباح',terms:'يجوز جائز مباح لا بأس حلال',weight:0.46},
 {keys:'حرام حرمة محرم التحريم',terms:'حرام يحرم محرّم الحرمة',weight:0.46},
 {keys:'توكل التوكل توكله متوكل التواكل اتكال',terms:'التوكل الاعتماد على الله المتوكل متوكلا التوكل على الله',weight:0.65},
 {keys:'فطر يفطر افطار المفطر الصوم صيام رمضان',terms:'الصوم الإفطار الصيام المفطرات رمضان نهار الصائم',weight:0.59},
 {keys:'دواء دوا علاجات دوائي علاج ابره حقن بخاخ',terms:'الدواء تزريق الدواء الابر التقطير العلاج المريض الصوم',weight:0.63},
 {keys:'مال اموال فلوس نقود نقودها دين ديون ذمة سرقة',terms:'المال الملكية المقاصة الدين حق الغير اذن المالك',weight:0.68},
 {keys:'مصحف قران القرآن تلاوة مصحفك',terms:'المصحف كتابة القرآن مس القرآن الوضوء التلاوة',weight:0.65},
 {keys:'ورق لعب جنجفه جنجفة شدات ورقة',terms:'الجنجفة لعب الورق الورق الات القمار اللعب',weight:0.79},
 {keys:'شك شاك الشك شككت الشكوك',terms:'الشك كثير الشك الشك في الصلاة الشك بعد الفراغ',weight:0.56},
 {keys:'بيع مبيعات تجارة الالكترونية تسوق شراء متجر',terms:'البيع المعاملات التجارة المشتري الثمن المبيع العقد الكمبيوتر',weight:0.59},
 {keys:'ضرورة الضروره اضطر اضطرار اضطراري',terms:'الاضطرار الضرورة الضرورات الحرج',weight:0.55},
 {keys:'تسجيل صوت تسجيلات تنصت مراقبة الخصوصية',terms:'التجسس السماع التسجيل التصنت إذن',weight:0.46}
];
const familyKeys=FAMILIES.map(f=>new Set(tokenize(f.keys).flatMap(x=>[x,stem(x)])));
const familySignals=FAMILIES.map(f=>[...new Set(tokenize(f.terms).concat(tokenize(f.keys)).map(stem).filter(t=>t.length>=3))]);
function add(term,id,weight){if(term.length<2||STOP.has(term))return;let list=postings.get(term);if(!list){list=[];postings.set(term,list);}list.push(id,weight); }
function accumulate(id,field,weight){const frequency=new Map();for(const raw of tokenize(field)){for(const term of new Set([raw,stem(raw)])){if(term.length>=2)frequency.set(term,Math.min(14,(frequency.get(term)||0)+weight));}}for(const [term,count]of frequency)add(term,id,count);}
async function init() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const response = await fetch('./search-index.json');
    if (!response.ok) throw Error('تعذر تحميل فهرس مكتبة النور');
    const index = await response.json();
    if (index.version !== 1 || !Array.isArray(index.docs)) throw Error('صيغة الفهرس غير معتمدة');
    docs = index.docs.filter(record => typeof record[8] === 'string' && record[8].trim());
    titles = new Map(index.books);
    genTitles=[];docHeadings=[];
    docs.forEach((record, id) => {
      const generated=String(record[7]||'').trim()?'':generatedQuestionFor(record[8]);
      genTitles[id]=generated;
      docHeadings[id]=displayHeadingTitle(record[6]);
      accumulate(id, record[7], 7);
      if(generated)accumulate(id, generated, 7);
      accumulate(id, docHeadings[id]??record[6], 2.7);
      accumulate(id, record[8], 1.5);
    });
    vocabulary = Array.from(postings.keys());
    for (const word of vocabulary) {
      const bucket = word[0] + '|' + word.length;
      if (!typoBuckets.has(bucket)) typoBuckets.set(bucket, []);
      typoBuckets.get(bucket).push(word);
    }
    return { documents: docs.length, books: titles.size };
  })().catch(error => {
    readyPromise = undefined;
    docs = [];
    titles = new Map();
    postings = new Map();
    vocabulary = [];
    typoBuckets = new Map();
    genTitles = [];
    docHeadings = [];
    typoCache.clear();
    throw error;
  });
  return readyPromise;
}
function editOne(a,b){if(Math.abs(a.length-b.length)>1)return false;let i=0,j=0,changes=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++changes>1)return false;if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++;}}return changes+(a.length-i)+(b.length-j)<=1;}
const typoCache=new Map();
function correction(term){if(postings.has(term)||term.length<4||term.length>12)return [];if(typoCache.has(term))return typoCache.get(term);const choices=[];for(const len of [term.length-1,term.length,term.length+1])for(const candidate of (typoBuckets.get(term[0]+'|'+len)||[])){if(candidate.length<4||!editOne(term,candidate))continue;const freq=postings.get(candidate).length/2;if(freq>=2)choices.push([candidate,freq]);}choices.sort((a,b)=>b[1]-a[1]);const result=choices.slice(0,2).map(x=>x[0]);if(typoCache.size>400)typoCache.clear();typoCache.set(term,result);return result;}
function makeTerms(input){const main=tokenize(input.question).slice(0,26),tokens=new Map();
 function insert(raw,weight,slot=-1){for(const term of tokenize(raw)){for(const t of new Set([term,stem(term)])){if(t.length<2)continue;const current=tokens.get(t);if(!current||current.weight<weight||(current.slot<0&&slot>=0))tokens.set(t,{weight,slot});}}}
 main.forEach((term,i)=>insert(term,3.5,i));
 const querySet=new Set(main.flatMap(x=>[x,stem(x)]));
 FAMILIES.forEach((family,i)=>{if([...familyKeys[i]].some(k=>querySet.has(k)))insert(family.terms,family.weight);});
 const qn=norm(input.question);
 if(/(نكاح|جماع|وطء|مضاجعه|علاقه)/.test(qn)&&/(ذكر|ذكور|رجال|غلام|مثلي|نفس الجنس|نفس الصنف)/.test(qn)&&!/(زوجت|امراه|حليلت)/.test(qn))insert('اللواط وطء الذكران حد اللواط',2.6);
 if(/(نكاح|جماع|علاقه|مضاجعه)/.test(qn)&&/(صديقتي|امراتين|مثليه|نفس الجنس|نفس الصنف)/.test(qn))insert('المساحقة السحاق حد المساحقة',2.6);
 (Array.isArray(input.variants)?input.variants:[]).slice(0,14).forEach(v=>insert(String(v).slice(0,150),1.9));
 (Array.isArray(input.concepts)?input.concepts:[]).slice(0,24).forEach(v=>insert(String(v).slice(0,90),1.45));
 (Array.isArray(input.critical)?input.critical:[]).slice(0,10).forEach(v=>insert(String(v).slice(0,90),2.1,main.indexOf(norm(v))));
 for(const term of main)for(const c of correction(stem(term)))insert(c,.56);
 return{main,tokens};}
function search(input){const{main,tokens}=makeTerms(input);if(!main.length)return [];const scores=new Map(),covers=new Map(),termCounts=new Map(),lens=docs.length;
 for(const[term,{weight,slot}]of tokens){const list=postings.get(term);if(!list)continue;const df=list.length/2,idf=Math.max(.2,Math.log(1+(lens-df+.5)/(df+.5)));for(let pos=0;pos<list.length;pos+=2){const id=list[pos],tf=list[pos+1];const score=weight*idf*(1.6*tf)/(tf+1.6);scores.set(id,(scores.get(id)||0)+score);termCounts.set(id,(termCounts.get(id)||0)+1);if(slot>=0){let cv=covers.get(id);if(!cv)covers.set(id,cv=new Set());cv.add(slot);}}}
 const activeFamilies=FAMILIES.map((f,i)=>[i,[...familyKeys[i]].some(t=>main.some(m=>m===t||stem(m)===t))]).filter(x=>x[1]).map(x=>x[0]);
 const queryNorm=norm(input.question),compact=queryNorm.replace(/^(?:ما|هو|هي|حكم|هل|ما حكم)\s+/,''),ranked=[];
 for(const[i,score]of scores){const d=docs[i],cover=(covers.get(i)?.size||0)/Math.max(1,main.length);const question=norm(d[7]||genTitles[i]||''),body=norm(d[8]),heading=norm(docHeadings[i]??d[6]);let exact=0;
 if(compact.length>5&&question.includes(compact))exact+=45;
 if(compact.length>5&&body.includes(compact))exact+=34;
 if(queryNorm.length>5&&question.includes(queryNorm))exact+=55;
 if(compact.length>5&&heading.includes(compact))exact+=9;
 const relevance=(score+exact)*(.38+.62*cover)+cover*12+Math.min(10,termCounts.get(i)||0)*.33;
 ranked.push([i,relevance,cover]);}
 ranked.sort((a,b)=>b[1]-a[1]);
 if(activeFamilies.length>=2){
  for(const item of ranked.slice(0,Math.min(1400,ranked.length))){
   const d=docs[item[0]],documentTerms=new Set(tokenize((docHeadings[item[0]]??d[6])+' '+(d[7]||genTitles[item[0]]||'')+' '+d[8]).map(stem));let conceptualMatch=0;
   for(const f of activeFamilies)if(familySignals[f].some(t=>documentTerms.has(t)))conceptualMatch++;
   if(conceptualMatch>=2)item[1]+=Math.min(85,42*(conceptualMatch-1));
  }
  ranked.sort((a,b)=>b[1]-a[1]);
 }
 const seen=new Set(),perPart=new Map(),returned=[];const max=Math.min(180,Math.max(12,Number(input.limit)||100));
 for(const[i,score,coverage]of ranked){const d=docs[i],key=d[0]+'|'+d[2]+'|'+d[3]+'|'+d[4];if(seen.has(key))continue;const n=perPart.get(d[1])||0;if(n>=Math.max(25,Math.ceil(max*.38)))continue;seen.add(key);perPart.set(d[1],n+1);returned.push({type:d[0],part:d[1],id:d[2],qi:d[3],segment:d[4],order:d[5],heading:docHeadings[i]??d[6],question:d[7].slice(0,700),generatedQuestion:d[7].trim()?undefined:(genTitles[i]||undefined),snippet:d[8].slice(0,1650),title:titles.get(d[1])||'الكتاب '+d[1],score:Math.round(score*100)/100,coverage});if(returned.length>=max)break;}
 return returned;}
const cancelled=new Set();
self.onmessage=async event=>{
  const{type,requestId,payload}=event.data||{};
  if(type==='cancel'){cancelled.add(requestId);return;}
  try{
    const meta=await init();
    if(cancelled.delete(requestId))return;
    if(type==='init')self.postMessage({requestId,ok:true,result:meta});
    else if(type==='search')self.postMessage({requestId,ok:true,result:search(payload||{})});
    else if(type==='searchBatch'){
      const batches=Array.isArray(payload)?payload.slice(0,12):[],result=[];
      for(const spec of batches){
        if(cancelled.delete(requestId))return;
        result.push(search(spec));
        await new Promise(r=>setTimeout(r,0));
      }
      if(cancelled.delete(requestId))return;
      self.postMessage({requestId,ok:true,result});
    }
  }catch(error){
    cancelled.delete(requestId);
    self.postMessage({requestId,ok:false,error:String(error.message||error)});
  }
};
