/* === 01-bootstrap.js: Capture complete clean DOM snapshot FIRST, plus shared helpers === */
// Capture before any dynamic DOM mutation or MathJax typesetting; placed at bottom of <body> so all scripts are present.
window.__AI_DOC_DIFF_CLEAN_HTML__ = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;

const KEY = {{STORAGE_KEY_JSON}};

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cssEsc(val) {
  const s = String(val == null ? '' : val);
  if (window.CSS && typeof window.CSS.escape === 'function') {
    return window.CSS.escape(s);
  }
  return s.replace(/([^\w-])/g, '\\$1');
}

function safeJsonForHtmlScript(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function copyTextToClipboard(text) {
  const fallback = () => new Promise((resolve) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text || '');
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = !!document.execCommand('copy');
      ta.remove();
      resolve(ok);
    } catch (_) {
      resolve(false);
    }
  });
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(String(text || ''))
      .then(() => true)
      .catch(() => fallback());
  }
  return fallback();
}

function debounce(fn, waitMs) {
  let timer = null;
  return function () {
    const args = arguments;
    const ctx = this;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(ctx, args);
    }, waitMs);
  };
}
