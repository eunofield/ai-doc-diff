/* === 08-tooltips-shortcuts.js: Accessible tooltips, menu keyboard nav & layered Escape === */
  (function initCustomTooltips() {
    const tip = document.createElement('div');
    tip.id = 'ui-tip-pop';
    tip.className = 'ui-tip-pop';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    let timer = null;
    let currentTarget = null;

    const hideTip = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      if (currentTarget && currentTarget.getAttribute('aria-describedby') === 'ui-tip-pop') {
        currentTarget.removeAttribute('aria-describedby');
      }
      currentTarget = null;
      tip.classList.remove('show');
    };

    const showTipFor = (el) => {
      const text = el.getAttribute('data-tip');
      if (!text) return;
      tip.textContent = text;
      tip.style.left = '0px';
      tip.style.top = '0px';
      tip.classList.add('show');
      el.setAttribute('aria-describedby', 'ui-tip-pop');
      const r = el.getBoundingClientRect();
      const tw = tip.offsetWidth;
      const th = tip.offsetHeight;
      let left = r.left + (r.width - tw) / 2;
      left = Math.max(10, Math.min(window.innerWidth - tw - 10, left));
      let top = r.bottom + 8;
      if (top + th > window.innerHeight - 10) top = Math.max(10, r.top - th - 8);
      tip.style.left = Math.round(left) + 'px';
      tip.style.top = Math.round(top) + 'px';
    };

    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest ? e.target.closest('[data-tip]') : null;
      if (el === currentTarget) return;
      hideTip();
      if (!el) return;
      currentTarget = el;
      timer = setTimeout(() => {
        if (currentTarget === el && document.body.contains(el)) showTipFor(el);
      }, 250);
    });
    document.addEventListener('mouseout', (e) => {
      if (!currentTarget) return;
      const related = e.relatedTarget;
      if (!related || !currentTarget.contains(related)) hideTip();
    });
    document.addEventListener('focusin', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (!el) return;
      hideTip();
      currentTarget = el;
      timer = setTimeout(() => {
        if (currentTarget === el && document.body.contains(el)) showTipFor(el);
      }, 150);
    });
    document.addEventListener('focusout', hideTip);
    document.addEventListener('pointerdown', hideTip, true);
    window.addEventListener('scroll', hideTip, true);
    window.addEventListener('blur', hideTip);
  })();

  // Keyboard navigation for toolbar dropdown menus (#tb-layout-menu, #mn-view-toggle)
  function wireMenuKeyboard(menuId, closeFn) {
    const menu = document.getElementById(menuId);
    if (!menu) return;
    menu.addEventListener('keydown', (e) => {
      const items = Array.from(menu.querySelectorAll('[role="menuitemradio"], [role="menuitem"]'));
      if (!items.length) return;
      const cur = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(cur + 1 + items.length) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(cur - 1 + items.length) % items.length].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeFn(false, true);
      }
    });
  }
  wireMenuKeyboard('tb-layout-menu', setLayoutMenuOpen);
  wireMenuKeyboard('mn-view-toggle', setMnViewMenuOpen);

  // Single coordinated Escape handler: closes ONLY the topmost active layer
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const handoffBackdrop = document.getElementById('ai-handoff-backdrop');
    if (handoffBackdrop && handoffBackdrop.classList.contains('is-open')) return;
    if (layoutWrap && layoutWrap.classList.contains('is-open')) {
      setLayoutMenuOpen(false, true);
      return;
    }
    if (mnViewDropdownWrap && mnViewDropdownWrap.classList.contains('is-open')) {
      setMnViewMenuOpen(false, true);
      return;
    }
    const bodyDd = document.getElementById('body-search-dropdown');
    if (bodyDd && bodyDd.classList.contains('is-open')) {
      bodyDd.classList.remove('is-open');
      return;
    }
    if (mnSearchDropdown && mnSearchDropdown.classList.contains('is-open')) {
      closeMnSearchDropdown();
      return;
    }
    if (document.body.classList.contains('mn-filters-open')) {
      setSearchDrawerOpen(false);
      return;
    }
    if (floatPop && floatPop.classList.contains('is-open')) {
      closeFloatPop();
      return;
    }
    if (document.body.classList.contains('sidebar-open') && !isSidebarDockedViewport()) {
      setSidebarOpen(false, true);
      return;
    }
    if (activeThreadId) {
      enterThreadAt('', 0, false);
      return;
    }
    if (pinnedNoteId) {
      pinnedNoteId = null;
      clearHighlight();
    }
  });

  // Smart copy in rendered preview (.math-preview / .mn-card):
  // restores original TeX source for MathJax formulas, strips UI pins/badges,
  // and drops struck-through <del> text when copying mixed inline diffs.
  function stampMathJaxSource(rootEl) {
    const doc = window.MathJax && window.MathJax.startup && window.MathJax.startup.document;
    if (!doc || typeof doc.getMathItemsWithin !== 'function') return;
    try {
      const items = doc.getMathItemsWithin(rootEl || document.body);
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const el = item && item.typesetRoot;
        if (!el) continue;
        const tex = typeof item.math === 'string' ? item.math.trim() : '';
        if (!tex) continue;
        if (!el.hasAttribute('data-raw-tex')) {
          el.setAttribute('data-raw-tex', tex);
          if (item.display) el.setAttribute('data-raw-display', '1');
        }
        if (!el.querySelector(':scope > .mjx-tex-sel')) {
          const selSpan = document.createElement('span');
          selSpan.className = 'mjx-tex-sel';
          selSpan.textContent = item.display ? `$$${tex}$$` : `$${tex}$`;
          el.appendChild(selSpan);
        }
      }
    } catch (_) {}
  }
  window.__AI_DOC_DIFF_STAMP_MATH__ = stampMathJaxSource;
  function scheduleStampMathJax(retriesLeft) {
    const mj = window.MathJax;
    if (mj && mj.startup && mj.startup.promise) {
      mj.startup.promise.then(() => stampMathJaxSource(document.body)).catch(() => {});
      return;
    }
    if (retriesLeft > 0) {
      setTimeout(() => scheduleStampMathJax(retriesLeft - 1), 150);
    }
  }
  scheduleStampMathJax(40);
  window.addEventListener('load', () => scheduleStampMathJax(20));
  document.addEventListener('mousedown', (e) => {
    const host = e.target && e.target.closest ? e.target.closest('.math-preview, .mn-card') : null;
    if (host) stampMathJaxSource(host);
  }, true);

  function syncSelectedMathHighlight() {
    document.querySelectorAll('mjx-container.mjx-is-selected').forEach(el => el.classList.remove('mjx-is-selected'));
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const commonNode = range.commonAncestorContainer;
    const commonEl = commonNode && commonNode.nodeType === 1 ? commonNode : (commonNode && commonNode.parentElement);
    if (!commonEl || !commonEl.closest) return;
    const singleMjx = commonEl.closest('mjx-container');
    if (singleMjx) {
      singleMjx.classList.add('mjx-is-selected');
      return;
    }
    const host = commonEl.closest('.math-preview, .mn-card') || commonEl;
    if (!host.querySelectorAll) return;
    host.querySelectorAll('mjx-container').forEach(mjx => {
      try {
        if (range.intersectsNode(mjx)) mjx.classList.add('mjx-is-selected');
      } catch (_) {}
    });
  }
  document.addEventListener('selectionchange', syncSelectedMathHighlight);

  function extractCleanRenderedCopyText(frag, opts) {
    const wrap = document.createElement('div');
    wrap.appendChild(frag);
    wrap.querySelectorAll('.mn-pin, .mp-block-head, .mp-chip, .mp-fold > summary, .mp-fig-toolbar, .mp-fig-controls, mjx-assistive-mml').forEach(el => el.remove());
    if (opts && opts.stripDel) {
      wrap.querySelectorAll('del').forEach(el => el.remove());
    }
    wrap.querySelectorAll('mjx-container[data-raw-tex]').forEach(el => {
      const tex = el.getAttribute('data-raw-tex') || '';
      const isDisplay = el.getAttribute('data-raw-display') === '1';
      const replacement = isDisplay ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
      el.replaceWith(document.createTextNode(replacement));
    });
    wrap.querySelectorAll('br').forEach(br => br.replaceWith(document.createTextNode('\n')));
    const blockSel = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, tr, .mp-para, .mp-block, .mp-math-ins, .mp-math-del';
    const blocks = Array.from(wrap.querySelectorAll(blockSel));
    blocks.forEach((blk, idx) => {
      if (idx > 0 && blk.previousSibling) {
        blk.parentNode.insertBefore(document.createTextNode('\n\n'), blk);
      }
    });
    return (wrap.textContent || '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  document.addEventListener('copy', (e) => {
    if (!e.clipboardData) return;
    const tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('input, textarea, [contenteditable="true"]')) return;
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const commonNode = range.commonAncestorContainer;
    const commonEl = commonNode && commonNode.nodeType === 1 ? commonNode : (commonNode && commonNode.parentElement);
    if (!commonEl || !commonEl.closest) return;
    const renderedHost = commonEl.closest('.math-preview, .mn-card');
    const spansPreview = !renderedHost && !!(commonEl.querySelector && commonEl.querySelector('.math-preview'));
    if (!renderedHost && !spansPreview) return;

    stampMathJaxSource(renderedHost || commonEl);

    const singleMjx = commonEl.closest('mjx-container[data-raw-tex]');
    if (singleMjx) {
      const tex = singleMjx.getAttribute('data-raw-tex') || '';
      if (tex) {
        const isDisplay = singleMjx.getAttribute('data-raw-display') === '1';
        e.clipboardData.setData('text/plain', isDisplay ? `$$\n${tex}\n$$` : `$${tex}$`);
        e.preventDefault();
        return;
      }
    }

    const inUnified = !!commonEl.closest('.mp-unified');
    const intentionallyInDel = !!commonEl.closest('del, .mp-math-del, .mp-split-old');
    const cleaned = extractCleanRenderedCopyText(range.cloneContents(), {
      stripDel: inUnified && !intentionallyInDel,
    });
    if (cleaned) {
      e.clipboardData.setData('text/plain', cleaned);
      e.preventDefault();
    }
  });
})();
