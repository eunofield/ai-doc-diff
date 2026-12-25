/* Eunofield Share & Support modal: copy blurb above preview, pick amount to reveal Afdian QR. */
(function () {
  var SUPPORT_URL = "https://eunofield.com/support";
  var HOME_URL = "https://eunofield.com";
  var GITHUB_URL = "https://github.com/eunofield/ai-doc-diff";
  var PLAN_ID = "bdbeae66fe7c11f1b70552540083324c";
  var TIERS = [
    { amount: 1, sku: "bdc12c7cfe7c11f1835552540083324c" },
    { amount: 5, sku: "bdc36c3afe7c11f19ad052540083324c" },
    { amount: 10, sku: "bdc54af0fe7c11f196cc52540083324c" }
  ];
  var COPY = {
    zh: {
      dialogLabel: "支持作者",
      title: "♡ 支持作者",
      shareTitle: "推荐本工具",
      shareDesc: "纯本机运行、无广告，个人与学术非商业使用免费。请放心分享：以下仅复制工具介绍与项目主页链接，不含你的任何文稿内容与个人信息。",
      blurbLabel: "推荐语（含主页链接）",
      blurb: "推荐一个本地运行的免费工具「AI Doc Diff · 文稿对照」：用 AI 改论文或长文时，一眼看清它每一轮改了什么、有没有动到不想改的地方，还能在旁边写批注并一键生成 AI 交接指令。文档不上传，个人与学术使用免费：https://diff.eunofield.com",
      copyBtn: "一键复制推荐语",
      copiedBtn: "已复制，可直接粘贴发送 ✓",
      starTitle: "去 GitHub 项目主页点个星，让更多人看到",
      starDesc: "如果这个工具对你有帮助，感谢去 GitHub 项目主页点个星，免费就能帮更多人发现这个工具。",
      starBtn: "☆ 去 GitHub 点个 Star ↗",
      starHint: "不熟悉 GitHub 也没关系：打开页面后登录账号（可用邮箱免费注册），点击页面右上角的 ☆ Star 按钮即可。",
      supportTitle: "自愿支持作者",
      supportDescPrefix: "也非常感谢你的随心赞赏。这份支持不仅是对工具开发的鼓励，也能让作者有更多精力持续运营其他内容、开发更多免费的实用工具，让更多人受益。了解同作者的其他作品，欢迎访问 ",
      supportDescSuffix: "。",
      supportPickHint: "选择赞赏金额，点击后显示支付二维码：",
      amountGroup: "赞赏金额",
      customBtn: "其他金额 ↗",
      payHint: function (amt) { return "已选 ¥" + amt + "（单次赞赏），微信 / 支付宝扫码支付："; },
      openBtn: "前往爱发电支付 ↗",
      brandText: "Eunofield · 晴旷之野 ↗"
    },
    en: {
      dialogLabel: "Support the author",
      title: "♡ Support the author",
      shareTitle: "Share this tool",
      shareDesc: "Runs locally with no uploads or ads, and free for personal and academic noncommercial use. Safe to share: this only copies the tool blurb and homepage link below, with none of your document content or personal information.",
      blurbLabel: "Shareable blurb (with homepage link)",
      blurb: "Check out AI Doc Diff, a local-first review tool for AI-assisted writing: see every change side by side, catch unintended edits, leave margin notes, and copy a ready-to-send handoff prompt back to your AI. No uploads, free for personal and academic use: https://diff.eunofield.com",
      copyBtn: "Copy blurb & link",
      copiedBtn: "Copied, ready to paste ✓",
      starTitle: "Star the project on GitHub",
      starDesc: "If this tool has been helpful, thank you for starring it on GitHub. It is a free way to help more people discover it.",
      starBtn: "☆ Star on GitHub ↗",
      starHint: "New to GitHub? Open the page, sign in (or register free with an email), and click the ☆ Star button in the top right.",
      supportTitle: "Voluntary support",
      supportDescPrefix: "Your voluntary support is also deeply appreciated. It encourages this work and gives the author more time and energy to run ongoing projects and build more free, practical tools for others. Explore more works by the same author at ",
      supportDescSuffix: ".",
      supportPickHint: "Choose an amount to show the payment QR code:",
      amountGroup: "Support amount",
      customBtn: "Other ↗",
      payHint: function (amt) { return "Selected ¥" + amt + " (one-time). Scan with WeChat or Alipay to pay:"; },
      openBtn: "Open Afdian checkout ↗",
      brandText: "Eunofield · 晴旷之野 ↗"
    }
  };

  var script = document.currentScript;
  var qrAttr = (script && script.getAttribute("data-qr")) || "afdian-qr-5.png";
  var qrBase = qrAttr.replace(/[^/]*$/, "");
  var overlay = null;
  var selected = null;
  var currentMode = "support";
  var copyTimer = null;

  function currentLang() {
    var lang = (document.documentElement.lang || "zh").toLowerCase();
    return lang.indexOf("en") === 0 ? "en" : "zh";
  }

  function orderUrl(tier) {
    return (
      "https://afdian.com/order/create?product_type=1&plan_id=" + PLAN_ID +
      "&sku=%5B%7B%22sku_id%22%3A%22" + tier.sku +
      "%22%2C%22count%22%3A1%7D%5D&viokrz_ex=0"
    );
  }

  function select(tier) {
    selected = tier;
    if (!overlay) return;
    var panel = overlay.querySelector(".ef-qr-pay-panel");
    var btns = overlay.querySelectorAll(".ef-qr-amount");
    for (var i = 0; i < btns.length; i++) {
      var active = !!tier && Number(btns[i].getAttribute("data-amount")) === tier.amount;
      btns[i].classList.toggle("is-active", active);
      btns[i].setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (!tier) {
      if (panel) panel.classList.remove("is-open");
      return;
    }
    var t = COPY[currentLang()];
    var img = overlay.querySelector(".ef-qr-img");
    if (img) {
      img.src = qrBase + "afdian-qr-" + tier.amount + ".png?v=20261224g";
      img.alt = "Eunofield · 晴旷之野 ¥" + tier.amount + " Afdian QR";
    }
    var hint = overlay.querySelector(".ef-qr-pay-hint");
    if (hint) hint.textContent = t.payHint(tier.amount);
    var btn = overlay.querySelector(".ef-qr-btn");
    if (btn) btn.href = orderUrl(tier);
    if (panel) panel.classList.add("is-open");
  }

  function syncCopy() {
    if (!overlay) return;
    var t = COPY[currentLang()];
    var isShare = currentMode === "share";
    overlay.setAttribute("aria-label", isShare ? t.shareTitle : t.dialogLabel);
    overlay.querySelector(".ef-qr-title").textContent = isShare ? t.shareTitle : t.title;
    var paneShare = overlay.querySelector('[data-pane="share"]');
    var paneSupport = overlay.querySelector('[data-pane="support"]');
    if (paneShare) paneShare.style.display = isShare ? "" : "none";
    if (paneSupport) paneSupport.style.display = isShare ? "none" : "";
    overlay.querySelector('[data-ss="shareDesc"]').textContent = t.shareDesc;
    overlay.querySelector('[data-ss="blurbLabel"]').textContent = t.blurbLabel;
    overlay.querySelector('[data-ss="blurb"]').textContent = t.blurb;
    var copyBtn = overlay.querySelector(".ef-qr-copy-btn");
    if (copyBtn && !copyBtn.classList.contains("is-copied")) {
      copyBtn.textContent = t.copyBtn;
    }
    overlay.querySelector('[data-ss="starTitle"]').textContent = t.starTitle;
    overlay.querySelector('[data-ss="starDesc"]').textContent = t.starDesc;
    overlay.querySelector('[data-ss="starBtn"]').textContent = t.starBtn;
    overlay.querySelector('[data-ss="starHint"]').textContent = t.starHint;
    overlay.querySelector('[data-ss="supportTitle"]').textContent = t.supportTitle;
    overlay.querySelector('[data-ss="supportDesc"]').innerHTML =
      t.supportDescPrefix +
      '<a data-no-qr="1" target="_blank" rel="noopener noreferrer" href="' + HOME_URL + '">' + t.brandText + "</a>" +
      t.supportDescSuffix;
    overlay.querySelector('[data-ss="supportPickHint"]').textContent = t.supportPickHint;
    overlay.querySelector(".ef-qr-amounts").setAttribute("aria-label", t.amountGroup);
    overlay.querySelector(".ef-qr-custom").textContent = t.customBtn;
    overlay.querySelector(".ef-qr-btn").textContent = t.openBtn;
    if (selected) {
      overlay.querySelector(".ef-qr-pay-hint").textContent = t.payHint(selected.amount);
    }
  }

  function copyBlurb() {
    if (!overlay) return;
    var t = COPY[currentLang()];
    var btn = overlay.querySelector(".ef-qr-copy-btn");
    var text = t.blurb;
    var done = function () {
      if (!btn) return;
      btn.textContent = t.copiedBtn;
      btn.classList.add("is-copied");
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(function () {
        btn.textContent = COPY[currentLang()].copyBtn;
        btn.classList.remove("is-copied");
      }, 2400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text, done);
      });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (_) {}
    document.body.removeChild(ta);
  }

  function build() {
    overlay = document.createElement("div");
    overlay.className = "ef-qr-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    var amounts = TIERS.map(function (t) {
      return '<button type="button" class="ef-qr-amount" data-amount="' + t.amount +
        '" aria-pressed="false">¥' + t.amount + "</button>";
    }).join("") +
      '<a class="ef-qr-custom" data-no-qr="1" href="' + SUPPORT_URL + '" target="_blank" rel="noopener noreferrer"></a>';
    overlay.innerHTML =
      '<div class="ef-qr-card">' +
      '<button type="button" class="ef-qr-close" aria-label="关闭 Close">&times;</button>' +
      '<h2 class="ef-qr-title"></h2>' +
      '<div data-pane="share">' +
      '<p class="ef-qr-sub" data-ss="shareDesc"></p>' +
      '<div class="ef-qr-sec-head">' +
      '<span class="ef-qr-blurb-label" data-ss="blurbLabel"></span>' +
      '<button type="button" class="ef-qr-copy-btn"></button>' +
      "</div>" +
      '<div class="ef-qr-blurb" data-ss="blurb"></div>' +
      "</div>" +
      '<div data-pane="support">' +
      '<h3 class="ef-qr-sec-title" data-ss="starTitle" style="margin-bottom:6px"></h3>' +
      '<p class="ef-qr-sub" data-ss="starDesc"></p>' +
      '<div class="ef-qr-star-row">' +
      '<a class="ef-qr-star-btn" data-no-qr="1" data-ss="starBtn" href="' + GITHUB_URL + '" target="_blank" rel="noopener noreferrer"></a>' +
      "</div>" +
      '<p class="ef-qr-star-hint" data-ss="starHint" style="margin:6px 0 0;display:block"></p>' +
      '<div class="ef-qr-divider" aria-hidden="true"></div>' +
      '<h3 class="ef-qr-sec-title" data-ss="supportTitle" style="margin-bottom:6px"></h3>' +
      '<p class="ef-qr-sub" data-ss="supportDesc"></p>' +
      '<p class="ef-qr-sub" data-ss="supportPickHint" style="margin-bottom:8px"></p>' +
      '<div class="ef-qr-amounts" role="group">' + amounts + "</div>" +
      '<div class="ef-qr-pay-panel">' +
      '<img class="ef-qr-img" width="136" height="136" alt="">' +
      '<div class="ef-qr-pay-body">' +
      '<p class="ef-qr-pay-hint"></p>' +
      '<a class="ef-qr-btn" data-no-qr="1" target="_blank" rel="noopener noreferrer"></a>' +
      "</div>" +
      "</div>" +
      "</div>" +
      "</div>";
    overlay.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".ef-qr-copy-btn")) {
        copyBlurb();
        return;
      }
      var amt = e.target.closest && e.target.closest(".ef-qr-amount");
      if (amt) {
        var n = Number(amt.getAttribute("data-amount"));
        if (selected && selected.amount === n) {
          select(null);
          return;
        }
        for (var i = 0; i < TIERS.length; i++) {
          if (TIERS[i].amount === n) select(TIERS[i]);
        }
        return;
      }
      if (e.target === overlay || e.target.closest(".ef-qr-close")) close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });
    document.body.appendChild(overlay);
    syncCopy();
    select(null);
  }

  function open(mode) {
    currentMode = mode === "share" ? "share" : "support";
    if (!overlay) build();
    else syncCopy();
    select(null);
    overlay.classList.add("is-open");
    var c = overlay.querySelector(".ef-qr-close");
    if (c) c.focus();
  }

  function close() {
    if (overlay) overlay.classList.remove("is-open");
  }

  document.addEventListener("click", function (e) {
    var shareEl = e.target.closest && e.target.closest("[data-open-share]");
    if (shareEl) {
      e.preventDefault();
      e.stopPropagation();
      open("share");
      return;
    }
    var a = e.target.closest && e.target.closest("a, [data-open-support]");
    if (!a || a.hasAttribute("data-no-qr")) return;
    var href = a.href || a.getAttribute("href") || "";
    if (
      a.hasAttribute("data-open-support") ||
      href.indexOf("eunofield.com/support") !== -1 ||
      /(^|\/)support\.html$/.test(href) ||
      href.indexOf("afdian.com/a/eunofield") !== -1 ||
      href.indexOf("afdian.com/item/") !== -1
    ) {
      e.preventDefault();
      e.stopPropagation();
      open("support");
    }
  }, true);
})();
