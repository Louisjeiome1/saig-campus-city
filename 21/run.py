"""启动只监听本机的静态演示服务。"""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import webbrowser


def main():
    parser = argparse.ArgumentParser(description="启动老顾客复购助手本地演示")
    parser.add_argument("--port", type=int, default=5021)
    parser.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    parser.add_argument(
        "--no-browser",
        dest="open",
        action="store_false",
        help="只启动服务，不打开浏览器",
    )
    args = parser.parse_args()

    class DemoHandler(SimpleHTTPRequestHandler):
        def __init__(self, *handler_args, **handler_kwargs):
            super().__init__(
                *handler_args,
                directory=str(Path(__file__).resolve().parent),
                **handler_kwargs,
            )

        def log_message(self, format, *log_args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", args.port), DemoHandler)
    url = f"http://127.0.0.1:{args.port}/"
    print(url, flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
