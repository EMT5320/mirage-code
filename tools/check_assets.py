#!/usr/bin/env python3
"""Standalone asset checklist and sprite contact-sheet QA runner for MIRAGE☆CODE."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from process_assets import (  # noqa: E402
    DEFAULT_ASSETS_DIR,
    DEFAULT_MANIFEST_PATH,
    DEFAULT_PREVIEW_PATH,
    run_check,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check P0/P1 asset readiness against asset_manifest.json and render tools/preview_sprites.png.",
    )
    parser.add_argument("--no-preview", action="store_true", help="Skip generating the sprite contact sheet PNG.")
    parser.add_argument("--preview-out", type=Path, default=DEFAULT_PREVIEW_PATH, help="Output path for contact sheet PNG.")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST_PATH, help=argparse.SUPPRESS)
    parser.add_argument("--assets-dir", type=Path, default=DEFAULT_ASSETS_DIR, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    return run_check(
        manifest_path=args.manifest,
        assets_dir=args.assets_dir,
        preview_out=None if args.no_preview else args.preview_out,
    )


if __name__ == "__main__":
    raise SystemExit(main())
