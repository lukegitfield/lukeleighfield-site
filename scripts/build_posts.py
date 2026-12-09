# Builds src/data/posts.json from the Squarespace export + merged/new markdown posts.
import xml.etree.ElementTree as ET, re, json, html, sys, datetime
from urllib.parse import urlparse, parse_qs, unquote
from bs4 import BeautifulSoup, NavigableString, Comment
import markdown
OUT = sys.argv[1]
ns={'wp':'http://wordpress.org/export/1.2/','content':'http://purl.org/rss/1.0/modules/content/'}
plan=json.load(open('blog-plan.json'))
absorbed={a:k for k,v in plan['merged'].items() for a in v['absorbs']}
items=[i for i in ET.parse('export.xml').findall('.//item') if i.findtext('wp:post_type',namespaces=ns)=='post']

def fix_link(h):
    if not h: return h
    m=re.match(r'^(?:https?://)?(?:www\.)?lukeleighfield\.fyi(/.*)?$',h)
    if m: h=m[1] or '/'
    if h.startswith('/blog/'):
        base=h.split('?')[0].rstrip('/')
        h=absorbed.get(base, base)
    return h

def embed(src):
    if src.startswith('//'): src='https:'+src
    q=parse_qs(urlparse(src).query)
    if 'cdn.embedly.com' in src:
        inner=q.get('src',[''])[0]; schema=q.get('schema',[''])[0]
        if schema=='youtube' or 'youtube.com' in inner:
            vid=re.search(r'embed/([\w-]{6,})',inner)
            if vid: return ('yt', 'https://www.youtube-nocookie.com/embed/'+vid[1])
        if schema=='spotify': return ('sp', inner)
        return ('other', q.get('url',[inner])[0])
    vid=re.search(r'youtube\.com/embed/([\w-]{6,})',src)
    if vid: return ('yt','https://www.youtube-nocookie.com/embed/'+vid[1])
    return ('other',src)

def clean(h):
    s=BeautifulSoup(h,'html.parser')
    for c in s.find_all(string=lambda t: isinstance(t,Comment)): c.extract()
    out=BeautifulSoup('','html.parser'); hero=None; blocks=[]
    def inline(el):
        r=''
        for n in el.children:
            if isinstance(n,NavigableString): r+=html.escape(str(n),quote=False); continue
            t=n.name
            if t=='a': r+=f'<a href="{html.escape(fix_link(n.get("href","")))}">{inline(n)}</a>'
            elif t in('strong','b'): r+=f'<strong>{inline(n)}</strong>'
            elif t in('em','i'): r+=f'<em>{inline(n)}</em>'
            elif t=='br': r+='<br>'
            elif t=='p': r+=inline(n)
            else: r+=inline(n)
        return r.strip()
    def walk(el):
        nonlocal hero
        for n in el.children:
            if isinstance(n,NavigableString): continue
            t=n.name
            if t=='img':
                u=n.get('src','').replace('?format=original','')+'?format=1500w'
                if hero is None and not blocks: hero=u; continue
                blocks.append(f'<figure><img src="{html.escape(u)}" alt="" loading="lazy"></figure>')
            elif t=='iframe':
                k,u=embed(n.get('src',''))
                if k=='yt': blocks.append(f'<div class="embed"><iframe src="{u}" title="YouTube video" loading="lazy" allowfullscreen allow="encrypted-media; picture-in-picture"></iframe></div>')
                elif k=='sp': blocks.append(f'<div class="embed sp"><iframe src="{html.escape(u)}" title="Spotify" loading="lazy" allow="encrypted-media"></iframe></div>')
                else: blocks.append(f'<p><a href="{html.escape(u)}">Watch ↗</a></p>')
            elif t=='p':
                x=inline(n)
                if x and x!='&nbsp;': blocks.append(f'<p>{x}</p>')
            elif t=='h1': blocks.append(f'<h2>{inline(n)}</h2>')
            elif t=='h2': blocks.append(f'<h3>{inline(n)}</h3>')
            elif t in('h3','h4'): blocks.append(f'<h4>{inline(n)}</h4>')
            elif t in('ul','ol'):
                blocks.append(f'<{t}>'+''.join(f'<li>{inline(li)}</li>' for li in n.find_all('li',recursive=False))+f'</{t}>')
            elif t=='blockquote': blocks.append(f'<blockquote><p>{inline(n)}</p></blockquote>')
            else: walk(n)
    walk(s)
    return hero,'\n'.join(blocks)

def excerpt(h):
    ps=[x.get_text(' ',strip=True) for x in BeautifulSoup(h,'html.parser').find_all('p')]
    t=next((x for x in ps if len(x)>=60), ps[0] if ps else '')
    return (t[:157].rsplit(' ',1)[0]+'…') if len(t)>160 else t

posts=[]
for p in items:
    link=p.findtext('link').rstrip('/')
    if link in plan['exclude'] or link in absorbed or link in plan['merged']: continue
    hero,body=clean(p.findtext('content:encoded',namespaces=ns))
    posts.append({'slug':link.split('/')[-1],'title':p.findtext('title'),'date':p.findtext('wp:post_date',namespaces=ns)[:10],'hero':hero,'html':body,'excerpt':excerpt(body)})

def from_md(path):
    t=open(path).read(); fm,body=t.split('---\n',2)[1:]
    meta={}
    for line in fm.strip().split('\n'):
        k,v=line.split(':',1); meta[k.strip()]=v.strip().strip('"')
    hero=meta.get('hero')
    m=re.match(r'\s*!\[[^\]]*\]\(([^)]+)\)\s*\n',body)
    if not hero and m: hero=m[1]; body=body[m.end():]
    h=markdown.markdown(body, extensions=['extra'])
    h=re.sub(r'<p><img alt="([^"]*)" src="([^"]+)" ?/?></p>', lambda m: f'<figure><img src="{m[2]}" alt="{m[1]}" loading="lazy">'+(f'<figcaption>{m[1]}</figcaption>' if m[1] else '')+'</figure>', h)
    h=re.sub(r'href="([^"]+)"', lambda m: 'href="'+html.escape(fix_link(html.unescape(m[1])))+'"', h)
    if hero and 'squarespace-cdn' in hero: hero+='?format=1500w'
    h=re.sub(r'(images\.squarespace-cdn\.com/[^"?]+)"', r'\1?format=1500w"', h)
    d={'slug':meta['slug'],'title':meta['title'],'date':meta['date'],'hero':hero,'html':h,'excerpt':excerpt(h)}
    for k in ('subtitle','note','updated'):
        if k in meta: d[k]=meta[k]
    return d
for k,v in plan['merged'].items(): posts.append(from_md(v['file']))
posts.append(from_md('blog-src/in-memory-of-hyko.md'))
posts.sort(key=lambda x:x['date'], reverse=True)
json.dump(posts, open(OUT,'w'), ensure_ascii=False, indent=1)
print(len(posts),'posts;', sum(1 for x in posts if x['hero']),'with hero')
