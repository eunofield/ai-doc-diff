/* === 05-annotator.js: Paragraph/diff classification, inline mark binding & clean annotation === */
  function classifyParagraph(secId, paraText, diffText, curatedForSec, usedCuratedIds, editCtx) {
    const delCtx = (editCtx && editCtx.delCtx) ? editCtx.delCtx : diffText;
    const insCtx = (editCtx && editCtx.insCtx) ? editCtx.insCtx : diffText;
    const winCtx = (editCtx && editCtx.window) ? editCtx.window : diffText;
    const oldText = (editCtx && editCtx.oldText) ? editCtx.oldText : '';
    const newText = (editCtx && editCtx.newText) ? editCtx.newText : '';
    for (const cn of curatedForSec) {
      const anchors = Array.isArray(cn.anchors) ? cn.anchors : (cn.anchor ? [cn.anchor] : []);
      const diffAnchors = Array.isArray(cn.diffAnchors) ? cn.diffAnchors : [];
      const hitPara = anchors.length
        ? anchors.some(a => a && (paraText.indexOf(a) !== -1 || newText.indexOf(a) !== -1 || oldText.indexOf(a) !== -1))
        : true;
      const hitDiff = diffAnchors.length ? diffAnchors.some(a => a && (diffText.indexOf(a) !== -1 || winCtx.indexOf(a) !== -1)) : true;
      if ((anchors.length || diffAnchors.length) && hitPara && hitDiff) {
        usedCuratedIds.add(cn.id);
        return {
          ruleId: cn.id,
          round: cn.round || '专项修改',
          title: cn.title,
          action: cn.action,
          destination: cn.destination,
          reason: cn.reason,
          provenance: cn.provenance || '',
          jumpToNote: cn.jumpToNote || '',
          jumpToNotes: Array.isArray(cn.jumpToNotes) ? cn.jumpToNotes : [],
          jumpTo: cn.jumpTo || '',
          thread: cn.thread || '',
          threadLabel: cn.threadLabel || '',
          threadSummary: cn.threadSummary || ''
        };
      }
    }
    for (const r of REUSABLE_RULES) {
      const strictPats = Array.isArray(r.strictDiffPatterns) ? r.strictDiffPatterns : [];
      const delPats = Array.isArray(r.delPatterns) ? r.delPatterns : [];
      const insPats = Array.isArray(r.insPatterns) ? r.insPatterns : [];
      const pats = Array.isArray(r.patterns) ? r.patterns : [];
      if (strictPats.length) {
        if (strictPats.some(p => diffText.indexOf(p) !== -1)) return r;
      } else if (delPats.length || insPats.length) {
        const okDel = !delPats.length || delPats.some(p => delCtx.indexOf(p) !== -1);
        const okIns = !insPats.length || insPats.some(p => insCtx.indexOf(p) !== -1);
        if (okDel && okIns) return r;
      } else if (pats.length) {
        if (pats.some(p => winCtx.indexOf(p) !== -1)) return r;
      }
    }
    return REUSABLE_RULES[REUSABLE_RULES.length - 1];
  }

  function classifyBlockAll(secId, paraText, diffText, curatedForSec, usedCuratedIds, editCtx) {
    const winCtx = (editCtx && editCtx.window) ? editCtx.window : diffText;
    const oldText = (editCtx && editCtx.oldText) ? editCtx.oldText : '';
    const newText = (editCtx && editCtx.newText) ? editCtx.newText : '';
    const matched = [];
    for (const cn of curatedForSec) {
      const anchors = Array.isArray(cn.anchors) ? cn.anchors : (cn.anchor ? [cn.anchor] : []);
      const diffAnchors = Array.isArray(cn.diffAnchors) ? cn.diffAnchors : [];
      const hitPara = anchors.length
        ? anchors.some(a => a && (paraText.indexOf(a) !== -1 || newText.indexOf(a) !== -1 || oldText.indexOf(a) !== -1))
        : true;
      const hitDiff = diffAnchors.length ? diffAnchors.some(a => a && (diffText.indexOf(a) !== -1 || winCtx.indexOf(a) !== -1)) : true;
      if ((anchors.length || diffAnchors.length) && hitPara && hitDiff) {
        usedCuratedIds.add(cn.id);
        matched.push({
          ruleId: cn.id,
          round: cn.round || '专项修改',
          title: cn.title,
          action: cn.action,
          destination: cn.destination || '保留原位',
          reason: cn.reason,
          provenance: cn.provenance || '',
          jumpToNote: cn.jumpToNote || '',
          jumpToNotes: Array.isArray(cn.jumpToNotes) ? cn.jumpToNotes : [],
          jumpTo: cn.jumpTo || '',
          thread: cn.thread || '',
          threadLabel: cn.threadLabel || '',
          threadSummary: cn.threadSummary || '',
          spanAnchors: Array.isArray(cn.spanAnchors) ? cn.spanAnchors : diffAnchors,
          overrideCommit: cn.commit || '',
          overrideTs: cn.ts || '',
          overrideShortTs: cn.shortTs || '',
          overrideEpoch: cn.epoch ? Number(cn.epoch) : 0
        });
      }
    }
    if (matched.length) return matched;
    return [classifyParagraph(secId, paraText, diffText, curatedForSec, usedCuratedIds, editCtx)];
  }

  function splitIntoParagraphGroups(bodyEl) {
    const groups = [];
    let cur = [];
    const nodes = Array.from(bodyEl.childNodes);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.nodeName === 'BR' && nodes[i + 1] && nodes[i + 1].nodeName === 'BR') {
        if (cur.length) groups.push({ type: 'para', nodes: cur });
        groups.push({ type: 'sep', nodes: [n, nodes[i + 1]] });
        cur = [];
        i++;
      } else {
        cur.push(n);
      }
    }
    if (cur.length) groups.push({ type: 'para', nodes: cur });
    return groups;
  }

  function hasChanges(nodes) {
    for (const n of nodes) {
      if (n.nodeType === 1) {
        if (n.tagName === 'DEL' || n.tagName === 'INS') return true;
        if (n.querySelector && n.querySelector('del, ins')) return true;
      }
    }
    return false;
  }

  function getAdjacentEditText(el, dir, skipTag, maxChars) {
    let out = '';
    let cur = dir < 0 ? el.previousSibling : el.nextSibling;
    while (cur && out.length < maxChars) {
      if (cur.nodeType === 1 && cur.tagName === skipTag) {
        cur = dir < 0 ? cur.previousSibling : cur.nextSibling;
        continue;
      }
      const txt = (cur.textContent || '').replace(/\s+/g, ' ');
      if (txt) {
        out = dir < 0 ? (txt + out) : (out + txt);
      }
      cur = dir < 0 ? cur.previousSibling : cur.nextSibling;
    }
    return dir < 0 ? out.slice(-maxChars) : out.slice(0, maxChars);
  }

  function collectTextWithoutTag(node, skipTag) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    if (node.tagName === skipTag) return '';
    let out = '';
    for (let c = node.firstChild; c; c = c.nextSibling) {
      out += collectTextWithoutTag(c, skipTag);
    }
    return out;
  }

  function extractTexts(nodes) {
    let full = '';
    let oldText = '';
    let newText = '';
    let diff = '';
    const delSegs = [];
    const insSegs = [];
    const recordEl = (el) => {
      const t = (el.textContent || '');
      if (!t) return;
      diff += ' ' + t;
      if (el.tagName === 'DEL') {
        delSegs.push(getAdjacentEditText(el, -1, 'INS', 4) + t + getAdjacentEditText(el, 1, 'INS', 4));
      } else if (el.tagName === 'INS') {
        insSegs.push(getAdjacentEditText(el, -1, 'DEL', 4) + t + getAdjacentEditText(el, 1, 'DEL', 4));
      }
    };
    for (const n of nodes) {
      full += n.textContent || '';
      oldText += collectTextWithoutTag(n, 'INS');
      newText += collectTextWithoutTag(n, 'DEL');
      if (n.nodeType === 1) {
        if (n.tagName === 'DEL' || n.tagName === 'INS') {
          recordEl(n);
        } else if (n.querySelectorAll) {
          n.querySelectorAll('del, ins').forEach(recordEl);
        }
      }
    }
    const delCtx = delSegs.join(' ');
    const insCtx = insSegs.join(' ');
    return { full, oldText, newText, diff, editCtx: { delCtx, insCtx, window: delCtx + ' ' + insCtx, oldText, newText } };
  }

  function extractDiffSnippet(nodes) {
    const dels = [];
    const ins = [];
    const collect = (el) => {
      if (!el || el.nodeType !== 1) return;
      if (el.tagName === 'DEL') {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) dels.push(t);
        return;
      }
      if (el.tagName === 'INS') {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) ins.push(t);
        return;
      }
      if (el.querySelectorAll) {
        el.querySelectorAll('del').forEach(d => {
          const t = (d.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) dels.push(t);
        });
        el.querySelectorAll('ins').forEach(i => {
          const t = (i.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) ins.push(t);
        });
      }
    };
    nodes.forEach(collect);
    const trimTxt = (arr, limit) => {
      const joined = arr.join(' / ');
      return joined.length > limit ? joined.slice(0, limit) + '…' : joined;
    };
    return { delText: trimTxt(dels, 42), insText: trimTxt(ins, 48) };
  }

  function renderSnippetHtml(inst) {
    if (!inst.delText && !inst.insText) return '';
    const parts = [];
    if (inst.delText) parts.push(`<span class="mn-snip-del">-${escapeHtml(inst.delText)}</span>`);
    if (inst.insText) parts.push(`<span class="mn-snip-ins">+${escapeHtml(inst.insText)}</span>`);
    return `<div class="mn-snippet">${parts.join(' ')}</div>`;
  }

  function renderTimestampBadge(inst) {
    if (!inst.shortTs && !inst.ts) return '';
    const isWt = inst.commit === 'WORKTREE';
    const tip = [inst.ts, inst.commit && inst.commit !== 'WORKTREE' ? `已存档版本（${inst.commit}）` : '最新未存档草稿', inst.commitMsg].filter(Boolean).join(' · ');
    return `<span class="mn-ts${isWt ? ' mn-ts-worktree' : ''}" title="${escapeHtml(tip)}">🕒 ${escapeHtml(inst.shortTs || inst.ts)}</span>`;
  }

  function bindInlineMarkElement(el, inst) {
    el.classList.add('mn-inline-mark');
    el.dataset.noteId = inst.id;
    el.dataset.color = String(inst.colorIdx);
    el.title = `旁注 ${inst.num}（${inst.round}）：${inst.title}`;
    if (el.dataset.mnBound === '1') return;
    el.dataset.mnBound = '1';
    el.addEventListener('mouseenter', () => highlightPair(el.dataset.noteId, false, el));
    el.addEventListener('mouseleave', () => restorePinnedOrClear());
    el.addEventListener('click', (e) => {
      if (window.getSelection && window.getSelection().toString().trim()) return;
      e.stopPropagation();
      const nid = el.dataset.noteId;
      const railShown = railVisible;
      if (railShown) {
        pinNote(nid, false, el);
        scrollRightCardIntoView(nid, { focusModule: true });
        const gl = window.__AI_DOC_DIFF_GUIDE_LINES__;
        if (gl) {
          const scope = el.closest('.mn-scope[data-note-ids]');
          const ids = scope && scope.dataset.noteIds
            ? scope.dataset.noteIds.split(',').map(s => s.trim()).filter(Boolean)
            : [nid];
          if (ids.length >= 2) {
            gl.showForBody(scope || el, ids);
          } else {
            gl.showForNote(nid);
          }
        }
      } else {
        openFloatPopFor(nid, el);
      }
    });
  }

  // Fix reverse substring stealing: never overwrite an already-bound short token (< 4 chars)
  function tagInlineSpans(rows, inst, spanAnchors) {
    if (!spanAnchors || !spanAnchors.length) return;
    rows.forEach(row => {
      row.querySelectorAll('ins, del').forEach(el => {
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt) return;
        const alreadyBound = el.dataset.mnBound === '1';
        const exactHit = spanAnchors.some(a => a && txt.indexOf(a) !== -1);
        const reverseHit = !alreadyBound && txt.length >= 4 && spanAnchors.some(a => a && a.indexOf(txt) !== -1);
        if (exactHit || reverseHit) {
          bindInlineMarkElement(el, inst);
        }
      });
    });
  }

  function wrapScopeRun(runInsts, rows) {
    const firstRow = rows[0];
    if (!firstRow || !firstRow.parentNode || !runInsts.length) return;
    const primary = runInsts[0].inst;
    const scope = document.createElement('div');
    scope.className = 'mn-scope mn-scope-split' + (runInsts.length > 1 ? ' mn-scope-multi' : '');
    scope.dataset.noteId = primary.id;
    scope.dataset.noteIds = runInsts.map(x => x.inst.id).join(',');
    scope.dataset.color = String(primary.colorIdx);

    const bar = document.createElement('div');
    bar.className = 'mn-split-scope-bar' + (runInsts.length > 1 ? ' mn-multi-bar' : '');
    runInsts.forEach(({ inst, spanAnchors }) => {
      const chip = document.createElement('span');
      chip.className = 'mn-scope-chip';
      chip.dataset.color = String(inst.colorIdx);
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'mn-pin';
      pin.dataset.noteId = inst.id;
      pin.dataset.color = String(inst.colorIdx);
      pin.title = `旁注 ${inst.num}：${inst.title}${inst.ts ? '（' + inst.ts + '）' : ''}`;
      pin.textContent = String(inst.num);
      const titleSpan = document.createElement('span');
      titleSpan.className = 'mn-split-scope-title';
      titleSpan.textContent = inst.title;
      chip.appendChild(pin);
      chip.appendChild(titleSpan);
      if (inst.shortTs) {
        const tsSpan = document.createElement('span');
        tsSpan.className = 'mn-ts' + (inst.commit === 'WORKTREE' ? ' mn-ts-worktree' : '');
        tsSpan.textContent = '🕒 ' + inst.shortTs;
        chip.appendChild(tsSpan);
      }
      bar.appendChild(chip);
      tagInlineSpans(rows, inst, spanAnchors);
    });

    const allIdsCsv = runInsts.map(x => x.inst.id).join(',');
    rows.forEach(row => {
      row.querySelectorAll('ins, del, .sp-del, .sp-ins').forEach(el => {
        if (!el.dataset.noteId) bindInlineMarkElement(el, primary);
      });
      row.querySelectorAll('.mp-math-ins, .mp-math-del').forEach(el => {
        if (!el.dataset.color) {
          el.dataset.noteId = primary.id;
          el.dataset.noteIds = allIdsCsv;
          el.dataset.color = String(primary.colorIdx);
        }
      });
    });

    firstRow.parentNode.insertBefore(scope, firstRow);
    scope.appendChild(bar);
    rows.forEach(r => scope.appendChild(r));
  }

  function annotatePreviewPrimary(containerEl, secId, secTitle, curatedForSec) {
    if (!containerEl) return [];
    const isDiffBlock = el => el && el.matches && el.matches('.mp-block') && !el.classList.contains('mp-block-move-exact');
    const blocks = Array.from(containerEl.children).filter(isDiffBlock);
    if (!blocks.length) return [];

    const usedCurated = new Set();
    const runs = [];
    Array.from(containerEl.children).forEach(child => {
      if (!isDiffBlock(child)) {
        if (runs.length) runs[runs.length - 1].open = false;
        return;
      }
      const { full, diff, editCtx } = extractTexts([child]);
      const rules = classifyBlockAll(secId, full, diff, curatedForSec, usedCurated, editCtx);
      const bCommit = child.dataset.commit || '';
      const bEpoch = Number(child.dataset.epoch || 0) || 0;
      const prev = runs.length ? runs[runs.length - 1] : null;
      const canMerge = rules.length === 1 && prev && prev.open && prev.rules.length === 1 && prev.rules[0].ruleId === rules[0].ruleId && prev.commit === bCommit;
      if (canMerge) {
        prev.rows.push(child);
        if (bEpoch > prev.epoch) {
          prev.epoch = bEpoch;
          prev.ts = child.dataset.ts || prev.ts;
          prev.shortTs = child.dataset.shortTs || prev.shortTs;
        }
      } else {
        if (prev) prev.open = false;
        runs.push({
          rules,
          rows: [child],
          open: rules.length === 1,
          commit: bCommit,
          commitMsg: child.dataset.commitMsg || '',
          blockRound: child.dataset.round || '',
          ts: child.dataset.ts || '',
          shortTs: child.dataset.shortTs || '',
          epoch: bEpoch
        });
      }
    });

    const created = [];
    const curatedInstByRule = new Map();
    let noteSeq = 0;
    runs.forEach(run => {
      const { full, diff } = extractTexts(run.rows);
      const snip = extractDiffSnippet(run.rows);
      const isPureDel = run.rows.length > 0 && run.rows.every(r => r.classList && r.classList.contains('mp-block-del'));
      const isPureIns = run.rows.length > 0 && run.rows.every(r => r.classList && r.classList.contains('mp-block-ins'));
      const changeKind = isPureDel ? 'del' : (isPureIns ? 'ins' : 'mod');
      const runInsts = [];

      run.rules.forEach(rule => {
        const isGeneric = rule.ruleId === 'rule-general-edit';
        const isRule = String(rule.ruleId || '').startsWith('rule-');
        if (!isRule && curatedInstByRule.has(rule.ruleId)) {
          const existing = curatedInstByRule.get(rule.ruleId);
          runInsts.push({ inst: existing, spanAnchors: rule.spanAnchors || [] });
          return;
        }
        noteSeq += 1;
        const effCommit = rule.overrideCommit || run.commit || '';
        const effTs = rule.overrideTs || run.ts || '';
        const effShortTs = rule.overrideShortTs || run.shortTs || '';
        const effEpoch = rule.overrideEpoch || run.epoch || 0;
        const displayRound = isGeneric && run.blockRound ? run.blockRound : rule.round;
        const inst = {
          id: `${secId}-g${noteSeq}`,
          section: secId,
          secTitle,
          docOrder: ++globalOrderSeq,
          num: noteSeq,
          colorIdx: (noteSeq - 1) % 6,
          ruleId: rule.ruleId,
          changeKind,
          round: displayRound,
          blockRound: effCommit === 'WORKTREE' ? '当前草稿（尚未提交）' : (run.blockRound || displayRound || (effCommit ? `历史存档 #${effCommit.slice(0, 7)}` : '本轮修订')),
          commit: effCommit,
          commitMsg: run.commitMsg || '',
          ts: effTs,
          shortTs: effShortTs,
          epoch: effEpoch,
          title: rule.title,
          action: rule.action,
          destination: rule.destination,
          reason: rule.reason,
          provenance: rule.provenance || '',
          jumpToNote: rule.jumpToNote || '',
          jumpToNotes: Array.isArray(rule.jumpToNotes) ? rule.jumpToNotes : [],
          jumpTo: rule.jumpTo || '',
          thread: rule.thread || '',
          threadLabel: rule.threadLabel || '',
          threadSummary: rule.threadSummary || '',
          delText: snip.delText,
          insText: snip.insText,
          searchText: [secTitle, displayRound, run.blockRound, effCommit, effTs, rule.title, rule.reason, diff, full.slice(0, 240)].join(' ').toLowerCase()
        };
        created.push(inst);
        INSTANCE_BY_ID.set(String(inst.id), inst);
        if (!isRule) curatedInstByRule.set(rule.ruleId, inst);
        runInsts.push({ inst, spanAnchors: rule.spanAnchors || [] });
      });
      wrapScopeRun(runInsts, run.rows);
    });
    return created;
  }

  function annotateBody(bodyEl, secId, secTitle, curatedForSec, existingInstances) {
    const groups = splitIntoParagraphGroups(bodyEl);
    const usedCurated = new Set();
    const runs = [];

    for (const g of groups) {
      if (g.type !== 'para') {
        if (runs.length && runs[runs.length - 1].open) {
          runs[runs.length - 1].pendingSep = g.nodes;
        }
        continue;
      }
      if (!hasChanges(g.nodes)) {
        if (runs.length) runs[runs.length - 1].open = false;
        continue;
      }
      const { full, diff, editCtx } = extractTexts(g.nodes);
      const rule = classifyParagraph(secId, full, diff, curatedForSec, usedCurated, editCtx);
      const prev = runs.length ? runs[runs.length - 1] : null;
      if (prev && prev.open && prev.rule.ruleId === rule.ruleId) {
        if (prev.pendingSep) {
          prev.nodeList.push(...prev.pendingSep);
          prev.pendingSep = null;
        }
        prev.nodeList.push(...g.nodes);
      } else {
        if (prev) prev.open = false;
        runs.push({ rule, nodeList: [...g.nodes], open: true, pendingSep: null });
      }
    }

    const created = [];
    runs.forEach((run, idx) => {
      let inst = null;
      if (existingInstances && existingInstances.length) {
        inst = existingInstances.find(x => x.ruleId === run.rule.ruleId)
          || existingInstances[Math.min(idx, existingInstances.length - 1)];
      } else {
        const { full, diff } = extractTexts(run.nodeList);
        const snip = extractDiffSnippet(run.nodeList);
        inst = {
          id: `${secId}-g${idx + 1}`,
          section: secId,
          secTitle,
          docOrder: ++globalOrderSeq,
          num: idx + 1,
          colorIdx: idx % 6,
          ruleId: run.rule.ruleId,
          round: run.rule.round,
          blockRound: run.rule.round,
          commit: '',
          commitMsg: '',
          ts: '',
          shortTs: '',
          epoch: 0,
          title: run.rule.title,
          action: run.rule.action,
          destination: run.rule.destination,
          reason: run.rule.reason,
          jumpTo: run.rule.jumpTo || '',
          delText: snip.delText,
          insText: snip.insText,
          searchText: [secTitle, run.rule.round, run.rule.title, run.rule.action, run.rule.reason, snip.delText, snip.insText, diff, full.slice(0, 240)].join(' ').toLowerCase()
        };
        INSTANCE_BY_ID.set(String(inst.id), inst);
      }
      created.push(inst);

      const firstNode = run.nodeList[0];
      if (!firstNode || !firstNode.parentNode) return;
      const scope = document.createElement('span');
      scope.className = 'mn-scope';
      scope.dataset.noteId = inst.id;
      scope.dataset.color = String(inst.colorIdx);

      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'mn-pin';
      pin.dataset.noteId = inst.id;
      pin.dataset.color = String(inst.colorIdx);
      pin.title = `旁注 ${inst.num}：${inst.title}`;
      pin.textContent = String(inst.num);

      firstNode.parentNode.insertBefore(scope, firstNode);
      scope.appendChild(pin);
      for (const n of run.nodeList) scope.appendChild(n);
    });
    return created;
  }

  function annotateSplitContainer(containerEl, rowSelector, secId, curatedForSec, existingInstances) {
    if (!containerEl || !existingInstances || !existingInstances.length) return;
    const usedCurated = new Set();
    const runs = [];
    Array.from(containerEl.children).forEach(child => {
      if (!child.matches || !child.matches(rowSelector)) {
        if (runs.length) runs[runs.length - 1].open = false;
        return;
      }
      const { full, diff, editCtx } = extractTexts([child]);
      const rules = classifyBlockAll(secId, full, diff, curatedForSec, usedCurated, editCtx);
      const bCommit = child.dataset.commit || '';
      const prev = runs.length ? runs[runs.length - 1] : null;
      const canMerge = rules.length === 1 && prev && prev.open && prev.rules.length === 1 && prev.rules[0].ruleId === rules[0].ruleId && prev.commit === bCommit;
      if (canMerge) {
        prev.rows.push(child);
      } else {
        if (prev) prev.open = false;
        runs.push({ rules, rows: [child], open: rules.length === 1, commit: bCommit });
      }
    });

    const usedInstIdx = new Set();
    runs.forEach((run, idx) => {
      const bound = [];
      run.rules.forEach(rule => {
        const effCommit = rule.overrideCommit || run.commit || '';
        let chosenIdx = existingInstances.findIndex((x, i) => !usedInstIdx.has(i) && x.ruleId === rule.ruleId && (!effCommit || x.commit === effCommit));
        if (chosenIdx === -1) chosenIdx = existingInstances.findIndex((x, i) => !usedInstIdx.has(i) && x.ruleId === rule.ruleId);
        if (chosenIdx === -1) chosenIdx = existingInstances.findIndex(x => x.ruleId === rule.ruleId);
        if (chosenIdx === -1) chosenIdx = Math.min(idx, existingInstances.length - 1);
        usedInstIdx.add(chosenIdx);
        const inst = existingInstances[chosenIdx];
        if (inst && !bound.some(b => b.inst.id === inst.id)) {
          bound.push({ inst, spanAnchors: rule.spanAnchors || [] });
        }
      });
      wrapScopeRun(bound, run.rows);
    });
  }

  // Process every section without building hidden duplicate cards in .card-margin-rail
  document.querySelectorAll('details.file-card[id]').forEach(card => {
    const secId = card.id;
    const secTitle = (card.querySelector('summary h2')?.textContent || secId).trim();
    const curatedForSec = CURATED.filter(c => !c.section || c.section === secId);

    const mpUnified = card.querySelector('.math-preview .mp-unified');
    const mpSplit = card.querySelector('.math-preview .mp-split');
    const compactBody = card.querySelector('.diff-body.mode-compact');
    const fullBody = card.querySelector('.diff-body.mode-full');
    const splitSourceGrid = card.querySelector('.diff-body.mode-split .split-source-grid');

    let sectionInstances = [];
    if (mpUnified) {
      sectionInstances = annotatePreviewPrimary(mpUnified, secId, secTitle, curatedForSec);
    }
    if (!sectionInstances.length && compactBody) {
      sectionInstances = annotateBody(compactBody, secId, secTitle, curatedForSec, null);
    } else if (compactBody) {
      annotateBody(compactBody, secId, secTitle, curatedForSec, sectionInstances);
    }
    if (fullBody) {
      annotateBody(fullBody, secId, secTitle, curatedForSec, sectionInstances);
    }
    if (mpSplit && sectionInstances.length) {
      annotateSplitContainer(mpSplit, '.mp-split-row', secId, curatedForSec, sectionInstances);
    }
    if (splitSourceGrid && sectionInstances.length) {
      annotateSplitContainer(splitSourceGrid, '.sp-row', secId, curatedForSec, sectionInstances);
    }
    sectionInstances.forEach(inst => ALL_INSTANCES.push(inst));
  });
