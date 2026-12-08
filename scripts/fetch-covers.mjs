// Finds a cover for every book in src/data/books.json and saves it in public/covers/.
// Tries Open Library by ISBN, then Google Books by ISBN, then Google Books and
// Open Library by title and author. Books that already have a cover are skipped,
// so it only looks up new books. Run: node scripts/fetch-covers.mjs
import fs from 'node:fs';
import path from 'node:path';

const BOOKS = JSON.parse(fs.readFileSync('src/data/books.json', 'utf8'));
const OUT = 'public/covers';
const MAP = 'src/data/covers.json';
const covers = fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP, 'utf8')) : {};
fs.mkdirSync(OUT, { recursive: true });

export const keyFor = (title, author) =>
  (title + '-' + author).toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getImage(url) {
  try {
    const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'lukeleighfield.fyi cover fetcher' } });
    if (!r.ok) return null;
    const type = r.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 2500 ? buf : null; // skip blank placeholders
  } catch { return null; }
}
async function getJSON(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url);
      if (r.status === 429 || r.status >= 500) { await sleep(5000 * (i + 1)); continue; }
      return r.ok ? await r.json() : null;
    } catch { await sleep(2000); }
  }
  return null;
}
const gbThumb = (item) => {
  const l = item && item.volumeInfo && item.volumeInfo.imageLinks;
  const u = l && (l.extraLarge || l.large || l.medium || l.thumbnail || l.smallThumbnail);
  return u ? u.replace('http://', 'https://').replace('&edge=curl', '') : null;
};

async function find(title, author, isbn) {
  if (isbn) {
    let img = await getImage(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`);
    if (img) return img;
    const g = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`);
    const u = g && g.items && gbThumb(g.items[0]);
    if (u && (img = await getImage(u))) return img;
  }
  const s = await getJSON(`https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent((author || '').split(/ & | et al\./)[0])}&limit=5&fields=cover_i`);
  for (const d of (s && s.docs) || []) {
    if (!d.cover_i) continue;
    const img = await getImage(`https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`);
    if (img) return img;
  }
  const q = `intitle:${encodeURIComponent(title)}` + (author ? `+inauthor:${encodeURIComponent(author.split(/ & | et al\./)[0])}` : '');
  const g = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=${q}&maxResults=5`);
  for (const item of (g && g.items) || []) {
    const u = gbThumb(item); let img;
    if (u && (img = await getImage(u))) return img;
  }
  return null;
}

let found = 0, missing = [];
for (const [, title, author, isbn] of BOOKS) {
  const key = keyFor(title, author);
  if (covers[key] && fs.existsSync(path.join('public', covers[key]))) continue;
  const img = await find(title, author, isbn);
  if (img) { fs.writeFileSync(path.join(OUT, key + '.jpg'), img); covers[key] = `/covers/${key}.jpg`; found++; }
  else missing.push(`${title} — ${author}`);
  await sleep(400);
}
fs.writeFileSync(MAP, JSON.stringify(covers, null, 1));
console.log(`New covers: ${found}. Total with covers: ${Object.keys(covers).length} of ${BOOKS.length}.`);
if (missing.length) console.log('Still missing:\n' + missing.join('\n'));
