#!/usr/bin/env python3
"""Anonymous, privacy-first feedback drafting and explicit submission (stdlib only)."""

from __future__ import annotations

import hashlib
import json
import os
import platform
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .version import __version__

DEFAULT_FEEDBACK_ENDPOINT = "https://feedback.eunofield.com/api/v1/submit"
FEEDBACK_WEB_URL = "https://feedback.eunofield.com/submit?project=ai-doc-diff"
FEEDBACK_PROJECT_SLUG = "ai-doc-diff"
MAX_FEEDBACK_BYTES = 6144
VALID_FEEDBACK_CATEGORIES = ("bug", "layout", "parser", "template", "ux", "feature")
ALLOWED_DOC_FORMATS = {
    "auto",
    "md",
    "qmd",
    "rmd",
    "mdx",
    "tex",
    "ltx",
    "txt",
    "docx",
    "doc",
    "odt",
    "rtf",
    "html",
    "htm",
    "xhtml",
    "epub",
    "rst",
    "adoc",
    "org",
    "pdf",
    "cross-format",
}

_FIELD_LIMITS = {
    "title": 160,
    "summary": 2000,
    "repro": 2000,
    "expected": 1000,
}

# Hard-block patterns (never echo raw matched values in diagnostics).
_PII_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("private_key", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("api_key_sk", re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b")),
    ("github_token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b")),
    ("github_pat", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("google_api_key", re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")),
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("slack_token", re.compile(r"\bxox[baprs]-[0-9A-Za-z-]{10,}\b")),
    ("bearer_token", re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b", re.IGNORECASE)),
    ("jwt_token", re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")),
    ("file_url", re.compile(r"file://[^\s\"'<>)\]]+", re.IGNORECASE)),
    ("macos_path", re.compile(r"/Users/[^\s/\"'<>)\]]+")),
    ("linux_path", re.compile(r"/home/[^\s/\"'<>)\]]+")),
    ("windows_path", re.compile(r"[A-Za-z]:\\Users\\[^\s\\\"'<>)\]]+", re.IGNORECASE)),
    ("unc_path", re.compile(r"\\\\[A-Za-z0-9._-]+\\[A-Za-z0-9._$-]+")),
    ("email", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("cn_phone", re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")),
    (
        "private_ipv4",
        re.compile(
            r"\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b"
        ),
    ),
)

_PII_LABELS = {
    "private_key": "私钥内容",
    "api_key_sk": "疑似 API Key (sk-...)",
    "github_token": "疑似 GitHub Token",
    "github_pat": "疑似 GitHub PAT",
    "google_api_key": "疑似 Google API Key",
    "aws_access_key": "疑似 AWS Access Key",
    "slack_token": "疑似 Slack Token",
    "bearer_token": "Bearer 令牌",
    "jwt_token": "JWT 令牌",
    "file_url": "file:// 本机链接",
    "macos_path": "macOS 用户路径 (/Users/...)",
    "linux_path": "Linux 用户路径 (/home/...)",
    "windows_path": "Windows 用户路径 (C:\\Users\\...)",
    "unc_path": "网络共享路径 (\\\\host\\share)",
    "email": "邮箱地址",
    "cn_phone": "中国大陆手机号",
    "private_ipv4": "内网 IP 地址",
}


def is_feedback_disabled(cli_flag: bool = False) -> bool:
    """Return True if feedback network submission is disabled via flag or env var."""
    if cli_flag:
        return True
    for key in ("AI_DOC_DIFF_NO_FEEDBACK", "NO_FEEDBACK"):
        val = os.environ.get(key, "").strip().lower()
        if val in {"1", "true", "yes", "on"}:
            return True
    return False


def resolve_feedback_endpoint(override: Optional[str] = None) -> str:
    """Resolve and validate feedback endpoint (HTTPS required except localhost)."""
    raw = (override or os.environ.get("AI_DOC_DIFF_FEEDBACK_URL") or DEFAULT_FEEDBACK_ENDPOINT).strip()
    parsed = urllib.parse.urlparse(raw)
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").lower()
    if scheme == "https" and host:
        return raw
    if scheme == "http" and host in {"127.0.0.1", "localhost"}:
        return raw
    raise ValueError("反馈端点必须使用 https://（仅本地调试允许 http://127.0.0.1 或 http://localhost）")


def collect_safe_env(doc_format: str = "") -> Dict[str, str]:
    """Collect strictly non-identifying OS, Python version, and optional doc format."""
    sys_name = platform.system()
    os_label = sys_name or "unknown"
    if sys_name == "Darwin":
        mac_ver = platform.mac_ver()[0]
        major = mac_ver.split(".")[0] if mac_ver else ""
        os_label = f"macOS {major}" if major else "macOS"
    elif sys_name == "Windows":
        rel = platform.release()
        os_label = f"Windows {rel}" if rel else "Windows"
    elif sys_name == "Linux":
        os_label = "Linux"

    env: Dict[str, str] = {
        "os": os_label[:64],
        "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "client": "ai-doc-diff-cli",
    }
    fmt = (doc_format or "").strip().lower().lstrip(".")
    if fmt in ALLOWED_DOC_FORMATS:
        env["doc_format"] = fmt
    return env


def scan_feedback_pii(payload: Dict[str, object]) -> List[str]:
    """Scan user-supplied text fields for paths, emails, phones, private IPs, and secrets."""
    hits: List[str] = []
    seen = set()
    for field in ("title", "summary", "repro", "expected"):
        raw = str(payload.get(field, "") or "")
        if not raw:
            continue
        for rule_id, pattern in _PII_PATTERNS:
            if pattern.search(raw):
                key = (field, rule_id)
                if key not in seen:
                    seen.add(key)
                    label = _PII_LABELS.get(rule_id, rule_id)
                    hits.append(f"字段 `{field}` 命中 {label}")
    return hits


def compute_confirm_hash(payload: Dict[str, object]) -> str:
    """Compute a deterministic 12-char SHA-256 confirmation hash for canonical payload JSON."""
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()[:12]


def _payload_utf8_bytes(payload: Dict[str, object]) -> int:
    return len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def build_feedback_payload(
    *,
    category: str,
    title: str,
    summary: str,
    repro: str = "",
    expected: str = "",
    doc_format: str = "",
    version: str = __version__,
    env_override: Optional[Dict[str, str]] = None,
) -> Tuple[Dict[str, object], List[str], str]:
    """Validate and build a whitelisted, PII-checked feedback payload plus confirm hash.

    Returns (payload, issues, confirm_hash). If `issues` is non-empty, callers must NOT submit.
    """
    issues: List[str] = []
    cat = (category or "").strip().lower()
    if cat not in VALID_FEEDBACK_CATEGORIES:
        issues.append(f"无效分类 `{category}`，可选值：{', '.join(VALID_FEEDBACK_CATEGORIES)}")

    clean_title = " ".join((title or "").strip().split())
    clean_summary = (summary or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    clean_repro = (repro or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    clean_expected = (expected or "").replace("\r\n", "\n").replace("\r", "\n").strip()

    if not clean_title:
        issues.append("缺少必填字段 `title`（简短标题）")
    elif len(clean_title) > _FIELD_LIMITS["title"]:
        issues.append(f"字段 `title` 超过 {_FIELD_LIMITS['title']} 字符")

    if not clean_summary:
        issues.append("缺少必填字段 `summary`（脱敏后的问题描述）")
    elif len(clean_summary) > _FIELD_LIMITS["summary"]:
        issues.append(f"字段 `summary` 超过 {_FIELD_LIMITS['summary']} 字符")

    if len(clean_repro) > _FIELD_LIMITS["repro"]:
        issues.append(f"字段 `repro` 超过 {_FIELD_LIMITS['repro']} 字符")
    if len(clean_expected) > _FIELD_LIMITS["expected"]:
        issues.append(f"字段 `expected` 超过 {_FIELD_LIMITS['expected']} 字符")

    safe_env = collect_safe_env(doc_format)
    if env_override:
        filtered: Dict[str, str] = {}
        for k in ("os", "python_version", "doc_format", "client"):
            v = str(env_override.get(k, "") or "").strip()
            if v:
                filtered[k] = v[:64]
        safe_env = filtered or safe_env

    payload: Dict[str, object] = {
        "project": FEEDBACK_PROJECT_SLUG,
        "category": cat,
        "source": "cli",
        "version": str(version or __version__).strip().lstrip("vV")[:32],
        "env": safe_env,
        "title": clean_title,
        "summary": clean_summary,
        "repro": clean_repro,
        "expected": clean_expected,
    }

    issues.extend(scan_feedback_pii(payload))

    size_bytes = _payload_utf8_bytes(payload)
    if size_bytes > MAX_FEEDBACK_BYTES:
        issues.append(f"反馈 JSON 大小为 {size_bytes} 字节（UTF-8），超过上限 {MAX_FEEDBACK_BYTES} 字节，请精简后再试")

    confirm_hash = compute_confirm_hash(payload)
    return payload, issues, confirm_hash


def load_feedback_draft(path: Path) -> Tuple[Dict[str, object], List[str], str]:
    """Load and re-validate a saved draft JSON file (supports raw payload or wrapped draft object)."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("反馈草稿文件必须是 JSON 对象")
    inner = raw.get("payload") if isinstance(raw.get("payload"), dict) else raw
    env_raw = inner.get("env") if isinstance(inner.get("env"), dict) else {}
    return build_feedback_payload(
        category=str(inner.get("category", "")),
        title=str(inner.get("title", "")),
        summary=str(inner.get("summary", "")),
        repro=str(inner.get("repro", "")),
        expected=str(inner.get("expected", "")),
        doc_format=str(env_raw.get("doc_format", "")),
        version=str(inner.get("version", __version__)),
        env_override={str(k): str(v) for k, v in env_raw.items()},
    )


def format_feedback_preview(payload: Dict[str, object], confirm_hash: str, endpoint: str) -> str:
    """Render full human-reviewable preview before any network submission."""
    pretty = json.dumps(payload, ensure_ascii=False, indent=2)
    size_bytes = _payload_utf8_bytes(payload)
    return (
        "=== 匿名反馈脱敏草稿预览（尚未联网发送） ===\n"
        f"目标端点：{endpoint}\n"
        f"确认哈希：{confirm_hash}\n"
        f"载荷大小：{size_bytes} / {MAX_FEEDBACK_BYTES} 字节 (UTF-8)\n"
        "隐私说明：已剔除文稿原文、真实文件名、本机路径、用户名、主机名、邮箱与密钥。\n"
        "----------------------------------------\n"
        f"{pretty}\n"
        "----------------------------------------\n"
        "确认无误并征得用户明确同意后，可执行提交：\n"
        f"  --feedback-submit --feedback-file <draft.json> --feedback-confirm {confirm_hash}\n"
        f"（如不便通过命令行提交，也可访问：{FEEDBACK_WEB_URL}）"
    )


def submit_feedback(
    payload: Dict[str, object],
    *,
    confirm_hash: str,
    endpoint: Optional[str] = None,
    timeout: float = 6.0,
    disabled: bool = False,
) -> Dict[str, object]:
    """Validate confirmation hash, PII checks, and size limit, then POST with graceful offline fallback."""
    draft_json = json.dumps(payload, ensure_ascii=False, indent=2)
    issues = scan_feedback_pii(payload)
    size_bytes = _payload_utf8_bytes(payload)
    if size_bytes > MAX_FEEDBACK_BYTES:
        issues.append(f"反馈 JSON 大小为 {size_bytes} 字节（UTF-8），超过上限 {MAX_FEEDBACK_BYTES} 字节")
    if issues:
        return {
            "ok": False,
            "blocked": True,
            "offline_fallback": False,
            "issues": issues,
            "error": "脱敏校验未通过，已阻止联网发送",
        }

    expected_hash = compute_confirm_hash(payload)
    supplied_hash = (confirm_hash or "").strip().lower()
    if not supplied_hash or supplied_hash != expected_hash:
        return {
            "ok": False,
            "blocked": True,
            "offline_fallback": False,
            "error": "缺少或确认哈希不匹配：请先运行 --feedback-draft 向用户完整展示预览并取得确认哈希",
            "expected_confirm_hash": expected_hash,
        }

    if is_feedback_disabled(disabled):
        return {
            "ok": False,
            "offline_fallback": True,
            "error": "反馈上传已通过 --no-feedback 或环境变量禁用，已保留本地脱敏草稿。",
            "draft_json": draft_json,
            "web_url": FEEDBACK_WEB_URL,
        }

    try:
        target_url = resolve_feedback_endpoint(endpoint)
    except ValueError as exc:
        return {
            "ok": False,
            "blocked": True,
            "offline_fallback": False,
            "error": str(exc),
        }

    body_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    req = urllib.request.Request(
        target_url,
        data=body_bytes,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "application/json",
            "User-Agent": f"ai-doc-diff/{__version__}",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw_text = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw_text) if raw_text else {}
            if isinstance(data, dict) and data.get("ok"):
                return {
                    "ok": True,
                    "id": str(data.get("id", "")),
                    "deduplicated": bool(data.get("deduplicated", False)),
                    "sanitized": bool(data.get("sanitized", False)),
                    "endpoint": target_url,
                }
            return {
                "ok": False,
                "offline_fallback": True,
                "error": str(data.get("error", "服务端返回非成功响应")) if isinstance(data, dict) else "服务端返回格式异常",
                "draft_json": draft_json,
                "web_url": FEEDBACK_WEB_URL,
            }
    except urllib.error.HTTPError as exc:
        err_body = ""
        try:
            err_body = exc.read().decode("utf-8", errors="replace")
            parsed_err = json.loads(err_body)
            msg = str(parsed_err.get("error", f"HTTP {exc.code}")) if isinstance(parsed_err, dict) else f"HTTP {exc.code}"
        except Exception:
            msg = f"HTTP {exc.code}"
        return {
            "ok": False,
            "offline_fallback": True,
            "status": exc.code,
            "error": f"提交失败（HTTP {exc.code}）：{msg}",
            "draft_json": draft_json,
            "web_url": FEEDBACK_WEB_URL,
        }
    except Exception as exc:
        return {
            "ok": False,
            "offline_fallback": True,
            "error": f"网络不可用或请求超时（{exc}），已回退为本地脱敏草稿。",
            "draft_json": draft_json,
            "web_url": FEEDBACK_WEB_URL,
        }
