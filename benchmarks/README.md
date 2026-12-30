# Reproducing the search comparison

Run from the Ket root with Blood 0.0.28, Clang 16+ and Python 3.12 on Linux.

    blood build --release
    python3 -m venv .venv
    .venv/bin/python -m pip install -r benchmarks/requirements.txt
    .venv/bin/python benchmarks/run.py

[Recorded results](results.md) are from a single Linux x86-64 sandbox run
on an AMD EPYC 9V74 with Blood 0.0.28, Zig cc and the GCC linker. The script
uses one thread for FAISS and requests one BLAS thread. Timings depend on
host load. Repeat on your hardware before choosing a method.

## What the numbers mean

Each workload starts a Park–Miller generator at 12345. It draws coordinates
near-uniformly in [-1,1), then Ket normalizes the rows. The next 105 vectors
are queries. All methods use the same five warm-ups and 100 measured queries.
The shorter Studio demo uses a different query window and reports means.
The exact reference independently reconstructs the dataset in NumPy float64.

- Recall@10 is the fraction of ten reference IDs retrieved, averaged over
  queries. The runner checks exact IDs and all Ket scores against NumPy,
  and checks SQ8 IDs against independently quantized rows.
- p50, p95 and p99 are percentiles of individual query times in microseconds.
  Each p99 is based on just 100 observations. Treat it as exploratory.
- The three ef settings share one HNSW graph. Extra build time excludes
  fixture generation and initial vector insertion. Exact uses no extra index.
- Ket measures in-process search including query normalization. FAISS CPU
  IndexFlatIP uses normalized float32 inputs and includes Python binding
  overhead, excluding conversion and normalization. It is a baseline with
  different precision and API costs. No HTTP or storage latency is measured.
- The synthetic vectors have no learned semantic structure. Low graph recall
  at 384 dimensions is a reason to measure on your own embeddings. This
  comparison does not establish performance on real retrieval tasks.

For raw per-query timings, IDs and scores, run `./ket bench-json > trials.jsonl`.
The command emits one JSON line per workload and method. The Python runner
launches its own fresh run and prints Markdown once its checks pass.
