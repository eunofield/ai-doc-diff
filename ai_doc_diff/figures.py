#!/usr/bin/env python3
"""Visual figure & image rendering with safe path confinement and stdlib PDF-to-PNG fallback."""

from __future__ import annotations

import base64
import hashlib
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Callable, Dict, List, Optional

_FIG_RENDER_CTX: Dict[str, object] = {
    "enabled": True,
    "preamble": "",
    "base_dir": None,
    "repo_root": None,
    "xelatex_bin": None,
    "cache": {},
    "allow_external_images": False,
    "warned_paths": set(),
    "warned_no_rasterizer": False,
    "rasterizer_available": None,
}

_FIG_DISK_CACHE_DIR = Path.home() / ".cache" / "ai-doc-diff" / "fig_cache"
_MAX_IMAGE_BYTES = 15 * 1024 * 1024


def _find_tool_bin(
    name: str,
    extra_dirs: tuple = ("/opt/homebrew/bin", "/usr/local/bin", "/Library/TeX/texbin", "/usr/bin"),
) -> Optional[str]:
    found = shutil.which(name)
    if found:
        return found
    for d in extra_dirs:
        cand = Path(d) / name
        if cand.is_file():
            return str(cand)
    return None


def _find_xelatex_bin() -> Optional[str]:
    return _find_tool_bin(
        "xelatex",
        ("/Library/TeX/texbin", "/usr/local/texlive/bin", "/opt/homebrew/bin", "/usr/local/bin"),
    )


def _has_pdf_rasterizer() -> bool:
    if _find_tool_bin("pdftoppm") or _find_tool_bin("gs") or _find_tool_bin("sips"):
        return True
    try:
        import pypdfium2  # noqa: F401
        return True
    except Exception:
        return False


def _extract_tex_preamble(tex_text: str) -> str:
    m = re.search(r"\\begin\{document\}", tex_text)
    if not m:
        return ""
    pre = tex_text[: m.start()]
    pre = re.sub(r"\\(?:title|author|date)\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}", "", pre)
    return pre.strip()


def _init_fig_render_ctx(
    enabled: bool,
    fmt: str,
    tex_text: str,
    base_dir: Optional[Path],
    allow_external_images: bool = False,
    repo_root: Optional[Path] = None,
) -> None:
    _FIG_RENDER_CTX["enabled"] = bool(enabled)
    _FIG_RENDER_CTX["preamble"] = _extract_tex_preamble(tex_text) if (enabled and fmt == "tex") else ""
    _FIG_RENDER_CTX["base_dir"] = base_dir.resolve() if isinstance(base_dir, Path) else None
    _FIG_RENDER_CTX["repo_root"] = repo_root.resolve() if isinstance(repo_root, Path) else None
    _FIG_RENDER_CTX["xelatex_bin"] = _find_xelatex_bin() if (enabled and fmt == "tex") else None
    _FIG_RENDER_CTX["cache"] = {}
    _FIG_RENDER_CTX["allow_external_images"] = bool(allow_external_images)
    _FIG_RENDER_CTX["warned_paths"] = set()
    _FIG_RENDER_CTX["warned_no_rasterizer"] = False
    _FIG_RENDER_CTX["rasterizer_available"] = None


def _crop_pil_white_margins(pil_img, pad: int = 16):
    from PIL import Image, ImageChops
    if pil_img.mode in ("RGBA", "LA") or (pil_img.mode == "P" and "transparency" in pil_img.info):
        rgba = pil_img.convert("RGBA")
        white = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        rgb = Image.alpha_composite(white, rgba).convert("RGB")
    else:
        rgb = pil_img.convert("RGB")
    bg = Image.new("RGB", rgb.size, (255, 255, 255))
    diff = ImageChops.difference(rgb, bg)
    bbox = diff.getbbox()
    if not bbox:
        return rgb
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(rgb.width, bbox[2] + pad)
    bottom = min(rgb.height, bbox[3] + pad)
    return rgb.crop((left, top, right, bottom))


def _maybe_crop_png_bytes(png_bytes: bytes, pad: int = 16) -> bytes:
    """Apply white-margin cropping if Pillow is installed; otherwise return raw PNG bytes."""
    try:
        from PIL import Image
        with Image.open(io.BytesIO(png_bytes)) as im:
            cropped = _crop_pil_white_margins(im, pad=pad)
            buf = io.BytesIO()
            cropped.save(buf, format="PNG", optimize=True)
            return buf.getvalue()
    except Exception:
        return png_bytes


def _pdf_first_page_to_png_bytes(pdf_path: Path, scale: float = 2.0) -> Optional[bytes]:
    """Rasterize page 1 of a PDF using pdftoppm -> gs -> optional pypdfium2 -> macOS sips."""
    dpi = max(72, int(round(72 * scale)))
    raw_png: Optional[bytes] = None

    with tempfile.TemporaryDirectory(prefix="aidocdiff_pdf_") as td:
        td_path = Path(td)

        # 1. pdftoppm (poppler)
        pdftoppm = _find_tool_bin("pdftoppm")
        if pdftoppm:
            out_prefix = td_path / "page"
            try:
                proc = subprocess.run(
                    [pdftoppm, "-png", "-r", str(dpi), "-f", "1", "-l", "1", "-singlefile", str(pdf_path), str(out_prefix)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=20,
                )
                out_png = td_path / "page.png"
                if proc.returncode == 0 and out_png.is_file() and out_png.stat().st_size > 0:
                    raw_png = out_png.read_bytes()
            except Exception:
                raw_png = None

        # 2. Ghostscript (gs)
        if raw_png is None:
            gs = _find_tool_bin("gs")
            if gs:
                out_png = td_path / "gs_page.png"
                try:
                    proc = subprocess.run(
                        [
                            gs, "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE",
                            "-sDEVICE=png16m", f"-r{dpi}",
                            "-dFirstPage=1", "-dLastPage=1",
                            f"-sOutputFile={out_png}", str(pdf_path),
                        ],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=20,
                    )
                    if proc.returncode == 0 and out_png.is_file() and out_png.stat().st_size > 0:
                        raw_png = out_png.read_bytes()
                except Exception:
                    raw_png = None

        # 3. Optional pypdfium2 (clean white canvas, respects scale; preferred over macOS sips)
        if raw_png is None:
            try:
                import pypdfium2
                doc = pypdfium2.PdfDocument(str(pdf_path))
                if len(doc) > 0:
                    pil_img = doc[0].render(scale=scale).to_pil()
                    cropped = _crop_pil_white_margins(pil_img, pad=16)
                    buf = io.BytesIO()
                    cropped.save(buf, format="PNG", optimize=True)
                    return buf.getvalue()
            except Exception:
                pass

        # 4. macOS sips (last resort; note sips may rasterize transparent PDF canvas dark)
        if raw_png is None:
            sips = _find_tool_bin("sips")
            if sips:
                out_png = td_path / "sips_page.png"
                try:
                    proc = subprocess.run(
                        [sips, "-s", "format", "png", str(pdf_path), "--out", str(out_png)],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=20,
                    )
                    if proc.returncode == 0 and out_png.is_file() and out_png.stat().st_size > 0:
                        raw_png = out_png.read_bytes()
                except Exception:
                    raw_png = None

    if raw_png is None:
        if not _FIG_RENDER_CTX.get("warned_no_rasterizer"):
            _FIG_RENDER_CTX["warned_no_rasterizer"] = True
            print(
                "[figures] 提示：未检测到可用 PDF 转图工具（pdftoppm / gs / pypdfium2 / sips），已跳过 PDF/矢量图渲染。",
                file=sys.stderr,
            )
        return None
    return _maybe_crop_png_bytes(raw_png, pad=16)


def _strip_tex_caption_and_label(
    env_body: str,
    replace_cmd_balanced: Callable[..., str],
) -> str:
    r"""Remove outer \begin{figure/table}...\end{...}, \caption{...}, \label{...} for standalone rendering."""
    s = re.sub(r"^\s*\\begin\{(?:figure|table)\*?\}(?:\[[^\]]*\])?", "", env_body.strip())
    s = re.sub(r"\\end\{(?:figure|table)\*?\}\s*$", "", s)
    s = replace_cmd_balanced(s, ("caption", "captionof"), lambda _c, _o, _inner: "")
    s = re.sub(r"\\label\{[^}]+\}", "", s)
    return s.strip()


def _ensure_private_cache_dir() -> Optional[Path]:
    try:
        _FIG_DISK_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(_FIG_DISK_CACHE_DIR, 0o700)
        except OSError:
            pass
        return _FIG_DISK_CACHE_DIR
    except Exception:
        return None


def _compile_tex_graphic_to_data_uri(
    env_body: str,
    replace_cmd_balanced: Callable[..., str],
) -> Optional[str]:
    if not _FIG_RENDER_CTX.get("enabled"):
        return None
    xelatex_bin = _FIG_RENDER_CTX.get("xelatex_bin")
    preamble = str(_FIG_RENDER_CTX.get("preamble") or "")
    if not xelatex_bin or not preamble:
        return None
    graphic_code = _strip_tex_caption_and_label(env_body, replace_cmd_balanced)
    if not graphic_code:
        return None

    key = hashlib.sha256((preamble + "\n---\n" + graphic_code).encode("utf-8")).hexdigest()[:24]
    mem_cache: Dict[str, Optional[str]] = _FIG_RENDER_CTX["cache"]  # type: ignore[assignment]
    if key in mem_cache:
        return mem_cache[key]

    cache_dir = _ensure_private_cache_dir()
    disk_png = (cache_dir / f"tex_{key}.png") if cache_dir else None
    if disk_png and disk_png.is_file() and not disk_png.is_symlink() and disk_png.stat().st_size > 100:
        b64 = base64.b64encode(disk_png.read_bytes()).decode("ascii")
        uri = f"data:image/png;base64,{b64}"
        mem_cache[key] = uri
        return uri

    # Check PDF rasterizer availability BEFORE spending up to 30s running xelatex
    avail = _FIG_RENDER_CTX.get("rasterizer_available")
    if avail is None:
        avail = _has_pdf_rasterizer()
        _FIG_RENDER_CTX["rasterizer_available"] = avail
    if not avail:
        if not _FIG_RENDER_CTX.get("warned_no_rasterizer"):
            _FIG_RENDER_CTX["warned_no_rasterizer"] = True
            print(
                "[figures] 提示：未检测到 pdftoppm / gs / sips / pypdfium2，已跳过 xelatex 矢量图编译（避免耗时无效编译）。",
                file=sys.stderr,
            )
        mem_cache[key] = None
        return None

    tex_doc = (
        preamble
        + "\n\\pagestyle{empty}\n"
        + "\\begin{document}\n"
        + "\\thispagestyle{empty}\n"
        + "\\noindent\\begin{minipage}{\\textwidth}\n"
        + graphic_code
        + "\n\\end{minipage}\n"
        + "\\end{document}\n"
    )
    try:
        with tempfile.TemporaryDirectory(prefix="aidocdiff_fig_") as td:
            td_path = Path(td)
            tex_file = td_path / "fig.tex"
            tex_file.write_text(tex_doc, encoding="utf-8")
            run_env = os.environ.copy()
            tex_bin_dir = str(Path(str(xelatex_bin)).parent)
            run_env["PATH"] = tex_bin_dir + os.pathsep + run_env.get("PATH", "")
            run_env["openin_any"] = "p"
            run_env["openout_any"] = "p"
            proc = subprocess.run(
                [
                    str(xelatex_bin),
                    "-no-shell-escape",
                    "-interaction=nonstopmode",
                    "-halt-on-error",
                    "fig.tex",
                ],
                cwd=td_path,
                env=run_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=30,
            )
            pdf_file = td_path / "fig.pdf"
            if proc.returncode != 0 or not pdf_file.is_file():
                mem_cache[key] = None
                return None
            png_bytes = _pdf_first_page_to_png_bytes(pdf_file, scale=2.0)
            if not png_bytes:
                mem_cache[key] = None
                return None
            if disk_png:
                try:
                    if not disk_png.is_symlink():
                        disk_png.write_bytes(png_bytes)
                        try:
                            os.chmod(disk_png, 0o600)
                        except OSError:
                            pass
                except Exception:
                    pass
            uri = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
            mem_cache[key] = uri
            return uri
    except Exception:
        mem_cache[key] = None
        return None


def _is_within_base_dir(target: Path, base_dir: Path) -> bool:
    try:
        resolved_target = target.resolve()
        resolved_base = base_dir.resolve()
        resolved_target.relative_to(resolved_base)
        return True
    except ValueError:
        return False


def _embed_image_file_to_data_uri(raw_path: str) -> Optional[str]:
    if not _FIG_RENDER_CTX.get("enabled"):
        return None
    cleaned = raw_path.strip().strip('"').strip("'")
    if not cleaned or cleaned.startswith(("http://", "https://", "data:")):
        return None
    base_dir = _FIG_RENDER_CTX.get("base_dir")
    allow_external = bool(_FIG_RENDER_CTX.get("allow_external_images"))
    warned: set = _FIG_RENDER_CTX.setdefault("warned_paths", set())  # type: ignore[assignment]

    candidates: List[Path] = []
    p = Path(cleaned)
    if p.is_absolute():
        if not allow_external:
            if cleaned not in warned:
                warned.add(cleaned)
                print(
                    f"[security] 已阻止内嵌文稿目录外的绝对路径图片：{cleaned}（如需允许请显式传 --allow-external-images）",
                    file=sys.stderr,
                )
            return None
        candidates.append(p)
    elif isinstance(base_dir, Path):
        candidates.append(base_dir / p)
    expanded: List[Path] = []
    for c in candidates:
        expanded.append(c)
        if not c.suffix:
            for ext in (".png", ".svg", ".jpg", ".jpeg", ".webp", ".pdf"):
                expanded.append(c.with_suffix(ext))
    target = next((c for c in expanded if c.is_file()), None)
    if not target:
        return None

    repo_root = _FIG_RENDER_CTX.get("repo_root")
    confinement_root = repo_root if isinstance(repo_root, Path) else base_dir
    if not allow_external and isinstance(confinement_root, Path) and not _is_within_base_dir(target, confinement_root):
        if cleaned not in warned:
            warned.add(cleaned)
            print(
                f"[security] 已阻止内嵌越界相对路径图片：{cleaned}（如需允许请显式传 --allow-external-images）",
                file=sys.stderr,
            )
        return None

    try:
        if target.stat().st_size > _MAX_IMAGE_BYTES:
            if cleaned not in warned:
                warned.add(cleaned)
                print(f"[figures] 图片超过 15 MB 上限，已跳过内嵌：{cleaned}", file=sys.stderr)
            return None
    except OSError:
        return None

    ext = target.suffix.lower()
    mime_map = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
    }
    try:
        if ext in mime_map:
            b64 = base64.b64encode(target.read_bytes()).decode("ascii")
            return f"data:{mime_map[ext]};base64,{b64}"
        if ext == ".pdf":
            png_bytes = _pdf_first_page_to_png_bytes(target, scale=2.0)
            if png_bytes:
                return "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
    except Exception:
        return None
    return None


def _decode_data_uri_to_rgb_pil(data_uri: str):
    """Decode a raster data:image/...;base64,... URI to a white-composited RGB PIL Image."""
    if not data_uri or not data_uri.startswith("data:image/"):
        return None
    header, _, b64_part = data_uri.partition(",")
    if not b64_part or ";base64" not in header or "svg" in header.lower():
        return None
    from PIL import Image
    raw = base64.b64decode(b64_part)
    with Image.open(io.BytesIO(raw)) as im:
        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            rgba = im.convert("RGBA")
            white = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            return Image.alpha_composite(white, rgba).convert("RGB")
        return im.convert("RGB")


def build_visual_diff_data_uri(old_uri: str, new_uri: str) -> Optional[str]:
    """Generate an amber-highlighted visual diff PNG data URI comparing two raster image data URIs.

    Unchanged areas are softly faded toward white for spatial context; changed regions receive a
    warm amber paper wash (via multiply so dark text stays sharp) framed by a crisp amber halo.
    Returns None if images are identical, non-raster (e.g. SVG), or Pillow is unavailable.
    """
    if not old_uri or not new_uri or old_uri == new_uri:
        return None
    try:
        from PIL import Image, ImageChops, ImageFilter

        old_im = _decode_data_uri_to_rgb_pil(old_uri)
        new_im = _decode_data_uri_to_rgb_pil(new_uri)
        if old_im is None or new_im is None:
            return None

        w = max(old_im.width, new_im.width)
        h = max(old_im.height, new_im.height)
        old_canvas = Image.new("RGB", (w, h), (255, 255, 255))
        new_canvas = Image.new("RGB", (w, h), (255, 255, 255))
        old_canvas.paste(old_im, ((w - old_im.width) // 2, 0))
        new_canvas.paste(new_im, ((w - new_im.width) // 2, 0))

        diff_l = ImageChops.difference(old_canvas, new_canvas).convert("L")
        raw_mask = diff_l.point(lambda p: 255 if p > 18 else 0)
        if not raw_mask.getbbox():
            return None

        # Smooth highlight region & crisp outer halo
        region_mask = raw_mask.filter(ImageFilter.MaxFilter(11))
        outer_mask = region_mask.filter(ImageFilter.MaxFilter(5))
        outline_mask = ImageChops.subtract(outer_mask, region_mask)

        # Fade unchanged background softly toward white; keep changed text crisp over warm amber wash
        white_bg = Image.new("RGB", (w, h), (255, 255, 255))
        faded = Image.blend(new_canvas, white_bg, 0.58)
        amber_paper = Image.new("RGB", (w, h), (255, 224, 128))
        highlighted = ImageChops.multiply(new_canvas, amber_paper)

        out = Image.composite(highlighted, faded, region_mask)
        halo_color = Image.new("RGB", (w, h), (217, 119, 6))
        halo_blend = Image.blend(out, halo_color, 0.82)
        out = Image.composite(halo_blend, out, outline_mask)

        buf = io.BytesIO()
        out.save(buf, format="PNG", optimize=True)
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return None
