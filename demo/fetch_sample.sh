#!/usr/bin/env bash
# Kept for the old command line; the tool itself is fetch_sample.py, shared with Windows.
exec python3 "$(cd "$(dirname "$0")" && pwd)/fetch_sample.py" "$@"
