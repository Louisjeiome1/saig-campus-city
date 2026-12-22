import argparse
import socket
from app import serve


def choose_port(requested):
    if requested is not None:
        return requested
    for candidate in range(5034, 5100):
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", candidate))
            except OSError:
                continue
        return candidate
    raise SystemExit("5034-5099 端口都被占用，请使用 --port 指定可用端口。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="助残机器人咖啡厅远程工作台")
    parser.add_argument("--port", type=int, default=None)
    parser.add_argument("--open", action="store_true", help="服务监听后打开默认浏览器")
    arguments = parser.parse_args()
    port = choose_port(arguments.port)
    if arguments.port is None and port != 5034:
        print(f"默认端口 5034 已占用，自动改用 {port}。", flush=True)
    serve(port, arguments.open)
