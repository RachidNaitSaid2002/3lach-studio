// GET /events gives ONE event (or nothing), already shaped for Telegram by the service.
// One event = one Telegram message. "seq" is acked only after that message is sent.
const ev = $json.event;
if (!ev || !ev.telegram) return [];          // nothing to send, or the service is down (no stop, no error)
const m = ev.telegram;
const u16 = (s) => [...String(s || '')].reduce((n, ch) => n + (ch.codePointAt(0) > 0xffff ? 2 : 1), 0);
const clamp = (s, n) => { let t = String(s || ''); while (u16(t) > n) t = t.slice(0, -Math.max(1, Math.ceil((u16(t) - n) / 2))); return t; };
const out = { seq: ev.seq, method: m.method, reply_markup: m.reply_markup || null, reply_parameters: m.reply_parameters || null };
if (m.file) Object.assign(out, { file: m.file, field: m.field, caption: clamp(m.caption, 1024) });
else out.text = clamp(m.text, 4096);
return [{ json: out }];
