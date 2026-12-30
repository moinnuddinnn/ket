"""Run the release binary, validate all scores, and print a Markdown report."""
import json
import os
import subprocess
from pathlib import Path
from time import perf_counter_ns

for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"

import numpy as np
import faiss

faiss.omp_set_num_threads(1)
exe = Path(__file__).resolve().parents[1] / "ket"


def fixture(n, dim):
    seed = 12345
    def values():
        nonlocal seed
        for _ in range((n + 105) * dim):
            seed = seed * 48271 % 2147483647
            yield seed / 1073741824 - 1
    x = np.fromiter(values(), dtype=np.float64).reshape(-1, dim)
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    return x[:n], x[n:]


def summary(name, times, ids, build=0):
    recalls = [len(set(a) & set(b)) / 10 for a, b in zip(ids, truth, strict=True)]
    p50, p95, p99 = np.percentile(times, [50, 95, 99]) / 1000
    print(f"| {n} × {dim} | {name} | {np.mean(recalls):.1%} | {p50:.1f} | "
          f"{p95:.1f} | {p99:.1f} | {build / 1e6:.2f} |")


if not __debug__:
    raise RuntimeError("Run without -O to enable validation")
runs = [json.loads(line) for line in subprocess.check_output([exe, "bench-json"]).splitlines()]
assert len(runs) == 15
print("# Ket 1.0.0 benchmark sample\n")
print(f"NumPy {np.__version__} · FAISS CPU {faiss.__version__} · one run\n")
print("| Rows × dimensions | Method | Recall@10 | p50 µs | p95 µs | p99 µs | Extra build ms |")
print("|---|---|---:|---:|---:|---:|---:|")
for n, dim in [(2000, 32), (10000, 32), (2000, 384)]:
    x, q = fixture(n, dim)
    scores = q[5:] @ x.T
    truth = np.argsort(-scores, axis=1, kind="stable")[:, :10]
    group = [r for r in runs if (r["rows"], r["dim"]) == (n, dim)]
    assert [r["method"] for r in group] == ["exact", "ef10", "ef32", "ef64", "sq8"]
    for r in group:
        method = r["method"]
        ids = np.array([[h["id"] for h in row] for row in r["results"]])
        values = np.array([[h["score"] for h in row] for row in r["results"]])
        assert ids.shape == values.shape == (100, 10)
        assert len(r["latency_ns"]) == 100
        assert np.all((ids >= 0) & (ids < n))
        assert all(len(set(row)) == 10 for row in ids)
        assert np.all(np.diff(values, axis=1) <= 0)
        if method == "exact":
            np.testing.assert_array_equal(ids, truth)
        if method == "sq8":
            codes = np.rint(x / np.max(abs(x), axis=1, keepdims=True) * 127)
            codes /= np.linalg.norm(codes, axis=1, keepdims=True)
            expected = q[5:] @ codes.T
            np.testing.assert_array_equal(ids, np.argsort(-expected, axis=1)[:, :10])
        else:
            expected = scores
        np.testing.assert_allclose(values, np.take_along_axis(expected, ids, axis=1),
                                   atol=1e-12, rtol=0)
        summary(method, r["latency_ns"], ids, r["build_ns"])
    q32 = q.astype("float32")
    x32 = x.astype("float32")
    start = perf_counter_ns()
    index = faiss.IndexFlatIP(dim)
    index.add(x32)
    build = perf_counter_ns() - start
    times, answers = [], []
    for i in range(105):
        query = q32[i:i+1]
        start = perf_counter_ns()
        _, matches = index.search(query, 10)
        elapsed = perf_counter_ns() - start
        if i >= 5:
            times.append(elapsed)
            answers.append(matches[0])
    summary("FAISS FlatIP f32", times, answers, build)
