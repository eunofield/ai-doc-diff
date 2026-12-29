/* === 09-update-checker.js: Strict SemVer & URL-allowlisted update notifier === */
(function () {
  const cfg = {{UPDATE_CONFIG_JSON}};
  if (!cfg || !cfg.manifestUrl || !cfg.currentVersion) return;

  const DISABLE_KEY = 'ai_doc_diff_update_disabled';
  const SKIP_KEY = 'ai_doc_diff_update_skip';
  const CACHE_KEY = 'ai_doc_diff_update_cache';
  const DEFAULT_REPO_URL = 'https://github.com/eunofield/ai-doc-diff';
  const ALLOWED_PREFIXES = [
    'https://github.com/eunofield/ai-doc-diff',
    'https://diff.eunofield.com',
  ];
  const SEMVER_STRICT_RE = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
  const ttlMs = Number(cfg.ttlMs) || 86400000;
  const checkBtns = Array.from(document.querySelectorAll('[data-ver-check], #ai-ver-check-btn'));
  const statusEls = Array.from(document.querySelectorAll('[data-ver-status], #ai-ver-status'));
  const aboutToggle = document.getElementById('btn-about-toggle');
  let latestInfo = null;

  function setStatus(msg) {
    statusEls.forEach(el => { el.textContent = msg; });
  }
  function markHasUpdate(rawVer) {
    checkBtns.forEach(btn => {
      btn.textContent = '有新版本 v' + rawVer;
      btn.classList.add('has-update');
    });
    if (aboutToggle) aboutToggle.classList.add('has-update');
  }

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }
  function safeSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_) {}
  }
  function sanitizeReleaseUrl(rawUrl) {
    try {
      const u = new URL(String(rawUrl || '').trim());
      if (u.protocol !== 'https:') return DEFAULT_REPO_URL;
      const normalized = 'https://' + u.host.toLowerCase() + u.pathname;
      if (ALLOWED_PREFIXES.some(p => normalized === p || normalized.startsWith(p + '/'))) {
        return u.toString();
      }
    } catch (_) {}
    return DEFAULT_REPO_URL;
  }
  function parseVer(v) {
    const m = String(v || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
    if (!m) return [0, 0, 0];
    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
  }
  function isNewer(latest, current) {
    if (!SEMVER_STRICT_RE.test(String(latest || '').trim())) return false;
    const a = parseVer(latest);
    const b = parseVer(current);
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  }
  function buildAiPrompt(latest, releaseUrl) {
    const safeVer = SEMVER_STRICT_RE.test(String(latest || '').trim()) ? String(latest).trim().replace(/^v/i, '') : '';
    const safeUrl = sanitizeReleaseUrl(releaseUrl);
    return (
      '请帮我将本机的 ai-doc-diff 工具更新到最新版本' + (safeVer ? ' v' + safeVer : '') +
      '：在 ai-doc-diff 独立工具目录中运行 `python3 generate_diff.py --upgrade`（自动兼容 git pull --ff-only 或国内镜像压缩包更新，不要改动我的文章仓库），' +
      '然后重新阅读本地最新的 SKILL.md 和 CHANGELOG.md（' + safeUrl + '），后续请按新版本规范执行。'
    );
  }

  function renderBanner(info, manual) {
    const rawVer = String(info.version || '').trim().replace(/^v/i, '');
    if (!rawVer || !SEMVER_STRICT_RE.test(rawVer)) {
      if (manual) setStatus('版本数据异常');
      return;
    }
    const safeUrl = sanitizeReleaseUrl(info.releaseUrl);
    latestInfo = Object.assign({}, info, { version: rawVer, releaseUrl: safeUrl });

    if (!isNewer(rawVer, cfg.currentVersion)) {
      if (manual) setStatus('已是最新 ✓');
      return;
    }

    markHasUpdate(rawVer);
    setStatus('');

    if (!manual && safeGet(SKIP_KEY) === rawVer) return;
    const existing = document.getElementById('ai-update-banner');
    if (existing) existing.remove();

    const box = document.createElement('div');
    box.id = 'ai-update-banner';
    box.className = 'ai-update-banner';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');

    const head = document.createElement('div');
    head.className = 'ai-update-banner-head';
    const title = document.createElement('span');
    title.textContent = '发现 ai-doc-diff 新版本';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ai-update-banner-close';
    closeBtn.setAttribute('aria-label', '暂时关闭');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => box.remove());
    head.appendChild(title);
    head.appendChild(closeBtn);
    box.appendChild(head);

    const vers = document.createElement('p');
    vers.className = 'ai-update-banner-vers';
    vers.textContent = '当前 v' + cfg.currentVersion + ' → 最新 v' + rawVer;
    box.appendChild(vers);

    if (info.summary) {
      const summary = document.createElement('p');
      summary.className = 'ai-update-banner-summary';
      summary.textContent = String(info.summary).slice(0, 300);
      box.appendChild(summary);
    }

    const hint = document.createElement('p');
    hint.className = 'ai-update-banner-hint';
    hint.textContent = '复制下面指令发给你的 AI 助手，即可更新工具并同步新版说明：';
    box.appendChild(hint);

    const actions = document.createElement('div');
    actions.className = 'ai-update-banner-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ai-update-btn ai-update-btn-primary';
    copyBtn.textContent = '复制给 AI 助手更新';
    copyBtn.addEventListener('click', () => {
      copyTextToClipboard(buildAiPrompt(rawVer, safeUrl)).then((ok) => {
        copyBtn.textContent = ok ? '已复制 ✓ 发给 AI 助手即可' : '复制失败，请手动查看详情';
        setTimeout(() => { copyBtn.textContent = '复制给 AI 助手更新'; }, 3000);
      });
    });
    actions.appendChild(copyBtn);

    const link = document.createElement('a');
    link.className = 'ai-update-btn';
    link.href = safeUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '查看详情';
    actions.appendChild(link);

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'ai-update-btn';
    skipBtn.textContent = '忽略此版本';
    skipBtn.addEventListener('click', () => { safeSet(SKIP_KEY, rawVer); box.remove(); });
    actions.appendChild(skipBtn);

    const disableBtn = document.createElement('button');
    disableBtn.type = 'button';
    disableBtn.className = 'ai-update-btn';
    disableBtn.textContent = '不再提醒';
    disableBtn.addEventListener('click', () => { safeSet(DISABLE_KEY, '1'); box.remove(); });
    actions.appendChild(disableBtn);

    box.appendChild(actions);
    document.body.appendChild(box);
  }

  function runCheck(manual) {
    if (typeof window.fetch !== 'function') {
      if (manual) setStatus('当前浏览器不支持检查');
      return;
    }
    if (manual) setStatus('检查中…');
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), manual ? 4000 : 2500) : null;

    fetch(cfg.manifestUrl, {
      method: 'GET',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: ctrl ? ctrl.signal : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (timer) clearTimeout(timer);
        if (!data || !data.version || !SEMVER_STRICT_RE.test(String(data.version).trim())) {
          if (manual) setStatus('未获取到有效版本信息');
          return;
        }
        safeSet(CACHE_KEY, JSON.stringify({ checkedAt: Date.now(), data }));
        renderBanner(data, manual);
      })
      .catch(() => {
        if (timer) clearTimeout(timer);
        if (manual) setStatus('离线或网络超时');
      });
  }

  checkBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (latestInfo && isNewer(latestInfo.version, cfg.currentVersion)) renderBanner(latestInfo, true);
      else runCheck(true);
    });
  });

  if (!cfg.enabled || safeGet(DISABLE_KEY) === '1') return;

  try {
    const rawCache = safeGet(CACHE_KEY);
    if (rawCache) {
      const cached = JSON.parse(rawCache);
      if (cached && cached.checkedAt && (Date.now() - cached.checkedAt) < ttlMs && cached.data) {
        renderBanner(cached.data, false);
        return;
      }
    }
  } catch (_) {}

  runCheck(false);
})();
