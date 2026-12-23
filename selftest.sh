#!/usr/bin/env bash
# Render a 5 s house-look clip and check the delivery format. The test itself is selftest.py, shared with Windows.
exec python3 "$(cd "$(dirname "$0")" && pwd)/selftest.py" "$@"
