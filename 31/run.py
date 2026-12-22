"""Local interview and report server."""
import argparse
import logging
import webbrowser

from app import create_app
from werkzeug.serving import make_server


def main():
    parser = argparse.ArgumentParser(description="Start the local AI diagnostic interview")
    parser.add_argument("--port", type=int, default=5031)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    app = create_app()
    app.config.update(MAX_CONTENT_LENGTH=65536, TRUSTED_HOSTS=["localhost", "127.0.0.1"])

    @app.after_request
    def private_response(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        return response

    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    with make_server("127.0.0.1", args.port, app, threaded=True) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print("Interview:", url, flush=True)
        if args.open:
            webbrowser.open_new_tab(url)
        server.serve_forever()


if __name__ == "__main__":
    main()
