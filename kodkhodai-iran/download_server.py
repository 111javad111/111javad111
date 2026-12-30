#!/usr/bin/env python3
"""سرویس پیش‌نمیش بازی + لینک دانلود مستقیم فایل تکی"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote

ROOT = Path('/home/user/111javad111')
GAME = ROOT / 'kodkhodai-iran'
FILE = ROOT / 'کدخدای_ایران_سه_بعدی.html'


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(GAME), **kw)

    def _download(self, send_body=True):
        data = FILE.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', 'application/octet-stream')
        self.send_header('Content-Disposition',
                         'attachment; filename="kodkhodai-iran-3d.html"; '
                         "filename*=UTF-8''" + quote(FILE.name))
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if send_body:
            self.wfile.write(data)

    def do_GET(self):
        if self.path.split('?')[0] in ('/download', '/download/'):
            self._download(True)
        else:
            super().do_GET()

    def do_HEAD(self):
        if self.path.split('?')[0] in ('/download', '/download/'):
            self._download(False)
        else:
            super().do_HEAD()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()


if __name__ == '__main__':
    ThreadingHTTPServer(('0.0.0.0', 8080), Handler).serve_forever()
