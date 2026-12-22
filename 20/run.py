
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import argparse
import webbrowser

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(Path(__file__).parent),**kwargs)
    def log_message(self,format,*args): pass

parser=argparse.ArgumentParser(); parser.add_argument('--port',type=int,default=5020); parser.add_argument('--open',action='store_true'); args=parser.parse_args()
server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
url=f'http://127.0.0.1:{args.port}/'; print(url,flush=True)
if args.open: webbrowser.open(url)
try: server.serve_forever()
except KeyboardInterrupt: pass
finally: server.server_close()
