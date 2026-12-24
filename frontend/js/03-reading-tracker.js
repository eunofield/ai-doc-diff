/* === 03-reading-tracker.js: Persist section open/close state and reading position === */
(function initReadingTracker() {
  const baseKey = (typeof KEY !== 'undefined' && KEY) ? KEY : ('ai_doc_diff_' + location.pathname);
  const POS_KEY = baseKey + '_reading_pos_v1';
  const OPEN_KEY = baseKey + '_cards_open_v1';

  const cards = Array.from(document.querySelectorAll('details.file-card[id]'));
  const navLinks = Array.from(document.querySelectorAll('.nav-list a[href^="#"]'));
  const sidebarBtn = document.getElementById('btn-sidebar');
  if (!cards.length) return;

  const linkById = new Map();
  navLinks.forEach(a => {
    const id = (a.getAttribute('href') || '').slice(1);
    if (id) linkById.set(id, a);
  });

  function shortLabelFor(id) {
    const a = linkById.get(id);
    if (!a) return id;
    const t = (a.querySelector('.nav-title')?.textContent || a.textContent || '').trim();
    const m = t.match(/^(摘要|第\s*\d+\s*[章节]|附录\s*[A-Z]?|\d+(?:\.\d+)?)/);
    if (m) return m[1].replace(/\s+/g, ' ');
    return t.length > 10 ? t.slice(0, 10) + '…' : t;
  }

  // Group nav-h1 chapters with their contiguous nav-h2 subsections for accordion TOC
  const navList = document.querySelector('.nav-list');
  const h1Groups = [];
  const groupBySecId = new Map();
  if (navList) {
    const items = Array.from(navList.children);
    let curGroup = null;
    items.forEach(li => {
      if (li.classList.contains('nav-file-group')) {
        curGroup = null;
        return;
      }
      const a = li.querySelector('a[href^="#"]');
      const sid = a ? (a.getAttribute('href') || '').slice(1) : '';
      if (li.classList.contains('nav-h1')) {
        const badge = a ? a.querySelector('.badge') : null;
        curGroup = {
          h1Li: li,
          h1Id: sid,
          badge,
          origBadgeText: badge ? badge.textContent.trim() : '',
          children: [],
          hasChangedChild: false,
          toggleBtn: null,
          expanded: false,
        };
        h1Groups.push(curGroup);
        if (sid) groupBySecId.set(sid, curGroup);
      } else if (li.classList.contains('nav-h2') && curGroup) {
        curGroup.children.push(li);
        const childBadge = a ? a.querySelector('.badge') : null;
        if (childBadge && childBadge.textContent.trim() === '改') {
          curGroup.hasChangedChild = true;
        }
        if (sid) groupBySecId.set(sid, curGroup);
      }
    });

    h1Groups.forEach(grp => {
      if (!grp.children.length) return;
      grp.h1Li.classList.add('nav-has-children');
      const a = grp.h1Li.querySelector('a[href^="#"]');
      if (a) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-toggle-btn';
        btn.setAttribute('aria-label', '展开或折叠小节');
        btn.textContent = '▸';
        btn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          setGroupExpanded(grp, !grp.expanded);
        });
        a.insertBefore(btn, a.firstChild);
        grp.toggleBtn = btn;
      }
    });
  }

  function setGroupExpanded(grp, expanded) {
    if (!grp || !grp.children.length) return;
    grp.expanded = !!expanded;
    grp.h1Li.classList.toggle('is-expanded', grp.expanded);
    if (grp.toggleBtn) {
      grp.toggleBtn.textContent = grp.expanded ? '▾' : '▸';
      grp.toggleBtn.setAttribute('aria-expanded', grp.expanded ? 'true' : 'false');
    }
    grp.children.forEach(li => li.classList.toggle('nav-collapsed', !grp.expanded));
    if (grp.badge && grp.origBadgeText === '同' && grp.hasChangedChild) {
      if (!grp.expanded) {
        grp.badge.textContent = '含改';
        grp.badge.classList.add('badge-sub-change');
      } else {
        grp.badge.textContent = grp.origBadgeText;
        grp.badge.classList.remove('badge-sub-change');
      }
    }
  }

  function syncTocAccordion(activeId) {
    if (!h1Groups.length) return;
    const activeGroup = groupBySecId.get(activeId) || null;
    h1Groups.forEach(grp => {
      const isActiveGroup = grp === activeGroup;
      if (grp.children.length) {
        setGroupExpanded(grp, isActiveGroup);
      }
      grp.h1Li.classList.toggle('is-current-parent', isActiveGroup && activeId !== grp.h1Id);
    });
  }

  let openState = {};
  try { openState = JSON.parse(localStorage.getItem(OPEN_KEY) || '{}') || {}; } catch (_) {}
  function saveOpenState() {
    const map = {};
    cards.forEach(c => { map[c.id] = c.open; });
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(map)); } catch (_) {}
  }
  cards.forEach(c => {
    if (Object.prototype.hasOwnProperty.call(openState, c.id)) {
      c.open = !!openState[c.id];
    }
    c.addEventListener('toggle', saveOpenState);
  });

  let currentId = cards[0].id;
  function detectCurrentCard() {
    const threshold = 130;
    let active = cards[0];
    for (const c of cards) {
      const rect = c.getBoundingClientRect();
      if (rect.top <= threshold) {
        active = c;
      } else {
        break;
      }
    }
    return active;
  }

  function updateSidebarHighlight(id) {
    currentId = id;
    navLinks.forEach(a => {
      const isCur = a.getAttribute('href') === '#' + id;
      a.classList.toggle('is-current', isCur);
      if (isCur) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    syncTocAccordion(id);
    if (sidebarBtn) {
      const a = linkById.get(id);
      const fullTitle = a ? (a.querySelector('.nav-title')?.textContent || a.textContent || '').trim() : '';
      sidebarBtn.setAttribute('data-tip', fullTitle ? ('打开或收起左侧章节目录（当前：' + fullTitle + '）') : '打开或收起左侧章节目录与审阅进度');
    }
  }

  if (sidebarBtn) {
    sidebarBtn.addEventListener('click', () => {
      const curLink = linkById.get(currentId);
      if (curLink && document.body.classList.contains('sidebar-open')) {
        setTimeout(() => curLink.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80);
      }
    });
  }

  let trackingEnabled = false;
  let saveTimer = null;
  let lastSaved = null;
  try { lastSaved = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (_) {}

  function computeAndSavePosition() {
    if (!trackingEnabled) return;
    const active = detectCurrentCard();
    if (!active) return;
    const rect = active.getBoundingClientRect();
    const cardTop = rect.top + window.scrollY;
    const cardHeight = Math.max(1, active.offsetHeight);
    const ratio = Math.max(0, Math.min(1, (window.scrollY + 90 - cardTop) / cardHeight));
    const payload = { id: active.id, ratio: Number(ratio.toFixed(4)), scrollY: Math.round(window.scrollY), ts: Date.now() };
    lastSaved = payload;
    try { localStorage.setItem(POS_KEY, JSON.stringify(payload)); } catch (_) {}
  }

  let rafPending = false;
  window.addEventListener('scroll', () => {
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        const active = detectCurrentCard();
        if (active && active.id !== currentId) updateSidebarHighlight(active.id);
      });
    }
    if (trackingEnabled) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(computeAndSavePosition, 160);
    }
  }, { passive: true });

  window.addEventListener('pagehide', computeAndSavePosition);

  function jumpToSaved(smooth) {
    let data = lastSaved;
    try { data = JSON.parse(localStorage.getItem(POS_KEY) || 'null') || lastSaved; } catch (_) {}
    if (!data || !data.id) return false;
    const card = document.getElementById(data.id);
    if (!card) return false;
    if (!card.open) card.open = true;
    const cardTop = card.getBoundingClientRect().top + window.scrollY;
    const cardHeight = Math.max(1, card.offsetHeight);
    let targetY = cardTop - 76 + (typeof data.ratio === 'number' ? data.ratio * cardHeight : 0);
    targetY = Math.max(0, Math.min(targetY, cardTop + cardHeight - 100));
    window.scrollTo({ top: Math.round(targetY), behavior: smooth ? 'smooth' : 'auto' });
    updateSidebarHighlight(card.id);
    return true;
  }

  function finishRestore() {
    if (!location.hash && lastSaved && lastSaved.id) {
      jumpToSaved(false);
      setTimeout(() => {
        jumpToSaved(false);
        trackingEnabled = true;
      }, 280);
    } else {
      const active = detectCurrentCard();
      if (active) updateSidebarHighlight(active.id);
      trackingEnabled = true;
    }
  }

  const mjReady = (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise)
    ? window.MathJax.startup.promise.catch(() => {})
    : Promise.resolve();

  mjReady.then(() => {
    requestAnimationFrame(() => requestAnimationFrame(finishRestore));
  });
})();
