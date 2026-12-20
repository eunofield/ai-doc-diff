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
    const m = t.match(/^(摘要|第\s*\d+\s*节)/);
    if (m) return m[1].replace(/\s+/g, ' ');
    return t.length > 10 ? t.slice(0, 10) + '…' : t;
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
    if (sidebarBtn) {
      sidebarBtn.textContent = '☰ 目录 · ' + shortLabelFor(id);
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
