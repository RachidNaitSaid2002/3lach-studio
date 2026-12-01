// The renderer service's answer -> the same shape as a Gemini answer, so Check runs the SAME checks on both writers.
const j = $json;
if (j.ok && j.text) return { json: { candidates: [{ content: { parts: [{ text: j.text }] } }], writer: 'claude', model: j.model || 'claude' } };
// service down (no statusCode), daily limit (429) or a failed run (502): Check reports it, no loop, no gemma
const body = j.body || j.error?.body || j;
const detail = typeof body === 'string' ? (() => { try { return JSON.parse(body); } catch (e) { return { message: body }; } })() : body;
const reason = detail?.reason || (j.error && !j.statusCode ? 'service tafi (127.0.0.1:8787 ma jawbch)' : 'error');
return { json: { writer: 'claude', model: detail?.model || 'claude', claude_error: { reason, used: detail?.used, limit: detail?.limit, resets_at: detail?.resets_at,
  message: String(detail?.message || j.error?.message || '').slice(0, 200) } } };
