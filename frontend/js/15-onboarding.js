/* === 15-onboarding.js: Two-Layer Progressive Onboarding, 5-Scenario Deep Guide & Restrained Micro-Tips === */
(function initOnboardingAndHelp() {
  const TOUR_DONE_KEY = 'ai_doc_diff_tour_v1_done';
  const TIPS_USED_KEY = 'ai_doc_diff_tips_used_v1';
  const MICRO_TIPS_KEY = 'ai_doc_diff_micro_tips_v1';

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
    guideBtn.setAttribute('data-tip', 'Guide: interactive tour, deep-dive scenarios, and shortcuts');
  }

  function loadStoredSet(key) {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }
  function saveStoredSet(key, setObj) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(setObj))); } catch (_) {}
  }
  function loadUsedSet() { return loadStoredSet(TIPS_USED_KEY); }
  function markUsed(key) {
    const s = loadUsedSet();
    if (s.has(key)) return;
    s.add(key);
    saveStoredSet(TIPS_USED_KEY, s);
  }
  function isMicroTipDismissed(id) { return loadStoredSet(MICRO_TIPS_KEY).has(id); }
  function dismissMicroTip(id) {
    const s = loadStoredSet(MICRO_TIPS_KEY);
    if (s.has(id)) return;
    s.add(id);
    saveStoredSet(MICRO_TIPS_KEY, s);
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
    if (t.closest('#mn-user-trigger, #mn-uc-save')) markUsed('select');
    if (t.closest('.mn-view-btn[data-view="thread"]')) markUsed('thread');
    if (t.closest('#mn-filter-toggle, #search-scope-btn, #body-search-input')) markUsed('filter');
    if (t.closest('.mn-search-item, .diff-para.has-notes, .mn-jump-btn')) markUsed('jump');
    if (t.closest('.mn-act-approve, .mn-act-revise, .mn-act-reject, .mn-approve-btn, .mn-revise-btn, #btn-mn-status-toggle, .mn-batch-toggle-btn')) markUsed('review');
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

  const SCENARIOS = isEn
    ? [
        {
          id: 'reading',
          title: '1. Reading edits & drag-select hand-edits',
          desc: 'Diff layouts, full context, body search, plus custom notes and direct replacement previews.',
          points: [
            ['Three diff layouts', 'Switch between Inline marks, Side-by-side columns, and Stacked comparison; click "Show full text" to expand unchanged paragraphs.'],
            ['Drag-select custom notes', 'Highlight any phrase in the left document body and click "+ Add note / hand-edit" to pin a comment right on that wording.'],
            ['Live hand-edit preview', 'Type into "Replace directly with..." to preview red-strike / green-add changes inline and collect them in the top-right dock for verbatim AI handoff.'],
          ],
        },
        {
          id: 'review',
          title: '2. Margin notes, thread focus & batch review',
          desc: 'Bidirectional jumps, single-thread focus, whole-thread actions, and Shift range selection.',
          points: [
            ['Bidirectional jump', 'Click any margin note to jump straight to its paragraph, or click a marked edit in the body to jump back to its note (use J / K to step through).'],
            ['Single-thread focus', 'Switch to "Threads" and pick one topic to scroll that module independently; press [ or ] to move between edits in the thread.'],
            ['Whole-thread & multi-select', 'Expand a thread to use "✓ Accept thread / ✎ Revise thread", or turn on "☑ Multi-select" and Shift-click to select a range of cards.'],
          ],
        },
        {
          id: 'cross_fig',
          title: '3. Cross-section moves & figure comparison',
          desc: 'Verify relocated passages with ↗ links and inspect side-by-side LaTeX / Markdown figures.',
          points: [
            ['Cross-section move links', 'When a passage moves to another section, its note shows a ↗ jump link so you can hop between origin and destination to verify nothing was dropped.'],
            ['Visual figure diff', 'Changed images and captions render side by side in the body; click any figure to zoom in and compare details.'],
          ],
        },
        {
          id: 'history',
          title: '4. Version history & selective rollback',
          desc: 'Archived milestones, cross-version diffs, and single-passage restore (visible even on round 1).',
          points: [
            ['Automatic milestone archive', 'Every time you finalize a round, that review snapshot is archived under "Version history" so you can reopen it anytime.'],
            ['Cross-version comparison', 'Pick any two archived milestones at the bottom of the Version history menu to generate a prompt comparing them.'],
            ['Single-passage restore', 'Inside any archived snapshot, each margin note includes "↩ Restore this version" to roll back just that passage without undoing later work.'],
          ],
        },
        {
          id: 'handoff',
          title: '5. Multi-round AI handoff & finalization',
          desc: 'When to use "Continue revising" vs. "Finalize milestone", with automatic hand-edit anchors.',
          points: [
            ['Continue revising', 'Use whenever "✎ Revise" notes or author hand-edits remain. Your baseline stays anchored and the copied prompt includes every note, hand-edit ID, and surrounding context.'],
            ['Finalize milestone', 'Use once all edits are marked "✓ Accept" and no hand-edits are pending. AI archives this round locally and advances the baseline for a clean next round.'],
            ['Local-only autosave', 'All decisions and hand-edits save automatically in your browser. Use "Export copy" only when sharing a standalone file with others.'],
          ],
        },
      ]
    : [
        {
          id: 'reading',
          title: '场景一 · 正文阅读与划词手改',
          desc: '对照布局、展开全文、正文搜索，以及拖选正文新增批注与手改预览。',
          points: [
            ['三种对照布局', '顶部随时切换「行内标改 / 左右分栏 / 上下对照」，点「显示全文」可展开未改动段落通读上下文。'],
            ['划词新增批注', '在左侧正文中直接拖选任意词句，点击浮出的「+ 新增批注 / 手改」，即可在原位写下意见。'],
            ['手改红删绿增预览', '在批注框填写「直接改为……」，正文立刻显示红删绿增预览，并在右侧顶部集中归档，交接时自动带给 AI 原样落盘。'],
          ],
        },
        {
          id: 'review',
          title: '场景二 · 旁注联动与脉络批量',
          desc: '双向跳转、按脉络单模块聚焦、整组表态与 Shift 区间多选。',
          points: [
            ['正文与旁注双向跳转', '点右侧旁注直达左侧正文段落，点正文标改反向定位旁注；用 J / K 可连续逐条浏览。'],
            ['按脉络单模块聚焦', '切到「按脉络」后，点选某一主题即可只看该模块并独立滚动，按 [ / ] 在脉络内前后跳转。'],
            ['整组表态与连选', '展开脉络后可直接点「✓ 接受本脉络 / ✎ 修改本脉络」；开启「☑ 多选」后按住 Shift 点击可连续勾选多张卡片。'],
          ],
        },
        {
          id: 'cross_fig',
          title: '场景三 · 跨节移动与插图核验',
          desc: '跨章节挪动 ↗ 双向核实，以及 LaTeX / Markdown 插图视觉对照。',
          points: [
            ['跨节移动双向核实', '段落被整段挪到其他章节时，旁注附带 ↗ 跳转链接，点一下即可往返原处与新处核对是否遗漏内容。'],
            ['插图视觉对照', '文档含插图改动时，正文会并排展示修改前后的图片与图注改动，点击图片可放大细看。'],
          ],
        },
        {
          id: 'history',
          title: '场景四 · 历史版本与局部恢复',
          desc: '阶段定稿归档、跨版本对照与单处回滚（首轮尚无存档时也可先了解用法）。',
          points: [
            ['阶段定稿自动归档', '每次审完并执行「阶段定稿」后，旧一轮审阅页会自动归档到「历史版本」菜单，随时可回看。'],
            ['跨版本对照', '在「历史版本」菜单底部选择任意两个归档节点，即可生成跨版本对比指令，让 AI 汇总两版差异。'],
            ['单处局部恢复', '打开任意历史归档页时，每条旁注都会出现「↩ 按此版本恢复」，只回滚那一处而不影响其他已定稿内容。'],
          ],
        },
        {
          id: 'handoff',
          title: '场景五 · AI 多轮交接与定稿',
          desc: '区分「继续下一轮修改」与「阶段定稿」，自动附带手改清单与上下文锚点。',
          points: [
            ['继续下一轮修改', '还有「✎ 需修改」或人工批注与待定修改时使用。对比起点保持不变，交接指令自动附带全部未通过意见、人工批注编号与前后文定位，交由 AI 先评估风险再处理。'],
            ['阶段定稿并归档', '本轮改动全部点过「✓ 接受」且无待处理手改后使用。AI 在本地存档并推进对比起点，下一轮不再重复显示旧改动。'],
            ['纯本机自动保存', '所有表态、意见与手改都自动留在浏览器本地；需要外发给合作者时，再点「导出副本」。'],
          ],
        },
      ];

  const CHECKLIST_ITEMS = isEn
    ? [
        { key: 'layout', title: 'Switch diff layout', desc: 'Inline, Side-by-side, or Stacked comparison.' },
        { key: 'select', title: 'Drag-select note & hand-edit', desc: 'Highlight any text to add a note or direct replacement preview.' },
        { key: 'jump', title: 'Body ↔ margin-note jump', desc: 'Click any note or highlighted edit to jump both ways.' },
        { key: 'thread', title: 'Thread focus & module batch', desc: 'Focus one topic thread and batch-accept or revise.' },
        { key: 'review', title: 'Approve, comment & multi-select', desc: 'Mark ✓ Accept / ✎ Revise or Shift-select cards.' },
        { key: 'history', title: 'Milestone version history', desc: 'Reopen past snapshots, compare, or restore one passage.' },
        { key: 'handoff', title: 'One-click AI handoff', desc: 'Send feedback or finalize a milestone in one paste.' },
      ]
    : [
        { key: 'layout', title: '切换对照布局', desc: '按习惯切换「行内标改 / 左右分栏 / 上下对照」。' },
        { key: 'select', title: '划词批注与手改预览', desc: '拖选正文词句新增批注，或直接手改并实时预览。' },
        { key: 'jump', title: '正文与旁注双向跳转', desc: '点旁注直达正文段落，点正文标改反向定位旁注。' },
        { key: 'thread', title: '按脉络聚焦与整组表态', desc: '聚焦单一模块独立滚动，或对整条脉络批量处理。' },
        { key: 'review', title: '逐条表态与多选批处理', desc: '单条点「✓ 接受 / ✎ 需修改」，或按住 Shift 连选卡片。' },
        { key: 'history', title: '历史版本与局部恢复', desc: '随时回看归档节点、跨版本对照或单处回滚。' },
        { key: 'handoff', title: '一键交接给 AI', desc: '复制交接指令发给 AI，继续改稿或阶段定稿。' },
      ];

  const SHORTCUTS = isEn
    ? [
        ['J / K', 'Next / previous margin note'],
        ['[ / ]', 'Next / previous item in thread'],
        ['Cmd / Ctrl + Enter', 'Save custom note or hand-edit'],
        ['/', 'Focus search box'],
        ['Esc', 'Close modal or exit focus'],
      ]
    : [
        ['J / K', '跳到下一条 / 上一条旁注'],
        ['[ / ]', '在当前脉络中切换上 / 下一处'],
        ['Cmd / Ctrl + Enter', '保存当前划词批注或手改'],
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
        core: false,
        chapter: isEn ? 'Scenario 1 · Reading & hand-edits' : '场景一 · 正文阅读与划词手改',
        selector: '#btn-sidebar',
        preferSide: 'right-of-menu',
        title: isEn ? 'Chapter directory & progress' : '章节目录与审阅进度',
        desc: isEn
          ? 'Open the chapter outline anytime to see which sections changed, track your review progress, and jump straight to any section.'
          : '打开章节目录可以看到哪些章节有改动、整体审阅进度，并一键跳到对应章节。',
        hint: isEn ? 'Click the pulsing dot to open the directory.' : '请点击闪烁处，打开章节目录看一眼。',
        interactSelector: '#btn-sidebar',
      },
      {
        id: 'layout',
        module: 'reading',
        core: true,
        chapter: isEn ? 'Scenario 1 · Reading & hand-edits' : '场景一 · 正文阅读与划词手改',
        selector: '#btn-layout-toggle',
        menuSelector: '#tb-layout-menu',
        preferSide: 'right-of-menu',
        title: isEn ? 'Switch diff layout' : '切换正文对照布局',
        desc: isEn
          ? 'Switch between Inline marks, Side-by-side columns, and Stacked comparison. Use "Show full text" right beside it to expand unchanged paragraphs.'
          : '随时切换「行内标改」「左右分栏」或「上下对照」；旁边还能一键「显示全文」或搜索正文关键词。',
        hint: isEn ? 'Click the pulsing dot and pick a layout.' : '请点击闪烁处，选择习惯的对照方式。',
        interactSelector: '#btn-layout-toggle, .tb-layout-opt[data-layout]',
      },
      {
        id: 'read',
        module: 'reading',
        core: false,
        chapter: isEn ? 'Scenario 1 · Reading & hand-edits' : '场景一 · 正文阅读与划词手改',
        selector: '#btn-expand-unchanged',
        preferSide: 'right-of-menu',
        title: isEn ? 'Show full text & body search' : '展开全文与正文搜索',
        desc: isEn
          ? 'Unchanged paragraphs stay folded by default so you focus on edits. Click here to expand full context, or search any phrase right beside it.'
          : '未改动段落默认折叠以便聚焦改动；需要通读上下文时点这里展开全文，旁边可随时搜索正文关键词。',
        hint: isEn ? 'Click the pulsing dot to toggle full text.' : '请点击闪烁处，体验展开或收起未改动段落。',
        interactSelector: '#btn-expand-unchanged, #body-search-input',
      },
      {
        id: 'select',
        module: 'reading',
        core: true,
        chapter: isEn ? 'Scenario 1 · Reading & hand-edits' : '场景一 · 正文阅读与划词手改',
        selector: '.diff-para, .diff-block, .sec-body',
        preferSide: 'left-of-drawer',
        hideBeacon: true,
        title: isEn ? 'Drag-select to add notes or hand-edits' : '划词新增批注与手改预览',
        desc: isEn
          ? 'Drag-select any phrase in the body to pop up "+ Add note / hand-edit". Fill in "Replace directly with..." for an instant red-strike / green-add preview that AI applies verbatim.'
          : '直接在正文中拖选任意词句，会浮出「+ 新增批注 / 手改」按钮；填写「直接改为……」还能立刻看到红删绿增预览，交接时自动带给 AI 原样落盘。',
        hint: isEn ? 'Try dragging across a few words in the highlighted paragraph.' : '试着在框选的正文里拖选几个字，看看浮出的批注按钮。',
        interactSelector: '#mn-user-trigger, #mn-user-composer, #mn-uc-save',
      },
      {
        id: 'jump',
        module: 'review',
        core: true,
        chapter: isEn ? 'Scenario 2 · Notes & thread focus' : '场景二 · 旁注联动与脉络批量',
        selector: '.mn-search-item[data-note-id], #mn-search-list',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Bidirectional jump (Body ↔ Notes)' : '正文与旁注双向跳转',
        desc: isEn
          ? 'Click any margin-note card on the right to jump straight to its paragraph on the left; clicking a marked change in the body jumps right back to its note.'
          : '点击右侧任意一张旁注卡片，左侧正文会自动滚到对应段落；点击正文中的标改处，也会反向定位到对应旁注。',
        hint: isEn ? 'Click the highlighted margin-note card to try jumping.' : '请点击闪烁的旁注卡片，体验左右双向联动。',
        interactSelector: '.mn-search-item[data-note-id], .diff-para.has-notes',
      },
      {
        id: 'thread',
        module: 'review',
        core: true,
        chapter: isEn ? 'Scenario 2 · Notes & thread focus' : '场景二 · 旁注联动与脉络批量',
        selector: '#btn-mn-view-toggle',
        menuSelector: '#mn-view-toggle, .mn-mod-bar',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Thread focus & whole-module batch' : '按脉络聚焦与整组批量表态',
        desc: isEn
          ? 'Switch to "Threads" to group related edits by theme. Pick one thread to scroll it independently, use "✓ Accept thread / ✎ Revise thread", or turn on "☑ Multi-select" with Shift-click.'
          : '切到「按脉络」后，同一主题的多处改动会归为一组；点选某一脉络即可独立滚动，展开后可直接「✓ 接受本脉络 / ✎ 修改本脉络」，或开「☑ 多选」按住 Shift 连选。',
        hint: isEn ? 'Click the pulsing dot and select "Threads" to inspect a group.' : '请点击闪烁处并选择「按脉络」，看看分组与整组操作栏。',
        interactSelector: '#btn-mn-view-toggle, .mn-view-btn[data-view="thread"], .mn-mod-bar',
      },
      {
        id: 'filter',
        module: 'review',
        core: false,
        chapter: isEn ? 'Scenario 2 · Notes & thread focus' : '场景二 · 旁注联动与脉络批量',
        selector: '#mn-filter-toggle',
        menuSelector: '#mn-rail-expandable',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Scope filter & note search' : '脉络筛选与旁注搜索',
        desc: isEn
          ? 'Narrow margin notes by thread or editing batch here, or switch the top search bar scope to "Margin notes" to search note titles and reasons.'
          : '改动较多时，可在这里按脉络或最新批次缩小范围；顶栏搜索框切换为「旁注」后也能直接检索旁注标题与修改理由。',
        hint: isEn ? 'Click the pulsing dot to see available filters.' : '请点击闪烁处，展开查看脉络与批次筛选选项。',
        interactSelector: '#mn-filter-toggle, #search-scope-btn, #body-search-input',
      },
      {
        id: 'review',
        module: 'review',
        core: true,
        chapter: isEn ? 'Scenario 2 · Notes & thread focus' : '场景二 · 旁注联动与脉络批量',
        selector: '.mn-search-item[data-note-id] .mn-actions, #btn-mn-status-toggle',
        menuSelector: '#mn-status-pills',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Approve, comment & status filter' : '逐条表态、写意见与状态筛选',
        desc: isEn
          ? 'Mark satisfactory edits "✓ Accept" (dims them out of your way), "✎ Revise" to leave comments, or "✕ Reject" to restore original wording. Switch status filters from the dropdown above.'
          : '满意的改动点「✓ 接受」（自动淡化不再干扰），不满意的点「✎ 需修改」写意见或「✕ 拒绝」；上方状态下拉可随时在「未审 / 需修改 / 已拒绝 / 已接受」间切换。',
        hint: isEn ? 'Click ✓ Accept or ✎ Revise. Changes save locally right away.' : '请点击闪烁处的按钮试一下，每次表态都会自动保存在本机。',
        interactSelector: '.mn-act-approve, .mn-act-revise, .mn-act-reject, .mn-approve-btn, .mn-revise-btn, #btn-mn-status-toggle, .mn-status-pill',
      },
      {
        id: 'cross_jump',
        module: 'cross_fig',
        core: false,
        chapter: isEn ? 'Scenario 3 · Moves & figures' : '场景三 · 跨节移动与插图核验',
        selector: '.mn-jump-btn, .mn-cross-link',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Cross-section move verification' : '跨章节移动双向核实',
        desc: isEn
          ? 'Click the ↗ link to hop directly between where a passage was removed and where it was placed, verifying nothing was lost.'
          : '点击 ↗ 跳转链接，即可在原位置与新位置之间一键往返，确认段落挪动后没有遗漏内容。',
        hint: isEn ? 'Click the highlighted ↗ link to test the jump.' : '请点击闪烁处的 ↗ 链接，体验跨节往返核实。',
        interactSelector: '.mn-jump-btn, .mn-cross-link',
      },
      {
        id: 'figure',
        module: 'cross_fig',
        core: false,
        chapter: isEn ? 'Scenario 3 · Moves & figures' : '场景三 · 跨节移动与插图核验',
        selector: '.mp-fig-diff-widget',
        preferSide: 'left-of-drawer',
        title: isEn ? 'Visual figure comparison' : '插图视觉对照与放大核验',
        desc: isEn
          ? 'Before and after images appear side by side along with caption diffs. Click any image to open the full-size lightbox.'
          : '修改前后的插图与图注改动会并排展示；点击任意图片可放大细看细节。',
        hint: isEn ? 'Click an image inside the highlighted figure block to zoom.' : '点击高亮区域内的图片即可放大查看。',
        interactSelector: '.mp-fig-diff-widget img',
      },
      {
        id: 'history',
        module: 'history',
        core: true,
        chapter: isEn ? 'Scenario 4 · Version history' : '场景四 · 历史版本与局部恢复',
        selector: '#btn-hist-toggle',
        menuSelector: '#hist-menu',
        preferSide: 'left-of-menu',
        title: isEn ? 'Milestone archive & selective rollback' : '历史版本归档与局部恢复',
        desc: isEn
          ? 'Finalized milestones are archived here. Reopen past snapshots, compare any two versions, or click "↩ Restore this version" on a single passage.'
          : '每次「阶段定稿」归档后，这里会保存各历史节点，方便随时回看、发起跨版本对照，或在归档页对单处点「↩ 按此版本恢复」。',
        hint: isEn ? 'Click the pulsing dot to inspect the version menu.' : '请点击闪烁处的「历史版本」，提前熟悉它的位置。',
        interactSelector: '#btn-hist-toggle',
      },
      {
        id: 'handoff',
        module: 'handoff',
        core: true,
        chapter: isEn ? 'Scenario 5 · AI handoff & finalize' : '场景五 · AI 多轮交接与定稿',
        selector: '#btn-ai-handoff',
        modalSelector: '#ai-handoff-backdrop',
        modalCardSelector: '#ai-handoff-modal',
        preferSide: 'left-of-drawer',
        title: isEn ? 'One-click AI handoff & finalization' : '一键交接给 AI 与阶段定稿',
        desc: isEn
          ? 'Copy a ready-to-paste prompt for AI: pick "Continue revising" when revisions or hand-edits remain (keeps baseline & context anchors), or "Finalize milestone" once everything is accepted.'
          : '审完点这里复制交接指令：还有「✎ 需修改」或人工批注与待定修改时用「继续下一轮修改」（保留对比起点并附前后文定位，交由 AI 先评估再处理）；全部「✓ 接受」后用「阶段定稿」存档并开启下一轮。',
        hint: isEn ? 'Click the pulsing dot to open the handoff panel and see both options live.' : '请点击闪烁处打开交接面板，引导会留在旁边陪你看清两个选项的用法。',
        modalHint: isEn
          ? 'Handoff panel is open: pick "Continue revising" when revisions or hand-edits remain, or "Finalize milestone" once all edits are accepted. Click Finish when ready.'
          : '已打开交接面板：还有待改意见或手改时选「继续下一轮修改」；全部点过「✓ 接受」后选「阶段定稿」存档。看完点「完成引导」即可。',
        interactSelector: '#btn-ai-handoff, #btn-save-review, .ai-handoff-copy-btn',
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
          `<h2 class="ob-title" id="ob-welcome-title">${isEn ? 'Welcome to AI Doc Diff' : '欢迎使用 AI Doc Diff · 文稿审校'}</h2>` +
          `<p class="ob-sub">${isEn
            ? 'Review every AI edit clearly side-by-side with margin notes, add your own hand-edits, and hand feedback back in one click.'
            : '用清晰排版核验 AI 的每一处修改，随时划词批注或手改，并一键交接给 AI 继续改稿或阶段定稿。'
          }</p>` +
        `</div>` +
        `<button type="button" class="ob-close" id="ob-welcome-close">${isEn ? 'Close ✕' : '关闭 ✕'}</button>` +
      `</div>` +
      `<div class="ob-welcome-points">` +
        `<div class="ob-welcome-point"><span class="ob-welcome-dot" aria-hidden="true"></span><span>${isEn ? '<strong>1-min interactive tour (7 core steps):</strong> try diff layouts, drag-select hand-edits, thread focus, version history, and live AI handoff.' : '<strong>1 分钟核心交互引导（7 步）：</strong>跟着提示实际体验对照布局、划词手改预览、按脉络聚焦、历史版本与 AI 交接。'}</span></div>` +
        `<div class="ob-welcome-point"><span class="ob-welcome-dot" aria-hidden="true"></span><span>${isEn ? '<strong>100% local & private:</strong> your manuscript, notes, and hand-edits stay strictly on your computer, never uploaded online.' : '<strong>全程纯本机运行：</strong>文稿正文、批注与手改记录全部留在你的电脑本地，不上传网络。'}</span></div>` +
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
          `<h2 class="ob-title" id="ob-help-title">${isEn ? 'Guide & Deep-Dive Reference' : '使用引导与进阶用法'}</h2>` +
          `<p class="ob-sub">${isEn ? 'Run the 7-step core walkthrough, expand any scenario below for deeper tips, or check shortcuts.' : '可走一遍 7 步核心交互引导，也可展开下方 5 个场景查看深度用法或单独演示。'}</p>` +
        `</div>` +
        `<button type="button" class="ob-close" id="ob-help-close">${isEn ? 'Close ✕' : '关闭 ✕'}</button>` +
      `</div>` +
      `<div class="ob-help-banner">` +
        `<span class="ob-help-banner-text">${isEn ? 'Walk through the 7 core interactions (~1 min), including drag-select hand-edits and live AI handoff.' : '约 1 分钟走完 7 步核心流程，覆盖划词手改、脉络批量与 AI 交接面板。'}</span>` +
        `<button type="button" class="ob-btn-primary" id="ob-help-start-tour">${isEn ? 'Start core tour' : '开始核心交互引导'}</button>` +
      `</div>` +
      `<h3 class="ob-sec-title">${isEn ? 'Scenarios & deep-dive guides' : '按场景查看深度用法与交互演示'}</h3>` +
      `<div class="ob-scenario-list">${SCENARIOS.map((sc, idx) =>
        `<details class="ob-scenario"${idx === 0 ? ' open' : ''} data-ob-scenario="${escHtml(sc.id)}">` +
          `<summary class="ob-scenario-sum">` +
            `<span class="ob-scenario-sum-main">` +
              `<span class="ob-mod-title">${escHtml(sc.title)}</span>` +
              `<span class="ob-mod-desc">${escHtml(sc.desc)}</span>` +
            `</span>` +
            `<span class="ob-scenario-caret" aria-hidden="true">▾</span>` +
          `</summary>` +
          `<div class="ob-scenario-body">` +
            `<ul class="ob-scenario-points">${sc.points.map(([lead, body]) =>
              `<li><strong>${escHtml(lead)}</strong>${isEn ? ': ' : '：'}${escHtml(body)}</li>`
            ).join('')}</ul>` +
            `<div class="ob-scenario-foot">` +
              `<button type="button" class="ob-mod-btn" data-ob-module="${escHtml(sc.id)}">${isEn ? 'Interactive walkthrough →' : '交互演示本场景 →'}</button>` +
              `<span class="ob-scenario-note" data-ob-note="${escHtml(sc.id)}" aria-live="polite"></span>` +
            `</div>` +
          `</div>` +
        `</details>`
      ).join('')}</div>` +
      `<h3 class="ob-sec-title">${isEn ? 'Key features checklist' : '核心功能清单'}</h3>` +
      `<div class="ob-checklist" id="ob-help-checklist"></div>` +
      `<p class="ob-privacy-note">${isEn
        ? 'Checkmarks are stored locally in your browser only, never uploaded online.'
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
      `<div class="ob-pop-meta"><span class="ob-pop-chapter" id="ob-pop-chapter"></span><span id="ob-pop-step">1 / 7</span></div>` +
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

  function clearScenarioNotes() {
    helpBackdrop.querySelectorAll('.ob-scenario-note').forEach(el => {
      el.textContent = '';
      el.classList.remove('is-warn');
    });
  }

  function openHelp() {
    closeTour();
    welcomeBackdrop.classList.remove('is-open');
    clearScenarioNotes();
    renderHelpChecklist();
    helpBackdrop.classList.add('is-open');
  }
  function closeHelp() {
    helpBackdrop.classList.remove('is-open');
  }

  function positionSpotlight() {
    if (curIdx < 0 || !curTargetEl || !tourLayer.classList.contains('is-open')) return;
    const step = activeSteps[curIdx] || {};
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popRect = popEl.getBoundingClientRect();
    const pw = popRect.width || 348;
    const ph = popRect.height || 220;
    const gap = 16;

    // Live modal tracking (e.g., AI Handoff modal stays open with tour popover docked cleanly)
    if (step.modalSelector) {
      const modalBackdrop = document.querySelector(step.modalSelector);
      const modalCard = step.modalCardSelector ? document.querySelector(step.modalCardSelector) : null;
      if (modalBackdrop && modalBackdrop.classList.contains('is-open') && modalCard && isVisible(modalCard)) {
        const mr = modalCard.getBoundingClientRect();
        const pad = 4;
        const mx = Math.max(4, mr.left - pad);
        const my = Math.max(4, mr.top - pad);
        const mw = Math.min(vw - mx - 4, mr.width + pad * 2);
        const mh = Math.min(vh - my - 4, mr.height + pad * 2);

        maskCutout.setAttribute('x', String(mx));
        maskCutout.setAttribute('y', String(my));
        maskCutout.setAttribute('width', String(Math.max(0, mw)));
        maskCutout.setAttribute('height', String(Math.max(0, mh)));

        ringEl.style.left = `${mx}px`;
        ringEl.style.top = `${my}px`;
        ringEl.style.width = `${Math.max(0, mw)}px`;
        ringEl.style.height = `${Math.max(0, mh)}px`;
        beaconEl.classList.add('is-hidden');

        if (step.modalHint && popHintEl.textContent !== step.modalHint) {
          popHintEl.textContent = step.modalHint;
        }
        popTriedEl.classList.add('is-show');

        // Dock popover to the right or left of modal if space allows, else bottom-right corner
        let left = vw - pw - 16;
        let top = vh - ph - 16;
        if (mr.right + gap + pw + 12 <= vw) {
          left = mr.right + gap;
          top = Math.max(20, Math.min(vh - ph - 16, mr.top));
        } else if (mr.left - gap - pw >= 12) {
          left = mr.left - gap - pw;
          top = Math.max(20, Math.min(vh - ph - 16, mr.top));
        }
        popEl.style.left = `${Math.round(Math.max(12, left))}px`;
        popEl.style.top = `${Math.round(Math.max(12, top))}px`;
        return;
      } else if (step.hint && popHintEl.textContent !== step.hint) {
        popHintEl.textContent = step.hint;
      }
    }

    const baseRect = curTargetEl.getBoundingClientRect();
    let unionLeft = baseRect.left;
    let unionTop = baseRect.top;
    let unionRight = baseRect.right;
    let unionBottom = baseRect.bottom;

    let openMenuRect = null;
    if (step.menuSelector) {
      const sels = step.menuSelector.split(',').map(s => s.trim()).filter(Boolean);
      for (const sel of sels) {
        const menuEl = document.querySelector(sel);
        if (menuEl && isVisible(menuEl)) {
          const mr = menuEl.getBoundingClientRect();
          if (!openMenuRect) openMenuRect = mr;
          unionLeft = Math.min(unionLeft, mr.left);
          unionTop = Math.min(unionTop, mr.top);
          unionRight = Math.max(unionRight, mr.right);
          unionBottom = Math.max(unionBottom, mr.bottom);
        }
      }
    }

    const pad = 6;
    const x = Math.max(4, unionLeft - pad);
    const y = Math.max(4, unionTop - pad);
    const w = Math.min(vw - x - 4, (unionRight - unionLeft) + pad * 2);
    const h = Math.min(vh - y - 4, (unionBottom - unionTop) + pad * 2);

    maskCutout.setAttribute('x', String(x));
    maskCutout.setAttribute('y', String(y));
    maskCutout.setAttribute('width', String(Math.max(0, w)));
    maskCutout.setAttribute('height', String(Math.max(0, h)));

    ringEl.style.left = `${x}px`;
    ringEl.style.top = `${y}px`;
    ringEl.style.width = `${Math.max(0, w)}px`;
    ringEl.style.height = `${Math.max(0, h)}px`;

    // Position pulsing beacon at the top-right edge of the clickable target
    if (step.hideBeacon) {
      beaconEl.classList.add('is-hidden');
    } else {
      const bx = Math.min(vw - 12, Math.max(12, baseRect.right - 2));
      const by = Math.min(vh - 12, Math.max(12, baseRect.top + 2));
      beaconEl.style.left = `${Math.round(bx)}px`;
      beaconEl.style.top = `${Math.round(by)}px`;
    }

    // Zero-occlusion popover placement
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
    if (step.hideBeacon) beaconEl.classList.add('is-hidden');
    else beaconEl.classList.remove('is-hidden');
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
    const mnBtn = document.getElementById('btn-margin-notes');
    if (mnBtn && mnBtn.getAttribute('aria-pressed') === 'false' && window.innerWidth > 900) {
      mnBtn.click();
    }
    const all = getTourSteps();
    const scoped = moduleFilter
      ? all.filter(s => s.module === moduleFilter)
      : all.filter(s => s.core);
    const available = scoped.filter(s => !!resolveStepTarget(s));
    if (!available.length) {
      if (moduleFilter) {
        const noteEl = helpBackdrop.querySelector(`.ob-scenario-note[data-ob-note="${moduleFilter}"]`);
        if (noteEl) {
          noteEl.textContent = isEn
            ? 'This document has no matching elements for this walkthrough yet.'
            : '当前文稿暂无此场景对应的元素（例如尚未包含跨节移动或插图改动），上方说明已覆盖用法。';
          noteEl.classList.add('is-warn');
        }
      }
      return;
    }
    welcomeBackdrop.classList.remove('is-open');
    helpBackdrop.classList.remove('is-open');
    setTourDone();
    activeSteps = available;
    showStep(0);
  }

  function closeTour() {
    tourLayer.classList.remove('is-open');
    curIdx = -1;
    curTargetEl = null;
  }

  // Detect live interaction with the highlighted step target and keep cutout synced with open menus / modals
  document.addEventListener('click', (e) => {
    if (curIdx < 0 || !tourLayer.classList.contains('is-open')) return;
    const step = activeSteps[curIdx];
    if (step && step.interactSelector && e.target && e.target.closest && e.target.closest(step.interactSelector)) {
      markUsed(step.id);
      popTriedEl.classList.add('is-show');
      beaconEl.classList.add('is-hidden');
    }
    setTimeout(positionSpotlight, 40);
    setTimeout(positionSpotlight, 200);
  }, true);

  // Detect drag-selection trigger / composer appearance for the `select` step
  document.addEventListener('mouseup', () => {
    if (curIdx < 0 || !tourLayer.classList.contains('is-open')) return;
    const step = activeSteps[curIdx];
    if (!step || step.id !== 'select') return;
    setTimeout(() => {
      const trig = document.getElementById('mn-user-trigger');
      const comp = document.getElementById('mn-user-composer');
      if ((trig && isVisible(trig)) || (comp && isVisible(comp))) {
        markUsed('select');
        popTriedEl.classList.add('is-show');
      }
    }, 80);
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

  // === Layer 3: Restrained 1-Time Contextual Micro-Tips ===
  function createMicroTip(id, text) {
    const el = document.createElement('div');
    el.className = 'ob-micro-tip';
    el.id = `ob-tip-${id}`;
    el.setAttribute('role', 'note');
    el.innerHTML =
      `<span class="ob-micro-tip-text">${escHtml(text)}</span>` +
      `<button type="button" class="ob-micro-tip-close" aria-label="${isEn ? 'Dismiss tip' : '关闭提示'}">${isEn ? 'Got it ✕' : '知道了 ✕'}</button>`;
    const closeBtn = el.querySelector('.ob-micro-tip-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        dismissMicroTip(id);
        el.remove();
      });
    }
    return el;
  }

  function showThreadMicroTip() {
    if (isMicroTipDismissed('thread_focus')) return;
    if (document.getElementById('ob-tip-thread_focus')) return;
    const listEl = document.getElementById('mn-search-list');
    if (!listEl || !listEl.parentNode) return;
    const tip = createMicroTip(
      'thread_focus',
      isEn
        ? 'Tip: Pick a thread to focus and scroll it on its own, or expand it to use "✓ Accept thread".'
        : '提示：点选某一脉络可聚焦该模块独立滚动，展开后可直接点「✓ 接受本脉络」批量处理。'
    );
    listEl.parentNode.insertBefore(tip, listEl);
  }
  function hideThreadMicroTip() {
    const el = document.getElementById('ob-tip-thread_focus');
    if (el) el.remove();
  }

  function syncUserNoteMicroTip() {
    const dockEl = document.getElementById('mn-user-notes-dock');
    const existing = document.getElementById('ob-tip-user_note_saved');
    if (!dockEl || !isVisible(dockEl) || !dockEl.children.length || isMicroTipDismissed('user_note_saved')) {
      if (existing) existing.remove();
      return;
    }
    if (existing || !dockEl.parentNode) return;
    const tip = createMicroTip(
      'user_note_saved',
      isEn
        ? 'Tip: Saved notes and hand-edits are included in "AI Handoff" with context anchors so AI applies them verbatim.'
        : '提示：手改与新增批注会自动带入「AI 交接指令」（附上下文定位），交接后 AI 会按原文落盘。'
    );
    dockEl.parentNode.insertBefore(tip, dockEl);
  }

  // Trigger thread_focus tip when switching to thread view
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.mn-view-btn[data-view]') : null;
    if (!btn) return;
    const view = btn.getAttribute('data-view');
    if (view === 'thread') showThreadMicroTip();
    else hideThreadMicroTip();
  }, true);

  // Trigger user_note_saved tip when the author notes dock becomes visible with saved items
  const userDock = document.getElementById('mn-user-notes-dock');
  if (userDock && typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(() => syncUserNoteMicroTip());
    obs.observe(userDock, { attributes: true, attributeFilter: ['style'], childList: true });
  }
  setTimeout(syncUserNoteMicroTip, 500);

  const skipParam = /[?&]notour=1(?:&|$)/.test(window.location.search || '');
  if (!isTourDone() && !isArchived && !skipParam) {
    setTimeout(() => {
      if (!helpBackdrop.classList.contains('is-open') && !tourLayer.classList.contains('is-open')) {
        welcomeBackdrop.classList.add('is-open');
      }
    }, 450);
  }
})();
