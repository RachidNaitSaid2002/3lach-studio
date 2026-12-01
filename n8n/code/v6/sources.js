// One item per source to fetch: the article of the story (S1) + up to 2 other articles of the same story ("also").
const MAX_ALSO = 2;
const story = $input.first().json;
const urls = [story.url, ...(story.also || [])].filter((u, i, a) => u && a.indexOf(u) === i).slice(0, 1 + MAX_ALSO);
return urls.map((url, i) => ({ json: { sid: 'S' + (i + 1), url, story } }));
