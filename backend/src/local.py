import os
import json
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
os.environ.setdefault('MODE','demo')
os.environ.setdefault('DEMO_USERS',json.dumps(dict(vendor='pizza',barista='cocoa',camera='photo',admin='admin')))
from urllib.parse import urlparse, parse_qs
from handler import respond, cors
from repository import SQLite

repo=SQLite(os.getenv('DB','local.db'))
hits=deque()


class API(BaseHTTPRequestHandler):
    def run_api(self):
        now=time.monotonic()
        while hits and hits[0]<now-1:
            hits.popleft()
        if len(hits)>=40:
            status,data=429,dict(error='Slow down')
        else:
            hits.append(now)
            parsed=urlparse(self.path)
            query={k:v[0] for k,v in parse_qs(parsed.query).items()}
            size=self.headers.get('Content-Length','0')
            raw=self.rfile.read(min(int(size),4097)).decode(errors='replace') if size.isdecimal() else '!'
            req_id=f'local-{int(time.time()*1000)%1000000}'
            status,data=respond(repo,self.command,parsed.path,{k.lower():v for k,v in self.headers.items()},raw,request_id=req_id,query=query)
        self.send_response(status)
        for k,v in cors().items():
            self.send_header(k,v)
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    do_GET=do_POST=do_PATCH=do_OPTIONS=run_api

    def log_message(self,*args):
        pass


ThreadingHTTPServer(('127.0.0.1',int(os.getenv('FESTIQ_PORT','8787'))),API).serve_forever()
