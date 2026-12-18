#!/usr/bin/env bash
set -euo pipefail

immutable=${1:?pass the immutable asset directory}
test -d "$immutable"
find "$immutable" -type f -size +1023c \( -name '*.js' -o -name '*.css' \) -exec bash -euc '
    for asset do
        gzip -n -4 -c -- "$asset" > "$asset.gz"
        zstd -q -3 -c -- "$asset" > "$asset.zst"
    done
' bash {} +
