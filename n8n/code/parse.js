const ME = 7994050999; // only this Telegram user
const updates = $json.result || [];
if (!updates.length) return [];
const jobs = [];   // TTS jobs (unchanged behaviour of the current workflow)
const reel = [];   // reel actions for the local service (127.0.0.1:8787)
const ACT = { ap: 'approve', cx: 'cancel', rd: 'redo', rt: 'retry', ac: 'approve',
  vr: 'visuals/render', vd: 'visuals/redo', vl: 'visuals/library', vb: 'visuals/bespoke', vc: 'visuals/classic' };
const ACK = { ap: '✅ approved', cx: '🛑 cancelled', rd: '🔁 back to review', rt: '🔁 retry', ac: '🎞️ classic',
  vr: '✅ render', vd: '🔁 redo visuels', vl: '📚 library', vb: '⏳ bespoke', vc: '🎞️ classic' };
// a contact sheet is recognised by ITS OWN buttons (vr/vd/vl:<job>:<rev>) or its first line "🎨 Visuals · <job> · rev <n>"
function sheetOf(msg) {
  if (!msg) return null;
  const btns = (msg.reply_markup?.inline_keyboard || []).flat().map(b => b.callback_data || '');
  for (const d of btns) {
    const m = /^(vr|vd|vl|vb|vc):(-?\d+-\d+):(\d+)$/.exec(d);
    if (m) return { job: m[2], rev: Number(m[3]) };
  }
  const h = /^(?:🎨|⏸️) Visuals · (-?\d+-\d+) · rev (\d+)/.exec(String(msg.text || msg.caption || ''));
  return h ? { job: h[1], rev: Number(h[2]) } : null;
}
// a review message is recognised by ITS OWN buttons (ap/cx:<job>:<rev>) or its first line "🎬 Reel · <job> · rev <n>"
function reviewOf(msg) {
  if (!msg) return null;
  const btns = (msg.reply_markup?.inline_keyboard || []).flat().map(b => b.callback_data || '');
  for (const d of btns) {
    const m = /^(ap|cx):(-?\d+-\d+):(\d+)$/.exec(d);
    if (m) return { job: m[2], rev: Number(m[3]) };
  }
  const t = String(msg.text || msg.caption || '');
  const h = /^🎬 Reel · (-?\d+-\d+) · rev (\d+)/.exec(t);
  return h ? { job: h[1], rev: Number(h[2]) } : null;
}
for (const u of updates) {
  const cb = u.callback_query, m = u.message;
  // ---- buttons
  if (cb) {
    if (cb.from.id !== ME) continue;
    if (cb.data === 'rl') {           // 🎬 Reel under a voice
      reel.push({ action: 'create', callback_id: cb.id, ack: '🎬 Reel: bdina', method: 'POST', path: '/jobs',
        body: { chat_id: cb.message.chat.id, audio_message_id: cb.message.message_id } });
      continue;
    }
    const a = /^(ap|cx|rd|rt|ac|vr|vd|vl|vb|vc):(-?\d+-\d+):(\d+)$/.exec(cb.data || '');
    if (a) {
      const body = a[1] === 'ac' ? { rev: Number(a[3]), engine: 'classic' } : { rev: Number(a[3]) };
      reel.push({ action: ACT[a[1]], callback_id: cb.id, ack: ACK[a[1]], method: 'POST', path: `/jobs/${a[2]}/${ACT[a[1]]}`, body, job: a[2] });
      continue;
    }
    if (cb.data !== 'voice') continue;
  }
  // ---- messages
  if (m && m.from.id === ME && m.text === '/reels') { reel.push({ action: 'list', method: 'GET', path: '/jobs' }); continue; }
  if (m && m.from.id === ME && m.reply_to_message && m.text) {
    const sh = sheetOf(m.reply_to_message);
    if (sh) {                         // reply to a contact sheet: redo the visuals with this owner note, NEVER a TTS job
      reel.push({ action: 'visuals/redo', method: 'POST', path: `/jobs/${sh.job}/visuals/redo`, body: { rev: sh.rev, note: m.text }, job: sh.job });
      continue;
    }
    const r = reviewOf(m.reply_to_message);
    if (r) {                          // reply to a review: on-screen text edits, NEVER a TTS job
      reel.push({ action: 'edit', method: 'POST', path: `/jobs/${r.job}/edits`, body: { rev: r.rev, text: m.text }, job: r.job });
      continue;
    }
  }
  // ---- TTS (same as the current workflow)
  let source, custom = '', callback_id = '';
  if (cb && cb.from.id === ME && cb.data === 'voice') { source = cb.message; callback_id = cb.id; }
  else if (m && m.from.id === ME && m.reply_to_message && m.text) { source = m.reply_to_message; custom = m.text; }
  else continue;
  const parts = String(source?.text || '').split('\n\nTEXT:\n');
  if (parts.length !== 2) continue; // not a script message
  // Gemini 3.8 TTS: delivery goes in "style", "text" is read word for word
  const style = parts[0].replace(/^STYLE \(Voice: Puck\):\s*/, '').replace(/Read only the text below.*?Darija\.\s*/, 'Speak in Moroccan Darija. ')
    .replace(/\s*After the very last word.*$/, '');
  const text = custom.includes('TEXT:') ? custom.split('TEXT:')[1].trim() : (custom || parts[1]).trim();
  if (jobs.some(j => j.message_id === source.message_id && j.text === text + ' <short pause>')) continue; // double tap
  jobs.push({ callback_id, message_id: source.message_id, style, text: text + ' <short pause>', edited: !!custom });
}
return [{ json: { offset: updates.at(-1).update_id + 1, jobs, reel } }];
