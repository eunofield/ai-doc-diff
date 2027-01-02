/* === 17-guide-lines.js: Bidirectional SVG guide lines & clickable 1/2/3 index badges === */
(function initGuideLines() {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const cssEsc = (s) => (window.CSS && typeof window.CSS.escape === 'function')
    ? window.CSS.escape(String(s))
    : String(s).replace(/["\\]/g, '\\$&');

  const isEn = () => (document.documentElement.lang || 'zh-CN').toLowerCase().startsWith('en');
  const prefersReducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Create persistent fixed overlay layers (pointer-events: none; only badges capture clicks)
  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.classList.add('mn-guide-svg');
  svgEl.setAttribute('aria-hidden', 'true');
  document.body.appendChild(svgEl);

  const nodesEl = document.createElement('div');
  nodesEl.className = 'mn-guide-nodes';
  nodesEl.setAttribute('aria-label', isEn() ? 'Change location guide links' : '修改位置引導索引');
  document.body.appendChild(nodesEl);

  // Active state: null | { mode: 'note-to-body', noteId } | { mode: 'body-to-cards', anchorEl, noteIds }
  let state = null;
  let rafId = 0;

  function getBridge() {
    return window.__AI_DOC_DIFF_GUIDE_BRIDGE__ || null;
  }

  function getDrawerEl() {
    return document.getElementById('mn-search-drawer');
  }

  function getListEl() {
    return document.getElementById('mn-search-list');
  }

  function getToolbarBottom() {
    const tb = document.querySelector('.toolbar');
    if (!tb) return 56;
    const r = tb.getBoundingClientRect();
    return r.height > 0 ? Math.max(0, r.bottom) : 56;
  }

  function isRailActive() {
    if (!document.body.classList.contains('margin-notes-on')) return false;
    const drawer = getDrawerEl();
    if (!drawer) return false;
    const r = drawer.getBoundingClientRect();
    return r.width > 20 && r.height > 20;
  }

  function isBottomDock() {
    return window.innerWidth <= 720;
  }

  function findCardEl(noteId) {
    const esc = cssEsc(noteId);
    return document.querySelector(`#mn-search-list .mn-card[data-note-id="${esc}"]`)
      || document.querySelector(`#mn-search-list .mn-search-item[data-note-id="${esc}"]`);
  }

  function getNoteColor(noteId) {
    const bridge = getBridge();
    if (bridge && typeof bridge.getNoteMeta === 'function') {
      const meta = bridge.getNoteMeta(noteId);
      if (meta && meta.colorIdx !== undefined && meta.colorIdx !== null) return String(meta.colorIdx);
    }
    const card = findCardEl(noteId);
    if (card && card.dataset.color !== undefined) return card.dataset.color;
    return '1';
  }

  function getNoteTitle(noteId) {
    const bridge = getBridge();
    if (bridge && typeof bridge.getNoteMeta === 'function') {
      const meta = bridge.getNoteMeta(noteId);
      if (meta && meta.title) return meta.title;
    }
    return '';
  }

  function isElVisible(el) {
    if (!el || !el.isConnected) return false;
    const rects = el.getClientRects ? el.getClientRects() : null;
    if (!rects || rects.length === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  }

  // Collect deduplicated logical body targets for a noteId in the currently active view.
  // Each .mn-scope in the active view represents 1 logical contiguous edit region (never split
  // into separate targets for .mn-scope/.mn-pin header vs. inner <p>/<li>/<ins>/<del>).
  // In split view, prefer the post-edit column (.mp-split-new / .sp-cell-new), falling back to old side only if pure deletion.
  function collectBodyTargetsForNote(noteId) {
    const esc = cssEsc(noteId);
    const isSplit = document.body.classList.contains('layout-split');
    const isCleanRead = document.body.classList.contains('clean-read');
    const modeSel = document.body.classList.contains('show-full') ? '.mode-full' : '.mode-compact';

    const matchScope = (sc) => {
      const ids = sc.dataset.noteIds ? sc.dataset.noteIds.split(',').map(s => s.trim()) : [String(sc.dataset.noteId || '').trim()];
      return ids.includes(String(noteId));
    };
    const isNotDrawer = (el) => !el.closest('#mn-search-drawer, .mn-float-pop, .mn-card, .mn-search-item');
    const isOldSplitCol = (el) => !!el.closest('.mp-split-old, .sp-cell-old, .diff-old-col, .split-old');
    const CONTENT_MARK_SEL = `ins[data-note-id="${esc}"], del[data-note-id="${esc}"], .mn-inline-mark[data-note-id="${esc}"], .mp-math-ins[data-note-id="${esc}"], .mp-math-del[data-note-id="${esc}"], .sp-ins[data-note-id="${esc}"], .sp-del[data-note-id="${esc}"]`;

    let rootSels = [];
    if (isCleanRead) {
      rootSels = [isSplit ? '.math-preview .mp-split' : '.math-preview .mp-unified'];
    } else if (isSplit) {
      rootSels = ['.mode-split'];
      if (document.body.classList.contains('show-math')) rootSels.push('.math-preview .mp-split');
    } else {
      rootSels = [modeSel];
    }

    let scopes = [];
    for (const rootSel of rootSels) {
      const found = Array.from(document.querySelectorAll(`${rootSel} .mn-scope`))
        .filter(el => isNotDrawer(el) && matchScope(el) && isElVisible(el));
      if (found.length) {
        scopes = found;
        break;
      }
    }
    if (!scopes.length && !isCleanRead && !isSplit) {
      scopes = Array.from(document.querySelectorAll('.mn-scope'))
        .filter(el => isNotDrawer(el) && matchScope(el) && isElVisible(el));
    }

    const targets = [];
    const coveredScopes = new Set(scopes);

    // 1 target per matched .mn-scope; measure its inner content marks (excluding .mn-pin / scope bar)
    scopes.forEach(scope => {
      let innerMarks = Array.from(scope.querySelectorAll(CONTENT_MARK_SEL))
        .filter(el => isElVisible(el) && !el.closest('.mn-split-scope-bar'));
      if (isSplit && innerMarks.length) {
        const postMarks = innerMarks.filter(el => !isOldSplitCol(el));
        if (postMarks.length) innerMarks = postMarks;
      }

      let measureEls = innerMarks;
      if (!measureEls.length) {
        // Fallback to non-header content children of .mn-scope (e.g. .mp-block / .mp-split-row / .sp-row)
        let contentKids = Array.from(scope.children).filter(ch => !ch.classList.contains('mn-split-scope-bar') && !ch.classList.contains('mn-pin') && isElVisible(ch));
        if (isSplit && contentKids.length) {
          const postCells = [];
          contentKids.forEach(ch => {
            ch.querySelectorAll('.mp-split-new, .sp-cell-new').forEach(c => { if (isElVisible(c)) postCells.push(c); });
          });
          if (postCells.length) contentKids = postCells;
        }
        measureEls = contentKids.length ? contentKids : [scope];
      }

      let top = Infinity, bottom = -Infinity, right = -Infinity;
      measureEls.forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return;
        if (r.top < top) top = r.top;
        if (r.bottom > bottom) bottom = r.bottom;
        if (r.right > right) right = r.right;
      });
      if (!isFinite(top)) return;
      const scopeRect = scope.getBoundingClientRect();
      const edgeX = Math.max(right, scopeRect.right);
      const docY = window.scrollY + top;
      targets.push({
        el: scope,
        focusEl: innerMarks[0] || measureEls[0] || scope,
        top,
        bottom,
        centerY: (top + bottom) / 2,
        edgeX,
        docY,
      });
    });

    // Fallback: collect any orphan content marks not inside a matched .mn-scope
    const primaryRoot = rootSels[0] || '';
    let orphanMarks = Array.from(document.querySelectorAll(primaryRoot ? `${primaryRoot} [data-note-id="${esc}"]` : `[data-note-id="${esc}"]`))
      .filter(el => isNotDrawer(el) && isElVisible(el)
        && !el.classList.contains('mn-scope')
        && !el.classList.contains('mn-pin')
        && !el.closest('.mn-split-scope-bar')
        && !coveredScopes.has(el.closest('.mn-scope')));
    if (isSplit && orphanMarks.length) {
      const postOrphans = orphanMarks.filter(el => !isOldSplitCol(el));
      if (postOrphans.length) orphanMarks = postOrphans;
    }
    if (orphanMarks.length) {
      const orphanGroups = new Map();
      orphanMarks.forEach(el => {
        const anchor = el.closest('.mn-scope, .mp-split-new, .mp-split-row, .mp-block, p, li, tr, blockquote, .diff-row, .hunk-line') || el;
        if (!orphanGroups.has(anchor)) orphanGroups.set(anchor, []);
        orphanGroups.get(anchor).push(el);
      });
      orphanGroups.forEach((els, anchor) => {
        let top = Infinity, bottom = -Infinity, right = -Infinity;
        els.forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) return;
          if (r.top < top) top = r.top;
          if (r.bottom > bottom) bottom = r.bottom;
          if (r.right > right) right = r.right;
        });
        if (!isFinite(top)) return;
        const anchorRect = anchor.getBoundingClientRect();
        const edgeX = Math.max(right, anchorRect.right);
        const docY = window.scrollY + top;
        targets.push({
          el: anchor,
          focusEl: els[0] || anchor,
          top,
          bottom,
          centerY: (top + bottom) / 2,
          edgeX,
          docY,
        });
      });
    }

    // Sort top-to-bottom in reading order & merge targets within 14px vertically (same line)
    targets.sort((a, b) => a.docY - b.docY);
    const merged = [];
    targets.forEach(t => {
      const prev = merged[merged.length - 1];
      if (prev && Math.abs(t.docY - prev.docY) < 14 && t.el.closest('section, details') === prev.el.closest('section, details')) {
        prev.bottom = Math.max(prev.bottom, t.bottom);
        prev.centerY = (prev.top + prev.bottom) / 2;
        prev.edgeX = Math.max(prev.edgeX, t.edgeX);
      } else {
        merged.push(t);
      }
    });
    return merged;
  }

  function flashElement(el) {
    if (!el || !el.classList) return;
    el.classList.remove('mn-guide-flash');
    void el.offsetWidth;
    el.classList.add('mn-guide-flash');
    setTimeout(() => {
      if (el && el.classList) el.classList.remove('mn-guide-flash');
    }, 750);
  }

  function scrollToBodyTarget(target) {
    if (!target || !target.el || !target.el.isConnected) return;
    const det = target.el.closest('details');
    if (det && !det.open) det.open = true;
    const r = target.el.getBoundingClientRect();
    const tbBottom = getToolbarBottom();
    const bottomDockH = isBottomDock() && isRailActive() ? getDrawerEl().getBoundingClientRect().height : 0;
    const usableH = Math.max(120, window.innerHeight - tbBottom - bottomDockH);
    const desiredY = Math.max(0, window.scrollY + r.top - tbBottom - Math.round(usableH * 0.28));
    window.scrollTo({
      top: Math.round(desiredY),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
    setTimeout(() => {
      flashElement(target.focusEl || target.el);
      scheduleRedraw();
    }, prefersReducedMotion() ? 20 : 320);
  }

  // De-overlap a list of vertical badge Y positions within [minY, maxY]
  function spreadVertical(items, minY, maxY, minGap) {
    if (items.length <= 1) return;
    items.sort((a, b) => a.badgeY - b.badgeY);
    for (let i = 1; i < items.length; i++) {
      if (items[i].badgeY - items[i - 1].badgeY < minGap) {
        items[i].badgeY = items[i - 1].badgeY + minGap;
      }
    }
    const last = items[items.length - 1];
    if (last.badgeY > maxY) {
      const shift = last.badgeY - maxY;
      items.forEach(it => { it.badgeY -= shift; });
    }
    for (let i = items.length - 2; i >= 0; i--) {
      if (items[i + 1].badgeY - items[i].badgeY < minGap) {
        items[i].badgeY = items[i + 1].badgeY - minGap;
      }
    }
    items.forEach(it => {
      it.badgeY = Math.max(minY, Math.min(maxY, it.badgeY));
    });
  }

  function clearDOM() {
    svgEl.innerHTML = '';
    nodesEl.innerHTML = '';
  }

  function addSvgPath(d, colorIdx, isOffscreen) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('data-color', colorIdx);
    p.classList.add('mn-guide-path');
    if (isOffscreen) p.classList.add('is-offscreen');
    svgEl.appendChild(p);
    return p;
  }

  function addSvgTick(x, y1, y2, colorIdx) {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(Math.round(x)));
    line.setAttribute('y1', String(Math.round(y1)));
    line.setAttribute('x2', String(Math.round(x)));
    line.setAttribute('y2', String(Math.round(y2)));
    line.setAttribute('data-color', colorIdx);
    line.classList.add('mn-guide-tick');
    svgEl.appendChild(line);
  }

  function addSvgDot(x, y, colorIdx) {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('cx', String(Math.round(x)));
    c.setAttribute('cy', String(Math.round(y)));
    c.setAttribute('r', '3.5');
    c.setAttribute('data-color', colorIdx);
    c.classList.add('mn-guide-dot');
    svgEl.appendChild(c);
  }

  function addBadgeNode(opts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mn-guide-node' + (opts.isOffscreen ? ' is-offscreen' : '');
    btn.dataset.color = opts.colorIdx;
    btn.style.left = Math.round(opts.x) + 'px';
    btn.style.top = Math.round(opts.y) + 'px';
    if (opts.arrow) {
      btn.innerHTML = `<span class="mn-guide-arrow" aria-hidden="true">${opts.arrow}</span><span>${opts.label}</span>`;
    } else {
      btn.textContent = String(opts.label);
    }
    if (opts.title) {
      btn.title = opts.title;
      btn.setAttribute('aria-label', opts.title);
    }
    if (opts.pathEl) {
      btn.addEventListener('mouseenter', () => opts.pathEl.classList.add('is-hover'));
      btn.addEventListener('mouseleave', () => opts.pathEl.classList.remove('is-hover'));
      btn.addEventListener('focus', () => opts.pathEl.classList.add('is-hover'));
      btn.addEventListener('blur', () => opts.pathEl.classList.remove('is-hover'));
    }
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof opts.onClick === 'function') opts.onClick();
    });
    nodesEl.appendChild(btn);
    return btn;
  }

  function buildSmoothElbowPath(x1, y1, gx, y2, x2) {
    // Orthogonal-feeling smooth cubic routed through vertical gutter X = gx
    const r = 8;
    const dy = y2 - y1;
    if (Math.abs(dy) < 4) {
      return `M ${Math.round(x1)} ${Math.round(y1)} L ${Math.round(x2)} ${Math.round(y2)}`;
    }
    const dirY = dy > 0 ? 1 : -1;
    const rad = Math.min(r, Math.abs(dy) / 2, Math.abs(gx - x1) / 2 || r, Math.abs(x2 - gx) / 2 || r);
    const dirX1 = gx >= x1 ? 1 : -1;
    const dirX2 = x2 >= gx ? 1 : -1;
    const p1x = gx - dirX1 * rad;
    const p2y = y1 + dirY * rad;
    const p3y = y2 - dirY * rad;
    const p4x = gx + dirX2 * rad;
    return [
      `M ${Math.round(x1)} ${Math.round(y1)}`,
      `L ${Math.round(p1x)} ${Math.round(y1)}`,
      `Q ${Math.round(gx)} ${Math.round(y1)} ${Math.round(gx)} ${Math.round(p2y)}`,
      `L ${Math.round(gx)} ${Math.round(p3y)}`,
      `Q ${Math.round(gx)} ${Math.round(y2)} ${Math.round(p4x)} ${Math.round(y2)}`,
      `L ${Math.round(x2)} ${Math.round(y2)}`,
    ].join(' ');
  }

  function renderNoteToBody(noteId) {
    clearDOM();
    if (!isRailActive()) return;
    const drawer = getDrawerEl();
    const listEl = getListEl();
    const card = findCardEl(noteId);
    if (!drawer || !card) return;

    const targets = collectBodyTargetsForNote(noteId);
    if (!targets.length) return;

    const colorIdx = getNoteColor(noteId);
    const drawerRect = drawer.getBoundingClientRect();
    const listRect = listEl ? listEl.getBoundingClientRect() : drawerRect;
    const cardRect = card.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomDock = isBottomDock();
    const vpTop = getToolbarBottom() + 10;
    const vpBottom = bottomDock ? (drawerRect.top - 10) : (vh - 14);
    if (vpBottom <= vpTop + 20) return;

    const mainEl = document.querySelector('main');
    const mainRight = mainEl ? mainEl.getBoundingClientRect().right : (bottomDock ? vw - 14 : drawerRect.left - 18);

    // Determine card origin point
    let originX, originY;
    if (bottomDock) {
      originX = Math.max(24, Math.min(vw - 24, (cardRect.left + cardRect.right) / 2));
      originY = drawerRect.top;
    } else {
      originX = drawerRect.left;
      const clampedCardY = Math.max(listRect.top + 14, Math.min(listRect.bottom - 14, (cardRect.top + cardRect.bottom) / 2));
      originY = Math.max(vpTop, Math.min(vh - 14, clampedCardY));
    }

    addSvgDot(originX, originY, colorIdx);

    const gutterX = bottomDock
      ? Math.min(vw - 16, Math.max(mainRight + 4, vw - 20))
      : Math.max(mainRight + 6, Math.min(drawerRect.left - 16, (mainRight + drawerRect.left) / 2));

    const aboveItems = [];
    const belowItems = [];
    const visibleItems = [];

    targets.forEach((t, idx) => {
      const num = idx + 1;
      const inView = t.bottom >= vpTop && t.top <= vpBottom;
      if (!inView && t.bottom < vpTop) {
        aboveItems.push({ target: t, num, badgeY: vpTop + 10 });
      } else if (!inView && t.top > vpBottom) {
        belowItems.push({ target: t, num, badgeY: vpBottom - 10 });
      } else {
        const clampedY = Math.max(vpTop + 12, Math.min(vpBottom - 12, t.centerY));
        visibleItems.push({ target: t, num, clampedY, badgeY: clampedY });
      }
    });

    // De-overlap visible badges vertically
    spreadVertical(visibleItems, vpTop + (aboveItems.length ? 34 : 12), vpBottom - (belowItems.length ? 34 : 12), 25);

    const en = isEn();
    const total = targets.length;

    // Draw visible targets
    visibleItems.forEach(item => {
      const t = item.target;
      const tickX = Math.min(gutterX - 6, t.edgeX + 4);
      const tickTop = Math.max(vpTop, Math.min(t.top, item.clampedY - 6));
      const tickBot = Math.min(vpBottom, Math.max(t.bottom, item.clampedY + 6));
      const halfSpan = Math.min(26, Math.max(7, (tickBot - tickTop) / 2));
      addSvgTick(tickX, item.clampedY - halfSpan, item.clampedY + halfSpan, colorIdx);

      let d;
      if (bottomDock) {
        const turnY = drawerRect.top - 8;
        d = [
          `M ${Math.round(originX)} ${Math.round(originY)}`,
          `L ${Math.round(originX)} ${Math.round(turnY)}`,
          `L ${Math.round(gutterX)} ${Math.round(turnY)}`,
          `L ${Math.round(gutterX)} ${Math.round(item.clampedY)}`,
          `L ${Math.round(tickX)} ${Math.round(item.clampedY)}`,
        ].join(' ');
      } else {
        d = buildSmoothElbowPath(originX, originY, gutterX, item.clampedY, tickX);
      }

      const pathEl = addSvgPath(d, colorIdx, false);
      const tip = en
        ? `Change ${item.num} of ${total} — click to focus`
        : `第 ${item.num}/${total} 處修改，點擊定位`;
      addBadgeNode({
        x: gutterX,
        y: item.badgeY,
        label: item.num,
        colorIdx,
        isOffscreen: false,
        title: tip,
        pathEl,
        onClick: () => scrollToBodyTarget(t),
      });
    });

    // Draw offscreen-above targets
    aboveItems.forEach((item, i) => {
      const bx = bottomDock
        ? Math.max(28, gutterX - i * 44)
        : Math.max(28, gutterX - i * 42);
      const by = vpTop + 10;
      let d;
      if (bottomDock) {
        const turnY = drawerRect.top - 8;
        d = `M ${Math.round(originX)} ${Math.round(originY)} L ${Math.round(originX)} ${Math.round(turnY)} L ${Math.round(gutterX)} ${Math.round(turnY)} L ${Math.round(gutterX)} ${Math.round(by)} L ${Math.round(bx)} ${Math.round(by)}`;
      } else {
        d = buildSmoothElbowPath(originX, originY, gutterX, by, bx);
      }
      const pathEl = addSvgPath(d, colorIdx, true);
      const tip = en
        ? `Change ${item.num} of ${total} (above view) — click to jump up`
        : `第 ${item.num}/${total} 處修改在上方視窗外，點擊跳轉`;
      addBadgeNode({
        x: bx,
        y: by,
        arrow: '↑',
        label: item.num,
        colorIdx,
        isOffscreen: true,
        title: tip,
        pathEl,
        onClick: () => scrollToBodyTarget(item.target),
      });
    });

    // Draw offscreen-below targets
    belowItems.forEach((item, i) => {
      const bx = bottomDock
        ? Math.max(28, gutterX - i * 44)
        : Math.max(28, gutterX - i * 42);
      const by = vpBottom - 10;
      let d;
      if (bottomDock) {
        const turnY = drawerRect.top - 8;
        d = `M ${Math.round(originX)} ${Math.round(originY)} L ${Math.round(originX)} ${Math.round(turnY)} L ${Math.round(bx)} ${Math.round(turnY)}`;
      } else {
        d = buildSmoothElbowPath(originX, originY, gutterX, by, bx);
      }
      const pathEl = addSvgPath(d, colorIdx, true);
      const tip = en
        ? `Change ${item.num} of ${total} (below view) — click to jump down`
        : `第 ${item.num}/${total} 處修改在下方視窗外，點擊跳轉`;
      addBadgeNode({
        x: bx,
        y: by,
        arrow: '↓',
        label: item.num,
        colorIdx,
        isOffscreen: true,
        title: tip,
        pathEl,
        onClick: () => scrollToBodyTarget(item.target),
      });
    });
  }

  function renderBodyToCards(anchorEl, noteIds) {
    clearDOM();
    if (!isRailActive() || !anchorEl || !anchorEl.isConnected || !noteIds.length) return;
    const drawer = getDrawerEl();
    const listEl = getListEl();
    if (!drawer || !listEl) return;

    const anchorRect = anchorEl.getBoundingClientRect();
    if (anchorRect.width === 0 && anchorRect.height === 0) return;

    const drawerRect = drawer.getBoundingClientRect();
    const listRect = listEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomDock = isBottomDock();
    const vpTop = getToolbarBottom() + 10;
    const vpBottom = bottomDock ? (drawerRect.top - 10) : (vh - 14);

    // If the body anchor itself scrolled completely out of view, hide lines quietly until back in view
    if (anchorRect.bottom < vpTop - 20 || anchorRect.top > vpBottom + 20) return;

    const originY = Math.max(vpTop + 8, Math.min(vpBottom - 8, (anchorRect.top + anchorRect.bottom) / 2));
    const mainEl = document.querySelector('main');
    const mainRight = mainEl ? mainEl.getBoundingClientRect().right : anchorRect.right;
    const gutterX = bottomDock
      ? Math.min(vw - 16, Math.max(mainRight + 4, vw - 20))
      : Math.max(mainRight + 6, Math.min(drawerRect.left - 16, (mainRight + drawerRect.left) / 2));
    const originX = Math.min(gutterX - 6, anchorRect.right + 4);

    const primaryColor = getNoteColor(noteIds[0]);
    const halfSpan = Math.min(26, Math.max(7, anchorRect.height / 2));
    addSvgTick(originX, originY - halfSpan, originY + halfSpan, primaryColor);

    const en = isEn();
    const total = noteIds.length;
    const bridge = getBridge();

    const jumpToCard = (nid) => {
      if (bridge && typeof bridge.focusNoteCard === 'function') {
        bridge.focusNoteCard(nid);
      }
    };

    if (!bottomDock) {
      // Desktop: rail on the right, cards scroll vertically
      const visCards = [];
      const aboveCards = [];
      const belowCards = [];

      noteIds.forEach((nid, idx) => {
        const num = idx + 1;
        const colorIdx = getNoteColor(nid);
        const title = getNoteTitle(nid);
        const card = findCardEl(nid);
        if (!card) {
          belowCards.push({ nid, num, colorIdx, title });
          return;
        }
        const cr = card.getBoundingClientRect();
        if (cr.bottom < listRect.top + 6) {
          aboveCards.push({ nid, num, colorIdx, title });
        } else if (cr.top > listRect.bottom - 6) {
          belowCards.push({ nid, num, colorIdx, title });
        } else {
          const cy = Math.max(listRect.top + 14, Math.min(listRect.bottom - 14, (cr.top + cr.bottom) / 2));
          visCards.push({ nid, num, colorIdx, title, targetY: cy, badgeY: cy });
        }
      });

      spreadVertical(visCards, Math.max(vpTop + 12, listRect.top + (aboveCards.length ? 34 : 14)), Math.min(vh - 14, listRect.bottom - (belowCards.length ? 34 : 14)), 25);

      visCards.forEach(item => {
        const d = buildSmoothElbowPath(originX, originY, gutterX, item.targetY, drawerRect.left);
        const pathEl = addSvgPath(d, item.colorIdx, false);
        addSvgDot(drawerRect.left, item.targetY, item.colorIdx);
        const tip = en
          ? `Note ${item.num}/${total}${item.title ? ': ' + item.title : ''} — click to open`
          : `關聯旁註 ${item.num}/${total}${item.title ? '：' + item.title : ''}，點擊檢視`;
        addBadgeNode({
          x: gutterX,
          y: item.badgeY,
          label: item.num,
          colorIdx: item.colorIdx,
          isOffscreen: false,
          title: tip,
          pathEl,
          onClick: () => jumpToCard(item.nid),
        });
      });

      aboveCards.forEach((item, i) => {
        const bx = Math.max(28, drawerRect.left - 18 - i * 42);
        const by = Math.max(vpTop + 10, listRect.top + 10);
        const d = buildSmoothElbowPath(originX, originY, gutterX, by, bx);
        const pathEl = addSvgPath(d, item.colorIdx, true);
        const tip = en
          ? `Note ${item.num}/${total} (above in rail)${item.title ? ': ' + item.title : ''} — click to reveal`
          : `關聯旁註 ${item.num}/${total} 在旁註欄上方${item.title ? '：' + item.title : ''}，點擊跳轉`;
        addBadgeNode({
          x: bx,
          y: by,
          arrow: '↑',
          label: item.num,
          colorIdx: item.colorIdx,
          isOffscreen: true,
          title: tip,
          pathEl,
          onClick: () => jumpToCard(item.nid),
        });
      });

      belowCards.forEach((item, i) => {
        const bx = Math.max(28, drawerRect.left - 18 - i * 42);
        const by = Math.min(vh - 14, listRect.bottom - 10);
        const d = buildSmoothElbowPath(originX, originY, gutterX, by, bx);
        const pathEl = addSvgPath(d, item.colorIdx, true);
        const tip = en
          ? `Note ${item.num}/${total} (below in rail)${item.title ? ': ' + item.title : ''} — click to reveal`
          : `關聯旁註 ${item.num}/${total} 在旁註欄下方${item.title ? '：' + item.title : ''}，點擊跳轉`;
        addBadgeNode({
          x: bx,
          y: by,
          arrow: '↓',
          label: item.num,
          colorIdx: item.colorIdx,
          isOffscreen: true,
          title: tip,
          pathEl,
          onClick: () => jumpToCard(item.nid),
        });
      });
    } else {
      // Narrow viewport (<= 720px): bottom-docked drawer, cards scroll horizontally
      const visCards = [];
      const leftCards = [];
      const rightCards = [];

      noteIds.forEach((nid, idx) => {
        const num = idx + 1;
        const colorIdx = getNoteColor(nid);
        const title = getNoteTitle(nid);
        const card = findCardEl(nid);
        if (!card) {
          rightCards.push({ nid, num, colorIdx, title });
          return;
        }
        const cr = card.getBoundingClientRect();
        if (cr.right < listRect.left + 8) {
          leftCards.push({ nid, num, colorIdx, title });
        } else if (cr.left > listRect.right - 8) {
          rightCards.push({ nid, num, colorIdx, title });
        } else {
          const cx = Math.max(24, Math.min(vw - 24, (cr.left + cr.right) / 2));
          visCards.push({ nid, num, colorIdx, title, targetX: cx });
        }
      });

      const turnY = drawerRect.top - 10;
      visCards.forEach(item => {
        const d = [
          `M ${Math.round(originX)} ${Math.round(originY)}`,
          `L ${Math.round(gutterX)} ${Math.round(originY)}`,
          `L ${Math.round(gutterX)} ${Math.round(turnY)}`,
          `L ${Math.round(item.targetX)} ${Math.round(turnY)}`,
          `L ${Math.round(item.targetX)} ${Math.round(drawerRect.top)}`,
        ].join(' ');
        const pathEl = addSvgPath(d, item.colorIdx, false);
        addSvgDot(item.targetX, drawerRect.top, item.colorIdx);
        const tip = en
          ? `Note ${item.num}/${total}${item.title ? ': ' + item.title : ''} — click to open`
          : `關聯旁註 ${item.num}/${total}${item.title ? '：' + item.title : ''}，點擊檢視`;
        addBadgeNode({
          x: item.targetX,
          y: turnY,
          label: item.num,
          colorIdx: item.colorIdx,
          isOffscreen: false,
          title: tip,
          pathEl,
          onClick: () => jumpToCard(item.nid),
        });
      });

      leftCards.forEach((item, i) => {
        const bx = Math.min(vw - 30, 26 + i * 44);
        const by = turnY;
        const d = `M ${Math.round(originX)} ${Math.round(originY)} L ${Math.round(gutterX)} ${Math.round(originY)} L ${Math.round(gutterX)} ${Math.round(by)} L ${Math.round(bx)} ${Math.round(by)}`;
        const pathEl = addSvgPath(d, item.colorIdx, true);
        const tip = en
          ? `Note ${item.num}/${total} (left in dock)${item.title ? ': ' + item.title : ''} — click to reveal`
          : `關聯旁註 ${item.num}/${total} 在左側${item.title ? '：' + item.title : ''}，點擊跳轉`;
        addBadgeNode({
          x: bx,
          y: by,
          arrow: '←',
          label: item.num,
          colorIdx: item.colorIdx,
          isOffscreen: true,
          title: tip,
          pathEl,
          onClick: () => jumpToCard(item.nid),
        });
      });

      rightCards.forEach((item, i) => {
        const bx = Math.max(30, vw - 26 - i * 44);
        const by = turnY;
        const d = `M ${Math.round(originX)} ${Math.round(originY)} L ${Math.round(gutterX)} ${Math.round(originY)} L ${Math.round(gutterX)} ${Math.round(by)} L ${Math.round(bx)} ${Math.round(by)}`;
        const pathEl = addSvgPath(d, item.colorIdx, true);
        const tip = en
          ? `Note ${item.num}/${total} (right in dock)${item.title ? ': ' + item.title : ''} — click to reveal`
          : `關聯旁註 ${item.num}/${total} 在右側${item.title ? '：' + item.title : ''}，點擊跳轉`;
        addBadgeNode({
          x: bx,
          y: by,
          arrow: '→',
          label: item.num,
          colorIdx: item.colorIdx,
          isOffscreen: true,
          title: tip,
          pathEl,
          onClick: () => jumpToCard(item.nid),
        });
      });
    }
  }

  function redrawNow() {
    rafId = 0;
    if (!state) {
      clearDOM();
      return;
    }
    if (state.mode === 'note-to-body') {
      renderNoteToBody(state.noteId);
    } else if (state.mode === 'body-to-cards') {
      renderBodyToCards(state.anchorEl, state.noteIds);
    }
  }

  function scheduleRedraw() {
    if (!state) return;
    if (rafId) return;
    rafId = requestAnimationFrame(redrawNow);
  }

  function showForNote(noteId) {
    if (!noteId) {
      clear();
      return;
    }
    state = { mode: 'note-to-body', noteId: String(noteId) };
    scheduleRedraw();
  }

  function showForBody(anchorEl, noteIds) {
    const cleanIds = Array.from(new Set((noteIds || []).map(x => String(x).trim()).filter(Boolean)));
    if (!anchorEl || !cleanIds.length) {
      clear();
      return;
    }
    if (cleanIds.length === 1) {
      showForNote(cleanIds[0]);
      return;
    }
    state = { mode: 'body-to-cards', anchorEl, noteIds: cleanIds };
    scheduleRedraw();
  }

  function clear() {
    state = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    clearDOM();
  }

  // Live redraw hooks (passive, rAF-throttled)
  window.addEventListener('scroll', scheduleRedraw, { passive: true });
  window.addEventListener('resize', scheduleRedraw, { passive: true });

  const listEl = getListEl();
  if (listEl) {
    listEl.addEventListener('scroll', scheduleRedraw, { passive: true });
  }
  const drawerEl = getDrawerEl();
  if (window.ResizeObserver && drawerEl) {
    new ResizeObserver(() => scheduleRedraw()).observe(drawerEl);
  }
  const mainEl = document.querySelector('main');
  if (window.ResizeObserver && mainEl) {
    new ResizeObserver(() => scheduleRedraw()).observe(mainEl);
  }

  // Redraw when layout / source / margin-rail toggles change
  document.querySelectorAll('[data-layout], #btn-show-source, #btn-margin-notes, #btn-expand-all').forEach(btn => {
    btn.addEventListener('click', () => setTimeout(scheduleRedraw, 80));
  });

  window.__AI_DOC_DIFF_GUIDE_LINES__ = {
    showForNote,
    showForBody,
    clear,
    scheduleRedraw,
    isActive: () => !!state,
  };
})();
