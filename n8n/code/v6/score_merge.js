// One item per batch for Top ({response} with VERIFIED results only, local ids). A result whose id/title does not
// match its news is dropped (said in the note); the rest of the batch is kept. A retried batch keeps the pass with
// the most verified results. Only a batch without any JSON (even after its retry) gives nothing.
//__SCORELIB__
const first = $('Score out').all().map((i) => i.json);
const batches = $('Collect').all().map((i) => i.json);
const reqs = $('Score check').all().map((i) => i.json);
const retried = reqs[0]?.skip ? [] : reqs;
const answers = $input.all().map((i) => i.json);
const notes = [];
const out = first.map((f, b) => {
  const batch = batches[b] || { items: [] };
  let r = verifyBatch(f.response, batch);
  const k = retried.findIndex((x) => x.b === b);
  if (k >= 0) {
    const r2 = verifyBatch(geminiText(answers[k]), batch);
    if (r2.parsed && (!r.parsed || r2.news.length > r.news.length)) r = r2;
  }
  if (!r.parsed) notes.push(`Score: batch ${b + 1} bla JSON${k >= 0 ? ' 7ta mor retry' : ''}`);
  else if (r.bad.length) notes.push(`Score: batch ${b + 1}: ${r.bad.length} natija m3a khbar ghalet t7iydat (${r.bad.slice(0, 2).map((x) => `#${x.id} "${x.title}"`).join(', ')})`);
  return { json: { response: JSON.stringify({ news: r.news }), engine: f.engine, score_note: '' } };
});
const note = [first.map((f) => f.score_note).find(Boolean), ...notes].filter(Boolean).join(' · ');
return out.map((o) => ({ json: { ...o.json, score_note: note } }));
