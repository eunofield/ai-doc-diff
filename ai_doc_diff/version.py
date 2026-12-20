#!/usr/bin/env python3
"""Version helpers for ai-doc-diff (stdlib only)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import List, Tuple, Union

REPO_ROOT = Path(__file__).resolve().parent.parent
FALLBACK_VERSION = "1.1.0"

_SEMVER_STRICT_RE = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$")
_SEMVER_LOOSE_RE = re.compile(r"^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$")


def is_valid_semver(ver: str) -> bool:
    """Return True strictly for valid SemVer strings (e.g. '1.1.0', 'v1.2.0-rc1')."""
    return bool(_SEMVER_STRICT_RE.match(str(ver or "").strip()))


def get_app_version() -> str:
    """Read single-source-of-truth VERSION file at repo root, with safe fallback."""
    vfile = REPO_ROOT / "VERSION"
    try:
        raw = vfile.read_text(encoding="utf-8").strip().lstrip("vV")
        if raw and is_valid_semver(raw):
            return raw
    except OSError:
        pass
    return FALLBACK_VERSION


__version__ = get_app_version()


def _prerelease_key(pre: str) -> Tuple[Tuple[int, Union[int, str]], ...]:
    if not pre:
        return ()
    parts: List[Tuple[int, Union[int, str]]] = []
    for ident in pre.split("."):
        if ident.isdigit():
            parts.append((0, int(ident)))
        else:
            parts.append((1, ident))
    return tuple(parts)


def parse_semver(ver: str) -> Tuple[int, int, int, int, Tuple[Tuple[int, Union[int, str]], ...]]:
    """Parse SemVer string into a comparable tuple supporting prereleases (1.0.0 > 1.0.0-rc1)."""
    m = _SEMVER_LOOSE_RE.match(str(ver or "").strip())
    if not m:
        return (0, 0, 0, 0, ())
    major = int(m.group(1) or 0)
    minor = int(m.group(2) or 0)
    patch = int(m.group(3) or 0)
    pre = m.group(4) or ""
    if pre:
        return (major, minor, patch, 0, _prerelease_key(pre))
    return (major, minor, patch, 1, ())


def is_newer_version(latest: str, current: str) -> bool:
    return parse_semver(latest) > parse_semver(current)
