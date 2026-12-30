# Ket Python SDK

A synchronous Python 3.10+ client for the local Ket HTTP server. No third-party
runtime dependencies. The Blood server is a separate executable.

From the [Ket repository](https://github.com/moinnuddinnn/ket) root, build with
Blood 0.0.28 and Clang 16+ on Linux. Run each terminal from that same root.

    blood build --release
    ./ket serve --port 8080

In another terminal:

    python3 -m venv .venv
    .venv/bin/python -m pip install ./python
    .venv/bin/python -m unittest discover -s python/tests -v

The tests launch isolated servers. Try this in .venv/bin/python:

```python
from ket import Client

db = Client()
docs = db.create_collection("sdk_demo", dimensions=2)
first = docs.insert([3, 4], title="Gradient descent", tag="ML")
second = docs.insert([1, 0], title="Vector search", tag="ML")
for hit in docs.search([1, 0], k=2):
    print(hit.id, hit.score, docs.get(hit.id).title)
```

On a second run, use db.collection("sdk_demo") to access existing data.
db.health() checks reachability and db.list_collections() lists names.
docs.update(first, [0, 1], title="New", tag="ML") replaces a whole record.
docs.delete(second) removes it. Reads return normalized vectors.
Search uses exact cosine ranking, with k from 0 to 1000. Pass numeric
iterables, including embedding lists. Ket does not generate embeddings.

Use Client("http://localhost:8080", timeout=10) to configure the local port
and socket timeout in seconds. Catch ket.APIError and inspect .status for
HTTP failures. A ket.TransportError means the connection or response failed.
Check the database before repeating a write because it may have succeeded.
Invalid local arguments can raise ValueError or TypeError.
