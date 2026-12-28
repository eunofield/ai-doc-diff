/* === 04-margin-notes-core.js: App state, review persistence, self-save, batch & module actions === */
(function initMarginNotesApp() {
  const toolbarEl = document.querySelector('.toolbar');
  const mainEl = document.querySelector('main');
  function syncToolbarOffset() {
    if (!toolbarEl || !mainEl) return;
    const h = toolbarEl.offsetHeight;
    mainEl.style.paddingTop = (h + 16) + 'px';
    document.documentElement.style.setProperty('--mn-sticky-top', (h + 12) + 'px');
  }
  syncToolbarOffset();
  window.addEventListener('resize', syncToolbarOffset);
  if (window.ResizeObserver && toolbarEl) {
    new ResizeObserver(syncToolbarOffset).observe(toolbarEl);
  }

  let CURATED = [];
  const dataEl = document.getElementById('margin-notes-data');
  if (dataEl) {
    try { CURATED = JSON.parse(dataEl.textContent || '[]') || []; } catch (_) {}
  }

  let REUSABLE_RULES = [];
  const rulesEl = document.getElementById('reusable-rules-data');
  if (rulesEl) {
    try { REUSABLE_RULES = JSON.parse(rulesEl.textContent || '[]') || []; } catch (_) {}
  }
  if (!REUSABLE_RULES.length) {
    REUSABLE_RULES = [
      {
        ruleId: 'rule-general-edit',
        round: '表达调整',
        title: '局部措辞与衔接微调',
        action: '',
        destination: '保留原位',
        reason: '配合本节结构与行文节奏微调局部措辞，使前后衔接更紧凑平实。',
        patterns: []
      }
    ];
  }

  const PREF_KEY = 'ai_doc_diff_notes_visible_v2';
  let railVisible = true;
  try {
    if (localStorage.getItem(PREF_KEY) === '0') railVisible = false;
  } catch (_) {}

  const drawerElForDock = document.getElementById('mn-search-drawer');
  const RAIL_W_KEY = 'ai_doc_diff_rail_w_v1';
  const RAIL_H_KEY = 'ai_doc_diff_rail_h_v1';
  let customRailW = null;
  let customRailH = null;
  try {
    const savedW = parseInt(localStorage.getItem(RAIL_W_KEY) || '', 10);
    if (Number.isFinite(savedW) && savedW >= 220 && savedW <= 600) customRailW = savedW;
    const savedH = parseInt(localStorage.getItem(RAIL_H_KEY) || '', 10);
    if (Number.isFinite(savedH) && savedH >= 136 && savedH <= 900) customRailH = savedH;
  } catch (_) {}

  function getBottomDockDefaultH() {
    return Math.max(136, Math.min(232, Math.round(window.innerHeight * 0.36)));
  }
  function getBottomDockMaxH() {
    return Math.max(200, Math.round(window.innerHeight * 0.75));
  }

  function syncBottomDockOffset() {
    const isNarrow = window.innerWidth <= 720;
    if (isNarrow && railVisible && drawerElForDock) {
      const targetH = customRailH !== null
        ? Math.max(136, Math.min(getBottomDockMaxH(), customRailH))
        : getBottomDockDefaultH();
      document.documentElement.style.setProperty('--mn-bottom-dock-h', targetH + 'px');
    } else {
      document.documentElement.style.setProperty('--mn-bottom-dock-h', '0px');
    }
  }

  function applyRailVisibility() {
    const isNarrow = window.innerWidth <= 720;
    document.body.classList.toggle('margin-notes-on', railVisible);
    document.body.classList.toggle('margin-notes-off', !railVisible);
    document.body.classList.toggle('mn-mobile-drawer-open', isNarrow && railVisible);
    const btn = document.getElementById('btn-margin-notes');
    if (btn) {
      btn.classList.toggle('active', railVisible);
      btn.setAttribute('aria-pressed', railVisible ? 'true' : 'false');
      const lbl = btn.querySelector('.tb-lbl');
      if (lbl) lbl.textContent = '旁注'; else btn.textContent = '旁注';
    }
    syncToolbarOffset();
    requestAnimationFrame(syncBottomDockOffset);
  }

  function closeMobileRail() {
    if (window.innerWidth <= 720 && railVisible) {
      railVisible = false;
      try { localStorage.setItem(PREF_KEY, '0'); } catch (_) {}
      applyRailVisibility();
    }
  }
  window.__AI_DOC_DIFF_CLOSE_MOBILE_RAIL__ = closeMobileRail;

  const btnToggle = document.getElementById('btn-margin-notes');
  if (btnToggle) {
    btnToggle.addEventListener('click', () => {
      railVisible = !railVisible;
      try { localStorage.setItem(PREF_KEY, railVisible ? '1' : '0'); } catch (_) {}
      applyRailVisibility();
    });
  }
  const btnMobileClose = document.getElementById('btn-mn-mobile-close');
  if (btnMobileClose) {
    btnMobileClose.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMobileRail();
    });
  }

  const resizerEl = document.getElementById('mn-rail-resizer');
  function syncResizerA11y() {
    if (!resizerEl) return;
    const isNarrow = window.innerWidth <= 720;
    const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
    resizerEl.setAttribute('aria-orientation', isNarrow ? 'horizontal' : 'vertical');
    if (isNarrow) {
      resizerEl.setAttribute('aria-label', isEn ? 'Drag to resize margin notes height; double-click to reset' : '拖动调整底部旁注栏高度（双击恢复默认）');
      resizerEl.setAttribute('data-tip', isEn ? 'Drag to resize margin notes height (double-click to reset)' : '上下拖动调整底部旁注栏高度（双击恢复默认）');
    } else {
      resizerEl.setAttribute('aria-label', isEn ? 'Drag to resize margin notes panel; double-click to reset' : '拖动调整旁注栏宽度');
      resizerEl.setAttribute('data-tip', isEn ? 'Drag to resize margin notes panel (double-click to reset)' : '拖动调整旁注栏宽度（双击恢复默认）');
    }
  }

  function applyRailWidth() {
    syncResizerA11y();
    if (window.innerWidth <= 720) {
      document.documentElement.style.removeProperty('--mn-rail-w');
      document.body.classList.remove('mn-rail-narrow');
      syncBottomDockOffset();
      return;
    }
    const maxAllowed = Math.max(240, Math.min(560, Math.round(window.innerWidth * 0.55)));
    if (customRailW !== null) {
      const clamped = Math.max(220, Math.min(maxAllowed, customRailW));
      document.documentElement.style.setProperty('--mn-rail-w', clamped + 'px');
      document.body.classList.toggle('mn-rail-narrow', clamped < 268);
    } else {
      document.documentElement.style.removeProperty('--mn-rail-w');
      const effectiveW = drawerElForDock ? Math.round(drawerElForDock.getBoundingClientRect().width || 0) : Math.round(window.innerWidth * 0.28);
      document.body.classList.toggle('mn-rail-narrow', effectiveW > 0 && effectiveW < 268);
    }
  }

  if (resizerEl && drawerElForDock) {
    let dragMode = '';
    let activePointerId = null;
    const endDrag = () => {
      if (!dragMode) {
        document.body.classList.remove('mn-rail-resizing', 'mn-rail-resizing-h');
        return;
      }
      const ended = dragMode;
      const pid = activePointerId;
      dragMode = '';
      activePointerId = null;
      document.body.classList.remove('mn-rail-resizing', 'mn-rail-resizing-h');
      if (pid !== null && resizerEl.releasePointerCapture) {
        try { resizerEl.releasePointerCapture(pid); } catch (_) {}
      }
      if (ended === 'height' && customRailH !== null) {
        try { localStorage.setItem(RAIL_H_KEY, String(customRailH)); } catch (_) {}
      } else if (ended === 'width' && customRailW !== null) {
        try { localStorage.setItem(RAIL_W_KEY, String(customRailW)); } catch (_) {}
      }
      syncToolbarOffset();
    };
    resizerEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragMode = window.innerWidth <= 720 ? 'height' : 'width';
      activePointerId = e.pointerId;
      document.body.classList.add(dragMode === 'height' ? 'mn-rail-resizing-h' : 'mn-rail-resizing');
      if (resizerEl.setPointerCapture) {
        try { resizerEl.setPointerCapture(e.pointerId); } catch (_) {}
      }
      e.preventDefault();
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragMode) return;
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        endDrag();
        return;
      }
      if (dragMode === 'height') {
        const nextH = Math.max(136, Math.min(getBottomDockMaxH(), Math.round(window.innerHeight - e.clientY)));
        customRailH = nextH;
        document.documentElement.style.setProperty('--mn-bottom-dock-h', nextH + 'px');
      } else {
        const maxAllowed = Math.max(240, Math.min(560, Math.round(window.innerWidth * 0.55)));
        const nextW = Math.max(220, Math.min(maxAllowed, Math.round(window.innerWidth - e.clientX - 14)));
        customRailW = nextW;
        document.documentElement.style.setProperty('--mn-rail-w', nextW + 'px');
        document.body.classList.toggle('mn-rail-narrow', nextW < 268);
      }
    });
    resizerEl.addEventListener('lostpointercapture', endDrag);
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('mouseup', endDrag, true);
    window.addEventListener('blur', endDrag);
    resizerEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      endDrag();
      if (window.innerWidth <= 720) {
        customRailH = null;
        try { localStorage.removeItem(RAIL_H_KEY); } catch (_) {}
      } else {
        customRailW = null;
        try { localStorage.removeItem(RAIL_W_KEY); } catch (_) {}
      }
      applyRailWidth();
    });
    resizerEl.addEventListener('keydown', (e) => {
      if (window.innerWidth <= 720) {
        const maxH = getBottomDockMaxH();
        const curH = customRailH !== null ? customRailH : Math.round(drawerElForDock.getBoundingClientRect().height || getBottomDockDefaultH());
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          customRailH = Math.min(maxH, curH + 20);
          syncBottomDockOffset();
          try { localStorage.setItem(RAIL_H_KEY, String(customRailH)); } catch (_) {}
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          customRailH = Math.max(136, curH - 20);
          syncBottomDockOffset();
          try { localStorage.setItem(RAIL_H_KEY, String(customRailH)); } catch (_) {}
        } else if (e.key === 'Home') {
          e.preventDefault();
          customRailH = null;
          try { localStorage.removeItem(RAIL_H_KEY); } catch (_) {}
          syncBottomDockOffset();
        }
        return;
      }
      const maxAllowed = Math.max(240, Math.min(560, Math.round(window.innerWidth * 0.55)));
      const curW = customRailW !== null ? customRailW : Math.round(drawerElForDock.getBoundingClientRect().width || 340);
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        customRailW = Math.min(maxAllowed, curW + 20);
        applyRailWidth();
        try { localStorage.setItem(RAIL_W_KEY, String(customRailW)); } catch (_) {}
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        customRailW = Math.max(220, curW - 20);
        applyRailWidth();
        try { localStorage.setItem(RAIL_W_KEY, String(customRailW)); } catch (_) {}
      } else if (e.key === 'Home') {
        e.preventDefault();
        customRailW = null;
        try { localStorage.removeItem(RAIL_W_KEY); } catch (_) {}
        applyRailWidth();
      }
    });
  }

  const bottomListEl = document.getElementById('mn-search-list');
  if (bottomListEl) {
    bottomListEl.addEventListener('wheel', (e) => {
      if (window.innerWidth > 720) return;
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      const dy = e.shiftKey ? 0 : e.deltaY;
      if (!dx || Math.abs(dx) < Math.abs(dy)) return;
      // Only let inner horizontal scrollers (e.g. overflowing action rows) consume dx if they can still scroll
      let cur = e.target;
      while (cur && cur !== bottomListEl) {
        if (cur.scrollWidth > cur.clientWidth + 1) {
          const st = window.getComputedStyle(cur);
          if (st.overflowX === 'auto' || st.overflowX === 'scroll') {
            const canScrollInner = (dx > 0 && cur.scrollLeft + cur.clientWidth < cur.scrollWidth - 1) ||
              (dx < 0 && cur.scrollLeft > 0);
            if (canScrollInner) return;
          }
        }
        cur = cur.parentElement;
      }
      bottomListEl.scrollLeft += dx;
      e.preventDefault();
    }, { passive: false });
  }

  if (window.ResizeObserver && drawerElForDock) {
    new ResizeObserver(() => {
      if (window.innerWidth > 720 && customRailW === null) {
        const w = Math.round(drawerElForDock.getBoundingClientRect().width || 0);
        document.body.classList.toggle('mn-rail-narrow', w > 0 && w < 268);
      }
    }).observe(drawerElForDock);
  }
  applyRailWidth();
  window.addEventListener('resize', () => {
    applyRailWidth();
    applyRailVisibility();
  });

  const ALL_INSTANCES = [];
  const INSTANCE_BY_ID = new Map();
  let globalOrderSeq = 0;

  // === Review State & Race-Safe Single-File HTML Self-Save ===
  const REVIEW_STORAGE_KEY = (typeof KEY === 'string' && KEY ? KEY : 'ai_doc_diff') + '_review_state_v1';
  const PATH_REVIEW_STORAGE_KEY = 'ai_doc_diff_path:' + (location.pathname || document.title || 'default') + '_review_state_v1';
  let reviewFileHandle = null;
  let hasUnsavedReview = false;
  let lastSaveWasDownloadCopy = false;
  let reviewWriteRev = 0;
  let writeInFlight = false;
  let writeQueued = false;
  let writeQueuedSilent = true;
  let autoSaveTimer = null;
  let isAutoSaving = false;
  let saveToastTimer = null;
  let embeddedSnapshotStr = '';
  const supportsDirectWriteBack = typeof window.showSaveFilePicker === 'function';

  function parseReviewPayload(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const cleanNotes = (parsed.notes && typeof parsed.notes === 'object' && !Array.isArray(parsed.notes)) ? parsed.notes : {};
        const cleanSections = (parsed.sections && typeof parsed.sections === 'object' && !Array.isArray(parsed.sections)) ? parsed.sections : {};
        const cleanCustom = Array.isArray(parsed.customNotes)
          ? parsed.customNotes.filter(x => x && typeof x === 'object' && !Array.isArray(x) && typeof x.id === 'string' && x.id.trim())
          : [];
        return {
          version: parsed.version || 1,
          updatedAt: String(parsed.updatedAt || ''),
          notes: cleanNotes,
          sections: cleanSections,
          customNotes: cleanCustom,
        };
      }
    } catch (_) {}
    return null;
  }

  function pickNewerReviewState(candidates) {
    let best = { version: 1, updatedAt: '', notes: {}, sections: {}, customNotes: [] };
    candidates.forEach(cand => {
      if (!cand) return;
      const candCount = Object.keys(cand.notes || {}).length + (Array.isArray(cand.customNotes) ? cand.customNotes.length : 0);
      const bestCount = Object.keys(best.notes || {}).length + (Array.isArray(best.customNotes) ? best.customNotes.length : 0);
      if (cand.updatedAt && (!best.updatedAt || cand.updatedAt > best.updatedAt)) {
        best = cand;
      } else if (cand.updatedAt === best.updatedAt && candCount > bestCount) {
        best = cand;
      } else if (!best.updatedAt && !cand.updatedAt && candCount > bestCount) {
        best = cand;
      }
    });
    return best;
  }

  function loadInitialReviewState() {
    let embedded = { version: 1, updatedAt: '', notes: {}, sections: {}, customNotes: [] };
    try {
      const el = document.getElementById('review-state');
      if (el && el.textContent.trim()) {
        const parsed = parseReviewPayload(el.textContent);
        if (parsed) embedded = parsed;
      }
    } catch (_) {}
    embeddedSnapshotStr = JSON.stringify(embedded);

    let local = null;
    let pathLocal = null;
    try { local = parseReviewPayload(localStorage.getItem(REVIEW_STORAGE_KEY)); } catch (_) {}
    try { pathLocal = parseReviewPayload(localStorage.getItem(PATH_REVIEW_STORAGE_KEY)); } catch (_) {}

    let chosen = pickNewerReviewState([embedded, local, pathLocal]);
    if (Object.keys(chosen.notes || {}).length === 0 && (chosen.customNotes || []).length === 0 && Array.isArray(CURATED) && CURATED.length > 0) {
      try {
        const curatedIds = new Set(CURATED.map(n => String(n.id || '')).filter(Boolean));
        let recovered = null;
        let recoveredMatches = 0;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || k === REVIEW_STORAGE_KEY || !/^ai_doc_diff_[0-9a-f]{10}_review_state_v1$/.test(k)) continue;
          const cand = parseReviewPayload(localStorage.getItem(k));
          if (!cand || !cand.notes) continue;
          const matches = Object.keys(cand.notes).filter(id => curatedIds.has(id)).length;
          if (matches <= 0) continue;
          if (!recovered ||
              (cand.updatedAt && (!recovered.updatedAt || cand.updatedAt > recovered.updatedAt)) ||
              (cand.updatedAt === recovered.updatedAt && matches > recoveredMatches)) {
            recovered = cand;
            recoveredMatches = matches;
          }
        }
        if (recovered) {
          chosen = recovered;
          try {
            const serialized = JSON.stringify(recovered);
            localStorage.setItem(REVIEW_STORAGE_KEY, serialized);
            localStorage.setItem(PATH_REVIEW_STORAGE_KEY, serialized);
          } catch (_) {}
        }
      } catch (_) {}
    }

    // Detect when local/recovered cache is ahead of embedded disk #review-state
    if (JSON.stringify(chosen) !== embeddedSnapshotStr &&
        (Object.keys(chosen.notes || {}).length > 0 || Object.keys(chosen.sections || {}).length > 0 || (chosen.customNotes || []).length > 0)) {
      hasUnsavedReview = true;
    }
    return chosen;
  }

  const reviewState = loadInitialReviewState();

  function persistReviewToLocal() {
    reviewState.updatedAt = new Date().toISOString();
    try {
      const serialized = JSON.stringify(reviewState);
      localStorage.setItem(REVIEW_STORAGE_KEY, serialized);
      localStorage.setItem(PATH_REVIEW_STORAGE_KEY, serialized);
    } catch (_) {}
  }

  window.__AI_DOC_DIFF_CUSTOM_NOTES_API__ = {
    getCustomNotes() {
      return Array.isArray(reviewState.customNotes) ? reviewState.customNotes.slice() : [];
    },
    setCustomNotes(list) {
      reviewState.customNotes = Array.isArray(list) ? list.slice() : [];
      reviewWriteRev += 1;
      persistReviewToLocal();
      hasUnsavedReview = true;
      lastSaveWasDownloadCopy = false;
      updateSaveBtnUI();
      scheduleAutoSaveReview();
      if (typeof window.__AI_DOC_DIFF_RENDER_RAIL__ === 'function') {
        window.__AI_DOC_DIFF_RENDER_RAIL__();
      }
      if (typeof window.__AI_DOC_DIFF_SYNC_HANDOFF__ === 'function') {
        window.__AI_DOC_DIFF_SYNC_HANDOFF__();
      }
    },
    showToast(msg) {
      showSaveToast(msg);
    },
  };

  function updateSaveBtnUI() {
    if (typeof window.__AI_DOC_DIFF_SYNC_HANDOFF__ === 'function') {
      setTimeout(() => window.__AI_DOC_DIFF_SYNC_HANDOFF__(), 0);
    }
    const btn = document.getElementById('btn-save-review');
    if (!btn) return;
    btn.classList.remove('has-unsaved');
    btn.classList.toggle('is-autosave-on', !!reviewFileHandle);
    const lbl = btn.querySelector('.tb-lbl');
    const nextTxt = reviewFileHandle
      ? (isAutoSaving ? '保存中…' : (hasUnsavedReview ? '等待保存…' : '✓ 自动保存中'))
      : '导出副本';
    if (lbl) lbl.textContent = nextTxt; else btn.textContent = nextTxt;
  }

  function scheduleAutoSaveReview() {
    if (!reviewFileHandle) return;
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      saveReviewHtml({ silent: true });
    }, 600);
  }

  function showSaveToast(msg) {
    const toast = document.getElementById('mn-save-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-show');
    if (saveToastTimer) clearTimeout(saveToastTimer);
    saveToastTimer = setTimeout(() => toast.classList.remove('is-show'), 3000);
  }

  function getReviewKey(inst) {
    return (inst.ruleId && !String(inst.ruleId).startsWith('rule-')) ? String(inst.ruleId) : String(inst.id);
  }

  function fnv1aHash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function computeInstanceContentHash(inst) {
    const nid = String(inst.id || '');
    const parts = [String(inst.section || ''), String(inst.quote || '')];
    if (nid) {
      const escId = cssEsc(nid);
      const nodes = document.querySelectorAll(
        `.math-preview .mp-unified ins[data-note-id="${escId}"], ` +
        `.math-preview .mp-unified del[data-note-id="${escId}"], ` +
        `.math-preview .mp-unified .mn-inline-mark[data-note-id="${escId}"], ` +
        `.math-preview .mp-unified .mp-math-ins[data-note-id="${escId}"], ` +
        `.math-preview .mp-unified .mp-math-del[data-note-id="${escId}"]`
      );
      if (nodes.length) {
        nodes.forEach(el => {
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt) parts.push(`${el.tagName}:${txt}`);
        });
      } else {
        const fallbackNodes = document.querySelectorAll(
          `ins[data-note-id="${escId}"], del[data-note-id="${escId}"], .mn-inline-mark[data-note-id="${escId}"]`
        );
        fallbackNodes.forEach(el => {
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt) parts.push(`${el.tagName}:${txt}`);
        });
      }
    }
    return fnv1aHash(parts.join('\u001f'));
  }

  function reconcileStaleApprovedNotes() {
    let invalidatedCount = 0;
    ALL_INSTANCES.forEach(inst => {
      const key = getReviewKey(inst);
      const rec = reviewState.notes[key];
      if (!rec || typeof rec !== 'object' || rec.status !== 'approved') return;
      const curHash = computeInstanceContentHash(inst);
      if (!rec.contentHash) {
        rec.contentHash = curHash;
        return;
      }
      if (rec.contentHash !== curHash) {
        inst.reReviewNeeded = true;
        if (rec.comment && String(rec.comment).trim()) {
          rec.status = '';
          delete rec.contentHash;
        } else {
          delete reviewState.notes[key];
        }
        invalidatedCount += 1;
      }
    });
    if (invalidatedCount > 0) {
      persistReviewToLocal();
      hasUnsavedReview = true;
      showSaveToast(`检测到 ${invalidatedCount} 处已接受内容有新改动，已自动恢复待重审`);
    }
    return invalidatedCount;
  }

  function getNoteReview(inst) {
    const rec = reviewState.notes[getReviewKey(inst)];
    if (!rec || typeof rec !== 'object') {
      return { status: '', comment: '', batchGroup: '', scopeType: '', scopeLabel: '', contentHash: '' };
    }
    return {
      status: String(rec.status || ''),
      comment: String(rec.comment || ''),
      batchGroup: String(rec.batchGroup || ''),
      scopeType: String(rec.scopeType || ''),
      scopeLabel: String(rec.scopeLabel || ''),
      contentHash: String(rec.contentHash || ''),
    };
  }

  function syncScopeApprovedVisuals(noteId) {
    const sel = cssEsc(noteId);
    document.querySelectorAll(`.mn-scope[data-note-ids]`).forEach(scope => {
      const ids = String(scope.dataset.noteIds || '').split(',').filter(Boolean);
      if (!ids.includes(noteId)) return;
      let approvedCnt = 0;
      ids.forEach(id => {
        const x = INSTANCE_BY_ID.get(id);
        if (x && getNoteReview(x).status === 'approved') approvedCnt += 1;
      });
      const allApp = ids.length > 0 && approvedCnt === ids.length;
      scope.classList.toggle('is-review-approved', allApp);
      scope.classList.toggle('is-review-partial', approvedCnt > 0 && !allApp);
      scope.querySelectorAll('.mp-split-row').forEach(row => {
        row.classList.toggle('is-review-approved', allApp);
      });
    });
    // Also handle single-note scopes without data-note-ids (e.g. raw source unified)
    const recInst = INSTANCE_BY_ID.get(noteId);
    const isApp = recInst ? getNoteReview(recInst).status === 'approved' : false;
    document.querySelectorAll(`.mn-scope[data-note-id="${sel}"]:not([data-note-ids])`).forEach(scope => {
      scope.classList.toggle('is-review-approved', isApp);
    });
  }

  function applyReviewVisualsFor(inst, opts) {
    const rec = getNoteReview(inst);
    const isApproved = rec.status === 'approved';
    const noteId = String(inst.id);
    const escId = cssEsc(noteId);
    const bodyNodes = document.querySelectorAll(
      `.mn-inline-mark[data-note-id="${escId}"], ` +
      `ins[data-note-id="${escId}"], ` +
      `del[data-note-id="${escId}"], ` +
      `.sp-del[data-note-id="${escId}"], ` +
      `.sp-ins[data-note-id="${escId}"], ` +
      `.mp-math-ins[data-note-id="${escId}"]:not([data-note-ids]), ` +
      `.mp-math-del[data-note-id="${escId}"]:not([data-note-ids]), ` +
      `.mn-pin[data-note-id="${escId}"], ` +
      `.mn-search-item[data-note-id="${escId}"]`
    );
    bodyNodes.forEach(el => el.classList.toggle('is-review-approved', isApproved));

    // Also wash multi-note display math blocks only when ALL bound notes are approved
    document.querySelectorAll('.mp-math-ins[data-note-ids], .mp-math-del[data-note-ids]').forEach(el => {
      const ids = String(el.dataset.noteIds || '').split(',').filter(Boolean);
      if (!ids.includes(noteId)) return;
      const allApp = ids.every(id => {
        const x = INSTANCE_BY_ID.get(id);
        return x && getNoteReview(x).status === 'approved';
      });
      el.classList.toggle('is-review-approved', allApp);
    });

    syncScopeApprovedVisuals(noteId);

    document.querySelectorAll(`.mn-card[data-note-id="${escId}"], .mn-search-item[data-note-id="${escId}"]`).forEach(card => {
      syncCardReviewDOM(card, inst);
    });

    document.querySelectorAll(`.mn-search-item[data-note-id="${escId}"]`).forEach(item => {
      const top = item.querySelector('.mn-search-item-top');
      if (!top) return;
      let pill = top.querySelector('.mn-status-pill');
      if (!rec.status) {
        if (pill) pill.remove();
        return;
      }
      if (!pill) {
        pill = document.createElement('span');
        pill.className = 'mn-status-pill';
        top.appendChild(pill);
      }
      pill.className = 'mn-status-pill ' + (rec.status === 'approved' ? 'is-approved' : (rec.status === 'rejected' ? 'is-rejected' : 'is-revise'));
      pill.textContent = rec.status === 'approved' ? '✓ 接受' : (rec.status === 'rejected' ? '✕ 已拒绝' : '✎ 需修改');
    });
    if (!(opts && opts.skipModuleSync) && typeof syncModuleBarsUI === 'function') {
      syncModuleBarsUI();
    }
  }

  function syncCardReviewDOM(card, inst) {
    const rec = getNoteReview(inst);
    if (rec.status) {
      card.dataset.status = rec.status;
    } else {
      card.removeAttribute('data-status');
    }
    const btnOk = card.querySelector('.mn-act-approve');
    const btnRev = card.querySelector('.mn-act-revise');
    const btnRej = card.querySelector('.mn-act-reject');
    const memoWrap = card.querySelector('.mn-memo-wrap');
    const memoInput = card.querySelector('.mn-memo-input');
    if (btnOk) btnOk.classList.toggle('is-approved-on', rec.status === 'approved');
    if (btnRev) btnRev.classList.toggle('is-revise-on', rec.status === 'revise');
    if (btnRej) btnRej.classList.toggle('is-reject-on', rec.status === 'rejected');
    if (memoWrap) memoWrap.classList.toggle('is-open', rec.status === 'revise' || rec.status === 'rejected' || !!rec.comment);
    if (memoInput) {
      memoInput.placeholder = rec.status === 'rejected'
        ? '可选：说明拒绝理由（不填也默认要求 AI 恢复修改前原文）…'
        : '写下修改意见，供下一轮 AI 读取或发给他人查看…';
      if (memoInput.value !== rec.comment) {
        memoInput.value = rec.comment;
      }
    }
  }

  function mutateNoteReviewRecord(inst, patch) {
    const key = getReviewKey(inst);
    const cur = getNoteReview(inst);
    const nextStatus = patch.status !== undefined ? patch.status : cur.status;
    const nextComment = patch.comment !== undefined ? patch.comment : cur.comment;
    const keepGroup = nextStatus === 'revise' || nextStatus === 'rejected';
    const nextBatchGroup = patch.batchGroup !== undefined
      ? String(patch.batchGroup || '')
      : (keepGroup ? cur.batchGroup : '');
    const nextScopeType = patch.scopeType !== undefined
      ? String(patch.scopeType || '')
      : (keepGroup ? cur.scopeType : '');
    const nextScopeLabel = patch.scopeLabel !== undefined
      ? String(patch.scopeLabel || '')
      : (keepGroup ? cur.scopeLabel : '');
    if (!nextStatus && !nextComment.trim()) {
      delete reviewState.notes[key];
    } else {
      const nextRec = {
        status: nextStatus,
        comment: nextComment,
        title: inst.title || '',
        section: inst.section || '',
        updatedAt: new Date().toISOString(),
      };
      if (nextStatus === 'approved') {
        nextRec.contentHash = computeInstanceContentHash(inst);
        inst.reReviewNeeded = false;
      }
      if (nextBatchGroup) nextRec.batchGroup = nextBatchGroup;
      if (nextScopeType) nextRec.scopeType = nextScopeType;
      if (nextScopeLabel) nextRec.scopeLabel = nextScopeLabel;
      reviewState.notes[key] = nextRec;
    }
  }

  function setNoteReview(inst, patch) {
    mutateNoteReviewRecord(inst, patch);
    reviewWriteRev += 1;
    persistReviewToLocal();
    hasUnsavedReview = true;
    lastSaveWasDownloadCopy = false;
    updateSaveBtnUI();
    applyReviewVisualsFor(inst);
    scheduleAutoSaveReview();
    if (typeof window.__AI_DOC_DIFF_SYNC_HANDOFF__ === 'function') {
      window.__AI_DOC_DIFF_SYNC_HANDOFF__();
    }
    if (typeof window.__AI_DOC_DIFF_CHECK_THREAD_COMPLETE__ === 'function') {
      window.__AI_DOC_DIFF_CHECK_THREAD_COMPLETE__();
    }
  }

  function setNotesReviewBatch(updates) {
    if (!updates || !updates.length) return;
    updates.forEach(({ inst, patch }) => mutateNoteReviewRecord(inst, patch));
    reviewWriteRev += 1;
    persistReviewToLocal();
    hasUnsavedReview = true;
    lastSaveWasDownloadCopy = false;
    updates.forEach(({ inst }) => applyReviewVisualsFor(inst, { skipModuleSync: true }));
    if (typeof syncModuleBarsUI === 'function') syncModuleBarsUI();
    updateSaveBtnUI();
    scheduleAutoSaveReview();
    if (typeof window.__AI_DOC_DIFF_SYNC_HANDOFF__ === 'function') {
      window.__AI_DOC_DIFF_SYNC_HANDOFF__();
    }
    if (typeof window.__AI_DOC_DIFF_CHECK_THREAD_COMPLETE__ === 'function') {
      window.__AI_DOC_DIFF_CHECK_THREAD_COMPLETE__();
    }
  }

  // Multi-select batch review state & helpers
  let batchMode = false;
  const selectedNoteIds = new Set();
  let lastBatchAnchorId = '';
  let batchReviseOpen = false;
  const batchToggleBtn = document.getElementById('mn-batch-toggle');
  const batchBarEl = document.getElementById('mn-batch-bar');
  const batchCountEl = document.getElementById('mn-batch-count');
  const batchApproveBtn = document.getElementById('mn-batch-approve');
  const batchReviseBtn = document.getElementById('mn-batch-revise');
  const batchClearBtn = document.getElementById('mn-batch-clear-status');
  const batchCancelBtn = document.getElementById('mn-batch-cancel');
  const batchCommentWrap = document.getElementById('mn-batch-comment-wrap');
  const batchCommentInput = document.getElementById('mn-batch-comment-input');
  const batchApplyReviseBtn = document.getElementById('mn-batch-apply-revise');

  function getVisibleRailNoteIds() {
    const listEl = document.getElementById('mn-search-list');
    if (!listEl) return [];
    const seen = new Set();
    const ids = [];
    listEl.querySelectorAll('.mn-card[data-note-id], .mn-search-item[data-note-id]').forEach(el => {
      const nid = String(el.dataset.noteId || '');
      if (nid && !seen.has(nid)) {
        seen.add(nid);
        ids.push(nid);
      }
    });
    return ids;
  }

  function syncBatchUI() {
    document.body.classList.toggle('mn-batch-mode', batchMode);
    if (batchToggleBtn) {
      batchToggleBtn.classList.toggle('active', batchMode);
      batchToggleBtn.setAttribute('aria-pressed', batchMode ? 'true' : 'false');
    }
    document.querySelectorAll('.mn-card[data-note-id], .mn-search-item[data-note-id]').forEach(el => {
      const nid = String(el.dataset.noteId || '');
      const sel = selectedNoteIds.has(nid);
      el.classList.toggle('is-batch-selected', sel);
      const cb = el.querySelector('.mn-batch-cb');
      if (cb) cb.checked = sel;
    });
    document.querySelectorAll('.mn-tg-select-btn[data-thread-id]').forEach(btn => {
      const ids = String(btn.dataset.noteIds || '').split(',').filter(Boolean);
      const allSel = ids.length > 0 && ids.every(id => selectedNoteIds.has(id));
      btn.classList.toggle('is-all-selected', allSel);
      const isStandalone = btn.dataset.threadId === '__standalone__';
      btn.textContent = allSel ? (isStandalone ? '取消本组' : '取消本脉络') : (isStandalone ? '全选本组' : '全选本脉络');
    });
    const cnt = selectedNoteIds.size;
    if (batchCountEl) batchCountEl.textContent = `已选 ${cnt} 张`;
    if (batchBarEl) batchBarEl.classList.toggle('is-open', cnt > 0);
    if (cnt === 0) batchReviseOpen = false;
    if (batchCommentWrap) batchCommentWrap.classList.toggle('is-open', batchReviseOpen && cnt > 0);
    syncModuleBarsUI();
  }

  const moduleCollapseOverride = new Map();

  function computeIdsReviewStats(ids) {
    let approvedCnt = 0;
    let reviseCnt = 0;
    let rejectedCnt = 0;
    ids.forEach(id => {
      const inst = INSTANCE_BY_ID.get(id);
      if (!inst) return;
      const rec = getNoteReview(inst);
      if (rec.status === 'approved') approvedCnt++;
      else if (rec.status === 'revise') reviseCnt++;
      else if (rec.status === 'rejected') rejectedCnt++;
    });
    const total = ids.length;
    return {
      total,
      approvedCnt,
      reviseCnt,
      rejectedCnt,
      allApproved: total > 0 && approvedCnt === total,
      hasRevise: reviseCnt > 0,
      hasRejected: rejectedCnt > 0,
    };
  }

  function syncModuleBarsUI() {
    document.querySelectorAll('.mn-mod-bar[data-note-ids]').forEach(bar => {
      const ids = String(bar.dataset.noteIds || '').split(',').filter(Boolean);
      const st = computeIdsReviewStats(ids);
      if (!st.total) return;
      const appBtn = bar.querySelector('.mn-mod-btn-approve');
      if (appBtn) {
        appBtn.classList.toggle('is-done', st.allApproved);
        appBtn.textContent = st.allApproved ? '✓ 已全接受' : (bar.dataset.acceptLabel || '✓ 接受整组');
      }
      const prog = bar.querySelector('.mn-mod-progress');
      if (prog) {
        const parts = [];
        if (st.approvedCnt > 0) parts.push(`${st.approvedCnt}/${st.total} 已接受`);
        if (st.reviseCnt > 0) parts.push(`${st.reviseCnt} 处待修改`);
        if (st.rejectedCnt > 0) parts.push(`${st.rejectedCnt} 处已拒绝`);
        prog.textContent = parts.length ? parts.join(' · ') : `共 ${st.total} 处`;
      }
    });

    // Sync collapsible module containers (thread groups & timeline stages)
    document.querySelectorAll('[data-mod-key][data-note-ids]').forEach(modEl => {
      const ids = String(modEl.dataset.noteIds || '').split(',').filter(Boolean);
      const st = computeIdsReviewStats(ids);
      if (!st.total) return;
      const modKey = modEl.dataset.modKey || '';
      const prevDone = modEl.dataset.wasDone === '1';
      modEl.classList.toggle('is-mod-done', st.allApproved);
      modEl.classList.toggle('is-mod-rejected', !st.allApproved && st.hasRejected);
      modEl.classList.toggle('is-mod-revise', !st.allApproved && !st.hasRejected && st.hasRevise);

      const badge = modEl.querySelector('.mn-mod-state-badge');
      if (badge) {
        if (st.allApproved) {
          badge.textContent = '✓ 已审完';
          badge.className = 'mn-mod-state-badge is-done';
        } else if (st.hasRejected) {
          badge.textContent = `✕ ${st.rejectedCnt} 处拒绝`;
          badge.className = 'mn-mod-state-badge is-rejected';
        } else if (st.hasRevise) {
          badge.textContent = `✎ ${st.reviseCnt} 处待改`;
          badge.className = 'mn-mod-state-badge is-revise';
        } else if (st.approvedCnt > 0) {
          badge.textContent = `${st.approvedCnt}/${st.total}`;
          badge.className = 'mn-mod-state-badge is-partial';
        } else {
          badge.textContent = '';
          badge.className = 'mn-mod-state-badge';
        }
      }

      if (st.allApproved && !prevDone) {
        if (modKey) moduleCollapseOverride.delete(modKey);
        modEl.classList.add('is-mod-collapsed');
      } else if (!st.allApproved && prevDone) {
        if (modKey) moduleCollapseOverride.delete(modKey);
        modEl.classList.remove('is-mod-collapsed');
      }
      modEl.dataset.wasDone = st.allApproved ? '1' : '0';
    });

    // Sync top filter sub-pills done/revise state
    document.querySelectorAll('.mn-sub-pill[data-note-ids]').forEach(pill => {
      const ids = String(pill.dataset.noteIds || '').split(',').filter(Boolean);
      const st = computeIdsReviewStats(ids);
      pill.classList.toggle('is-pill-done', st.allApproved);
      pill.classList.toggle('is-pill-rejected', !st.allApproved && st.hasRejected);
      pill.classList.toggle('is-pill-revise', !st.allApproved && !st.hasRejected && st.hasRevise);
    });

    // Sync main-body section cards (details.file-card) done badge
    const secBuckets = new Map();
    ALL_INSTANCES.forEach(inst => {
      if (!inst.section) return;
      if (!secBuckets.has(inst.section)) secBuckets.set(inst.section, []);
      secBuckets.get(inst.section).push(String(inst.id));
    });
    document.querySelectorAll('details.file-card[id]').forEach(card => {
      const ids = secBuckets.get(card.id) || [];
      const st = computeIdsReviewStats(ids);
      card.classList.toggle('is-sec-done', st.allApproved);
      const sumLeft = card.querySelector('summary .sum-left');
      if (!sumLeft) return;
      let badge = sumLeft.querySelector('.sec-done-badge');
      if (st.allApproved) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'sec-done-badge';
          badge.textContent = '✓ 本节已审完';
          sumLeft.appendChild(badge);
        }
      } else if (badge) {
        badge.remove();
      }
    });

    // Sync sidebar overall review progress from note review states
    const progEl = document.getElementById('prog');
    if (progEl) {
      let approvedAll = 0;
      ALL_INSTANCES.forEach(inst => {
        if (getNoteReview(inst).status === 'approved') approvedAll += 1;
      });
      progEl.textContent = `${approvedAll} / ${ALL_INSTANCES.length}`;
    }

    if (typeof syncStatusPillsUI === 'function') syncStatusPillsUI();
  }

  function buildModuleActionBar(items, opts) {
    const scopeType = (opts && opts.scopeType) || 'custom';
    const scopeLabel = (opts && opts.scopeLabel) || '本组';
    const acceptLabel = (opts && opts.acceptLabel) || '✓ 接受整组';
    const reviseLabel = (opts && opts.reviseLabel) || '✎ 修改整组';
    const ids = items.map(x => String(x.id));

    const bar = document.createElement('div');
    bar.className = 'mn-mod-bar';
    bar.dataset.noteIds = ids.join(',');
    bar.dataset.acceptLabel = acceptLabel;
    bar.dataset.scopeType = scopeType;
    bar.dataset.scopeLabel = scopeLabel;

    const row = document.createElement('div');
    row.className = 'mn-mod-bar-row';

    const prog = document.createElement('span');
    prog.className = 'mn-mod-progress';
    prog.textContent = `共 ${items.length} 处`;
    row.appendChild(prog);

    const appBtn = document.createElement('button');
    appBtn.type = 'button';
    appBtn.className = 'mn-mod-btn mn-mod-btn-approve';
    appBtn.textContent = acceptLabel;
    appBtn.title = '一键接受本组全部修改（已标记「需修改」或「拒绝」的卡片会自动跳过保留）';
    appBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const allApproved = items.every(inst => getNoteReview(inst).status === 'approved');
      if (allApproved) {
        setNotesReviewBatch(items.map(inst => ({
          inst,
          patch: { status: '', batchGroup: '', scopeType: '', scopeLabel: '' },
        })));
        showSaveToast(`已取消「${scopeLabel}」的整组接受`);
      } else {
        const updates = [];
        let skipped = 0;
        items.forEach(inst => {
          const cur = getNoteReview(inst);
          if (cur.status === 'revise' || cur.status === 'rejected') {
            skipped++;
            return;
          }
          updates.push({
            inst,
            patch: { status: 'approved', batchGroup: '', scopeType: '', scopeLabel: '' },
          });
        });
        setNotesReviewBatch(updates);
        if (skipped > 0) {
          showSaveToast(`已接受「${scopeLabel}」中 ${updates.length} 处，保留了 ${skipped} 处已标记需修改/拒绝的卡片`);
        } else {
          showSaveToast(`已接受「${scopeLabel}」全部 ${updates.length} 处修改`);
        }
      }
    });
    row.appendChild(appBtn);

    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'mn-mod-btn mn-mod-btn-revise';
    revBtn.textContent = reviseLabel;
    revBtn.title = '为本组全部修改统一填写一条修改意见';
    row.appendChild(revBtn);

    const cWrap = document.createElement('div');
    cWrap.className = 'mn-mod-comment-wrap';
    const ta = document.createElement('textarea');
    ta.className = 'mn-mod-comment-ta';
    ta.placeholder = `写下针对「${scopeLabel}」整体的修改意见（将同步应用到本组全部 ${items.length} 处，留空则保留各卡原有意见）…`;
    ta.addEventListener('click', (e) => e.stopPropagation());
    cWrap.appendChild(ta);

    const cActions = document.createElement('div');
    cActions.className = 'mn-mod-bar-row';
    cActions.style.justifyContent = 'flex-end';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'mn-mod-btn';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cWrap.classList.remove('is-open');
    });

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'mn-mod-btn mn-mod-btn-revise';
    applyBtn.textContent = `应用到本组全部 (${items.length} 处)`;
    applyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const val = ta.value;
      const bg = 'batch-' + Date.now();
      const hasExisting = val.trim().length > 0 && items.some(inst => getNoteReview(inst).comment.trim().length > 0);
      const shouldAppend = hasExisting && !window.confirm('本组部分卡片已有单独修改意见。点击「确定」替换为新意见，点击「取消」追加到原有意见末尾。');
      const updates = items.map(inst => {
        const cur = getNoteReview(inst);
        let nextComment = cur.comment;
        if (val.trim()) {
          nextComment = (shouldAppend && cur.comment.trim())
            ? `${cur.comment.trim()}\n[整组意见] ${val.trim()}`
            : val;
        }
        return {
          inst,
          patch: {
            status: 'revise',
            comment: nextComment,
            batchGroup: bg,
            scopeType,
            scopeLabel,
          },
        };
      });
      setNotesReviewBatch(updates);
      ta.value = '';
      cWrap.classList.remove('is-open');
      showSaveToast(`已将「${scopeLabel}」全部 ${items.length} 处标记为需修改`);
    });

    cActions.appendChild(cancelBtn);
    cActions.appendChild(applyBtn);
    cWrap.appendChild(cActions);

    revBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = cWrap.classList.toggle('is-open');
      if (open) setTimeout(() => ta.focus(), 20);
    });

    bar.appendChild(row);
    bar.appendChild(cWrap);
    return bar;
  }

  function toggleSelectNote(noteId, isShift) {
    const nid = String(noteId || '');
    if (!nid) return;
    if (!batchMode) batchMode = true;
    const willSelect = !selectedNoteIds.has(nid);
    if (isShift && lastBatchAnchorId && lastBatchAnchorId !== nid) {
      const visible = getVisibleRailNoteIds();
      const a = visible.indexOf(lastBatchAnchorId);
      const b = visible.indexOf(nid);
      if (a >= 0 && b >= 0) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        for (let i = lo; i <= hi; i++) {
          if (willSelect) selectedNoteIds.add(visible[i]);
          else selectedNoteIds.delete(visible[i]);
        }
        lastBatchAnchorId = nid;
        syncBatchUI();
        return;
      }
    }
    if (willSelect) selectedNoteIds.add(nid);
    else selectedNoteIds.delete(nid);
    lastBatchAnchorId = nid;
    syncBatchUI();
  }

  function applyBatchReview(mode) {
    const ids = Array.from(selectedNoteIds);
    if (!ids.length) return;
    const batchGroupId = mode === 'revise' ? ('batch-' + Date.now()) : '';
    const sharedComment = (mode === 'revise' && batchCommentInput) ? batchCommentInput.value : '';
    const insts = ids.map(nid => INSTANCE_BY_ID.get(nid)).filter(Boolean);
    const hasExisting = mode === 'revise' && sharedComment.trim().length > 0 && insts.some(inst => getNoteReview(inst).comment.trim().length > 0);
    const shouldAppend = hasExisting && !window.confirm('所选部分卡片已有单独修改意见。点击「确定」替换为新意见，点击「取消」追加到原有意见末尾。');

    const updates = [];
    insts.forEach(inst => {
      if (mode === 'approve') {
        updates.push({ inst, patch: { status: 'approved', batchGroup: '' } });
      } else if (mode === 'revise') {
        const cur = getNoteReview(inst);
        let nextComment = cur.comment;
        if (sharedComment.trim()) {
          nextComment = (shouldAppend && cur.comment.trim())
            ? `${cur.comment.trim()}\n[批量意见] ${sharedComment.trim()}`
            : sharedComment;
        }
        updates.push({ inst, patch: { status: 'revise', comment: nextComment, batchGroup: batchGroupId } });
      } else if (mode === 'reject') {
        updates.push({ inst, patch: { status: 'rejected', batchGroup: '' } });
      } else if (mode === 'clear') {
        updates.push({ inst, patch: { status: '', comment: '', batchGroup: '' } });
      }
    });
    setNotesReviewBatch(updates);
    selectedNoteIds.clear();
    lastBatchAnchorId = '';
    batchReviseOpen = false;
    if (batchCommentInput) batchCommentInput.value = '';
    syncBatchUI();
    if (updates.length > 0) {
      const msg = mode === 'approve'
        ? `已批量接受 ${updates.length} 张旁注`
        : (mode === 'revise'
          ? `已批量标记 ${updates.length} 张旁注为需修改`
          : (mode === 'reject' ? `已批量拒绝 ${updates.length} 张旁注（AI 将恢复修改前原文）` : `已清除 ${updates.length} 张旁注的审阅状态`));
      showSaveToast(msg);
    }
  }

  if (batchToggleBtn) {
    batchToggleBtn.addEventListener('click', () => {
      batchMode = !batchMode;
      if (!batchMode) {
        selectedNoteIds.clear();
        lastBatchAnchorId = '';
        batchReviseOpen = false;
      }
      syncBatchUI();
    });
  }
  if (batchApproveBtn) batchApproveBtn.addEventListener('click', () => applyBatchReview('approve'));
  if (batchReviseBtn) {
    batchReviseBtn.addEventListener('click', () => {
      batchReviseOpen = !batchReviseOpen;
      syncBatchUI();
      if (batchReviseOpen && batchCommentInput) setTimeout(() => batchCommentInput.focus(), 20);
    });
  }
  if (batchApplyReviseBtn) batchApplyReviseBtn.addEventListener('click', () => applyBatchReview('revise'));
  const batchRejectBtn = document.getElementById('mn-batch-reject');
  if (batchRejectBtn) batchRejectBtn.addEventListener('click', () => applyBatchReview('reject'));
  if (batchClearBtn) batchClearBtn.addEventListener('click', () => applyBatchReview('clear'));
  if (batchCancelBtn) {
    batchCancelBtn.addEventListener('click', () => {
      selectedNoteIds.clear();
      lastBatchAnchorId = '';
      batchReviseOpen = false;
      batchMode = false;
      syncBatchUI();
    });
  }

  // P0-2 FIX: Safe JSON serialization + callback replacer prevents $-metacharacter corruption & Stored XSS
  function buildSelfSavedHtml() {
    let html = window.__AI_DOC_DIFF_CLEAN_HTML__ || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);
    const closeScript = '<' + '/script>';
    // Strip local milestone history links from exported standalone copies so shared files never carry broken relative links
    const ctxRe = new RegExp('(<script\\b[^>]*\\bid="doc-context-data"[^>]*>)([\\s\\S]*?)(<' + '/script>)', 'i');
    if (ctxRe.test(html)) {
      html = html.replace(ctxRe, (full, openTag, payload, closeTag) => {
        try {
          const parsed = JSON.parse((payload || '').trim());
          if (parsed && typeof parsed === 'object' && 'history' in parsed) {
            delete parsed.history;
            return `${openTag}\n${safeJsonForHtmlScript(parsed)}\n${closeTag}`;
          }
        } catch (_) {}
        return full;
      });
    }
    const safeJson = safeJsonForHtmlScript(reviewState);
    const re = new RegExp('(<script\\b[^>]*\\bid="review-state"[^>]*>)([\\s\\S]*?)(<' + '/script>)', 'i');
    if (re.test(html)) {
      return html.replace(re, (_, openTag, _oldPayload, closeTag) => `${openTag}\n${safeJson}\n${closeTag}`);
    }
    const bodyCloseIdx = html.toLowerCase().lastIndexOf('</body>');
    const injected = `<script id="review-state" type="application/json">\n${safeJson}\n${closeScript}\n`;
    if (bodyCloseIdx !== -1) {
      return html.slice(0, bodyCloseIdx) + injected + html.slice(bodyCloseIdx);
    }
    return html + injected;
  }
  window.__AI_DOC_DIFF_BUILD_SELF_SAVED_HTML__ = buildSelfSavedHtml;

  function getDefaultReviewFileName() {
    let rawName = '';
    try {
      const seg = (location.pathname || '').split('/').pop() || '';
      if (seg) rawName = decodeURIComponent(seg);
    } catch (_) {}
    if (!rawName) {
      try {
        const ctxRaw = (document.getElementById('doc-context-data')?.textContent || '').trim();
        if (ctxRaw && !ctxRaw.startsWith('{{')) {
          const ctx = JSON.parse(ctxRaw);
          if (ctx && ctx.reviewFileName) rawName = String(ctx.reviewFileName);
        }
      } catch (_) {}
    }
    const clean = (rawName || 'diff_review.html')
      .replace(/[\/\\:*?"<>|\x00-\x1f]+/g, '_')
      .trim() || 'diff_review.html';
    return clean.toLowerCase().endsWith('.html') ? clean : (clean + '.html');
  }

  async function saveReviewHtml(opts) {
    const silent = !!(opts && opts.silent);
    if (writeInFlight) {
      writeQueued = true;
      if (!silent) writeQueuedSilent = false;
      return;
    }
    writeInFlight = true;
    const startedRev = reviewWriteRev;
    try {
      const htmlStr = buildSelfSavedHtml();
      const fileName = getDefaultReviewFileName();

      if (supportsDirectWriteBack) {
        try {
          const firstBind = !reviewFileHandle;
          if (!reviewFileHandle) {
            if (silent) return;
            reviewFileHandle = await window.showSaveFilePicker({
              suggestedName: fileName,
              types: [{ description: 'HTML 审阅文档', accept: { 'text/html': ['.html'] } }],
            });
          }
          isAutoSaving = true;
          updateSaveBtnUI();
          const writable = await reviewFileHandle.createWritable();
          await writable.write(htmlStr);
          await writable.close();
          isAutoSaving = false;
          if (reviewWriteRev === startedRev) {
            hasUnsavedReview = false;
            lastSaveWasDownloadCopy = false;
          }
          updateSaveBtnUI();
          if (firstBind) {
            showSaveToast('已开启自动保存：后续勾选和修改意见会自动存回当前文件');
          } else if (!silent) {
            showSaveToast('批注已自动保存到当前审阅文件');
          }
          return;
        } catch (err) {
          isAutoSaving = false;
          if (err && err.name === 'AbortError') {
            updateSaveBtnUI();
            return;
          }
          reviewFileHandle = null;
          updateSaveBtnUI();
          if (silent) return;
        }
      }

      if (silent) return;
      const blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (reviewWriteRev === startedRev) {
        hasUnsavedReview = false;
        lastSaveWasDownloadCopy = true;
      }
      updateSaveBtnUI();
      showSaveToast('已另存副本到下载目录（当前原文件未覆盖，发给 AI 时请选择下载的新文件）');
    } finally {
      writeInFlight = false;
      if (writeQueued) {
        const nextSilent = writeQueuedSilent;
        writeQueued = false;
        writeQueuedSilent = true;
        saveReviewHtml({ silent: nextSilent });
      }
    }
  }

  window.addEventListener('ai-doc-diff:section-change', (e) => {
    const detail = e && e.detail;
    if (!detail || !detail.id) return;
    reviewState.sections[detail.id] = !!detail.checked;
    reviewWriteRev += 1;
    persistReviewToLocal();
    hasUnsavedReview = true;
    lastSaveWasDownloadCopy = false;
    updateSaveBtnUI();
    scheduleAutoSaveReview();
  });

  // Annotations are persisted synchronously to localStorage on every change,
  // and unsaved-to-disk status is already surfaced via the save button dot
  // and the "交给 AI" modal; omit beforeunload to avoid blocking refreshes.
