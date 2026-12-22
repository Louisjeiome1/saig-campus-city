"""并发封存与坏库保护测试。

完全隔离：在系统临时目录里复制一份 run.py 的运行环境，使用随机空闲端口，
不读写 33/data，也不占用 5033。

用法：python -B tests/test_concurrency.py
"""

import http.client
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN_PY = os.path.join(ROOT, "run.py")
STATIC_DIR = os.path.join(ROOT, "static")


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def make_workspace():
    """在临时目录里搭一份最小运行环境：run.py + static/ + 空 data/。"""
    workspace = tempfile.mkdtemp(prefix="mark-capsule-test-")
    shutil.copyfile(RUN_PY, os.path.join(workspace, "run.py"))
    shutil.copytree(STATIC_DIR, os.path.join(workspace, "static"))
    os.makedirs(os.path.join(workspace, "data"), exist_ok=True)
    return workspace


def start_server(workspace, port):
    process = subprocess.Popen(
        [sys.executable, "-B", "run.py", "--port", str(port)],
        cwd=workspace,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    deadline = time.time() + 10
    while time.time() < deadline:
        try:
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
            connection.request("GET", "/")
            connection.getresponse().read()
            connection.close()
            return process
        except OSError:
            time.sleep(0.1)
    process.terminate()
    raise RuntimeError("测试服务未能在 10 秒内启动")


def stop_server(process):
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def seal(port, tag):
    payload = json.dumps({
        "envelope": {"salt": "c2FsdA", "iv": "aXY", "data": "ZGF0YS0" + tag}
    }).encode()
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    try:
        connection.request(
            "POST",
            "/api/seal",
            body=payload,
            headers={"Content-Type": "application/json"},
        )
        response = connection.getresponse()
        body = response.read()
        if response.status != 200:
            raise RuntimeError("HTTP %d" % response.status)
        return json.loads(body)["id"]
    finally:
        connection.close()


def test_concurrent_seal(port, store_path, total=20):
    results = []
    lock = threading.Lock()

    def worker(index):
        try:
            capsule_id = seal(port, "%03d" % index)
        except Exception as error:  # noqa: BLE001
            capsule_id = "ERR:%s" % error
        with lock:
            results.append(capsule_id)

    threads = [threading.Thread(target=worker, args=(index,)) for index in range(total)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    with open(store_path, encoding="utf-8") as handle:
        store = json.load(handle)
    lost = [item for item in results if item not in store]
    print("并发封存: %d 条；落库: %d 条；丢失: %d 条" % (len(results), len(store), len(lost)))
    assert not lost, lost
    assert len(store) == total, (len(store), total)


def test_corrupt_store(port, store_path):
    """密文库损坏时必须拒绝写入，且不覆盖原文件。"""
    with open(store_path, "w", encoding="utf-8") as handle:
        handle.write("{broken json")
    try:
        seal(port, "broken")
    except RuntimeError:
        pass
    else:
        raise AssertionError("坏库时封存未被拒绝")
    with open(store_path, encoding="utf-8") as handle:
        assert handle.read() == "{broken json", "坏库文件被覆盖"
    print("坏库保护: 拒绝写入且保留原文件")


def main():
    workspace = make_workspace()
    port = free_port()
    store_path = os.path.join(workspace, "data", "capsules.json")
    process = None
    try:
        process = start_server(workspace, port)
        print("隔离测试环境: %s（端口 %d）" % (workspace, port))
        test_concurrent_seal(port, store_path)
        test_corrupt_store(port, store_path)
        print("PASS")
    finally:
        if process is not None:
            stop_server(process)
        shutil.rmtree(workspace, ignore_errors=True)


if __name__ == "__main__":
    main()
