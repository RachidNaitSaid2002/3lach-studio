// Reads every fetched article (blocked sites / Google News links fall back to the RSS text for S1, are dropped for
// the others). Output: ONE item per story with sources [{id, publisher, url, text, kind}] and facts = all texts.
const reqs = $('Sources').all().map(i => i.json);
const story = reqs[0].story;
const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;|&ldquo;|&rdquo;/g, '"')
  .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n));
const JUNK = /cookie|subscribe|newsletter|sign up|all rights reserved|©|advertis|read more|related:|follow us/i;
const articleOf = html => {
  const body = String(html || '').replace(/<(script|style|noscript|nav|header|footer|aside|form|figure)\b[\s\S]*?<\/\1>/gi, ' ');
  const paras = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => decode(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()).filter(p => p.length > 40 && !JUNK.test(p));
  return [...new Set(paras)].join('\n').slice(0, 4000);
};
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'source'; } };
const sources = [];
$input.all().forEach((it, i) => {
  const r = reqs[i] || {};
  const art = /news\.google\.com/.test(r.url || '') ? '' : articleOf(it.json.html || it.json.data);
  if (r.sid === 'S1') {
    // Top passes the RSS text as story.facts ("title. snippet"); long/snippet only exist before Top
    const rss = String(story.facts || ((story.title || '') + '. ' + (story.long || story.snippet || '')));
    const use = art.length > rss.length + 200;
    sources.push({ id: 'S1', publisher: story.publisher || host(r.url), url: r.url, kind: use ? 'article' : 'rss snippet', text: use ? story.title + '.\n' + art : rss });
  } else if (art.length > 300) {
    sources.push({ id: r.sid, publisher: host(r.url), url: r.url, kind: 'article', text: art });
  }
});
const facts = sources.map(s => `[${s.id}] ${s.text}`).join('\n\n');
return [{ json: { ...story, sources, facts, article: sources[0]?.kind === 'article' } }];
