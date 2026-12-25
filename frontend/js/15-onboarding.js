/* === 15-onboarding.js: 4-Module Interactive Spotlight Tour with Pulsing Beacon & Persistent Help Panel === */
(function initOnboardingAndHelp() {
  const TOUR_DONE_KEY = 'ai_doc_diff_tour_v1_done';
  const TIPS_USED_KEY = 'ai_doc_diff_tips_used_v1';

  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  let docCtx = {};
  try {
    const ctxEl = document.getElementById('doc-context-data');
    const raw = ctxEl ? (ctxEl.textContent || '').trim() : '';
    if (raw && !raw.startsWith('{{')) docCtx = JSON.parse(raw);
  } catch (_) {}

  const isArchived = !!(docCtx && docCtx.history && docCtx.history.isArchived);

  const guideBtn = document.getElementById('btn-tb-guide');
  if (guideBtn && isEn) {
    const lbl = guideBtn.querySelector('.tb-lbl');
    if (lbl) lbl.textContent = 'Guide'; else guideBtn.textContent = 'Guide';
    guideBtn.setAttribute('aria-label', 'Guide');
    guideBtn.setAttribute('data-tip', 'Guide: interactive tour, module walkthroughs, and shortcuts');
  }

  function loadUsedSet() {
    try {
      const raw = localStorage.getItem(TIPS_USED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }
  function markUsed(key) {
    try {
      const s = loadUsedSet();
      if (s.has(key)) return;
      s.add(key);
      localStorage.setItem(TIPS_USED_KEY, JSON.stringify(Array.from(s)));
    } catch (_) {}
  }
  function isTourDone() {
    try { return localStorage.getItem(TOUR_DONE_KEY) === '1'; } catch (_) { return false; }
  }
  function setTourDone() {
    try { localStorage.setItem(TOUR_DONE_KEY, '1'); } catch (_) {}
  }

  // Passive local-only feature usage tracking (shown quietly inside Help panel only)
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#btn-sidebar')) markUsed('sidebar');
    if (t.closest('#btn-layout-toggle, .tb-layout-opt[data-layout]')) markUsed('layout');
    if (t.closest('#btn-expand-unchanged, #body-search-input')) markUsed('read');
    if (t.closest('.mn-view-btn[data-view="thread"]')) markUsed('thread');
    if (t.closest('#mn-filter-toggle, #mn-search-input')) markUsed('filter');
    if (t.closest('.mn-search-item, .diff-para.has-notes, .mn-jump-btn')) markUsed('jump');
    if (t.closest('.mn-act-approve, .mn-act-revise, .mn-approve-btn, .mn-revise-btn, .mn-batch-toggle-btn')) markUsed('review');
    if (t.closest('#btn-hist-toggle')) markUsed('history');
    if (t.closest('#btn-ai-handoff, #btn-save-review')) markUsed('handoff');
  }, true);

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const MODULES = isEn
    ? [
        { id: 'reading', title: 'Part 1 · Reading the diff', desc: 'Table of contents, diff layouts, full text & body search' },
        { id: 'review', title: 'Part 2 · Margin notes & review', desc: 'Body↔note jumps, thread focus, filters & accept/revise' },
        { id: 'history', title: 'Part 3 · Version history', desc: 'Archived milestones, cross-version compare & rollback' },
        { id: 'handoff', title: 'Part 4 · Export & AI handoff', desc: 'Copy ready-to-paste prompts or export a standalone file' },
      ]
    : [
        { id: 'reading', title: '板块一 · 读懂正文改动', desc: '章节目录、对照布局、展开全文与正文搜索' },
        { id: 'review', title: '板块二 · 旁注与高效审阅', desc: '双向跳转、按脉络聚焦、筛选搜索与表态' },
        { id: 'history', title: '板块三 · 历史版本与回溯', desc: '查看已归档节点、跨版本对比与局部恢复' },
        { id: 'handoff', title: '板块四 · 导出与交接给 AI', desc: '一键生成 AI 交接指令与导出带批注副本' },
      ];

  const CHECKLIST_ITEMS = isEn
    ? [
        { key: 'layout', title: 'Switch diff layout', desc: 'Inline, Side-by-side, or Stacked comparison.' },
        { key: 'jump', title: 'Body ↔ margin-note jump', desc: 'Click any note or highlighted edit to jump both ways.' },
        { key: 'thread', title: 'Thread view & module focus', desc: 'Group edits by topic and scroll one module at a time.' },
        { key: 'review', title: 'Approve, comment & batch', desc: 'Mark ✓ Accept / ✎ Revise or batch-review a thread.' },
        { key: 'history', title: 'Milestone version history', desc: 'Switch past versions, compare, or restore one passage.' },
        { key: 'handoff', title: 'One-click AI handoff', desc: 'Send feedback or finalize a milestone in one paste.' },
      ]
    : [
        { key: 'layout', title: '切换对照布局', desc: '按习惯切换「行内标改 / 左右分栏 / 上下对照」。' },
        { key: 'jump', title: '正文与旁注双向跳转', desc: '点旁注直达正文段落，点正文标改反向定位旁注。' },
        { key: 'thread', title: '按脉络聚焦查看', desc: '切到「按脉络」视图，聚焦单一模块独立滚动审阅。' },
        { key: 'review', title: '表态与批量审阅', desc: '单条点「✓ 接受 / ✎ 需修改」，或对整条脉络批量处理。' },
        { key: 'history', title: '历史版本与回溯', desc: '随时回看归档节点、发起跨版本对照或局部恢复。' },
        { key: 'handoff', title: '一键交接给 AI', desc: '直接复制交接指令发给 AI，继续改稿或阶段定稿。' },
      ];

  const SHORTCUTS = isEn
    ? [
        ['J / K', 'Next / previous margin note'],
        ['[ / ]', 'Next / previous item in thread'],
        ['/', 'Focus search box'],
        ['Esc', 'Close modal or exit focus'],
      ]
    : [
        ['J / K', '跳到下一条 / 上一条旁注'],
        ['[ / ]', '在当前脉络中切换上 / 下一处'],
        ['/', '快速聚焦搜索框'],
        ['Esc', '关闭弹窗或退出当前聚焦'],
      ];

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }

  function getTourSteps() {
    return [
      {
        id: 'sidebar',
        module: 'reading',
        chapter: isEn ? 'Part 1 · Reading the diff' : '板块一 · 读懂正文改动',
        selector: '#btn-sidebar',
        preferSide: 'right-of-menu',
        title: isEn ? 'Chapter directory & progress' : '章节目录与审阅进度',
        desc: isEn
          ? 'Open the chapter outline anytime to see which sections changed, track your review progress, and jump straight to any section.'
          : '打开章节目录可以看到哪些章节有改动、整体审阅进度，并一键跳到对应章节。',
        hint: isEn ? 'Please click the pulsing dot to open the directory.' : '请点击闪烁处，打开章节目录看一眼。',
        interactSelector: '#btn-sidebar',
      },
      {
        id: 'layout',
        module: 'reading',
        chapter: isEn ? 'Part 1 · Reading the diff' : '板块一 · 读懂正文改动',
        selector: '#btn-layout-toggle',
        menuSelector: '#tb-layout-menu',
        preferSide: 'right-of-menu',
        title: isEn ? 'Switch diff layout' : '切换正文对照布局',
        desc: isEn
          ? 'Switch between Inline marks, Side-by-side columns, and Stacked comparison to match how you prefer to read edits.'
          : '这里可以随时切换「行内标改」「左右分栏」或「上下对照」，按习惯核对修改前后。',
        hint: isEn ? 'Please click the pulsing dot and choose a layout.' : '请点击闪烁处，选择你喜欢的对照方式。',
        interactSelector: '#btn-layout-toggle, .tb-layout-opt[data-layout]',
      },
      {
        id: 'read',
        module: 'reading',
        chapter: isEn ? 'Part 1 · Reading the diff' : '板块一 · 读懂正文改动',
        selector: '#btn-expand-unchanged',
        preferSide: 'right-of-menu',
        title: isEn ? 'Show full text & body search' : '展开全文与正文搜索',
        desc: isEn
          ? 'Unchanged paragraphs stay folded by default so you focus on edits. Click here to expand full context, or use the search box beside it to find any phrase.'
          : '未改动的段落默认折叠以便聚焦改动；需要通读上下文时可点这里展开全文，旁边还可以随时搜索正文关键词。',
        hint: isEn ? 'Please click the pulsing dot to toggle full text.' : '请点击闪烁处，体验展开或收起未改动段落。',
        interactSelector: '#btn-expand-unchanged, #body-search-input',
      },
      {
        id: 'jump',
        module: 'review',
        chapter: isEn ? 'Part 2 · Margin notes & review' : '板块二 · 旁注与高效审阅',
        selector: '.mn-search-item[data-note-id], #mn-search-list',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Bidirectional jump (Body ↔ Notes)' : '正文与旁注双向跳转',
        desc: isEn
          ? 'Click any margin-note card on the right to jump straight to its paragraph on the left; clicking a highlighted change in the body jumps right back to its note.'
          : '点击右侧任意一张旁注卡片，左侧正文会自动滚到对应段落；点击正文中的标改处，也会反向定位到对应旁注。',
        hint: isEn ? 'Please click the highlighted margin-note card to try jumping.' : '请点击闪烁的旁注卡片，感受左右双向联动。',
        interactSelector: '.mn-search-item[data-note-id], .diff-para.has-notes',
      },
      {
        id: 'thread',
        module: 'review',
        chapter: isEn ? 'Part 2 · Margin notes & review' : '板块二 · 旁注与高效审阅',
        selector: '#btn-mn-view-toggle',
        menuSelector: '#mn-view-toggle',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Thread view & single-module focus' : '按脉络分组与单模块聚焦',
        desc: isEn
          ? 'Switch to Threads to group related edits by theme. Pick one thread to focus only on that topic and scroll its notes independently.'
          : '切到「按脉络」视图后，围绕同一主题的多处改动会归为一组；点选某一脉络即可只看该模块，并独立上下滚动审阅。',
        hint: isEn ? 'Please click the pulsing dot and select "Threads".' : '请点击闪烁处，并选择「按脉络」看看分组效果。',
        interactSelector: '#btn-mn-view-toggle, .mn-view-btn[data-view="thread"]',
      },
      {
        id: 'filter',
        module: 'review',
        chapter: isEn ? 'Part 2 · Margin notes & review' : '板块二 · 旁注与高效审阅',
        selector: '#mn-filter-toggle',
        menuSelector: '#mn-rail-expandable',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Scope filter & note search' : '修订范围筛选与旁注搜索',
        desc: isEn
          ? 'Narrow margin notes by editing stage or latest batch, or search across note titles and reasons in the box right next to it.'
          : '改动较多时，可按修改阶段或最新批次缩小查看范围，旁边的搜索框也能直接检索旁注标题与修改理由。',
        hint: isEn ? 'Please click the pulsing dot to see available filters.' : '请点击闪烁处，展开查看阶段与批次筛选选项。',
        interactSelector: '#mn-filter-toggle, #mn-search-input',
      },
      {
        id: 'review',
        module: 'review',
        chapter: isEn ? 'Part 2 · Margin notes & review' : '板块二 · 旁注与高效审阅',
        selector: '.mn-search-item[data-note-id] .mn-actions, #mn-status-pills',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Approve, comment & status filter' : '逐条表态、写意见与批量审阅',
        desc: isEn
          ? 'Mark satisfactory edits as "✓ Accept" (dims them out of your way) or "✎ Revise" to leave comments. Use the status pills above or batch controls to review faster.'
          : '满意的改动点「✓ 接受」（自动淡化不再干扰），不满意的点「✎ 需修改」写意见；也可通过上方状态标签筛选，或对整条脉络批量表态。',
        hint: isEn ? 'Please click ✓ Accept or ✎ Revise—saved locally right away.' : '请点击闪烁处的按钮试一下，每次表态都会自动保存在本机。',
        interactSelector: '.mn-act-approve, .mn-act-revise, .mn-approve-btn, .mn-revise-btn, .mn-status-pill',
      },
      {
        id: 'history',
        module: 'history',
        chapter: isEn ? 'Part 3 · Version history' : '板块三 · 历史版本与回溯',
        selector: '#btn-hist-toggle',
        menuSelector: '#hist-menu',
        preferSide: 'left-of-menu',
        title: isEn ? 'Milestone archive & selective rollback' : '历史版本归档与局部恢复',
        desc: isEn
          ? 'Every finalized milestone is archived here. Reopen any past snapshot, compare any two versions, or restore a single passage back to an earlier version.'
          : '每次「阶段定稿」归档后，这里会保存各个历史定稿节点，方便随时切换回看、发起跨版本对照，或只把某一处恢复到旧版本。',
        hint: isEn ? 'Please click the pulsing dot to inspect the version menu.' : '请点击闪烁处的「历史版本」，提前熟悉它的位置。',
        interactSelector: '#btn-hist-toggle',
      },
      {
        id: 'handoff',
        module: 'handoff',
        chapter: isEn ? 'Part 4 · Export & AI handoff' : '板块四 · 导出与交接给 AI',
        selector: '#btn-ai-handoff',
        preferSide: 'left-of-drawer',
        closeOnModal: '#ai-handoff-backdrop',
        title: isEn ? 'One-click AI handoff & export' : '一键交接给 AI 与导出副本',
        desc: isEn
          ? 'When done reviewing, click here to copy a ready-to-paste prompt for your AI assistant ("Continue revising" or "Finalize milestone"). Use "Export copy" beside it whenever you want a shareable file.'
          : '审完后直接点这里，一键复制汇总好全部意见的指令发给 AI（「继续下一轮修改」或「阶段定稿」）；需要外发给他人留档时，点旁边的「导出副本」。',
        hint: isEn ? 'Please click the pulsing dot, or click Finish to start reviewing.' : '请点击闪烁处预览交接面板，或点「完成引导」开始审稿。',
        interactSelector: '#btn-ai-handoff, #btn-save-review',
      },
    ];
  }

  // Create Welcome Modal, Help Modal, and Spotlight Tour DOM once
  const welcomeBackdrop = document.createElement('div');
  welcomeBackdrop.className = 'ob-backdrop';
  welcomeBackdrop.id = 'ob-welcome-backdrop';
  welcomeBackdrop.setAttribute('role', 'dialog');
  welcomeBackdrop.setAttribute('aria-modal', 'true');
  welcomeBackdrop.setAttribute('aria-labelledby', 'ob-welcome-title');
  welcomeBackdrop.innerHTML =
    `<div class="ob-modal">` +
      `<div class="ob-head">` +
        `<div>` +
          `<h2 class="ob-title" id="ob-welcome-title">${isEn ? 'Welcome to AI Doc Diff' : '欢迎使用 AI Doc Diff · 文稿对照'}</h2>` +
          `<p class="ob-sub">${isEn
            ? 'Review every AI edit clearly side-by-side with margin notes, keep full control of your text, and hand feedback back in one click.'
            : '用清晰排版对照核验 AI 的每一处修改，在旁注里记录意见，并一键交接给 AI 继续改稿或定稿存档。'
          }</p>` +
        `</div>` +
        `<button type="button" class="ob-close" id="ob-welcome-close">${isEn ? 'Close ✕' : '关闭 ✕'}</button>` +
      `</div>` +
      `<div class="ob-welcome-points">` +
        `<div class="ob-welcome-point"><span class="ob-welcome-dot" aria-hidden="true"></span><span>${isEn ? '<strong>1-min interactive tour (4 parts):</strong> follow the pulsing dot to try layouts, body↔note jumps, thread focus, version history, and AI handoff.' : '<strong>1 分钟分板块交互引导：</strong>跟着闪烁光点实际点一遍正文对照、旁注脉络、历史版本与 AI 交接。'}</span></div>` +
        `<div class="ob-welcome-point"><span class="ob-welcome-dot" aria-hidden="true"></span><span>${isEn ? '<strong>100% local & private:</strong> your manuscript, notes, and private info stay strictly on your computer—never uploaded online.' : '<strong>全程纯本机运行：</strong>文稿正文、批注与隐私信息全部留在你的电脑本地，不上传网络。'}</span></div>` +
      `</div>` +
      `<div class="ob-actions">` +
        `<button type="button" class="ob-btn-ghost" id="ob-welcome-skip">${isEn ? 'Skip, find it in top bar later' : '跳过，稍后点左上角「使用引导」查看'}</button>` +
        `<button type="button" class="ob-btn-primary" id="ob-welcome-start">${isEn ? 'Start 1-min interactive tour' : '开始 1 分钟交互引导'}</button>` +
      `</div>` +
    `</div>`;
  document.body.appendChild(welcomeBackdrop);

  const helpBackdrop = document.createElement('div');
  helpBackdrop.className = 'ob-backdrop';
  helpBackdrop.id = 'ob-help-backdrop';
  helpBackdrop.setAttribute('role', 'dialog');
  helpBackdrop.setAttribute('aria-modal', 'true');
  helpBackdrop.setAttribute('aria-labelledby', 'ob-help-title');
  helpBackdrop.innerHTML =
    `<div class="ob-modal ob-modal-wide">` +
      `<div class="ob-head">` +
        `<div>` +
          `<h2 class="ob-title" id="ob-help-title">${isEn ? 'Guide & Quick Reference' : '使用引导与功能速查'}</h2>` +
          `<p class="ob-sub">${isEn ? 'Run the full walkthrough, jump into any part, or check shortcuts below.' : '可从头走一遍完整交互引导，也可按板块单独查看，或速查快捷键。'}</p>` +
        `</div>` +
        `<button type="button" class="ob-close" id="ob-help-close">${isEn ? 'Close ✕' : '关闭 ✕'}</button>` +
      `</div>` +
      `<div class="ob-help-banner">` +
        `<span class="ob-help-banner-text">${isEn ? 'Follow the pulsing dot through all 4 parts (~1 min).' : '跟着闪烁提示走完 4 个板块的全部核心功能（约 1 分钟）。'}</span>` +
        `<button type="button" class="ob-btn-primary" id="ob-help-start-tour">${isEn ? 'Start full tour' : '从头开始完整引导'}</button>` +
      `</div>` +
      `<h3 class="ob-sec-title">${isEn ? 'Jump to a part' : '按板块单独体验'}</h3>` +
      `<div class="ob-help-modules">${MODULES.map(m =>
        `<button type="button" class="ob-mod-btn" data-ob-module="${escHtml(m.id)}">` +
          `<span class="ob-mod-title">${escHtml(m.title)}</span>` +
          `<span class="ob-mod-desc">${escHtml(m.desc)}</span>` +
        `</button>`
      ).join('')}</div>` +
      `<h3 class="ob-sec-title">${isEn ? 'Key features checklist' : '核心功能清单'}</h3>` +
      `<div class="ob-checklist" id="ob-help-checklist"></div>` +
      `<p class="ob-privacy-note">${isEn
        ? 'Checkmarks are stored locally in your browser only—never uploaded online.'
        : '勾选状态仅记录于本机浏览器中，不上传网络。'
      }</p>` +
      `<h3 class="ob-sec-title">${isEn ? 'Keyboard shortcuts' : '常用快捷键'}</h3>` +
      `<div class="ob-shortcuts">${SHORTCUTS.map(([k, d]) =>
        `<div class="ob-shortcut-row"><span>${escHtml(d)}</span><kbd class="ob-kbd">${escHtml(k)}</kbd></div>`
      ).join('')}</div>` +
    `</div>`;
  document.body.appendChild(helpBackdrop);

  const tourLayer = document.createElement('div');
  tourLayer.className = 'ob-tour-layer';
  tourLayer.id = 'ob-tour-layer';
  tourLayer.innerHTML =
    `<svg class="ob-tour-svg" aria-hidden="true">` +
      `<defs><mask id="ob-tour-mask"><rect x="0" y="0" width="100%" height="100%" fill="white"/>` +
      `<rect id="ob-mask-cutout" x="0" y="0" width="0" height="0" rx="10" ry="10" fill="black"/></mask></defs>` +
      `<rect x="0" y="0" width="100%" height="100%" fill="rgba(15, 23, 42, 0.46)" mask="url(#ob-tour-mask)"/>` +
    `</svg>` +
    `<div class="ob-spotlight-ring" id="ob-spotlight-ring" aria-hidden="true"></div>` +
    `<div class="ob-beacon" id="ob-beacon" aria-hidden="true"></div>` +
    `<div class="ob-popover" id="ob-popover" role="dialog" aria-modal="false" aria-labelledby="ob-pop-title">` +
      `<div class="ob-pop-meta"><span class="ob-pop-chapter" id="ob-pop-chapter"></span><span id="ob-pop-step">1 / 9</span></div>` +
      `<div class="ob-pop-meta" style="margin-top:-2px;margin-bottom:4px;"><span></span><span class="ob-pop-tried" id="ob-pop-tried">${isEn ? '✓ Completed this step' : '✓ 已完成这一步'}</span></div>` +
      `<h3 class="ob-pop-title" id="ob-pop-title"></h3>` +
      `<p class="ob-pop-desc" id="ob-pop-desc"></p>` +
      `<p class="ob-pop-hint" id="ob-pop-hint"></p>` +
      `<div class="ob-pop-foot">` +
        `<button type="button" class="ob-pop-skip" id="ob-pop-skip">${isEn ? 'Exit tour' : '退出引导'}</button>` +
        `<div class="ob-pop-nav">` +
          `<button type="button" class="ob-btn-ghost" id="ob-pop-prev">${isEn ? 'Back' : '上一步'}</button>` +
          `<button type="button" class="ob-btn-primary" id="ob-pop-next">${isEn ? 'Next' : '下一步'}</button>` +
        `</div>` +
      `</div>` +
    `</div>`;
  document.body.appendChild(tourLayer);

  const maskCutout = document.getElementById('ob-mask-cutout');
  const ringEl = document.getElementById('ob-spotlight-ring');
  const beaconEl = document.getElementById('ob-beacon');
  const popEl = document.getElementById('ob-popover');
  const popChapterEl = document.getElementById('ob-pop-chapter');
  const popStepEl = document.getElementById('ob-pop-step');
  const popTriedEl = document.getElementById('ob-pop-tried');
  const popTitleEl = document.getElementById('ob-pop-title');
  const popDescEl = document.getElementById('ob-pop-desc');
  const popHintEl = document.getElementById('ob-pop-hint');
  const popPrevBtn = document.getElementById('ob-pop-prev');
  const popNextBtn = document.getElementById('ob-pop-next');
  const popSkipBtn = document.getElementById('ob-pop-skip');

  let activeSteps = [];
  let curIdx = -1;
  let curTargetEl = null;

  function renderHelpChecklist() {
    const box = document.getElementById('ob-help-checklist');
    if (!box) return;
    const used = loadUsedSet();
    box.innerHTML = CHECKLIST_ITEMS.map(item => {
      const done = used.has(item.key);
      return `<div class="ob-check-item${done ? ' is-done' : ''}">` +
        `<span class="ob-check-mark" aria-hidden="true">${done ? '✓' : '·'}</span>` +
        `<span><span class="ob-check-title">${escHtml(item.title)}</span>` +
        `<span class="ob-check-desc">${escHtml(item.desc)}</span></span>` +
      `</div>`;
    }).join('');
  }

  function openHelp() {
    closeTour();
    welcomeBackdrop.classList.remove('is-open');
    renderHelpChecklist();
    helpBackdrop.classList.add('is-open');
  }
  function closeHelp() {
    helpBackdrop.classList.remove('is-open');
  }

  function positionSpotlight() {
    if (curIdx < 0 || !curTargetEl || !tourLayer.classList.contains('is-open')) return;
    const step = activeSteps[curIdx] || {};

    if (step.closeOnModal) {
      const modalEl = document.querySelector(step.closeOnModal);
      if (modalEl && modalEl.classList.contains('is-open')) {
        closeTour();
        return;
      }
    }

    const baseRect = curTargetEl.getBoundingClientRect();
    let unionLeft = baseRect.left;
    let unionTop = baseRect.top;
    let unionRight = baseRect.right;
    let unionBottom = baseRect.bottom;

    let openMenuRect = null;
    if (step.menuSelector) {
      const menuEl = document.querySelector(step.menuSelector);
      if (menuEl && isVisible(menuEl)) {
        openMenuRect = menuEl.getBoundingClientRect();
        unionLeft = Math.min(unionLeft, openMenuRect.left);
        unionTop = Math.min(unionTop, openMenuRect.top);
        unionRight = Math.max(unionRight, openMenuRect.right);
        unionBottom = Math.max(unionBottom, openMenuRect.bottom);
      }
    }

    const pad = 6;
    const x = Math.max(4, unionLeft - pad);
    const y = Math.max(4, unionTop - pad);
    const w = Math.min(window.innerWidth - x - 4, (unionRight - unionLeft) + pad * 2);
    const h = Math.min(window.innerHeight - y - 4, (unionBottom - unionTop) + pad * 2);

    maskCutout.setAttribute('x', String(x));
    maskCutout.setAttribute('y', String(y));
    maskCutout.setAttribute('width', String(Math.max(0, w)));
    maskCutout.setAttribute('height', String(Math.max(0, h)));

    ringEl.style.left = `${x}px`;
    ringEl.style.top = `${y}px`;
    ringEl.style.width = `${Math.max(0, w)}px`;
    ringEl.style.height = `${Math.max(0, h)}px`;

    // Position pulsing beacon at the top-right edge of the clickable target
    const bx = Math.min(window.innerWidth - 12, Math.max(12, baseRect.right - 2));
    const by = Math.min(window.innerHeight - 12, Math.max(12, baseRect.top + 2));
    beaconEl.style.left = `${Math.round(bx)}px`;
    beaconEl.style.top = `${Math.round(by)}px`;

    // Zero-occlusion popover placement
    const popRect = popEl.getBoundingClientRect();
    const pw = popRect.width || 348;
    const ph = popRect.height || 220;
    const gap = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const drawerEl = document.getElementById('mn-search-drawer');
    const drawerVisible = drawerEl && isVisible(drawerEl) && vw > 900;
    const drawerRect = drawerVisible ? drawerEl.getBoundingClientRect() : null;
    const inDrawer = !!(drawerVisible && curTargetEl.closest && curTargetEl.closest('#mn-search-drawer'));

    let top = y + h + gap;
    let left = x;

    if ((step.preferSide === 'left-of-drawer' || inDrawer) && drawerRect && drawerRect.left >= pw + gap + 12) {
      left = drawerRect.left - pw - gap;
      top = Math.max(64, Math.min(vh - ph - 16, baseRect.top));
    } else if (step.preferSide === 'right-of-menu') {
      const menuRightEdge = openMenuRect ? openMenuRect.right : Math.max(baseRect.right, baseRect.left + 290);
      const maxRightBound = drawerRect ? (drawerRect.left - gap) : (vw - 12);
      if (menuRightEdge + gap + pw <= maxRightBound) {
        left = menuRightEdge + gap;
        top = Math.max(64, Math.min(vh - ph - 16, baseRect.top));
      } else {
        const menuBottom = openMenuRect ? openMenuRect.bottom : (baseRect.bottom + 220);
        left = Math.max(12, Math.min(maxRightBound - pw, baseRect.left));
        top = Math.min(vh - ph - 12, menuBottom + gap);
      }
    } else if (step.preferSide === 'left-of-menu') {
      const menuLeftEdge = openMenuRect ? openMenuRect.left : Math.min(baseRect.left, baseRect.right - 320);
      if (menuLeftEdge - gap - pw >= 12) {
        left = menuLeftEdge - gap - pw;
        top = Math.max(64, Math.min(vh - ph - 16, baseRect.top));
      } else {
        const menuBottom = openMenuRect ? openMenuRect.bottom : (baseRect.bottom + 180);
        left = Math.max(12, Math.min(vw - pw - 12, baseRect.right - pw));
        top = Math.min(vh - ph - 12, menuBottom + gap);
      }
    } else {
      const maxRightBound = (drawerRect && !inDrawer) ? (drawerRect.left - gap) : (vw - 12);
      if (top + ph + 12 > vh) {
        if (y - ph - gap >= 12) top = y - ph - gap;
        else if (x > pw + gap + 12) { left = x - pw - gap; top = Math.max(16, Math.min(vh - ph - 16, y)); }
        else top = Math.max(12, vh - ph - 12);
      }
      if (left + pw > maxRightBound) left = Math.max(12, maxRightBound - pw);
    }

    if (left + pw + 12 > vw) left = vw - pw - 12;
    if (left < 12) left = 12;
    if (top + ph + 12 > vh) top = Math.max(12, vh - ph - 12);

    popEl.style.top = `${Math.round(top)}px`;
    popEl.style.left = `${Math.round(left)}px`;
  }

  function resolveStepTarget(step) {
    if (!step || !step.selector) return null;
    const parts = step.selector.split(',').map(s => s.trim()).filter(Boolean);
    for (const sel of parts) {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) return el;
    }
    return null;
  }

  function showStep(idx) {
    if (idx < 0 || idx >= activeSteps.length) {
      closeTour();
      return;
    }
    curIdx = idx;
    const step = activeSteps[idx];
    const target = resolveStepTarget(step);
    if (!target) {
      if (idx + 1 < activeSteps.length) showStep(idx + 1);
      else closeTour();
      return;
    }
    curTargetEl = target;
    try {
      const r = target.getBoundingClientRect();
      if (r.top < 56 || r.bottom > window.innerHeight - 40) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    } catch (_) {}

    popChapterEl.textContent = step.chapter || '';
    popStepEl.textContent = `${idx + 1} / ${activeSteps.length}`;
    popTriedEl.classList.remove('is-show');
    beaconEl.classList.remove('is-hidden');
    popTitleEl.textContent = step.title;
    popDescEl.textContent = step.desc;
    popHintEl.textContent = step.hint;
    popPrevBtn.style.display = idx === 0 ? 'none' : '';
    popNextBtn.textContent = (idx === activeSteps.length - 1)
      ? (isEn ? 'Finish' : '完成引导')
      : (isEn ? 'Next' : '下一步');

    tourLayer.classList.add('is-open');
    requestAnimationFrame(() => {
      positionSpotlight();
      setTimeout(positionSpotlight, 260);
    });
  }

  function startTour(moduleFilter) {
    welcomeBackdrop.classList.remove('is-open');
    helpBackdrop.classList.remove('is-open');
    setTourDone();
    const mnBtn = document.getElementById('btn-margin-notes');
    if (mnBtn && mnBtn.getAttribute('aria-pressed') === 'false' && window.innerWidth > 900) {
      mnBtn.click();
    }
    const all = getTourSteps();
    const scoped = moduleFilter ? all.filter(s => s.module === moduleFilter) : all;
    activeSteps = scoped.filter(s => !!resolveStepTarget(s));
    if (!activeSteps.length) return;
    showStep(0);
  }

  function closeTour() {
    tourLayer.classList.remove('is-open');
    curIdx = -1;
    curTargetEl = null;
  }

  // Detect live interaction with the highlighted step target and keep cutout synced with open menus
  document.addEventListener('click', (e) => {
    if (curIdx < 0 || !tourLayer.classList.contains('is-open')) return;
    const step = activeSteps[curIdx];
    if (step && step.interactSelector && e.target && e.target.closest && e.target.closest(step.interactSelector)) {
      markUsed(step.id);
      popTriedEl.classList.add('is-show');
      beaconEl.classList.add('is-hidden');
    }
    setTimeout(positionSpotlight, 40);
    setTimeout(positionSpotlight, 180);
  }, true);

  window.addEventListener('resize', positionSpotlight);
  window.addEventListener('scroll', positionSpotlight, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (tourLayer.classList.contains('is-open')) closeTour();
      if (welcomeBackdrop.classList.contains('is-open')) {
        setTourDone();
        welcomeBackdrop.classList.remove('is-open');
      }
      if (helpBackdrop.classList.contains('is-open')) closeHelp();
    } else if (tourLayer.classList.contains('is-open')) {
      if (e.key === 'ArrowRight') showStep(curIdx + 1);
      else if (e.key === 'ArrowLeft' && curIdx > 0) showStep(curIdx - 1);
    }
  });

  if (guideBtn) guideBtn.addEventListener('click', openHelp);

  const wClose = document.getElementById('ob-welcome-close');
  const wSkip = document.getElementById('ob-welcome-skip');
  const wStart = document.getElementById('ob-welcome-start');
  if (wClose) wClose.addEventListener('click', () => { setTourDone(); welcomeBackdrop.classList.remove('is-open'); });
  if (wSkip) wSkip.addEventListener('click', () => { setTourDone(); welcomeBackdrop.classList.remove('is-open'); });
  if (wStart) wStart.addEventListener('click', () => startTour());
  welcomeBackdrop.addEventListener('click', (e) => {
    if (e.target === welcomeBackdrop) { setTourDone(); welcomeBackdrop.classList.remove('is-open'); }
  });

  const hClose = document.getElementById('ob-help-close');
  const hStart = document.getElementById('ob-help-start-tour');
  if (hClose) hClose.addEventListener('click', closeHelp);
  if (hStart) hStart.addEventListener('click', () => startTour());
  helpBackdrop.addEventListener('click', (e) => {
    if (e.target === helpBackdrop) { closeHelp(); return; }
    const modBtn = e.target && e.target.closest ? e.target.closest('.ob-mod-btn[data-ob-module]') : null;
    if (modBtn) startTour(modBtn.getAttribute('data-ob-module') || '');
  });

  popPrevBtn.addEventListener('click', () => showStep(curIdx - 1));
  popNextBtn.addEventListener('click', () => showStep(curIdx + 1));
  popSkipBtn.addEventListener('click', closeTour);

  const skipParam = /[?&]notour=1(?:&|$)/.test(window.location.search || '');
  if (!isTourDone() && !isArchived && !skipParam) {
    setTimeout(() => {
      if (!helpBackdrop.classList.contains('is-open') && !tourLayer.classList.contains('is-open')) {
        welcomeBackdrop.classList.add('is-open');
      }
    }, 450);
  }
})();
