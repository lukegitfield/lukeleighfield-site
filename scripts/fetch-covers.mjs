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
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url);
      if (r.status === 429 || r.status >= 500) { await sleep(3000); continue; }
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

const isbn10 = (isbn) => {
  if (!isbn) return null;
  if (isbn.length === 10) return isbn;
  if (isbn.length !== 13 || !isbn.startsWith('978')) return null;
  const core = isbn.slice(3, 12); let sum = 0;
  for (let i = 0; i < 9; i++) sum += (10 - i) * Number(core[i]);
  const c = (11 - (sum % 11)) % 11;
  return core + (c === 10 ? 'X' : String(c));
};
const firstAuthor = (a) => (a || '').split(/ & | et al\./)[0];

async function find(title, author, isbn) {
  let img;
  if (isbn) {
    if ((img = await getImage(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`))) return img;
    const i10 = isbn10(isbn);
    if (i10 && (img = await getImage(`https://images-na.ssl-images-amazon.com/images/P/${i10}.01.LZZZZZZZ.jpg`))) return img;
  }
  const s = await getJSON(`https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(firstAuthor(author))}&limit=5&fields=cover_i,isbn`);
  for (const d of (s && s.docs) || []) {
    if (d.cover_i && (img = await getImage(`https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`))) return img;
  }
  for (const media of ['ebook', 'audiobook']) {
    const a = await getJSON(`https://itunes.apple.com/search?media=${media}&limit=5&country=gb&term=${encodeURIComponent(title + ' ' + firstAuthor(author))}`);
    for (const r of (a && a.results) || []) {
      const name = (r.trackName || r.collectionName || '').toLowerCase();
      const want = title.toLowerCase().split(/[:(]/)[0].trim();
      const u = r.artworkUrl100;
      if (u && name.includes(want.slice(0, 12)) && (img = await getImage(u.replace('100x100', '600x600')))) return img;
    }
  }
  const g = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=${isbn ? 'isbn:' + isbn : `intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(firstAuthor(author))}`}&maxResults=5`);
  for (const item of (g && g.items) || []) {
    const u = gbThumb(item);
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
