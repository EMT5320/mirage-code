#!/usr/bin/env python3
"""Convert copied PNG artwork inside game/dist/ into high-quality WebP for fast web loading.

Source PNG files under assets/ remain untouched.
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
from PIL import Image


TARGET_SUBDIRS = ("backgrounds", "cg", "characters")


def format_mb(num_bytes: int) -> str:
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def convert_dist(dist_dir: Path, quality: int, alpha_quality: int, method: int) -> None:
    if not dist_dir.is_dir():
        raise SystemExit(f"dist directory not found: {dist_dir}")

    before_total = 0
    after_total = 0
    converted = 0

    for sub in TARGET_SUBDIRS:
        root = dist_dir / sub
        if not root.is_dir():
            continue
        for png_path in sorted(root.rglob("*.png")):
            src_size = png_path.stat().st_size
            webp_path = png_path.with_suffix(".webp")

            with Image.open(png_path) as im:
                has_alpha = "A" in im.getbands()
                save_kwargs = {"format": "WEBP", "quality": quality, "method": method}
                if has_alpha:
                    save_kwargs["alpha_quality"] = alpha_quality
                im.save(webp_path, **save_kwargs)

            dst_size = webp_path.stat().st_size
            png_path.unlink()

            before_total += src_size
            after_total += dst_size
            converted += 1

    # Ensure GitHub Pages serves static files cleanly without Jekyll processing
    (dist_dir / ".nojekyll").write_text("", encoding="utf-8")

    ratio = (1.0 - (after_total / before_total)) * 100.0 if before_total else 0.0
    print(
        f"[webp] Converted {converted} PNGs in {dist_dir}: "
        f"{format_mb(before_total)} -> {format_mb(after_total)} (-{ratio:.1f}%)"
    )


def main() -> None:
    default_dist = Path(__file__).resolve().parent.parent / "game" / "dist"
    parser = argparse.ArgumentParser(description="Convert PNG art in game/dist to WebP.")
    parser.add_argument("--dist", type=Path, default=default_dist)
    parser.add_argument("--quality", type=int, default=90)
    parser.add_argument("--alpha-quality", type=int, default=95)
    parser.add_argument("--method", type=int, default=5)
    args = parser.parse_args()
    convert_dist(args.dist, args.quality, args.alpha_quality, args.method)


if __name__ == "__main__":
    main()
