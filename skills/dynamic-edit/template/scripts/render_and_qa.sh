#!/usr/bin/env bash
# Kept for the old command line; the tool itself is render_and_qa.py, shared with Windows.
exec python3 "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/render_and_qa.py" "$@"
