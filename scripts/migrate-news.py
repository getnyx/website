#!/usr/bin/env python3
"""One-time migration of nyxsec.dev/news/*.html into blog posts.

Keeps each article's own HTML body (Markdown allows raw HTML) so wording and
media stay exactly as published; converts terminal blocks into fenced code,
rewrites image paths and records the legacy URL for redirects.

Usage: python3 -I scripts/migrate-news.py /path/to/nyxsec.dev
"""
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/marketing/src/content/blog"
PUB = ROOT / "apps/marketing/public/blog"


def main(site: Path) -> None:
    for f in sorted((site / "news").glob("*.html")):
        if f.name == "index.html":
            continue
        s = f.read_text(encoding="utf-8")
        slug = f.stem
        title = html.unescape(re.search(r'<h1 class="article-title">(.*?)</h1>', s, re.S).group(1).strip())
        date = re.search(r'<time datetime="([0-9-]+)"', s).group(1)
        desc_m = re.search(r'<meta name="description" content="([^"]*)"', s)
        desc = html.unescape(desc_m.group(1)) if desc_m else title
        body = re.search(r'<div class="article-body">(.*?)</div>\s*</div>\s*</article>', s, re.S)
        if not body:
            body = re.search(r'<div class="article-body">(.*)</article>', s, re.S)
        b = body.group(1)
        b = re.sub(
            r'<div class="terminal"[^>]*>.*?<pre><code>(.*?)</code></pre>\s*</div>',
            lambda m: "\n```sh\n" + html.unescape(m.group(1)).strip() + "\n```\n",
            b,
            flags=re.S,
        )
        def img(m):
            src = m.group(1)
            name = Path(src).name
            srcfile = (f.parent / src).resolve()
            if srcfile.is_file():
                shutil.copy(srcfile, PUB / name)
            return f'src="/blog/{name}"'
        b = re.sub(r'src="(\.\./assets/[^"]+)"', img, b)
        b = re.sub(r'href="\.\./docs/agent/', 'href="/docs/nyctos/', b)
        b = re.sub(r'href="\.\./docs/', 'href="/docs/', b)
        b = re.sub(r'href="\.\./scanner"', 'href="/nyx"', b)
        b = re.sub(r'href="\.\./agent"', 'href="/nyctos"', b)
        b = re.sub(r'href="\./([a-z0-9-]+)"', r'href="/blog/\1"', b)
        b = "\n".join(line.strip() for line in b.strip().splitlines())
        image = None
        im = re.search(r'src="(/blog/[^"]+)"', b)
        if im:
            image = im.group(1)
        front = {
            "title": title,
            "description": desc,
            "date": date,
            "legacy_url": f"https://nyxsec.dev/news/{slug}",
            "product": "nyctos" if "agent" in slug else "nyx",
        }
        if image:
            front["image"] = image
        lines = ["---"] + [f"{k}: {json.dumps(v)}" for k, v in front.items()] + ["---", "", b, ""]
        (OUT / f"{slug}.md").write_text("\n".join(lines), encoding="utf-8")
        print(slug, date, title)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
