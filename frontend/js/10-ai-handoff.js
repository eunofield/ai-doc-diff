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
    return { total: 0, approved: 0, revise: 0, rejected: 0, pending: 0, customNotes: 0, customEdits: 0, downloadCopy: false };
  }
  function getReviewExport() {
    if (typeof window.__AI_DOC_DIFF_GET_REVIEW_EXPORT__ === 'function') {
      return window.__AI_DOC_DIFF_GET_REVIEW_EXPORT__();
    }
    return { total: 0, approved: 0, revise: 0, rejected: 0, pending: 0, reviseItems: [], rejectedItems: [], approvedItems: [], pendingItems: [], customNotes: [] };
  }

  function formatReviseSummaryLines(exp) {
    const items = (exp && Array.isArray(exp.reviseItems)) ? exp.reviseItems : [];
    if (!items.length) return [];
    const lines = ['', '【本轮「需修改」清单（共 ' + items.length + ' 项）】'];
    const batchBuckets = new Map();
    const singles = [];
    items.forEach(it => {
      if (it.batchGroup) {
        if (!batchBuckets.has(it.batchGroup)) batchBuckets.set(it.batchGroup, []);
        batchBuckets.get(it.batchGroup).push(it);
      } else {
        singles.push(it);
      }
    });
    batchBuckets.forEach(grp => {
      if (grp.length >= 2 && grp[0].comment && grp.every(x => x.comment === grp[0].comment)) {
        const label = grp[0].scopeLabel ? ('「' + grp[0].scopeLabel + '」整组') : ('批量 ' + grp.length + ' 项');
        const refs = grp.map(x => {
          const idTag = (x.key && !String(x.key).startsWith('rule-') && !/-g\d+$/.test(String(x.key))) ? (' [ID: ' + x.key + ']') : '';
          return '#' + x.num + ' ' + x.title + idTag;
        }).join('；');
        lines.push('- [' + label + '] ' + grp[0].comment);
        lines.push('  涉及条目：' + refs);
      } else {
        grp.forEach(x => singles.push(x));
      }
    });
    singles.forEach(it => {
      const sec = it.secTitle ? ('（' + it.secTitle + '）') : '';
      const idTag = (it.key && !String(it.key).startsWith('rule-') && !/-g\d+$/.test(String(it.key))) ? (' [ID: ' + it.key + ']') : '';
      const commentPart = it.comment ? ('：' + it.comment.replace(/\n+/g, ' / ')) : '（已标需修改，暂未填写文字意见）';
      lines.push('- #' + it.num + ' ' + it.title + sec + idTag + commentPart);
    });
    return lines;
  }

  function formatRejectedSummaryLines(exp) {
    const items = (exp && Array.isArray(exp.rejectedItems)) ? exp.rejectedItems : [];
    if (!items.length) return [];
    const lines = ['', '【本轮「拒绝」清单（请撤销对应改动、恢复修改前原文，共 ' + items.length + ' 项）】'];
    items.forEach(it => {
      const sec = it.secTitle ? ('（' + it.secTitle + '）') : '';
      const idTag = (it.key && !String(it.key).startsWith('rule-') && !/-g\d+$/.test(String(it.key))) ? (' [ID: ' + it.key + ']') : '';
      const reasonPart = it.comment ? ('：' + it.comment.replace(/\n+/g, ' / ')) : '（请直接撤销此项改动，恢复修改前原文）';
      lines.push('- #' + it.num + ' ' + it.title + sec + idTag + reasonPart);
    });
    return lines;
  }

  function formatCustomNotesSummaryLines(exp) {
    const list = (exp && Array.isArray(exp.customNotes)) ? exp.customNotes : [];
    if (!list.length) return [];
    const deletes = list.filter(n => n && !n.isDeletedRef && n.isDeleteProposal);
    const edits = list.filter(n => n && !n.isDeletedRef && !n.isDeleteProposal && String(n.replacement || '').trim());
    const delRefs = list.filter(n => n && n.isDeletedRef);
    const comments = list.filter(n => n && !n.isDeletedRef && !n.isDeleteProposal && !String(n.replacement || '').trim());
    const lines = [];

    function fmtContext(it) {
      const pre = String(it.prefix || '').replace(/\s+/g, ' ').trim().slice(-14);
      const suf = String(it.suffix || '').replace(/\s+/g, ' ').trim().slice(0, 14);
      const qShort = String(it.quote || '').replace(/\n+/g, ' ');
      if (!pre && !suf) return '';
      return '  上下文定位：「' + (pre ? ('…' + pre) : '') + '【' + qShort + '】' + (suf ? (suf + '…') : '') + '」';
    }

    if (deletes.length) {
      lines.push('', '【人工考虑删除（请先评估风险再处理，共 ' + deletes.length + ' 处）】');
      deletes.forEach((it, idx) => {
        const sec = it.secTitle ? ('（' + it.secTitle + '）') : '';
        const idTag = it.id ? (' [ID: ' + it.id + ']') : '';
        const q = String(it.quote || '').replace(/\n+/g, ' ');
        const note = String(it.comment || '').trim().replace(/\n+/g, ' / ');
        lines.push('- [考虑删除 ' + (idx + 1) + ']' + sec + idTag + ' 拟删除原文：「' + q + '」' + (note ? ('（考量：' + note + '）') : ''));
        const ctxLine = fmtContext(it);
        if (ctxLine) lines.push(ctxLine);
      });
    }
    if (edits.length) {
      lines.push('', '【人工考虑改写（请先评估上下文一致性再处理，共 ' + edits.length + ' 处）】');
      edits.forEach((it, idx) => {
        const sec = it.secTitle ? ('（' + it.secTitle + '）') : '';
        const idTag = it.id ? (' [ID: ' + it.id + ']') : '';
        const q = String(it.quote || '');
        const rep = String(it.replacement || '');
        const note = String(it.comment || '').trim().replace(/\n+/g, ' / ');
        const isMultiline = q.includes('\n') || rep.includes('\n');
        if (isMultiline) {
          lines.push('- [考虑改写 ' + (idx + 1) + ']' + sec + idTag + (note ? ('（考量：' + note + '）') : ''));
          lines.push('  原文：<<<\n' + q + '\n  >>>');
          lines.push('  考虑改写为（保留换行）：<<<\n' + rep + '\n  >>>');
        } else {
          lines.push('- [考虑改写 ' + (idx + 1) + ']' + sec + idTag + ' 原文：「' + q + '」 → 考虑改写为：「' + rep + '」' + (note ? ('（考量：' + note + '）') : ''));
        }
        const ctxLine = fmtContext(it);
        if (ctxLine) lines.push(ctxLine);
      });
    }
    if (comments.length) {
      lines.push('', '【人工划词批注（共 ' + comments.length + ' 处）】');
      comments.forEach((it, idx) => {
        const sec = it.secTitle ? ('（' + it.secTitle + '）') : '';
        const idTag = it.id ? (' [ID: ' + it.id + ']') : '';
        const q = String(it.quote || '').replace(/\n+/g, ' ');
        const note = String(it.comment || '').trim().replace(/\n+/g, ' / ');
        lines.push('- [人工批注 ' + (idx + 1) + ']' + sec + idTag + ' 选中原文：「' + q + '」 → 意见：' + note);
        const ctxLine = fmtContext(it);
        if (ctxLine) lines.push(ctxLine);
      });
    }
    if (delRefs.length) {
      lines.push('', '【人工引用已删旧文（请对照修改前原稿评估处理，共 ' + delRefs.length + ' 处）】');
      delRefs.forEach((it, idx) => {
        const sec = it.secTitle ? ('（' + it.secTitle + '）') : '';
        const idTag = it.id ? (' [ID: ' + it.id + ']') : '';
        const q = String(it.quote || '').replace(/\n+/g, ' ');
        const rep = String(it.replacement || '').trim();
        const note = String(it.comment || '').trim().replace(/\n+/g, ' / ');
        lines.push('- [旧文参考 ' + (idx + 1) + ']' + sec + idTag + ' 已删旧文：「' + q + '」' + (rep ? (' → 考虑恢复/改写为：「' + rep + '」') : '') + (note ? ('（意见：' + note + '）') : ''));
      });
    }
    return lines;
  }

  function formatApprovedSummaryLines(exp) {
    const items = (exp && Array.isArray(exp.approvedItems)) ? exp.approvedItems : [];
    if (!items.length) return [];
    const refs = items.map(it => {
      const idTag = (it.key && !String(it.key).startsWith('rule-') && !/-g\d+$/.test(String(it.key))) ? (' [ID: ' + it.key + ']') : '';
      return '#' + it.num + ' ' + it.title + idTag;
    });
    return ['', '【已「接受」锁定清单（请勿回改，共 ' + items.length + ' 项）】', '- ' + refs.join('；')];
  }

  function buildPrompts(stats) {
    const reviewPath = getReviewPathLabel();
    const targetFile = getTargetFileLabel();
    const exp = getReviewExport();
    const customCount = Number(stats.customNotes || 0);
    const customEdits = Number(stats.customEdits || 0);
    const customPart = customCount > 0
      ? (' · 人工批注与待定修改 ' + customCount + ' 项' + (customEdits > 0 ? ('（含 ' + customEdits + ' 处考虑改写/删除）') : ''))
      : '';
    const rejectedCount = Number(stats.rejected || 0);
    const rejectedPart = rejectedCount > 0 ? (' · 已拒绝 ' + rejectedCount + ' 项') : '';
    const progressLine = '审阅进度：已接受 ' + stats.approved + ' 项 · 需修改 ' + stats.revise + ' 项' + rejectedPart + ' · 未审 ' + stats.pending + ' 项（共 ' + stats.total + ' 项）' + customPart;
    const reviseLines = formatReviseSummaryLines(exp);
    const rejectedLines = formatRejectedSummaryLines(exp);
    const customLines = formatCustomNotesSummaryLines(exp);
    const approvedLines = formatApprovedSummaryLines(exp);
    const reqLines = [
      '请按以下要求处理：',
      rejectedCount > 0
        ? '1. 按上面列出的「需修改」条目逐项修改文稿，并对「拒绝」条目直接撤销改动、恢复修改前原文（以上清单已包含全部最新批注，无需再等待我另存 HTML 文件）；'
        : '1. 按上面列出的「需修改」条目与修改意见逐项修改文稿（以上清单已包含全部最新批注，无需再等待我另存 HTML 文件）；',
    ];
    if (customCount > 0) {
      reqLines.push('2. 对于所有「人工考虑删除」「人工考虑改写」「人工划词批注」与「人工引用已删旧文」，请先以参谋视角核对「上下文定位」并评估逻辑连贯性、术语口径、前后呼应及公式/标记语法边界：若无明显风险，再按我的考量落实并在下一轮旁注中写明评估结论供我最终确认，同时在重生成时传入 --clear-custom-notes（或按 [ID: ...] 传 --resolve-custom-note）清理已落实条目；若发现潜在风险（如误删后文依赖的前提、破坏论证连贯或破坏语法结构），请勿盲目删除或硬改，保留原句并在旁注中明确预警风险与给出替代方案待我裁定；');
      reqLines.push('3. 上方「已接受锁定清单」对应的段落保持锁定，不要回改；');
      reqLines.push('4. 本轮尚未全部审完，请保持原对比起点不变，同步更新旁注文件并用 --strict 与 --prev-review 将修改结果继续合并回这份累积审阅页面（保留已有审阅进度），切勿删除未审完的旧审阅文件。');
    } else {
      reqLines.push('2. 上方「已接受锁定清单」对应的段落保持锁定，不要回改；');
      reqLines.push('3. 本轮尚未全部审完，请保持原对比起点不变，同步更新旁注文件并用 --strict 与 --prev-review 将修改结果继续合并回这份累积审阅页面（保留已有审阅进度），切勿删除未审完的旧审阅文件。');
    }
    const reviseText = [
      '我已经在审阅页面中完成了本轮批注，请针对文稿（' + targetFile + '）继续下一轮修改：',
      progressLine,
      '审阅文件参考路径：' + reviewPath,
      ...reviseLines,
      ...rejectedLines,
      ...customLines,
      ...approvedLines,
      '',
      ...reqLines
    ].join('\n');

    const checkpointText = [
      '我已在本审阅页中逐条审阅针对文稿（' + targetFile + '）的全部改动，并已全部点过「✓ 接受」（共 ' + stats.total + ' 项，已接受 ' + stats.approved + ' 项）。',
      '请帮我完成以下阶段定稿与历史归档操作：',
      '1. 根据本轮主要改动自动拟一个简短的阶段名称（4–8 字），直接运行 ai-doc-diff 的 `--checkpoint` 一键完成本轮阶段定稿：仅暂存本轮实际修改的文稿文件做本地存档（绝不整目录 git add -A、不推送远程；非 Git 目录则自动保存到 .review-baselines/），并同步把这份已审完的审校网页归档到历史目录（保留供日后回溯查阅与局部恢复，不要直接删除）；',
      '2. 将下一轮审阅的对比起点推进到这份新存档，这样下次修改时审阅页只显示新改的内容，并自动挂上「历史版本」入口。完成后告诉我阶段名称与存档已存好即可。'
    ].join('\n');

    const initText = [
      '请帮我用 ai-doc-diff 的 `--init-baseline` 检查并开启当前文稿（' + targetFile + '）所在文件夹的「本地版本存档」：',
      '1. 如果尚未开启，自动在电脑本地初始化版本存档、写入 .gitignore 忽略临时审阅文件，并把修改前的原稿存为初始存档（全程仅保存在本地，不上传也不推送到任何远程）；',
      '2. 如果所在环境或目录不适合开启常规版本库（例如无 Git 或云盘同步的单文件目录），请自动改用本地备份目录（.review-baselines/）保存带时间戳的原稿副本。'
    ].join('\n');

    return { reviseText, checkpointText, initText };
  }

  function syncHandoffUI(forcedFocus) {
    const stats = getStats();
    const prompts = buildPrompts(stats);
    if (promptReviseEl) promptReviseEl.textContent = prompts.reviseText;
    if (promptCheckpointEl) promptCheckpointEl.textContent = prompts.checkpointText;
    if (promptInitEl) promptInitEl.textContent = prompts.initText;

    const customCount = Number(stats.customNotes || 0);
    const rejectedCount = Number(stats.rejected || 0);
    const allAccepted = stats.total > 0 && stats.approved === stats.total && stats.revise === 0 && rejectedCount === 0 && customCount === 0;

    if (statusEl) {
      let extra = '';
      if (allAccepted) {
        extra = '<span class="ai-handoff-pending-note"> · 全部已通过，可将本轮定稿归档进「历史版本」并推进下一轮对比起点</span>';
      } else if (stats.total > 0 || customCount > 0) {
        extra = '<span class="ai-handoff-pending-note"> · 批注已自动保存在本机浏览器，下方指令已附带完整修改清单，直接复制即可</span>';
      }
      const rejectedHtml = rejectedCount > 0 ? (' · <strong>已拒绝 ' + rejectedCount + ' 项</strong>') : '';
      const customHtml = customCount > 0 ? (' · <strong>人工批注 ' + customCount + ' 项</strong>') : '';
      statusEl.innerHTML = '当前审阅进度：<strong>已接受 ' + stats.approved + ' 项</strong> · <strong>需修改 ' + stats.revise + ' 项</strong>' + rejectedHtml + ' · 未审 ' + stats.pending + ' 项（共 ' + stats.total + ' 项）' + customHtml + extra;
    }

    if (reviseDescEl) {
      if (stats.revise === 0 && rejectedCount === 0 && customCount === 0 && stats.pending > 0) {
        reviseDescEl.textContent = '目前尚未标记「✎ 需修改」条目（仍有 ' + stats.pending + ' 项未审）。建议先审阅并标记意见，再复制本指令发给 AI 助手。';
      } else if (customCount > 0) {
        reviseDescEl.textContent = '已自动附带你的「✎ 需修改」意见以及 ' + customCount + ' 处人工批注与待定修改（AI 将先评估风险再处理），直接复制发给 AI 助手即可，无需先导出文件。';
      } else {
        reviseDescEl.textContent = '已自动附带你的全部「✎ 需修改」清单与审阅进度，直接复制发给 AI 助手即可，无需先导出文件。';
      }
    }

    if (checkpointDescEl) {
      if (!allAccepted && (stats.total > 0 || customCount > 0)) {
        const remain = stats.pending + stats.revise + rejectedCount + customCount;
        checkpointDescEl.textContent = '当前仍有 ' + remain + ' 项未审、需修改、已拒绝或人工批注与待定修改，按审阅规范暂不建议推进对比起点；建议先全部处理并点过「✓ 接受」后再阶段定稿并归档。';
      } else {
        checkpointDescEl.textContent = '本轮改动已全部点过「✓ 接受」：让 AI 助手保存本地阶段存档、自动命名并归档本份审校网页进「历史版本」，同时推进下一轮对比起点。';
      }
    }

    if (unsavedEl) unsavedEl.style.display = 'none';
    const focusMode = forcedFocus || (allAccepted ? 'checkpoint' : 'revise');
    if (primaryWrap && moreCardsWrap && cardRevise && cardCheckpoint) {
      const primaryCard = focusMode === 'checkpoint' ? cardCheckpoint : cardRevise;
      const secondaryCard = focusMode === 'checkpoint' ? cardRevise : cardCheckpoint;
      if (primaryCard.parentElement !== primaryWrap) primaryWrap.appendChild(primaryCard);
      if (secondaryCard.parentElement !== moreCardsWrap) moreCardsWrap.appendChild(secondaryCard);
    }
    if (cardRevise) cardRevise.classList.toggle('is-rec', focusMode === 'revise');
    if (cardCheckpoint) cardCheckpoint.classList.toggle('is-rec', focusMode === 'checkpoint');
    const isArchivedView = !!(docCtx.history && docCtx.history.isArchived);
    if (readyBanner) readyBanner.classList.toggle('is-open', allAccepted && !readyBannerDismissed && !isArchivedView);

    // Dynamically reflect current review phase on the top toolbar button
    const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');
    const actionCount = Number(stats.revise || 0) + rejectedCount + customCount;
    const btnLbl = btnOpen.querySelector('.tb-lbl');
    const btnCnt = document.getElementById('btn-ai-handoff-cnt');
    if (isArchivedView) {
      btnOpen.setAttribute('data-handoff-state', 'idle');
      if (btnLbl) btnLbl.textContent = isEn ? 'AI Handoff' : 'AI 交接指令';
      if (btnCnt) { btnCnt.textContent = ''; btnCnt.hidden = true; }
      btnOpen.setAttribute('aria-label', isEn ? 'AI Handoff (read-only archive)' : 'AI 交接指令（历史归档只读视图）');
      btnOpen.setAttribute('data-tip', isEn ? 'AI Handoff: open prompts for your AI assistant' : 'AI 交接指令：随时可查看或复制与 AI 协作的指令');
    } else if (allAccepted) {
      btnOpen.setAttribute('data-handoff-state', 'checkpoint');
      const txt = isEn ? 'Archive Round' : '定稿并归档';
      if (btnLbl) btnLbl.textContent = txt;
      if (btnCnt) { btnCnt.textContent = ''; btnCnt.hidden = true; }
      btnOpen.setAttribute('aria-label', txt);
      btnOpen.setAttribute('data-tip', isEn
        ? 'All edits accepted: click to copy the checkpoint & archive prompt for your AI assistant'
        : '本轮已全部点过「✓ 接受」：点击复制「阶段定稿并归档」指令发给 AI 助手');
    } else if (actionCount > 0) {
      btnOpen.setAttribute('data-handoff-state', 'revise');
      const txt = isEn ? 'Send Edits' : '发给 AI 修改';
      if (btnLbl) btnLbl.textContent = txt;
      if (btnCnt) { btnCnt.textContent = String(actionCount); btnCnt.hidden = false; }
      btnOpen.setAttribute('aria-label', isEn ? `${txt} (${actionCount})` : `${txt}（${actionCount} 项）`);
      btnOpen.setAttribute('data-tip', isEn
        ? `${actionCount} item(s) marked for AI revision: click to copy the ready-to-send prompt`
        : `已有 ${actionCount} 项待 AI 处理（需修改 / 拒绝 / 人工批注）：点击一键复制交接指令`);
    } else {
      btnOpen.setAttribute('data-handoff-state', 'idle');
      const txt = isEn ? 'AI Handoff' : 'AI 交接指令';
      if (btnLbl) btnLbl.textContent = txt;
      if (btnCnt) { btnCnt.textContent = ''; btnCnt.hidden = true; }
      btnOpen.setAttribute('aria-label', txt);
      btnOpen.setAttribute('data-tip', isEn
        ? 'AI Handoff: prompts update automatically as you review; click anytime to view'
        : 'AI 交接指令：随审阅进度自动切换提示词（尚未标记修改意见，点击可随时查看）');
    }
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
