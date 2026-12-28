/* === 02-layout-theme.js: Diff layout menu, source toggle, sections, theme, sidebar & read progress === */
const LAYOUT_PREF_KEY = 'ai_doc_diff_layout_v1';
const LAYOUT_LABELS = { unified: '对照：行内', split: '对照：分栏', stack: '对照：上下' };
const layoutWrap = document.getElementById('tb-layout-wrap');
const layoutToggleBtn = document.getElementById('btn-layout-toggle');
const layoutBtns = document.querySelectorAll('[data-layout]');
let currentLayoutMode = 'unified';
let splitMathTypeset = false;

function setBtnLbl(btn, text, caret) {
  if (!btn) return;
  const lbl = btn.querySelector('.tb-lbl');
  if (lbl) {
    lbl.textContent = text;
    const c = btn.querySelector('.tb-caret');
    if (c && caret !== undefined) c.textContent = caret;
  } else {
    btn.textContent = caret ? (text + ' ' + caret) : text;
  }
}

function setLayoutMenuOpen(open, restoreFocus) {
  if (!layoutWrap || !layoutToggleBtn) return;
  layoutWrap.classList.toggle('is-open', !!open);
  layoutToggleBtn.classList.toggle('active', !!open);
  layoutToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  setBtnLbl(layoutToggleBtn, LAYOUT_LABELS[currentLayoutMode] || '对照：行内', open ? '▴' : '▾');
  if (!open && restoreFocus) layoutToggleBtn.focus();
}

function applyLayout(layout) {
  const mode = (layout === 'split' || layout === 'stack') ? layout : 'unified';
  currentLayoutMode = mode;
  const usesSplitDom = mode === 'split' || mode === 'stack';
  document.body.classList.toggle('layout-unified', mode === 'unified');
  document.body.classList.toggle('layout-split', usesSplitDom);
  document.body.classList.toggle('layout-stack', mode === 'stack');
  layoutBtns.forEach(x => {
    const isCur = x.dataset.layout === mode;
    x.classList.toggle('active', isCur);
    x.setAttribute('aria-checked', isCur ? 'true' : 'false');
  });
  setLayoutMenuOpen(false, false);
  try { localStorage.setItem(LAYOUT_PREF_KEY, mode); } catch (_) {}
  if (usesSplitDom && !splitMathTypeset && window.MathJax && window.MathJax.typesetPromise) {
    splitMathTypeset = true;
    window.MathJax.typesetPromise()
      .then(() => { if (typeof window.__AI_DOC_DIFF_STAMP_MATH__ === 'function') window.__AI_DOC_DIFF_STAMP_MATH__(document.body); })
      .catch(() => {});
  }
}

if (layoutToggleBtn) {
  layoutToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setAboutMenuOpen(false, false);
    setLayoutMenuOpen(!(layoutWrap && layoutWrap.classList.contains('is-open')), false);
  });
}
const aboutWrap = document.getElementById('tb-about-wrap');
const aboutToggleBtn = document.getElementById('btn-about-toggle');
function setAboutMenuOpen(open, restoreFocus) {
  if (!aboutWrap || !aboutToggleBtn) return;
  aboutWrap.classList.toggle('is-open', !!open);
  aboutToggleBtn.classList.toggle('active', !!open);
  aboutToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (!open && restoreFocus) aboutToggleBtn.focus();
}
if (aboutToggleBtn) {
  aboutToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setLayoutMenuOpen(false, false);
    setAboutMenuOpen(!(aboutWrap && aboutWrap.classList.contains('is-open')), false);
  });
}
document.addEventListener('click', (e) => {
  if (layoutWrap && layoutWrap.classList.contains('is-open') && !e.target.closest('#tb-layout-wrap')) {
    setLayoutMenuOpen(false, false);
  }
  if (aboutWrap && aboutWrap.classList.contains('is-open') && !e.target.closest('#tb-about-wrap')) {
    setAboutMenuOpen(false, false);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && aboutWrap && aboutWrap.classList.contains('is-open')) {
    setAboutMenuOpen(false, true);
  }
});
layoutBtns.forEach(b => b.addEventListener('click', () => applyLayout(b.dataset.layout)));

const modeBtns = document.querySelectorAll('[data-mode]');
modeBtns.forEach(b => b.addEventListener('click', () => {
  modeBtns.forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  document.body.classList.toggle('show-full', b.dataset.mode === 'full');
}));

const SHOW_SOURCE_KEY = 'ai_doc_diff_show_source_v1';
const btnShowSource = document.getElementById('btn-show-source');
function applyShowSource(showSource) {
  document.body.classList.toggle('clean-read', !showSource);
  document.body.classList.add('show-math');
  if (btnShowSource) {
    btnShowSource.classList.toggle('active', !!showSource);
    btnShowSource.setAttribute('aria-pressed', showSource ? 'true' : 'false');
  }
  try { localStorage.setItem(SHOW_SOURCE_KEY, showSource ? '1' : '0'); } catch (_) {}
  if (window.MathJax && window.MathJax.typesetPromise) {
    window.MathJax.typesetPromise()
      .then(() => { if (typeof window.__AI_DOC_DIFF_STAMP_MATH__ === 'function') window.__AI_DOC_DIFF_STAMP_MATH__(document.body); })
      .catch(() => {});
  }
}
if (btnShowSource) {
  btnShowSource.addEventListener('click', () => applyShowSource(document.body.classList.contains('clean-read')));
  try {
    if (localStorage.getItem(SHOW_SOURCE_KEY) === '1') applyShowSource(true);
  } catch (_) {}
}

const btnExpandUnchanged = document.getElementById('btn-expand-unchanged');
if (btnExpandUnchanged) {
  let unchangedOpen = false;
  btnExpandUnchanged.addEventListener('click', () => {
    unchangedOpen = !unchangedOpen;
    document.body.classList.toggle('unchanged-expanded', unchangedOpen);
    document.querySelectorAll('details.mp-fold').forEach(d => { d.open = unchangedOpen; });
    btnExpandUnchanged.classList.toggle('active', unchangedOpen);
    btnExpandUnchanged.setAttribute('aria-pressed', unchangedOpen ? 'true' : 'false');
    setBtnLbl(btnExpandUnchanged, unchangedOpen ? '只看改动' : '显示全文');
    if (unchangedOpen && window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise()
        .then(() => { if (typeof window.__AI_DOC_DIFF_STAMP_MATH__ === 'function') window.__AI_DOC_DIFF_STAMP_MATH__(document.body); })
        .catch(() => {});
    }
  });
}

const btnToggleSections = document.getElementById('btn-toggle-sections');
function syncSectionsToggleBtn() {
  if (!btnToggleSections) return;
  const cards = Array.from(document.querySelectorAll('details.file-card'));
  const anyOpen = cards.some(d => d.open);
  btnToggleSections.textContent = anyOpen ? '全部收起' : '全部展开';
  btnToggleSections.setAttribute('data-tip', anyOpen ? '一键收起全文所有章节' : '一键展开全文所有章节');
  btnToggleSections.removeAttribute('title');
}
if (btnToggleSections) {
  btnToggleSections.addEventListener('click', () => {
    const cards = Array.from(document.querySelectorAll('details.file-card'));
    const targetOpen = !cards.some(d => d.open);
    cards.forEach(d => { d.open = targetOpen; });
    syncSectionsToggleBtn();
  });
  document.querySelectorAll('details.file-card').forEach(d => d.addEventListener('toggle', syncSectionsToggleBtn));
  syncSectionsToggleBtn();
}

const THEME_PREF_KEY = 'ai_doc_diff_theme_v1';
const btnTheme = document.getElementById('btn-theme');
function isEyecareThemeActive() {
  return document.documentElement.getAttribute('data-theme') === 'eyecare';
}
function syncThemeBtn() {
  if (!btnTheme) return;
  const eyecare = isEyecareThemeActive();
  setBtnLbl(btnTheme, '护眼');
  btnTheme.classList.toggle('active', eyecare);
  btnTheme.setAttribute('aria-pressed', eyecare ? 'true' : 'false');
  btnTheme.setAttribute('data-tip', eyecare ? '点击关闭护眼模式，恢复默认浅色背景' : '切换到暖纸护眼背景，降低长时间审稿刺眼感');
  btnTheme.setAttribute('aria-label', eyecare ? '关闭护眼模式' : '开启暖纸护眼模式');
  btnTheme.removeAttribute('title');
}
try {
  const savedTheme = localStorage.getItem(THEME_PREF_KEY);
  if (savedTheme === 'eyecare' || savedTheme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'eyecare');
  } else if (savedTheme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  }
} catch (_) {}
syncThemeBtn();
if (btnTheme) {
  btnTheme.addEventListener('click', () => {
    const next = isEyecareThemeActive() ? 'light' : 'eyecare';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(THEME_PREF_KEY, next); } catch (_) {}
    syncThemeBtn();
  });
}

const SIDEBAR_PREF_KEY = 'ai_doc_diff_sidebar_open_v1';
const btnSidebarToggle = document.getElementById('btn-sidebar');
const btnSidebarClose = document.getElementById('btn-sidebar-close');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
function isSidebarDockedViewport() {
  return window.innerWidth >= 1180;
}
function setSidebarOpen(open, skipSave) {
  const next = !!open;
  document.body.classList.toggle('sidebar-open', next);
  if (btnSidebarToggle) {
    btnSidebarToggle.classList.toggle('active', next);
    btnSidebarToggle.setAttribute('aria-expanded', next ? 'true' : 'false');
  }
  if (!skipSave) {
    try { localStorage.setItem(SIDEBAR_PREF_KEY, next ? '1' : '0'); } catch (_) {}
  }
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
}
if (btnSidebarToggle) {
  btnSidebarToggle.addEventListener('click', () => setSidebarOpen(!document.body.classList.contains('sidebar-open')));
}
if (btnSidebarClose) btnSidebarClose.addEventListener('click', () => setSidebarOpen(false));
if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
document.querySelectorAll('.nav-list a[href^="#"]').forEach(a => {
  a.addEventListener('click', () => {
    const target = document.getElementById((a.getAttribute('href') || '').slice(1));
    if (target && target.tagName === 'DETAILS') target.open = true;
    if (!isSidebarDockedViewport()) setSidebarOpen(false, true);
  });
});
try {
  if (isSidebarDockedViewport() && localStorage.getItem(SIDEBAR_PREF_KEY) === '1') {
    setSidebarOpen(true, true);
  }
} catch (_) {}

// Single layout restoration (localStorage fallback; rail-ui overrides only if explicitly saved)
try {
  const savedLayout = localStorage.getItem(LAYOUT_PREF_KEY);
  if (savedLayout === 'split' || savedLayout === 'stack' || savedLayout === 'unified') {
    applyLayout(savedLayout);
  }
} catch (_) {}

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; }
})();
const cbs = document.querySelectorAll('.viewed-cb');
const prog = document.getElementById('prog');
function updateProg() {
  if (!prog || !cbs.length) return;
  const done = [...cbs].filter(c => c.checked).length;
  prog.textContent = `${done} / ${cbs.length}`;
}
cbs.forEach(cb => {
  if (saved[cb.dataset.id]) cb.checked = true;
  cb.addEventListener('change', () => {
    saved[cb.dataset.id] = cb.checked;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) {}
    updateProg();
    window.dispatchEvent(new CustomEvent('ai-doc-diff:section-change', {
      detail: { id: cb.dataset.id, checked: cb.checked }
    }));
    if (cb.checked) {
      const card = cb.closest('details.file-card');
      if (card) card.open = false;
    }
  });
});
window.__AI_DOC_DIFF_UPDATE_PROG__ = updateProg;
updateProg();

// Share & Support modal (open, close, copy blurb, progressive-disclosure support tiers)
const shareSupportBackdrop = document.getElementById('share-support-backdrop');
const shareSupportClose = document.getElementById('share-support-close');
const shareBlurbText = document.getElementById('share-blurb-text');
const btnCopyShareBlurb = document.getElementById('btn-copy-share-blurb');
const ssAmountBtns = document.querySelectorAll('[data-ss-amount]');
const ssPayPanel = document.getElementById('ss-pay-panel');
const ssQrImg = document.getElementById('ss-qr-img');
const ssPayHint = document.getElementById('ss-pay-hint');
const ssAfdianBtn = document.getElementById('ss-afdian-btn');
let shareSupportOpener = null;
let ssSelectedAmount = null;

function selectSupportTier(amount) {
  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  let activeBtn = null;
  ssAmountBtns.forEach(btn => {
    const isMatch = !isEn && amount != null && Number(btn.getAttribute('data-ss-amount')) === amount;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    if (isMatch) activeBtn = btn;
  });
  ssSelectedAmount = activeBtn ? amount : null;
  if (!ssPayPanel) return;
  if (!activeBtn || isEn) {
    ssPayPanel.classList.remove('is-open');
    return;
  }
  if (ssQrImg) {
    const tierQr = activeBtn.getAttribute('data-ss-qr') || ssQrImg.getAttribute('data-fallback-src') || '';
    if (tierQr) ssQrImg.src = tierQr;
    ssQrImg.alt = `Eunofield · 晴旷之野 ¥${amount} 爱发电支持二维码`;
  }
  if (ssAfdianBtn) {
    const tierUrl = activeBtn.getAttribute('data-ss-url');
    if (tierUrl) ssAfdianBtn.href = tierUrl;
  }
  if (ssPayHint) {
    const lbl = activeBtn.getAttribute('data-ss-label') || '';
    ssPayHint.textContent = lbl
      ? `已选 ¥${amount}（${lbl} · 单次赞赏），推荐使用微信扫码支付（也支持支付宝）：`
      : `已选 ¥${amount}（单次赞赏），推荐使用微信扫码支付（也支持支付宝）：`;
  }
  ssPayPanel.classList.add('is-open');
}

ssAmountBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const n = Number(btn.getAttribute('data-ss-amount'));
    selectSupportTier(ssSelectedAmount === n ? null : n);
  });
});

const ssPaneAbout = document.getElementById('ss-pane-about');
const ssPaneShare = document.getElementById('ss-pane-share');
const ssPaneSupport = document.getElementById('ss-pane-support');
const ssModalTitle = document.getElementById('share-support-title');
const aboutAuditPromptText = document.getElementById('about-audit-prompt-text');
const btnCopyAuditPrompt = document.getElementById('btn-copy-audit-prompt');

function setShareSupportOpen(open, opener, mode) {
  if (!shareSupportBackdrop) return;
  if (open) {
    const targetMode = (mode === 'share' || mode === 'about') ? mode : 'support';
    const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
    if (ssPaneAbout) ssPaneAbout.style.display = targetMode === 'about' ? '' : 'none';
    if (ssPaneShare) ssPaneShare.style.display = targetMode === 'share' ? '' : 'none';
    if (ssPaneSupport) ssPaneSupport.style.display = targetMode === 'support' ? '' : 'none';
    if (ssModalTitle) {
      if (targetMode === 'about') {
        ssModalTitle.textContent = isEn ? 'About & Privacy' : '关于本工具与隐私安全';
      } else if (targetMode === 'share') {
        ssModalTitle.textContent = isEn ? 'Share this tool' : '推荐本工具';
      } else {
        ssModalTitle.textContent = isEn ? '♡ Support the author' : '♡ 支持作者';
      }
    }
    shareSupportOpener = opener || document.activeElement;
    setAboutMenuOpen(false, false);
    setLayoutMenuOpen(false, false);
    const handoffBackdrop = document.getElementById('ai-handoff-backdrop');
    if (handoffBackdrop) handoffBackdrop.classList.remove('is-open');
    selectSupportTier(null);
    shareSupportBackdrop.classList.add('is-open');
    if (shareSupportClose) shareSupportClose.focus();
  } else {
    shareSupportBackdrop.classList.remove('is-open');
    if (shareSupportOpener && typeof shareSupportOpener.focus === 'function') {
      shareSupportOpener.focus();
    }
    shareSupportOpener = null;
  }
}

document.addEventListener('click', (e) => {
  const trigger = e.target.closest && e.target.closest('[data-open-about], [data-open-share], [data-open-support], [data-open-share-support]');
  if (!trigger) return;
  e.preventDefault();
  e.stopPropagation();
  const mode = trigger.hasAttribute('data-open-about')
    ? 'about'
    : (trigger.hasAttribute('data-open-share') ? 'share' : 'support');
  setShareSupportOpen(true, trigger, mode);
});
if (shareSupportClose) {
  shareSupportClose.addEventListener('click', () => setShareSupportOpen(false));
}
if (shareSupportBackdrop) {
  shareSupportBackdrop.addEventListener('click', (e) => {
    if (e.target === shareSupportBackdrop) setShareSupportOpen(false);
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && shareSupportBackdrop && shareSupportBackdrop.classList.contains('is-open')) {
    setShareSupportOpen(false);
  }
});

function wireModalCopyBtn(btn, sourceEl, copiedZh, copiedEn) {
  if (!btn || !sourceEl) return;
  let resetTimer = null;
  const markCopied = () => {
    const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
    const orig = btn.getAttribute('data-orig-label') || btn.textContent;
    btn.setAttribute('data-orig-label', orig);
    btn.textContent = isEn ? copiedEn : copiedZh;
    btn.classList.add('is-copied');
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      btn.textContent = btn.getAttribute('data-orig-label') || orig;
      btn.classList.remove('is-copied');
    }, 2400);
  };
  btn.addEventListener('click', () => {
    const text = (sourceEl.textContent || '').trim();
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); markCopied(); } catch (_) {}
        document.body.removeChild(ta);
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); markCopied(); } catch (_) {}
      document.body.removeChild(ta);
    }
  });
}

wireModalCopyBtn(btnCopyShareBlurb, shareBlurbText, '已复制，可直接粘贴发送 ✓', 'Copied, ready to paste ✓');
wireModalCopyBtn(btnCopyAuditPrompt, aboutAuditPromptText, '已复制，可直接发给 AI ✓', 'Copied, ready to send ✓');
