/* === 02-layout-theme.js: Diff layout menu, source toggle, sections, theme, sidebar & read progress === */
const LAYOUT_PREF_KEY = 'ai_doc_diff_layout_v1';
const LAYOUT_LABELS = { unified: '对照：行内', split: '对照：分栏', stack: '对照：上下' };
const layoutWrap = document.getElementById('tb-layout-wrap');
const layoutToggleBtn = document.getElementById('btn-layout-toggle');
const layoutBtns = document.querySelectorAll('[data-layout]');
let currentLayoutMode = 'unified';
let splitMathTypeset = false;

function setLayoutMenuOpen(open, restoreFocus) {
  if (!layoutWrap || !layoutToggleBtn) return;
  layoutWrap.classList.toggle('is-open', !!open);
  layoutToggleBtn.classList.toggle('active', !!open);
  layoutToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  layoutToggleBtn.textContent = (LAYOUT_LABELS[currentLayoutMode] || '对照：行内') + (open ? ' ▴' : ' ▾');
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
    setLayoutMenuOpen(!(layoutWrap && layoutWrap.classList.contains('is-open')), false);
  });
}
document.addEventListener('click', (e) => {
  if (layoutWrap && layoutWrap.classList.contains('is-open') && !e.target.closest('#tb-layout-wrap')) {
    setLayoutMenuOpen(false, false);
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
    btnExpandUnchanged.textContent = unchangedOpen ? '只看改动' : '显示全文';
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
function isDarkThemeActive() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark') return true;
  if (attr === 'light') return false;
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function syncThemeBtn() {
  if (!btnTheme) return;
  const dark = isDarkThemeActive();
  btnTheme.textContent = dark ? '☀️ 日间' : '🌙 夜间';
  btnTheme.setAttribute('data-tip', dark ? '切换到浅色背景' : '切换到深色背景');
  btnTheme.setAttribute('aria-label', dark ? '切换到浅色背景' : '切换到深色背景');
  btnTheme.removeAttribute('title');
}
try {
  const savedTheme = localStorage.getItem(THEME_PREF_KEY);
  if (savedTheme === 'dark' || savedTheme === 'light') {
    document.documentElement.setAttribute('data-theme', savedTheme);
  }
} catch (_) {}
syncThemeBtn();
if (btnTheme) {
  btnTheme.addEventListener('click', () => {
    const next = isDarkThemeActive() ? 'light' : 'dark';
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
  if (!prog) return;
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
