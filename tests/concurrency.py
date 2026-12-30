"""Linux integration tests. Run after blood build --release."""
import concurrent.futures as futures
import http.client
import json
import socket
import subprocess
import tempfile
import time
from pathlib import Path

EXE = Path(__file__).resolve().parents[1] / "ket"
HOST = "127.0.0.1"


def cli(*args):
    return json.loads(subprocess.check_output([EXE, *args], cwd=root, timeout=10))


def request(method, path, payload=None, timeout=10):
    conn = http.client.HTTPConnection(HOST, port, timeout=timeout)
    try:
        conn.request(method, path, json.dumps(payload) if payload else None)
        r = conn.getresponse()
        data = json.loads(r.read())
        assert r.status < 400, (r.status, data)
        return data
    finally:
        conn.close()


def start():
    proc = subprocess.Popen([EXE, "serve", "--port", str(port)], cwd=root)
    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError("startup failed")
            try:
                if request("GET", "/health")["ok"]:
                    return proc
            except ConnectionRefusedError:
                time.sleep(.02)
        raise TimeoutError("server not ready")
    except BaseException:
        proc.kill()
        proc.wait()
        raise


def insert(i):
    row = {"vector": [1, i], "title": str(i), "tag": "stress"}
    if i % 4 == 0:
        return cli("insert", "docs", json.dumps(row))["id"]
    return request("POST", "/collections/docs/records", row)["id"]


with tempfile.TemporaryDirectory() as root:
    with socket.socket() as sock:
        sock.bind((HOST, 0))
        port = sock.getsockname()[1]
    cli("create", "docs", "--dimensions", "2")
    proc = start()
    try:
        with socket.create_connection((HOST, port)) as slow:
            slow.sendall(b"GET /health HTTP/1.1\r\n")
            time.sleep(.1)
            assert request("GET", "/health", timeout=2)["ok"]
        print("PASS: partial client does not block health check")
        with futures.ThreadPoolExecutor(max_workers=12) as pool:
            ids = list(pool.map(insert, range(64)))
        assert sorted(ids) == list(range(64))
        for i, record_id in enumerate(ids):
            row = request("GET", f"/collections/docs/records/{record_id}")
            assert row["title"] == str(i)
        print("PASS: 48 HTTP and 16 CLI writes retained all 64 records")
    finally:
        proc.kill()
        proc.wait()
    proc = start()
    try:
        hits = request("POST", "/collections/docs/search", {"vector": [1, 0], "k": 100})
        assert len(hits) == 64
    finally:
        proc.terminate()
        proc.wait()
    print("PASS: acknowledged writes survived SIGKILL")
    # Simulate a restored older checkpoint paired with a newer committed WAL.
    folder = Path(root) / "ket-data"
    wal = folder / "pending.wal"
    snap = folder / "docs.ket"
    old = snap.read_bytes()
    assert insert(64) == 64
    latest = snap.read_bytes()
    snap.write_bytes(old)
    wal.write_bytes(latest)
    proc = start()
    try:
        assert snap.read_bytes() == latest and not wal.exists()
        assert request("GET", "/collections/docs/records/64")["title"] == "64"
    finally:
        proc.terminate()
        proc.wait()
    wal.write_bytes(latest)
    assert cli("get", "docs", "64")["title"] == "64"
    assert not wal.exists()
    wal.write_bytes(latest[:-1])
    failed = subprocess.run([EXE, "serve", "--port", str(port)], cwd=root,
                            capture_output=True, timeout=5)
    assert failed.returncode != 0
    assert wal.read_bytes() == latest[:-1] and snap.read_bytes() == latest
    print("PASS: startup replay, idempotent CLI replay and corrupt WAL refusal")
