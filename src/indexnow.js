// IndexNow tells Bing, Yandex and other participating engines about new or changed URLs immediately. (Google does not use IndexNow; use Search Console.)
async function submit(urls) {
  const key = process.env.INDEXNOW_KEY, base = process.env.BASE_URL;
  if (!key || !base) return { skipped: 'Set INDEXNOW_KEY and BASE_URL' };
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(base).host, key, keyLocation: `${base}/${key}.txt`, urlList: urls.slice(0, 10000) }), signal: AbortSignal.timeout(15000) });
  return { status: r.status };
}
module.exports = { submit };
