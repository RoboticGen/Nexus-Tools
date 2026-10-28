#!/usr/bin/env bash
# Rebuild public/models/obo-play.glb from RoboticGen/obo-pcbs.
#
#   bash tools/build_board_model.sh /path/to/obo-pcbs
#
# Needs KiCad 10 (kicad-cli at /Applications/KiCad/KiCad.app, as obo-pcbs' exporter expects)
# and Node. obo-pcbs' tools/export_glb.py writes the full-detail GLB (~10 MB); gltf-transform
# merges it to two draw calls and meshopt-compresses it (~0.5 MB) for the browser.
set -euo pipefail
PCBS="${1:?path to a checkout of RoboticGen/obo-pcbs}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
python3 "$PCBS/tools/export_glb.py"
npx -y @gltf-transform/cli@4 optimize "$PCBS/exports/obo-play.glb" "$HERE/public/models/obo-play.glb" \
  --compress meshopt --texture-compress false --flatten true --join true --instance false --simplify-error 0.0004
ls -lh "$HERE/public/models/obo-play.glb"
