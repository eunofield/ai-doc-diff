/* === 07-body-search.js: Unified body-text & margin-note search with scope dropdown and fold auto-expansion === */
  (function initBodySearch() {
    const bar = document.getElementById('body-search-bar');
    const input = document.getElementById('body-search-input');
    const countEl = document.getElementById('body-search-count');
    const prevBtn = document.getElementById('body-search-prev');
    const nextBtn = document.getElementById('body-search-next');
    const closeBtn = document.getElementById('body-search-close');
    const dropdown = document.getElementById('body-search-dropdown');
    const scopeWrap = document.getElementById('search-scope-wrap');
    const scopeBtn = document.getElementById('search-scope-btn');
    const scopeLbl = document.getElementById('search-scope-lbl');
    const scopeMenu = document.getElementById('search-scope-menu');
    if (!bar || !input) return;

    const isEn = (document.documentElement.lang || 'zh-CN').toLowerCase().startsWith('en');
    let activeScope = 'body'; // 'body' | 'notes'
    let hits = [];
    let idx = -1;
    let lastQuery = '';

    const setScopeMenuOpen = (open) => {
      if (!scopeWrap || !scopeBtn) return;
      scopeWrap.classList.toggle('is-open', !!open);
      scopeBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    const syncScopeUI = () => {
      bar.classList.toggle('is-notes-scope', activeScope === 'notes');
      if (scopeLbl) {
        scopeLbl.textContent = activeScope === 'notes'
          ? (isEn ? 'Notes' : '旁注')
          : (isEn ? 'Text' : '正文');
      }
      input.placeholder = activeScope === 'notes'
        ? (isEn ? 'Search notes…' : '搜索旁注…')
        : (isEn ? 'Search text…' : '搜索正文…');
      if (scopeMenu) {
        scopeMenu.querySelectorAll('.search-scope-opt').forEach(opt => {
          const on = opt.dataset.scope === activeScope;
          opt.classList.toggle('active', on);
          opt.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
    };

    const buildSnippetHtml = (text, q) => {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      const pos = clean.toLowerCase().indexOf(q);
      if (pos < 0) return escapeHtml(clean.slice(0, 100));
      const start = Math.max(0, pos - 28);
      const end = Math.min(clean.length, pos + q.length + 52);
      const pre = (start > 0 ? '…' : '') + escapeHtml(clean.slice(start, pos));
      const mid = `<mark class="search-kw-hl">${escapeHtml(clean.slice(pos, pos + q.length))}</mark>`;
      const post = escapeHtml(clean.slice(pos + q.length, end)) + (end < clean.length ? '…' : '');
      return pre + mid + post;
    };

    const unwrapKeywordMarks = () => {
      document.querySelectorAll('mark.body-search-kw-active').forEach(mk => {
        const parent = mk.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(mk.textContent || ''), mk);
          parent.normalize();
        }
      });
    };

    const highlightKeywordInNode = (root, q) => {
      if (!root || !q) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const p = node.parentElement;
          if (!p || p.closest('script, style, mjx-container, .MathJax, .mn-pin')) return NodeFilter.FILTER_REJECT;
          return node.nodeValue.toLowerCase().indexOf(q) !== -1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
      });
      const textNodes = [];
      let n;
      while ((n = walker.nextNode())) textNodes.push(n);
      textNodes.forEach(tn => {
        const val = tn.nodeValue;
        const lower = val.toLowerCase();
        let cur = 0;
        const frag = document.createDocumentFragment();
        let pos;
        while ((pos = lower.indexOf(q, cur)) !== -1) {
          if (pos > cur) frag.appendChild(document.createTextNode(val.slice(cur, pos)));
          const mk = document.createElement('mark');
          mk.className = 'body-search-kw-active';
          mk.textContent = val.slice(pos, pos + q.length);
          frag.appendChild(mk);
          cur = pos + q.length;
        }
        if (cur < val.length) frag.appendChild(document.createTextNode(val.slice(cur)));
        if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
      });
    };

    const closeDropdown = () => {
      if (dropdown) dropdown.classList.remove('is-open');
      input.setAttribute('aria-expanded', 'false');
    };

    const renderDropdown = (q) => {
      if (!dropdown) return;
      if (!q) {
        dropdown.innerHTML = '';
        closeDropdown();
        return;
      }
      if (!hits.length) {
        dropdown.innerHTML = `<div class="search-dd-empty">未在正文中找到 “${escapeHtml(q)}”</div>`;
        dropdown.classList.add('is-open');
        input.setAttribute('aria-expanded', 'true');
        return;
      }
      const capped = hits.slice(0, 100);
      const capNote = hits.length > capped.length ? `（显示前 ${capped.length} 处）` : '';
      const head = `<div class="search-dd-head"><span>正文共匹配 ${hits.length} 处${capNote}</span><span>Esc 关闭</span></div>`;
      const itemsHtml = capped.map((el, i) => {
        const sec = el.closest('details.file-card');
        const secTitle = sec ? (sec.querySelector('summary h2')?.textContent || sec.id || '正文') : '正文';
        const activeCls = i === idx ? ' is-active' : '';
        return `<button type="button" role="option" class="search-dd-item${activeCls}" data-hit-idx="${i}">
          <div class="search-dd-meta"><span class="search-dd-badge">${i + 1}</span><span class="search-dd-sec">${escapeHtml(secTitle)}</span></div>
          <div class="search-dd-snip">${buildSnippetHtml(el.textContent || '', q)}</div>
        </button>`;
      }).join('');
      dropdown.innerHTML = head + itemsHtml;
      dropdown.classList.add('is-open');
      input.setAttribute('aria-expanded', 'true');
      dropdown.querySelectorAll('.search-dd-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          focusHit(Number(btn.dataset.hitIdx), true);
          closeDropdown();
        });
      });
    };

    const clearHits = () => {
      unwrapKeywordMarks();
      hits.forEach(el => el.classList.remove('body-search-hit', 'body-search-current'));
      hits = [];
      idx = -1;
      lastQuery = '';
      if (countEl) countEl.textContent = '0/0';
      if (dropdown) { dropdown.innerHTML = ''; closeDropdown(); }
    };

    const focusHit = (newIdx, doScroll = true) => {
      if (!hits.length) return;
      unwrapKeywordMarks();
      hits.forEach(el => el.classList.remove('body-search-current'));
      idx = ((newIdx % hits.length) + hits.length) % hits.length;
      const target = hits[idx];
      const sec = target.closest('details.file-card');
      if (sec && !sec.open) sec.open = true;
      let p = target.parentElement;
      while (p) {
        if (p.tagName === 'DETAILS' && !p.open) p.open = true;
        p = p.parentElement;
      }
      target.classList.add('body-search-current');
      highlightKeywordInNode(target, lastQuery);
      if (doScroll) {
        const firstMark = target.querySelector('mark.body-search-kw-active') || target;
        firstMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (countEl) countEl.textContent = `${idx + 1}/${hits.length}`;
      if (dropdown && dropdown.classList.contains('is-open')) {
        dropdown.querySelectorAll('.search-dd-item').forEach((item, i) => {
          item.classList.toggle('is-active', i === idx);
        });
      }
    };

    const getBodySearchSelector = () => {
      const isCleanRead = document.body.classList.contains('clean-read');
      const isSplit = document.body.classList.contains('layout-split');
      if (!isCleanRead) {
        if (isSplit) return '.diff-body.mode-split .sp-cell, .diff-body.mode-split .sp-fold-para';
        return document.body.classList.contains('show-full') ? '.diff-body.mode-full' : '.diff-body.mode-compact';
      }
      return isSplit
        ? '.math-preview .mp-split p, .math-preview .mp-split li, .math-preview .mp-split h3, .math-preview .mp-split h4, .math-preview .mp-split td, .math-preview .mp-split blockquote, .math-preview .mp-split pre'
        : '.math-preview .mp-unified p, .math-preview .mp-unified li, .math-preview .mp-unified h3, .math-preview .mp-unified h4, .math-preview .mp-unified td, .math-preview .mp-unified blockquote, .math-preview .mp-unified pre';
    };

    const runSearch = () => {
      const rawQ = input.value;
      const q = rawQ.trim().toLowerCase();
      bar.classList.toggle('has-query', !!q);
      if (activeScope === 'notes') {
        clearHits();
        lastQuery = q;
        const api = window.__AI_DOC_DIFF_NOTE_SEARCH__;
        if (api) {
          api.setQuery(rawQ);
          if (q) {
            const c = api.getCounts(rawQ);
            if (countEl) countEl.textContent = `${c.matched}/${c.total}`;
            api.renderDropdown(dropdown, rawQ, () => closeDropdown());
            input.setAttribute('aria-expanded', 'true');
          } else {
            if (countEl) countEl.textContent = '0/0';
            closeDropdown();
          }
        }
        return;
      }
      clearHits();
      lastQuery = q;
      if (!q) return;
      const scope = getBodySearchSelector();
      const nodes = document.querySelectorAll(`details.file-card .card-diff-col ${scope}`);
      nodes.forEach(el => {
        if ((el.textContent || '').toLowerCase().indexOf(q) !== -1) {
          el.classList.add('body-search-hit');
          hits.push(el);
        }
      });
      if (countEl) countEl.textContent = hits.length ? `0/${hits.length}` : '0/0';
      renderDropdown(q);
    };

    const resetSearch = () => {
      input.value = '';
      bar.classList.remove('has-query');
      clearHits();
      if (activeScope === 'notes' && window.__AI_DOC_DIFF_NOTE_SEARCH__) {
        window.__AI_DOC_DIFF_NOTE_SEARCH__.setQuery('');
      }
      input.blur();
    };

    window.__AI_DOC_DIFF_CLEAR_NOTE_SEARCH__ = () => {
      if (activeScope === 'notes') {
        input.value = '';
        bar.classList.remove('has-query');
        lastQuery = '';
        if (countEl) countEl.textContent = '0/0';
        closeDropdown();
      }
    };

    const switchScope = (nextScope) => {
      if (nextScope !== 'body' && nextScope !== 'notes') return;
      if (nextScope === activeScope) { setScopeMenuOpen(false); return; }
      if (activeScope === 'notes' && window.__AI_DOC_DIFF_NOTE_SEARCH__) {
        window.__AI_DOC_DIFF_NOTE_SEARCH__.setQuery('');
      } else {
        clearHits();
      }
      activeScope = nextScope;
      syncScopeUI();
      setScopeMenuOpen(false);
      if (input.value.trim()) runSearch();
      input.focus();
    };

    if (scopeBtn) {
      scopeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeDropdown();
        setScopeMenuOpen(!(scopeWrap && scopeWrap.classList.contains('is-open')));
      });
    }
    if (scopeMenu) {
      scopeMenu.addEventListener('click', (e) => {
        const opt = e.target.closest('.search-scope-opt');
        if (!opt) return;
        e.stopPropagation();
        switchScope(opt.dataset.scope || 'body');
      });
    }

    if (closeBtn) closeBtn.addEventListener('click', resetSearch);
    if (nextBtn) nextBtn.addEventListener('click', () => focusHit(idx < 0 ? 0 : idx + 1, true));
    if (prevBtn) prevBtn.addEventListener('click', () => focusHit(idx < 0 ? hits.length - 1 : idx - 1, true));
    input.addEventListener('input', debounce(runSearch, 120));
    input.addEventListener('focus', () => {
      setScopeMenuOpen(false);
      if (lastQuery && dropdown && dropdown.innerHTML) {
        dropdown.classList.add('is-open');
        input.setAttribute('aria-expanded', 'true');
      }
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (activeScope === 'notes') {
          const first = dropdown && dropdown.querySelector('.search-dd-item');
          if (first) first.click();
        } else if (hits.length) {
          focusHit(idx < 0 ? 0 : (e.shiftKey ? idx - 1 : idx + 1), true);
          closeDropdown();
        }
      } else if (e.key === 'ArrowDown' && dropdown && dropdown.classList.contains('is-open')) {
        e.preventDefault();
        const first = dropdown.querySelector('.search-dd-item');
        if (first) first.focus();
      } else if (e.key === 'Escape') {
        if (scopeWrap && scopeWrap.classList.contains('is-open')) {
          e.stopPropagation();
          setScopeMenuOpen(false);
        } else if (dropdown && dropdown.classList.contains('is-open')) {
          e.stopPropagation();
          closeDropdown();
        } else if (lastQuery) {
          e.stopPropagation();
          resetSearch();
        }
      }
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#body-search-bar')) {
        closeDropdown();
        setScopeMenuOpen(false);
      }
    });
    document.querySelectorAll('[data-layout], #btn-show-source, [data-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (lastQuery && activeScope === 'body') setTimeout(runSearch, 20);
      });
    });
    syncScopeUI();
  })();
