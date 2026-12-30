# Ket 1.0.0

A local vector database written in Blood, with a Python client and Ket Studio.

## Changes since Studio 0.9.0

- Added a machine-readable benchmark command with per-query timings.
- Added independent NumPy verification, a FAISS CPU baseline and a Linux
  release check covering the engine, server, recovery, Python SDK and Studio.
- Aligned the engine, SDK and Studio package versions. The snapshot format
  remains v1. No data migration is required for 0.9.0 snapshots.

## Scope

Use Ket on a trusted local machine. HTTP is unauthenticated and loopback only.
Each mutation journals and replaces the full collection. Writes serialize
across collections. The HTTP, CLI and SDK search endpoints use exact cosine
search. HNSW and SQ8 are in-process snapshots that require rebuilding after
mutations. The Blood toolchain is pre-alpha. Back up important data before
upgrading and stop older server processes before starting the new binary.
