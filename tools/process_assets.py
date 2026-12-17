#!/usr/bin/env python3
"""Automated sprite cutout, edge-decontamination, VN staging alignment,
manifest updater, and visual QA contact-sheet generator for MIRAGE☆CODE.

Uses macOS Vision (via tools/cutout.swift) + Pillow (no numpy/cv2/rembg).
"""

from __future__ import annotations

import argparse
import datetime
import json
import math
import os
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

REPO_ROOT = Path(__file__).resolve().parent.parent
TOOLS_DIR = REPO_ROOT / "tools"
DEFAULT_RAW_SPRITES_DIR = TOOLS_DIR / "raw_sprites"
DEFAULT_RAW_BG_CG_DIR = TOOLS_DIR / "raw_bg_cg"
DEFAULT_ASSETS_DIR = REPO_ROOT / "assets"
DEFAULT_MANIFEST_PATH = DEFAULT_ASSETS_DIR / "manifests" / "asset_manifest.json"
DEFAULT_PREVIEW_PATH = TOOLS_DIR / "preview_sprites.png"
CUTOUT_SRC = TOOLS_DIR / "cutout.swift"
CUTOUT_BIN_DIR = TOOLS_DIR / ".bin"
CUTOUT_BIN = CUTOUT_BIN_DIR / "cutout"
ANCHORS_CACHE_PATH = CUTOUT_BIN_DIR / "anchors.json"

CANVAS_W = 1024
CANVAS_H = 1536
MAX_SPRITE_W = 990
BBOX_ALPHA_THRESHOLD = 20

STAGE_W = 1920
STAGE_H = 1080

SUPPORTED_EXTS = (".png", ".webp", ".jpg", ".jpeg")

# Canonical character top-of-head target y on the 1024x1536 canvas (bottom flush at y=1536).
CHAR_TARGET_TOP: dict[str, int] = {
    "ren": 90,      # 172 cm
    "reina": 105,   # 167 cm
    "shio": 125,    # 163 cm
    "mahiru": 155,  # 158 cm
    "rino": 180,    # 154 cm
}
DEFAULT_TARGET_TOP = 135

DEFAULT_THEME_COLORS: dict[str, str] = {
    "shio": "#7FB8E8",
    "rino": "#8A7CF6",
    "mahiru": "#F5A623",
    "reina": "#D94B6E",
    "ren": "#5CC27E",
}


@dataclass
class SpriteMetrics:
    raw_w: int
    raw_h: int
    left: int
    top: int
    right: int
    bottom: int
    com_x: float

    @property
    def bw(self) -> int:
        return self.right - self.left

    @property
    def bh(self) -> int:
        return self.bottom - self.top


@dataclass
class Placement:
    scale: float
    new_w: int
    new_h: int
    paste_x: int
    paste_y: int


@dataclass
class AnchorRecord:
    anchor_expr: str
    anchor_mtime: float
    cutout_mtime: float
    raw_w: int
    raw_h: int
    left: int
    top: int
    right: int
    bottom: int
    com_x: float
    scale: float
    new_w: int
    new_h: int
    paste_x: int
    paste_y: int

    def to_placement(self) -> Placement:
        return Placement(
            scale=self.scale,
            new_w=self.new_w,
            new_h=self.new_h,
            paste_x=self.paste_x,
            paste_y=self.paste_y,
        )


def ensure_cutout_binary(
    src: Path = CUTOUT_SRC,
    bin_path: Path = CUTOUT_BIN,
    force_rebuild: bool = False,
) -> Path:
    if not src.exists():
        raise FileNotFoundError(f"Missing Swift cutout source: {src}")

    needs_build = force_rebuild or not bin_path.exists()
    if not needs_build:
        needs_build = src.stat().st_mtime > bin_path.stat().st_mtime

    if not needs_build:
        return bin_path

    bin_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_bin = bin_path.with_name(f".{bin_path.name}.tmp.{os.getpid()}")
    cmd = ["swiftc", "-O", str(src), "-o", str(tmp_bin)]
    print(f"[build] Compiling {src.relative_to(REPO_ROOT)} -> {bin_path.relative_to(REPO_ROOT)} ...")
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        if tmp_bin.exists():
            tmp_bin.unlink()
        raise RuntimeError(f"swiftc failed (exit {proc.returncode}):\n{proc.stderr.strip()}")
    os.replace(tmp_bin, bin_path)
    return bin_path


def run_cutout(
    bin_path: Path,
    src_path: Path,
    dst_path: Path,
    *,
    despill_native: bool = False,
    force_vision: bool = False,
    no_despill: bool = False,
) -> str:
    cmd = [str(bin_path)]
    if despill_native:
        cmd.append("--despill-native")
    if force_vision:
        cmd.append("--force-vision")
    if no_despill:
        cmd.append("--no-despill")
    cmd.extend([str(src_path), str(dst_path)])
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        err = proc.stderr.strip() or proc.stdout.strip()
        raise RuntimeError(f"cutout failed for {src_path} (exit {proc.returncode}): {err}")
    return proc.stdout.strip()


def measure_sprite(img: Image.Image) -> SpriteMetrics | None:
    rgba = img if img.mode == "RGBA" else img.convert("RGBA")
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda a: 255 if a > BBOX_ALPHA_THRESHOLD else 0)
    bbox = mask.getbbox()
    if bbox is None:
        return None
    left, top, right, bottom = bbox
    bw = right - left
    bh = bottom - top

    # Upper-half (head/torso) alpha center-of-mass so asymmetric skirts/ponytails don't shift the face.
    upper_h = max(1, bh // 2)
    upper = alpha.crop((left, top, right, top + upper_h))
    col_means = upper.resize((bw, 1), Image.Resampling.BOX).tobytes()
    total_w = sum(col_means)
    if total_w > 0:
        com_x = left + sum(i * v for i, v in enumerate(col_means)) / total_w
    else:
        com_x = (left + right) / 2.0

    return SpriteMetrics(
        raw_w=rgba.width,
        raw_h=rgba.height,
        left=left,
        top=top,
        right=right,
        bottom=bottom,
        com_x=com_x,
    )


def compute_placement(char_id: str, m: SpriteMetrics) -> Placement:
    target_top = CHAR_TARGET_TOP.get(char_id, DEFAULT_TARGET_TOP)
    target_h = CANVAS_H - target_top
    scale = min(target_h / m.bh, MAX_SPRITE_W / m.bw)

    new_w = max(1, round(m.raw_w * scale))
    new_h = max(1, round(m.raw_h * scale))
    sx = new_w / m.raw_w
    sy = new_h / m.raw_h

    # Anchor bottom of tight bbox flush at y = 1536 (ceil prevents any 1px floating gap).
    paste_y = int(math.ceil(CANVAS_H - m.bottom * sy))

    # Center upper-half alpha COM at x = 512, clamped to stay within [margin, CANVAS_W - margin].
    dx = (CANVAS_W / 2.0) - m.com_x * sx
    margin = (CANVAS_W - MAX_SPRITE_W) / 2.0
    scaled_left = m.left * sx + dx
    scaled_right = m.right * sx + dx
    scaled_bw = m.bw * sx

    if scaled_bw <= MAX_SPRITE_W + 0.5:
        if scaled_left < margin:
            dx += margin - scaled_left
        elif scaled_right > CANVAS_W - margin:
            dx -= scaled_right - (CANVAS_W - margin)
    else:
        dx = (CANVAS_W / 2.0) - ((m.left + m.right) / 2.0) * sx

    paste_x = round(dx)
    return Placement(scale=scale, new_w=new_w, new_h=new_h, paste_x=paste_x, paste_y=paste_y)


def matches_anchor(m: SpriteMetrics, anchor: AnchorRecord) -> tuple[bool, str]:
    if (m.raw_w, m.raw_h) != (anchor.raw_w, anchor.raw_h):
        return False, f"raw size {m.raw_w}x{m.raw_h} != {anchor.raw_w}x{anchor.raw_h}"

    tol_top = max(24, int(anchor.raw_h * 0.05))
    tol_bot = max(24, int(anchor.raw_h * 0.04))
    tol_x = max(40, int(anchor.raw_w * 0.06))

    if abs(m.top - anchor.top) > tol_top:
        return False, f"top shifted by {m.top - anchor.top:+d}px (tol {tol_top})"
    if abs(m.bottom - anchor.bottom) > tol_bot:
        return False, f"bottom shifted by {m.bottom - anchor.bottom:+d}px (tol {tol_bot})"
    if abs(m.com_x - anchor.com_x) > tol_x:
        return False, f"center_x shifted by {m.com_x - anchor.com_x:+.1f}px (tol {tol_x})"

    sx = anchor.new_w / anchor.raw_w
    sy = anchor.new_h / anchor.raw_h
    if m.left * sx + anchor.paste_x < -4 or m.right * sx + anchor.paste_x > CANVAS_W + 4:
        return False, "would clip horizontally under anchor"
    if m.top * sy + anchor.paste_y < -8:
        return False, "would clip top edge under anchor"

    return True, "ok"


def stage_sprite(cutout_img: Image.Image, placement: Placement) -> Image.Image:
    rgba = cutout_img if cutout_img.mode == "RGBA" else cutout_img.convert("RGBA")
    if rgba.size == (placement.new_w, placement.new_h):
        resized = rgba
    else:
        resized = rgba.resize((placement.new_w, placement.new_h), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
    canvas.paste(resized, (placement.paste_x, placement.paste_y))
    return canvas


def save_png_atomic(img: Image.Image, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_name(f".{out_path.name}.tmp.{os.getpid()}")
    try:
        img.save(tmp_path, format="PNG", optimize=True)
        os.replace(tmp_path, out_path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink()
        raise


def load_manifest(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def manifest_expr_order(manifest: dict[str, Any]) -> dict[tuple[str, str], list[str]]:
    order: dict[tuple[str, str], list[str]] = {}
    for ch in manifest.get("characters", []):
        cid = ch.get("id")
        for outfit, info in ch.get("outfits", {}).items():
            order[(cid, outfit)] = list(info.get("expressions", []))
    return order


def choose_anchor_expr(
    char_id: str,
    outfit: str,
    exprs: list[str],
    expr_order: dict[tuple[str, str], list[str]],
) -> str:
    expr_set = set(exprs)
    for preferred in ("normal", "serious"):
        if preferred in expr_set:
            return preferred
    for listed in expr_order.get((char_id, outfit), []):
        if listed in expr_set:
            return listed
    return sorted(exprs)[0]


def discover_raw_sprites(raw_dir: Path) -> dict[tuple[str, str], dict[str, Path]]:
    groups: dict[tuple[str, str], dict[str, Path]] = {}
    if not raw_dir.exists():
        return groups

    ext_rank = {ext: i for i, ext in enumerate(SUPPORTED_EXTS)}
    for char_dir in sorted(p for p in raw_dir.iterdir() if p.is_dir() and not p.name.startswith(".")):
        for outfit_dir in sorted(p for p in char_dir.iterdir() if p.is_dir() and not p.name.startswith(".")):
            found: dict[str, Path] = {}
            for item in sorted(outfit_dir.iterdir()):
                if not item.is_file() or item.name.startswith("."):
                    continue
                ext = item.suffix.lower()
                if ext not in ext_rank:
                    continue
                expr = item.stem
                if expr not in found or ext_rank[ext] < ext_rank[found[expr].suffix.lower()]:
                    found[expr] = item
            if found:
                groups[(char_dir.name, outfit_dir.name)] = found
    return groups


def matches_only_filter(char_id: str, outfit: str, only_filters: list[str] | None) -> bool:
    if not only_filters:
        return True
    key = f"{char_id}/{outfit}"
    for raw_tok in only_filters:
        for tok in raw_tok.split(","):
            tok = tok.strip().strip("/")
            if not tok:
                continue
            if tok == char_id or tok == key:
                return True
    return False


def load_anchors_cache(cache_path: Path) -> dict[str, dict[str, Any]]:
    if not cache_path.exists():
        return {}
    try:
        with cache_path.open("r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_anchors_cache(cache_path: Path, cache: dict[str, dict[str, Any]]) -> None:
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = cache_path.with_name(f".{cache_path.name}.tmp.{os.getpid()}")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(cache, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(tmp, cache_path)


def is_valid_output_sprite(path: Path) -> bool:
    if not path.exists():
        return False
    try:
        with Image.open(path) as im:
            return im.size == (CANVAS_W, CANVAS_H) and im.mode == "RGBA"
    except Exception:
        return False


def process_sprites(
    raw_dir: Path,
    assets_dir: Path,
    manifest: dict[str, Any],
    *,
    only: list[str] | None = None,
    force: bool = False,
    despill_native: bool = False,
    force_vision: bool = False,
    no_despill: bool = False,
    cache_path: Path | None = ANCHORS_CACHE_PATH,
) -> tuple[int, int, int]:
    groups = discover_raw_sprites(raw_dir)
    if only:
        groups = {k: v for k, v in groups.items() if matches_only_filter(k[0], k[1], only)}

    if not groups:
        print(f"[sprites] No raw sprites found in {raw_dir}" + (f" (filter={only})" if only else "") + ".")
        return 0, 0, 0

    bin_path = ensure_cutout_binary()
    cutout_mtime = bin_path.stat().st_mtime
    expr_order = manifest_expr_order(manifest)
    out_char_dir = assets_dir / "characters"
    cache = load_anchors_cache(cache_path) if cache_path else {}
    cache_dirty = False
    use_default_key = assets_dir.resolve() == DEFAULT_ASSETS_DIR.resolve()

    processed = 0
    skipped = 0
    failed = 0

    with tempfile.TemporaryDirectory(prefix="mirage_cutout_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)

        for (char_id, outfit), expr_files in sorted(groups.items()):
            anchor_expr = choose_anchor_expr(char_id, outfit, list(expr_files.keys()), expr_order)
            anchor_raw = expr_files[anchor_expr]
            anchor_mtime = anchor_raw.stat().st_mtime
            cache_key = f"{char_id}/{outfit}" if use_default_key else f"{assets_dir.resolve()}::{char_id}/{outfit}"

            cached_anchor: AnchorRecord | None = None
            raw_entry = cache.get(cache_key)
            if isinstance(raw_entry, dict) and not force:
                try:
                    rec = AnchorRecord(**raw_entry)
                    if (
                        rec.anchor_expr == anchor_expr
                        and abs(rec.anchor_mtime - anchor_mtime) < 1e-3
                        and abs(rec.cutout_mtime - cutout_mtime) < 1e-3
                    ):
                        cached_anchor = rec
                except TypeError:
                    cached_anchor = None

            # If anchor changed or was never cached, re-align all expressions in this outfit together.
            anchor_invalidated = cached_anchor is None or force

            ordered_exprs = [anchor_expr] + sorted(e for e in expr_files if e != anchor_expr)
            anchor_record: AnchorRecord | None = cached_anchor

            for expr in ordered_exprs:
                raw_path = expr_files[expr]
                out_path = out_char_dir / char_id / outfit / f"{expr}.png"
                is_anchor = expr == anchor_expr

                up_to_date = (
                    not force
                    and not anchor_invalidated
                    and out_path.exists()
                    and out_path.stat().st_mtime >= raw_path.stat().st_mtime
                    and out_path.stat().st_mtime >= cutout_mtime
                    and is_valid_output_sprite(out_path)
                )
                if up_to_date:
                    skipped += 1
                    continue

                tmp_cutout = tmp_dir / f"{char_id}_{outfit}_{expr}.png"
                try:
                    cutout_info = run_cutout(
                        bin_path,
                        raw_path,
                        tmp_cutout,
                        despill_native=despill_native,
                        force_vision=force_vision,
                        no_despill=no_despill,
                    )
                    with Image.open(tmp_cutout) as cut_im:
                        cut_im.load()
                        metrics = measure_sprite(cut_im)
                        if metrics is None:
                            raise RuntimeError("Cutout produced an empty (fully transparent) image")

                        if is_anchor or anchor_record is None:
                            placement = compute_placement(char_id, metrics)
                            if is_anchor:
                                anchor_record = AnchorRecord(
                                    anchor_expr=anchor_expr,
                                    anchor_mtime=anchor_mtime,
                                    cutout_mtime=cutout_mtime,
                                    raw_w=metrics.raw_w,
                                    raw_h=metrics.raw_h,
                                    left=metrics.left,
                                    top=metrics.top,
                                    right=metrics.right,
                                    bottom=metrics.bottom,
                                    com_x=metrics.com_x,
                                    scale=placement.scale,
                                    new_w=placement.new_w,
                                    new_h=placement.new_h,
                                    paste_x=placement.paste_x,
                                    paste_y=placement.paste_y,
                                )
                                cache[cache_key] = asdict(anchor_record)
                                cache_dirty = True
                            align_note = "anchor"
                        else:
                            ok_lock, reason = matches_anchor(metrics, anchor_record)
                            if ok_lock:
                                placement = anchor_record.to_placement()
                                align_note = f"locked->{anchor_record.anchor_expr}"
                            else:
                                placement = compute_placement(char_id, metrics)
                                align_note = f"independent ({reason})"

                        staged = stage_sprite(cut_im, placement)
                        save_png_atomic(staged, out_path)

                    sy = placement.new_h / metrics.raw_h
                    final_top = round(metrics.top * sy + placement.paste_y)
                    print(
                        f"  [ok] {char_id}/{outfit}/{expr}.png | {cutout_info} | "
                        f"scale={placement.scale:.3f} offset=({placement.paste_x},{placement.paste_y}) "
                        f"top_y={final_top} [{align_note}]"
                    )
                    processed += 1
                except Exception as exc:
                    print(f"  [ERR] {char_id}/{outfit}/{expr}: {exc}", file=sys.stderr)
                    failed += 1

    if cache_dirty and cache_path is not None:
        save_anchors_cache(cache_path, cache)

    print(f"[sprites] Done: {processed} processed, {skipped} unchanged, {failed} failed.")
    return processed, skipped, failed


def process_bg_cg(
    raw_bg_cg_dir: Path,
    assets_dir: Path,
    *,
    force: bool = False,
) -> tuple[int, int, int]:
    if not raw_bg_cg_dir.exists():
        return 0, 0, 0

    items: list[tuple[Path, Path]] = []
    for path in sorted(raw_bg_cg_dir.rglob("*")):
        if not path.is_file() or path.name.startswith("."):
            continue
        if path.suffix.lower() not in SUPPORTED_EXTS:
            continue
        rel = path.relative_to(raw_bg_cg_dir)
        stem = path.stem
        parent_name = rel.parts[0] if len(rel.parts) > 1 else ""
        if parent_name == "backgrounds" or stem.startswith("bg_"):
            dst = assets_dir / "backgrounds" / f"{stem}.png"
        elif parent_name == "cg" or stem.startswith("cg_"):
            dst = assets_dir / "cg" / f"{stem}.png"
        else:
            print(f"  [skip] Unrecognized raw_bg_cg naming (expected bg_* or cg_*): {rel}")
            continue
        items.append((path, dst))

    if not items:
        return 0, 0, 0

    processed = skipped = failed = 0
    for src, dst in items:
        if not force and dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            try:
                with Image.open(dst) as im:
                    if im.size == (STAGE_W, STAGE_H):
                        skipped += 1
                        continue
            except Exception:
                pass
        try:
            with Image.open(src) as im:
                im = ImageOps.exif_transpose(im)
                rgb = im.convert("RGB")
                if rgb.size != (STAGE_W, STAGE_H):
                    rgb = ImageOps.fit(rgb, (STAGE_W, STAGE_H), method=Image.Resampling.LANCZOS)
                save_png_atomic(rgb, dst)
            print(f"  [ok] {dst.relative_to(assets_dir)} ({STAGE_W}x{STAGE_H})")
            processed += 1
        except Exception as exc:
            print(f"  [ERR] {src}: {exc}", file=sys.stderr)
            failed += 1

    print(f"[bg/cg] Done: {processed} processed, {skipped} unchanged, {failed} failed.")
    return processed, skipped, failed


def measure_corner_alpha(img: Image.Image) -> float:
    if "A" not in img.getbands():
        return 1.0
    alpha = img.getchannel("A")
    w, h = img.size
    patch = max(1, min(16, min(w, h) // 40))
    boxes = [
        (0, 0, patch, patch),
        (w - patch, 0, w, patch),
        (0, h - patch, patch, h),
        (w - patch, h - patch, w, h),
    ]
    total = 0
    count = 0
    for box in boxes:
        data = alpha.crop(box).tobytes()
        total += sum(data)
        count += len(data)
    return (total / (count * 255.0)) if count else 1.0


def inspect_image(path: Path, is_sprite: bool) -> dict[str, Any]:
    if not path.exists():
        return {"exists": False}
    try:
        with Image.open(path) as im:
            info: dict[str, Any] = {
                "exists": True,
                "size": im.size,
                "mode": im.mode,
            }
            if is_sprite:
                info["corner_alpha"] = measure_corner_alpha(im)
                if "A" in im.getbands():
                    alpha = im.getchannel("A")
                    bbox = alpha.point(lambda a: 255 if a > BBOX_ALPHA_THRESHOLD else 0).getbbox()
                    if bbox:
                        info["bbox"] = bbox
                        info["top_y"] = bbox[1]
                        info["bottom_gap"] = im.height - bbox[3]
                    else:
                        info["bbox"] = None
                        info["top_y"] = None
                        info["bottom_gap"] = None
            return info
    except Exception as exc:
        return {"exists": True, "error": str(exc)}


def update_manifest(manifest_path: Path, assets_dir: Path) -> int:
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifest not found: {manifest_path}")

    with manifest_path.open("r", encoding="utf-8") as f:
        manifest = json.load(f)

    res = manifest.get("resolution", {})
    stage_w = int(res.get("stage", {}).get("width", STAGE_W))
    stage_h = int(res.get("stage", {}).get("height", STAGE_H))
    sprite_w = int(res.get("sprite", {}).get("width", CANVAS_W))
    sprite_h = int(res.get("sprite", {}).get("height", CANVAS_H))

    changes: list[str] = []

    for section in ("backgrounds", "cg"):
        for entry in manifest.get(section, []):
            rel = entry.get("file", "")
            info = inspect_image(assets_dir / rel, is_sprite=False)
            ok = info.get("exists") and "error" not in info and info.get("size") == (stage_w, stage_h)
            new_status = "ready" if ok else "planned"
            old_status = entry.get("status", "planned")
            if new_status != old_status:
                entry["status"] = new_status
                changes.append(f"{section}/{entry.get('id')}: {old_status} -> {new_status}")

    for ch in manifest.get("characters", []):
        cid = ch.get("id", "?")
        for outfit, oinfo in ch.get("outfits", {}).items():
            base_dir = oinfo.get("baseDir", f"characters/{cid}/{outfit}")
            exprs = oinfo.get("expressions", [])
            all_ok = bool(exprs)
            for expr in exprs:
                info = inspect_image(assets_dir / base_dir / f"{expr}.png", is_sprite=True)
                ok = (
                    info.get("exists")
                    and "error" not in info
                    and info.get("size") == (sprite_w, sprite_h)
                    and info.get("mode") == "RGBA"
                    and info.get("bbox") is not None
                )
                if not ok:
                    all_ok = False
                    break
            new_status = "ready" if all_ok else "planned"
            old_status = oinfo.get("status", "planned")
            if new_status != old_status:
                oinfo["status"] = new_status
                changes.append(f"characters/{cid}/{outfit}: {old_status} -> {new_status}")

    audio = manifest.get("audio", {})
    for kind in ("bgm", "se"):
        for entry in audio.get(kind, []):
            rel = entry.get("file", "")
            fp = assets_dir / rel
            ok = fp.is_file() and fp.stat().st_size > 0
            new_status = "ready" if ok else "planned"
            old_status = entry.get("status", "planned")
            if new_status != old_status:
                entry["status"] = new_status
                changes.append(f"audio/{kind}/{entry.get('id')}: {old_status} -> {new_status}")

    if changes:
        manifest["updatedAt"] = datetime.date.today().isoformat()
        tmp = manifest_path.with_name(f".{manifest_path.name}.tmp.{os.getpid()}")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2, ensure_ascii=False)
            f.write("\n")
        os.replace(tmp, manifest_path)
        print(f"[manifest] Updated {manifest_path} ({len(changes)} change(s)):")
        for c in changes:
            print(f"  - {c}")
    else:
        print(f"[manifest] No status changes in {manifest_path}.")

    return len(changes)


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/Menlo.ttc",
        "/System/Library/Fonts/SFNSMono.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def hex_to_rgb(hex_color: str, fallback: tuple[int, int, int] = (180, 200, 220)) -> tuple[int, int, int]:
    s = hex_color.strip().lstrip("#")
    if len(s) == 6:
        try:
            return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
        except ValueError:
            pass
    return fallback


def make_checkerboard(width: int, height: int, tile: int = 16) -> Image.Image:
    c1 = (54, 60, 72, 255)
    c2 = (68, 76, 90, 255)
    pattern = Image.new("RGBA", (tile * 2, tile * 2), c1)
    draw = ImageDraw.Draw(pattern)
    draw.rectangle([tile, 0, tile * 2 - 1, tile - 1], fill=c2)
    draw.rectangle([0, tile, tile - 1, tile * 2 - 1], fill=c2)

    board = Image.new("RGBA", (width, height))
    for y in range(0, height, tile * 2):
        for x in range(0, width, tile * 2):
            board.paste(pattern, (x, y))
    return board


def generate_contact_sheet(
    sprites: list[dict[str, Any]],
    out_path: Path,
    theme_colors: dict[str, str],
) -> None:
    cell_w = 256
    cell_h = 384  # exact 1:4 of 1024x1536
    label_h = 52
    pad = 16
    header_h = 44
    cols = min(5, max(1, len(sprites)))
    rows = math.ceil(len(sprites) / cols)

    # Pick one anchor per (char, outfit) for a side-by-side height lineup strip when >= 2 exist.
    by_outfit: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for sp in sprites:
        by_outfit.setdefault((sp["char"], sp["outfit"]), []).append(sp)
    lineup: list[dict[str, Any]] = []
    if len(by_outfit) >= 2:
        for (cid, outfit), items in by_outfit.items():
            chosen = next((x for x in items if x["expr"] in ("normal", "serious")), items[0])
            lineup.append(chosen)

    lineup_h = 0
    lineup_cell_w = 200
    lineup_cell_h = 300
    if lineup:
        lineup_h = lineup_cell_h + 36 + pad

    grid_w = cols * cell_w + (cols + 1) * pad
    lineup_total_w = len(lineup) * lineup_cell_w + pad * 2 if lineup else 0
    total_w = max(grid_w, lineup_total_w, 600)
    total_h = header_h + lineup_h + rows * (cell_h + label_h) + (rows + 1) * pad

    sheet = Image.new("RGBA", (total_w, total_h), (24, 28, 36, 255))
    draw = ImageDraw.Draw(sheet)
    font_label = load_font(12)
    font_small = load_font(10)

    if total_w >= 820:
        title_text = f"MIRAGE*CODE Sprite QA Sheet - {len(sprites)} sprite(s)  |  Guides: x=512, target_top, y=1536"
    else:
        title_text = f"MIRAGE*CODE Sprite QA - {len(sprites)} sprite(s)"
    draw.text(
        (pad, 13),
        title_text,
        fill=(226, 232, 240, 255),
        font=font_label,
    )

    # Draw optional height lineup banner
    y_cursor = header_h
    if lineup:
        lx0 = pad
        lw = total_w - pad * 2
        bg_strip = make_checkerboard(lw, lineup_cell_h, tile=14)
        sheet.paste(bg_strip, (lx0, y_cursor + 20))
        guide_strip = Image.new("RGBA", (lw, lineup_cell_h), (0, 0, 0, 0))
        gsdraw = ImageDraw.Draw(guide_strip)
        for y_ref in (90, 105, 125, 155, 180):
            ry = round(y_ref * (lineup_cell_h / CANVAS_H))
            gsdraw.line([(0, ry), (lw, ry)], fill=(255, 255, 255, 48), width=1)
        sheet.alpha_composite(guide_strip, (lx0, y_cursor + 20))

        sdraw = ImageDraw.Draw(sheet)
        sdraw.text((lx0, y_cursor + 2), "ANCHOR HEIGHT LINEUP (bottom flush y=1536)", fill=(160, 174, 192, 255), font=font_small)

        start_x = lx0 + (lw - len(lineup) * lineup_cell_w) // 2
        for idx, sp in enumerate(lineup):
            cx = start_x + idx * lineup_cell_w
            try:
                with Image.open(sp["path"]) as im:
                    thumb = im.convert("RGBA").resize((lineup_cell_w, lineup_cell_h), Image.Resampling.LANCZOS)
                sheet.alpha_composite(thumb, (cx, y_cursor + 20))
            except Exception:
                pass
            rgb = hex_to_rgb(theme_colors.get(sp["char"], DEFAULT_THEME_COLORS.get(sp["char"], "#A0AEC0")))
            ty = y_cursor + 20 + round(CHAR_TARGET_TOP.get(sp["char"], DEFAULT_TARGET_TOP) * (lineup_cell_h / CANVAS_H))
            sdraw.line([(cx + 8, ty), (cx + lineup_cell_w - 8, ty)], fill=(*rgb, 255), width=1)
            tag = f"{sp['char']}/{sp['outfit']}/{sp['expr']}"
            sdraw.text((cx + 8, y_cursor + 20 + lineup_cell_h + 3), tag, fill=(220, 226, 236, 255), font=font_small)

        y_cursor += lineup_h

    # Draw per-sprite grid
    checker = make_checkerboard(cell_w, cell_h, tile=16)
    gdraw = ImageDraw.Draw(sheet, "RGBA")

    for idx, sp in enumerate(sprites):
        r = idx // cols
        c = idx % cols
        x0 = pad + c * (cell_w + pad)
        y0 = y_cursor + pad + r * (cell_h + label_h + pad)

        cell = checker.copy()
        guides = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
        cdraw = ImageDraw.Draw(guides)
        # Vertical center guide
        cdraw.line([(cell_w // 2, 0), (cell_w // 2, cell_h)], fill=(255, 255, 255, 65), width=1)
        # Subtle horizontal grid every 256px
        for gy in (256, 512, 768, 1024, 1280):
            sy = round(gy * (cell_h / CANVAS_H))
            cdraw.line([(0, sy), (cell_w, sy)], fill=(255, 255, 255, 36), width=1)
        # Character target top guide
        rgb = hex_to_rgb(theme_colors.get(sp["char"], DEFAULT_THEME_COLORS.get(sp["char"], "#A0AEC0")))
        target_y = CHAR_TARGET_TOP.get(sp["char"], DEFAULT_TARGET_TOP)
        sy_top = round(target_y * (cell_h / CANVAS_H))
        cdraw.line([(0, sy_top), (cell_w, sy_top)], fill=(*rgb, 210), width=1)
        cell.alpha_composite(guides)

        try:
            with Image.open(sp["path"]) as im:
                thumb = im.convert("RGBA").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            cell.alpha_composite(thumb, (0, 0))
        except Exception:
            ImageDraw.Draw(cell).text((12, cell_h // 2), "LOAD ERROR", fill=(255, 100, 100, 255), font=font_label)

        # Bottom flush baseline & frame
        ImageDraw.Draw(cell).line([(0, cell_h - 1), (cell_w - 1, cell_h - 1)], fill=(*rgb, 255), width=1)
        sheet.paste(cell, (x0, y0))

        # Label bar
        gdraw.rectangle([x0, y0 + cell_h, x0 + cell_w - 1, y0 + cell_h + label_h - 1], fill=(32, 37, 48, 255))
        gdraw.rectangle([x0, y0 + cell_h, x0 + cell_w - 1, y0 + cell_h + 2], fill=(*rgb, 255))
        name = f"{sp['char']}/{sp['outfit']}/{sp['expr']}"
        gdraw.text((x0 + 8, y0 + cell_h + 8), name, fill=(240, 244, 248, 255), font=font_label)

        issues = sp.get("issues", [])
        status_color = (72, 199, 142, 255) if not issues else (245, 158, 11, 255)
        status_text = "OK" if not issues else "WARN"
        gdraw.text((x0 + cell_w - 38, y0 + cell_h + 8), status_text, fill=status_color, font=font_small)

        top_s = str(sp.get("top_y")) if sp.get("top_y") is not None else "-"
        gap_s = str(sp.get("bottom_gap")) if sp.get("bottom_gap") is not None else "-"
        ca_s = f"{sp.get('corner_alpha', 1.0):.2f}"
        sz = sp.get("size", (0, 0))
        meta = f"{sz[0]}x{sz[1]}  top:{top_s} gap:{gap_s} ca:{ca_s}"
        gdraw.text((x0 + 8, y0 + cell_h + 28), meta, fill=(156, 168, 188, 255), font=font_small)

    save_png_atomic(sheet, out_path)


def run_check(
    manifest_path: Path = DEFAULT_MANIFEST_PATH,
    assets_dir: Path = DEFAULT_ASSETS_DIR,
    preview_out: Path | None = DEFAULT_PREVIEW_PATH,
) -> int:
    manifest = load_manifest(manifest_path)
    if not manifest:
        print(f"[check] Manifest not found or empty: {manifest_path}", file=sys.stderr)
        return 1

    res = manifest.get("resolution", {})
    stage_w = int(res.get("stage", {}).get("width", STAGE_W))
    stage_h = int(res.get("stage", {}).get("height", STAGE_H))
    sprite_w = int(res.get("sprite", {}).get("width", CANVAS_W))
    sprite_h = int(res.get("sprite", {}).get("height", CANVAS_H))

    total_issues = 0

    def print_stage_table(title: str, entries: list[dict[str, Any]]) -> tuple[int, int]:
        nonlocal total_issues
        filtered = [e for e in entries if e.get("priority", "P0") in ("P0", "P1")]
        print(f"\n=== {title} (target {stage_w}x{stage_h}) ===")
        print(f"{'ID':<24} {'PRI':<4} {'EXIST':<6} {'DIMS':<11} {'MODE':<6} {'MANIFEST':<9} {'NOTE'}")
        print("-" * 78)
        ready = 0
        for e in filtered:
            rel = e.get("file", "")
            info = inspect_image(assets_dir / rel, is_sprite=False)
            exists = "yes" if info.get("exists") else "no"
            note = ""
            if not info.get("exists"):
                dims = "-"
                mode = "-"
                if e.get("status") == "ready":
                    note = "WARN: marked ready but missing"
                    total_issues += 1
            elif "error" in info:
                dims = "ERR"
                mode = "-"
                note = f"WARN: {info['error']}"
                total_issues += 1
            else:
                w, h = info["size"]
                dims = f"{w}x{h}"
                mode = info["mode"]
                if (w, h) != (stage_w, stage_h):
                    note = f"WARN: expected {stage_w}x{stage_h}"
                    total_issues += 1
                else:
                    ready += 1
                    if e.get("status") != "ready":
                        note = "ready on disk (run --update-manifest)"
            print(f"{e['id']:<24} {e.get('priority','-'):<4} {exists:<6} {dims:<11} {mode:<6} {e.get('status','-'):<9} {note}")
        return ready, len(filtered)

    bg_ready, bg_total = print_stage_table("BACKGROUNDS", manifest.get("backgrounds", []))
    cg_ready, cg_total = print_stage_table("CG", manifest.get("cg", []))

    print(f"\n=== CHARACTER SPRITES (target {sprite_w}x{sprite_h} RGBA) ===")
    print(f"{'SPRITE':<28} {'PRI':<4} {'EXIST':<6} {'DIMS':<11} {'MODE':<5} {'CORNER_A':<9} {'TOP_Y':<6} {'GAP':<4} {'STATUS'}")
    print("-" * 98)

    sp_ready = sp_total = 0
    p0_ready = p0_total = 0
    p1_ready = p1_total = 0
    existing_sprites: list[dict[str, Any]] = []
    theme_colors: dict[str, str] = {}
    manifest_sprite_keys: set[str] = set()

    for ch in manifest.get("characters", []):
        cid = ch["id"]
        if ch.get("themeColor"):
            theme_colors[cid] = ch["themeColor"]
        for outfit, oinfo in ch.get("outfits", {}).items():
            pri = oinfo.get("priority", "P0")
            if pri not in ("P0", "P1"):
                continue
            base_dir = oinfo.get("baseDir", f"characters/{cid}/{outfit}")
            m_status = oinfo.get("status", "planned")
            for expr in oinfo.get("expressions", []):
                key = f"{cid}/{outfit}/{expr}"
                manifest_sprite_keys.add(key)
                sp_total += 1
                if pri == "P0":
                    p0_total += 1
                else:
                    p1_total += 1
                path = assets_dir / base_dir / f"{expr}.png"
                info = inspect_image(path, is_sprite=True)
                issues: list[str] = []
                if not info.get("exists"):
                    status = f"missing ({m_status})"
                    if m_status == "ready":
                        issues.append("manifest=ready")
                    print(f"{key:<28} {pri:<4} {'no':<6} {'-':<11} {'-':<5} {'-':<9} {'-':<6} {'-':<4} {status}")
                elif "error" in info:
                    issues.append(info["error"])
                    print(f"{key:<28} {pri:<4} {'yes':<6} {'ERR':<11} {'-':<5} {'-':<9} {'-':<6} {'-':<4} WARN: {info['error']}")
                else:
                    w, h = info["size"]
                    mode = info["mode"]
                    ca = info.get("corner_alpha", 1.0)
                    top_y = info.get("top_y")
                    gap = info.get("bottom_gap")
                    if (w, h) != (sprite_w, sprite_h):
                        issues.append(f"size!={sprite_w}x{sprite_h}")
                    if mode != "RGBA":
                        issues.append("not-RGBA")
                    if ca >= 0.05:
                        issues.append(f"opaque-corner({ca:.2f})")
                    if top_y is None:
                        issues.append("empty")
                    else:
                        if top_y == 0:
                            issues.append("top-clipped")
                        if gap is not None and gap > 2:
                            issues.append(f"gap={gap}px")

                    if not issues:
                        sp_ready += 1
                        if pri == "P0":
                            p0_ready += 1
                        else:
                            p1_ready += 1
                        status = "OK" if m_status == "ready" else "OK (update manifest)"
                    else:
                        status = "WARN: " + ", ".join(issues)

                    existing_sprites.append(
                        {
                            "char": cid,
                            "outfit": outfit,
                            "expr": expr,
                            "path": path,
                            "size": (w, h),
                            "corner_alpha": ca,
                            "top_y": top_y,
                            "bottom_gap": gap,
                            "issues": issues,
                        }
                    )
                    top_s = str(top_y) if top_y is not None else "-"
                    gap_s = str(gap) if gap is not None else "-"
                    print(
                        f"{key:<28} {pri:<4} {'yes':<6} {f'{w}x{h}':<11} {mode:<5} "
                        f"{f'{ca:.3f}':<9} {top_s:<6} {gap_s:<4} {status}"
                    )
                if issues:
                    total_issues += len(issues)

    # Also spot extra PNGs inside assets/characters not listed in manifest
    char_root = assets_dir / "characters"
    extra: list[str] = []
    if char_root.exists():
        for png in sorted(char_root.rglob("*.png")):
            rel = png.relative_to(char_root)
            if len(rel.parts) == 3:
                k = f"{rel.parts[0]}/{rel.parts[1]}/{png.stem}"
                if k not in manifest_sprite_keys:
                    extra.append(k)
    if extra:
        print(f"\n[note] Extra unlisted sprites on disk ({len(extra)}): {', '.join(extra)}")

    print("\n=== SUMMARY ===")
    print(f"  Backgrounds : {bg_ready}/{bg_total}")
    print(f"  CGs         : {cg_ready}/{cg_total}")
    print(f"  Sprites     : {sp_ready}/{sp_total}  (P0: {p0_ready}/{p0_total}, P1: {p1_ready}/{p1_total})")
    print(f"  Issues      : {total_issues}")

    if preview_out is not None:
        if existing_sprites:
            generate_contact_sheet(existing_sprites, preview_out, theme_colors)
            print(f"  Preview     : {preview_out}")
        else:
            print("  Preview     : skipped (no sprites on disk yet)")

    return 0


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="MIRAGE☆CODE automated sprite cutout, edge-decontamination, alignment & QA pipeline.",
    )
    parser.add_argument(
        "--only",
        action="append",
        help="Filter sprites by character or char/outfit (e.g. --only shio or --only shio/agent,rino).",
    )
    parser.add_argument("--force", action="store_true", help="Reprocess even when output is up to date.")
    parser.add_argument("--check", action="store_true", help="Print P0/P1 asset checklist & generate preview contact sheet.")
    parser.add_argument("--update-manifest", action="store_true", help="Update asset_manifest.json statuses based on valid files on disk.")
    parser.add_argument("--no-preview", action="store_true", help="Skip generating tools/preview_sprites.png during --check.")
    parser.add_argument("--sprites-only", action="store_true", help="Skip processing tools/raw_bg_cg/.")
    parser.add_argument("--despill-native", action="store_true", help="Also run gentle edge despill on native-RGBA inputs.")
    parser.add_argument("--force-vision", action="store_true", help="Force Vision segmentation even when corners are transparent.")
    parser.add_argument("--no-despill", action="store_true", help="Disable edge color decontamination.")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_SPRITES_DIR, help=argparse.SUPPRESS)
    parser.add_argument("--raw-bg-cg-dir", type=Path, default=DEFAULT_RAW_BG_CG_DIR, help=argparse.SUPPRESS)
    parser.add_argument("--assets-dir", type=Path, default=DEFAULT_ASSETS_DIR, help=argparse.SUPPRESS)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST_PATH, help=argparse.SUPPRESS)
    parser.add_argument("--preview-out", type=Path, default=DEFAULT_PREVIEW_PATH, help=argparse.SUPPRESS)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    manifest = load_manifest(args.manifest)
    exit_code = 0

    should_process = (not args.check) or bool(args.force) or bool(args.only)

    if should_process:
        cache_path = (
            ANCHORS_CACHE_PATH
            if args.assets_dir.resolve() == DEFAULT_ASSETS_DIR.resolve()
            else None
        )
        _, _, sp_failed = process_sprites(
            args.raw_dir,
            args.assets_dir,
            manifest,
            only=args.only,
            force=args.force,
            despill_native=args.despill_native,
            force_vision=args.force_vision,
            no_despill=args.no_despill,
            cache_path=cache_path,
        )
        bg_failed = 0
        if not args.sprites_only and not args.only:
            _, _, bg_failed = process_bg_cg(args.raw_bg_cg_dir, args.assets_dir, force=args.force)
        if sp_failed or bg_failed:
            exit_code = 1

    if args.update_manifest:
        update_manifest(args.manifest, args.assets_dir)

    if args.check:
        preview_target = None if args.no_preview else args.preview_out
        check_rc = run_check(args.manifest, args.assets_dir, preview_target)
        if check_rc != 0:
            exit_code = check_rc

    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
