/* === 14-history.js: Milestone history switcher, archived banner & one-click selective rollback === */
(function initHistoryTimeline() {
  const ctxEl = document.getElementById('doc-context-data');
  if (!ctxEl) return;
  let docCtx = {};
  try {
    const raw = (ctxEl.textContent || '').trim();
    if (raw && !raw.startsWith('{{')) docCtx = JSON.parse(raw);
  } catch (_) {
    return;
  }

  const history = (docCtx && docCtx.history && typeof docCtx.history === 'object') ? docCtx.history : {};
  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
  const milestones = Array.isArray(history.milestones) ? history.milestones : [];
  const hasMilestones = milestones.length > 0;
  const isArchived = hasMilestones && !!history.isArchived;
  const currentId = String(history.currentMilestoneId || '');
  const currentHref = String(history.currentHref || '');
  const activeMilestone = milestones.find(m => m.id === currentId) || null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatLabel(m) {
    const parts = [];
    if (m.date) parts.push(m.date);
    if (m.label) parts.push(isEn ? `"${m.label}"` : `「${m.label}」`);
    if (m.commit) parts.push(`(${m.commit})`);
    return parts.join(' ').trim() || m.id;
  }

  function showToast(msg) {
    const toast = document.getElementById('mn-save-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-show');
    clearTimeout(toast._histTimer);
    toast._histTimer = setTimeout(() => toast.classList.remove('is-show'), 2600);
  }

  function copyText(text) {
    if (typeof copyTextToClipboard === 'function') {
      return copyTextToClipboard(text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Promise.resolve(!!ok);
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  // 1. Archived-view top banner
  const masthead = document.querySelector('.doc-masthead');
  if (isArchived && masthead) {
    const banner = document.createElement('div');
    banner.className = 'hist-archive-banner';
    banner.setAttribute('role', 'status');
    const lbl = activeMilestone ? formatLabel(activeMilestone) : (docCtx.reviewFileName || '');
    const backLink = currentHref
      ? `<a class="hist-archive-back" href="${escHtml(currentHref)}">${isEn ? 'Back to latest review →' : '返回当前最新审校 →'}</a>`
      : '';
    banner.innerHTML =
      `<span class="hist-archive-text">${isEn ? 'Viewing archived milestone:' : '正在查阅历史定稿节点：'} <strong>${escHtml(lbl)}</strong></span>` +
      backLink;
    masthead.parentNode.insertBefore(banner, masthead);
  }

  // 2. Masthead 「历史版本 (N) ▾」 dropdown (always visible so users can discover & use version archive)
  const metaRow = document.querySelector('.doc-masthead-meta');
  if (metaRow) {
    const wrap = document.createElement('div');
    wrap.className = 'tb-layout-wrap hist-menu-wrap';
    wrap.id = 'hist-menu-wrap';

    const triggerLabel = isEn
      ? `History (${milestones.length}) ▾`
      : `历史版本 (${milestones.length}) ▾`;

    let menuBodyHtml = '';
    if (!hasMilestones) {
      menuBodyHtml =
        `<div class="hist-menu-head">${isEn ? 'Milestone archive' : '历史定稿与版本对照'}</div>` +
        `<div class="hist-empty-tip">${isEn
          ? 'No archived milestones yet. After finishing this review, choose "Finalize milestone" in the AI handoff panel—past snapshots and cross-version comparisons will appear here.'
          : '尚无已归档的阶段定稿。完成本轮审校后，在底部「确认本轮审校 · 复制给 AI」中选择「阶段定稿」模式，AI 会自动归档当前版本；之后即可在此切换查阅历史节点或做跨版本对比。'
        }</div>` +
        `<button type="button" class="hist-cross-btn hist-empty-cta" id="btn-hist-open-handoff">${isEn ? 'Open AI handoff →' : '查看「阶段定稿」交接入口 →'}</button>`;
    } else {
      const latestRowHtml = (isArchived && currentHref)
        ? `<a class="hist-item hist-item-latest" href="${escHtml(currentHref)}">
             <span class="hist-item-title">${isEn ? 'Latest working review' : '当前最新审校'}</span>
             <span class="hist-item-meta">${isEn ? 'Active' : '当前工作区'}</span>
           </a><div class="hist-menu-sep" aria-hidden="true"></div>`
        : '';

      const itemsHtml = milestones.map(m => {
        const isCur = isArchived && m.id === currentId;
        const metaParts = [];
        if (m.changedCount) metaParts.push(isEn ? `${m.changedCount} changed` : `${m.changedCount} 节改动`);
        if (m.noteCount) metaParts.push(isEn ? `${m.noteCount} notes` : `${m.noteCount} 条旁注`);
        return `<a class="hist-item${isCur ? ' is-current' : ''}" href="${escHtml(m.href)}">
          <span class="hist-item-title">${escHtml(formatLabel(m))}</span>
          <span class="hist-item-meta">${escHtml(metaParts.join(' · ') || (isEn ? 'Archived' : '已归档'))}</span>
        </a>`;
      }).join('');

      const optBaseHtml = milestones.map(m =>
        `<option value="${escHtml(m.id)}" data-commit="${escHtml(m.commit || '')}">${escHtml(formatLabel(m))}</option>`
      ).join('');
      const optTargetHtml = `<option value="__WORKTREE__" data-commit="WORKTREE">${isEn ? 'Current workspace' : '当前工作区'}</option>` + optBaseHtml;

      menuBodyHtml =
        `<div class="hist-menu-head">${isEn ? 'Archived milestones' : '已归档阶段定稿'}</div>` +
        `<div class="hist-menu-list">${latestRowHtml}${itemsHtml}</div>` +
        `<div class="hist-cross-box">` +
          `<div class="hist-cross-title">${isEn ? 'Compare any two milestones' : '跨版本对比'}</div>` +
          `<div class="hist-cross-row">` +
            `<select class="hist-cross-sel" id="hist-cross-old" aria-label="${isEn ? 'From milestone' : '起点版本'}">${optBaseHtml}</select>` +
            `<span class="hist-cross-arrow" aria-hidden="true">→</span>` +
            `<select class="hist-cross-sel" id="hist-cross-new" aria-label="${isEn ? 'To milestone' : '终点版本'}">${optTargetHtml}</select>` +
          `</div>` +
          `<button type="button" class="hist-cross-btn" id="btn-hist-cross-copy">${isEn ? 'Copy compare prompt for AI' : '复制跨版本对比指令'}</button>` +
        `</div>`;
    }

    const histIconSvg = '<svg class="hist-trigger-ico" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 1 0 1.4-3.7L2.5 5.7"/><path d="M2.5 2.8v2.9h2.9"/><path d="M8 4.8v3.4l2.3 1.4"/></svg>';
    wrap.innerHTML =
      `<button type="button" class="hist-trigger${hasMilestones ? '' : ' is-empty'}" id="btn-hist-toggle" aria-haspopup="menu" aria-expanded="false">${histIconSvg}<span>${escHtml(triggerLabel)}</span></button>` +
      `<div class="hist-menu" id="hist-menu" role="menu" aria-label="${isEn ? 'Milestone history' : '历史定稿版本'}">` +
        menuBodyHtml +
      `</div>`;

    metaRow.appendChild(wrap);

    const trigger = wrap.querySelector('#btn-hist-toggle');
    const setOpen = (open) => {
      wrap.classList.toggle('is-open', !!open);
      if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    if (trigger) {
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(!wrap.classList.contains('is-open'));
      });
    }
    const openHandoffBtn = wrap.querySelector('#btn-hist-open-handoff');
    if (openHandoffBtn) {
      openHandoffBtn.addEventListener('click', () => {
        setOpen(false);
        const handoffTrigger = document.getElementById('btn-ai-handoff');
        if (handoffTrigger) handoffTrigger.click();
      });
    }
    document.addEventListener('click', (e) => {
      if (wrap.classList.contains('is-open') && !e.target.closest('#hist-menu-wrap')) {
        setOpen(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && wrap.classList.contains('is-open')) setOpen(false);
    });

    const crossBtn = wrap.querySelector('#btn-hist-cross-copy');
    const oldSel = wrap.querySelector('#hist-cross-old');
    const newSel = wrap.querySelector('#hist-cross-new');
    if (crossBtn && oldSel && newSel) {
      crossBtn.addEventListener('click', () => {
        const oldOpt = oldSel.options[oldSel.selectedIndex];
        const newOpt = newSel.options[newSel.selectedIndex];
        const oldVal = oldSel.value;
        const newVal = newSel.value;
        if (oldVal === newVal) {
          showToast(isEn ? 'Choose two different milestones to compare.' : '起点与终点版本相同，请选择两个不同节点');
          return;
        }
        const oldCommit = (oldOpt && oldOpt.dataset.commit) || '';
        const newCommit = (newOpt && newOpt.dataset.commit) || '';
        const oldText = (oldOpt && oldOpt.textContent) || oldVal;
        const newText = (newOpt && newOpt.textContent) || newVal;
        const targetFile = docCtx.fileLabel || (isEn ? 'the document' : '当前文稿');
        const gitRangeHint = (oldCommit && newCommit) ? ` (--git-range ${oldCommit}..${newCommit})` : '';
        const prompt = isEn
          ? `Please use ai-doc-diff to generate a cross-milestone comparison for (${targetFile}) from ${oldText} to ${newText}${gitRangeHint}, with concise margin notes explaining the key differences.`
          : `请用 ai-doc-diff 为文稿（${targetFile}）生成一份跨版本审校对照页：对比起点 ${oldText} 到终点 ${newText}${gitRangeHint}，并整理主要改动的旁注说明。`;
        copyText(prompt).then((ok) => {
          if (ok) {
            const orig = crossBtn.textContent;
            crossBtn.textContent = isEn ? 'Copied ✓' : '已复制，可发给 AI ✓';
            setTimeout(() => { crossBtn.textContent = orig; }, 2200);
          }
        });
      });
    }
  }

  // 3. One-click selective rollback button on margin-note cards when viewing an archived milestone
  if (isArchived) {
    const notesById = new Map();
    try {
      const notesEl = document.getElementById('margin-notes-data');
      const rawNotes = notesEl ? JSON.parse(notesEl.textContent || '[]') : [];
      if (Array.isArray(rawNotes)) {
        rawNotes.forEach(n => {
          if (n && n.id) notesById.set(String(n.id), n);
        });
      }
    } catch (_) {}

    const resolveSectionTitle = (secId) => {
      if (!secId) return '';
      const secEl = document.getElementById(secId);
      const h2 = secEl ? secEl.querySelector('summary h2') : null;
      return h2 ? (h2.textContent || '').trim() : secId;
    };

    const injectRestoreButtons = (root) => {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('.mn-card[data-note-id], .mn-search-item[data-note-id]').forEach(card => {
        if (card.querySelector('.mn-restore-btn')) return;
        const actRow = card.querySelector('.mn-actions');
        if (!actRow) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mn-restore-btn';
        btn.textContent = isEn ? '↩ Restore this version' : '↩ 按此版本恢复';
        btn.title = isEn
          ? 'Copy an AI instruction to restore only this passage to this archived milestone'
          : '复制指令给 AI 助手，只把当前稿件中的这一处恢复到此历史版本';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const noteId = String(card.dataset.noteId || '');
          const note = notesById.get(noteId) || null;
          const title = (note && note.title)
            || (card.querySelector('.mn-title, .mn-search-item-title')?.textContent || '').trim();
          const sec = (note && note.section ? resolveSectionTitle(note.section) : '')
            || (card.querySelector('.mn-search-sec')?.textContent || '').trim();
          const action = (note && note.action) ? String(note.action).trim() : '';
          const reason = (note && note.reason)
            || (card.querySelector('.mn-search-reason')?.textContent || '').trim();
          const targetFile = docCtx.fileLabel || (isEn ? 'the document' : '当前文稿');
          const mLabel = activeMilestone ? formatLabel(activeMilestone) : (docCtx.reviewFileName || '');
          const prompt = isEn
            ? [
                `Please restore ONLY the following passage in (${targetFile}) back to its version at archived milestone ${mLabel}:`,
                sec ? `- Section: ${sec}` : '',
                title ? `- Item: ${title}` : '',
                action ? `- Recorded change: ${action}` : '',
                reason ? `- Context: ${reason}` : '',
                'Keep all other sections and accepted edits in the current draft untouched, then regenerate the diff review HTML.'
              ].filter(Boolean).join('\n')
            : [
                `请把文稿（${targetFile}）中的以下这一处，局部恢复到历史定稿节点 ${mLabel} 时的版本：`,
                sec ? `- 所在章节：${sec}` : '',
                title ? `- 对应条目：${title}` : '',
                action ? `- 当时改动：${action}` : '',
                reason ? `- 当时记录：${reason}` : '',
                '请保持当前工作区其他章节与已确认改动不变，恢复完成后重新生成审校网页发我核对。'
              ].filter(Boolean).join('\n');
          copyText(prompt).then((ok) => {
            if (ok) {
              showToast(isEn ? 'Restore prompt copied, paste to AI ✓' : '已复制局部恢复指令，可直接粘贴发给 AI ✓');
            }
          });
        });
        actRow.appendChild(btn);
      });
    };

    const listEl = document.getElementById('mn-search-list');
    if (listEl) {
      injectRestoreButtons(listEl);
      new MutationObserver(() => injectRestoreButtons(listEl)).observe(listEl, { childList: true, subtree: true });
    }
  }
})();
