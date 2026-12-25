// Gentle, non-blocking support reminder after sustained usage (>= 14 days and >= 5 opens)
(function () {
  "use strict";

  // Never show inside embedded iframe demos
  try {
    if (window.self !== window.top) return;
  } catch (_) {
    return;
  }

  var STORAGE_KEY = "eunofield_ai_doc_diff_usage_v1";
  var MIN_DAYS = 14;
  var MIN_OPENS = 5;
  var SNOOZE_DAYS = 30;
  var DAY_MS = 24 * 60 * 60 * 1000;

  var state = null;
  try {
    var raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) state = JSON.parse(raw);
  } catch (_) {
    return;
  }

  var now = Date.now();
  if (!state || typeof state !== "object") {
    state = { firstSeen: now, opens: 0, dismissed: false, snoozeUntil: 0 };
  }
  state.opens = (Number(state.opens) || 0) + 1;
  if (!state.firstSeen) state.firstSeen = now;

  function save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }
  save();

  try {
    if (window.localStorage.getItem("ai_doc_diff_support_folded_v1") === "1") return;
  } catch (_) {}
  if (state.dismissed) return;
  if (state.snoozeUntil && now < state.snoozeUntil) return;
  if (state.opens < MIN_OPENS) return;
  if (now - state.firstSeen < MIN_DAYS * DAY_MS) return;

  function mountBar() {
    if (document.getElementById("euno-support-bar")) return;
    var bar = document.createElement("aside");
    bar.id = "euno-support-bar";
    bar.className = "euno-support-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "支持项目");

    var text = document.createElement("div");
    text.className = "euno-support-text";
    text.textContent =
      "AI Doc Diff · 文稿对照已陪伴你完成多次文稿审校。如果觉得有帮助，感谢去 GitHub 点星或随心赞赏，也可以到 Eunofield · 晴旷之野了解同作者的更多作品。";

    var actions = document.createElement("div");
    actions.className = "euno-support-actions";

    var supportLink = document.createElement("a");
    supportLink.className = "euno-support-btn is-primary";
    supportLink.href = "https://eunofield.com/support";
    supportLink.target = "_blank";
    supportLink.rel = "noopener noreferrer";
    supportLink.textContent = "支持与了解 Eunofield 晴旷之野 ↗";

    var laterBtn = document.createElement("button");
    laterBtn.type = "button";
    laterBtn.className = "euno-support-dismiss";
    laterBtn.textContent = "以后再说";
    laterBtn.addEventListener("click", function () {
      state.snoozeUntil = Date.now() + SNOOZE_DAYS * DAY_MS;
      save();
      bar.hidden = true;
    });

    var neverBtn = document.createElement("button");
    neverBtn.type = "button";
    neverBtn.className = "euno-support-dismiss";
    neverBtn.textContent = "不再提示";
    neverBtn.addEventListener("click", function () {
      state.dismissed = true;
      save();
      bar.hidden = true;
    });

    actions.appendChild(supportLink);
    actions.appendChild(laterBtn);
    actions.appendChild(neverBtn);
    bar.appendChild(text);
    bar.appendChild(actions);
    document.body.appendChild(bar);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountBar);
  } else {
    mountBar();
  }
})();
