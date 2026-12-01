// Checks the writer's JSON. The lines come WITH harakat (for the TTS); every check runs on the text WITHOUT harakat.
const WPS = 2.8;                                   // words per second of Puck (measured)
const FOLLOW = 'وْتَابَعْ عْلَاشْ دُوتْ إِي آيْ.';
//__QUOTA__
const req = $('Prompt').item.json;
const { story, attempt } = req;
const W = req.words || { min: 170, max: 220 };
const sources = story.sources || [];
const facts = sources.map(s => s.text).join('\n');
const mem = $getWorkflowStaticData('global');
const q = quotaState(mem);
const HARAKAT = /[ً-ْٰ]/g;
const clean = s => String(s ?? '').replace(HARAKAT, '').replace(/\s+/g, ' ').trim();
const flat = s => clean(s).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const count = s => clean(s).split(' ').filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const problems = [], warnings = [];

// ---------------------------------------------------------------- automatic fix of safe digits (see section 0)
const DAYS = ['', 'وَاحْدْ', 'جُوجْ', 'تْلَاتَة', 'رْبْعَة', 'خْمْسَة', 'سْتَّة', 'سْبْعَة', 'تْمْنْيَة', 'تْسْعُودْ', 'عْشْرَة', 'حْدَاشْ', 'طْنَاشْ', 'تْلْطَّاشْ', 'رْبْعْطَّاشْ',
  'خْمْسْطَّاشْ', 'سْطَّاشْ', 'سْبْعْطَّاشْ', 'تْمْنْطَّاشْ', 'تْسْعْطَّاشْ', 'عْشْرِينْ'];
for (let k = 21; k <= 31; k++) DAYS[k] = (k === 30 ? '' : DAYS[k % 10] + (k < 30 ? ' وْعْشْرِينْ' : ' وْتْلَاتِينْ')).trim() || 'تْلَاتِينْ';
const MONTHS = [[/^(ف|ل|ب|و)?(يناير|جانفي)$/, 'jan(?:uary)?|janvier'], [/^(ف|ل|ب|و)?(فبراير|فيفري)$/, 'feb(?:ruary)?|f[ée]vrier'], [/^(ف|ل|ب|و)?مارس$/, 'mar(?:ch)?|mars'],
  [/^(ف|ل|ب|و)?(ابريل|أبريل|افريل)$/, 'apr(?:il)?|avril'], [/^(ف|ل|ب|و)?ماي$/, 'may|mai'], [/^(ف|ل|ب|و)?(يونيو|يونيه|جوان)$/, 'june?|juin'],
  [/^(ف|ل|ب|و)?(يوليوز|يوليو|جويلية)$/, 'july?|juillet'], [/^(ف|ل|ب|و)?(غشت|اغسطس|أغسطس|اوت)$/, 'aug(?:ust)?|ao[uû]t'],
  [/^(ف|ل|ب|و)?(شتنبر|سبتمبر)$/, 'sep(?:t(?:ember)?)?|septembre'], [/^(ف|ل|ب|و)?(اكتوبر|أكتوبر)$/, 'oct(?:ober)?|octobre'],
  [/^(ف|ل|ب|و)?(نونبر|نوفمبر)$/, 'nov(?:ember)?|novembre'], [/^(ف|ل|ب|و)?(دجنبر|ديسمبر)$/, 'dec(?:ember)?|d[ée]cembre']];
const fixes = [];
function autoFix(d) {
  const FIELDS = [['hook', null], ...d.story.map((_, i) => ['story', i]), ['why', null], ['but', null], ['question', null], ['share', null]];
  const srcFlat = Object.fromEntries(sources.map(s => [s.id, flat(s.text)]));
  const srcDigits = new Set((String(facts).replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) || []));
  const isLatin = (w) => /[A-Za-z]/.test(String(w || ''));
  const verified = (n) => srcFlat[n.source] && srcFlat[n.source].includes(flat(n.quote)) && /[ء-ي]/.test(String(n.spoken || ''));
  FIELDS.forEach(([f, i], li) => {
    const get = () => i === null ? String(d[f] ?? '') : String(d[f][i] ?? '');
    const set = (v) => { if (i === null) d[f] = v; else d[f][i] = v; };
    const toks = get().split(/(\s+)/);
    let changed = false;
    for (let k = 0; k < toks.length; k += 2) {
      const m = /^(\d{1,7})([.,،؛:!?؟…]*)$/.exec(toks[k]);           // a plain integer, maybe followed by punctuation
      if (!m) continue;
      const prev = toks[k - 2], next = toks[k + 2];
      if (isLatin(prev) || isLatin(next)) continue;                     // Android 17, GPT 5, iPhone 17 Pro: never
      const num = m[1];
      // b) date: day + month, the same date in the source
      const mon = MONTHS.find(([re]) => re.test(flat(next || '')));
      if (mon && +num >= 1 && +num <= 31) {
        const re = new RegExp(`\\b(?:(?:${mon[1]})\\.?\\s+0?${+num}(?:st|nd|rd|th)?|0?${+num}(?:er|st|nd|rd|th)?\\s+(?:${mon[1]}))\\b`, 'i');
        const src = sources.find(s => re.test(s.text));
        if (!src) continue;
        toks[k] = DAYS[+num] + m[2];
        d.numbers.push({ spoken: DAYS[+num], digits: num, quote: src.text.match(re)[0], source: src.id });
        fixes.push(`🔧 السطر ${li + 1}: ${num} ${clean(next).replace(/[^\p{L}]+/gu, '')} → ${DAYS[+num]}`);
        changed = true;
        continue;
      }
      // a) exactly one verified numbers[] entry with these digits (plain integer, no %, no unit)
      const same = (d.numbers || []).filter(n => String(n.digits).replace(/[\s,]/g, '') === num);
      if (same.length !== 1 || !verified(same[0]) || !srcDigits.has(num)) continue;
      if (new Set(same.map(n => clean(n.spoken))).size !== 1) continue;
      // the spoken form may carry its unit ("سْطَاشْ سَاعَة"): when the words after the digits already are that unit,
      // only the number words replace the digits (never "سطاش ساعة ساعة")
      const sw = String(same[0].spoken).trim().split(/\s+/);
      const after = toks.slice(k + 2).filter((_, x) => x % 2 === 0).map(flat);
      let head = sw;
      for (let j = 1; j < sw.length; j++) {
        const tail = sw.slice(j).map(flat);
        if (tail.every((w, x) => after[x] === w)) { head = sw.slice(0, j); break; }
      }
      toks[k] = head.join(' ') + m[2];
      fixes.push(`🔧 السطر ${li + 1}: ${num} → ${head.join(' ')}`);
      changed = true;
    }
    if (changed) set(toks.join(''));
  });
}

const text = ($json.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
let d = null;
try { d = JSON.parse(text); } catch (e) {}
let lines = [], style = '', status = 'fix';
let wait = null, fallback = null, writer = req.writer || 'gemini', model = $json.model || req.model, fallback_reason = req.fallback_reason || '';
if (!text && writer === 'claude') {
  // Claude was the fallback and could not write either: say why, no loop, no automatic gemma
  const ce = $json.claude_error || {};
  status = 'unavailable';
  problems.push(`Claude ma ktbch: ${ce.reason || 'error'}${ce.reason === 'daily_limit' ? ` (${ce.used}/${ce.limit} lyoum, kayrj3 m3a ${ce.resets_at})` : ''}${ce.message ? ' · ' + String(ce.message).slice(0, 160) : ''}`);
} else if (!text) {
  const k = classify($json);
  const why = String($json.error?.message || $json.error || $json.candidates?.[0]?.finishReason || 'empty').replace(/\s+/g, ' ');
  if (k.kind === 'day') q.hit.writer = true;   // no more Gemini writer requests today (the next stories go to Claude too)
  if (k.kind !== 'day' && (k.kind === 'minute' || k.kind === 'busy') && (req.transient || 0) < 2) {
    // per-minute quota or high demand: wait (Google's retryDelay, else 20 s / 30 s) and try again, at most twice
    wait = { wait_s: Math.min(60, k.retry_s || (k.kind === 'busy' ? 30 : 20)), busy: k.kind === 'busy' || !!req.busy };
  } else {
    // API problem after the waits (503, 429 per day/minute, timeout, error): the Claude writer takes this story
    fallback = `${k.kind === 'day' ? '429 quota dyal nhar' : k.kind === 'minute' ? '429 quota dyal dqiqa' : k.kind === 'busy' ? '503 high demand' : k.kind === 'timeout' ? 'timeout' : 'error'} (${req.model || 'gemini'}): ${why.slice(0, 120)}`;
    if (k.kind === 'busy' || k.kind === 'timeout') runState(mem, story.run).gemini_down = k.kind === 'busy' ? '503' : 'timeout';
  }
  problems.push(`Gemini ma jawbch (${k.kind}${req.model ? ', ' + req.model : ''}): ` + why.slice(0, 160));
} else if (!d || !Array.isArray(d.story) || !Array.isArray(d.evidence) || !Array.isArray(d.numbers) || !d.style) {
  problems.push('JSON ناقص');
} else {
  // 0. automatic fix of SAFE digits (then every check below runs on the fixed text). Only:
  //    a) an integer that matches exactly ONE numbers[] entry whose quote is word for word in its source and whose
  //       digits are in the sources -> the writer's own "spoken" form (no new word, same meaning);
  //    b) a date: day 1-31 + month, the same date written in the source -> the Darija day (+ a numbers[] entry).
  //    Never: a number touching a Latin name (Android 17, GPT 5), %, money/units, decimals, anything ambiguous.
  autoFix(d);
  lines = [d.hook, ...d.story, d.why, d.but, d.question, d.share].map(s => String(s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (lines.some(l => flat(l).includes(flat(FOLLOW)))) problems.push('ما تكتبش "وتابع علاش دوت إي آي": كنزيدوها حنا');
  lines.push(FOLLOW);
  const plain = lines.map(clean), script = plain.join(' '), fscript = flat(script);
  const words = count(script);
  // 1. structure and length
  if (words < W.min || words > W.max) problems.push(`السكريبت فيه ${words} كلمة (بلا حركات). خاص ${W.min}-${W.max}`);
  if (count(d.hook) > 16) problems.push(`hook فيه ${count(d.hook)} كلمة. خاصو 14 ولا قل`);
  if (d.story.length < 3 || d.story.length > 7) problems.push(`story فيها ${d.story.length} سطور. خاص 3-7`);
  if (!/^و?لكن/.test(flat(d.but)) || !flat(d.but).includes('رد البال')) problems.push('but خاصها تبدا بـ "وَلَكِنْ رْدّْ البَالْ"');
  if (!/صيفط/.test(clean(d.share))) problems.push('share خاصها "صيفط هاد الفيديو لـ..."');
  if (!Array.isArray(d.hashtags) || d.hashtags.length !== 8) problems.push('hashtags: خاص 8 بالضبط');
  // 2. full harakat on every Arabic line (the TTS reads them)
  lines.slice(0, -1).forEach((l, i) => {
    const letters = (l.replace(HARAKAT, '').match(/[ء-ي]/g) || []).length, marks = (l.match(HARAKAT) || []).length;
    if (letters >= 6 && marks / letters < 0.45) problems.push(`السطر ${i + 1} ما فيهش الحركات كاملين`);
  });
  lines.slice(0, -1).forEach((l, i) => {      // and on EVERY Arabic word (2+ letters), not only on most of the line
    const bare = l.split(/\s+/).filter(w => (w.replace(HARAKAT, '').match(/[\u0621-\u064A]/g) || []).length >= 2 && !HARAKAT.test(w) && !/ـ/.test(w));
    if (bare.length) problems.push(`السطر ${i + 1}: كلمات بلا حركات: ${bare.slice(0, 5).join('، ')}`);
  });
  // 3. numbers: written in words; each one listed in numbers[] and proven by the source
  // the exact digits and their line: the repair (and the owner) see what to change
  plain.forEach((l, i) => {
    const noLatin = l.replace(/[A-Za-z0-9.+\-]*[A-Za-z][A-Za-z0-9.+\-]*/g, ' ');
    const ds = [...new Set((noLatin.match(/[0-9٠-٩][0-9٠-٩.,:/%]*/g) || []).map(x => x.replace(/[.,:/]+$/, '')))];
    if (ds.length) problems.push(`السطر ${i + 1}: الرقم ${ds.map(x => '«' + x + '»').join('، ')} مكتوب بالأرقام: كتبو بالحروف (مثلا «جُوجْ»، «تْلْتَاشْ نُونْبْرْ»)`);
  });
  const toDigits = s => String(s).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/(\d)[,\s](?=\d{3}\b)/g, '$1');
  const srcNums = new Set((toDigits(facts).match(/\d+(?:\.\d+)?/g) || []));
  const byId = Object.fromEntries(sources.map(s => [s.id, flat(s.text)]));
  for (const n of d.numbers) {
    const dg = (toDigits(n.digits).match(/\d+(?:\.\d+)?/g) || []);
    if (!dg.length || dg.some(x => !srcNums.has(x))) problems.push(`الرقم "${n.digits}" ما كاينش فالمصادر`);
    if (!byId[n.source] || !byId[n.source].includes(flat(n.quote))) problems.push(`quote ديال الرقم "${n.digits}" ما كايناش حرف بحرف فـ ${n.source}`);
    if (!fscript.includes(flat(n.spoken))) problems.push(`"${clean(n.spoken)}" (spoken) ما كاينش فالسكريبت`);
  }
  const NUMWORD = /^و?(مية|ميات|مليون|ملاين|مليار|ملايير|ألف|الف|آلاف|الاف|ألفين|الفين|عشرين|تلاتين|ربعين|خمسين|ستين|سبعين|تمانين|تسعين|فالمية|حداش|طناش|تلطاش|ربعطاش|خمسطاش|سطاش|سبعطاش|تمنطاش|تسعطاش)$/;
  const spoken = d.numbers.map(n => flat(n.spoken)).join(' | ');
  const loose = [...new Set(fscript.split(' ').filter(w => NUMWORD.test(w)))].filter(w => !spoken.includes(w.replace(/^و/, '')));
  if (loose.length) problems.push('أرقام فالسكريبت ما مذكوراش فـ numbers: ' + loose.join('، '));
  // 4. evidence: word for word in the source it names
  const ev = d.evidence.filter(e => count(e.quote) >= 4);
  if (ev.length < 2) problems.push('evidence: خاص 2 مقاطع على الأقل (4 كلمات ولا كثر) منقولين حرف بحرف');
  for (const e of d.evidence) if (!byId[e.source] || !byId[e.source].includes(flat(e.quote))) problems.push(`evidence ما كايناش حرف بحرف فـ ${e.source}: "${String(e.quote).slice(0, 70)}"`);
  // 5. names and example facts: only from the sources
  const COMMON = new Set('ai video videos app apps cloud data bug bugs hack hacker hackers password passwords email account accounts online offline update internet wifi bluetooth server servers code chatbot agent agents token tokens fake scam link links tech story stories startup ok'.split(' '));
  const ffacts = flat(facts);
  const names = [...new Set((script.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9.'+\-]{1,}/g) || []).map(w => w.replace(/[.'\-]+$/, '')))]
    .filter(w => w.length > 1 && !COMMON.has(w.toLowerCase()) && !ffacts.includes(w.toLowerCase()));
  if (names.length) problems.push('سميات ما كايناش فالمصادر: ' + names.join(', '));
  const LEAK = [['اليابان', /japan/i], ['الطيارات', /flight|plane|aviation|airport|airline/i], ['البورصة', /stock|ipo|exchange|securities|filing|sec\b/i],
    ['البناك', /bank/i], ['بنكة', /bank/i], ['روبو', /robot/i], ['التحويلات', /transfer|payment/i], ['الفرانات', /brake|halt|pause|stop/i]];
  for (const [w, re] of LEAK) if (flat(script).includes(flat(w)) && !re.test(facts)) problems.push(`"${w}" جات من الأمثلة، ماشي من المصادر`);
  // 6. no accusation without an explicit source
  // word starts only (prefixes و ف ل كي ي ت), so "بعضياتهم" is not "اتهم"
  const ACC = /^(و|ف|ل)?(كي|كا|ي|ت|غادي)?(سرق|نصب|نصاب|متهم|تهم|اتهم|فضيح|جريم|احتيال|خان|كذب)/;
  const SRC_ACC = /steal|stole|theft|fraud|scam|accus|alleg|charged|lawsuit|sued|lied|\blie\b|crime|criminal|cheat|escroqu|vol\b|سرقة|احتيال|اتهام/i;
  const accScript = flat(script).replace(/بلا ما نكذبو عليك/g, '');
  const accWords = [...new Set(accScript.split(' ').filter(w => ACC.test(w)))];
  if (accWords.length && !SRC_ACC.test(facts)) problems.push(`اتهام بلا مصدر صريح: ${accWords.map(x => '«' + x + '»').join('، ')}: حيدو ولا قول شكون قالها من المصادر`);
  // 7. Darija, not fusha; Arabic script
  const fusha = [...new Set(script.match(/(?<!\p{L})(سوف|لقد|الذي|التي|الذين|هذا|هذه|يجب|ليس|إن|إنه|إنها|إنهم)(?!\p{L})/gu) || [])];
  if (fusha.length) problems.push('فصحى: ' + fusha.join('، ') + (fusha.some(f => f.startsWith('إن')) ? ' (قول "بلي")' : ''));
  const DARIJA = [[/مهاجم/, 'مهاجمين → هاكرز'], [/توليد ال?كهرباء/, 'توليد الكهرباء → إنتاج الضو']];
  for (const [re, fix] of DARIJA) if (re.test(script)) problems.push('بالدارجة: ' + fix);
  // the certainty of the source: a hedged quote used as evidence needs a hedge in the script
  const HEDGE_SRC = /\b(may|might|could|possib\w*|potential\w*|alleged\w*|reported(ly)?|suspect\w*|likely)\b/i;
  const HEDGE_AR = /احتمال|يمكن|ممكن|كيقولو|كيقول|كيشكو|كيتشك|محتمل|غالبا|ربما|حسب/;
  const hedged = d.evidence.filter(e => HEDGE_SRC.test(String(e.quote)));
  if (hedged.length && !HEDGE_AR.test(script)) problems.push('المصدر كيقول "may/possibly/alleged" وهاد السكريبت قالها بحال إلا مؤكدة: ' + hedged.map(e => '"' + String(e.quote).slice(0, 60) + '"').join(' / '));
  const QUANT = /(?<!\p{L})(بزاف|كلشي|كاملين|ديما)(?!\p{L})/u;
  if (!/\b(many|all|every|always|lots|numerous|most|plenty|entire|whole)\b/i.test(facts)) plain.forEach((l, i) => {
    const qs = [...new Set([...flat(l).matchAll(/(?<!\p{L})[وف]?(بزاف|كلشي|كاملين|ديما)(?!\p{L})/gu)].map(m => m[1]))];
    if (qs.length) problems.push(`السطر ${i + 1}: ${qs.map(x => '«' + x + '»').join('، ')} ما كايناش فالمصدر (many/all/always): حيدها ولا قول غير اللي فالمصدر`);
  });
  const ar = (script.match(/[ء-ي]/g) || []).length, la = (script.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  if (ar < la * 2) problems.push('بزاف ديال الحروف اللاتينية');
  // 8. sources used must exist
  const ids = new Set(sources.map(s => s.id));
  const bad = (d.sources_used || []).filter(x => !ids.has(x));
  if (bad.length) problems.push('sources_used فيها id ما كاينش: ' + bad.join(', '));
  // 9. cover_title (the cover image): 3-6 Darija words, no harakat, a statement (not an order), only facts of the script
  const ctp = [];
  const ct = String(d.cover_title || '').replace(/\s+/g, ' ').trim();
  const ctw = ct.split(' ').filter(Boolean);
  const IMPERATIVE = new Set('شوف دير خلي منع امنع وقف طفي حيد بدل جرب كتب صيفط تابع رد سد حل استعمل نزل حمل فعل بلوكي سمع قرا عرف تعلم اعرف انتبه حضي متخليش ماتخليش تمنع توقف تطفي تحيد تبدل تخلي تستعمل تنزل تحمل تفعل تبلوكي تسد'.split(' '));
  if (!ct) ctp.push('cover_title خاوي');
  else {
    if (/[ً-ْٰ]/.test(ct)) ctp.push('cover_title فيه حركات: كتبو بلا حركات');
    if (ctw.length < 3 || ctw.length > 6) ctp.push(`cover_title فيه ${ctw.length} كلمات: خاص 3-6`);
    if (!/[ء-ي]/.test(ct)) ctp.push('cover_title خاصو يكون بالدارجة');
    if (IMPERATIVE.has(flat(ctw[0]))) ctp.push(`cover_title كيبان بحال أمر («${ctw[0]} …»): كتب جملة واضحة، مثلا «تقدر تمنع …»`);
    const numDigits = new Set((d.numbers || []).flatMap(n => String(n.digits).match(/\d+(?:[.,]\d+)?/g) || []));
    for (const x of ct.match(/\d+(?:[.,]\d+)?/g) || []) if (!numDigits.has(x) && !fscript.includes(x)) ctp.push(`cover_title: الرقم ${x} ما كاينش فالسكريبت`);
    for (const nm of ct.match(/[A-Za-z][A-Za-z0-9.+\-]*/g) || []) if (!fscript.includes(nm.toLowerCase().replace(/[.\-]+$/, ''))) ctp.push(`cover_title: ${nm} ما كاينش فالسكريبت`);
    const fct = flat(ct);
    for (const qw of fct.match(/(?<!\p{L})(بزاف|كلشي|كاملين|ديما)(?!\p{L})/gu) || [])
      if (!new RegExp(`(?<!\\p{L})${qw}(?!\\p{L})`, 'u').test(flat(script))) ctp.push(`cover_title: "${qw}" ما كايناش فالسكريبت (بزاف/كلشي/كاملين/ديما)`);
    if (!HEDGE_AR.test(fct)) {
      const STOPW = new Set('ديال ديالك ديالو اللي هادشي هاد دابا ولكن باش على عند واش غادي كاين كاينة حتى بلي هي هو نتا ليك ليا ما لا بلا'.split(' '));
      const tw = new Set(fct.split(' ').filter(w => w.length >= 3 && !STOPW.has(w)));
      const hedgedLine = plain.find(l => HEDGE_AR.test(l) && flat(l).split(' ').filter(w => tw.has(w)).length >= 2);
      if (hedgedLine) ctp.push('cover_title: السكريبت كيقول "يمكن/احتمال" فهاد المعلومة، العنوان خاصو يقولها حتى هو');
    }
  }
  // a bad title never costs the script: on the last attempt it is dropped (the service then uses the hook title or
  // asks the owner for one), before that it is repaired with the rest
  if (ctp.length && attempt >= (req.max_attempts || 2)) { warnings.push(...ctp, 'cover_title tms7: l-owner ykteb wa7d'); d.cover_title = ''; }
  else problems.push(...ctp);
  // STYLE for Gemini TTS, in the format Parse understands ("STYLE (Voice: Puck): ... \n\nTEXT:\n...")
  const one = s => String(s ?? '').replace(/TEXT:/gi, '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const LABEL = { hook: 'Hook', story: 'Story', why: 'Why it matters', but: 'Honest part ("وَلَكِنْ رْدّْ البَالْ")', question: 'Question', share: 'Share and follow line' };
  const pron = (d.style.pronounce || []).filter(p => p.term && fscript.includes(flat(p.term)));
  const dropped = (d.style.pronounce || []).length - pron.length;
  if (dropped) warnings.push(`${dropped} pronounce terms not in the script (dropped)`);
  const seconds = Math.round(words / WPS / 5) * 5;
  style = `STYLE (Voice: Puck): ${one(d.style.persona)} NOT a narrator, NOT a news anchor. `
    + (d.style.tones || []).map(t => `${LABEL[t.part] || one(t.part)}: ${one(t.tone)}.`).join(' ')
    + ` About ${seconds} seconds. Read only the text below, word for word, in Moroccan Darija. `
    + pron.map(p => `Pronounce "${one(p.term)}" as "${one(p.say)}".`).join(' ')
    + ' Say "AI" in English ("ay-ay"). Do not read any brackets. After the very last word, stay silent for one full second — do not cut the last word.';
  // Telegram: the whole STYLE + TEXT goes in ONE message that Parse reads back (limit 4096, kept with a margin)
  const ttsLen = (style + '\n\nTEXT:\n' + lines.join('\n')).length;
  if (ttsLen > 3500) problems.push(`STYLE + TEXT فيهم ${ttsLen} حرف: خاص 3500 ولا قل (قصر الجمل ولا persona/tones)`);
  status = problems.length ? 'fix' : 'ok';
}
const words = lines.length ? count(lines.map(clean).join(' ')) : 0;
if (fallback) return { json: { story, attempt, retry: true, status: 'fallback', problems, warnings, lines: [], words: 0, seconds: 0, style: '',
  numbers: [], evidence: [], draft: null, transient_retry: true, transient: req.transient || 0, wait_s: 0, writer: 'claude', fallback_reason: fallback,
  feedback: req.feedback, previous: req.previous, tokens: 0 } };
const retry = wait ? true : problems.length > 0 && !['quota', 'unavailable'].includes(status) && !!text && attempt < (req.max_attempts || 2);
if (wait) return { json: { story, attempt, retry: true, status: 'wait', problems, warnings, lines: [], words: 0, seconds: 0, style: '',
  numbers: [], evidence: [], draft: null, transient_retry: true, transient: (req.transient || 0) + 1, ...wait,
  feedback: req.feedback, previous: req.previous, tokens: 0, writer, fallback_reason } };
return { json: { story, attempt, retry, status, wait_s: 0, writer, model, fallback_reason, problems, warnings, lines, words, seconds: Math.round(words / WPS / 5) * 5, style,
  numbers: d?.numbers || [], evidence: d?.evidence || [], draft: d, fixes, previous: (fixes.length ? JSON.stringify(d) : text).slice(0, 8000), feedback: problems.join('\n- '),
  tokens: $json.usageMetadata?.totalTokenCount || 0 } };
