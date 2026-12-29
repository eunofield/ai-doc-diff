#!/usr/bin/env node
/**
 * Zero-dependency headless Chrome/Chromium E2E tests using Node built-in WebSocket + CDP.
 * Verifies real browser execution across P0/P1 fixes, self-save round-trip XSS safety,
 * search, filters, dark mode, AI handoff modal focus trap, and sandboxed docs/ demos.
 */

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [bin], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (resolved && fs.existsSync(resolved)) return resolved;
    } catch (_) {}
  }
  return null;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer(dir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.join(dir, rel);
      if (!full.startsWith(dir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function launchChrome(chromePath, userDataDir) {
  const proc = spawn(chromePath, [
    '--headless=new',
    '--window-size=1440,900',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Timed out launching Chrome. stderr:\n${stderr}`)), 15000);
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early with code ${code}. stderr:\n${stderr}`));
    });
  });

  const debugOrigin = new URL(wsUrl).origin.replace('ws:', 'http:');
  return { proc, wsUrl, debugOrigin };
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.exceptions = [];
    this.consoleErrors = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error)})`));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        this.exceptions.push(d?.exception?.description || d?.text || JSON.stringify(d));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
      } else if (msg.method === 'Page.javascriptDialogOpening') {
        // Automatically accept beforeunload dialogs triggered by intentional test reloads
        this.beforeUnloadCount = (this.beforeUnloadCount || 0) + (msg.params?.type === 'beforeunload' ? 1 : 0);
        this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`JS eval exception: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  resetErrors() {
    this.exceptions.length = 0;
    this.consoleErrors.length = 0;
  }

  async waitFor(expression, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.eval(expression)) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Timed out waiting for: ${expression}`);
  }

  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

async function openTab(debugOrigin, url) {
  const res = await fetch(`${debugOrigin}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!res.ok) throw new Error(`Failed to open CDP tab: ${res.status}`);
  const target = await res.json();
  const cdp = new CDPClient(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  return { cdp, targetId: target.id };
}

async function closeTab(debugOrigin, { cdp, targetId }) {
  cdp.close();
  try { await fetch(`${debugOrigin}/json/close/${targetId}`); } catch (_) {}
}

function realConsoleErrors(list) {
  return list.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/i.test(e));
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) {
    if (process.env.CI) {
      console.error('ERROR: Chrome/Chromium not found in CI environment.');
      process.exit(1);
    }
    console.log('[SKIP] Chrome/Chromium not found locally; skipping browser E2E tests.');
    process.exit(0);
  }
  if (typeof WebSocket !== 'function') {
    console.error(`ERROR: Node WebSocket unavailable (Node ${process.version}). Need Node 22+.`);
    process.exit(1);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai_doc_diff_e2e_'));
  const userDataDir = path.join(tmpDir, 'chrome_profile');
  const genHtmlPath = path.join(tmpDir, 'sample_review.html');
  const savedHtmlPath = path.join(tmpDir, 'saved_review.html');

  // Generate fresh review HTML from examples/
  execFileSync('python3', [
    path.join(ROOT, 'generate_diff.py'),
    '--old', path.join(ROOT, 'examples/sample_old.md'),
    '--new', path.join(ROOT, 'examples/sample_new.md'),
    '--notes', path.join(ROOT, 'examples/sample_notes.json'),
    '--rules', path.join(ROOT, 'examples/sample_rules.json'),
    '--strict',
    '--no-update-check',
    '--title', 'E2E 审校测试',
    '-o', genHtmlPath,
  ], { stdio: 'inherit' });

  const { proc, debugOrigin } = await launchChrome(chromePath, userDataDir);
  const { server, url: siteUrl } = await startStaticServer(path.join(ROOT, 'docs'));

  try {
    // 1. Check all 3 committed demos load cleanly with zero JS exceptions
    for (const demoName of ['demo.html', 'demo-business.html', 'demo-academic.html']) {
      const tab = await openTab(debugOrigin, pathToFileURL(path.join(ROOT, 'docs', demoName)).href);
      await tab.cdp.waitFor('document.readyState === "complete" && document.querySelectorAll("#mn-search-list article").length > 0');
      await new Promise((r) => setTimeout(r, 250));
      assert(tab.cdp.exceptions.length === 0, `${demoName} threw exceptions: ${tab.cdp.exceptions.join(' | ')}`);
      const errs = realConsoleErrors(tab.cdp.consoleErrors);
      assert(errs.length === 0, `${demoName} logged console errors: ${errs.join(' | ')}`);
      // Clear file:// localStorage so demo pre-loaded review states do not leak into later tests
      await tab.cdp.eval('(() => { try { localStorage.clear(); } catch (_) {} })()');
      await closeTab(debugOrigin, tab);
    }
    console.log('[OK] All 3 docs/demo*.html loaded in headless Chrome with 0 JS errors.');

    // 2. Full interactive test on freshly generated sample_review.html
    const tab = await openTab(debugOrigin, pathToFileURL(genHtmlPath).href);
    const { cdp } = tab;
    await cdp.waitFor('document.readyState === "complete" && document.querySelectorAll("#mn-search-list article").length > 0');
    await new Promise((r) => setTimeout(r, 250));

    // Verify no MathJax script injected on non-math sample document
    const hasMathJax = await cdp.eval('!!document.querySelector("script[src*=mathjax]")');
    assert(!hasMathJax, 'Expected non-math sample document not to inject MathJax CDN script');

    // Switch to article-order view ('list') and verify .mn-thread-bar mounts visibly on cards (BUG-5 fix)
    await cdp.eval(`(() => {
      document.getElementById('btn-mn-view-toggle').click();
      document.querySelector('.mn-view-btn[data-view="list"]').click();
    })()`);
    await cdp.waitFor('document.querySelectorAll("#mn-search-list .mn-card").length >= 4');
    const threadBarInfo = await cdp.eval(`(() => {
      const bars = Array.from(document.querySelectorAll('#mn-search-list .mn-card .mn-thread-bar'));
      const visible = bars.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      return { total: bars.length, visible: visible.length };
    })()`);
    assert(threadBarInfo.visible >= 2, `Expected visible .mn-thread-bar inside #mn-search-list cards with non-zero rect, got ${JSON.stringify(threadBarInfo)}`);
    console.log(`[OK] Visible cross-section .mn-thread-bar verified (${threadBarInfo.visible}/${threadBarInfo.total} cards).`);

    // P0-1 & P0-2: Approve note #1, revise note #2 with hostile $$ / $& / $3</script> / XSS payload, build self-saved HTML
    const hostileComment = "请检查公式 $$E=mc^2$$ 与 $3</script><img src=x onerror=\"window.__XSS=1\">$&$'";
    await cdp.eval(`(() => {
      const cards = document.querySelectorAll('#mn-search-list .mn-card');
      cards[0].querySelector('.mn-act-approve').click();
      cards[1].querySelector('.mn-act-revise').click();
      const ta = cards[1].querySelector('.mn-memo-input');
      ta.value = ${JSON.stringify(hostileComment)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await new Promise((r) => setTimeout(r, 100));
    const savedHtmlStr = await cdp.eval('window.__AI_DOC_DIFF_BUILD_SELF_SAVED_HTML__()');
    assert(typeof savedHtmlStr === 'string' && savedHtmlStr.includes('id="ai-doc-diff-app"'), 'Self-saved HTML lost main app script!');
    assert(!savedHtmlStr.includes('</script><img src=x'), 'Self-saved HTML failed to escape </script> inside #review-state!');
    fs.writeFileSync(savedHtmlPath, savedHtmlStr, 'utf-8');

    // Verify CLI --read-review matches exact state
    const cliSummary = JSON.parse(execFileSync('python3', [
      path.join(ROOT, 'generate_diff.py'),
      '--read-review', savedHtmlPath,
    ], { encoding: 'utf-8' }));
    assert(cliSummary.counts.approved === 1, `Expected CLI approved=1, got ${JSON.stringify(cliSummary.counts)}`);
    assert(cliSummary.counts.revise === 1, `Expected CLI revise=1, got ${JSON.stringify(cliSummary.counts)}`);
    assert(cliSummary.revise[0].comment === hostileComment, `CLI comment mismatch: ${cliSummary.revise[0].comment}`);

    // P0-3: Unified top-bar search switched to margin-note scope (no ReferenceError: noteInstances)
    await cdp.eval(`(() => {
      document.getElementById('search-scope-btn').click();
      document.querySelector('.search-scope-opt[data-scope="notes"]').click();
      const inp = document.getElementById('body-search-input');
      inp.value = '社区';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await new Promise((r) => setTimeout(r, 220));
    const mnDdCount = await cdp.eval(`(() => {
      const dd = document.getElementById('body-search-dropdown');
      return { open: dd.classList.contains('is-open'), count: dd.querySelectorAll('.search-dd-item').length };
    })()`);
    assert(mnDdCount.open && mnDdCount.count > 0, `Margin-note search dropdown failed: ${JSON.stringify(mnDdCount)}`);
    await cdp.eval(`(() => {
      document.getElementById('body-search-close').click();
      document.getElementById('search-scope-btn').click();
      document.querySelector('.search-scope-opt[data-scope="body"]').click();
    })()`);
    await new Promise((r) => setTimeout(r, 150));

    // P0-4: Body search in default unified view + auto-open collapsed .mp-fold
    await cdp.eval(`(() => {
      const bi = document.getElementById('body-search-input');
      bi.value = '图书馆';
      bi.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await new Promise((r) => setTimeout(r, 220));
    const bodySearchRes = await cdp.eval(`(() => {
      const hits = Array.from(document.querySelectorAll('.mp-unified .body-search-hit'));
      const first = hits[0];
      const r = first ? first.getBoundingClientRect() : null;
      return { total: hits.length, visible: !!(r && r.height > 0), countTxt: document.getElementById('body-search-count').textContent };
    })()`);
    assert(bodySearchRes.total > 0 && bodySearchRes.visible, `Body search unified view failed: ${JSON.stringify(bodySearchRes)}`);
    // Check collapsed mp-fold auto-expansion
    const foldTest = await cdp.eval(`(() => {
      const fold = document.querySelector('.mp-unified details.mp-fold');
      if (!fold) return { skipped: true };
      fold.open = false;
      const sample = (fold.querySelector('.mp-fold-body')?.textContent || '').trim().slice(0, 6);
      if (!sample) return { skipped: true };
      return { skipped: false, sample };
    })()`);
    if (!foldTest.skipped) {
      await cdp.eval(`(() => {
        const bi = document.getElementById('body-search-input');
        bi.value = ${JSON.stringify(foldTest.sample)};
        bi.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await new Promise((r) => setTimeout(r, 220));
      await cdp.eval(`(() => { document.getElementById('body-search-next').click(); })()`);
      const foldOpened = await cdp.eval(`Array.from(document.querySelectorAll('.mp-unified details.mp-fold')).some(d => d.open && d.querySelector('.body-search-current'))`);
      assert(foldOpened, 'Body search did not auto-open collapsed details.mp-fold!');
    }
    await cdp.eval(`(() => { document.getElementById('body-search-close').click(); })()`);
    console.log('[OK] P0-3 margin-note search & P0-4 unified body search (+ fold expand) passed.');

    // Review Status filter (all / pending / revise / approved) + reset
    await cdp.eval(`(() => { document.getElementById('btn-mn-status-toggle').click(); document.querySelector('[data-status-filter="all"]').click(); })()`);
    const totalCards = await cdp.eval('document.querySelectorAll("#mn-search-list .mn-card").length');
    assert(totalCards >= 4, `Expected >= 4 total cards under status=all, got ${totalCards}`);
    await cdp.eval(`(() => { document.getElementById('btn-mn-status-toggle').click(); document.querySelector('[data-status-filter="approved"]').click(); })()`);
    const appFiltered = await cdp.eval('document.querySelectorAll("#mn-search-list .mn-card").length');
    assert(appFiltered === 1, `Expected 1 approved card under status filter, got ${appFiltered}`);
    await cdp.eval(`(() => { document.getElementById('btn-mn-status-toggle').click(); document.querySelector('[data-status-filter="revise"]').click(); })()`);
    const revFiltered = await cdp.eval('document.querySelectorAll("#mn-search-list .mn-card").length');
    assert(revFiltered === 1, `Expected 1 revise card under status filter, got ${revFiltered}`);
    await cdp.eval(`(() => { document.getElementById('btn-mn-status-toggle').click(); document.querySelector('[data-status-filter="pending"]').click(); })()`);
    const pendFiltered = await cdp.eval('document.querySelectorAll("#mn-search-list .mn-card").length');
    assert(pendFiltered === totalCards - 2, `Expected ${totalCards - 2} pending cards under status filter, got ${pendFiltered}`);
    await cdp.eval(`(() => { document.getElementById('btn-mn-status-toggle').click(); document.querySelector('[data-status-filter="all"]').click(); })()`);
    const resetCount = await cdp.eval('document.querySelectorAll("#mn-search-list .mn-card").length');
    assert(resetCount === totalCards, `Expected ${totalCards} cards after reset, got ${resetCount}`);
    console.log('[OK] Review status filter (approved / revise / pending / reset) passed.');

    // Dark mode button background check (.mn-mod-btn must NOT be white in dark mode)
    await cdp.eval(`(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.getElementById('btn-mn-view-toggle').click();
      document.querySelector('.mn-view-btn[data-view="thread"]').click();
    })()`);
    await cdp.waitFor('document.querySelectorAll(".mn-mod-btn").length > 0');
    const modBtnBg = await cdp.eval('getComputedStyle(document.querySelector(".mn-mod-btn")).backgroundColor');
    assert(modBtnBg !== 'rgb(255, 255, 255)', `Dark mode .mn-mod-btn has unreadable white background: ${modBtnBg}`);
    console.log(`[OK] Dark mode .mn-mod-btn background verified (${modBtnBg}).`);

    // AI Handoff Modal focus trap, copy button feedback, & non-destructive Escape
    await cdp.eval(`(() => {
      document.getElementById('btn-mn-view-toggle').click();
      document.querySelector('.mn-view-btn[data-view="list"]').click();
    })()`);
    await cdp.waitFor('document.querySelectorAll("#mn-search-list .mn-card").length > 0');
    await cdp.eval(`(() => {
      document.querySelector('#mn-search-list .mn-card .mn-card-head-btn').click();
      const btn = document.getElementById('btn-ai-handoff');
      btn.focus();
      btn.click();
    })()`);
    await cdp.waitFor('document.getElementById("ai-handoff-backdrop").classList.contains("is-open")');
    const modalFocusOk = await cdp.eval('document.getElementById("ai-handoff-modal").contains(document.activeElement)');
    assert(modalFocusOk, 'Focus did not move into #ai-handoff-modal on open!');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', modifiers: 8, windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', modifiers: 8, windowsVirtualKeyCode: 9 });
    const trapFocusOk = await cdp.eval('document.getElementById("ai-handoff-modal").contains(document.activeElement)');
    assert(trapFocusOk, 'Shift+Tab escaped #ai-handoff-modal focus trap!');
    await cdp.eval(`(() => {
      const btn = document.querySelector('#ai-handoff-card-revise .ai-handoff-copy-btn');
      if (btn) btn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 150));
    const copyNoticeText = await cdp.eval('document.getElementById("ai-handoff-copied-notice").textContent || ""');
    assert(copyNoticeText.trim().length > 0, 'Expected copy notice feedback after clicking AI handoff copy button!');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await new Promise((r) => setTimeout(r, 100));
    const afterEsc = await cdp.eval(`(() => ({
      modalOpen: document.getElementById('ai-handoff-backdrop').classList.contains('is-open'),
      focusedId: document.activeElement?.id || '',
      pinnedStillActive: document.querySelectorAll('#mn-search-list .mn-card.is-active').length > 0,
    }))()`);
    assert(!afterEsc.modalOpen, 'Escape did not close AI handoff modal!');
    assert(afterEsc.focusedId === 'btn-ai-handoff', `Focus did not return to #btn-ai-handoff, got ${afterEsc.focusedId}`);
    assert(afterEsc.pinnedStillActive, 'Closing modal with Escape leaked to unpin active note!');
    console.log('[OK] AI handoff modal focus trap, copy feedback, restoration, and layered Escape passed.');

    // Pin note + reload persistence (verifies P0-3 fix on _uiViewInitialized & beforeunload guard)
    await cdp.eval(`(() => { document.querySelector('#mn-search-list .mn-card .mn-card-head-btn').click(); })()`);
    await new Promise((r) => setTimeout(r, 250));
    cdp.resetErrors();
    await cdp.send('Page.reload', { ignoreCache: true });
    await cdp.waitFor('document.readyState === "complete" && document.querySelectorAll("#mn-search-list article").length > 0');
    await new Promise((r) => setTimeout(r, 350));
    assert(cdp.exceptions.length === 0, `Reload after pinning note threw exceptions: ${cdp.exceptions.join(' | ')}`);
    console.log(`[OK] Reload with pinned note completed with 0 exceptions (beforeunload dialogs handled: ${cdp.beforeUnloadCount || 0}).`);

    // Clear localStorage completely before opening saved_review.html to prove restoration comes from #review-state
    await cdp.eval('(() => { localStorage.clear(); })()');
    await closeTab(debugOrigin, tab);

    const verifyTab = await openTab(debugOrigin, pathToFileURL(savedHtmlPath).href);
    await verifyTab.cdp.waitFor('document.readyState === "complete" && document.querySelectorAll("#mn-search-list article").length > 0');
    await new Promise((r) => setTimeout(r, 250));
    assert(verifyTab.cdp.exceptions.length === 0, `Saved HTML threw exceptions: ${verifyTab.cdp.exceptions.join(' | ')}`);
    const xssFlag = await verifyTab.cdp.eval('window.__XSS');
    assert(xssFlag === undefined, 'STORED XSS TRIGGERED in self-saved HTML!');
    await verifyTab.cdp.eval(`(() => {
      document.getElementById('btn-mn-view-toggle').click();
      document.querySelector('.mn-view-btn[data-view="list"]').click();
      document.getElementById('btn-mn-status-toggle').click();
      document.querySelector('[data-status-filter="all"]').click();
    })()`);
    await verifyTab.cdp.waitFor('document.querySelectorAll("#mn-search-list .mn-card").length >= 4');
    const persistedState = await verifyTab.cdp.eval(`(() => {
      const cards = document.querySelectorAll('#mn-search-list .mn-card');
      return {
        c0Status: cards[0].dataset.status || '',
        c1Status: cards[1].dataset.status || '',
        c1Comment: cards[1].querySelector('.mn-memo-input').value,
      };
    })()`);
    assert(persistedState.c0Status === 'approved', `Expected card 0 approved, got ${JSON.stringify(persistedState)}`);
    assert(persistedState.c1Status === 'revise', `Expected card 1 revise, got ${JSON.stringify(persistedState)}`);
    assert(persistedState.c1Comment === hostileComment, `Comment corrupted on self-save! Got: ${persistedState.c1Comment}`);
    await closeTab(debugOrigin, verifyTab);
    console.log('[OK] P0-1 & P0-2 self-save round-trip (cleared localStorage, complete scripts, $$/$&/$3/XSS immunity, CLI read-review) passed.');

    // 3. Homepage docs/index.html + sandboxed iframe check (locale-independent)
    const homeTab = await openTab(debugOrigin, `${siteUrl}/index.html?lang=en`);
    await homeTab.cdp.waitFor('document.readyState === "complete"');
    await new Promise((r) => setTimeout(r, 350));
    const homeInfo = await homeTab.cdp.eval(`(() => {
      const f = document.getElementById('live-demo-frame');
      return {
        sandbox: f ? (f.getAttribute('sandbox') || '') : '',
        src: f ? f.getAttribute('src') : '',
        lang: document.documentElement.lang,
      };
    })()`);
    assert(homeInfo.sandbox.includes('allow-scripts') && !homeInfo.sandbox.includes('allow-same-origin'), `Unexpected iframe sandbox: ${homeInfo.sandbox}`);
    assert(homeInfo.lang === 'en', `Expected English homepage via ?lang=en, got ${homeInfo.lang}`);
    await homeTab.cdp.eval(`document.querySelector('.lang-option[data-lang="zh"]').click();`);
    const zhLang = await homeTab.cdp.eval('document.documentElement.lang');
    assert(zhLang === 'zh-Hans', `ZH toggle failed, got ${zhLang}`);
    await homeTab.cdp.eval(`document.querySelector('.lang-option[data-lang="en"]').click();`);
    const enLang = await homeTab.cdp.eval('document.documentElement.lang');
    assert(enLang === 'en', `EN toggle failed, got ${enLang}`);
    await homeTab.cdp.eval(`document.querySelector('.stage-tab[data-demo-idx="1"]').click();`);
    const src1 = await homeTab.cdp.eval('document.getElementById("live-demo-frame").getAttribute("src")');
    assert(src1 === './demo-business.html' || src1.startsWith('./demo-business.html?embed=1'), `Expected ./demo-business.html (optionally with ?embed=1), got ${src1}`);
    await new Promise((r) => setTimeout(r, 350));
    assert(homeTab.cdp.exceptions.length === 0, `Homepage threw exceptions: ${homeTab.cdp.exceptions.join(' | ')}`);
    const homeErrs = realConsoleErrors(homeTab.cdp.consoleErrors);
    assert(homeErrs.length === 0, `Homepage / sandboxed iframe console errors: ${homeErrs.join(' | ')}`);
    await closeTab(debugOrigin, homeTab);
    console.log('[OK] Homepage docs/index.html + sandboxed iframe verified with 0 errors.');

    console.log('All headless Chrome E2E tests passed.');
  } finally {
    server.close();
    try { proc.kill('SIGKILL'); } catch (_) {}
    if (proc.exitCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        proc.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (_) {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
