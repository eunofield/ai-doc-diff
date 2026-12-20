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
})();
