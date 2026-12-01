// ---- shared Score helpers (pasted in Score check / Score merge). Every result must give back the GLOBAL id of its
// news AND the start of its title; a result whose title does not match the news at that id is never used.
const tok = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
// the model often echoes the line as written in the list: "12. Advent of Code 2026 -- Article URL: …" -> drop the
// number prefix and everything after " -- " (the snippet); spaces / punctuation / case do not matter
const cleanTitle = (t) => String(t || '').replace(/^\s*[#(\[]?\d+\s*[.):\]\-–—]?\s*/, '').split(/\s+--\s+|\s+—\s+Article URL/)[0];
function titleMatch(given, real) {
  const g = tok(cleanTitle(given)).slice(0, 8), r = new Set(tok(real));
  if (!g.length) return false;
  const hit = g.filter((w) => r.has(w)).length;
  return hit >= Math.min(3, g.length) && hit / g.length >= 0.6;
}
// -> { parsed, news (verified, LOCAL ids for Top), bad: [{id, title}] }
function verifyBatch(text, batch) {
  let arr;
  try { arr = JSON.parse(text).news; if (!Array.isArray(arr)) throw 1; } catch (e) { return { parsed: false, news: [], bad: [] }; }
  const base = batch.base || 0, seen = new Set(), news = [], bad = [];
  for (const s of arr) {
    const local = Number(s.id) - base;
    const item = batch.items[local];
    if (!item || !titleMatch(s.title, item.title)) { bad.push({ id: s.id, title: String(s.title || '').slice(0, 60) }); continue; }
    if (seen.has(local)) continue;
    seen.add(local);
    news.push({ ...s, id: local });
  }
  return { parsed: true, news, bad };
}
const geminiText = (j) => (j?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
