// One result per story: the TTS text (STYLE + TEXT with harakat) or the reason why there is none.
//__QUOTA__
const dmem = $getWorkflowStaticData('global');
const norm = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// memory: a story is skipped for 7 days once it got a script or was too thin; a story whose writers failed
// (quota / API down) is NOT remembered, so a later run can take it again
const remember = (s) => { dmem.sent = dmem.sent || []; dmem.sent.push({ url: s.url, title: norm(s.title), at: Date.now() }); };
const j = $json, d = j.draft || {};
if (j.call === false && j.skip) return { json: { ...j.story, status: 'skip', problems: [], warnings: [], attempts: 0, words: 0, seconds: 0, tts: '', caption: '', hashtags: '', evidence: [], numbers: [] } };
const rs = runState(dmem, (j.story || {}).run);
if (j.call === false && j.thin) {   // not enough source text: never write 170 words from a title
  remember(j.story);
  return { json: { ...j.story, status: 'thin', problems: [`source qsir: ${j.thin.words} klma f l-masadir (khass ${j.thin.min}+). Ma tktbch script bach ma nzidouch mn rasna.`],
    warnings: [], attempts: 0, words: 0, seconds: 0, tts: '', caption: '', hashtags: '', evidence: [], numbers: [] } };
}
if (j.call === false) {   // our daily cap (or a 429) stopped the writer: no request was sent
  rs.written += 1;
  const qt = j.quota || {};
  return { json: { ...j.story, status: 'quota', problems: [`quota dyal writer salat (${qt.used}/${qt.limit} lyoum)`], warnings: [], attempts: j.attempt - 1,
    quota: qt, words: 0, seconds: 0, tts: '', caption: '', hashtags: '', evidence: [], numbers: [] } };
}
const lines = j.lines || [];
const st = ['quota', 'unavailable'].includes(j.status) ? j.status : j.problems.length ? 'fix' : 'ok';
rs.written += 1;
if (st === 'ok' || st === 'fix') remember(j.story);
return { json: {
  ...j.story,
  writer: j.writer || 'gemini', model: j.model || '', fallback_reason: j.fallback_reason || '',
  status: st,
  problems: j.problems, warnings: j.warnings, attempts: j.attempt, words: j.words, seconds: j.seconds,
  tts: lines.length && !j.problems.length ? j.style + '\n\nTEXT:\n' + lines.join('\n') : '',
  draft_tts: lines.length && j.problems.length ? j.style + '\n\nTEXT:\n' + lines.join('\n') : '',
  caption: String(d.caption || ''), hashtags: Array.isArray(d.hashtags) ? d.hashtags.join(' ') : '',
  evidence: j.evidence || [], numbers: j.numbers || [], tokens: j.tokens || 0,
  cover_title: String(d.cover_title || '').replace(/[ً-ْٰ]/g, '').trim(),
  fixes: j.fixes || []
} };
