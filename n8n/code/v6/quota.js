// ---- shared quota helpers (pasted at the top of the nodes that call Gemini). RPD resets at midnight Pacific time.
const PT = 'America/Los_Angeles';
const ptDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: PT, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
function resetInfo(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: PT, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(d).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  const left = (24 * 3600 - ((p.hour % 24) * 3600 + p.minute * 60 + p.second)) * 1000;
  const at = new Date(d.getTime() + left);
  const ma = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
  return { minutes: Math.round(left / 60000), at_morocco: ma };
}
function quotaState(mem) {
  const day = ptDay();
  if (!mem.quota || mem.quota.day !== day) mem.quota = { day, writer: 0, score: 0, hit: {} };
  return mem.quota;
}
const isQuotaError = (j) => /429|RESOURCE_EXHAUSTED|quota/i.test(JSON.stringify(j?.error ?? j?.response?.error ?? ''));
// what kind of failure: 'day' (daily quota: stop until the reset), 'minute' (per-minute quota: wait and retry once),
// 'busy' (503 high demand: wait, then the fallback model), 'other'. retry_s from Google's RetryInfo when given.
function classify(j) {
  const e = JSON.stringify(j?.error ?? j?.response?.error ?? j ?? '');
  const m = e.match(/retryDelay\W+(\d+(?:\.\d+)?)s/);
  const retry_s = m ? Math.ceil(+m[1]) : 0;
  if (/429|RESOURCE_EXHAUSTED/.test(e)) return { kind: /PerDay|per day|daily/i.test(e) ? 'day' : 'minute', retry_s };
  if (/\b50[03]\b|UNAVAILABLE|overloaded|high demand/i.test(e)) return { kind: 'busy', retry_s };
  if (/timeout|timed out|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNABORTED|aborted/i.test(e)) return { kind: 'timeout', retry_s };
  return { kind: 'other', retry_s };
}

// state of ONE scheduled run (Pick gives every story the same run id): scripts written so far (reserve stories are
// used only to reach the target), and whether Gemini timed out / was busy (then the next stories go to Claude at once)
function runState(mem, run) {
  mem.runs = mem.runs || {};
  const keys = Object.keys(mem.runs);
  if (!mem.runs[run] && keys.length >= 5) delete mem.runs[keys[0]];
  return (mem.runs[run || 'none'] = mem.runs[run || 'none'] || { written: 0, gemini_down: '' });
}
