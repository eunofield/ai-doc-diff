/* === Interactive Figure Diff Widget & Click-to-Zoom Lightbox === */
(function () {
  var lbEl = null;
  var lbState = { modes: [], idx: 0 };

  function ensureLightbox() {
    if (lbEl) return lbEl;
    lbEl = document.createElement('div');
    lbEl.id = 'fig-lightbox';
    lbEl.setAttribute('role', 'dialog');
    lbEl.setAttribute('aria-modal', 'true');
    lbEl.setAttribute('aria-label', '插图放大对照');
    lbEl.innerHTML =
      '<div class="fig-lb-bar">' +
        '<div class="fig-lb-modes" id="fig-lb-modes"></div>' +
        '<div class="fig-lb-right">' +
          '<span class="fig-lb-hint" id="fig-lb-hint">方向键切换视角，Esc 关闭</span>' +
          '<button type="button" class="fig-lb-close" id="fig-lb-close">关闭</button>' +
        '</div>' +
      '</div>' +
      '<div class="fig-lb-stage" id="fig-lb-stage"><img id="fig-lb-img" alt=""></div>';
    document.body.appendChild(lbEl);

    lbEl.addEventListener('click', function (e) {
      if (e.target === lbEl || e.target.id === 'fig-lb-stage' || e.target.id === 'fig-lb-close') {
        closeLightbox();
        return;
      }
      var btn = e.target.closest('.fig-lb-mode');
      if (btn) {
        var i = parseInt(btn.getAttribute('data-lb-idx') || '0', 10);
        setLightboxIdx(i);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!lbEl || !lbEl.classList.contains('is-open')) return;
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowRight' && lbState.modes.length > 1) {
        e.preventDefault();
        setLightboxIdx((lbState.idx + 1) % lbState.modes.length);
      } else if (e.key === 'ArrowLeft' && lbState.modes.length > 1) {
        e.preventDefault();
        setLightboxIdx((lbState.idx - 1 + lbState.modes.length) % lbState.modes.length);
      }
    });
    return lbEl;
  }

  function setLightboxIdx(idx) {
    if (!lbState.modes.length) return;
    lbState.idx = Math.max(0, Math.min(idx, lbState.modes.length - 1));
    var item = lbState.modes[lbState.idx];
    var img = document.getElementById('fig-lb-img');
    if (img) {
      img.src = item.src;
      img.alt = item.label || '';
    }
    var btns = document.querySelectorAll('#fig-lb-modes .fig-lb-mode');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', i === lbState.idx);
    }
  }

  function openLightbox(modes, startIdx) {
    if (!modes || !modes.length) return;
    ensureLightbox();
    lbState.modes = modes;
    var modesEl = document.getElementById('fig-lb-modes');
    var hintEl = document.getElementById('fig-lb-hint');
    if (modesEl) {
      modesEl.innerHTML = modes.map(function (m, i) {
        return '<button type="button" class="fig-lb-mode" data-lb-idx="' + i + '">' + m.label + '</button>';
      }).join('');
      modesEl.style.display = modes.length > 1 ? 'inline-flex' : 'none';
    }
    if (hintEl) {
      hintEl.textContent = modes.length > 1 ? '左右方向键切换视角，Esc 关闭' : 'Esc 关闭';
    }
    setLightboxIdx(startIdx || 0);
    lbEl.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    if (!lbEl) return;
    lbEl.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function collectWidgetModes(widget, clickedImg) {
    var modes = [];
    var hiImg = widget.querySelector('[data-fig-pane="highlight"] img');
    var oldImg = widget.querySelector('.mp-fig-img-old');
    var newImg = widget.querySelector('.mp-fig-img-new');
    if (hiImg && hiImg.getAttribute('src')) {
      modes.push({ key: 'highlight', label: '差异高亮', src: hiImg.getAttribute('src') });
    }
    if (oldImg && oldImg.getAttribute('src')) {
      modes.push({ key: 'old', label: '修改前', src: oldImg.getAttribute('src') });
    }
    if (newImg && newImg.getAttribute('src')) {
      modes.push({ key: 'new', label: '修改后', src: newImg.getAttribute('src') });
    }
    var startIdx = 0;
    if (clickedImg) {
      if (clickedImg.classList.contains('mp-fig-img-old')) {
        startIdx = modes.findIndex(function (m) { return m.key === 'old'; });
      } else if (clickedImg.classList.contains('mp-fig-img-new')) {
        startIdx = modes.findIndex(function (m) { return m.key === 'new'; });
      } else {
        startIdx = modes.findIndex(function (m) { return m.key === 'highlight'; });
      }
      if (startIdx < 0) startIdx = 0;
    }
    return { modes: modes, startIdx: startIdx };
  }

  document.addEventListener('click', function (e) {
    var tab = e.target.closest('.mp-fig-tab');
    if (tab) {
      var widget = tab.closest('.mp-fig-diff-widget');
      if (!widget) return;
      var mode = tab.getAttribute('data-fig-mode');
      var tabs = widget.querySelectorAll('.mp-fig-tab');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].classList.toggle('is-active', tabs[i] === tab);
      }
      var panes = widget.querySelectorAll('.mp-fig-pane');
      for (var j = 0; j < panes.length; j++) {
        panes[j].classList.toggle('is-active', panes[j].getAttribute('data-fig-pane') === mode);
      }
      return;
    }

    var zoomBtn = e.target.closest('.mp-fig-zoom-btn');
    if (zoomBtn) {
      var w = zoomBtn.closest('.mp-fig-diff-widget');
      if (w) {
        var info = collectWidgetModes(w, null);
        openLightbox(info.modes, info.startIdx);
      }
      return;
    }

    var img = e.target.closest('.mp-fig-diff-widget img, .mp-fig-visual img');
    if (img && img.getAttribute('src')) {
      var parentWidget = img.closest('.mp-fig-diff-widget');
      if (parentWidget) {
        var wInfo = collectWidgetModes(parentWidget, img);
        openLightbox(wInfo.modes, wInfo.startIdx);
      } else {
        openLightbox([{ key: 'single', label: img.getAttribute('alt') || '插图', src: img.getAttribute('src') }], 0);
      }
    }
  });

  document.addEventListener('input', function (e) {
    var range = e.target.closest('.mp-fig-swipe-range');
    if (!range) return;
    var swipe = range.closest('.mp-fig-swipe');
    if (swipe) {
      swipe.style.setProperty('--swipe', range.value + '%');
    }
  });
})();
