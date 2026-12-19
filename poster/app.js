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
    codeMode: 'miniprogram',
    clean: false,
    sound: true,
    uploadData: null,
    uploadImage: null,
    minicodeImage: null,
    lastSize: null,
    renderedOnce: false,
    audioCtx: null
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
    // 首屏给一段示例，方便直接看效果
    $('text').value = '远景记账 1.4.0 上线\n自然语言记账，说一句话就记上\n时间：2026年12月20日 20:00\n地点：线上直播\n免费领取一份《记账启动清单》';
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

    ['text', 'f-title', 'f-subtitle', 'f-time', 'f-place', 'f-price', 'f-cta'].forEach(function (id) {
      $(id).addEventListener('input', updateParseHint);
    });

    $('genBtn').addEventListener('click', function () { render(true); playOpenSound(); });
    $('dlBtn').addEventListener('click', download);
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
      cta: $('f-cta').value,
      theme: state.theme,
      codeMode: state.codeMode,
      codeUrl: $('codeUrl').value,
      codeImageData: state.uploadData,
      clean: state.clean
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
