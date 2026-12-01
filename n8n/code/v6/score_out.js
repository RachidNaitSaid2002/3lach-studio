// Same output as the old Ollama Score node ({response: "<json text>"}), whatever the engine, so Top is unchanged.
//__QUOTA__
const mem = $getWorkflowStaticData('global');
const q = quotaState(mem);
return $input.all().map((it, i) => {
  const j = it.json;
  const req = $('Score body').all()[i]?.json || {};
  if (j.response !== undefined) return { json: { response: j.response, engine: 'gemma', score_note: req.score_note || '' } };
  if (isQuotaError(j)) q.hit.score = true;
  const text = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  return { json: { response: text, engine: 'gemini', score_note: req.score_note || (isQuotaError(j) ? 'Score: Gemini 429 (quota)' : ''),
    error: text ? '' : String(j.error?.message || j.error || 'empty').slice(0, 200) } };
});
