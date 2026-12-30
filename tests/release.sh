#!/usr/bin/env bash
# Run in a clean checkout. Keep installed environments and reports temporary.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
blood check
blood lint
blood test
blood build --release
python3 tests/smoke.py
python3 tests/concurrency.py
python3 -m venv "$tmp/env"
py="$tmp/env/bin/python"
"$py" -m pip install --disable-pip-version-check ./python
"$py" -m unittest discover -s python/tests -v
(cd studio && npm ci && npm run build)
"$py" -m pip install --disable-pip-version-check -r benchmarks/requirements.txt
"$py" benchmarks/run.py
