/**
 * 活动长海报 · 页面编排（唯一与 DOM/音频交互的入口之一）
 *
 * 串链：读表单 → parse.parseInput → draw.computeSize → draw.drawPoster →
 *       卷轴展开动效 + 墨迹光晕 + 古琴泛音音效 → export.downloadPoster
 *
 * 依赖全局 Poster.{parse,draw,export,themes,constants}，由 poster.html 按序加载。
 */
'use strict';

(function () {
  var P = window.Poster;
  if (!P) { console.error('Poster 命名空间未加载'); return; }

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('poster');
  var ctx = canvas.getContext('2d');

  var state = {
    theme: 'jade',
    brandPreset: 'jizhang',
    codeMode: 'enterprise',
    clean: false,
    sound: true,
    uploadData: null,
    uploadImage: null,
    minicodeImage: null,
    lastSize: null,
    renderedOnce: false,
    audioCtx: null,
    actionNudgeShown: false
  };

  // ---------- 预加载小程序码 ----------
  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function boot() {
    // minicode.b64.js 导出对象 { MINICODE_DATA_URL, MINICODE_B64, ... } 挂到 window.Poster.minicode
    var mini = window.Poster && window.Poster.minicode;
    var dataUrl = (mini && mini.MINICODE_DATA_URL) || (mini && mini.MINICODE_B64 ? 'data:image/jpeg;base64,' + mini.MINICODE_B64 : '') || window.MINICODE_B64 || '';
    if (dataUrl) {
      loadImage(dataUrl).then(function (img) {
        state.minicodeImage = img;
        // 图片异步加载完：如果已经生成过海报，补画一次，避免"手快先生成得到无码海报"
        if (img && state.renderedOnce) render(false);
      });
    }
    bind();
    applyBrandPreset('jizhang');
    renderCodeLib();
    renderHistory();
    renderTemplates();
    renderTemplates();

    var q = P.parse.parseQuery((window.location && window.location.search) || '');
    if (q && (q.text || q.title)) {
      // skill / 分享链接预填：把查询参数写进表单，再生成
      applyQuery(q);
    } else {
      // 首屏给一段示例，方便直接看效果
      $('text').value = '远景记账 1.4.0 上线\n自然语言记账，说一句话就记上\n时间：2026年12月20日 20:00\n地点：线上直播\n免费领取一份《记账启动清单》';
    }
    updateParseHint();
    render(true);
  }

  // ---------- 事件绑定 ----------
  function bind() {
    // 主题
    Array.prototype.forEach.call(document.querySelectorAll('#themeChips .chip'), function (chip) {
      chip.addEventListener('click', function () {
        state.theme = chip.getAttribute('data-theme');
        Array.prototype.forEach.call(document.querySelectorAll('#themeChips .chip'), function (c) {
          var on = c === chip;
          c.classList.toggle('active', on);
          c.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        render(false);
      });
    });

    // 码类型
    $('codeMode').addEventListener('change', function (e) {
      state.codeMode = e.target.value;
      $('urlRow').style.display = state.codeMode === 'url' ? 'block' : 'none';
      $('uploadRow').style.display = state.codeMode === 'upload' ? 'block' : 'none';
      render(false);
    });

    $('codeUrl').addEventListener('input', function () {
      if (state.codeMode === 'url') render(false);
    });

    $('codeImage').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) { state.uploadData = null; state.uploadImage = null; return; }
      if (f.size > 2 * 1024 * 1024) {
        setStatus('图片超过 2MB，请换一张', true);
        e.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        state.uploadData = reader.result;
        loadImage(reader.result).then(function (img) { state.uploadImage = img; render(false); });
      };
      reader.readAsDataURL(f);
    });

    $('clean').addEventListener('change', function (e) { state.clean = e.target.checked; render(false); });
    $('sound').addEventListener('change', function (e) { state.sound = e.target.checked; });

    ['text', 'f-title', 'f-subtitle', 'f-time', 'f-place', 'f-price', 'f-cta', 'f-action'].forEach(function (id) {
      $(id).addEventListener('input', updateParseHint);
    });
    $('f-action').addEventListener('input', function () {
      var h = $('actionHint');
      if (h) h.textContent = '';
    });

    // 品牌预设与自定义
    $('brandPreset').addEventListener('change', function (e) {
      var v = e.target.value;
      if (v === 'custom') { state.brandPreset = 'custom'; }
      else { applyBrandPreset(v); }
      render(false);
    });
    ['brandName', 'brandSub', 'brandTagline', 'footerText'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        state.brandPreset = 'custom';
        $('brandPreset').value = 'custom';
        render(false);
      });
    });

    // 码库选择（事件委托）
    $('codeLib').addEventListener('click', function (e) {
      var del = e.target.getAttribute && e.target.getAttribute('data-del-id');
      if (del) { P.store.deleteCode(del); renderCodeLib(); return; }
      var btn = e.target.closest ? e.target.closest('[data-code-id]') : null;
      if (btn) applyCode(btn.getAttribute('data-code-id'));
    });
    $('saveCodeBtn').addEventListener('click', saveCurrentCode);

    // 生成记录（事件委托）
    $('historyList').addEventListener('click', function (e) {
      var item = e.target.closest ? e.target.closest('.hist-item') : null;
      if (!item) return;
      var id = item.getAttribute('data-hist-id');
      if (e.target.hasAttribute('data-del-hist')) { P.store.removeHistory(id); renderHistory(); return; }
      if (e.target.hasAttribute('data-save-tpl')) { saveTemplateFromHistory(id); return; }
      if (e.target.hasAttribute('data-load')) {
        var h = P.store.listHistory().filter(function (x) { return x.id === id; })[0];
        if (h) applyInputToForm(h.input);
      }
    });

    // 我的模板（事件委托：套用 / 删）
    if ($('tplList')) {
      $('tplList').addEventListener('click', function (e) {
        var item = e.target.closest ? e.target.closest('.hist-item') : null;
        if (!item) return;
        var id = item.getAttribute('data-tpl-id');
        if (e.target.hasAttribute('data-del-tpl')) { P.store.deleteTemplate(id); renderTemplates(); return; }
        if (e.target.hasAttribute('data-use-tpl')) {
          var t = P.store.listTemplates().filter(function (x) { return x.id === id; })[0];
          if (t) applyInputToForm(t.input);
        }
      });
    }

    $('genBtn').addEventListener('click', function () { render(true); playOpenSound(); pushHistory(); maybeNudgeAction(); });
    $('dlBtn').addEventListener('click', download);
  }

  // ---------- 品牌预设 / 码库 / 历史记录 ----------
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function timeStr(ts) {
    var d = new Date(ts);
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function applyBrandPreset(key) {
    state.brandPreset = key;
    var presets = (P.constants && P.constants.BRAND_PRESETS) || {};
    var pr = presets[key];
    if (pr) {
      $('brandName').value = pr.name || '';
      $('brandSub').value = pr.sub || '';
      $('brandTagline').value = pr.tagline || '';
      $('footerText').value = pr.footer || '';
    }
    $('brandPreset').value = key;
  }

  function builtinCodes() {
    return [
      { id: 'builtin:enterprise', name: '企业 AI 员工服务（跃迁智能）', mode: 'enterprise', builtin: true },
      { id: 'builtin:miniprogram', name: '远景记账小程序码', mode: 'miniprogram', builtin: true }
    ];
  }
  function allCodes() {
    return builtinCodes().concat(P.store.listCodes().map(function (c) { c.builtin = false; return c; }));
  }
  function renderCodeLib() {
    var box = $('codeLib');
    if (!box) return;
    var list = allCodes();
    box.innerHTML = list.map(function (c) {
      var active = '';
      if (c.mode === state.codeMode) {
        if (c.mode === 'url') active = (c.url === $('codeUrl').value && $('codeUrl').value) ? ' active' : '';
        else if (c.mode === 'upload') active = state._activeCodeId === c.id ? ' active' : '';
        else active = ' active';
      }
      return '<button type="button" class="chip code-chip' + active + '" data-code-id="' + c.id + '">' +
        escapeHtml(c.name) + (c.builtin ? '' : '<span class="del" data-del-id="' + c.id + '">×</span>') + '</button>';
    }).join('');
  }

  function setCodeMode(mode) {
    state.codeMode = mode;
    $('codeMode').value = mode;
    $('urlRow').style.display = mode === 'url' ? 'block' : 'none';
    $('uploadRow').style.display = mode === 'upload' ? 'block' : 'none';
  }

  function applyCode(id) {
    var c = allCodes().filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    if (c.mode === 'enterprise' || c.mode === 'miniprogram') {
      setCodeMode(c.mode);
    } else if (c.mode === 'url') {
      $('codeUrl').value = c.url || '';
      setCodeMode('url');
    } else if (c.mode === 'upload') {
      state._activeCodeId = c.id;
      state.uploadData = c.imageData || null;
      loadImage(c.imageData || '').then(function (img) { state.uploadImage = img; render(false); });
      setCodeMode('upload');
    }
    render(false);
    renderCodeLib();
  }

  function saveCurrentCode() {
    var name = ($('codeSaveName').value || '').trim();
    if (state.codeMode === 'url') {
      var url = $('codeUrl').value.trim();
      if (!url) { setStatus('先填网址再存码库', true); return; }
      if (!name) { try { name = new URL(url).hostname; } catch (e) { name = '网址码'; } }
      P.store.saveCode({ name: name, mode: 'url', url: url });
    } else if (state.codeMode === 'upload') {
      if (!state.uploadData) { setStatus('先上传码图再存码库', true); return; }
      P.store.saveCode({ name: name || '上传码', mode: 'upload', imageData: state.uploadData });
    } else {
      setStatus('内置码（企业 AI 员工服务 / 小程序码）不用存，选它就生效', false);
      return;
    }
    $('codeSaveName').value = '';
    renderCodeLib();
    setStatus('已存入码库（本地浏览器）', false);
  }

  function pushHistory() {
    if (!P.store) return;
    var input = readInput();
    var model = P.parse.parseInput(input);
    var size = state.lastSize || { width: canvas.width, height: canvas.height };
    var thumb = '';
    try {
      var tc = document.createElement('canvas');
      var tw = 150;
      var th = Math.round(size.height * tw / size.width);
      tc.width = tw; tc.height = th;
      tc.getContext('2d').drawImage(canvas, 0, 0, tw, th);
      thumb = tc.toDataURL('image/jpeg', 0.6);
    } catch (e) {}
    var sel = $('codeMode');
    var codeLabel = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : '';
    P.store.pushHistory({
      title: model.title, theme: model.theme, codeMode: state.codeMode, codeLabel: codeLabel,
      w: size.width, h: size.height, input: input, thumb: thumb
    });
    renderHistory();
  }

  function renderHistory() {
    var box = $('historyList');
    if (!box) return;
    var list = P.store.listHistory();
    if (!list.length) { box.textContent = '暂无记录 · 点「生成海报」后自动存一条'; return; }
    box.innerHTML = list.map(function (h) {
      return '<div class="hist-item" data-hist-id="' + h.id + '">' +
        (h.thumb ? '<img src="' + h.thumb + '" alt="">' : '') +
        '<div class="hist-meta"><b>' + escapeHtml(h.title || '（无标题）') + '</b>' +
        h.w + '×' + h.h + ' · ' + timeStr(h.ts) + (h.codeLabel ? ' · ' + escapeHtml(h.codeLabel) : '') + '</div>' +
        '<div class="hist-btns"><button type="button" data-load="1">套用</button><button type="button" data-save-tpl="1">存模板</button><button type="button" data-del-hist="1">删</button></div>' +
        '</div>';
    }).join('');
  }

  function renderTemplates() {
    var box = $('tplList');
    if (!box) return;
    var list = P.store.listTemplates();
    if (!list.length) { box.textContent = '还没有模板 · 在生成记录里点「存模板」'; return; }
    box.innerHTML = list.map(function (t) {
      return '<div class="hist-item" data-tpl-id="' + t.id + '">' +
        (t.thumb ? '<img src="' + t.thumb + '" alt="">' : '') +
        '<div class="hist-meta"><b>' + escapeHtml(t.name || '未命名模板') + '</b>' +
        timeStr(t.ts) + (t.codeLabel ? ' · ' + escapeHtml(t.codeLabel) : '') + '</div>' +
        '<div class="hist-btns"><button type="button" data-use-tpl="1">套用</button><button type="button" data-del-tpl="1">删</button></div>' +
        '</div>';
    }).join('');
  }

  function saveTemplateFromHistory(id) {
    var h = P.store.listHistory().filter(function (x) { return x.id === id; })[0];
    if (!h) return;
    P.store.saveTemplate({ name: h.title, theme: h.theme, codeMode: h.codeMode, codeLabel: h.codeLabel, input: h.input, thumb: h.thumb });
    renderTemplates();
    setStatus('已存为模板（本地保存）', false);
  }

    function applyInputToForm(input) {
    if (!input) return;
    $('text').value = input.text || '';
    $('f-title').value = input.title || '';
    $('f-subtitle').value = input.subtitle || '';
    $('f-time').value = input.time || '';
    $('f-place').value = input.place || '';
    $('f-price').value = input.price || '';
    $('f-action').value = input.action || '';
    $('f-cta').value = input.cta || '';
    $('clean').checked = !!input.clean;
    state.clean = !!input.clean;
    // 主题
    state.theme = input.theme || 'jade';
    Array.prototype.forEach.call(document.querySelectorAll('#themeChips .chip'), function (c) {
      var on = c.getAttribute('data-theme') === state.theme;
      c.classList.toggle('active', on);
      c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    // 品牌
    if (input.brandName != null) $('brandName').value = input.brandName;
    if (input.brandSub != null) $('brandSub').value = input.brandSub;
    if (input.brandTagline != null) $('brandTagline').value = input.brandTagline;
    if (input.footerText != null) $('footerText').value = input.footerText;
    state.brandPreset = input.brandPreset || 'custom';
    $('brandPreset').value = state.brandPreset;
    // 码
    setCodeMode(input.codeMode || 'enterprise');
    $('codeUrl').value = input.codeUrl || '';
    if (input.codeImageData) {
      state.uploadData = input.codeImageData;
      loadImage(input.codeImageData).then(function (img) { state.uploadImage = img; render(false); });
    }
    updateParseHint();
    render(true);
    renderCodeLib();
  }

  // URL 查询参数预填（skill / 分享链接）
  function applyQuery(q) {
    if (!q) return;
    var map = ['text', 'title', 'subtitle', 'time', 'place', 'price', 'cta'];
    map.forEach(function (k) { if (q[k] != null) $({ text: 'text', title: 'f-title', subtitle: 'f-subtitle', time: 'f-time', place: 'f-place', price: 'f-price', cta: 'f-cta' }[k]).value = q[k]; });
    if (q.theme) {
      state.theme = q.theme;
      Array.prototype.forEach.call(document.querySelectorAll('#themeChips .chip'), function (c) {
        var on = c.getAttribute('data-theme') === q.theme;
        c.classList.toggle('active', on);
        c.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    }
    if (q.brandPreset) {
      if (q.brandPreset === 'custom') { state.brandPreset = 'custom'; $('brandPreset').value = 'custom'; }
      else applyBrandPreset(q.brandPreset);
    }
    ['brandName', 'brandSub', 'brandTagline', 'footerText'].forEach(function (k) {
      if (q[k] != null) {
        $(k).value = q[k];
        if (!q.brandPreset) { state.brandPreset = 'custom'; $('brandPreset').value = 'custom'; }
      }
    });
    if (q.codeMode) setCodeMode(q.codeMode);
    if (q.codeUrl != null) $('codeUrl').value = q.codeUrl;
    if (q.clean != null) { $('clean').checked = !!q.clean; state.clean = !!q.clean; }
    renderCodeLib();
  }

  // ---------- 表单 → 输入对象 ----------
  function readInput() {
    return {
      text: $('text').value,
      title: $('f-title').value,
      subtitle: $('f-subtitle').value,
      time: $('f-time').value,
      place: $('f-place').value,
      price: $('f-price').value,
      action: $('f-action').value,
      cta: $('f-cta').value,
      theme: state.theme,
      codeMode: state.codeMode,
      codeUrl: $('codeUrl').value,
      codeImageData: state.uploadData,
      clean: state.clean,
      brandPreset: state.brandPreset,
      brandName: $('brandName').value,
      brandSub: $('brandSub').value,
      brandTagline: $('brandTagline').value,
      footerText: $('footerText').value
    };
  }

  function updateParseHint() {
    var input = readInput();
    var model = P.parse.parseInput(input);
    var parts = [];
    parts.push('标题：' + (model.title || '（空）'));
    if (model.time) parts.push('时间：' + model.time);
    if (model.place) parts.push('地点：' + model.place);
    if (model.warnings.length) parts.push('⚠ ' + model.warnings.join('、'));
    var hint = $('parseHint');
    hint.textContent = parts.join('　·　');
    hint.className = 'hint' + (model.warnings.length ? ' warn' : '');
  }

  // ---------- 渲染 ----------
  function render(withAnim) {
    state.renderedOnce = true;
    var input = readInput();
    var model = P.parse.parseInput(input);
    model._assets = {
      minicodeImage: state.minicodeImage,
      uploadImage: state.uploadImage
    };

    // 设置画布尺寸
    var size = P.draw.computeSize(model, ctx);
    if (size.overflow) {
      setStatus('文案太长，海报会超过 3200px，请精简后再生成', true);
    }
    state.lastSize = size;
    canvas.width = size.width;
    canvas.height = size.height;

    // 清空并绘制
    ctx.clearRect(0, 0, size.width, size.height);
    var res = P.draw.drawPoster(ctx, model, size);

    if (res && res.codeWarning) {
      setStatus(res.codeWarning, true);
    } else if (!size.overflow) {
      setStatus('已生成 ' + size.width + '×' + size.height + ' · 点「下载长图」保存', false);
    }

    $('dlBtn').disabled = size.overflow;
    $('empty').style.display = 'none';

    if (withAnim) animate();
  }

  function animate() {
    var holder = $('holder');
    holder.classList.remove('unroll');
    // 强制重排以重启动画
    void holder.offsetWidth;
    holder.classList.add('unroll');
    var glow = $('glow');
    glow.classList.remove('flash');
    void glow.offsetWidth;
    glow.classList.add('flash');
  }

  function setStatus(msg, isWarn) {
    var s = $('status');
    s.textContent = msg || '';
    s.className = 'hint' + (isWarn ? ' warn' : '');
  }

  // 生成后提示一次：动手环节为空时，非阻塞地提醒（spec §11.3），同一页只提示一次
  function maybeNudgeAction() {
    if (state.actionNudgeShown) return;
    var action = ($('f-action').value || '').trim();
    if (action) return;
    state.actionNudgeShown = true;
    var h = $('actionHint');
    if (h) h.textContent = '还没填动手环节——这决定顾客三个月后还记不记得这场活动。';
  }

  // ---------- 下载 ----------
  function download() {
    var size = state.lastSize;
    if (!size || size.overflow) { setStatus('请先生成合法尺寸的海报', true); return; }
    P.export.downloadPoster(canvas, P.export.filenameNow()).then(function (okResult) {
      if (okResult) setStatus('已下载 ' + P.export.filenameNow(), false);
      else setStatus('下载失败，请重试', true);
    });
  }

  // ---------- 音频：古琴泛音合成 ----------
  function getAudioCtx() {
    if (!state.audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { state.audioCtx = new AC(); } catch (e) { return null; }
    }
    return state.audioCtx;
  }

  // 古琴泛音：纯正弦整数倍泛音叠加，软起音 + 指数长余韵，峰值 ≤0.62
  function playOpenSound() {
    if (!state.sound) return;
    var ac = getAudioCtx();
    if (!ac) return;
    try {
      if (ac.state === 'suspended') ac.resume();
      var now = ac.currentTime;
      var base = 196; // G3
      var harmonics = [1, 2, 3, 4];
      var gains = [0.42, 0.2, 0.11, 0.06];
      var master = ac.createGain();
      master.gain.value = 0.62; // 峰值上限
      master.connect(ac.destination);
      for (var i = 0; i < harmonics.length; i++) {
        var osc = ac.createOscillator();
        var g = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = base * harmonics[i];
        var peak = gains[i];
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.02); // 软起音 20ms
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4); // 长余韵
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + 2.6);
      }
    } catch (e) {
      // 音频异常静默吞掉，不影响生成
    }
  }

  // ---------- 起 ----------
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
