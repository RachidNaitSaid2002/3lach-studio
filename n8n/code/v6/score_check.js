// After the first Score pass: which batches need ONE more request: no JSON, or many results (30%+) whose id/title do
// not match their news (a shifted batch). A few wrong results are simply dropped (Score merge), never the batch.
// Only Gemini batches, only within the daily Score cap. Output: the retry requests, or ONE {skip} item (so exactly
// one branch runs and "Score merge" runs once).
//__QUOTA__
//__SCORELIB__
const MAX_RETRY = 4, SCORE_RPD = 40;
const mem = $getWorkflowStaticData('global');
const q = quotaState(mem);
const batches = $('Collect').all().map((i) => i.json);
const bodies = $('Score body').all().map((i) => i.json);
const out = [];
$input.all().forEach((it, b) => {
  const r = verifyBatch(it.json.response, batches[b] || { items: [] });
  const total = r.news.length + r.bad.length;
  const need = !r.parsed || (total > 0 && r.bad.length / total >= 0.3);
  if (need && it.json.engine === 'gemini' && bodies[b] && !q.hit.score && q.score < SCORE_RPD && out.length < MAX_RETRY) {
    q.score += 1;
    out.push({ json: { b, url: bodies[b].url, gemini_body: bodies[b].gemini_body, why: r.parsed ? `${r.bad.length}/${total} natija ma tab9atch` : 'JSON ghalet' } });
  }
});
return out.length ? out : [{ json: { skip: true } }];
