/* === 10-ai-handoff.js: Focused AI handoff modal with focus trap & reliable clipboard feedback === */
(function initAiHandoffController() {
  const btnOpen = document.getElementById('btn-ai-handoff');
  const backdrop = document.getElementById('ai-handoff-backdrop');
  const modal = document.getElementById('ai-handoff-modal');
  const btnClose = document.getElementById('ai-handoff-close');
  const statusEl = document.getElementById('ai-handoff-status');
  const unsavedEl = document.getElementById('ai-handoff-unsaved');
  const saveNowBtn = document.getElementById('ai-handoff-save-btn');
  const reviseDescEl = document.getElementById('ai-handoff-revise-desc');
  const checkpointDescEl = document.getElementById('ai-handoff-checkpoint-desc');
  const promptReviseEl = document.getElementById('ai-prompt-revise');
  const promptCheckpointEl = document.getElementById('ai-prompt-checkpoint');
  const promptInitEl = document.getElementById('ai-prompt-init');
  const primaryWrap = document.getElementById('ai-handoff-primary');
  const moreDetails = document.getElementById('ai-handoff-more');
  const moreCardsWrap = document.getElementById('ai-handoff-more-cards');
  const cardRevise = document.getElementById('ai-handoff-card-revise');
  const cardCheckpoint = document.getElementById('ai-handoff-card-checkpoint');
  const initDetails = document.getElementById('ai-handoff-init-details');
  const initSummary = document.getElementById('ai-handoff-init-summary');
  const readyBanner = document.getElementById('ai-ready-banner');
  const readyCopyBtn = document.getElementById('ai-ready-copy-btn');
  const readyCloseBtn = document.getElementById('ai-ready-close');
  const copiedNoticeEl = document.getElementById('ai-handoff-copied-notice');
  if (!btnOpen || !backdrop) return;

  let docCtx = {};
  try {
    const raw = (document.getElementById('doc-context-data')?.textContent || '').trim();
    if (raw && !raw.startsWith('{{')) docCtx = JSON.parse(raw);
  } catch (_) {}

  let readyBannerDismissed = false;
  let lastFocusedEl = null;
  let prevBodyOverflow = '';

  if (initDetails && initSummary) {
    if (docCtx.isGitMode) {
      initDetails.open = false;
      initSummary.style.display = '';
      initSummary.textContent = '当前文稿已启用本地版本存档，通常无需重复开启（点击展开说明）';
    } else {
      initDetails.open = true;
      initSummary.style.display = 'none';
    }
  }

  function getReviewPathLabel() {
    return docCtx.reviewFilePath || docCtx.reviewFileName || '当前审阅 HTML 文件';
  }
  function getTargetFileLabel() {
    return docCtx.fileLabel || '当前文稿';
  }
  function getStats() {
    if (typeof window.__AI_DOC_DIFF_GET_REVIEW_STATS__ === 'function') {
      return window.__AI_DOC_DIFF_GET_REVIEW_STATS__();
    }
    return { total: 0, approved: 0, revise: 0, pending: 0, downloadCopy: false };
  }
  function hasUnsaved() {
    return typeof window.__AI_DOC_DIFF_HAS_UNSAVED__ === 'function' && !!window.__AI_DOC_DIFF_HAS_UNSAVED__();
  }

  function buildPrompts(stats) {
    const reviewPath = getReviewPathLabel();
    const targetFile = getTargetFileLabel();
    const reviseText = [
      '我已经在审阅页面中完成了本轮批注，请读取以下审阅文件并继续下一轮修改：',
      reviewPath,
      '',
      '请按以下要求处理：',
      '1. 读取这份审阅文件里我标记的「需修改」条目、批量修改意见与单条批注（使用 --read-review）；',
      '2. 已标记「接受」的段落保持锁定，不要回改；',
      '3. 本轮尚未全部审完，请保持原对比起点不变，将修改结果继续合并回这份累积审阅页面（保留已有审阅进度），切勿删除未审完的旧审阅文件。'
    ].join('\n');

    const checkpointText = [
      '我已在本审阅页中逐条审阅针对文稿（' + targetFile + '）的全部改动，并已全部点过「✓ 接受」（共 ' + stats.total + ' 项，已接受 ' + stats.approved + ' 项）。',
      '请帮我完成以下本地存档与基点推进操作：',
      '1. 将当前定稿的文稿在电脑本地保存为一个「阶段存档」（仅保存在本地，不要上传或推送到远程）；',
      '2. 将下一轮审阅的对比起点推进到这份新存档，这样下次修改时审阅页只显示新改的内容；',
      '3. 本份已全部审阅通过的旧审阅文件现可安全清理或归档；完成后告诉我存档已存好即可。'
    ].join('\n');

    const initText = [
      '请帮我检查当前文稿（' + targetFile + '）所在文件夹是否已经开启「本地版本存档」：',
      '1. 如果尚未开启，请在电脑本地帮我自动设置好版本存档，忽略临时审阅文件，并把修改前的原稿存为初始存档（全程仅保存在本地，不上传也不推送到任何远程）；',
      '2. 如果所在目录不适合开启常规版本库（例如云盘同步的单文件目录），请改用本地备份目录（.review-baselines/）帮我保存带时间戳的原稿副本。'
    ].join('\n');

    return { reviseText, checkpointText, initText };
  }

  function syncHandoffUI(forcedFocus) {
    const stats = getStats();
    const prompts = buildPrompts(stats);
    if (promptReviseEl) promptReviseEl.textContent = prompts.reviseText;
    if (promptCheckpointEl) promptCheckpointEl.textContent = prompts.checkpointText;
    if (promptInitEl) promptInitEl.textContent = prompts.initText;

    const allAccepted = stats.total > 0 && stats.approved === stats.total && stats.revise === 0;

    if (statusEl) {
      let extra = '';
      if (allAccepted) {
        extra = '<span class="ai-handoff-pending-note"> · 全部已通过，可推进对比起点并安全归档或清理本份旧审阅文件</span>';
      } else if (stats.total > 0) {
        extra = '<span class="ai-handoff-pending-note"> · 尚未全部通过，请保留原对比起点与本文件，暂不清理</span>';
      }
      if (stats.downloadCopy) {
        extra += '<span class="ai-handoff-pending-note"> · 上次通过下载另存副本，请向 AI 提供下载目录的新文件</span>';
      }
      statusEl.innerHTML = '当前审阅进度：<strong>已接受 ' + stats.approved + ' 项</strong> · <strong>需修改 ' + stats.revise + ' 项</strong> · 待定 ' + stats.pending + ' 项（共 ' + stats.total + ' 项）' + extra;
    }

    if (reviseDescEl) {
      if (stats.revise === 0 && stats.pending > 0) {
        reviseDescEl.textContent = '目前尚未标记「✎ 需修改」条目（仍有 ' + stats.pending + ' 项待定）。建议先审阅并标记意见，再复制本指令发给 AI 助手。';
      } else {
        reviseDescEl.textContent = '让 AI 助手读取你的全部「✎ 需修改」批注、保留已接受段落不动，并保持原对比起点继续合并更新。';
      }
    }

    if (checkpointDescEl) {
      if (!allAccepted && stats.total > 0) {
        const remain = stats.pending + stats.revise;
        checkpointDescEl.textContent = '当前仍有 ' + remain + ' 项未审阅或需修改，按审阅规范暂不建议推进对比起点或清理本文件；建议先全部点过「✓ 接受」后再阶段定稿。';
      } else {
        checkpointDescEl.textContent = '本轮改动已全部点过「✓ 接受」：让 AI 助手保存本地阶段存档、设为下一轮对比起点，并可安全归档或清理本份旧审阅文件。';
      }
    }

    if (unsavedEl) unsavedEl.style.display = hasUnsaved() ? 'flex' : 'none';
    const focusMode = forcedFocus || (allAccepted ? 'checkpoint' : 'revise');
    if (primaryWrap && moreCardsWrap && cardRevise && cardCheckpoint) {
      const primaryCard = focusMode === 'checkpoint' ? cardCheckpoint : cardRevise;
      const secondaryCard = focusMode === 'checkpoint' ? cardRevise : cardCheckpoint;
      if (primaryCard.parentElement !== primaryWrap) primaryWrap.appendChild(primaryCard);
      if (secondaryCard.parentElement !== moreCardsWrap) moreCardsWrap.appendChild(secondaryCard);
    }
    if (cardRevise) cardRevise.classList.toggle('is-rec', focusMode === 'revise');
    if (cardCheckpoint) cardCheckpoint.classList.toggle('is-rec', focusMode === 'checkpoint');
    if (readyBanner) readyBanner.classList.toggle('is-open', allAccepted && !readyBannerDismissed);
  }

  function markBtnCopied(btn, ok) {
    if (!btn) return;
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    btn.textContent = ok ? '✓ 已复制' : '复制失败';
    btn.classList.toggle('is-copied', !!ok);
    if (btn._copyTimer) clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove('is-copied');
    }, 1800);
  }

  function showCopiedNotice(msg) {
    if (!copiedNoticeEl) return;
    copiedNoticeEl.textContent = msg;
    copiedNoticeEl.style.display = 'block';
  }
  function clearCopiedNotice() {
    if (!copiedNoticeEl) return;
    copiedNoticeEl.textContent = '';
    copiedNoticeEl.style.display = 'none';
  }

  function getFocusableInModal() {
    if (!modal) return [];
    return Array.from(modal.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.offsetParent !== null);
  }

  function openModal(opts) {
    lastFocusedEl = document.activeElement;
    syncHandoffUI(opts && opts.focus);
    if (moreDetails) moreDetails.open = false;
    if (!(opts && opts.keepCopiedNotice)) clearCopiedNotice();
    backdrop.classList.add('is-open');
    prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = getFocusableInModal();
    if (focusables.length) focusables[0].focus();
    else if (btnClose) btnClose.focus();
  }

  function closeModal() {
    if (!backdrop.classList.contains('is-open')) return;
    backdrop.classList.remove('is-open');
    document.body.style.overflow = prevBodyOverflow;
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
    lastFocusedEl = null;
  }

  btnOpen.addEventListener('click', () => openModal());
  if (btnClose) btnClose.addEventListener('click', closeModal);
  if (saveNowBtn) {
    saveNowBtn.addEventListener('click', async () => {
      if (typeof window.__AI_DOC_DIFF_SAVE_NOW__ === 'function') {
        await window.__AI_DOC_DIFF_SAVE_NOW__();
      }
      syncHandoffUI();
    });
  }
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (!backdrop.classList.contains('is-open')) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = getFocusableInModal();
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  backdrop.querySelectorAll('.ai-handoff-copy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-copy-target');
      const el = targetId ? document.getElementById(targetId) : null;
      if (!el) return;
      copyTextToClipboard(el.textContent || '').then((ok) => {
        markBtnCopied(btn, ok);
        showCopiedNotice(ok ? '✓ 已复制到剪贴板，直接粘贴发给 AI 助手即可。' : '未能自动复制，请手动全选下方文本框复制。');
      });
    });
  });

  if (readyCopyBtn) {
    readyCopyBtn.addEventListener('click', () => {
      syncHandoffUI('checkpoint');
      const checkpointCopyBtn = cardCheckpoint ? cardCheckpoint.querySelector('.ai-handoff-copy-btn') : null;
      const txt = promptCheckpointEl ? (promptCheckpointEl.textContent || '') : '';
      copyTextToClipboard(txt).then((ok) => {
        markBtnCopied(readyCopyBtn, ok);
        markBtnCopied(checkpointCopyBtn, ok);
        showCopiedNotice(
          ok
            ? '✓ 存档指令已复制到剪贴板，直接粘贴发给 AI 助手即可（下方为已复制的完整内容）。'
            : '未能自动复制，请手动全选下方存档指令复制。'
        );
        openModal({ keepCopiedNotice: true, focus: 'checkpoint' });
      });
    });
  }
  if (readyCloseBtn) {
    readyCloseBtn.addEventListener('click', () => {
      readyBannerDismissed = true;
      if (readyBanner) readyBanner.classList.remove('is-open');
    });
  }

  window.__AI_DOC_DIFF_SYNC_HANDOFF__ = syncHandoffUI;
  syncHandoffUI();
})();
