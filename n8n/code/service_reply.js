// answer of the local service to a button/reply: tell the owner only what needs telling
const out = [];
const clamp = (s) => { const t = String(s || ''); return t.length > 3900 ? t.slice(0, 3900) + ' …' : t; };
for (const [i, it] of $input.all().entries()) {
  const a = $('Reel actions').itemMatching(i)?.json || {};
  const code = it.json.statusCode, body = it.json.body || {};
  if (a.action === 'list' && code === 200) {
    const rows = (body.jobs || []).map(j => `${j.id} · ${j.state} · rev ${j.rev}${j.step ? ' · ' + j.step : ''}`);
    out.push({ json: { text: rows.length ? '🎬 Reels:\n' + rows.join('\n') : '🎬 ma kayn ta reel' } });
  } else if (code === undefined || code === 0 || it.json.error) {
    out.push({ json: { text: '❌ service 127.0.0.1:8787 ma jawbch (wach khddam?)' } });
  } else if (code >= 300 && code !== 422) {   // 422 (edit errors) arrive as an event with details
    out.push({ json: { text: `⚠️ ${a.action || 'reel'}: ${body.detail || body.error || code}` } });
  }
}
return out.map(o => ({ json: { text: clamp(o.json.text) } }));
