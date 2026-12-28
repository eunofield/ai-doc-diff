/* === 16-user-annotations.js: Selection-based custom annotations & direct replacement suggestion preview === */
(function initUserAnnotations() {
  const api = window.__AI_DOC_DIFF_CUSTOM_NOTES_API__;
  if (!api) return;

  const isEn = String(document.documentElement.lang || '').toLowerCase().startsWith('en');
  const T = isEn ? {
    triggerLabel: 'Note / Edit',
    triggerDeleteLabel: 'Consider Delete',
    composerNew: 'Add Manual Note / Consider Edit',
    composerEdit: 'Edit Manual Note / Consideration',
    deleteToggleLabel: 'Consider deleting selected text',
    deleteToggleHint: 'Previews strikethrough; AI evaluates risks for your decision',
    replaceLabel: 'Consider rewriting as…',
    replaceHint: 'Optional · previews inline; AI checks coherence first',
    replacePlaceholder: 'Type wording you are considering (AI evaluates coherence & terminology before applying)…',
    commentLabel: 'Note / rationale',
    commentHint: 'Optional if delete or rewrite is filled',
    commentPlaceholder: 'Explain your thinking or what you want AI to check here…',
    errEmpty: 'Check delete, enter a rewrite, or write a note before saving.',
    btnSave: 'Save',
    btnCancel: 'Cancel',
    btnDelete: 'Undo',
    btnEdit: 'Edit',
    dockTitle: 'Manual Notes & Pending Edits',
    dockCollapse: 'Collapse',
    dockExpand: 'Expand',
    badgeReplace: 'Consider Edit',
    badgeDelete: 'Consider Delete',
    badgeComment: 'Manual Note',
    badgeDelRef: 'Deleted Text Ref',
    staleBadge: 'Text changed',
    delHint: 'Selected text is deleted old wording. Leave instructions below (e.g. restore or rewrite) for AI.',
    toastSavedEdit: 'Saved rewrite consideration (AI will evaluate before applying)',
    toastSavedDelete: 'Saved deletion consideration (AI will evaluate risks first)',
    toastSavedNote: 'Saved manual note (included in AI handoff)',
    toastDeleted: 'Undid manual note',
    toastAutoPruned: (n) => `Auto-cleared ${n} applied manual edit(s) already reflected in the document`,
    pinReplace: 'Edit',
    pinDelete: 'Del',
    pinComment: 'Note',
  } : {
    triggerLabel: '批注 / 改写',
    triggerDeleteLabel: '考虑删除',
    composerNew: '新增人工批注 / 考虑修改',
    composerEdit: '编辑人工批注 / 待定修改',
    deleteToggleLabel: '考虑删除选中文字',
    deleteToggleHint: '正文标红删线预览，由 AI 先评估风险供你裁定',
    replaceLabel: '考虑改写为……',
    replaceHint: '选填 · 填写后正文立即预览红删绿增',
    replacePlaceholder: '输入你考虑改成的文字（AI 会先评估上下文连贯性与术语一致性，再落实或预警）…',
    commentLabel: '批注说明 / 修改理由',
    commentHint: '若已选删除或填改写，此处可留空',
    commentPlaceholder: '写下你的考量，或告诉 AI 重点帮我核查什么风险…',
    errEmpty: '请勾选「考虑删除选中文字」，或至少填写「考虑改写为」与「批注说明」中的一项。',
    btnSave: '保存',
    btnCancel: '取消',
    btnDelete: '撤销',
    btnEdit: '重新修改',
    dockTitle: '人工批注与待定修改',
    dockCollapse: '收起',
    dockExpand: '展开',
    badgeReplace: '考虑改写',
    badgeDelete: '考虑删除',
    badgeComment: '人工批注',
    badgeDelRef: '引用已删旧文',
    staleBadge: '原句已变动',
    delHint: '你选中的是已删除旧文：将作为「对照旧文恢复/改写」意见发给 AI，不会直接替换当前正文。',
    toastSavedEdit: '已记下改写考量并在正文预览（已纳入 AI 交接指令，将先评估再处理）',
    toastSavedDelete: '已记下删除考量并在正文标红删线（AI 将先评估风险，再返回待你确认）',
    toastSavedNote: '已保存人工批注（已自动纳入 AI 交接指令）',
    toastDeleted: '已撤销该条人工批注',
    toastAutoPruned: (n) => `检测到 ${n} 处人工改写已写入正文，已自动归档清理`,
    pinReplace: '改写',
    pinDelete: '删',
    pinComment: '批注',
  };

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeCssEsc(s) {
    const str = String(s || '');
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(str);
    return str.replace(/["\\]/g, '\\$&');
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  // Create floating dual-action trigger bar (Note/Edit + Consider Delete)
  const triggerBtn = document.createElement('div');
  triggerBtn.className = 'mn-user-trigger';
  triggerBtn.id = 'mn-user-trigger';
  triggerBtn.setAttribute('role', 'toolbar');
  triggerBtn.setAttribute('aria-label', T.composerNew);
  triggerBtn.innerHTML = `
    <button type="button" class="mn-user-trigger-btn is-edit" id="mn-user-trigger-edit">
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
      <span>${escHtml(T.triggerLabel)}</span>
    </button>
    <span class="mn-user-trigger-sep" aria-hidden="true"></span>
    <button type="button" class="mn-user-trigger-btn is-del" id="mn-user-trigger-del">
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v5"/><path d="M14 11v5"/></svg>
      <span>${escHtml(T.triggerDeleteLabel)}</span>
    </button>
  `;
  document.body.appendChild(triggerBtn);
  const triggerEditBtn = triggerBtn.querySelector('#mn-user-trigger-edit');
  const triggerDelBtn = triggerBtn.querySelector('#mn-user-trigger-del');

  // Create zero-occlusion composer popover
  const composerEl = document.createElement('div');
  composerEl.className = 'mn-user-composer';
  composerEl.id = 'mn-user-composer';
  composerEl.setAttribute('role', 'dialog');
  composerEl.setAttribute('aria-label', T.composerNew);
  composerEl.innerHTML = `
    <div class="mn-uc-head">
      <span class="mn-uc-title" id="mn-uc-title">${escHtml(T.composerNew)}</span>
      <span class="mn-uc-sec" id="mn-uc-sec"></span>
      <button type="button" class="mn-uc-close" id="mn-uc-close" aria-label="${escHtml(T.btnCancel)}">✕</button>
    </div>
    <div class="mn-uc-quote" id="mn-uc-quote"></div>
    <div class="mn-uc-del-hint" id="mn-uc-del-hint">${escHtml(T.delHint)}</div>
    <div class="mn-uc-del-toggle-wrap" id="mn-uc-del-toggle-wrap">
      <label class="mn-uc-del-toggle" for="mn-uc-delete-cb">
        <input type="checkbox" id="mn-uc-delete-cb">
        <span class="mn-uc-del-toggle-text">
          <span class="mn-uc-del-toggle-title">${escHtml(T.deleteToggleLabel)}</span>
          <span class="mn-uc-del-toggle-hint">${escHtml(T.deleteToggleHint)}</span>
        </span>
      </label>
    </div>
    <div class="mn-uc-field" id="mn-uc-replace-field">
      <label class="mn-uc-label" for="mn-uc-replace"><span>${escHtml(T.replaceLabel)}</span><span class="mn-uc-hint">${escHtml(T.replaceHint)}</span></label>
      <textarea class="mn-uc-ta is-replace-input" id="mn-uc-replace" placeholder="${escHtml(T.replacePlaceholder)}"></textarea>
    </div>
    <div class="mn-uc-field">
      <label class="mn-uc-label" for="mn-uc-comment"><span>${escHtml(T.commentLabel)}</span><span class="mn-uc-hint">${escHtml(T.commentHint)}</span></label>
      <textarea class="mn-uc-ta" id="mn-uc-comment" placeholder="${escHtml(T.commentPlaceholder)}"></textarea>
    </div>
    <div class="mn-uc-error" id="mn-uc-error">${escHtml(T.errEmpty)}</div>
    <div class="mn-uc-actions">
      <button type="button" class="mn-uc-btn mn-uc-btn-danger" id="mn-uc-delete" style="display:none;">${escHtml(T.btnDelete)}</button>
      <button type="button" class="mn-uc-btn" id="mn-uc-cancel">${escHtml(T.btnCancel)}</button>
      <button type="button" class="mn-uc-btn mn-uc-btn-primary" id="mn-uc-save">${escHtml(T.btnSave)}</button>
    </div>
  `;
  document.body.appendChild(composerEl);

  const dockEl = document.getElementById('mn-user-notes-dock');
  const ucTitleEl = document.getElementById('mn-uc-title');
  const ucSecEl = document.getElementById('mn-uc-sec');
  const ucQuoteEl = document.getElementById('mn-uc-quote');
  const ucDelHintEl = document.getElementById('mn-uc-del-hint');
  const ucDelToggleWrap = document.getElementById('mn-uc-del-toggle-wrap');
  const ucDeleteCb = document.getElementById('mn-uc-delete-cb');
  const ucReplaceField = document.getElementById('mn-uc-replace-field');
  const ucReplaceEl = document.getElementById('mn-uc-replace');
  const ucCommentEl = document.getElementById('mn-uc-comment');
  const ucErrorEl = document.getElementById('mn-uc-error');
  const ucDeleteBtn = document.getElementById('mn-uc-delete');
  const ucCancelBtn = document.getElementById('mn-uc-cancel');
  const ucCloseBtn = document.getElementById('mn-uc-close');
  const ucSaveBtn = document.getElementById('mn-uc-save');

  let pendingSelection = null; // { section, secTitle, quote, prefix, suffix, rect }
  let editingNoteId = null;
  let activeCustomId = null;
  let dockCollapsed = false;

  function hideTrigger() {
    triggerBtn.classList.remove('is-open');
  }

  function closeComposer() {
    composerEl.classList.remove('is-open');
    editingNoteId = null;
    if (ucErrorEl) ucErrorEl.classList.remove('is-show');
  }

  function getSectionInfo(node) {
    const el = (node && node.nodeType === 1) ? node : (node && node.parentElement);
    if (!el) return null;
    const card = el.closest('details.file-card');
    if (!card || !card.id) return null;
    const bodyHost = el.closest('.math-preview, .diff-body, .mode-compact, .mode-full, .mode-split');
    if (!bodyHost || !card.contains(bodyHost)) return null;
    if (el.closest('summary, button, input, textarea, select, .mn-pin, .mn-card, .mn-user-mark, .mn-user-trigger, .mn-user-composer, .mp-fig-diff-bar')) {
      return null;
    }
    const titleEl = card.querySelector('summary .sec-title, summary h2, summary .sum-left');
    let secTitle = titleEl ? (titleEl.textContent || '').replace(/✓\s*本节已审完/g, '').trim() : card.id;
    secTitle = secTitle.replace(/\s+/g, ' ').slice(0, 60);
    return { card, bodyHost, section: card.id, secTitle };
  }

  // Extract clean text from a selection Range, stripping UI pins and <del> text when crossing a diff hunk
  function extractCleanRangeInfo(range) {
    try {
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const endEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
      const insideDelOnly = !!(startEl && endEl && startEl.closest('del') && endEl.closest('del') && startEl.closest('del') === endEl.closest('del'));
      const frag = range.cloneContents();
      const tmp = document.createElement('div');
      tmp.appendChild(frag);
      tmp.querySelectorAll('.mn-pin, .mn-user-badge-pin').forEach(el => el.remove());
      const withoutDel = tmp.cloneNode(true);
      withoutDel.querySelectorAll('del').forEach(el => el.remove());
      const cleanNew = (withoutDel.textContent || '').trim();
      if (cleanNew && !insideDelOnly) return { text: cleanNew, isDeletedOnly: false };
      const fallback = (tmp.textContent || '').trim();
      return { text: fallback, isDeletedOnly: !!fallback && (insideDelOnly || !!tmp.querySelector('del')) };
    } catch (_) {
      return { text: (range.toString() || '').trim(), isDeletedOnly: false };
    }
  }
  function extractCleanRangeText(range) {
    return extractCleanRangeInfo(range).text;
  }

  function extractContextAroundRange(range, container) {
    try {
      const preRange = document.createRange();
      preRange.selectNodeContents(container);
      preRange.setEnd(range.startContainer, range.startOffset);
      const beforeText = extractCleanRangeText(preRange);

      const postRange = document.createRange();
      postRange.selectNodeContents(container);
      postRange.setStart(range.endContainer, range.endOffset);
      const afterText = extractCleanRangeText(postRange);

      return {
        prefix: beforeText.slice(-24),
        suffix: afterText.slice(0, 24),
      };
    } catch (_) {
      return { prefix: '', suffix: '' };
    }
  }

  function positionFloatingEl(el, anchorRect, preferAbove) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const toolbarH = (document.querySelector('.toolbar')?.offsetHeight || 56) + 10;
    const w = el.offsetWidth || 200;
    const h = el.offsetHeight || 36;
    let top;
    if (preferAbove) {
      top = anchorRect.top - h - 8;
      if (top < toolbarH) top = anchorRect.bottom + 8;
    } else {
      top = anchorRect.bottom + 10;
      if (top + h > vh - 12) top = anchorRect.top - h - 10;
    }
    top = clamp(top, toolbarH, Math.max(toolbarH, vh - h - 12));
    const centerLeft = anchorRect.left + (anchorRect.width / 2) - (w / 2);
    const left = clamp(centerLeft, 12, Math.max(12, vw - w - 12));
    el.style.top = Math.round(top) + 'px';
    el.style.left = Math.round(left) + 'px';
  }

  function inspectSelection() {
    if (composerEl.classList.contains('is-open')) return;
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      pendingSelection = null;
      hideTrigger();
      return;
    }
    const range = sel.getRangeAt(0);
    const startInfo = getSectionInfo(range.startContainer);
    const endInfo = getSectionInfo(range.endContainer);
    if (!startInfo || !endInfo || startInfo.section !== endInfo.section) {
      pendingSelection = null;
      hideTrigger();
      return;
    }
    const selInfo = extractCleanRangeInfo(range);
    const quote = selInfo.text;
    if (!quote || quote.length > 1500) {
      pendingSelection = null;
      hideTrigger();
      return;
    }
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      pendingSelection = null;
      hideTrigger();
      return;
    }
    const ctx = extractContextAroundRange(range, startInfo.bodyHost);
    pendingSelection = {
      section: startInfo.section,
      secTitle: startInfo.secTitle,
      quote,
      prefix: ctx.prefix,
      suffix: ctx.suffix,
      isDeletedRef: selInfo.isDeletedOnly,
      rect: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, width: rect.width, height: rect.height },
    };
    triggerBtn.classList.toggle('is-delref-only', !!pendingSelection.isDeletedRef);
    positionFloatingEl(triggerBtn, pendingSelection.rect, true);
    triggerBtn.classList.add('is-open');
  }

  let selTimer = null;
  function scheduleInspectSelection() {
    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(inspectSelection, 40);
  }

  document.addEventListener('mouseup', (e) => {
    if (e.target.closest('#mn-user-trigger, #mn-user-composer')) return;
    scheduleInspectSelection();
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Shift' || e.key.startsWith('Arrow')) scheduleInspectSelection();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && triggerBtn.classList.contains('is-open')) {
      hideTrigger();
    }
  });
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#mn-user-trigger, #mn-user-composer')) {
      hideTrigger();
    }
  });
  window.addEventListener('scroll', () => {
    if (triggerBtn.classList.contains('is-open')) hideTrigger();
  }, { passive: true });

  function syncDeleteToggleState() {
    const isDel = !!(ucDeleteCb && ucDeleteCb.checked);
    if (ucReplaceField) ucReplaceField.classList.toggle('is-disabled', isDel);
    if (ucReplaceEl) ucReplaceEl.disabled = isDel;
  }
  if (ucDeleteCb) {
    ucDeleteCb.addEventListener('change', () => {
      syncDeleteToggleState();
      if (ucDeleteCb.checked) ucCommentEl.focus();
    });
  }

  function openComposerForNew(presetDelete) {
    if (!pendingSelection) return;
    const wantDel = !pendingSelection.isDeletedRef && !!presetDelete;
    editingNoteId = null;
    ucTitleEl.textContent = T.composerNew;
    ucSecEl.textContent = pendingSelection.secTitle;
    ucQuoteEl.textContent = '「' + pendingSelection.quote + '」';
    if (ucDelHintEl) ucDelHintEl.classList.toggle('is-show', !!pendingSelection.isDeletedRef);
    if (ucDelToggleWrap) ucDelToggleWrap.style.display = pendingSelection.isDeletedRef ? 'none' : '';
    if (ucDeleteCb) ucDeleteCb.checked = wantDel;
    ucReplaceEl.value = '';
    ucCommentEl.value = '';
    syncDeleteToggleState();
    ucDeleteBtn.style.display = 'none';
    ucErrorEl.classList.remove('is-show');
    hideTrigger();
    composerEl.classList.add('is-open');
    positionFloatingEl(composerEl, pendingSelection.rect, false);
    setTimeout(() => ((pendingSelection.isDeletedRef || wantDel) ? ucCommentEl : ucReplaceEl).focus(), 30);
  }

  function openComposerForEdit(noteId, anchorRect) {
    const list = api.getCustomNotes();
    const item = list.find(x => x.id === noteId);
    if (!item) return;
    editingNoteId = item.id;
    pendingSelection = null;
    ucTitleEl.textContent = T.composerEdit;
    ucSecEl.textContent = item.secTitle || item.section;
    ucQuoteEl.textContent = '「' + item.quote + '」';
    if (ucDelHintEl) ucDelHintEl.classList.toggle('is-show', !!item.isDeletedRef);
    if (ucDelToggleWrap) ucDelToggleWrap.style.display = item.isDeletedRef ? 'none' : '';
    if (ucDeleteCb) ucDeleteCb.checked = !item.isDeletedRef && !!item.isDeleteProposal;
    ucReplaceEl.value = item.replacement || '';
    ucCommentEl.value = item.comment || '';
    syncDeleteToggleState();
    ucDeleteBtn.style.display = '';
    ucErrorEl.classList.remove('is-show');
    hideTrigger();
    composerEl.classList.add('is-open');
    const fallbackRect = anchorRect || {
      top: Math.round(window.innerHeight * 0.25),
      bottom: Math.round(window.innerHeight * 0.25),
      left: Math.round(window.innerWidth * 0.5) - 180,
      width: 360,
      height: 0,
    };
    positionFloatingEl(composerEl, fallbackRect, false);
    setTimeout(() => ((ucDeleteCb && ucDeleteCb.checked) || item.isDeletedRef ? ucCommentEl : ucReplaceEl).focus(), 30);
  }

  triggerBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  triggerEditBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openComposerForNew(false);
  });
  triggerDelBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openComposerForNew(true);
  });

  // Safe inline DOM mark rendering & lossless restoration
  function unwrapCustomMark(markEl) {
    if (!markEl || !markEl.parentNode) return;
    const orig = markEl.getAttribute('data-orig-text');
    const parent = markEl.parentNode;
    if (orig !== null) {
      const textNode = document.createTextNode(orig);
      parent.replaceChild(textNode, markEl);
    } else {
      parent.removeChild(markEl);
    }
    if (parent.normalize) parent.normalize();
  }

  function removeMarksForId(noteId) {
    const escId = safeCssEsc(noteId);
    document.querySelectorAll(`.mn-user-mark[data-custom-id="${escId}"]`).forEach(unwrapCustomMark);
  }

  function buildMarkSpan(item, matchedText, isFinalSegment) {
    const isDeleteProp = !item.isDeletedRef && !!item.isDeleteProposal;
    const hasReplace = !isDeleteProp && !!String(item.replacement || '').trim();
    const span = document.createElement('span');
    span.className = 'mn-user-mark ' + (isDeleteProp ? 'is-delete-proposal' : (hasReplace ? 'is-replace' : 'is-comment'));
    span.dataset.customId = item.id;
    span.setAttribute('data-orig-text', matchedText);
    if (isDeleteProp) {
      span.title = T.badgeDelete + (item.comment ? `\n${item.comment}` : '');
      const delEl = document.createElement('span');
      delEl.className = 'mn-user-rep-del';
      delEl.textContent = matchedText;
      span.appendChild(delEl);
      if (isFinalSegment) {
        const pinEl = document.createElement('span');
        pinEl.className = 'mn-user-badge-pin';
        pinEl.textContent = T.pinDelete;
        span.appendChild(pinEl);
      }
    } else if (hasReplace) {
      span.title = `${T.badgeReplace}: ${item.replacement}` + (item.comment ? `\n${item.comment}` : '');
      const delEl = document.createElement('span');
      delEl.className = 'mn-user-rep-del';
      delEl.textContent = matchedText;
      span.appendChild(delEl);
      if (isFinalSegment) {
        const insEl = document.createElement('span');
        insEl.className = 'mn-user-rep-ins';
        insEl.textContent = item.replacement;
        const pinEl = document.createElement('span');
        pinEl.className = 'mn-user-badge-pin';
        pinEl.textContent = T.pinReplace;
        span.appendChild(insEl);
        span.appendChild(pinEl);
      }
    } else {
      span.title = `${T.badgeComment}: ${item.comment}`;
      span.appendChild(document.createTextNode(matchedText));
      if (isFinalSegment) {
        const pinEl = document.createElement('span');
        pinEl.className = 'mn-user-badge-pin';
        pinEl.textContent = T.pinComment;
        span.appendChild(pinEl);
      }
    }
    span.addEventListener('click', (e) => {
      e.stopPropagation();
      focusCustomNote(item.id, false);
    });
    span.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      openComposerForEdit(item.id, span.getBoundingClientRect());
    });
    return span;
  }

  function tryWrapExactTextInContainer(container, item) {
    if (!container || !item.quote) return false;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('.mn-user-mark, .mn-pin, del, script, style, mjx-container, .mp-fig-diff-bar')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    let full = '';
    let n;
    while ((n = walker.nextNode())) {
      const start = full.length;
      full += n.nodeValue;
      nodes.push({ node: n, start, end: full.length });
    }
    if (!full) return false;

    const quote = item.quote;
    let bestIdx = -1;
    let bestScore = -1;
    let searchFrom = 0;
    while (searchFrom < full.length) {
      const idx = full.indexOf(quote, searchFrom);
      if (idx === -1) break;
      let score = 0;
      if (item.prefix) {
        const before = full.slice(Math.max(0, idx - item.prefix.length), idx);
        if (before === item.prefix) score += 3;
        else if (before.endsWith(item.prefix.slice(-8))) score += 1;
      }
      if (item.suffix) {
        const after = full.slice(idx + quote.length, idx + quote.length + item.suffix.length);
        if (after === item.suffix) score += 3;
        else if (after.startsWith(item.suffix.slice(0, 8))) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
      searchFrom = idx + 1;
    }
    if (bestIdx === -1) return false;

    const matchEnd = bestIdx + quote.length;
    // Collect all text node segments overlapped by [bestIdx, matchEnd)
    const segments = [];
    for (let i = 0; i < nodes.length; i++) {
      const entry = nodes[i];
      if (entry.end <= bestIdx) continue;
      if (entry.start >= matchEnd) break;
      const localStart = Math.max(0, bestIdx - entry.start);
      const localEnd = Math.min(entry.node.nodeValue.length, matchEnd - entry.start);
      if (localEnd > localStart) {
        segments.push({ node: entry.node, localStart, localEnd });
      }
    }
    if (!segments.length) return false;

    // Wrap each text segment in-place without disturbing surrounding <ins>, <strong>, <em>, or block elements
    for (let i = segments.length - 1; i >= 0; i--) {
      const seg = segments[i];
      const tNode = seg.node;
      const val = tNode.nodeValue;
      const beforeStr = val.slice(0, seg.localStart);
      const midStr = val.slice(seg.localStart, seg.localEnd);
      const afterStr = val.slice(seg.localEnd);
      const frag = document.createDocumentFragment();
      if (beforeStr) frag.appendChild(document.createTextNode(beforeStr));
      frag.appendChild(buildMarkSpan(item, midStr, i === segments.length - 1));
      if (afterStr) frag.appendChild(document.createTextNode(afterStr));
      tNode.parentNode.replaceChild(frag, tNode);
    }
    return true;
  }

  const unmatchedCustomIds = new Set();

  function getSectionCurrentPlainText(card) {
    if (!card) return '';
    const container = card.querySelector('.math-preview .mp-unified') || card.querySelector('.diff-body');
    if (!container) return '';
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('.mn-pin, .mn-user-badge-pin, del, script, style, mjx-container, .mp-fig-diff-bar')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let out = '';
    let n;
    while ((n = walker.nextNode())) out += n.nodeValue;
    return out;
  }

  function applyMarkToDocument(item) {
    removeMarksForId(item.id);
    unmatchedCustomIds.delete(item.id);
    if (item.isDeletedRef) return false;
    const card = document.getElementById(item.section);
    if (!card) {
      unmatchedCustomIds.add(item.id);
      return false;
    }
    let matched = false;
    // Mark in unified preview
    const mpUnified = card.querySelector('.math-preview .mp-unified');
    if (mpUnified && tryWrapExactTextInContainer(mpUnified, item)) matched = true;
    // Mark in split / stack preview (scan all .mp-split-new cells, fallback to .mp-split-old)
    const splitNewCells = Array.from(card.querySelectorAll('.math-preview .mp-split .mp-split-new'));
    let splitMatched = false;
    for (let i = 0; i < splitNewCells.length; i++) {
      if (tryWrapExactTextInContainer(splitNewCells[i], item)) {
        splitMatched = true;
        matched = true;
        break;
      }
    }
    if (!splitMatched) {
      const splitOldCells = Array.from(card.querySelectorAll('.math-preview .mp-split .mp-split-old'));
      for (let i = 0; i < splitOldCells.length; i++) {
        if (tryWrapExactTextInContainer(splitOldCells[i], item)) {
          matched = true;
          break;
        }
      }
    }
    if (!mpUnified && !splitNewCells.length) {
      const diffBody = card.querySelector('.diff-body');
      if (diffBody && tryWrapExactTextInContainer(diffBody, item)) matched = true;
    }
    if (!matched) unmatchedCustomIds.add(item.id);
    return matched;
  }

  function reconcileAppliedCustomNotes() {
    const list = api.getCustomNotes();
    if (!list.length) return;
    const kept = [];
    let autoPruned = 0;
    list.forEach(item => {
      const rep = String(item.replacement || '').trim();
      if (!rep || item.isDeletedRef) {
        kept.push(item);
        return;
      }
      const card = document.getElementById(item.section);
      const plain = getSectionCurrentPlainText(card);
      if (plain && item.quote && !plain.includes(item.quote) && plain.includes(rep)) {
        autoPruned += 1;
        return;
      }
      kept.push(item);
    });
    if (autoPruned > 0) {
      api.setCustomNotes(kept);
      api.showToast(T.toastAutoPruned(autoPruned));
    }
  }

  function hydrateAllMarks() {
    document.querySelectorAll('.mn-user-mark').forEach(unwrapCustomMark);
    unmatchedCustomIds.clear();
    const list = api.getCustomNotes();
    list.forEach(item => applyMarkToDocument(item));
  }

  function clearActiveCustomHighlight() {
    activeCustomId = null;
    document.querySelectorAll('.mn-user-mark.is-active, .mn-user-card.is-active').forEach(el => el.classList.remove('is-active'));
  }

  function focusCustomNote(noteId, scrollDoc) {
    activeCustomId = noteId;
    document.querySelectorAll('.mn-user-mark.is-active, .mn-user-card.is-active').forEach(el => el.classList.remove('is-active'));
    const escId = safeCssEsc(noteId);
    const marks = Array.from(document.querySelectorAll(`.mn-user-mark[data-custom-id="${escId}"]`));
    const cards = Array.from(document.querySelectorAll(`.mn-user-card[data-custom-id="${escId}"]`));
    marks.forEach(m => m.classList.add('is-active'));
    cards.forEach(c => c.classList.add('is-active'));

    if (scrollDoc) {
      if (window.innerWidth <= 980 && typeof window.__AI_DOC_DIFF_CLOSE_MOBILE_RAIL__ === 'function') {
        window.__AI_DOC_DIFF_CLOSE_MOBILE_RAIL__();
      }
      const list = api.getCustomNotes();
      const item = list.find(x => x.id === noteId);
      if (item && item.section) {
        const secEl = document.getElementById(item.section);
        if (secEl && secEl.tagName === 'DETAILS' && !secEl.open) secEl.open = true;
      }
      const visibleMark = marks.find(m => m.getClientRects && m.getClientRects().length > 0);
      const scrollTarget = visibleMark || (item && item.section ? document.getElementById(item.section) : null);
      if (scrollTarget) {
        const r = scrollTarget.getBoundingClientRect();
        const toolbarH = (document.querySelector('.toolbar')?.offsetHeight || 60) + 28;
        const desiredY = Math.max(0, window.scrollY + r.top - Math.max(toolbarH, Math.round(window.innerHeight * 0.28)));
        window.scrollTo({ top: Math.round(desiredY), behavior: 'smooth' });
      }
    } else if (cards.length) {
      if (dockCollapsed) {
        dockCollapsed = false;
        renderDock();
      }
      if (typeof window.__AI_DOC_DIFF_FOCUS_CUSTOM_THREAD__ === 'function' && window.__AI_DOC_DIFF_FOCUS_CUSTOM_THREAD__(noteId)) {
        return;
      }
      const cardEl = document.querySelector(`.mn-user-card[data-custom-id="${escId}"]`);
      if (cardEl && cardEl.scrollIntoView) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  function buildCardEl(item) {
    const isDelRef = !!item.isDeletedRef;
    const isDeleteProp = !isDelRef && !!item.isDeleteProposal;
    const hasReplace = !isDelRef && !isDeleteProp && !!String(item.replacement || '').trim();
    const isStale = !isDelRef && unmatchedCustomIds.has(item.id);
    const card = document.createElement('article');
    card.className = 'mn-user-card ' + (isDeleteProp ? 'is-delete-proposal' : (hasReplace ? 'is-replace' : 'is-comment')) + (activeCustomId === item.id ? ' is-active' : '');
    card.dataset.customId = item.id;

    const shortQuote = item.quote.length > 80 ? (item.quote.slice(0, 80) + '…') : item.quote;
    const bodyHtml = isDeleteProp
      ? `<div class="mn-user-diff-preview"><span class="mn-user-rep-del">${escHtml(shortQuote)}</span></div>`
        + (item.comment ? `<div class="mn-user-comment-line">${escHtml(item.comment)}</div>` : '')
      : (hasReplace
        ? `<div class="mn-user-diff-preview"><span class="mn-user-rep-del">${escHtml(shortQuote)}</span><span class="mn-user-rep-ins">${escHtml(item.replacement)}</span></div>`
          + (item.comment ? `<div class="mn-user-comment-line">${escHtml(item.comment)}</div>` : '')
        : `<div class="mn-user-quote-line">「${escHtml(shortQuote)}」</div>` + (item.replacement ? `<div class="mn-user-diff-preview"><span class="mn-user-rep-ins">${escHtml(item.replacement)}</span></div>` : '') + (item.comment ? `<div class="mn-user-comment-line">${escHtml(item.comment)}</div>` : ''));
    const kindCls = isDelRef ? 'is-delref' : (isDeleteProp ? 'is-delete-proposal' : (hasReplace ? 'is-replace' : 'is-comment'));
    const kindTxt = isDelRef ? T.badgeDelRef : (isDeleteProp ? T.badgeDelete : (hasReplace ? T.badgeReplace : T.badgeComment));
    const staleHtml = isStale ? `<span class="mn-user-stale-badge">${escHtml(T.staleBadge)}</span>` : '';

    card.innerHTML = `
      <div class="mn-user-card-top">
        <span class="mn-user-kind ${kindCls}">${escHtml(kindTxt)}</span>
        ${staleHtml}
        <span class="mn-user-sec" title="${escHtml(item.secTitle || item.section)}">${escHtml(item.secTitle || item.section)}</span>
      </div>
      ${bodyHtml}
      <div class="mn-user-card-actions">
        <button type="button" class="mn-user-act is-edit">${escHtml(T.btnEdit)}</button>
        <button type="button" class="mn-user-act is-del">${escHtml(T.btnDelete)}</button>
      </div>
    `;

    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (window.getSelection && window.getSelection().toString().trim()) return;
      focusCustomNote(item.id, true);
    });
    card.querySelector('.is-edit').addEventListener('click', (e) => {
      e.stopPropagation();
      openComposerForEdit(item.id, card.getBoundingClientRect());
    });
    card.querySelector('.is-del').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteCustomNote(item.id);
    });
    return card;
  }

  function renderDock() {
    if (!dockEl) return;
    const list = api.getCustomNotes();
    if (!list.length) {
      dockEl.style.display = 'none';
      dockEl.innerHTML = '';
      return;
    }
    dockEl.style.display = '';
    dockEl.classList.toggle('is-collapsed', dockCollapsed);

    const head = document.createElement('div');
    head.className = 'mn-un-dock-head';
    head.innerHTML = `
      <span class="mn-un-dock-title">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        <span>${escHtml(T.dockTitle)}</span>
        <span class="mn-un-dock-cnt">${list.length}</span>
      </span>
      <button type="button" class="mn-un-dock-toggle">${escHtml(dockCollapsed ? T.dockExpand + ' ▾' : T.dockCollapse + ' ▴')}</button>
    `;
    head.addEventListener('click', () => {
      dockCollapsed = !dockCollapsed;
      renderDock();
    });

    const body = document.createElement('div');
    body.className = 'mn-un-dock-list';

    list.forEach(item => {
      body.appendChild(buildCardEl(item));
    });

    dockEl.innerHTML = '';
    dockEl.appendChild(head);
    dockEl.appendChild(body);
  }

  window.__AI_DOC_DIFF_USER_ANNOTATIONS__ = {
    buildCardEl,
    focusCustomNote,
    renderDock,
  };

  function deleteCustomNote(noteId) {
    const list = api.getCustomNotes().filter(x => x.id !== noteId);
    removeMarksForId(noteId);
    api.setCustomNotes(list);
    if (activeCustomId === noteId) activeCustomId = null;
    closeComposer();
    renderDock();
    api.showToast(T.toastDeleted);
  }

  function saveComposer() {
    const list = api.getCustomNotes();
    const existing = editingNoteId ? list.find(x => x.id === editingNoteId) : null;
    const isDelRef = existing ? !!existing.isDeletedRef : !!(pendingSelection && pendingSelection.isDeletedRef);
    const isDeleteProposal = !isDelRef && !!(ucDeleteCb && ucDeleteCb.checked);
    const replacement = isDeleteProposal ? '' : (ucReplaceEl.value || '').trim();
    const comment = (ucCommentEl.value || '').trim();
    if (!isDeleteProposal && !replacement && !comment) {
      ucErrorEl.classList.add('is-show');
      ucReplaceEl.focus();
      return;
    }
    const now = new Date().toISOString();
    let savedItem = null;
    if (editingNoteId) {
      const idx = list.findIndex(x => x.id === editingNoteId);
      if (idx >= 0) {
        savedItem = Object.assign({}, list[idx], { isDeleteProposal, replacement, comment, updatedAt: now });
        list[idx] = savedItem;
      }
    } else if (pendingSelection) {
      savedItem = {
        id: 'cn-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        section: pendingSelection.section,
        secTitle: pendingSelection.secTitle,
        quote: pendingSelection.quote,
        prefix: pendingSelection.prefix,
        suffix: pendingSelection.suffix,
        isDeletedRef: !!pendingSelection.isDeletedRef,
        isDeleteProposal,
        replacement,
        comment,
        createdAt: now,
        updatedAt: now,
      };
      list.push(savedItem);
    }
    if (!savedItem) {
      closeComposer();
      return;
    }
    api.setCustomNotes(list);
    applyMarkToDocument(savedItem);
    dockCollapsed = false;
    activeCustomId = savedItem.id;
    renderDock();
    closeComposer();
    if (window.getSelection) {
      try { window.getSelection().removeAllRanges(); } catch (_) {}
    }
    api.showToast(isDeleteProposal ? T.toastSavedDelete : (replacement ? T.toastSavedEdit : T.toastSavedNote));
  }

  ucSaveBtn.addEventListener('click', saveComposer);
  ucCancelBtn.addEventListener('click', closeComposer);
  ucCloseBtn.addEventListener('click', closeComposer);
  ucDeleteBtn.addEventListener('click', () => {
    if (editingNoteId) deleteCustomNote(editingNoteId);
  });

  composerEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeComposer();
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      saveComposer();
    }
  });
  document.addEventListener('mousedown', (e) => {
    if (composerEl.classList.contains('is-open') && !e.target.closest('#mn-user-composer, #mn-user-trigger')) {
      closeComposer();
    }
    if (activeCustomId && !e.target.closest('.mn-user-mark, .mn-user-card, #mn-user-composer, #mn-user-trigger')) {
      clearActiveCustomHighlight();
    }
  });

  // Initial hydration after DOM ready: auto-prune already-applied hand-edits first
  reconcileAppliedCustomNotes();
  hydrateAllMarks();
  renderDock();
})();
