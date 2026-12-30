import socket
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

from ket import APIError, Client, Hit, TransportError


class LocalServer(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = root.name
        self.start()
        self.docs = self.client.create_collection("papers", dimensions=2)

    def start(self):
        exe = Path(__file__).resolve().parents[2] / "ket"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.proc = subprocess.Popen([exe, "serve", "--port", str(port)], cwd=self.root)
        self.addCleanup(self.proc.wait, 5)
        self.addCleanup(self.proc.terminate)
        self.client = Client(f"http://localhost:{port}")
        for _ in range(100):
            try:
                if self.client.health():
                    return
            except TransportError:
                time.sleep(.02)
        self.fail("Ket did not start")

    def test_rank_and_read(self):
        self.assertEqual(self.client.list_collections(), ["papers"])
        self.docs.insert([3, 4], title="λ", tag="math")
        self.docs.insert((1, 0))
        self.assertEqual(self.docs.search([1, 0], 5), [Hit(1, 1), Hit(0, .6)])
        self.assertEqual(self.docs.get(0).title, "λ")
        self.assertEqual(self.docs.get(0).vector, [.6, .8])
        self.assertEqual(self.docs.search([1, 0], 0), [])

    def test_restart(self):
        self.docs.insert([1, 0])
        self.docs.insert([0, 1])
        self.docs.update(1, [-1, 0], title="new", tag="ml")
        self.docs.delete(0)
        self.proc.terminate()
        self.proc.wait(5)
        with self.assertRaises(TransportError):
            self.client.health()
        self.start()
        docs = self.client.collection("papers")
        self.assertEqual(docs.get(1).tag, "ml")
        self.assertEqual(docs.search([1, 0]), [Hit(1, -1)])
        self.assertEqual(docs.insert([1, 1]), 2)

    def test_errors(self):
        for code, call in [(409, lambda: self.client.create_collection("papers", 2)),
                           (404, lambda: self.docs.get(42)),
                           (400, lambda: self.docs.insert([1]))]:
            with self.assertRaises(APIError) as exc:
                call()
            self.assertEqual(exc.exception.status, code)

    def test_validation(self):
        for vector in ([], [0, 0], [float("nan")], [float("inf")]):
            with self.assertRaises(ValueError):
                self.docs.insert(vector)
        with self.assertRaises(ValueError):
            self.client.collection("../bad")
        with self.assertRaises(ValueError):
            self.docs.search([1, 0], 1001)
