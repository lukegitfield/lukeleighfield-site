import posts from '../data/posts.json';
const SITE = 'https://lukeleighfield.fyi';
export function GET() {
  const pages = ['/', '/writing/', '/music/', '/gigs/', '/art/', '/projects/', '/reading/', '/shop/', '/blog/']
    .concat(posts.map((p) => `/blog/${p.slug}/`));
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    pages.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n') + `\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
}
