"""Run after blood build --release. Uses only Python's standard library."""
import http.client
import json
import socket
import subprocess
import tempfile
import time
from pathlib import Path

exe = Path(__file__).resolve().parents[1] / "ket"
host = "127.0.0.1"


def cli(*args):
    return json.loads(subprocess.check_output([exe, *args], cwd=root))


def call(method, path, expected, body=None, headers=None):
    conn = http.client.HTTPConnection(host, port, timeout=3)
    try:
        conn.request(method, path, json.dumps(body) if body is not None else None,
                     headers or {"Content-Type": "application/json"})
        response = conn.getresponse()
        data = json.loads(response.read())
        assert response.status == expected, (method, path, response.status, data)
        return data
    finally:
        conn.close()


with tempfile.TemporaryDirectory() as root:
    assert cli("create", "docs", "--dimensions", "2") == {"dimensions": 2}
    row = {"title": "λ", "vector": [3, 4], "tag": "ml"}
    assert cli("insert", "docs", json.dumps(row)) == {"id": 0}
    for extra in ("unexpected", ""):
        invalid = subprocess.run([exe, "delete", "docs", "0", extra],
                                 cwd=root, capture_output=True)
        assert invalid.returncode == 2, invalid
        assert cli("get", "docs", "0")["title"] == "λ"
    records = "/collections/docs/records"
    for run in range(2):
        with socket.socket() as sock:
            sock.bind((host, 0))
            port = sock.getsockname()[1]
        proc = subprocess.Popen([exe, "serve", "--port", str(port)], cwd=root)
        try:
            for _ in range(100):
                try:
                    assert call("GET", "/health", 200)["ok"]
                    break
                except ConnectionRefusedError:
                    time.sleep(0.02)
            else:
                raise RuntimeError("server failed to start")
            if run == 0:
                assert call("GET", "/collections", 200) == ["docs"]
                call("PUT", "/collections/extra", 201, {"dimensions": 2})
                call("PUT", "/collections/docs", 409, {"dimensions": 2})
                call("GET", "/collections", 403, headers={"Origin": "https://example.org"})
                assert call("GET", records + "/0", 200)["title"] == "λ"
                call("POST", records, 400, dict(row, vector=[0, 0]))
                assert call("POST", records, 201, row)["id"] == 1
                call("PUT", records + "/1", 200, dict(row, vector=[1, 0]))
                call("DELETE", records + "/0", 200)
            else:
                call("GET", records + "/0", 404)
                assert call("POST", "/collections/docs/search", 200,
                            {"vector": [1, 0], "k": 5}) == [{"id": 1, "score": 1}]
        finally:
            proc.terminate()
            proc.wait(timeout=5)
    assert cli("get", "docs", "1")["vector"] == [1, 0]
    assert cli("collections") == ["docs", "extra"]
print("PASS: CLI, HTTP CRUD, validation, restart and shared storage")
