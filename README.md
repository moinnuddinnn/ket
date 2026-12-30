# Ket

**A local vector database written in [Blood](https://github.com/anomalyco/blood).** Store embeddings, search by cosine similarity, and inspect the results from Python, the terminal, or a browser.

[Quickstart](#quickstart) · [Python SDK](python/README.md) · [API and storage](docs/reference.md) · [Benchmarks](benchmarks/results.md) · [Changelog](CHANGELOG.md)

![Ket Studio showing 60 synthetic vectors in the research collection, with a 3D plot and a browsable record list](docs/studio.png)

Ket grew out of a question: how much search accuracy do you give up when you replace a full scan with a graph or compress a vector to one byte per coordinate? The engine implements all three approaches so you can measure the tradeoffs on the same data.

## Quickstart

Use Linux with [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) and Clang 16 or newer. Blood is in pre-alpha, so the compiler version matters.

```bash
git clone https://github.com/moinnuddinnn/ket.git
cd ket
blood build --release
./ket create papers --dimensions 2
./ket insert papers '{"vector":[3,4],"title":"Gradient descent","tag":"ML"}'
./ket insert papers '{"vector":[1,0],"title":"Vector search","tag":"ML"}'
./ket search papers '{"vector":[1,0],"k":2}'
```

On a fresh collection, the result is:

```json
[{"id":1,"score":1.0},{"id":0,"score":0.6}]
```

The second record points in the same direction as the query. The first vector normalizes to `[0.6, 0.8]`, so its cosine score is 0.6. Run `./ket get papers 0` to inspect the stored vector.

These coordinates are hand-written. For semantic search, generate the stored vectors and queries with the same embedding model. Ket accepts finite, nonzero vectors of the collection's fixed dimension.

## Use the same collection from Python

Start the local server from the directory where you created `papers`. Ket stores collections under `./ket-data/` relative to the working directory.

```bash
./ket serve --port 8080
```

In another terminal, from the repository root, install the client with Python 3.10 or newer. It uses only the standard library at runtime.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install ./python
.venv/bin/python - <<'PY'
from ket import Client

papers = Client().collection("papers")
for hit in papers.search([1, 0], k=2):
    print(f"{hit.score:.2f}  {papers.get(hit.id).title}")
PY
```

```text
1.00  Vector search
0.60  Gradient descent
```

## Explore in Ket Studio

With the server running, use Node.js 22.12+ or 24 in another terminal:

```bash
cd studio
npm ci
npm run dev
```

Open [Ket Studio](http://127.0.0.1:5173), choose **papers**, and drag the plot to rotate it. Select a point or row to inspect and edit a record. The plot uses the first three normalized coordinates on the current page. Search uses **every dimension across the collection**.

## Choosing a search method

| Method | How it works | Where to use it |
| --- | --- | --- |
| Exact cosine | Scores every live vector. Equal scores favor the lower ID. | CLI, HTTP, Python, Studio and Blood |
| HNSW | Traverses a layered proximity graph. Increase `ef` to explore more candidates. | Blood via `build_graph` and `approximate` |
| SQ8 | Scans 8-bit coordinates using a full-precision query. | Blood via `quantize` and `search8` |

HNSW and SQ8 are in-memory snapshots. Rebuild them after editing or reopening a collection. The on-disk format stores full-precision vectors.

## What the benchmarks showed

On 10,000 synthetic 32-dimensional vectors, a narrower graph search reduced median latency but missed more neighbors. Recall@10 measures how many of the exact top ten IDs each method returned, averaged across 100 queries.

| Method | Recall@10 | Median query time |
| --- | ---: | ---: |
| Ket exact | 100.0% | 257.4 µs |
| Ket HNSW, ef=10 | 45.5% | 59.6 µs |
| Ket HNSW, ef=32 | 72.3% | 127.2 µs |
| Ket HNSW, ef=64 | 87.3% | 242.0 µs |
| Ket SQ8 | 99.0% | 254.2 µs |
| FAISS FlatIP, float32 | 100.0% | 40.3 µs |

These are single-run, in-process timings. FAISS used normalized float32 input. Ket exact used float64 and included query normalization. Across all three workloads, Ket's exact top-ten IDs matched NumPy on all 300 queries. Results on learned embeddings may differ.

Run `./ket bench` for a quick check. The [full comparison](benchmarks/README.md) uses a separate query window, checks scores against NumPy, and reports p50, p95 and p99 latency.

## Storage and recovery

The CLI and server share a filesystem lock. Readers can run together. Writers take an exclusive lock across all collections, write a checksummed snapshot to a redo journal, then replace the collection file. Ket replays a pending journal on startup or before the next operation.

- **Keep it local.** The HTTP server has no authentication or TLS. Any process with access to the port can change data.
- **Plan for full snapshots.** Each write saves the entire collection twice. Use datasets that fit in memory and keep independent backups.
- **Keep filenames intact.** The journal uses the embedded collection name for recovery. Do not rename or copy snapshots under different collection names.

See the [reference](docs/reference.md) for HTTP routes, stable IDs, tag filtering, the binary format and recovery behavior.

## Development

```bash
blood check
blood lint
blood test
```

For the complete release check, run `bash tests/release.sh` in a clean checkout with Python 3.12, venv, Node.js and the native toolchain. It builds Ket and Studio, tests the installed SDK, exercises concurrent writes and restart recovery, and runs the search comparison. Dependency installation requires network access.

[Report a bug](https://github.com/moinnuddinnn/ket/issues/new) with your Blood version, OS, the smallest reproducing example and the expected result. Use synthetic vectors if your data is private.
