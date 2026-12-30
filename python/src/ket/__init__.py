"""Standard-library client for Ket's local HTTP server."""
from __future__ import annotations

import http.client
import json
import math
import re
from collections.abc import Iterable
from dataclasses import dataclass
from urllib.parse import urlsplit

__all__ = ["Client", "Collection", "Hit", "Record", "KetError", "APIError", "TransportError"]


class KetError(Exception):
    """Base exception for server or communication failures."""


class APIError(KetError):
    def __init__(self, status: int, message: str):
        self.status = status
        super().__init__(f"HTTP {status}: {message}")


class TransportError(KetError):
    """A request failed or returned unreadable JSON."""


@dataclass(frozen=True)
class Hit:
    id: int
    score: float


@dataclass
class Record:
    vector: list[float]
    title: str
    tag: str
    live: bool


def _integer(value: int, low: int, high: int) -> int:
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Expected an integer in [{low}, {high}]")
    return value


def _vector(values: Iterable[float]) -> list[float]:
    if isinstance(values, (str, bytes)):
        raise ValueError("Expected numeric coordinates")
    result = []
    for v in values:
        if isinstance(v, (bool, str, bytes)):
            raise ValueError("Expected numeric coordinates")
        x = float(v)
        if not math.isfinite(x):
            raise ValueError("Coordinates must be finite")
        result.append(x)
    if not any(result):
        raise ValueError("Expected a nonzero vector")
    return result


class Client:
    def __init__(self, url: str = "http://127.0.0.1:8080", *, timeout: float = 10):
        parts = urlsplit(url)
        if (parts.scheme != "http" or parts.hostname not in ("localhost", "127.0.0.1")
                or parts.username is not None or parts.path not in ("", "/")
                or parts.query or parts.fragment or not parts.port):
            raise ValueError("Expected http://localhost:PORT or http://127.0.0.1:PORT")
        if not math.isfinite(timeout) or timeout <= 0:
            raise ValueError("Expected a positive finite timeout")
        self.port = parts.port
        self.timeout = timeout

    def _request(self, method: str, path: str, payload: dict | None = None):
        data = None
        if payload is not None:
            data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
            if len(data) > 1048576:
                raise ValueError("Request exceeds the 1 MiB server limit")
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=self.timeout)
        try:
            conn.request(method, path, data, {"Content-Type": "application/json",
                                             "Host": f"127.0.0.1:{self.port}"})
            response = conn.getresponse()
            result = json.loads(response.read())
            if response.status >= 400:
                raise APIError(response.status, result.get("error", "request failed"))
            return result
        except (OSError, http.client.HTTPException, ValueError) as exc:
            raise TransportError(f"{method} {path}: {exc}") from exc
        finally:
            conn.close()

    def health(self) -> bool:
        return self._request("GET", "/health")["ok"]

    def list_collections(self) -> list[str]:
        return self._request("GET", "/collections")

    def collection(self, name: str) -> Collection:
        """Return a handle without creating or contacting the collection."""
        return Collection(self, name)

    def create_collection(self, name: str, dimensions: int) -> Collection:
        c = self.collection(name)
        self._request("PUT", c.path, {"dimensions": _integer(dimensions, 1, 65536)})
        return c


@dataclass(frozen=True)
class Collection:
    client: Client
    name: str

    def __post_init__(self):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", self.name):
            raise ValueError("Invalid Ket collection name")

    @property
    def path(self) -> str:
        return f"/collections/{self.name}"

    def _record(self, id: int) -> str:
        return f"{self.path}/records/{_integer(id, 0, 2**64 - 1)}"

    def insert(self, vector: Iterable[float], *, title: str = "", tag: str = "") -> int:
        body = {"vector": _vector(vector), "title": title, "tag": tag}
        return self.client._request("POST", self.path + "/records", body)["id"]

    def get(self, id: int) -> Record:
        return Record(**self.client._request("GET", self._record(id)))

    def update(self, id: int, vector: Iterable[float], *, title: str, tag: str) -> int:
        """Replace the entire record, including both metadata fields."""
        body = {"vector": _vector(vector), "title": title, "tag": tag}
        return self.client._request("PUT", self._record(id), body)["id"]

    def delete(self, id: int) -> int:
        return self.client._request("DELETE", self._record(id))["id"]

    def search(self, vector: Iterable[float], k: int = 10) -> list[Hit]:
        body = {"vector": _vector(vector), "k": _integer(k, 0, 1000)}
        return [Hit(**h) for h in self.client._request("POST", self.path + "/search", body)]
