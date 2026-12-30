#!/usr/bin/env python3
"""ساخت فایل تکی سه‌بعدی و قابل اجرا بدون نیاز به نصب یا سرور"""
from pathlib import Path
root = Path(__file__).parent
html = (root / 'index.html').read_text(encoding='utf-8')
css = (root / 'style.css').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="style.css">', f'<style>\n{css}\n</style>')
for name in ('js/data.js', 'js/engine.js', 'vendor/three.min.js', 'js/render.js'):
    js = (root / name).read_text(encoding='utf-8')
    html = html.replace(f'<script src="{name}"></script>', f'<script>\n{js}\n</script>')
parent = root.parent
(parent / 'کدخدای_ایران.html').write_text(html, encoding='utf-8')
(parent / 'کدخدای_ایران_سه_بعدی.html').write_text(html, encoding='utf-8')
(parent / 'kodkhodai-iran-standalone.html').write_text(html, encoding='utf-8')
print('Built 3D standalone:', len(html), 'bytes')
