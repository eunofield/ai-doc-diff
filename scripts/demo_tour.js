if (window.location.search.indexOf("embed=1") !== -1) { document.body.classList.add("is-embed"); }
(function () {
  var calloutEl = null;
  var beaconEl = null;
  var activeAnchor = null;
  var activeBeaconTarget = null;
  var rafId = 0;

  function removeCallout() {
    if (calloutEl && calloutEl.parentNode) calloutEl.parentNode.removeChild(calloutEl);
    calloutEl = null;
    if (beaconEl && beaconEl.parentNode) beaconEl.parentNode.removeChild(beaconEl);
    beaconEl = null;
    activeAnchor = null;
    activeBeaconTarget = null;
  }
  function closeHandoffIfOpen() {
    var bd = document.getElementById("ai-handoff-backdrop");
    var cls = document.getElementById("ai-handoff-close");
    if (bd && (bd.classList.contains("open") || bd.style.display === "flex" || getComputedStyle(bd).display !== "none")) {
      if (cls) cls.click();
    }
  }
  function clearSpotlights() {
    var els = document.querySelectorAll(".tour-spotlight");
    for (var i = 0; i < els.length; i++) els[i].classList.remove("tour-spotlight");
    removeCallout();
  }
  function placeElements() {
    if (!calloutEl || !activeAnchor) return;
    var rect = activeAnchor.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var popW = calloutEl.offsetWidth || 350;
    var popH = calloutEl.offsetHeight || 150;
    var gap = 12;
    var pad = 12;
    var top, left;

    if (rect.left > vw * 0.52 && rect.left - popW - gap >= pad) {
      left = rect.left - popW - gap;
      top = rect.top + (rect.height - popH) / 2;
    } else if (rect.bottom + gap + popH <= vh - pad) {
      top = rect.bottom + gap;
      left = rect.left + rect.width / 2 - popW / 2;
    } else if (rect.top - gap - popH >= pad) {
      top = rect.top - gap - popH;
      left = rect.left + rect.width / 2 - popW / 2;
    } else if (rect.right + gap + popW <= vw - pad) {
      left = rect.right + gap;
      top = rect.top + (rect.height - popH) / 2;
    } else {
      top = vh - popH - pad;
      left = (vw - popW) / 2;
    }

    left = Math.max(pad, Math.min(left, vw - popW - pad));
    top = Math.max(pad, Math.min(top, vh - popH - pad));
    calloutEl.style.left = Math.round(left) + "px";
    calloutEl.style.top = Math.round(top) + "px";

    if (beaconEl && activeBeaconTarget) {
      var br = activeBeaconTarget.getBoundingClientRect();
      var bx = Math.max(8, Math.min(br.right - 2, vw - 8));
      var by = Math.max(8, Math.min(br.top + 2, vh - 8));
      beaconEl.style.left = Math.round(bx) + "px";
      beaconEl.style.top = Math.round(by) + "px";
      beaconEl.style.display = (br.bottom < 0 || br.top > vh) ? "none" : "block";
    }
  }
  function schedulePlace() {
    if (rafId || !calloutEl) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      placeElements();
    });
  }
  window.addEventListener("scroll", schedulePlace, true);
  window.addEventListener("resize", schedulePlace);

  function showCallout(d, anchorEl, beaconTarget) {
    removeCallout();
    if (!d || !d.body) return;
    activeAnchor = anchorEl || document.body;
    activeBeaconTarget = beaconTarget || anchorEl || null;

    if (activeBeaconTarget) {
      var dot = document.createElement("div");
      dot.className = "tour-beacon";
      dot.setAttribute("aria-hidden", "true");
      document.body.appendChild(dot);
      beaconEl = dot;
    }

    var el = document.createElement("div");
    el.className = "tour-callout";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-live", "polite");

    var head = document.createElement("div");
    head.className = "tour-callout-head";
    if (d.stepNum && d.total) {
      var badge = document.createElement("span");
      badge.className = "tour-callout-badge";
      badge.textContent = d.stepNum + " / " + d.total;
      head.appendChild(badge);
    }
    if (d.title) {
      var ttl = document.createElement("span");
      ttl.className = "tour-callout-title";
      ttl.textContent = d.title;
      head.appendChild(ttl);
    }
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "tour-callout-close";
    closeBtn.textContent = "✕";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", function () {
      clearSpotlights();
      closeHandoffIfOpen();
      try { window.parent.postMessage({ type: "ai-doc-diff-tour-dismiss" }, "*"); } catch (_) {}
    });
    head.appendChild(closeBtn);

    var body = document.createElement("div");
    body.className = "tour-callout-body";
    body.textContent = d.body;

    var foot = document.createElement("div");
    foot.className = "tour-callout-foot";
    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "tour-callout-nav";
    prevBtn.textContent = d.prevLabel || "上一步";
    prevBtn.disabled = !!d.isFirst;
    prevBtn.addEventListener("click", function () {
      try { window.parent.postMessage({ type: "ai-doc-diff-tour-nav", dir: "prev" }, "*"); } catch (_) {}
    });
    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "tour-callout-nav is-primary";
    nextBtn.textContent = d.nextLabel || (d.isLast ? "完成引导" : "下一步");
    nextBtn.addEventListener("click", function () {
      try { window.parent.postMessage({ type: "ai-doc-diff-tour-nav", dir: d.isLast ? "done" : "next" }, "*"); } catch (_) {}
    });
    foot.appendChild(prevBtn);
    foot.appendChild(nextBtn);

    el.appendChild(head);
    el.appendChild(body);
    el.appendChild(foot);
    document.body.appendChild(el);
    calloutEl = el;

    placeElements();
    setTimeout(placeElements, 220);
    setTimeout(placeElements, 480);
  }

  function spotlight(el, doScroll) {
    if (!el) return;
    el.classList.add("tour-spotlight");
    if (doScroll && el.scrollIntoView) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  window.addEventListener("message", function (ev) {
    var d = ev && ev.data;
    if (!d || d.type !== "ai-doc-diff-tour") return;
    clearSpotlights();
    if (d.step === "clear") {
      closeHandoffIfOpen();
      return;
    }
    closeHandoffIfOpen();

    if (d.step === "layout") {
      var splitBtn = document.querySelector('#tb-layout-menu [data-layout="split"]');
      if (splitBtn) splitBtn.click();
      window.scrollTo({ top: 0, behavior: "smooth" });
      var layoutBtn = document.getElementById("btn-layout-toggle");
      spotlight(layoutBtn, false);
      showCallout(d, layoutBtn, layoutBtn);
    } else if (d.step === "accept") {
      var uniBtn = document.querySelector('#tb-layout-menu [data-layout="unified"]');
      if (uniBtn) uniBtn.click();
      setTimeout(function () {
        var card = document.querySelector(".mn-card:not(.is-approved):not(.is-accepted)") || document.querySelector(".mn-card");
        var accBtn = card ? (card.querySelector(".mn-act-approve") || card) : null;
        spotlight(card, true);
        showCallout(d, accBtn || card, accBtn || card);
      }, 150);
    } else if (d.step === "jump") {
      var uniBtn2 = document.querySelector('#tb-layout-menu [data-layout="unified"]');
      if (uniBtn2) uniBtn2.click();
      setTimeout(function () {
        var jmp = document.querySelector(".mn-jump, .mn-jump-btn, [class*='mn-jump'] button, a[class*='mn-jump']");
        var card = jmp ? (jmp.closest(".mn-card") || jmp) : document.querySelector(".mn-card");
        spotlight(card, true);
        showCallout(d, jmp || card, jmp || card);
      }, 160);
    } else if (d.step === "table") {
      var uniBtn3 = document.querySelector('#tb-layout-menu [data-layout="unified"]');
      if (uniBtn3) uniBtn3.click();
      setTimeout(function () {
        var tbl = document.querySelector("main table, .diff-body table, table");
        var target = tbl || document.querySelector(".mn-card");
        spotlight(target, true);
        showCallout(d, target, target);
      }, 160);
    } else if (d.step === "handoff") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      var saveBtn = document.getElementById("btn-save-review");
      var hBtn = document.getElementById("btn-ai-handoff");
      spotlight(saveBtn, false);
      spotlight(hBtn, false);
      showCallout(d, hBtn || saveBtn, hBtn || saveBtn);
    }
  });
  function notifyReady() {
    try { window.parent.postMessage({ type: "ai-doc-diff-demo-ready" }, "*"); } catch (_) {}
  }
  if (document.readyState === "complete") notifyReady();
  else window.addEventListener("load", notifyReady);
})();
