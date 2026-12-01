//__QUOTA__
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const scripts = $input.all().map(i => i.json).filter(s => s.status !== 'skip');   // reserve stories not needed
const kmem = $getWorkflowStaticData('global');
const kits = kmem.kits = kmem.kits || {};
for (const [k, v] of Object.entries(kits)) if (Date.now() - (v.t || 0) > 14 * 864e5) delete kits[k];   // 14 days
const kitId = (s) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
const top = $('Top').all().map(i => i.json);
let scoreNote = '';
try { scoreNote = $('Score merge').all().map(i => i.json.score_note).find(Boolean) || ''; } catch (e) {}
const done = new Set(scripts.map(s => s.url));
const ok = scripts.filter(s => s.status === 'ok').length;
const quota = scripts.filter(s => s.status === 'quota');
const down = scripts.filter(s => s.status === 'unavailable');
const wrote = s => s.status === 'ok' || s.status === 'fix';            // a script really came back
const byGemini = scripts.filter(s => wrote(s) && s.writer !== 'claude');
const byClaude = scripts.filter(s => wrote(s) && s.writer === 'claude');
const writers = [byGemini.length ? `Gemini ${byGemini.length}` : '', byClaude.length ? `Claude ${byClaude.length} (fallback)` : ''].filter(Boolean).join(' · ');
const r0 = resetInfo();
const head = [`🗞️ <b>3lach.ai · ${$now.setZone('Africa/Casablanca').toFormat('yyyy-MM-dd')}</b>`,
  `🎬 ${scripts.length} scripts (${ok} ✅) · 💡 ${top.length - done.size} ideas${writers ? ' · ✍️ ' + writers : ''}`,
  down.length ? `⛔ <b>Gemini w Claude ma khdmouch</b> f ${down.length} script(s): chouf s-sabab t7t. Ma kayn ta retry otomatik w ta gemma.` : '',
  quota.length ? `⚠️ <b>Quota dyal Gemini salat</b>: ${quota.length} script(s) ma tktbouch. Kayrj3 m3a ${r0.at_morocco} (wqt Maroc, f ~${r0.minutes} min). Ma kayn ta retry otomatik.` : '',
  scoreNote ? `⚠️ ${esc(scoreNote)}` : '',
  'Wrek ✅ Approve t7t script bach it-sawb l-audio. Bghiti tbdl chi 7aja: dir Reply b l-text kaml m9ad.'].filter(Boolean).join('\n');
const messages = [head];
scripts.forEach((r, i) => {
  const srcs = (r.sources || []).map(s => `${s.id} · ${esc(s.publisher)} (${esc(s.kind)}) · ${esc(s.url)}`);
  messages.push([
    `🎬 <b>${i + 1}/${scripts.length}</b> · [${r.score}] ${esc(r.category)} · ${esc(r.publisher)}${r.trusted ? '' : ' ⚠️ source not on the trusted list'}${r.repeat ? ' · ♻️ repeat' : ''}`,
    `<b>${esc(r.title)}</b>`,
    wrote(r) ? (r.writer === 'claude' ? `✍️ Claude (${esc(r.model || 'claude')}) · Gemini ma khdmch: ${esc(r.fallback_reason)}` : `✍️ Gemini (${esc(r.model || 'gemini')})`)
      : r.writer === 'claude' && r.fallback_reason ? `Gemini ma khdmch: ${esc(r.fallback_reason)}` : '',
    r.status === 'ok' ? '✅ daz l-checks. Sme3 l-audio 9bel ma tnchr' : r.status === 'quota' ? '⏸️ ' + esc(r.problems.join(' | ')) : r.status === 'thin' ? '📄 ' + esc(r.problems.join(' | ')) : r.status === 'unavailable' ? '⛔ ' + esc(r.problems.join(' | ')) : '❌ ' + esc(r.problems.join(' | ')),
    r.words ? `⏱️ ~${r.seconds}s · ${r.words} words · 🔁 ${r.attempts} tries · 🔢 ${r.numbers.length} numbers verified · 🧾 ${r.evidence.length} quotes` : '',
    srcs.length ? '📚 Sources:\n' + srcs.join('\n') : '',
    r.caption ? `💬 ${esc(r.caption)}` : '',
    esc(r.hashtags),
    r.fixes?.length ? esc(r.fixes.join('\n')) : '',
    r.warnings?.length ? '⚠️ ' + esc(r.warnings.join(' | ')) : '',
    r.check ? '🔎 ' + esc(r.check) : ''
  ].filter(Boolean).join('\n'));
  if (r.tts) {
    // cover title + sources + numbers travel with the script: a short kit id in the message, the data in the workflow
    // memory (Parse / Reel input read them back when the voice is made). Never read by the TTS (cut by Parse).
    const kid = kitId(String(r.url || r.title) + '|' + r.tts.length);
    kits[kid] = { t: Date.now(), cover_title: r.cover_title || '', sources: (r.sources || []).map(s => ({ id: s.id, publisher: s.publisher, kind: s.kind, url: s.url })),
      numbers: (r.numbers || []).map(n => ({ digits: n.digits, spoken: n.spoken })) };
    messages.push({ approve: true, text: '<pre>' + esc(r.tts.slice(0, 3600)) + '</pre>' + `\n🖼️ Cover: ${esc(r.cover_title || '-')}\n🔖 kit ${kid}` });
  }
});
const rest = top.filter(r => !done.has(r.url)).map(r =>
  `[${r.score}] ${esc(r.category)} · ${esc(r.title)}\n${esc(r.hook_darija)}${r.hook_warning ? '\n⚠️ ' + esc(r.hook_warning) : ''}\n${esc(r.url)}`);
const first = top[0] || {};
rest.push(`scored ${esc(first.scored)} · failed batches ${esc(first.failed_batches)} · failed sources: ${esc(first.failed_sources)}`);
let box = '💡 <b>Other ideas (no script)</b>\n\n';
for (const b of rest) {
  if ((box + b).length > 3800) { messages.push(box); box = ''; }
  box += b + '\n\n';
}
messages.push(box);
return messages.map(m => ({ json: typeof m === 'string' ? { text: m.slice(0, 4000), approve: false } : m }));
