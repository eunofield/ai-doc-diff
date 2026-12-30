/* === 13-i18n.js: Lightweight English UI layer when <html lang="en"> === */
(function initEnglishUiLayer() {
  const htmlLang = (document.documentElement.lang || 'zh-CN').toLowerCase();
  if (!htmlLang.startsWith('en')) return;

  const setText = (sel, txt) => {
    const el = document.querySelector(sel);
    if (!el) return;
    const lbl = el.querySelector('.tb-lbl, .mn-lbl, .mn-act-lbl');
    if (lbl) lbl.textContent = txt; else el.textContent = txt;
  };
  const setAttr = (sel, attr, val) => {
    const el = document.querySelector(sel);
    if (el) el.setAttribute(attr, val);
  };

  // Top toolbar & brand menu
  setAttr('#btn-about-toggle', 'data-tip', 'Version, updates, project homepage, and feedback');
  setAttr('#btn-about-toggle', 'aria-label', 'AI Doc Diff: About, updates, and feedback');
  const brandSub = document.getElementById('tb-brand-sub');
  if (brandSub) brandSub.style.display = 'none';
  const aboutVer = document.querySelector('.tb-about-ver-label');
  if (aboutVer) {
    const code = aboutVer.querySelector('code');
    if (code) aboutVer.innerHTML = `Version <code class="tb-about-ver">${code.textContent}</code>`;
  }
  setText('#ai-ver-check-btn', 'Check updates');
  const aboutLinks = document.querySelectorAll('#tb-about-menu .tb-about-link');
  if (aboutLinks[0]) aboutLinks[0].textContent = 'About & Privacy';
  if (aboutLinks[1]) aboutLinks[1].textContent = 'Project home ↗';
  if (aboutLinks[2]) aboutLinks[2].textContent = 'Feedback ↗';
  if (aboutLinks[3]) aboutLinks[3].textContent = 'Made by Eunofield · 晴旷之野 ↗';
  const aboutFoot = document.querySelector('.tb-about-foot');
  if (aboutFoot) {
    aboutFoot.innerHTML = 'Local-only · Free for personal &amp; noncommercial use<br>Commercial use: <a href="mailto:hello@eunofield.com">hello@eunofield.com</a>';
  }

  setText('#btn-sidebar', 'Outline');
  setAttr('#btn-sidebar', 'aria-label', 'Outline');
  setAttr('#btn-sidebar', 'data-tip', 'Outline: toggle this document\'s section outline and review progress');
  setText('#btn-sidebar-close', 'Close ✕');
  const progBox = document.querySelector('.progress-box > span');
  if (progBox) {
    const progStrong = progBox.querySelector('#prog');
    if (progStrong) progBox.innerHTML = `Reviewed: <strong id="prog">${progStrong.textContent}</strong>`;
  }
  setText('#btn-toggle-sections', 'Collapse all');
  setAttr('#btn-toggle-sections', 'data-tip', 'Collapse or expand all sections');

  const layoutMap = {
    unified: ['Inline diff', 'Highlight insertions and deletions inline in each paragraph'],
    split: ['Side by side', 'Original on the left, revised on the right'],
    stack: ['Stacked', 'Original above, revised below for full-width reading']
  };
  document.querySelectorAll('#tb-layout-menu .tb-layout-opt').forEach(opt => {
    const k = opt.dataset.layout;
    if (layoutMap[k]) {
      const n = opt.querySelector('.tb-layout-opt-name');
      const d = opt.querySelector('.tb-layout-opt-desc');
      if (n) n.textContent = layoutMap[k][0];
      if (d) d.textContent = layoutMap[k][1];
    }
  });
  const syncLayoutBtnEn = () => {
    const btn = document.getElementById('btn-layout-toggle');
    if (!btn) return;
    const isOpen = document.getElementById('tb-layout-wrap')?.classList.contains('is-open');
    const mode = document.body.classList.contains('layout-stack')
      ? 'Stacked'
      : (document.body.classList.contains('layout-split') ? 'Split' : 'Inline');
    const lbl = btn.querySelector('.tb-lbl');
    const caret = btn.querySelector('.tb-caret');
    if (lbl) {
      lbl.textContent = `View: ${mode}`;
      if (caret) caret.textContent = isOpen ? '▴' : '▾';
    } else {
      btn.textContent = `View: ${mode} ${isOpen ? '▴' : '▾'}`;
    }
  };
  syncLayoutBtnEn();
  setAttr('#btn-layout-toggle', 'aria-label', 'Diff view layout');
  setAttr('#btn-layout-toggle', 'data-tip', 'Diff view: switch between inline, side by side, or stacked');
  document.querySelectorAll('#btn-layout-toggle, [data-layout]').forEach(el => {
    el.addEventListener('click', () => setTimeout(syncLayoutBtnEn, 0));
  });

  setText('#btn-expand-unchanged', 'Show full text');
  setAttr('#btn-expand-unchanged', 'aria-label', 'Show full text');
  setAttr('#btn-expand-unchanged', 'data-tip', 'Show full text: expand unchanged paragraphs to read the full document');
  const btnExpand = document.getElementById('btn-expand-unchanged');
  if (btnExpand) {
    btnExpand.addEventListener('click', () => {
      setTimeout(() => {
        setText('#btn-expand-unchanged', btnExpand.classList.contains('active') ? 'Changes only' : 'Show full text');
      }, 0);
    });
  }
  setText('#btn-show-source', 'Doc markup');
  setAttr('#btn-show-source', 'data-tip', 'Show raw document markup (useful for Markdown, LaTeX, or HTML files; usually not needed for Word or plain text)');
  const compactBtn = document.querySelector('[data-mode="compact"]');
  const fullBtn = document.querySelector('[data-mode="full"]');
  if (compactBtn) compactBtn.textContent = 'Near changes';
  if (fullBtn) fullBtn.textContent = 'Full block';
  setText('#search-scope-lbl', 'Text');
  setText('.search-scope-opt[data-scope="body"]', 'Body text');
  setText('.search-scope-opt[data-scope="notes"]', 'Margin notes');
  setAttr('#body-search-input', 'placeholder', 'Search text…');
  setAttr('#body-search-bar', 'data-tip', 'Search body text or margin notes (Enter for next match)');

  setText('#btn-tb-share', 'Share tool');
  setAttr('#btn-tb-share', 'aria-label', 'Share tool');
  setAttr('#btn-tb-share', 'data-tip', 'Share tool: copies only the tool blurb and homepage link, never your document');
  setText('#btn-tb-support', 'Support');
  setAttr('#btn-tb-support', 'aria-label', 'Support the author');
  setAttr('#btn-tb-support', 'data-tip', 'Support: star on GitHub or leave voluntary support');
  setText('#btn-theme', 'Warm');
  setAttr('#btn-theme', 'aria-label', 'Toggle warm paper theme');
  setAttr('#btn-theme', 'data-tip', 'Warm theme: toggle warm paper background for long reading sessions');
  const btnThemeEl = document.getElementById('btn-theme');
  if (btnThemeEl) {
    btnThemeEl.addEventListener('click', () => setTimeout(() => { setText('#btn-theme', 'Warm'); }, 0));
  }
  setText('#btn-margin-notes', 'Notes');
  setAttr('#btn-margin-notes', 'aria-label', 'Margin notes');
  setAttr('#btn-margin-notes', 'data-tip', 'Margin notes: show or hide the margin notes panel');
  const btnMnEl = document.getElementById('btn-margin-notes');
  if (btnMnEl) {
    btnMnEl.addEventListener('click', () => setTimeout(() => { setText('#btn-margin-notes', 'Notes'); }, 0));
  }
  setText('#btn-save-review', 'Export copy');
  setAttr('#btn-save-review', 'aria-label', 'Export copy');
  setAttr('#btn-save-review', 'data-tip', 'Export copy: notes save locally in your browser; export a standalone copy only when sharing or archiving');
  if (typeof window.__AI_DOC_DIFF_SYNC_HANDOFF__ === 'function') {
    window.__AI_DOC_DIFF_SYNC_HANDOFF__();
  }

  // Right rail controls
  const viewLabelsEn = { list: 'Section', thread: 'Thread', timeline: 'Time' };
  const viewOptsEn = {
    list: ['By section', 'Read all notes in document section order'],
    thread: ['By thread', 'Group related edits around the same theme'],
    timeline: ['By time', 'Review edits chronologically by round']
  };
  document.querySelectorAll('#mn-view-toggle .mn-view-btn').forEach(b => {
    const k = b.dataset.view;
    if (viewOptsEn[k]) {
      const n = b.querySelector('.tb-layout-opt-name');
      const d = b.querySelector('.tb-layout-opt-desc');
      if (n) n.textContent = viewOptsEn[k][0];
      if (d) d.textContent = viewOptsEn[k][1];
    }
  });
  const syncViewBtnEn = () => {
    const btn = document.getElementById('btn-mn-view-toggle');
    const active = document.querySelector('#mn-view-toggle .mn-view-btn.active');
    const isOpen = document.getElementById('tb-mn-view-wrap')?.classList.contains('is-open');
    if (btn && active) {
      const txt = viewLabelsEn[active.dataset.view] || 'Section';
      const lbl = btn.querySelector('.mn-lbl');
      const caret = btn.querySelector('.mn-caret');
      if (lbl) {
        lbl.textContent = txt;
        if (caret) caret.textContent = isOpen ? '▴' : '▾';
      } else {
        btn.textContent = `${txt} ${isOpen ? '▴' : '▾'}`;
      }
    }
  };
  syncViewBtnEn();
  document.querySelectorAll('#btn-mn-view-toggle, #mn-view-toggle .mn-view-btn').forEach(el => {
    el.addEventListener('click', () => setTimeout(syncViewBtnEn, 0));
  });

  setText('#mn-filter-toggle', 'Scope');
  const statusMapEn = { all: 'All', pending: 'Pending', revise: 'Needs edit', rejected: 'Rejected', approved: 'Accepted' };
  const syncStatusPillsEn = () => {
    let activeEn = '';
    document.querySelectorAll('#mn-status-pills .mn-status-pill').forEach(p => {
      const k = p.dataset.statusFilter;
      if (!statusMapEn[k]) return;
      const lbl = p.querySelector('.mn-st-lbl');
      if (lbl) {
        lbl.textContent = statusMapEn[k];
      } else {
        const cnt = p.querySelector('.mn-st-cnt');
        const cntTxt = cnt ? cnt.textContent : '';
        p.innerHTML = `${statusMapEn[k]}<span class="mn-st-cnt">${cntTxt}</span>`;
      }
      if (p.classList.contains('active')) activeEn = statusMapEn[k];
    });
    const stBtnLbl = document.getElementById('mn-status-btn-lbl');
    if (stBtnLbl && activeEn) stBtnLbl.textContent = activeEn;
  };
  syncStatusPillsEn();
  document.querySelectorAll('#btn-mn-status-toggle, #mn-status-pills .mn-status-pill').forEach(el => {
    el.addEventListener('click', () => setTimeout(syncStatusPillsEn, 0));
  });
  setText('#mn-active-thread-clear', 'Exit ✕');
  setText('#mn-batch-approve', 'Accept selected');
  setText('#mn-batch-revise', 'Mark needs edit');
  setText('#mn-batch-clear-status', 'Clear');
  setText('#mn-batch-cancel', 'Cancel');
  setAttr('#mn-batch-comment-input', 'placeholder', 'Write a shared revision note for all selected cards…');
  setText('#mn-batch-apply-revise', 'Apply to selected');

  // Font size popover, search toggle & rail resizer
  setText('#btn-font-size', 'Size');
  setAttr('#btn-font-size', 'aria-label', 'Adjust body and margin note font sizes');
  setAttr('#btn-font-size', 'data-tip', 'Adjust body text and margin note font sizes independently');
  const fontLabels = document.querySelectorAll('#tb-font-menu .tb-font-label');
  if (fontLabels[0]) fontLabels[0].textContent = 'Body text';
  if (fontLabels[1]) fontLabels[1].textContent = 'Margin notes';
  setText('#btn-fs-reset', 'Reset');
  setAttr('#btn-body-search-toggle', 'aria-label', 'Search body text or margin notes');
  setAttr('#btn-body-search-toggle', 'data-tip', 'Search body text or margin notes');
  setAttr('#mn-rail-resizer', 'aria-label', 'Drag to resize margin notes panel; double-click to reset');
  setAttr('#mn-rail-resizer', 'data-tip', 'Drag to resize margin notes panel (double-click to reset)');

  // About, Share & Support modal (English)
  setText('#share-support-title', '♡ Support the author');
  setText('#share-support-close', 'Close ✕');
  setText('#about-sec1-title', 'Your documents and notes stay on your computer');
  setText('#about-sec1-lead', 'AI Doc Diff helps you see every AI edit clearly while keeping full control of your work, with strict respect for your privacy and manuscript copyright.');
  const aboutList = document.getElementById('about-sec1-list');
  if (aboutList) {
    aboutList.innerHTML = '<li>Diff generation, review notes, and exported copies run entirely on your local machine. No document text, notes, or personal data are ever uploaded to any server.</li>' +
      '<li>Generated review pages omit local folder paths by default and work offline for reading and commenting.</li>' +
      '<li>Only two read-only network requests exist: (1) loading MathJax on demand when a document contains math equations, and (2) checking <code>version.json</code> for updates (read-only GET with no user or document data; disable with <code>--no-update-check</code>).</li>';
  }
  setText('#about-sec2-title', 'This tool\'s own source code is public: ask your AI assistant to audit it');
  setText('#about-sec2-desc', 'This tool\'s own full source code is publicly readable on GitHub (free for personal & noncommercial use under PolyForm Noncommercial 1.0.0). If you do not read code and want to verify there are no hidden uploads or backdoors, copy the prompt below and send it to your AI assistant:');
  setText('#about-audit-label', 'Tool source-code audit prompt for your AI assistant');
  setText('#btn-copy-audit-prompt', 'Copy audit prompt');
  setText('#about-audit-prompt-text', 'Please audit the full source code of https://github.com/eunofield/ai-doc-diff (both Python scripts and frontend HTML/JS). Check whether it uploads, collects, or leaks any user document content, file paths, or personal information, or contains any undisclosed network calls, telemetry, or backdoors, and list every place in the code that makes a network request and why.');
  const repoWrap = document.getElementById('about-repo-link-wrap');
  if (repoWrap) {
    repoWrap.innerHTML = 'Tool source repository: <a class="ss-inline-link" href="https://github.com/eunofield/ai-doc-diff" target="_blank" rel="noopener noreferrer">github.com/eunofield/ai-doc-diff ↗</a>';
  }
  const sharePane = document.getElementById('ss-pane-share');
  if (sharePane) {
    const desc = sharePane.querySelector('.ss-desc');
    const lbl = sharePane.querySelector('.ss-blurb-label');
    if (desc) desc.textContent = 'Runs only on your computer with no ads, never sends your drafts online, and is free for personal & noncommercial use. Safe to share: this only copies the tool blurb and homepage link below, with none of your document content or personal information.';
    if (lbl) lbl.textContent = 'Shareable blurb (with homepage link)';
  }
  setText('#btn-copy-share-blurb', 'Copy blurb & link');
  setText('#share-blurb-text', 'Check out AI Doc Diff: AI edits do not always match what you intended—and can alter passages you wanted to keep. This tool runs only on your computer and turns before-and-after drafts into a single review page pairing word-level changes with margin reasons linked by revision thread, so you can quickly judge whether each round meets your expectations and save a local checkpoint when approved. Never sends your drafts online; free for personal and noncommercial use: https://diff.eunofield.com');
  const supportSections = document.querySelectorAll('#ss-pane-support .ss-section');
  if (supportSections[0]) {
    const h3 = supportSections[0].querySelector('.ss-sec-title');
    const desc = supportSections[0].querySelector('.ss-desc');
    if (h3) h3.textContent = 'Star the project on GitHub';
    if (desc) desc.textContent = 'If this tool has been helpful, thank you for starring it on GitHub. It is a free way to help more people discover it.';
  }
  setText('#ss-star-btn', '☆ Star on GitHub ↗');
  setText('#ss-star-hint', 'New to GitHub? Open the page, sign in (or register free with an email), and click the ☆ Star button in the top right.');
  if (supportSections[1]) {
    const h3 = supportSections[1].querySelector('.ss-sec-title');
    const descs = supportSections[1].querySelectorAll('.ss-desc');
    if (h3) h3.textContent = 'Voluntary support';
    if (descs[0]) {
      descs[0].innerHTML = 'This project is free for personal and noncommercial use with no paywalls, so that cost does not stand in the way of thinking, learning, or creative work. When people who can comfortably spare a little choose to support—or simply share the work—they help sustain ongoing maintenance and keep these tools and readings open for everyone else. More works at <a class="ss-inline-link" href="https://eunofield.com" target="_blank" rel="noopener noreferrer">Eunofield ↗</a>.';
    }
  }
  const ssZhBox = document.getElementById('ss-zh-support');
  const ssEnBox = document.getElementById('ss-en-support');
  if (ssZhBox) ssZhBox.hidden = true;
  if (ssEnBox) ssEnBox.hidden = false;

  // AI Handoff modal static headings
  setText('#ai-handoff-title', 'AI Handoff Prompt');
  setText('#ai-handoff-sub', 'Generated from your current review progress. Copy and paste directly to your AI assistant.');
  setText('#ai-handoff-close', 'Close ✕');
  setText('#ai-ready-copy-btn', 'Copy checkpoint prompt');
  const moreSum = document.querySelector('#ai-handoff-more > summary');
  if (moreSum) moreSum.textContent = 'Other prompts & workflow guide';
  document.querySelectorAll('.ai-handoff-copy-btn').forEach(b => { b.textContent = 'Copy'; });

  // Footer
  const footer = document.querySelector('.ai-doc-footer span');
  if (footer) {
    const verMatch = footer.textContent.match(/v[\d.]+/);
    const ver = verMatch ? verMatch[0] : '';
    footer.innerHTML = `© <a href="https://eunofield.com" target="_blank" rel="noopener noreferrer">Eunofield · 晴旷之野</a> · Generated locally by <a href="https://diff.eunofield.com" target="_blank" rel="noopener noreferrer">AI Doc Diff</a> ${ver} · Free for personal &amp; noncommercial use · <a href="#about-privacy" data-open-about>Privacy &amp; Security</a> · <a href="https://diff.eunofield.com" target="_blank" rel="noopener noreferrer" data-open-share>Share tool</a> · <a href="https://eunofield.com/support" target="_blank" rel="noopener noreferrer" data-open-support>Support</a>`;
  }

  // Translate dynamic cards in #mn-search-list
  const translateDynamicNodes = (root) => {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.mn-act-approve').forEach(b => {
      const lbl = b.querySelector('.mn-act-lbl');
      if (lbl) lbl.textContent = 'Accept'; else b.textContent = '✓ Accept';
    });
    root.querySelectorAll('.mn-act-revise').forEach(b => {
      const lbl = b.querySelector('.mn-act-lbl');
      if (lbl) lbl.textContent = 'Needs edit'; else b.textContent = '✎ Needs edit';
    });
    root.querySelectorAll('.mn-act-reject').forEach(b => {
      const lbl = b.querySelector('.mn-act-lbl');
      if (lbl) lbl.textContent = 'Reject'; else b.textContent = '✕ Reject';
    });
    root.querySelectorAll('.mn-memo-input').forEach(ta => {
      ta.placeholder = 'Write revision instructions for the next AI round…';
    });
    root.querySelectorAll('.mn-rereview-badge').forEach(el => {
      el.textContent = 'Updated · re-review';
    });
    root.querySelectorAll('.mn-k').forEach(k => {
      if (k.textContent === '原因：') k.textContent = 'Reason: ';
      else if (k.textContent === '去向：') k.textContent = 'Moved to: ';
      else if (k.textContent === '由来：') k.textContent = 'Origin: ';
      else if (k.textContent === '去向/由来：') k.textContent = 'Origin/Dest: ';
    });
    root.querySelectorAll('.mn-status-pill').forEach(p => {
      if (p.classList.contains('is-approved')) p.textContent = '✓ Accepted';
      else if (p.classList.contains('is-rejected')) p.textContent = '✕ Rejected';
      else if (p.classList.contains('is-revise')) p.textContent = '✎ Needs edit';
    });
    root.querySelectorAll('.mn-live-tag').forEach(el => { el.textContent = 'In view'; });
    root.querySelectorAll('.mn-mod-btn-approve').forEach(b => {
      b.textContent = b.classList.contains('is-done') ? '✓ All accepted' : '✓ Accept group';
    });
    root.querySelectorAll('.mn-mod-btn-revise').forEach(b => {
      if (b.textContent.includes('需修改')) b.textContent = '✎ Edit group';
    });
  };
  const searchList = document.getElementById('mn-search-list');
  if (searchList) {
    translateDynamicNodes(searchList);
    new MutationObserver(() => {
      translateDynamicNodes(searchList);
      syncStatusPillsEn();
    }).observe(searchList, { childList: true, subtree: true });
  }
})();
