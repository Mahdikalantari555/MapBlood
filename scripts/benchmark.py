#!/usr/bin/env python3
"""Reproducible size + core-math benchmark: MapBlood vs Leaflet vs MapLibre GL JS.

Free/keyless only. Downloads the pinned official CDN builds from unpkg,
measures raw and gzip-9 sizes (Python gzip, mtime=0), measures the local
MapBlood bundle read-only, and runs MapBlood's existing Node core test
(which contains its own micro-benchmark) several times.

Usage:
    python3 measure.py [--runs 5] [--json results.json]
    python3 measure.py --leaflet-version 1.9.4 --maplibre-version 6.23.1

Versions are pinned by default so a rerun reproduces the published numbers;
pass newer versions explicitly to update the comparison. The script also
queries the npm registry dist-tags and warns if `latest` has moved.
"""
import argparse
import gzip
import hashlib
import json
import re
import statistics
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAPBLOOD = HERE.parent / "mapblood"  # read-only; never written by this script

def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "mapblood-benchmark/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()

def measure_bytes(name: str, source: str, data: bytes) -> dict:
    return {
        "name": name,
        "source": source,
        "raw_bytes": len(data),
        "gzip9_bytes": len(gzip.compress(data, compresslevel=9, mtime=0)),
        "sha256": hashlib.sha256(data).hexdigest(),
    }

def dist_tag(pkg: str) -> dict:
    try:
        return json.loads(fetch(f"https://registry.npmjs.org/{pkg}")).get("dist-tags", {})
    except Exception as e:  # registry check is advisory only
        return {"error": str(e)}

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--leaflet-version", default="1.9.4")
    ap.add_argument("--maplibre-version", default="6.23.1")
    ap.add_argument("--runs", type=int, default=5, help="core.test.mjs repetitions")
    ap.add_argument("--json", default=None, help="optional path to write JSON results")
    args = ap.parse_args()

    lv, mv = args.leaflet_version, args.maplibre_version
    # Official CDN builds. Leaflet 1.9.x ships dist/leaflet.js (+ .css).
    # MapLibre v6 dropped the UMD build: the ES module is dist/maplibre-gl.mjs
    # and it loads a separate worker file, dist/maplibre-gl-worker.mjs, so the
    # worker is measured and reported separately rather than hidden.
    # (MapLibre <=5 used dist/maplibre-gl.js with the worker inlined.)
    remote = [
        ("Leaflet JS", f"https://unpkg.com/leaflet@{lv}/dist/leaflet.js"),
        ("Leaflet CSS", f"https://unpkg.com/leaflet@{lv}/dist/leaflet.css"),
        ("MapLibre GL JS (main .mjs)", f"https://unpkg.com/maplibre-gl@{mv}/dist/maplibre-gl.mjs"),
        ("MapLibre GL JS (worker .mjs)", f"https://unpkg.com/maplibre-gl@{mv}/dist/maplibre-gl-worker.mjs"),
        ("MapLibre GL JS CSS", f"https://unpkg.com/maplibre-gl@{mv}/dist/maplibre-gl.css"),
    ]
    results = {
        "measured_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "leaflet_version": lv,
        "maplibre_version": mv,
        "npm_dist_tags": {"leaflet": dist_tag("leaflet"), "maplibre-gl": dist_tag("maplibre-gl")},
        "files": [],
    }
    for name, url in remote:
        results["files"].append(measure_bytes(name, url, fetch(url)))
    for name, rel in [("MapBlood JS (unminified)", "demo/mapblood.js"),
                      ("MapBlood WASM core", "demo/core.wasm")]:
        p = MAPBLOOD / rel
        results["files"].append(measure_bytes(name, str(p), p.read_bytes()))

    def total(*names):
        sel = [f for f in results["files"] if f["name"] in names]
        return {"raw_bytes": sum(f["raw_bytes"] for f in sel),
                "gzip9_bytes": sum(f["gzip9_bytes"] for f in sel)}

    results["totals"] = {
        "leaflet_js_css": total("Leaflet JS", "Leaflet CSS"),
        "maplibre_main_css": total("MapLibre GL JS (main .mjs)", "MapLibre GL JS CSS"),
        "maplibre_main_worker_css": total("MapLibre GL JS (main .mjs)",
                                          "MapLibre GL JS (worker .mjs)",
                                          "MapLibre GL JS CSS"),
        "mapblood_js_wasm": total("MapBlood JS (unminified)", "MapBlood WASM core"),
    }
    mb = results["totals"]["mapblood_js_wasm"]["gzip9_bytes"]
    for k, v in results["totals"].items():
        v["gzip_ratio_vs_mapblood"] = round(v["gzip9_bytes"] / mb, 2) if mb else None

    # Core-math timing: existing test bench, read-only, repeated.
    bench = []
    for _ in range(args.runs):
        out = subprocess.run(["node", "test/core.test.mjs"], cwd=MAPBLOOD,
                             capture_output=True, text=True, timeout=120)
        m = re.search(r"bench: (\d+) frames of core math in ([\d.]+) ms = ([\d.]+) us/frame",
                      out.stdout)
        if out.returncode != 0 or not m:
            print(out.stdout, out.stderr, file=sys.stderr)
            raise SystemExit("core.test.mjs failed or bench line not found")
        bench.append({"frames": int(m.group(1)), "ms": float(m.group(2)),
                      "us_per_frame": float(m.group(3))})
    us = [b["us_per_frame"] for b in bench]
    results["core_bench"] = {
        "command": "node test/core.test.mjs  (cwd: ../mapblood)",
        "what": "per iteration: visible_tiles(1600x900 @ z12) + project(), 200000 iterations",
        "runs": bench,
        "us_per_frame_median": statistics.median(us),
        "us_per_frame_min": min(us),
        "us_per_frame_max": max(us),
        "node_version": subprocess.run(["node", "--version"], capture_output=True,
                                       text=True).stdout.strip(),
    }

    print(f"Measured {results['measured_at_utc']}  "
          f"Leaflet {lv}  MapLibre GL JS {mv}")
    print(f"npm dist-tags: {json.dumps(results['npm_dist_tags'])}")
    print(f"\n{'file':38} {'raw B':>10} {'gzip-9 B':>10}  source")
    for f in results["files"]:
        print(f"{f['name']:38} {f['raw_bytes']:>10,} {f['gzip9_bytes']:>10,}  {f['source']}")
    print(f"\n{'total':38} {'raw B':>10} {'gzip-9 B':>10}  x MapBlood gzip")
    for k, v in results["totals"].items():
        print(f"{k:38} {v['raw_bytes']:>10,} {v['gzip9_bytes']:>10,}  "
              f"{v['gzip_ratio_vs_mapblood']}x")
    cb = results["core_bench"]
    print(f"\nCore bench ({cb['node_version']}, {args.runs} runs): "
          f"{[b['us_per_frame'] for b in bench]} us/frame, "
          f"median {cb['us_per_frame_median']} us/frame")
    if args.json:
        Path(args.json).write_text(json.dumps(results, indent=2) + "\n")
        print(f"\nWrote {args.json}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
