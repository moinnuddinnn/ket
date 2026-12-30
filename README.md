# Ket | 0.4.0

An in-memory vector index in Blood. Supply numeric embeddings from any model.
The demo uses hand-written vectors so it needs no model or dataset.

## Run

Use Blood 0.0.28 from https://blood-lang.org and Clang 16+ for native builds.
From the directory containing package.blood run:

    blood check
    blood test
    blood lint
    blood run

Use native tests for filesystem access. The demo updates and deletes a draft, then searches the papers collection.
The physics record scores 1.0 but is excluded by the ml filter. Expected output:

    Draft updated to Revised and deleted.
    Opened papers.ket
    papers / Vector search  id=2 cosine=0.8
    papers / Gradient descent  id=1 cosine=0.6

## Record API

Each collection(name, dim) is an independent in-memory index. Names are labels, so opening the same name twice creates two separate collections.
Use positive dimensions. Only mutate data through the functions in records.blood.

- add(mut db, x, title, tag)? returns a collection-local ID or fails with std.Malformed.
- get(db, id)? returns a snapshot including the normalized vector or fails with NotFound.
- update(mut db, id, x, title, tag) replaces the whole record. Invalid input or a missing ID returns false without changing the index.
- remove(mut db, id) returns false for missing IDs. Deleted slots remain allocated and IDs are never reused.
- ranked(db, x, k, .Some("ml"))? filters by one exact case-sensitive tag before ranking. Use .None for all tags.

## Original API

- create(dim) starts an empty index. Choose a positive dimension. A zero-dimensional index accepts no vectors.
- insert(mut db, x) stores a normalized f64 copy. Successful inserts receive consecutive IDs from zero. Wrong length, nonfinite and zero vectors return false without consuming an ID.
- search(db, x, k)? returns up to k hits in descending cosine order. Equal scores preserve insertion order. Invalid queries fail with std.Malformed even for k = 0.

Normalization scales by the largest absolute coordinate before computing the norm.
The index scans every slot (N includes deleted slots) and keeps a sorted shortlist. For N rows and D dimensions,
search takes O(ND + N min(k,N)) worst-case time and O(D + min(k,N)) temporary space.
This is a correctness baseline for small k. Save changes explicitly before exit.

## Binary snapshots

Run the demo twice from the same folder. The first run creates papers.ket if absent.
Both runs load it and query the restored collection. Use a fresh directory for the demo
if you already have a papers.ket file. The example query requires dimension 2.

    save(db, "my-index.ket")?
    let restored = load("my-index.ket")?

These calls require std.sys.Fs and can raise std.sys.IoError or std.Malformed.
A save replaces the entire file using the system filesystem's atomic write.
Use one writer. Concurrent saves can overwrite each other. There is no automatic
save or transaction log. Load reads the whole file into memory, so use trusted
local files small enough to fit alongside the decoded index.

### Format v1

Integers are little-endian u64 unless specified. Strings use a byte length
followed by UTF-8. The header stores ASCII KET, version byte 1, dimension,
slot count and collection name. Slot order determines IDs. Byte 0 marks a
deleted slot. Byte 1 precedes a title, tag and exactly dimension normalized
IEEE 754 binary64 values. The final little-endian u32 is the Blood std.hash.crc32
of all preceding bytes. This detects accidental damage and provides no authentication.

## HNSW search

    let graph = build_graph(db)
    let hits = approximate(graph, query, 10, 32)?

The graph owns a copy of the live and deleted slots. Build once and reuse for
many queries. Rebuild after mutations or loading a .ket file. No graph data is
written to disk. Use ranked for filtered queries and search for exact results.

This HNSW variant uses deterministic geometric level assignment, greedy upper
descent, construction width 64 and up to 16 nearest links per layer. Two extra
base links connect adjacent live IDs to preserve reachability after pruning.
The final argument ef bounds the sorted candidate list and is raised to at
least k. Wider searches usually improve recall at the cost of more work.
The sorted lists favor small widths. Results can miss true neighbors.

### Reproduce the benchmark

    blood run --release -- bench

Seed 12345 generates 2,000 synthetic 32-dimensional vectors followed by 100
queries. Recall@10 counts the overlap with exact top-ten IDs across all
queries. Query timings exclude construction and recall calculation. One
development run measured 118 ms to build and 35 microseconds per exact query.

| ef | Recall@10 | Mean microseconds per query |
|---:|---:|---:|
| 10 | 65.5% | 13 |
| 32 | 90.1% | 31 |
| 64 | 97.2% | 65 |

These single-run timings vary with hardware and load. Measure on your own
embeddings before choosing a width. Exact search can win on small datasets.
