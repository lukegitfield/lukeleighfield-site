# Downloads every external blog image (Squarespace, Substack) into public/blog-img
# and points src/data/posts.json at the local copies. Safe to re-run.
import json, re, hashlib, io, os, urllib.request
from PIL import Image, ImageOps
P = 'src/data/posts.json'; OUT = 'public/blog-img'
os.makedirs(OUT, exist_ok=True)
posts = json.load(open(P))
EXT = re.compile(r'https://(?:images\.squarespace-cdn\.com|substack-post-media\.s3\.amazonaws\.com|substackcdn\.com)/[^"\s)]+')
done, failed = {}, []
def local(url):
    if url in done: return done[url]
    name = hashlib.sha1(url.encode()).hexdigest()[:16] + '.jpg'
    path = f'{OUT}/{name}'
    if not os.path.exists(path):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            data = urllib.request.urlopen(req, timeout=60).read()
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
            im = im.convert('RGB') if im.mode not in ('RGB',) else im
            im.thumbnail((1600, 1600))
            im.save(path, 'JPEG', quality=82, optimize=True, progressive=True)
        except Exception as e:
            failed.append((url, str(e))); done[url] = url; return url
    done[url] = '/blog-img/' + name
    return done[url]
for p in posts:
    if p.get('hero') and EXT.match(p['hero']): p['hero'] = local(p['hero'])
    p['html'] = EXT.sub(lambda m: local(m.group(0).replace('&amp;', '&')), p['html'])
json.dump(posts, open(P, 'w'), ensure_ascii=False, indent=1)
print(len(done), 'images;', len(failed), 'failed')
for u, e in failed: print('FAIL', u, e)
