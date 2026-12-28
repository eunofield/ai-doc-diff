/* === 06-rail-ui.js: Unified right drawer, cards, thread bar, status/stage/time filters & navigation === */
  const THREAD_COLORS = new Map();
  const THREAD_ORDER = [];
  const THREAD_META = new Map(); // tid -> { color, label, summary, members }

  function buildThreadMetadata() {
    THREAD_COLORS.clear();
    THREAD_ORDER.length = 0;
    THREAD_META.clear();
    const byThread = new Map();
    ALL_INSTANCES.forEach(inst => {
      if (!inst.thread) return;
      if (!byThread.has(inst.thread)) byThread.set(inst.thread, []);
      byThread.get(inst.thread).push(inst);
    });
    let seq = 0;
    byThread.forEach((members, tid) => {
      if (!members.length) return;
      const color = seq % 6;
      seq += 1;
      THREAD_COLORS.set(tid, color);
      if (members.length >= 2) THREAD_ORDER.push(tid);
      const label = members[0].threadLabel || tid;
      const summary = (members.find(m => m.threadSummary) || {}).threadSummary || '';
      THREAD_META.set(tid, { tid, color, label, summary, members });
    });
  }
  buildThreadMetadata();

  function getActiveModeSelector() {
    return document.body.classList.contains('show-full') ? '.mode-full' : '.mode-compact';
  }

  let pinnedNoteId = null;

  function findRightCard(noteId) {
    const escId = cssEsc(noteId);
    return document.querySelector(`#mn-search-list .mn-card[data-note-id="${escId}"]`)
      || document.querySelector(`#mn-search-list .mn-search-item[data-note-id="${escId}"]`);
  }

  const GENERIC_ROUNDS_SHARED = new Set(['', 'default', '默认', '本轮修订', '局部校准', '历史存档', '局部修改']);
  const HASH_ONLY_ROUND_RE_SHARED = /^(?:提交|历史存档|局部修改)\s*#?[0-9a-f]{7,40}$/i;
  const COMMIT_PREFIX_RE_SHARED = /^(?:feat|fix|polish|style|refactor|clarify|docs|chore|test|perf|build|ci)(?:\([^)]*\))?!?:\s*/i;
  function cleanCommitLabelShared(msg) { return String(msg || '').trim().replace(COMMIT_PREFIX_RE_SHARED, '').trim(); }
  function isMeaningfulRoundShared(r) { return !!r && !GENERIC_ROUNDS_SHARED.has(r) && !HASH_ONLY_ROUND_RE_SHARED.test(r); }
  function getLocalBucketShared(inst) {
    const commit = String(inst.commit || '').trim();
    const rawRound = String(inst.blockRound || inst.round || '').trim();
    const shortTs = String(inst.shortTs || '').trim();
    if (commit === 'WORKTREE') {
      return { key: '__local__:WORKTREE', kind: 'worktree', label: '当前草稿（尚未提交）', shortTs, epoch: inst.epoch || Infinity };
    }
    if (commit && /^[0-9a-f]{7,40}$/i.test(commit)) {
      const msgLabel = cleanCommitLabelShared(inst.commitMsg);
      const roundLabel = isMeaningfulRoundShared(rawRound) ? rawRound : '';
      const fallbackTitle = String(inst.title || '').trim();
      const cleanLabel = msgLabel || roundLabel || fallbackTitle || '独立局部修改';
      return { key: `__local__:${commit}`, kind: 'commit', label: cleanLabel, shortTs, epoch: inst.epoch || 0 };
    }
    if (isMeaningfulRoundShared(rawRound)) {
      return { key: `__local__:round:${rawRound}`, kind: 'round', label: rawRound, shortTs, epoch: inst.epoch || 0 };
    }
    return null;
  }
  function getThreadBucketKeyFor(inst) {
    if (!inst) return 'all';
    if (inst.thread && THREAD_COLORS.has(inst.thread)) return inst.thread;
    const bucket = getLocalBucketShared(inst);
    return bucket ? bucket.key : '__standalone__';
  }
  function getTimelineBucketKeyFor(inst) {
    if (!inst) return 'all';
    const stageKeys = new Set();
    ALL_INSTANCES.forEach(x => stageKeys.add(x.commit || x.blockRound || 'default'));
    const singleCommitMode = stageKeys.size === 1 && !stageKeys.has('WORKTREE');
    return singleCommitMode ? (inst.round || '本轮修订') : (inst.commit || inst.blockRound || 'default');
  }

  function scrollRightCardIntoView(noteId, opts) {
    const focusModule = !!(opts && opts.focusModule);
    const inst = INSTANCE_BY_ID.get(String(noteId));
    let card = findRightCard(noteId);
    let revealed = false;

    const switchToInstModule = () => {
      if (!inst) return false;
      if (activeSearchView === 'thread') {
        const targetKey = getThreadBucketKeyFor(inst);
        if (targetKey && THREAD_META.has(targetKey)) {
          const meta = THREAD_META.get(targetKey);
          const idx = meta.members.findIndex(m => m.id === inst.id);
          const wantThreadId = meta.members.length >= 2 ? targetKey : '';
          const wantStepIdx = idx >= 0 ? idx : 0;
          if (activeThreadChip !== targetKey || activeThreadId !== wantThreadId || (wantThreadId && activeThreadStepIdx !== wantStepIdx)) {
            activeThreadChip = targetKey;
            activeThreadId = wantThreadId;
            if (wantThreadId) activeThreadStepIdx = wantStepIdx;
            renderSearchResults();
            updateThreadStepperUI();
            return true;
          }
        } else if (targetKey && (activeThreadChip !== targetKey || activeThreadId)) {
          activeThreadChip = targetKey;
          activeThreadId = '';
          renderSearchResults();
          updateThreadStepperUI();
          return true;
        }
      } else if (activeSearchView === 'timeline') {
        const targetTlKey = getTimelineBucketKeyFor(inst);
        if (targetTlKey && activeTimelineKey !== targetTlKey) {
          activeTimelineKey = targetTlKey;
          renderSearchResults();
          return true;
        }
      }
      return false;
    };

    if (focusModule || !card) {
      if (switchToInstModule()) {
        card = findRightCard(noteId);
        revealed = true;
      }
    }
    if (!card) {
      const hadFilter = (noteSearchQuery && noteSearchQuery.trim())
        || (searchInput && searchInput.value.trim())
        || (roundFilter && roundFilter.value !== 'all')
        || activeTimeWindow !== 'all'
        || activeStatusFilter !== 'all';
      if (hadFilter) {
        noteSearchQuery = '';
        if (searchInput) searchInput.value = '';
        if (typeof window.__AI_DOC_DIFF_CLEAR_NOTE_SEARCH__ === 'function') window.__AI_DOC_DIFF_CLEAR_NOTE_SEARCH__();
        if (roundFilter) roundFilter.value = 'all';
        activeTimeWindow = 'all';
        activeStatusFilter = 'all';
        if (timePillsWrap) timePillsWrap.querySelectorAll('.mn-time-pill').forEach(p => p.classList.toggle('active', p.dataset.window === 'all'));
        syncStatusPillsUI();
        if (!switchToInstModule()) {
          renderSearchResults();
          updateThreadStepperUI();
        }
        card = findRightCard(noteId);
        revealed = true;
      }
    }
    if (!card) {
      if (activeSearchView === 'thread' && (activeThreadChip !== 'all' || activeThreadId)) {
        activeThreadChip = 'all';
        activeThreadId = '';
        renderSearchResults();
        updateThreadStepperUI();
        card = findRightCard(noteId);
        revealed = true;
      } else if (activeSearchView === 'timeline' && activeTimelineKey !== 'all') {
        activeTimelineKey = 'all';
        renderSearchResults();
        card = findRightCard(noteId);
        revealed = true;
      }
    }
    if (card) {
      const collapsedMod = card.closest('.is-mod-collapsed');
      if (collapsedMod) {
        collapsedMod.classList.remove('is-mod-collapsed');
        if (collapsedMod.dataset.modKey) moduleCollapseOverride.set(collapsedMod.dataset.modKey, false);
      }
    }
    if (revealed) {
      const activePill = pillsDockEl ? pillsDockEl.querySelector('.mn-sub-pill.active') : null;
      if (activePill && activePill.scrollIntoView) {
        activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }
    if (revealed && card) {
      highlightPair(noteId, false, null);
    }
    if (card && searchListEl) {
      if (window.innerWidth <= 720) {
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      } else {
        const listRect = searchListEl.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const delta = (cardRect.top - listRect.top) - (searchListEl.clientHeight - cardRect.height) / 2;
        const targetTop = Math.max(0, Math.round(searchListEl.scrollTop + delta));
        searchListEl.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    } else if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
    return card;
  }

  function clearHighlight() {
    document.querySelectorAll('.mn-card.is-active, .mn-search-item.is-active, .mn-pin.is-active, .mn-scope.is-active, .mn-inline-mark.is-active').forEach(el => el.classList.remove('is-active'));
  }

  function restorePinnedOrClear() {
    if (pinnedNoteId) {
      highlightPair(pinnedNoteId, false, null);
    } else {
      clearHighlight();
    }
  }

  function pinNote(noteId, scrollToScope, preferredAnchorEl) {
    pinnedNoteId = noteId;
    highlightPair(noteId, scrollToScope, preferredAnchorEl);
  }

  function highlightPair(noteId, scrollToScope, _preferredAnchorEl) {
    clearHighlight();
    const escId = cssEsc(noteId);
    const cards = Array.from(document.querySelectorAll(`.mn-card[data-note-id="${escId}"], .mn-search-item[data-note-id="${escId}"]`));
    const isSplit = document.body.classList.contains('layout-split');
    const isCleanRead = document.body.classList.contains('clean-read');
    const inlineMarks = Array.from(document.querySelectorAll(`.mn-inline-mark[data-note-id="${escId}"]`));
    let scopes = [];
    const matchScope = (sc) => {
      const ids = sc.dataset.noteIds ? sc.dataset.noteIds.split(',') : [sc.dataset.noteId];
      return ids.includes(noteId);
    };
    if (isCleanRead) {
      const previewSel = isSplit ? '.math-preview .mp-split .mn-scope' : '.math-preview .mp-unified .mn-scope';
      scopes = Array.from(document.querySelectorAll(previewSel)).filter(matchScope);
    } else if (isSplit) {
      scopes = Array.from(document.querySelectorAll('.mode-split .mn-scope')).filter(matchScope);
      if (document.body.classList.contains('show-math')) {
        scopes = scopes.concat(Array.from(document.querySelectorAll('.math-preview .mp-split .mn-scope')).filter(matchScope));
      }
    } else {
      const modeSel = getActiveModeSelector();
      scopes = Array.from(document.querySelectorAll(`${modeSel} .mn-scope`)).filter(matchScope);
      if (!scopes.length) {
        scopes = Array.from(document.querySelectorAll('.mn-scope')).filter(matchScope);
      }
    }
    cards.forEach(c => c.classList.add('is-active'));
    inlineMarks.forEach(mk => mk.classList.add('is-active'));
    scopes.forEach(sc => {
      sc.classList.add('is-active');
      sc.querySelectorAll(`.mn-pin[data-note-id="${escId}"]`).forEach(pin => pin.classList.add('is-active'));
    });
    const visibleMarks = inlineMarks.filter(el => el.getClientRects && el.getClientRects().length > 0);
    const visibleScopes = scopes.filter(el => el.getClientRects && el.getClientRects().length > 0);
    const scrollTargets = visibleMarks.length ? visibleMarks : visibleScopes;
    if (scrollToScope && scrollTargets.length) {
      const target = scrollTargets[0];
      const r = target.getBoundingClientRect();
      const topOffset = (toolbarEl ? toolbarEl.offsetHeight : 60) + 28;
      const desiredY = Math.max(0, window.scrollY + r.top - Math.max(topOffset, Math.round(window.innerHeight * 0.28)));
      window.scrollTo({ top: Math.round(desiredY), behavior: 'smooth' });
    }
  }

  function getJumpTargets(item) {
    const kind = item.changeKind || 'mod';
    const defaultJumpLabel = kind === 'del' ? '跳去核实 ↗' : (kind === 'ins' ? '查看原处 ↗' : '跳至关联处 ↗');
    const list = [];
    const seen = new Set();
    if (Array.isArray(item.jumpToNotes)) {
      item.jumpToNotes.forEach(entry => {
        if (typeof entry === 'string' && entry.trim()) {
          const nid = entry.trim();
          if (!seen.has(nid)) { seen.add(nid); list.push({ noteId: nid, label: defaultJumpLabel }); }
        } else if (entry && typeof entry === 'object' && entry.noteId) {
          const nid = String(entry.noteId).trim();
          if (nid && !seen.has(nid)) {
            seen.add(nid);
            list.push({ noteId: nid, label: String(entry.label || defaultJumpLabel) });
          }
        }
      });
    }
    if (item.jumpToNote && !seen.has(String(item.jumpToNote).trim())) {
      const nid = String(item.jumpToNote).trim();
      seen.add(nid);
      list.push({ noteId: nid, label: defaultJumpLabel });
    }
    return list;
  }

  function renderJumpListHtml(inst) {
    const jumpTargets = getJumpTargets(inst);
    if (jumpTargets.length) {
      return `<div class="mn-jump-list">${jumpTargets.map(t => `<button type="button" class="mn-jump" data-jump-note="${escapeHtml(t.noteId)}">${escapeHtml(t.label)}</button>`).join('')}</div>`;
    }
    if (inst.jumpTo) {
      const safeJump = escapeHtml(inst.jumpTo);
      return `<div class="mn-jump-list"><a href="#${safeJump}" class="mn-jump" data-jump="${safeJump}">跳至目标节 ↗</a></div>`;
    }
    return '';
  }

  function buildThreadBarForCard(inst) {
    if (!inst.thread || !THREAD_META.has(inst.thread)) return null;
    const meta = THREAD_META.get(inst.thread);
    const peers = meta.members.filter(m => m.id !== inst.id);
    if (!peers.length) return null;
    const bar = document.createElement('div');
    bar.className = 'mn-thread-bar';
    const head = document.createElement('div');
    head.className = 'mn-thread-head';
    head.innerHTML = `<span class="mn-thread-name" title="${escapeHtml(meta.label)}"><span class="mn-thread-dot" data-color="${meta.color}"></span>${escapeHtml(meta.label)}<span class="mn-thread-count">· ${meta.members.length}处</span></span>`;

    const ctrls = document.createElement('span');
    ctrls.className = 'mn-thread-controls';
    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'mn-thread-expand-btn';
    expandBtn.textContent = '展开关联 ▾';
    expandBtn.title = '展开或收起本条脉络的整合说明与其余关联位置';
    expandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = bar.classList.toggle('is-expanded');
      expandBtn.classList.toggle('is-open', open);
      expandBtn.textContent = open ? '收起 ▴' : '展开关联 ▾';
    });
    ctrls.appendChild(expandBtn);

    const onlyBtn = document.createElement('button');
    onlyBtn.type = 'button';
    onlyBtn.className = 'mn-thread-only-btn' + (activeThreadId === meta.tid ? ' active' : '');
    onlyBtn.dataset.threadId = meta.tid;
    onlyBtn.textContent = activeThreadId === meta.tid ? '✓ 仅看此脉络' : '只看此脉络';
    onlyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeThreadId === meta.tid) {
        enterThreadAt('', 0, false);
      } else {
        const curIdx = meta.members.findIndex(m => m.id === inst.id);
        enterThreadAt(meta.tid, curIdx >= 0 ? curIdx : 0, false);
      }
    });
    ctrls.appendChild(onlyBtn);
    head.appendChild(ctrls);
    bar.appendChild(head);

    const body = document.createElement('div');
    body.className = 'mn-thread-body';
    if (meta.summary) {
      const sumEl = document.createElement('div');
      sumEl.className = 'mn-thread-summary';
      sumEl.dataset.color = String(meta.color);
      sumEl.textContent = meta.summary;
      body.appendChild(sumEl);
    }
    const links = document.createElement('div');
    links.className = 'mn-thread-links';
    peers.forEach(peer => {
      const secMatch = (peer.secTitle || '').match(/^(\d+\.?|§\d+(?:\.\d+)?)/);
      const secTag = secMatch ? `§${secMatch[1].replace(/^§|\.+$/g, '')}` : peer.section.replace('sec-', '§');
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'mn-thread-chip';
      chip.title = `跳至 ${peer.secTitle}：${peer.title}`;
      chip.innerHTML = `<span>↗ ${escapeHtml(secTag)}</span><span class="mn-thread-chip-txt">${escapeHtml(peer.title)}</span>`;
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        if (activeThreadId === meta.tid) {
          const idx = meta.members.findIndex(m => m.id === peer.id);
          if (idx >= 0) {
            activeThreadStepIdx = idx;
            updateThreadStepperUI();
          }
        }
        jumpToNoteInstance(peer);
      });
      links.appendChild(chip);
    });
    body.appendChild(links);
    bar.appendChild(body);
    return bar;
  }

  function wireCardCommonHandlers(cardEl, inst, onActivate) {
    cardEl.addEventListener('mouseenter', () => highlightPair(inst.id, false, null));
    cardEl.addEventListener('mouseleave', () => restorePinnedOrClear());

    const headBtn = cardEl.querySelector('.mn-card-head-btn');
    if (headBtn) {
      headBtn.addEventListener('click', (e) => {
        if (window.getSelection && window.getSelection().toString().trim()) return;
        e.stopPropagation();
        if (batchMode) {
          toggleSelectNote(inst.id, e.shiftKey);
          return;
        }
        onActivate();
      });
    }

    const cardCb = cardEl.querySelector('.mn-batch-cb');
    if (cardCb) {
      cardCb.checked = selectedNoteIds.has(String(inst.id));
      cardCb.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSelectNote(inst.id, e.shiftKey);
      });
    }
    if (selectedNoteIds.has(String(inst.id))) cardEl.classList.add('is-batch-selected');

    cardEl.addEventListener('click', (e) => {
      if (e.target.closest('button, a, textarea, input, .mn-actions, .mn-memo-wrap, .mn-thread-bar')) return;
      if (window.getSelection && window.getSelection().toString().trim()) return;
      if (batchMode) {
        toggleSelectNote(inst.id, e.shiftKey);
        return;
      }
      onActivate();
    });

    cardEl.querySelectorAll('.mn-jump').forEach(jumpLink => {
      jumpLink.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        performJumpWithReturn(inst, jumpLink.dataset.jumpNote || '', jumpLink.dataset.jump || '');
      });
    });

    const btnApprove = cardEl.querySelector('.mn-act-approve');
    const btnRevise = cardEl.querySelector('.mn-act-revise');
    const btnReject = cardEl.querySelector('.mn-act-reject');
    const memoInput = cardEl.querySelector('.mn-memo-input');
    if (btnApprove) {
      btnApprove.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = getNoteReview(inst);
        setNoteReview(inst, { status: cur.status === 'approved' ? '' : 'approved' });
      });
    }
    if (btnReject) {
      btnReject.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = getNoteReview(inst);
        const nextStatus = cur.status === 'rejected' ? '' : 'rejected';
        setNoteReview(inst, { status: nextStatus });
        if (nextStatus === 'rejected' && memoInput) {
          setTimeout(() => memoInput.focus(), 20);
        }
      });
    }
    if (btnRevise) {
      btnRevise.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = getNoteReview(inst);
        const nextStatus = cur.status === 'revise' ? '' : 'revise';
        setNoteReview(inst, { status: nextStatus });
        if (nextStatus === 'revise' && memoInput) setTimeout(() => memoInput.focus(), 20);
      });
    }
    if (memoInput) {
      memoInput.addEventListener('click', (e) => e.stopPropagation());
      memoInput.addEventListener('input', () => {
        const cur = getNoteReview(inst);
        const val = memoInput.value;
        setNoteReview(inst, {
          status: cur.status || (val.trim() ? 'revise' : ''),
          comment: val,
        });
      });
    }
    syncCardReviewDOM(cardEl, inst);
  }

  const MN_ICO_CHECK = '<svg class="mn-act-ico" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const MN_ICO_EDIT = '<svg class="mn-act-ico" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const MN_ICO_REJECT = '<svg class="mn-act-ico" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

  function createNoteCard(inst, opts) {
    const card = document.createElement('article');
    card.className = 'mn-card';
    card.dataset.noteId = inst.id;
    card.dataset.color = String(inst.colorIdx);
    card.dataset.epoch = String(inst.epoch || 0);

    const kind = inst.changeKind || 'mod';
    const provText = inst.provenance || (kind === 'del' ? '整段删除（不再保留）' : (kind === 'ins' ? '全新撰写' : ''));
    const provLabel = kind === 'del' ? '去向：' : (kind === 'ins' ? '由来：' : '去向/由来：');
    const jumpHtml = renderJumpListHtml(inst);
    const showDest = !provText && inst.destination && !/^保留原位/.test(String(inst.destination).trim());
    const provHtml = (provText || jumpHtml)
      ? `<div class="mn-provenance mn-prov-${kind}"><span class="mn-k">${provLabel}</span><span>${escapeHtml(provText || inst.destination || '')}</span>${jumpHtml}</div>`
      : (showDest ? `<div class="mn-row"><span class="mn-k">位置：</span>${escapeHtml(inst.destination)}</div>` : '');
    const snipHtml = String(inst.ruleId || '').startsWith('rule-') ? renderSnippetHtml(inst) : '';

    card.innerHTML = `
      <div class="mn-head">
        <input type="checkbox" class="mn-batch-cb" data-note-id="${escapeHtml(inst.id)}" aria-label="选择此旁注">
        <span class="mn-num">${inst.num}</span>
        <button type="button" class="mn-card-head-btn">
          <div class="mn-meta-row">
            <span class="mn-round">${escapeHtml(inst.round)}</span>
            ${renderTimestampBadge(inst)}
            ${inst.reReviewNeeded ? '<span class="mn-rereview-badge" title="此前已接受，但该处正文后续有新改动，已自动恢复待重审">有新改动 · 需重审</span>' : ''}
            <span class="mn-live-tag">当前屏</span>
          </div>
          <div class="mn-title">${escapeHtml(inst.title)}</div>
        </button>
      </div>
      ${provHtml}
      ${snipHtml}
      <div class="mn-row"><span class="mn-k">原因：</span>${escapeHtml(inst.reason)}</div>
      <div class="mn-actions">
        <button type="button" class="mn-act-btn mn-act-approve" title="标记为接受（正文与卡片转为浅灰，后续 AI 不再随意改动）">${MN_ICO_CHECK}<span class="mn-act-lbl">接受</span></button>
        <button type="button" class="mn-act-btn mn-act-revise" title="标记为需修改并填写修改意见">${MN_ICO_EDIT}<span class="mn-act-lbl">需修改</span></button>
        <button type="button" class="mn-act-btn mn-act-reject" title="拒绝此项修改（要求 AI 撤销改动并恢复修改前原文）">${MN_ICO_REJECT}<span class="mn-act-lbl">拒绝</span></button>
      </div>
      <div class="mn-memo-wrap">
        <textarea class="mn-memo-input" placeholder="写下修改意见，供下一轮 AI 读取或发给他人查看…"></textarea>
      </div>
    `;

    wireCardCommonHandlers(card, inst, () => pinNote(inst.id, true, null));

    if (!(opts && opts.skipThreadBar)) {
      const threadBar = buildThreadBarForCard(inst);
      if (threadBar) card.appendChild(threadBar);
    }
    return card;
  }

  function createCompactIndexCard(inst) {
    const rec = getNoteReview(inst);
    const pillHtml = rec.status === 'approved'
      ? '<span class="mn-status-pill is-approved">✓ 接受</span>'
      : (rec.status === 'revise' ? '<span class="mn-status-pill is-revise">✎ 需修改</span>' : '');
    const card = document.createElement('article');
    card.className = 'mn-search-item' + (rec.status === 'approved' ? ' is-review-approved' : '');
    card.dataset.noteId = String(inst.id);
    card.dataset.color = String(inst.colorIdx);
    card.innerHTML = `
      <div class="mn-search-item-top">
        <input type="checkbox" class="mn-batch-cb" data-note-id="${escapeHtml(inst.id)}" aria-label="选择此旁注">
        <span class="mn-num">${inst.num}</span>
        <span class="mn-search-sec" title="${escapeHtml(inst.secTitle)}">${escapeHtml(inst.secTitle)}</span>
        <span class="mn-round">${escapeHtml(inst.round)}</span>
        ${renderTimestampBadge(inst)}
        ${inst.reReviewNeeded ? '<span class="mn-rereview-badge" title="此前已接受，但该处正文后续有新改动，已自动恢复待重审">有新改动 · 需重审</span>' : ''}
        ${pillHtml}
      </div>
      <button type="button" class="mn-card-head-btn mn-search-item-title">${escapeHtml(inst.title)}</button>
      <div class="mn-search-reason">${escapeHtml(inst.reason)}</div>
      ${renderJumpListHtml(inst)}
      <div class="mn-actions">
        <button type="button" class="mn-act-btn mn-act-approve" title="标记为接受（正文与卡片转为浅灰，后续 AI 不再随意改动）">${MN_ICO_CHECK}<span class="mn-act-lbl">接受</span></button>
        <button type="button" class="mn-act-btn mn-act-revise" title="标记为需修改并填写修改意见">${MN_ICO_EDIT}<span class="mn-act-lbl">需修改</span></button>
        <button type="button" class="mn-act-btn mn-act-reject" title="拒绝此项修改（要求 AI 撤销改动并恢复修改前原文）">${MN_ICO_REJECT}<span class="mn-act-lbl">拒绝</span></button>
      </div>
      <div class="mn-memo-wrap">
        <textarea class="mn-memo-input" placeholder="写下修改意见，供下一轮 AI 读取或发给他人查看…"></textarea>
      </div>
    `;
    wireCardCommonHandlers(card, inst, () => jumpToNoteInstance(inst));
    return card;
  }

  const jumpReturnEl = document.getElementById('mn-jump-return');
  const jumpReturnStack = [];

  function renderJumpReturnPill() {
    if (!jumpReturnEl) return;
    if (!jumpReturnStack.length) {
      jumpReturnEl.classList.remove('visible');
      jumpReturnEl.innerHTML = '';
      return;
    }
    const top = jumpReturnStack[jumpReturnStack.length - 1];
    const shortTitle = top.title && top.title.length > 18 ? top.title.slice(0, 18) + '…' : (top.title || '刚才位置');
    jumpReturnEl.innerHTML = `
      <span>已跳至核实处</span>
      <button type="button" class="mn-jump-return-btn" id="mn-jump-return-go">↩ 返回原处（${escapeHtml(shortTitle)}）</button>
      <button type="button" class="mn-jump-return-close" id="mn-jump-return-dismiss" title="关闭提示">✕</button>
    `;
    jumpReturnEl.classList.add('visible');
    const goBtn = document.getElementById('mn-jump-return-go');
    const dismissBtn = document.getElementById('mn-jump-return-dismiss');
    if (goBtn) {
      goBtn.addEventListener('click', () => {
        const back = jumpReturnStack.pop();
        renderJumpReturnPill();
        if (!back) return;
        const origInst = INSTANCE_BY_ID.get(String(back.noteId));
        if (origInst) {
          jumpToNoteInstance(origInst);
        } else {
          window.scrollTo({ top: back.scrollY, behavior: 'smooth' });
        }
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        jumpReturnStack.length = 0;
        renderJumpReturnPill();
      });
    }
  }

  function performJumpWithReturn(fromInst, targetRuleId, targetSecId) {
    jumpReturnStack.push({ scrollY: window.scrollY, noteId: fromInst.id, title: fromInst.title });
    if (targetRuleId) {
      const targetInst = ALL_INSTANCES.find(x => x.ruleId === targetRuleId || x.id === targetRuleId);
      if (targetInst) {
        jumpToNoteInstance(targetInst);
        renderJumpReturnPill();
        return;
      }
    }
    if (targetSecId) {
      const targetEl = document.getElementById(targetSecId);
      if (targetEl) {
        if (targetEl.tagName === 'DETAILS') targetEl.open = true;
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        renderJumpReturnPill();
        return;
      }
    }
    jumpReturnStack.pop();
    showSaveToast('未找到关联跳转目标，可能对应章节已被移除');
  }

  function jumpToNoteInstance(inst) {
    const secEl = document.getElementById(inst.section);
    if (secEl && secEl.tagName === 'DETAILS' && !secEl.open) secEl.open = true;
    requestAnimationFrame(() => {
      pinNote(inst.id, true, null);
      if (railVisible) scrollRightCardIntoView(inst.id);
    });
  }

  const searchInput = document.getElementById('mn-search-input');
  const searchClear = document.getElementById('mn-search-clear');
  const roundFilter = document.getElementById('mn-round-filter');
  const timeFieldEl = document.getElementById('mn-time-field');
  const timePillsWrap = document.getElementById('mn-time-pills');
  const statusPillsWrap = document.getElementById('mn-status-pills');
  const pillWorktree = document.getElementById('mn-pill-worktree');
  const pillLatestRound = document.getElementById('mn-pill-latest-round');
  const pillLatestDay = document.getElementById('mn-pill-latest-day');
  const searchCountEl = document.getElementById('mn-search-count');
  const searchListEl = document.getElementById('mn-search-list');
  const viewToggleWrap = document.getElementById('mn-view-toggle');
  const activeThreadBar = document.getElementById('mn-active-thread-bar');
  const activeThreadLabelEl = document.getElementById('mn-active-thread-label');
  const activeThreadClearBtn = document.getElementById('mn-active-thread-clear');

  let activeTimeWindow = 'all';
  let activeStatusFilter = 'pending';
  let activeThreadId = '';
  let noteSearchQuery = '';
  const UI_VIEW_STORAGE_KEY = 'ai-doc-diff:view:' + (location.pathname || document.title || 'default');

  function loadSavedUiView() {
    const tryParse = (raw) => {
      if (!raw) return null;
      try {
        const p = JSON.parse(raw);
        return (p && typeof p === 'object') ? p : null;
      } catch (_) { return null; }
    };
    try {
      const fromLs = tryParse(localStorage.getItem(UI_VIEW_STORAGE_KEY));
      if (fromLs) return fromLs;
    } catch (_) {}
    try {
      const fromSs = tryParse(sessionStorage.getItem(UI_VIEW_STORAGE_KEY));
      if (fromSs) return fromSs;
    } catch (_) {}
    return {};
  }

  let _uiViewInitialized = false;
  const _savedUiView = loadSavedUiView();
  let activeSearchView = (['list', 'thread', 'timeline'].includes(_savedUiView.activeSearchView)) ? _savedUiView.activeSearchView : 'list';
  const _hasSavedSearchView = ['list', 'thread', 'timeline'].includes(_savedUiView.activeSearchView);
  const _hasSavedStatusFilter = ['all', 'pending', 'revise', 'rejected', 'approved'].includes(_savedUiView.activeStatusFilter);
  let activeThreadChip = _savedUiView.activeThreadChip || 'all';
  let activeTimelineKey = _savedUiView.activeTimelineKey || 'all';
  let timelineSortAsc = !!_savedUiView.timelineSortAsc;
  let activeThreadStepIdx = typeof _savedUiView.activeThreadStepIdx === 'number' ? _savedUiView.activeThreadStepIdx : 0;
  if (typeof _savedUiView.activeThreadId === 'string') activeThreadId = _savedUiView.activeThreadId;
  if (_hasSavedStatusFilter) {
    activeStatusFilter = _savedUiView.activeStatusFilter;
  }
  let pillsTrayMode = ['window', 'expanded', 'collapsed'].includes(_savedUiView.pillsTrayMode) ? _savedUiView.pillsTrayMode : 'window';

  function saveUiView() {
    if (!_uiViewInitialized) return;
    const payload = {
      activeSearchView,
      activeThreadChip,
      activeTimelineKey,
      timelineSortAsc,
      activeThreadId,
      activeThreadStepIdx,
      activeStatusFilter,
      pillsTrayMode,
      roundFilter: roundFilter ? roundFilter.value : 'all',
      layout: document.body.classList.contains('layout-stack')
        ? 'stack'
        : (document.body.classList.contains('layout-split') ? 'split' : 'unified'),
      railScrollTop: searchListEl ? Math.round(searchListEl.scrollTop || 0) : 0,
      pinnedNoteId: pinnedNoteId || ''
    };
    const serialized = JSON.stringify(payload);
    try { localStorage.setItem(UI_VIEW_STORAGE_KEY, serialized); } catch (_) {}
    try { sessionStorage.setItem(UI_VIEW_STORAGE_KEY, serialized); } catch (_) {}
  }

  const stepperEl = document.getElementById('mn-thread-stepper');
  const stepperInfoEl = document.getElementById('mn-stepper-info');
  const stepperCountEl = document.getElementById('mn-stepper-count');
  const stepperSummaryBtn = document.getElementById('mn-stepper-summary-btn');
  const stepperSummaryPop = document.getElementById('mn-stepper-summary-pop');
  const stepperPrevBtn = document.getElementById('mn-stepper-prev');
  const stepperNextBtn = document.getElementById('mn-stepper-next');
  const stepperNextThreadBtn = document.getElementById('mn-stepper-next-thread');
  const stepperExitBtn = document.getElementById('mn-stepper-exit');

  function getThreadMembers(tid) {
    if (!tid) return [];
    const meta = THREAD_META.get(tid);
    return meta ? meta.members.slice() : ALL_INSTANCES.filter(x => x.thread === tid).sort((a, b) => a.docOrder - b.docOrder);
  }

  function updateThreadStepperUI() {
    if (!stepperEl) return;
    if (!activeThreadId) {
      stepperEl.classList.remove('visible');
      document.body.classList.remove('mn-stepper-open');
      if (stepperSummaryPop) stepperSummaryPop.classList.remove('visible');
      return;
    }
    const members = getThreadMembers(activeThreadId);
    if (!members.length) {
      stepperEl.classList.remove('visible');
      document.body.classList.remove('mn-stepper-open');
      if (stepperSummaryPop) stepperSummaryPop.classList.remove('visible');
      return;
    }
    if (activeThreadStepIdx < 0) activeThreadStepIdx = 0;
    if (activeThreadStepIdx >= members.length) activeThreadStepIdx = members.length - 1;
    const tColor = THREAD_COLORS.has(activeThreadId) ? THREAD_COLORS.get(activeThreadId) : 0;
    const tLabel = members[0].threadLabel || activeThreadId;
    const tSummary = (members.find(m => m.threadSummary) || {}).threadSummary || '';
    if (stepperInfoEl) {
      stepperInfoEl.innerHTML = `<span class="mn-thread-dot" data-color="${tColor}"></span>${escapeHtml(tLabel)}`;
      stepperInfoEl.setAttribute('data-tip', `${tLabel}（点击返回修改脉络列表）`);
      stepperInfoEl.removeAttribute('title');
    }
    if (stepperCountEl) stepperCountEl.textContent = `${activeThreadStepIdx + 1} / ${members.length}`;
    if (stepperSummaryBtn) stepperSummaryBtn.style.display = tSummary ? '' : 'none';
    if (stepperSummaryPop) {
      stepperSummaryPop.dataset.color = String(tColor);
      stepperSummaryPop.innerHTML = tSummary
        ? `<div class="mn-stepper-summary-head"><span><span class="mn-thread-dot" data-color="${tColor}"></span>${escapeHtml(tLabel)} · 整合总述（共 ${members.length} 处）</span><button type="button" class="mn-stepper-exit" id="mn-stepper-summary-close">✕</button></div><div>${escapeHtml(tSummary)}</div>`
        : '';
      const closeBtn = stepperSummaryPop.querySelector('#mn-stepper-summary-close');
      if (closeBtn) closeBtn.addEventListener('click', () => stepperSummaryPop.classList.remove('visible'));
      if (!tSummary) stepperSummaryPop.classList.remove('visible');
    }
    if (stepperPrevBtn) stepperPrevBtn.disabled = activeThreadStepIdx <= 0;
    if (stepperNextBtn) stepperNextBtn.disabled = activeThreadStepIdx >= members.length - 1;
    if (stepperNextThreadBtn) stepperNextThreadBtn.style.display = THREAD_ORDER.length > 1 ? '' : 'none';
    stepperEl.classList.add('visible');
    document.body.classList.add('mn-stepper-open');
  }

  function enterThreadAt(tid, stepIdx, shouldJump) {
    activeThreadId = tid || '';
    activeThreadStepIdx = stepIdx || 0;
    renderSearchResults();
    updateThreadStepperUI();
    if (shouldJump && activeThreadId) {
      const members = getThreadMembers(activeThreadId);
      const target = members[activeThreadStepIdx];
      if (target) jumpToNoteInstance(target);
    }
  }

  const maxDocEpoch = ALL_INSTANCES.reduce((m, x) => Math.max(m, x.epoch || 0), 0);
  const minDocEpoch = ALL_INSTANCES.reduce((m, x) => (x.epoch ? Math.min(m, x.epoch) : m), Infinity);
  const hasWorktree = ALL_INSTANCES.some(x => x.commit === 'WORKTREE');
  const hasCommitted = ALL_INSTANCES.some(x => x.commit !== 'WORKTREE');

  const roundMap = new Map();
  ALL_INSTANCES.forEach(inst => {
    const key = inst.commit || inst.blockRound || inst.round || 'default';
    const isWorktree = key === 'WORKTREE';
    const isCommitHash = /^[0-9a-f]{7,40}$/i.test(key);
    const stageLabel = isWorktree
      ? '当前草稿（尚未提交）'
      : (isCommitHash ? `${inst.shortTs ? inst.shortTs + ' ' : ''}${inst.round || '历史存档'} (#${key.slice(0, 7)})` : (inst.blockRound || inst.round || key));
    const cur = roundMap.get(key);
    if (!cur) {
      roundMap.set(key, { key, label: stageLabel, shortTs: inst.shortTs || '', epoch: inst.epoch || 0, count: 1 });
    } else {
      cur.count += 1;
      if ((inst.epoch || 0) > cur.epoch) {
        cur.epoch = inst.epoch || 0;
        cur.shortTs = inst.shortTs || cur.shortTs;
      }
    }
  });
  const sortedRounds = Array.from(roundMap.values()).sort((a, b) => b.epoch - a.epoch);
  const latestStageKey = sortedRounds.length ? sortedRounds[0].key : '';

  let extraBatchPills = 0;
  if (pillWorktree && hasWorktree && hasCommitted) { pillWorktree.style.display = ''; extraBatchPills += 1; }
  if (pillLatestRound && sortedRounds.length >= 2 && !(hasWorktree && hasCommitted && latestStageKey === 'WORKTREE')) {
    pillLatestRound.style.display = ''; extraBatchPills += 1;
  }
  if (pillLatestDay && maxDocEpoch > 0 && minDocEpoch < Infinity && (maxDocEpoch - minDocEpoch) > 86400) {
    pillLatestDay.style.display = ''; extraBatchPills += 1;
  }
  if (timeFieldEl && extraBatchPills === 0) timeFieldEl.style.display = 'none';

  const stageFieldEl = document.getElementById('mn-stage-field');
  if (roundFilter) {
    sortedRounds.forEach(g => {
      const opt = document.createElement('option');
      opt.value = g.key;
      opt.textContent = `${g.label}（${g.count}处${g.shortTs ? ' · ' + g.shortTs : ''}）`;
      roundFilter.appendChild(opt);
    });
    if (stageFieldEl && sortedRounds.length <= 1) stageFieldEl.style.display = 'none';
  }

  function syncFilterToDocument(filtered, isFiltered) {
    const matchedIds = new Set(filtered.map(inst => inst.id));
    document.querySelectorAll('.mn-card[data-note-id]').forEach(card => {
      card.classList.toggle('mn-filtered-out', isFiltered && !matchedIds.has(card.dataset.noteId));
    });
    document.querySelectorAll('.mn-inline-mark[data-note-id], .mn-scope ins[data-note-id], .mn-scope del[data-note-id]').forEach(el => {
      el.classList.toggle('mn-filtered-out', isFiltered && !matchedIds.has(el.dataset.noteId));
    });
  }

  const searchDrawerEl = document.getElementById('mn-search-drawer');
  const filterToggleBtn = document.getElementById('mn-filter-toggle');
  const rangeFilterWrapEl = document.getElementById('tb-range-filter-wrap');
  const foldBarEl = document.getElementById('mn-fold-bar');
  const pillsDockEl = document.getElementById('mn-pills-dock');
  const mnStatusWrap = document.getElementById('tb-mn-status-wrap');
  const mnStatusToggleBtn = document.getElementById('btn-mn-status-toggle');
  const mnStatusBtnLbl = document.getElementById('mn-status-btn-lbl');
  const mnStatusBtnCnt = document.getElementById('mn-status-btn-cnt');
  const mnModuleWrap = document.getElementById('tb-mn-module-wrap');
  const mnModuleToggleBtn = document.getElementById('btn-mn-module-toggle');
  const mnModuleBtnLbl = document.getElementById('mn-module-btn-lbl');
  const mnModuleMenuEl = document.getElementById('mn-module-menu');

  function syncRailPanelGeometry() {
    const rail = Array.from(document.querySelectorAll('.card-margin-rail')).find(el => el.offsetWidth > 0);
    if (rail) {
      const r = rail.getBoundingClientRect();
      document.documentElement.style.setProperty('--mn-rail-left', Math.round(r.left) + 'px');
    }
  }

  function getRangeFilterBaseLabel() {
    if (activeTimeWindow && activeTimeWindow !== 'all') {
      const activeTimePill = timePillsWrap && timePillsWrap.querySelector(`.mn-time-pill[data-window="${cssEsc(activeTimeWindow)}"]`);
      if (activeTimePill && activeTimePill.textContent.trim()) return activeTimePill.textContent.trim();
    }
    if (roundFilter && roundFilter.value && roundFilter.value !== 'all') {
      const opt = roundFilter.options[roundFilter.selectedIndex];
      if (opt && opt.textContent.trim()) return opt.textContent.trim().slice(0, 10);
    }
    return '修订范围';
  }

  function syncRangeFilterBtnUI() {
    if (!filterToggleBtn) return;
    const hasStageOpts = !!(roundFilter && roundFilter.options && roundFilter.options.length > 2);
    const hasTimeOpts = !!(timePillsWrap && Array.from(timePillsWrap.querySelectorAll('.mn-time-pill[data-window]')).some(p => p.dataset.window !== 'all' && p.style.display !== 'none'));
    if (rangeFilterWrapEl) {
      rangeFilterWrapEl.style.display = (hasStageOpts || hasTimeOpts) ? '' : 'none';
    }
    const isOpen = document.body.classList.contains('mn-filters-open');
    const isActive = (activeTimeWindow && activeTimeWindow !== 'all') || (roundFilter && roundFilter.value && roundFilter.value !== 'all');
    filterToggleBtn.classList.toggle('has-active-filter', !!isActive);
    const base = getRangeFilterBaseLabel();
    const lbl = filterToggleBtn.querySelector('.mn-lbl');
    const caret = filterToggleBtn.querySelector('.mn-caret');
    if (lbl) {
      lbl.textContent = base;
      if (caret) caret.textContent = isOpen ? '▴' : '▾';
    } else {
      filterToggleBtn.textContent = isOpen ? `${base} ▴` : `${base} ▾`;
    }
  }

  function setSearchDrawerOpen(open) {
    document.body.classList.toggle('mn-filters-open', !!open);
    if (filterToggleBtn) {
      filterToggleBtn.classList.toggle('open', !!open);
      filterToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    syncRangeFilterBtnUI();
    requestAnimationFrame(syncRailPanelGeometry);
  }

  if (filterToggleBtn) {
    filterToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setSearchDrawerOpen(!document.body.classList.contains('mn-filters-open'));
    });
  }
  if (window.ResizeObserver && searchDrawerEl) {
    new ResizeObserver(() => syncRailPanelGeometry()).observe(searchDrawerEl);
  }
  window.addEventListener('resize', () => requestAnimationFrame(syncRailPanelGeometry));
  document.querySelectorAll('[data-layout], #btn-show-source, #btn-margin-notes').forEach(b => {
    b.addEventListener('click', () => setTimeout(syncRailPanelGeometry, 60));
  });

  function setMnStatusMenuOpen(open, restoreFocus) {
    if (!mnStatusWrap || !mnStatusToggleBtn) return;
    mnStatusWrap.classList.toggle('is-open', !!open);
    mnStatusToggleBtn.classList.toggle('active', !!open);
    mnStatusToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const caret = mnStatusToggleBtn.querySelector('.mn-caret');
    if (caret) caret.textContent = open ? '▴' : '▾';
    if (!open && restoreFocus) mnStatusToggleBtn.focus();
  }

  function setMnModuleMenuOpen(open, restoreFocus) {
    if (!mnModuleWrap || !mnModuleToggleBtn) return;
    mnModuleWrap.classList.toggle('is-open', !!open);
    mnModuleToggleBtn.classList.toggle('active', !!open);
    mnModuleToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const caret = mnModuleToggleBtn.querySelector('.mn-caret');
    if (caret) caret.textContent = open ? '▴' : '▾';
    if (!open && restoreFocus) mnModuleToggleBtn.focus();
  }

  function syncStatusPillsUI() {
    if (!statusPillsWrap) return;
    let total = 0, pending = 0, revise = 0, rejected = 0, approved = 0;
    ALL_INSTANCES.forEach(inst => {
      total++;
      const st = getNoteReview(inst).status;
      if (st === 'approved') approved++;
      else if (st === 'revise') revise++;
      else if (st === 'rejected') rejected++;
      else pending++;
    });
    const counts = { all: total, pending, revise, rejected, approved };
    let activeLabel = '';
    let activeIconHtml = '';
    statusPillsWrap.querySelectorAll('.mn-status-pill').forEach(p => {
      const key = p.dataset.statusFilter || 'all';
      const on = key === activeStatusFilter;
      p.classList.toggle('active', on);
      p.setAttribute('aria-pressed', on ? 'true' : 'false');
      p.setAttribute('aria-checked', on ? 'true' : 'false');
      const cntEl = p.querySelector('.mn-st-cnt');
      if (cntEl) cntEl.textContent = counts[key] > 0 ? String(counts[key]) : '';
      if (on) {
        const lblEl = p.querySelector('.mn-st-lbl');
        activeLabel = lblEl ? lblEl.textContent.trim() : key;
        const icoEl = p.querySelector('.mn-st-ico');
        if (icoEl) activeIconHtml = icoEl.outerHTML;
      }
    });
    const mnStatusBtnIco = document.getElementById('mn-status-btn-ico');
    if (mnStatusBtnIco && activeIconHtml) mnStatusBtnIco.innerHTML = activeIconHtml;
    if (mnStatusBtnLbl && activeLabel) mnStatusBtnLbl.textContent = activeLabel;
    if (mnStatusBtnCnt) {
      const c = counts[activeStatusFilter] || 0;
      mnStatusBtnCnt.textContent = c > 0 ? String(c) : '';
    }
    if (mnStatusToggleBtn) {
      mnStatusToggleBtn.classList.toggle('has-filter', activeStatusFilter !== 'all');
    }
  }

  function matchesStatusFilter(inst) {
    if (activeStatusFilter === 'all') return true;
    const status = getNoteReview(inst).status;
    if (activeStatusFilter === 'approved') return status === 'approved';
    if (activeStatusFilter === 'revise') return status === 'revise';
    if (activeStatusFilter === 'rejected') return status === 'rejected';
    if (activeStatusFilter === 'pending') return !status;
    return true;
  }

  function addSubPill(bar, key, label, cnt, color, activeKey, onSelect, items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.role = 'menuitemradio';
    b.className = 'mn-sub-pill' + (activeKey === key ? ' active' : '');
    b.setAttribute('aria-checked', activeKey === key ? 'true' : 'false');
    b.dataset.moduleKey = String(key);
    b.dataset.moduleLabel = String(label);
    if (items && items.length) {
      b.dataset.noteIds = items.map(x => String(x.id)).join(',');
    }
    const dotHtml = color !== null && color !== undefined ? `<span class="mn-thread-dot" data-color="${color}"></span>` : '';
    b.innerHTML = `${dotHtml}<span class="mn-sub-pill-lbl" title="${escapeHtml(label)}">${escapeHtml(label)}</span><span class="mn-sub-pill-cnt">${cnt}</span>`;
    b.addEventListener('click', () => {
      setMnModuleMenuOpen(false, false);
      onSelect(key);
    });
    bar.appendChild(b);
  }

  function attachModuleCollapsible(modEl, headEl, modKey, items) {
    const ids = items.map(x => String(x.id));
    modEl.dataset.modKey = modKey;
    modEl.dataset.noteIds = ids.join(',');
    const st = computeIdsReviewStats(ids);
    modEl.dataset.wasDone = st.allApproved ? '1' : '0';
    const shouldCollapse = moduleCollapseOverride.has(modKey)
      ? !!moduleCollapseOverride.get(modKey)
      : st.allApproved;
    if (shouldCollapse) modEl.classList.add('is-mod-collapsed');
    headEl.classList.add('is-collapsible');
    const caret = document.createElement('span');
    caret.className = 'mn-mod-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    headEl.insertBefore(caret, headEl.firstChild);
    const badge = document.createElement('span');
    badge.className = 'mn-mod-state-badge';
    const actionsEl = headEl.querySelector('.mn-tg-actions, .mn-tl-stage-meta');
    if (actionsEl) headEl.insertBefore(badge, actionsEl);
    else headEl.appendChild(badge);
    headEl.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, textarea')) return;
      const nextCollapsed = !modEl.classList.contains('is-mod-collapsed');
      modEl.classList.toggle('is-mod-collapsed', nextCollapsed);
      moduleCollapseOverride.set(modKey, nextCollapsed);
    });
  }

  function updateTopFoldToolbar(wrapEl) {
    if (foldBarEl) {
      foldBarEl.innerHTML = '';
      foldBarEl.style.display = 'none';
    }
    if (!mnModuleMenuEl || !wrapEl || wrapEl.children.length < 2) return;
    let foot = mnModuleMenuEl.querySelector('.mn-module-menu-foot');
    if (!foot) {
      foot = document.createElement('div');
      foot.className = 'mn-module-menu-foot';
      mnModuleMenuEl.appendChild(foot);
    }
    const mkBtn = (label, tip, fn) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mn-fold-btn';
      btn.textContent = label;
      btn.setAttribute('data-tip', tip);
      btn.addEventListener('click', () => { fn(); setMnModuleMenuOpen(false, false); });
      foot.appendChild(btn);
    };
    mkBtn('收起已审', '自动折叠已全部接受的模块，展开未审模块', () => {
      wrapEl.querySelectorAll('[data-mod-key][data-note-ids]').forEach(el => {
        const isDone = el.classList.contains('is-mod-done');
        el.classList.toggle('is-mod-collapsed', isDone);
        if (el.dataset.modKey) moduleCollapseOverride.set(el.dataset.modKey, isDone);
      });
    });
    mkBtn('全部折叠', '折叠当前列表中的全部模块', () => {
      wrapEl.querySelectorAll('[data-mod-key]').forEach(el => {
        el.classList.add('is-mod-collapsed');
        if (el.dataset.modKey) moduleCollapseOverride.set(el.dataset.modKey, true);
      });
    });
    mkBtn('全部展开', '展开当前列表中的全部模块', () => {
      wrapEl.querySelectorAll('[data-mod-key]').forEach(el => {
        el.classList.remove('is-mod-collapsed');
        if (el.dataset.modKey) moduleCollapseOverride.set(el.dataset.modKey, false);
      });
    });
  }

  function clearPillsDock() {
    if (pillsDockEl) {
      pillsDockEl.innerHTML = '';
      pillsDockEl.style.display = 'none';
    }
    if (mnModuleMenuEl) mnModuleMenuEl.innerHTML = '';
    if (mnModuleWrap) mnModuleWrap.style.display = 'none';
    setMnModuleMenuOpen(false, false);
  }

  function appendCollapsiblePillsBar(pillsBar, totalCount, noun) {
    if (!mnModuleWrap || !mnModuleMenuEl) return;
    mnModuleMenuEl.innerHTML = '';
    const sortBtn = pillsBar.querySelector('.mn-tl-sort-btn');
    if (sortBtn) sortBtn.remove();
    Array.from(pillsBar.children).forEach(child => mnModuleMenuEl.appendChild(child));
    if (sortBtn) {
      const foot = document.createElement('div');
      foot.className = 'mn-module-menu-foot';
      foot.appendChild(sortBtn);
      mnModuleMenuEl.appendChild(foot);
    }
    const activeOpt = mnModuleMenuEl.querySelector('.mn-sub-pill.active');
    const activeKey = activeOpt ? (activeOpt.dataset.moduleKey || 'all') : 'all';
    const activeLbl = activeOpt ? (activeOpt.dataset.moduleLabel || '全部') : '全部';
    const isEn = (document.documentElement.lang || 'zh-CN').toLowerCase().startsWith('en');
    const nounDisplay = isEn ? (noun === '批次' ? 'Batch' : 'Thread') : noun;
    const allDisplay = isEn ? 'All' : '全部';
    if (mnModuleBtnLbl) {
      mnModuleBtnLbl.textContent = activeKey === 'all' ? `${nounDisplay}：${allDisplay}` : activeLbl;
    }
    if (mnModuleToggleBtn) {
      mnModuleToggleBtn.classList.toggle('has-filter', activeKey !== 'all');
    }
    mnModuleWrap.style.display = '';
  }

  function renderSearchResults() {
    _renderSearchResultsCore();
    syncBatchUI();
  }

  function _renderSearchResultsCore() {
    saveUiView();
    if (!searchListEl) return;
    const q = (searchInput ? searchInput.value : noteSearchQuery).trim().toLowerCase();
    const sortMode = activeSearchView === 'timeline' ? (timelineSortAsc ? 'time-asc' : 'time-desc') : 'doc-order';
    const rKey = roundFilter ? roundFilter.value : 'all';
    const matchesTimeWindow = (inst) => {
      if (activeTimeWindow === 'worktree') return inst.commit === 'WORKTREE';
      if (activeTimeWindow === 'latest-round') {
        const k = inst.commit || inst.blockRound || inst.round || 'default';
        return !!latestStageKey && k === latestStageKey;
      }
      if (activeTimeWindow === 'latest-day') return !!inst.epoch && (maxDocEpoch - inst.epoch) <= 86400;
      return true;
    };

    if (searchClear) searchClear.classList.toggle('visible', !!q);

    const baseFilter = (inst, ignoreThread, ignoreStatus) => {
      if (!ignoreThread && activeThreadId && inst.thread !== activeThreadId) return false;
      if (rKey !== 'all') {
        const k = inst.commit || inst.blockRound || inst.round || 'default';
        if (k !== rKey) return false;
      }
      if (!matchesTimeWindow(inst)) return false;
      if (!ignoreStatus && !matchesStatusFilter(inst)) return false;
      if (q) {
        const terms = q.split(/\s+/).filter(Boolean);
        if (!terms.every(t => inst.searchText.indexOf(t) !== -1)) return false;
      }
      return true;
    };

    const threadSourceAll = ALL_INSTANCES.filter(inst => baseFilter(inst, true, false));
    let filtered = ALL_INSTANCES.filter(inst => baseFilter(inst, false, false));
    // When switching status/search filter while focused on a thread with 0 matches,
    // fall back to all matching threads instead of stranding the user on an empty screen.
    if (activeSearchView === 'thread' && activeThreadId && !filtered.length && threadSourceAll.length > 0) {
      activeThreadId = '';
      activeThreadChip = 'all';
      filtered = threadSourceAll.slice();
    }
    if (sortMode === 'time-desc') {
      filtered.sort((a, b) => (b.epoch - a.epoch) || (a.docOrder - b.docOrder));
    } else if (sortMode === 'time-asc') {
      filtered.sort((a, b) => (a.epoch - b.epoch) || (a.docOrder - b.docOrder));
    } else {
      filtered.sort((a, b) => a.docOrder - b.docOrder);
    }

    const isFiltered = !!q || rKey !== 'all' || activeTimeWindow !== 'all' || activeStatusFilter !== 'all' || !!activeThreadId;
    const statusFilterLabel = activeStatusFilter === 'pending' ? '未审'
      : (activeStatusFilter === 'revise' ? '需修改'
      : (activeStatusFilter === 'rejected' ? '已拒绝'
      : (activeStatusFilter === 'approved' ? '已接受' : '')));
    const fmtPillCnt = (curCnt, fullCnt) => (statusFilterLabel && fullCnt > curCnt) ? `${curCnt}/${fullCnt}` : String(curCnt);
    const fmtMetaCnt = (curCnt, fullCnt) => (statusFilterLabel && fullCnt > curCnt) ? `（${statusFilterLabel} ${curCnt}/${fullCnt} 处）` : `（${curCnt}处）`;
    if (activeThreadBar) {
      if (activeThreadId && activeSearchView !== 'thread') {
        const sample = ALL_INSTANCES.find(x => x.thread === activeThreadId);
        const tColor = THREAD_COLORS.has(activeThreadId) ? THREAD_COLORS.get(activeThreadId) : 0;
        if (activeThreadLabelEl) {
          activeThreadLabelEl.innerHTML = `<span class="mn-thread-dot" data-color="${tColor}"></span>脉络：${escapeHtml(sample ? (sample.threadLabel || activeThreadId) : activeThreadId)}`;
        }
        activeThreadBar.classList.add('visible');
      } else {
        activeThreadBar.classList.remove('visible');
      }
    }
    if (searchCountEl) {
      searchCountEl.textContent = isFiltered ? `${filtered.length}/${ALL_INSTANCES.length} 条` : `${ALL_INSTANCES.length} 条`;
      searchCountEl.classList.toggle('is-filtered', isFiltered);
    }
    const showIndexList = activeSearchView === 'thread' || activeSearchView === 'timeline';
    if (searchDrawerEl) searchDrawerEl.classList.toggle('show-index-list', showIndexList);
    const userDockEl = document.getElementById('mn-user-notes-dock');
    if (userDockEl) userDockEl.classList.toggle('is-hidden-in-thread', activeSearchView === 'thread');
    const customNotesForThread = (activeSearchView === 'thread'
      && window.__AI_DOC_DIFF_CUSTOM_NOTES_API__
      && typeof window.__AI_DOC_DIFF_CUSTOM_NOTES_API__.getCustomNotes === 'function')
      ? window.__AI_DOC_DIFF_CUSTOM_NOTES_API__.getCustomNotes()
      : [];
    searchListEl.innerHTML = '';
    clearPillsDock();
    updateTopFoldToolbar(null);
    syncRangeFilterBtnUI();
    syncStatusPillsUI();

    if (!filtered.length && !(activeSearchView === 'thread' && customNotesForThread.length)) {
      searchListEl.innerHTML = isFiltered
        ? '<div class="mn-search-empty"><div>没有符合当前筛选条件的修改旁注</div><button type="button" class="mn-search-empty-reset" id="mn-empty-reset-btn">恢复显示全部</button></div>'
        : '<div class="mn-search-empty">没有符合当前筛选条件的修改旁注</div>';
      const emptyReset = searchListEl.querySelector('#mn-empty-reset-btn');
      if (emptyReset) emptyReset.addEventListener('click', resetAllNoteFilters);
      syncFilterToDocument(filtered, isFiltered);
      updateThreadStepperUI();
      return;
    }

    if (!showIndexList) {
      const secCounts = new Map();
      filtered.forEach(inst => secCounts.set(inst.section, (secCounts.get(inst.section) || 0) + 1));
      const multiSec = secCounts.size > 1;
      let lastSec = null;
      const frag = document.createDocumentFragment();
      filtered.forEach(inst => {
        if (sortMode === 'doc-order' && multiSec && inst.section !== lastSec) {
          lastSec = inst.section;
          const sh = document.createElement('div');
          sh.className = 'mn-rail-sec-head';
          sh.dataset.secId = inst.section;
          sh.innerHTML = `<span>${escapeHtml(inst.secTitle)}</span><span>${secCounts.get(inst.section)} 处</span>`;
          frag.appendChild(sh);
        }
        const card = createNoteCard(inst);
        if (pinnedNoteId && pinnedNoteId === inst.id) card.classList.add('is-active');
        frag.appendChild(card);
      });
      searchListEl.appendChild(frag);
      syncFilterToDocument(filtered, isFiltered);
      updateThreadStepperUI();
      return;
    }

    syncFilterToDocument(filtered, isFiltered);
    updateThreadStepperUI();

    if (activeSearchView === 'thread') {
      const threadSource = threadSourceAll;
      const fullBucketCounts = new Map();
      ALL_INSTANCES.filter(inst => baseFilter(inst, true, true)).forEach(inst => {
        const bk = getThreadBucketKeyFor(inst);
        fullBucketCounts.set(bk, (fullBucketCounts.get(bk) || 0) + 1);
      });
      const groupMap = new Map();
      const localGroupMap = new Map();
      const standalone = [];
      const GENERIC_ROUNDS = new Set(['', 'default', '默认', '本轮修订', '局部校准', '历史存档', '局部修改']);
      const HASH_ONLY_ROUND_RE = /^(?:提交|历史存档|局部修改)\s*#?[0-9a-f]{7,40}$/i;
      const COMMIT_PREFIX_RE = /^(?:feat|fix|polish|style|refactor|clarify|docs|chore|test|perf|build|ci)(?:\([^)]*\))?!?:\s*/i;
      const cleanCommitLabel = (msg) => String(msg || '').trim().replace(COMMIT_PREFIX_RE, '').trim();
      const isMeaningfulRound = (r) => !!r && !GENERIC_ROUNDS.has(r) && !HASH_ONLY_ROUND_RE.test(r);
      const getLocalBucket = (inst) => {
        const commit = String(inst.commit || '').trim();
        const rawRound = String(inst.blockRound || inst.round || '').trim();
        const shortTs = String(inst.shortTs || '').trim();
        if (commit === 'WORKTREE') {
          return { key: '__local__:WORKTREE', kind: 'worktree', label: '当前草稿（尚未提交）', shortTs, epoch: inst.epoch || Infinity };
        }
        if (commit && /^[0-9a-f]{7,40}$/i.test(commit)) {
          const msgLabel = cleanCommitLabel(inst.commitMsg);
          const roundLabel = isMeaningfulRound(rawRound) ? rawRound : '';
          const fallbackTitle = String(inst.title || '').trim();
          const cleanLabel = msgLabel || roundLabel || fallbackTitle || '独立局部修改';
          return { key: `__local__:${commit}`, kind: 'commit', label: cleanLabel, shortTs, epoch: inst.epoch || 0 };
        }
        if (isMeaningfulRound(rawRound)) {
          return { key: `__local__:round:${rawRound}`, kind: 'round', label: rawRound, shortTs, epoch: inst.epoch || 0 };
        }
        return null;
      };
      const buildLocalBucketSummary = (lg) => {
        const ts = lg.shortTs ? `（${lg.shortTs}）` : '';
        if (lg.kind === 'worktree') {
          return '尚未归档的本地修改，自动归为同一组。';
        }
        if (lg.kind === 'commit') {
          return lg.items.length >= 2
            ? `同一波修改${ts}中的 ${lg.items.length} 处改动，按批次自动归组。`
            : `同一波修改${ts}中的独立调整。`;
        }
        if (lg.kind === 'round') {
          return `同属“${lg.label}”的局部调整，按轮次自动归组。`;
        }
        return '未标注统一脉络与提交说明的零散修改，按出现顺序汇集于此。';
      };
      threadSource.slice().sort((a, b) => a.docOrder - b.docOrder).forEach(inst => {
        if (inst.thread && THREAD_COLORS.has(inst.thread)) {
          let g = groupMap.get(inst.thread);
          if (!g) {
            g = { tid: inst.thread, label: inst.threadLabel || inst.thread, summary: inst.threadSummary || '', color: THREAD_COLORS.get(inst.thread), items: [] };
            groupMap.set(inst.thread, g);
          } else if (!g.summary && inst.threadSummary) {
            g.summary = inst.threadSummary;
          }
          g.items.push(inst);
        } else {
          const bucket = getLocalBucket(inst);
          if (bucket) {
            let lg = localGroupMap.get(bucket.key);
            if (!lg) {
              lg = { key: bucket.key, kind: bucket.kind, label: bucket.label, shortTs: bucket.shortTs, epoch: bucket.epoch, items: [] };
              localGroupMap.set(bucket.key, lg);
            }
            if ((inst.epoch || 0) > lg.epoch) {
              lg.epoch = inst.epoch || 0;
              if (bucket.shortTs) lg.shortTs = bucket.shortTs;
            } else if (!lg.shortTs && bucket.shortTs) {
              lg.shortTs = bucket.shortTs;
            }
            if (lg.label === '独立局部修改' && bucket.label && bucket.label !== '独立局部修改') {
              lg.label = bucket.label;
            }
            lg.items.push(inst);
          } else {
            standalone.push(inst);
          }
        }
      });
      const sortedLocalGroups = Array.from(localGroupMap.values()).sort((a, b) => (b.epoch - a.epoch));
      const hasCustomBucket = customNotesForThread.length > 0;
      if (activeThreadId && groupMap.has(activeThreadId)) activeThreadChip = activeThreadId;
      else if (activeThreadChip !== 'all' && activeThreadChip !== '__standalone__' && activeThreadChip !== '__author_custom__' && !groupMap.has(activeThreadChip) && !localGroupMap.has(activeThreadChip)) activeThreadChip = 'all';
      else if (activeThreadChip === '__standalone__' && !standalone.length) activeThreadChip = 'all';
      else if (activeThreadChip === '__author_custom__' && !hasCustomBucket) activeThreadChip = 'all';

      const totalBuckets = groupMap.size + sortedLocalGroups.length + (standalone.length ? 1 : 0) + (hasCustomBucket ? 1 : 0);
      if (totalBuckets > 1) {
        const pillsBar = document.createElement('div');
        pillsBar.className = 'mn-sub-pills';
        const onPick = (key) => {
          activeThreadChip = key;
          if (key === 'all' || key === '__standalone__' || key === '__author_custom__' || localGroupMap.has(key)) enterThreadAt('', 0, false);
          else {
            const targetG = groupMap.get(key);
            if (targetG && targetG.items.length >= 2) enterThreadAt(key, 0, true);
            else enterThreadAt('', 0, false);
          }
        };
        addSubPill(pillsBar, 'all', '全部', threadSource.length + customNotesForThread.length, null, activeThreadChip, onPick);
        if (hasCustomBucket) {
          addSubPill(pillsBar, '__author_custom__', '人工批注与待定修改', String(customNotesForThread.length), null, activeThreadChip, onPick);
        }
        groupMap.forEach(g => addSubPill(pillsBar, g.tid, g.label, fmtPillCnt(g.items.length, fullBucketCounts.get(g.tid) || g.items.length), g.color, activeThreadChip, onPick, g.items));
        sortedLocalGroups.forEach(lg => addSubPill(pillsBar, lg.key, lg.label, fmtPillCnt(lg.items.length, fullBucketCounts.get(lg.key) || lg.items.length), null, activeThreadChip, onPick, lg.items));
        if (standalone.length) addSubPill(pillsBar, '__standalone__', '其他零散修改', fmtPillCnt(standalone.length, fullBucketCounts.get('__standalone__') || standalone.length), null, activeThreadChip, onPick, standalone);
        appendCollapsiblePillsBar(pillsBar, totalBuckets, '脉络');
      }

      const buildCollapsibleSummary = (text, color) => {
        const sumEl = document.createElement('div');
        sumEl.className = 'mn-tg-summary';
        if (color !== null && color !== undefined) sumEl.dataset.color = String(color);
        const txtEl = document.createElement('div');
        txtEl.className = 'mn-tg-summary-text';
        txtEl.textContent = text;
        sumEl.appendChild(txtEl);
        if (String(text).length > 48) {
          sumEl.classList.add('is-clamped');
          const toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'mn-tg-summary-toggle';
          toggle.textContent = '展开全文 ▾';
          toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const clamped = sumEl.classList.toggle('is-clamped');
            toggle.textContent = clamped ? '展开全文 ▾' : '收起介绍 ▴';
          });
          sumEl.appendChild(toggle);
        }
        return sumEl;
      };
      const buildStickyModHeader = (headEl, sumEl, barEl) => {
        const sticky = document.createElement('div');
        sticky.className = 'mn-mod-sticky-head';
        sticky.appendChild(headEl);
        if (sumEl) sticky.appendChild(sumEl);
        if (barEl) sticky.appendChild(barEl);
        return sticky;
      };
      const wrap = document.createElement('div');
      wrap.className = 'mn-tg-wrap';
      if (hasCustomBucket && (activeThreadChip === 'all' || activeThreadChip === '__author_custom__')) {
        const grpEl = document.createElement('div');
        grpEl.className = 'mn-tg-group mn-tg-group-author';
        const modKey = 'author:__author_custom__';
        grpEl.dataset.modKey = modKey;
        const head = document.createElement('div');
        head.className = 'mn-tg-head is-collapsible';
        const caret = document.createElement('span');
        caret.className = 'mn-mod-caret';
        caret.setAttribute('aria-hidden', 'true');
        caret.textContent = '▾';
        head.appendChild(caret);
        const titleSpan = document.createElement('span');
        titleSpan.className = 'mn-tg-title';
        titleSpan.innerHTML = `人工批注与待定修改<span class="mn-tg-meta">（${customNotesForThread.length}处）</span>`;
        head.appendChild(titleSpan);
        if (moduleCollapseOverride.get(modKey) === true) grpEl.classList.add('is-mod-collapsed');
        head.addEventListener('click', (e) => {
          if (e.target.closest('button, a, input, textarea')) return;
          const nextCollapsed = !grpEl.classList.contains('is-mod-collapsed');
          grpEl.classList.toggle('is-mod-collapsed', nextCollapsed);
          moduleCollapseOverride.set(modKey, nextCollapsed);
        });
        const sumEl = buildCollapsibleSummary('你在正文中手动划词新增的人工批注、改写提议与删除提议；交接给 AI 后会先评估风险再处理，点击卡片可定位正文，也可重新修改或撤销。', null);
        grpEl.appendChild(buildStickyModHeader(head, sumEl, null));
        const ua = window.__AI_DOC_DIFF_USER_ANNOTATIONS__;
        if (ua && typeof ua.buildCardEl === 'function') {
          customNotesForThread.forEach(item => grpEl.appendChild(ua.buildCardEl(item)));
        }
        wrap.appendChild(grpEl);
      }
      groupMap.forEach(g => {
        if (activeThreadChip !== 'all' && activeThreadChip !== g.tid) return;
        const isCur = activeThreadId === g.tid;
        const fullCnt = fullBucketCounts.get(g.tid) || g.items.length;
        const grpEl = document.createElement('div');
        grpEl.className = 'mn-tg-group' + (isCur ? ' is-active-thread' : '');
        grpEl.dataset.color = String(g.color);
        const head = document.createElement('div');
        head.className = 'mn-tg-head';
        head.innerHTML = `<span class="mn-tg-title" title="${escapeHtml(g.label)}"><span class="mn-thread-dot" data-color="${g.color}"></span>${escapeHtml(g.label)}<span class="mn-tg-meta">${fmtMetaCnt(g.items.length, fullCnt)}</span></span>`;
        const actionsWrap = document.createElement('span');
        actionsWrap.className = 'mn-tg-actions';
        const selectGrpBtn = document.createElement('button');
        selectGrpBtn.type = 'button';
        selectGrpBtn.className = 'mn-tg-select-btn';
        selectGrpBtn.dataset.threadId = g.tid;
        const grpNoteIds = g.items.map(x => String(x.id));
        selectGrpBtn.dataset.noteIds = grpNoteIds.join(',');
        const allGrpSel = grpNoteIds.length > 0 && grpNoteIds.every(id => selectedNoteIds.has(id));
        if (allGrpSel) selectGrpBtn.classList.add('is-all-selected');
        selectGrpBtn.textContent = allGrpSel ? '取消本脉络' : '全选本脉络';
        selectGrpBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const allSelectedNow = grpNoteIds.every(id => selectedNoteIds.has(id));
          grpNoteIds.forEach(id => { if (allSelectedNow) selectedNoteIds.delete(id); else selectedNoteIds.add(id); });
          syncBatchUI();
        });
        actionsWrap.appendChild(selectGrpBtn);
        if (g.items.length >= 2) {
          const onlyBtn = document.createElement('button');
          onlyBtn.type = 'button';
          onlyBtn.className = 'mn-thread-only-btn' + (isCur ? ' active' : '');
          onlyBtn.dataset.threadId = g.tid;
          onlyBtn.textContent = isCur ? '✓ 正在浏览' : '开始顺读';
          onlyBtn.addEventListener('click', () => {
            if (activeThreadId === g.tid) { activeThreadChip = 'all'; enterThreadAt('', 0, false); }
            else { activeThreadChip = g.tid; enterThreadAt(g.tid, 0, true); }
          });
          actionsWrap.appendChild(onlyBtn);
        }
        head.appendChild(actionsWrap);
        attachModuleCollapsible(grpEl, head, `thread:${g.tid}`, g.items);
        const sumEl = g.summary ? buildCollapsibleSummary(g.summary, g.color) : null;
        const modBar = buildModuleActionBar(g.items, {
          scopeType: 'thread', scopeLabel: g.label, acceptLabel: '✓ 接受本脉络', reviseLabel: '✎ 本脉络需修改',
        });
        grpEl.appendChild(buildStickyModHeader(head, sumEl, modBar));
        g.items.forEach((inst, idxInThread) => {
          const card = createCompactIndexCard(inst);
          if (g.items.length >= 2) {
            card.addEventListener('click', (e) => {
              if (batchMode || e.target.closest('button, a, textarea, input, .mn-actions, .mn-memo-wrap')) return;
              const members = getThreadMembers(g.tid);
              const realIdx = members.findIndex(m => m.id === inst.id);
              activeThreadChip = g.tid;
              enterThreadAt(g.tid, realIdx >= 0 ? realIdx : idxInThread, false);
            });
          }
          grpEl.appendChild(card);
        });
        wrap.appendChild(grpEl);
      });
      const renderLocalBucketGroup = (bucketKey, bucketLabel, items, bucketSummary) => {
        const fullCnt = fullBucketCounts.get(bucketKey) || items.length;
        const grpEl = document.createElement('div');
        grpEl.className = 'mn-tg-group';
        const head = document.createElement('div');
        head.className = 'mn-tg-head';
        head.innerHTML = `<span class="mn-tg-title" title="${escapeHtml(bucketLabel)}">${escapeHtml(bucketLabel)}<span class="mn-tg-meta">${fmtMetaCnt(items.length, fullCnt)}</span></span>`;
        const actionsWrap = document.createElement('span');
        actionsWrap.className = 'mn-tg-actions';
        const selectGrpBtn = document.createElement('button');
        selectGrpBtn.type = 'button';
        selectGrpBtn.className = 'mn-tg-select-btn';
        selectGrpBtn.dataset.threadId = bucketKey;
        const ids = items.map(x => String(x.id));
        selectGrpBtn.dataset.noteIds = ids.join(',');
        const allSel = ids.length > 0 && ids.every(id => selectedNoteIds.has(id));
        if (allSel) selectGrpBtn.classList.add('is-all-selected');
        selectGrpBtn.textContent = allSel ? '取消本组' : '全选本组';
        selectGrpBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const allNow = ids.every(id => selectedNoteIds.has(id));
          ids.forEach(id => { if (allNow) selectedNoteIds.delete(id); else selectedNoteIds.add(id); });
          syncBatchUI();
        });
        actionsWrap.appendChild(selectGrpBtn);
        head.appendChild(actionsWrap);
        attachModuleCollapsible(grpEl, head, `local:${bucketKey}`, items);
        const sumEl = bucketSummary ? buildCollapsibleSummary(bucketSummary, null) : null;
        const modBar = buildModuleActionBar(items, {
          scopeType: 'standalone', scopeLabel: bucketLabel, acceptLabel: '✓ 接受本组', reviseLabel: '✎ 本组需修改',
        });
        grpEl.appendChild(buildStickyModHeader(head, sumEl, modBar));
        items.forEach(inst => grpEl.appendChild(createCompactIndexCard(inst)));
        wrap.appendChild(grpEl);
      };
      sortedLocalGroups.forEach(lg => {
        if (activeThreadChip !== 'all' && activeThreadChip !== lg.key) return;
        renderLocalBucketGroup(lg.key, lg.label, lg.items, buildLocalBucketSummary(lg));
      });
      if (standalone.length && (activeThreadChip === 'all' || activeThreadChip === '__standalone__')) {
        renderLocalBucketGroup('__standalone__', '其他零散修改', standalone, buildLocalBucketSummary({ kind: 'standalone', items: standalone }));
      }
      updateTopFoldToolbar(wrap);
      searchListEl.appendChild(wrap);
      syncModuleBarsUI();
      return;
    }

    if (activeSearchView === 'timeline') {
      const stageMap = new Map();
      filtered.forEach(inst => {
        const key = inst.commit || inst.blockRound || 'default';
        const isWt = key === 'WORKTREE';
        const isHash = /^[0-9a-f]{7,40}$/i.test(key);
        let st = stageMap.get(key);
        if (!st) {
          st = { key, isWt, hash: isHash ? key.slice(0, 7) : '', epoch: inst.epoch || 0, shortTs: inst.shortTs || '', rounds: new Set(), items: [] };
          stageMap.set(key, st);
        }
        st.items.push(inst);
        if (inst.round) st.rounds.add(inst.round);
        if ((inst.epoch || 0) > st.epoch) { st.epoch = inst.epoch || 0; st.shortTs = inst.shortTs || st.shortTs; }
      });
      const stages = Array.from(stageMap.values()).sort((a, b) => {
        if (a.isWt !== b.isWt) return a.isWt ? -1 : 1;
        return sortMode === 'time-asc' ? (a.epoch - b.epoch) : (b.epoch - a.epoch);
      });
      const singleCommitMode = stages.length === 1 && !stages[0].isWt;
      const nodes = [];
      if (singleCommitMode) {
        const rMap = new Map();
        stages[0].items.forEach(inst => {
          const rk = inst.round || '本轮修订';
          let n = rMap.get(rk);
          if (!n) { n = { key: rk, label: rk, epoch: inst.epoch || 0, shortTs: inst.shortTs || '', hash: '', items: [], subRounds: null }; rMap.set(rk, n); }
          n.items.push(inst);
          if ((inst.epoch || 0) > n.epoch) { n.epoch = inst.epoch || 0; n.shortTs = inst.shortTs || n.shortTs; }
        });
        nodes.push(...rMap.values());
        if (timelineSortAsc) nodes.reverse();
      } else {
        stages.forEach(st => {
          const rList = Array.from(st.rounds);
          const mainRound = rList.length === 1 ? rList[0] : (rList.length > 1 ? `${rList[0]} 等${rList.length}轮` : '历史修订');
          st.label = st.isWt ? '最新草稿（尚未归档）' : (st.shortTs ? `${st.shortTs} · ${mainRound}` : mainRound);
          const rg = new Map();
          st.items.forEach(inst => {
            const rk = inst.round || '本轮修订';
            if (!rg.has(rk)) rg.set(rk, []);
            rg.get(rk).push(inst);
          });
          st.subRounds = rg;
          nodes.push(st);
        });
      }

      const fullTlCounts = new Map();
      ALL_INSTANCES.filter(inst => baseFilter(inst, true, true)).forEach(inst => {
        const tk = singleCommitMode ? (inst.round || '本轮修订') : (inst.commit || inst.blockRound || 'default');
        fullTlCounts.set(tk, (fullTlCounts.get(tk) || 0) + 1);
      });
      const validKeys = new Set(['all', ...nodes.map(n => n.key)]);
      if (!validKeys.has(activeTimelineKey)) activeTimelineKey = 'all';
      if (nodes.length >= 2) {
        const pillsBar = document.createElement('div');
        pillsBar.className = 'mn-sub-pills';
        const onPick = (k) => { activeTimelineKey = k; renderSearchResults(); };
        addSubPill(pillsBar, 'all', '全部', filtered.length, null, activeTimelineKey, onPick);
        nodes.forEach(n => addSubPill(pillsBar, n.key, n.label, fmtPillCnt(n.items.length, fullTlCounts.get(n.key) || n.items.length), null, activeTimelineKey, onPick, n.items));
        const sortToggle = document.createElement('button');
        sortToggle.type = 'button';
        sortToggle.className = 'mn-tl-sort-btn';
        sortToggle.textContent = timelineSortAsc ? '最早在前 ⇅' : '最新在前 ⇅';
        sortToggle.setAttribute('data-tip', '切换时间轴的正序与倒序');
        sortToggle.addEventListener('click', () => { timelineSortAsc = !timelineSortAsc; renderSearchResults(); });
        pillsBar.appendChild(sortToggle);
        appendCollapsiblePillsBar(pillsBar, nodes.length, '批次');
      }
      const wrap = document.createElement('div');
      wrap.className = 'mn-tl-wrap';
      nodes.forEach(n => {
        if (activeTimelineKey !== 'all' && activeTimelineKey !== n.key) return;
        const fullCnt = fullTlCounts.get(n.key) || n.items.length;
        const stageEl = document.createElement('div');
        stageEl.className = 'mn-tl-stage';
        const dot = document.createElement('span');
        dot.className = 'mn-tl-dot';
        stageEl.appendChild(dot);
        const metaParts = [(statusFilterLabel && fullCnt > n.items.length) ? `${statusFilterLabel} ${n.items.length}/${fullCnt} 处` : `${n.items.length} 处`];
        if (singleCommitMode && n.shortTs) metaParts.push(n.shortTs);
        if (!singleCommitMode && n.hash) metaParts.push(`#${n.hash}`);
        const headEl = document.createElement('div');
        headEl.className = 'mn-tl-stage-head';
        headEl.innerHTML = `<span class="mn-tl-stage-title">${escapeHtml(n.label)}</span><span class="mn-tl-stage-meta">${escapeHtml(metaParts.join(' · '))}</span>`;
        attachModuleCollapsible(stageEl, headEl, `tl:${n.key}`, n.items);
        const tlSticky = document.createElement('div');
        tlSticky.className = 'mn-mod-sticky-head';
        tlSticky.appendChild(headEl);
        tlSticky.appendChild(buildModuleActionBar(n.items, {
          scopeType: 'timeline',
          scopeLabel: n.label,
          acceptLabel: singleCommitMode ? '✓ 接受本轮' : '✓ 接受本批',
          reviseLabel: singleCommitMode ? '✎ 本轮需修改' : '✎ 本批需修改',
        }));
        stageEl.appendChild(tlSticky);
        if (n.subRounds && n.subRounds.size > 1) {
          n.subRounds.forEach((items, rName) => {
            const grp = document.createElement('div');
            grp.className = 'mn-tl-group';
            const lbl = document.createElement('div');
            lbl.className = 'mn-tl-group-label';
            lbl.textContent = `${rName}（${items.length}）`;
            grp.appendChild(lbl);
            items.forEach(inst => grp.appendChild(createCompactIndexCard(inst)));
            stageEl.appendChild(grp);
          });
        } else {
          n.items.forEach(inst => stageEl.appendChild(createCompactIndexCard(inst)));
        }
        wrap.appendChild(stageEl);
      });
      updateTopFoldToolbar(wrap);
      searchListEl.appendChild(wrap);
      syncModuleBarsUI();
    }
  }

  // P0-3 FIX: Margin-note search dropdown uses ALL_INSTANCES (previously threw ReferenceError: noteInstances)
  const mnSearchDropdown = document.getElementById('mn-search-dropdown');
  const closeMnSearchDropdown = () => {
    if (mnSearchDropdown) mnSearchDropdown.classList.remove('is-open');
    if (searchInput) searchInput.setAttribute('aria-expanded', 'false');
  };
  const renderMnSearchDropdown = () => {
    if (!mnSearchDropdown || !searchInput) return;
    const rawQ = searchInput.value.trim();
    const q = rawQ.toLowerCase();
    if (!q) {
      mnSearchDropdown.innerHTML = '';
      closeMnSearchDropdown();
      return;
    }
    const matched = ALL_INSTANCES.filter(inst => {
      const hay = `${inst.title} ${inst.action} ${inst.reason} ${inst.round} ${inst.secTitle} ${inst.provenance || ''}`.toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    if (!matched.length) {
      mnSearchDropdown.innerHTML = `<div class="search-dd-empty">未在旁注中找到 “${escapeHtml(rawQ)}”</div>`;
      mnSearchDropdown.classList.add('is-open');
      searchInput.setAttribute('aria-expanded', 'true');
      return;
    }
    const hlText = (str) => {
      const s = String(str || '');
      const pos = s.toLowerCase().indexOf(q);
      if (pos < 0) return escapeHtml(s);
      return escapeHtml(s.slice(0, pos))
        + `<mark class="search-kw-hl">${escapeHtml(s.slice(pos, pos + q.length))}</mark>`
        + escapeHtml(s.slice(pos + q.length));
    };
    const capped = matched.slice(0, 100);
    const capNote = matched.length > capped.length ? `（显示前 ${capped.length} 条）` : '';
    const head = `<div class="search-dd-head"><span>旁注共匹配 ${matched.length} 条${capNote}</span><span>Esc 关闭</span></div>`;
    const itemsHtml = capped.map(inst => `
      <button type="button" role="option" class="search-dd-item" data-note-id="${escapeHtml(inst.id)}" data-color="${inst.colorIdx}">
        <div class="search-dd-meta">
          <span class="search-dd-badge" style="background:var(--mn-c, #2563eb);color:#fff;">${inst.num}</span>
          <span class="search-dd-sec">${escapeHtml(inst.secTitle)}</span>
        </div>
        <div class="search-dd-title">${hlText(inst.title)}</div>
        <div class="search-dd-snip">${hlText(inst.reason || inst.action)}</div>
      </button>
    `).join('');
    mnSearchDropdown.innerHTML = head + itemsHtml;
    mnSearchDropdown.classList.add('is-open');
    searchInput.setAttribute('aria-expanded', 'true');
    mnSearchDropdown.querySelectorAll('.search-dd-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const inst = INSTANCE_BY_ID.get(String(btn.dataset.noteId));
        if (inst) jumpToNoteInstance(inst);
        closeMnSearchDropdown();
      });
    });
  };
  if (searchInput) {
    const onMnInput = debounce(() => {
      renderSearchResults();
      renderMnSearchDropdown();
    }, 120);
    searchInput.addEventListener('input', onMnInput);
    searchInput.addEventListener('focus', () => {
      if (searchInput.value.trim()) renderMnSearchDropdown();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && mnSearchDropdown && mnSearchDropdown.classList.contains('is-open')) {
        e.preventDefault();
        const first = mnSearchDropdown.querySelector('.search-dd-item');
        if (first) first.focus();
      } else if (e.key === 'Escape' && mnSearchDropdown && mnSearchDropdown.classList.contains('is-open')) {
        e.stopPropagation();
        closeMnSearchDropdown();
      }
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.tb-mn-search')) closeMnSearchDropdown();
  });
  if (searchClear) {
    searchClear.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      closeMnSearchDropdown();
      renderSearchResults();
      if (searchInput) searchInput.focus();
    });
  }
  if (roundFilter) roundFilter.addEventListener('change', renderSearchResults);
  if (timePillsWrap) {
    timePillsWrap.addEventListener('click', (e) => {
      const pill = e.target.closest('.mn-time-pill');
      if (!pill) return;
      activeTimeWindow = pill.dataset.window || 'all';
      timePillsWrap.querySelectorAll('.mn-time-pill').forEach(p => p.classList.toggle('active', p === pill));
      renderSearchResults();
    });
  }
  if (mnStatusToggleBtn) {
    mnStatusToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !(mnStatusWrap && mnStatusWrap.classList.contains('is-open'));
      setMnViewMenuOpen(false, false);
      setMnModuleMenuOpen(false, false);
      setMnStatusMenuOpen(willOpen, false);
    });
  }
  if (mnModuleToggleBtn) {
    mnModuleToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !(mnModuleWrap && mnModuleWrap.classList.contains('is-open'));
      setMnViewMenuOpen(false, false);
      setMnStatusMenuOpen(false, false);
      setMnModuleMenuOpen(willOpen, false);
    });
  }
  if (statusPillsWrap) {
    statusPillsWrap.addEventListener('click', (e) => {
      const pill = e.target.closest('.mn-status-pill');
      if (!pill) return;
      activeStatusFilter = pill.dataset.statusFilter || 'all';
      setMnStatusMenuOpen(false, false);
      syncStatusPillsUI();
      renderSearchResults();
    });
  }

  const MN_VIEW_LABELS = { list: '按章节', thread: '按脉络', timeline: '按时间' };
  const mnViewDropdownWrap = document.getElementById('tb-mn-view-wrap');
  const mnViewToggleBtn = document.getElementById('btn-mn-view-toggle');
  function setMnViewMenuOpen(open, restoreFocus) {
    if (!mnViewDropdownWrap || !mnViewToggleBtn) return;
    mnViewDropdownWrap.classList.toggle('is-open', !!open);
    mnViewToggleBtn.classList.toggle('active', !!open);
    mnViewToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const viewLabel = MN_VIEW_LABELS[activeSearchView] || '按章节';
    const lbl = mnViewToggleBtn.querySelector('.mn-lbl');
    const caret = mnViewToggleBtn.querySelector('.mn-caret');
    if (lbl) {
      lbl.textContent = viewLabel;
      if (caret) caret.textContent = open ? '▴' : '▾';
    } else {
      mnViewToggleBtn.textContent = viewLabel + (open ? ' ▴' : ' ▾');
    }
    if (!open && restoreFocus) mnViewToggleBtn.focus();
  }
  function syncMnViewToggleUI() {
    if (viewToggleWrap) {
      viewToggleWrap.querySelectorAll('.mn-view-btn').forEach(b => {
        const isCur = (b.dataset.view || 'list') === activeSearchView;
        b.classList.toggle('active', isCur);
        b.setAttribute('aria-checked', isCur ? 'true' : 'false');
      });
    }
    setMnViewMenuOpen(false, false);
  }
  if (mnViewToggleBtn) {
    mnViewToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !(mnViewDropdownWrap && mnViewDropdownWrap.classList.contains('is-open'));
      setMnStatusMenuOpen(false, false);
      setMnModuleMenuOpen(false, false);
      setMnViewMenuOpen(willOpen, false);
    });
  }
  document.addEventListener('click', (e) => {
    if (mnViewDropdownWrap && mnViewDropdownWrap.classList.contains('is-open') && !e.target.closest('#tb-mn-view-wrap')) {
      setMnViewMenuOpen(false, false);
    }
    if (mnStatusWrap && mnStatusWrap.classList.contains('is-open') && !e.target.closest('#tb-mn-status-wrap')) {
      setMnStatusMenuOpen(false, false);
    }
    if (mnModuleWrap && mnModuleWrap.classList.contains('is-open') && !e.target.closest('#tb-mn-module-wrap')) {
      setMnModuleMenuOpen(false, false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (mnViewDropdownWrap && mnViewDropdownWrap.classList.contains('is-open')) setMnViewMenuOpen(false, true);
    if (mnStatusWrap && mnStatusWrap.classList.contains('is-open')) setMnStatusMenuOpen(false, true);
    if (mnModuleWrap && mnModuleWrap.classList.contains('is-open')) setMnModuleMenuOpen(false, true);
  });
  if (viewToggleWrap) {
    viewToggleWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.mn-view-btn');
      if (!btn) return;
      activeSearchView = btn.dataset.view || 'list';
      syncMnViewToggleUI();
      renderSearchResults();
    });
  }
  function resetAllNoteFilters() {
    noteSearchQuery = '';
    if (searchInput) searchInput.value = '';
    if (typeof window.__AI_DOC_DIFF_CLEAR_NOTE_SEARCH__ === 'function') window.__AI_DOC_DIFF_CLEAR_NOTE_SEARCH__();
    if (roundFilter) roundFilter.value = 'all';
    activeTimeWindow = 'all';
    activeStatusFilter = 'all';
    activeThreadId = '';
    activeThreadChip = 'all';
    if (timePillsWrap) timePillsWrap.querySelectorAll('.mn-time-pill').forEach(p => p.classList.toggle('active', p.dataset.window === 'all'));
    syncStatusPillsUI();
    renderSearchResults();
  }

  window.__AI_DOC_DIFF_NOTE_SEARCH__ = {
    setQuery(q) {
      noteSearchQuery = String(q || '');
      renderSearchResults();
    },
    getQuery() {
      return noteSearchQuery;
    },
    getCounts(rawQ) {
      const q = String(rawQ !== undefined ? rawQ : noteSearchQuery).trim().toLowerCase();
      if (!q) return { matched: ALL_INSTANCES.length, total: ALL_INSTANCES.length };
      const terms = q.split(/\s+/).filter(Boolean);
      const matched = ALL_INSTANCES.filter(inst => terms.every(t => inst.searchText.indexOf(t) !== -1)).length;
      return { matched, total: ALL_INSTANCES.length };
    },
    renderDropdown(dropdownEl, rawQ, onPicked) {
      if (!dropdownEl) return;
      const trimmed = String(rawQ || '').trim();
      const q = trimmed.toLowerCase();
      if (!q) {
        dropdownEl.innerHTML = '';
        dropdownEl.classList.remove('is-open');
        return;
      }
      const terms = q.split(/\s+/).filter(Boolean);
      const matched = ALL_INSTANCES.filter(inst => terms.every(t => inst.searchText.indexOf(t) !== -1));
      if (!matched.length) {
        dropdownEl.innerHTML = `<div class="search-dd-empty">未在旁注中找到 “${escapeHtml(trimmed)}”</div>`;
        dropdownEl.classList.add('is-open');
        return;
      }
      const hlText = (str) => {
        const s = String(str || '');
        const pos = s.toLowerCase().indexOf(terms[0] || q);
        if (pos < 0) return escapeHtml(s);
        const tok = terms[0] || q;
        return escapeHtml(s.slice(0, pos))
          + `<mark class="search-kw-hl">${escapeHtml(s.slice(pos, pos + tok.length))}</mark>`
          + escapeHtml(s.slice(pos + tok.length));
      };
      const capped = matched.slice(0, 100);
      const capNote = matched.length > capped.length ? `（显示前 ${capped.length} 条）` : '';
      const head = `<div class="search-dd-head"><span>旁注共匹配 ${matched.length} 条${capNote}</span><span>Esc 关闭</span></div>`;
      const itemsHtml = capped.map(inst => `
        <button type="button" role="option" class="search-dd-item" data-note-id="${escapeHtml(inst.id)}" data-color="${inst.colorIdx}">
          <div class="search-dd-meta">
            <span class="search-dd-badge" style="background:var(--mn-c, #2563eb);color:#fff;">${inst.num}</span>
            <span class="search-dd-sec">${escapeHtml(inst.secTitle)}</span>
          </div>
          <div class="search-dd-title">${hlText(inst.title)}</div>
          <div class="search-dd-snip">${hlText(inst.reason || inst.action)}</div>
        </button>
      `).join('');
      dropdownEl.innerHTML = head + itemsHtml;
      dropdownEl.classList.add('is-open');
      dropdownEl.querySelectorAll('.search-dd-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const inst = INSTANCE_BY_ID.get(String(btn.dataset.noteId));
          if (inst) jumpToNoteInstance(inst);
          if (typeof onPicked === 'function') onPicked(inst);
        });
      });
    }
  };
  if (activeThreadClearBtn) activeThreadClearBtn.addEventListener('click', () => { activeThreadId = ''; activeThreadChip = 'all'; renderSearchResults(); });

  if (stepperPrevBtn) stepperPrevBtn.addEventListener('click', () => { if (activeThreadId && activeThreadStepIdx > 0) enterThreadAt(activeThreadId, activeThreadStepIdx - 1, true); });
  if (stepperNextBtn) {
    stepperNextBtn.addEventListener('click', () => {
      if (!activeThreadId) return;
      const members = getThreadMembers(activeThreadId);
      if (activeThreadStepIdx < members.length - 1) enterThreadAt(activeThreadId, activeThreadStepIdx + 1, true);
    });
  }
  if (stepperNextThreadBtn) {
    stepperNextThreadBtn.addEventListener('click', () => {
      if (!activeThreadId || THREAD_ORDER.length < 2) return;
      const curPos = THREAD_ORDER.indexOf(activeThreadId);
      enterThreadAt(THREAD_ORDER[(curPos + 1) % THREAD_ORDER.length], 0, true);
    });
  }
  if (stepperSummaryBtn && stepperSummaryPop) stepperSummaryBtn.addEventListener('click', () => stepperSummaryPop.classList.toggle('visible'));
  if (stepperInfoEl) {
    stepperInfoEl.addEventListener('click', () => {
      activeSearchView = 'thread';
      syncMnViewToggleUI();
      renderSearchResults();
    });
  }
  if (stepperExitBtn) {
    stepperExitBtn.addEventListener('click', () => {
      if (activeSearchView === 'thread') {
        activeThreadChip = 'all';
      }
      enterThreadAt('', 0, false);
    });
  }

  document.addEventListener('keydown', (e) => {
    if (!activeThreadId) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === '[' && activeThreadStepIdx > 0) {
      e.preventDefault();
      enterThreadAt(activeThreadId, activeThreadStepIdx - 1, true);
    } else if (e.key === ']') {
      const members = getThreadMembers(activeThreadId);
      if (activeThreadStepIdx < members.length - 1) {
        e.preventDefault();
        enterThreadAt(activeThreadId, activeThreadStepIdx + 1, true);
      }
    }
  });

  // Narrow-screen popover
  const floatPop = document.createElement('div');
  floatPop.className = 'mn-float-pop';
  document.body.appendChild(floatPop);

  function closeFloatPop() {
    floatPop.classList.remove('is-open');
    floatPop.innerHTML = '';
  }

  function openFloatPopFor(noteId, triggerEl) {
    const inst = INSTANCE_BY_ID.get(String(noteId));
    if (!inst) return;
    floatPop.innerHTML = '';
    const closeBar = document.createElement('div');
    closeBar.style.cssText = 'display:flex;justify-content:flex-end;margin-bottom:4px;';
    closeBar.innerHTML = '<button type="button" style="border:none;background:none;color:var(--muted,#64748b);cursor:pointer;font-size:13px;">✕ 关闭</button>';
    closeBar.querySelector('button').addEventListener('click', closeFloatPop);
    floatPop.appendChild(closeBar);
    floatPop.appendChild(createNoteCard(inst));
    floatPop.classList.add('is-open');
    const rect = triggerEl.getBoundingClientRect();
    floatPop.style.top = Math.min(window.innerHeight - 280, Math.max(76, rect.bottom + 8)) + 'px';
    floatPop.style.left = Math.max(8, Math.min(window.innerWidth - 380, rect.left - 40)) + 'px';
  }

  document.addEventListener('click', (e) => {
    const pin = e.target.closest('.mn-pin');
    if (pin) {
      e.preventDefault();
      e.stopPropagation();
      const noteId = pin.dataset.noteId;
      const railShown = railVisible;
      if (railShown) { pinNote(noteId, false, pin); scrollRightCardIntoView(noteId, { focusModule: true }); }
      else { openFloatPopFor(noteId, pin); }
      return;
    }
    const blockTarget = !e.target.closest('a, button, input, textarea, select, summary, .mn-pin, .mn-inline-mark, .mn-card, .mn-search-item')
      ? e.target.closest('.mp-math-ins[data-note-id], .mp-math-del[data-note-id], .mn-scope[data-note-id], .mn-scope[data-note-ids]')
      : null;
    if (blockTarget) {
      const sel = window.getSelection ? window.getSelection().toString().trim() : '';
      if (!sel) {
        const noteId = blockTarget.dataset.noteId || (blockTarget.dataset.noteIds ? blockTarget.dataset.noteIds.split(',')[0] : '');
        if (noteId) {
          const railShown = railVisible;
          if (railShown) { pinNote(noteId, false, blockTarget); scrollRightCardIntoView(noteId, { focusModule: true }); }
          else { openFloatPopFor(noteId, blockTarget); }
          return;
        }
      }
    }
    if (document.body.classList.contains('mn-filters-open') && !e.target.closest('.tb-filter-wrap')) setSearchDrawerOpen(false);
    if (floatPop.classList.contains('is-open') && !e.target.closest('.mn-float-pop')) closeFloatPop();
    if (pinnedNoteId && !e.target.closest('.mn-card, .mn-search-item, .mn-pin, .mn-inline-mark, .mn-scope, .mp-math-ins, .mp-math-del, .mn-search-drawer, #btn-ai-handoff, #ai-handoff-backdrop, #ai-ready-banner')) {
      pinnedNoteId = null;
      clearHighlight();
    }
  });

  // Reconcile previously approved notes against current diff content before initial render
  reconcileStaleApprovedNotes();
  // Restore saved state & initial render (P0-3 FIX: use ALL_INSTANCES, not undefined noteInstances)
  if (!_hasSavedSearchView) {
    activeSearchView = THREAD_ORDER.length > 0 ? 'thread' : 'list';
  }
  if (!_hasSavedStatusFilter) {
    const hasPending = ALL_INSTANCES.some(inst => !getNoteReview(inst).status);
    activeStatusFilter = hasPending ? 'pending' : 'all';
  }
  syncMnViewToggleUI();
  syncStatusPillsUI();
  if (roundFilter && _savedUiView.roundFilter) {
    const hasOpt = Array.from(roundFilter.options).some(o => o.value === _savedUiView.roundFilter);
    if (hasOpt) roundFilter.value = _savedUiView.roundFilter;
  }
  if (['unified', 'split', 'stack'].includes(_savedUiView.layout) && typeof applyLayout === 'function') {
    applyLayout(_savedUiView.layout);
  }
  document.querySelectorAll('[data-layout]').forEach(el => {
    el.addEventListener('click', () => setTimeout(saveUiView, 0));
  });
  renderSearchResults();
  requestAnimationFrame(syncRailPanelGeometry);
  const _restoreRailPos = () => {
    if (searchListEl && typeof _savedUiView.railScrollTop === 'number' && _savedUiView.railScrollTop > 0) {
      searchListEl.scrollTop = _savedUiView.railScrollTop;
    }
  };
  requestAnimationFrame(() => {
    _restoreRailPos();
    if (_savedUiView.pinnedNoteId && ALL_INSTANCES.some(x => x.id === _savedUiView.pinnedNoteId)) {
      pinNote(_savedUiView.pinnedNoteId, false, null);
    }
    setTimeout(() => {
      _restoreRailPos();
      _uiViewInitialized = true;
    }, 180);
  });
  if (searchListEl) {
    let _railScrollTimer = null;
    searchListEl.addEventListener('scroll', () => {
      if (!_uiViewInitialized) return;
      clearTimeout(_railScrollTimer);
      _railScrollTimer = setTimeout(saveUiView, 120);
    }, { passive: true });
  }
  window.addEventListener('pagehide', saveUiView);

  if (reviewState && reviewState.sections) {
    document.querySelectorAll('.viewed-cb').forEach(cb => {
      const sid = cb.dataset.id;
      if (sid && Object.prototype.hasOwnProperty.call(reviewState.sections, sid)) {
        cb.checked = !!reviewState.sections[sid];
      }
    });
    if (typeof window.__AI_DOC_DIFF_UPDATE_PROG__ === 'function') {
      window.__AI_DOC_DIFF_UPDATE_PROG__();
    }
  }
  // O(N) startup wash (skip redundant per-item syncModuleBarsUI)
  ALL_INSTANCES.forEach(inst => applyReviewVisualsFor(inst, { skipModuleSync: true }));
  syncModuleBarsUI();

  window.__AI_DOC_DIFF_RENDER_RAIL__ = renderSearchResults;
  window.__AI_DOC_DIFF_FOCUS_CUSTOM_THREAD__ = function (noteId) {
    if (activeSearchView !== 'thread') return false;
    activeThreadChip = '__author_custom__';
    activeThreadId = '';
    moduleCollapseOverride.set('author:__author_custom__', false);
    renderSearchResults();
    updateThreadStepperUI();
    const escId = (window.CSS && CSS.escape) ? CSS.escape(String(noteId)) : String(noteId).replace(/"/g, '\"');
    const cardEl = searchListEl ? searchListEl.querySelector(`.mn-user-card[data-custom-id="${escId}"]`) : null;
    if (cardEl && cardEl.scrollIntoView) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
    return true;
  };
  window.__AI_DOC_DIFF_GET_REVIEW_STATS__ = function () {
    let total = 0, approved = 0, revise = 0, rejected = 0;
    ALL_INSTANCES.forEach(inst => {
      total += 1;
      const r = getNoteReview(inst);
      if (r.status === 'approved') approved += 1;
      else if (r.status === 'revise') revise += 1;
      else if (r.status === 'rejected') rejected += 1;
    });
    const cList = Array.isArray(reviewState.customNotes) ? reviewState.customNotes : [];
    const customEdits = cList.filter(n => n && !n.isDeletedRef && (n.isDeleteProposal || String(n.replacement || '').trim())).length;
    return {
      total,
      approved,
      revise,
      rejected,
      pending: Math.max(0, total - approved - revise - rejected),
      customNotes: cList.length,
      customEdits,
      downloadCopy: lastSaveWasDownloadCopy,
    };
  };
  window.__AI_DOC_DIFF_GET_REVIEW_EXPORT__ = function () {
    const ordered = ALL_INSTANCES.slice().sort((a, b) => a.docOrder - b.docOrder);
    const reviseItems = [];
    const rejectedItems = [];
    const approvedItems = [];
    const pendingItems = [];
    ordered.forEach(inst => {
      const r = getNoteReview(inst);
      const base = {
        key: getReviewKey(inst),
        num: inst.num,
        title: inst.title || '',
        section: inst.section || '',
        secTitle: inst.secTitle || inst.section || '',
        comment: (r.comment || '').trim(),
        batchGroup: r.batchGroup || '',
        scopeLabel: r.scopeLabel || '',
      };
      if (r.status === 'revise') reviseItems.push(base);
      else if (r.status === 'rejected') rejectedItems.push(base);
      else if (r.status === 'approved') approvedItems.push(base);
      else pendingItems.push(base);
    });
    const customNotes = Array.isArray(reviewState.customNotes) ? reviewState.customNotes.slice() : [];
    return {
      total: ordered.length,
      approved: approvedItems.length,
      revise: reviseItems.length,
      rejected: rejectedItems.length,
      pending: pendingItems.length,
      reviseItems,
      rejectedItems,
      approvedItems,
      pendingItems,
      customNotes,
    };
  };
  window.__AI_DOC_DIFF_HAS_UNSAVED__ = function () { return !!hasUnsavedReview; };
  window.__AI_DOC_DIFF_SAVE_NOW__ = function () { return saveReviewHtml(); };
  if (typeof window.__AI_DOC_DIFF_SYNC_HANDOFF__ === 'function') window.__AI_DOC_DIFF_SYNC_HANDOFF__();
  updateSaveBtnUI();

  const saveReviewBtn = document.getElementById('btn-save-review');
  if (saveReviewBtn) saveReviewBtn.addEventListener('click', () => { saveReviewHtml(); });

  applyRailVisibility();
  if (window.MathJax && window.MathJax.startup && window.MathJax.startup.promise) {
    window.MathJax.startup.promise.then(() => setTimeout(syncToolbarOffset, 180));
  }
  window.addEventListener('load', () => setTimeout(syncToolbarOffset, 250));
