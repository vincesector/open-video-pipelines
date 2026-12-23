#!/usr/bin/env bash
# Kept for the old command line; the tool itself is cleanup.py, shared with Windows.
exec python3 "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/cleanup.py" "$@"
