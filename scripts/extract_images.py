import argparse
import hashlib
import io
import json
import math
import os
import re
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
import pymupdf
from PIL import Image


CLASSIFICATIONS = ("clinical_photo", "ecg_waveform", "radiology", "diagram_algo", "ambiguous")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def write_json(path: Path, obj: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")


def open_source_pdf(pdf_path: str) -> pymupdf.Document:
    return pymupdf.open(pdf_path)


def flatten_to_rgb(image: Image.Image) -> Image.Image:
    if image.mode == "RGBA":
        white = Image.new("RGB", image.size, (255, 255, 255))
        white.paste(image, mask=image.split()[3])
        return white
    if image.mode == "P":
        return image.convert("RGB")
    if image.mode != "RGB":
        return image.convert("RGB")
    return image


def trim_to_content(image: Image.Image) -> tuple[Image.Image, int]:
    rgb = flatten_to_rgb(image)
    arr = np.asarray(rgb)
    if arr.size == 0:
        return image, 0
    non_white = (arr.min(axis=2) < 245)
    rows = non_white.sum(axis=1)
    cols = non_white.sum(axis=0)
    row_threshold = max(1, int(arr.shape[1] * 0.002))
    col_threshold = max(1, int(arr.shape[0] * 0.002))
    ys = np.where(rows > row_threshold)[0]
    xs = np.where(cols > col_threshold)[0]
    if len(xs) == 0 or len(ys) == 0:
        return image, 0
    pad = 6
    x0 = max(0, int(xs[0]) - pad)
    y0 = max(0, int(ys[0]) - pad)
    x1 = min(arr.shape[1], int(xs[-1]) + 1 + pad)
    y1 = min(arr.shape[0], int(ys[-1]) + 1 + pad)
    removed = (x1 - x0) * (y1 - y0) < arr.shape[0] * arr.shape[1]
    return image.crop((x0, y0, x1, y1)), (1 if removed else 0)


def normalize_contrast(image: Image.Image) -> Image.Image:
    rgb = flatten_to_rgb(image)
    arr = np.asarray(rgb, dtype=np.float32)
    if arr.size == 0:
        return image
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    lo, hi = np.percentile(luma, [1.0, 99.0])
    if hi - lo < 8:
        return image
    gain = 255.0 / (hi - lo)
    if not (1.02 <= gain <= 1.65):
        return image
    corrected = np.clip((arr - lo) * gain, 0, 255)
    return Image.fromarray(corrected.astype(np.uint8))


def prepare_processed(
    image: Image.Image,
    bbox_width_pt: float,
    target_min_dpi: int,
    native_width_px: int | None = None,
    native_height_px: int | None = None,
) -> tuple[Image.Image, int, int, bool]:
    """Render a figure to its effective DPI without conflating source-native DPI
    with rendered output DPI.

    * target_min_dpi  -- requested minimum effective DPI for this asset (e.g. 300
        for print output when source quality permits).
    * effective_dpi   -- actual rendered pixel width divided by the figure's physical
        placement width in inches.  This is what the QA gate validates.
    * native_effective_dpi -- effective DPI if we rendered at the image's original
        pixel dimensions (clamped between effective_dpi and target_min_dpi).  This
        is reported separately so we do not claim genuine additional source detail
        through upscaling.
    """
    trimmed, _ = trim_to_content(image)
    cleaned = normalize_contrast(trimmed)
    native_width = cleaned.width
    native_height = cleaned.height
    inches = max(0.01, bbox_width_pt / 72.0)
    native_effective_dpi = int(round(native_width / inches))
    if native_effective_dpi >= target_min_dpi:
        return cleaned, target_min_dpi, native_effective_dpi, False
    upscaled = True
    target_width = int(math.ceil(inches * target_min_dpi))
    if target_width < native_width:
        target_width = native_width
    target_height = max(1, int(round(native_height * (target_width / native_width))))
    final = cleaned.resize((target_width, target_height), Image.Resampling.LANCZOS)
    effective_dpi = int(round(final.width / inches))
    return final, effective_dpi, native_effective_dpi, upscaled


def save_png(image: Image.Image, path: Path, dpi: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rgb = flatten_to_rgb(image)
    rgb.save(path, format="PNG", optimize=False, compress_level=6, dpi=(dpi, dpi))


def gather_page_graphics(pdf_path: str, page_num: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    doc = open_source_pdf(pdf_path)
    page = doc[page_num]
    rasters: list[dict[str, Any]] = []
    drawings: list[dict[str, Any]] = []
    text_spans: list[dict[str, Any]] = []
    captions: list[dict[str, Any]] = []

    def _lbl(t: str) -> str:
        return re.sub(r"\s+", " ", t).strip()

    for b in page.get_text("dict")["blocks"]:
        if b.get("type") == 1:
            for img in b.get("images", []):
                bbox = (img["bbox"][0], img["bbox"][1], img["bbox"][2], img["bbox"][3])
                rasters.append({"bbox": bbox, "width": bbox[2] - bbox[0], "height": bbox[3] - bbox[1], "xref": img.get("xref", 0)})
        else:
            for line in b.get("lines", []):
                span_bboxes = []
                txt = ""
                for s in line.get("spans", []):
                    span_bboxes.append(s["bbox"])
                    txt += s["text"]
                if not span_bboxes:
                    continue
                y0 = min(sb[1] for sb in span_bboxes)
                y1 = max(sb[3] for sb in span_bboxes)
                x0 = min(sb[0] for sb in span_bboxes)
                x1 = max(sb[2] for sb in span_bboxes)
                text_spans.append({"bbox": (x0, y0, x1, y1), "text": txt})
                label = _lbl(txt)
                if re.search(r"\bFig(?:ure)?\s*\d", label, re.I) and 4 <= len(label) <= 60:
                    captions.append({"bbox": (x0, y0, x1, y1), "caption_label": label, "text": txt})

    d = page.get_drawings()
    for item in d:
        rect = item.get("rect", None)
        if rect is None:
            continue
        bbox = (rect.x0, rect.y0, rect.x1, rect.y1)
        w = bbox[2] - bbox[0]
        h = bbox[3] - bbox[1]
        drawings.append({"bbox": bbox, "width": w, "height": h, "drawings": [item]})
    return rasters, drawings, text_spans, captions


def box_area(box: tuple[float, float, float, float]) -> float:
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def overlap_ratio(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    ao = box_area(a)
    if ao <= 0:
        return 0.0
    return (ix * iy) / ao


def horizontal_overlap_ratio(a, b) -> float:
    ox = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    aw = max(1.0, a[2] - a[0])
    return ox / aw


def axis_gap(a, b) -> tuple[float, float]:
    dx = max(0.0, max(a[0], b[0]) - min(a[2], b[2]))
    dy = max(0.0, max(a[1], b[1]) - min(a[3], b[3]))
    return dx, dy


def union(a, b) -> tuple[float, float, float, float]:
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


def intersection_area(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    return ix * iy


def classify_cluster(
    cluster: Any,
    caption: str,
    stats: dict[str, Any] | None,
    label_count: int,
    width_fraction: float,
    height_fraction: float,
    aspect: float,
    width: float,
    height: float,
) -> tuple[str, str]:
    if width <= 0 or height <= 0:
        return "ambiguous", "zero-geometry"

    if (
        0.60 <= width_fraction <= 0.85
        and 2.5 <= aspect <= 4.8
        and height_fraction <= 0.40
        and height >= 42
        and (cluster.has_raster or len(cluster.drawings) >= 3)
    ):
        return "ecg_waveform", "wide-strip-geometry"

    if cluster.has_raster and aspect < 0.30 and height_fraction >= 0.20 and height >= 60:
        return "clinical_photo", "narrow-vertical-raster"

    if (
        cluster.has_raster
        and stats is not None
        and stats["chroma_ratio"] <= 0.012
        and stats["gray_variance"] >= 60
        and stats["content_pixels"] >= 200
        and aspect < 2.5
    ):
        return "radiology", "grayscale-raster"

    if cluster.has_vector and label_count >= 2 and width_fraction >= 0.18:
        if any(token in caption for token in ("algorithm", "pathway", "diagram", "flow", "scheme", "mechanism")):
            return "diagram_algo", "vector-labels-caption"
        if cluster.has_raster:
            return "diagram_algo", "mixed-vector-raster-labels"
        if re.search(r"\b(step|yes|no|start|stop|class|phase|receptor|pathway)\b", " ".join(item["text"] for item in cluster.labels).lower()):
            return "diagram_algo", "vector-labels-text"
        return "diagram_algo", "vector-labels"

    if (
        cluster.has_raster
        and stats is not None
        and stats["chroma_ratio"] > 0.02
        and stats["gray_variance"] >= 150
        and 0.18 <= width_fraction <= 0.98
        and 0.35 <= aspect <= 2.8
    ):
        return "clinical_photo", "colour-raster"

    reasons = []
    if cluster.has_raster:
        reasons.append(f"raster:{stats['chroma_ratio']:.3f}/{stats['gray_variance']:.0f}")
    else:
        reasons.append("no-raster")
    reasons.append(f"wf={width_fraction:.2f};ar={aspect:.2f};labels={label_count}")
    return "ambiguous", ";".join(reasons)


def assign_captions(
    cluster_list: list[Any],
    captions: list[dict[str, Any]],
    page: pymupdf.Page,
) -> None:
    for cluster in cluster_list:
        best: tuple[float, dict[str, Any]] | None = None
        for caption in captions:
            gap_above = cluster.bbox[1] - caption["bbox"][3]
            gap_below = caption["bbox"][1] - cluster.bbox[3]
            gap = gap_above if abs(gap_above) <= abs(gap_below) else gap_below
            if gap < -35 or gap > 240:
                continue
            overlap = horizontal_overlap_ratio(cluster.bbox, caption["bbox"])
            caption_center = (caption["bbox"][0] + caption["bbox"][2]) / 2
            contains_center = caption["bbox"][0] - 12 <= (cluster.bbox[0] + cluster.bbox[2]) / 2 <= caption["bbox"][2] + 12
            if overlap < 0.15 and not contains_center:
                if abs(gap) > 50:
                    continue
            size_penalty = 0.0
            if cluster.bbox[2] - cluster.bbox[0] < 24 or cluster.bbox[3] - cluster.bbox[1] < 18:
                size_penalty = 50.0
            score = max(0.0, gap) - 80.0 * overlap - (5.0 if contains_center else 0.0) + size_penalty
            if best is None or score < best[0]:
                best = (score, caption)
        if best is not None:
            cluster.caption = best[1]

    merged: list[Any] = []
    for cluster in cluster_list:
        target = None
        if cluster.caption is not None and cluster.has_vector:
            for prior in merged:
                if prior.caption is not None and prior.caption["caption_label"] == cluster.caption["caption_label"] and prior.has_vector and not prior.has_raster and not cluster.has_raster:
                    dx, dy = axis_gap(prior.bbox, cluster.bbox)
                    if dx <= 42 and dy <= 42:
                        target = prior
                        break
        if target is None:
            merged.append(cluster)
        else:
            target.bbox = union(target.bbox, cluster.bbox)
            target.drawings.extend(cluster.drawings)
            target.rasters.extend(cluster.rasters)
            target.labels.extend(cluster.labels)
    cluster_list[:] = merged


def build_clusters(
    rasters: list[dict[str, Any]],
    drawings: list[dict[str, Any]],
    text_spans: list[dict[str, Any]],
    captions: list[dict[str, Any]],
    pdf_path: str,
) -> list[Any]:
    return []


def add_caption_fallbacks(
    cluster_list: list[Any],
    captions: list[dict[str, Any]],
    page: pymupdf.Page,
    rasters: list[dict[str, Any]],
    drawings: list[dict[str, Any]],
) -> list[Any]:
    return cluster_list


def build_plan_entries(
    clusters: list[Any],
    page: pymupdf.Page,
    options: Any,
) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for cluster in clusters:
        entry: dict[str, Any] = {}
        entries.append(entry)
    return entries
