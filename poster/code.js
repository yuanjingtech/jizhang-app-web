/**
 * 活动长海报 · 二维码 / 小程序码绘制
 *
 * 三种模式（spec.md §5.4）：
 *   miniprogram：内嵌的远景记账小程序码图片（Image 或 canvas 可绘对象）
 *   url：用内嵌的 vendor-qrcode.js（MIT，纯 JS）现场生成二维码，纠错 M
 *   upload：运营上传的码图片
 *
 * 统一规则：
 *   - 码四周留白 >= 码宽的 1/4（CODE_SAFE_RATIO），安全区内不画任何文字/装饰
 *   - 绘制失败不毁整张海报：返回 {drawn:false, warning}，调用方画留白框兜底
 *
 * 纯绘制，不碰 DOM；图片对象由 app.js 预加载后传入。node require 可用。
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants.js'));
  } else {
    root.Poster = root.Poster || {};
    root.Poster.code = factory(null);
  }
})(typeof self !== 'undefined' ? self : this, function (nodeConstants) {
  function getConstants() {
    if (nodeConstants) return nodeConstants;
    var g = typeof self !== 'undefined' ? self : null;
    if (g && g.Poster && g.Poster.constants) return g.Poster.constants;
    return { CODE_SIZE: 200, CODE_MIN_SIZE: 200, CODE_SAFE_RATIO: 0.25, CODE_ECC: 'M', CODE_QUIET_MODULES: 4, ENTERPRISE_URL: 'https://lotosbin.github.io/yueqian-kb/' };
  }

  function getQRGenerator() {
    // node：vendor 用 module.exports 导出工厂；浏览器：全局 qrcode
    if (typeof module === 'object' && module.exports) {
      try { return require('./vendor-qrcode.js'); } catch (e) { return null; }
    }
    var g = typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : null);
    if (g && typeof g.qrcode === 'function') return g.qrcode;
    return null;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  // 画码的安全区底板：白底圆角，边长 = codeSize * (1 + 2*safeRatio)
  function drawSafePlate(ctx, cx, cy, codeSize, safeRatio) {
    var plate = codeSize * (1 + safeRatio * 2);
    var x = cx - plate / 2;
    var y = cy - plate / 2;
    ctx.setFillStyle ? ctx.setFillStyle('#FFFFFF') : (ctx.fillStyle = '#FFFFFF');
    roundRectPath(ctx, x, y, plate, plate, Math.round(plate * 0.09));
    ctx.fill();
    return { plate: plate, x: x, y: y };
  }

  // 用 qrcode 库生成并绘制二维码；失败返回 false
  function drawUrlCode(ctx, url, cx, cy, size) {
    var qrcode = getQRGenerator();
    if (!qrcode) return { ok: false, reason: 'no_qr_generator' };
    if (!url || !/^(https?:|wx:|weixin:|alipays?:)/i.test(url)) {
      // 允许任意非空文本（码内容可自定义），但空串不行
      if (!url || !String(url).trim()) return { ok: false, reason: 'empty_url' };
    }
    var C = getConstants();
    var ecc = C.CODE_ECC || 'M';
    var qr;
    try {
      qr = qrcode(0, ecc); // 0 = 自动版本
      qr.addData(String(url));
      qr.make();
    } catch (e) {
      // 内容过长：自动失败后尝试更高版本
      try {
        qr = qrcode(10, ecc);
        qr.addData(String(url));
        qr.make();
      } catch (e2) {
        return { ok: false, reason: 'encode_fail' };
      }
    }
    var n = qr.getModuleCount();
    var quiet = (C.CODE_QUIET_MODULES || 4);
    var total = n + quiet * 2;         // 含静默区的模块总数
    var cell = size / total;           // 每模块像素
    var ox = cx - size / 2 + quiet * cell;
    var oy = cy - size / 2 + quiet * cell;

    var darkStyle = '#111111';
    ctx.setFillStyle ? ctx.setFillStyle(darkStyle) : (ctx.fillStyle = darkStyle);
    for (var r = 0; r < n; r += 1) {
      for (var c = 0; c < n; c += 1) {
        if (qr.isDark(r, c)) {
          var px = ox + c * cell;
          var py = oy + r * cell;
          // 用 fillRect 画模块；cell>=1 时像素清晰
          ctx.fillRect(Math.round(px), Math.round(py), Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
    return { ok: true, modules: n, cell: cell };
  }

  // 画一张图片对象（Image / HTMLImageElement / canvas）到码位
  function drawImageCode(ctx, img, cx, cy, size) {
    if (!img) return { ok: false, reason: 'no_image' };
    try {
      var x = cx - size / 2;
      var y = cy - size / 2;
      ctx.drawImage(img, x, y, size, size);
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: 'draw_fail' };
    }
  }

  /**
   * 主入口：在 box 中心画码。
   * @param ctx CanvasRenderingContext2D 或兼容 mock
   * @param model PosterModel（含 code.mode / code.url / code.imageData）
   * @param box { cx, cy, codeSize }  码本身边长 codeSize（不含安全区）
   * @param assets { minicodeImage, uploadImage } 由 app.js 预加载
   * @returns { drawn: boolean, mode: string, warning: string|null }
   */
  function drawCode(ctx, model, box, assets) {
    var C = getConstants();
    var codeSize = box.codeSize || C.CODE_SIZE || 200;
    var minSize = C.CODE_MIN_SIZE || 200;
    if (codeSize < minSize) codeSize = minSize;
    var safeRatio = C.CODE_SAFE_RATIO == null ? 0.25 : C.CODE_SAFE_RATIO;
    var cx = box.cx;
    var cy = box.cy;
    var a = assets || {};
    var mode = (model && model.code && model.code.mode) || 'enterprise';

    // 先画白底安全区（三种模式都要，保证在米白/彩色上都可扫）
    drawSafePlate(ctx, cx, cy, codeSize, safeRatio);

    if (mode === 'enterprise') {
      // 企业 AI 员工服务引流码（默认）：现场生成指向企业服务落地页的二维码
      var entUrl = C.ENTERPRISE_URL || 'https://lotosbin.github.io/yueqian-kb/';
      var re = drawUrlCode(ctx, entUrl, cx, cy, codeSize);
      if (re.ok) return { drawn: true, mode: 'enterprise', warning: null };
      return { drawn: false, mode: 'enterprise', warning: '企业服务码无法生成：' + (re.reason || '') };
    }

    if (mode === 'url') {
      var url = model.code.url;
      if (!url || !String(url).trim()) {
        return { drawn: false, mode: mode, warning: '请填写要生成二维码的网址' };
      }
      var r = drawUrlCode(ctx, url, cx, cy, codeSize);
      if (r.ok) return { drawn: true, mode: mode, warning: null };
      return { drawn: false, mode: mode, warning: '网址无法生成二维码：' + (r.reason || '') };
    }

    if (mode === 'upload') {
      if (!a.uploadImage) {
        return { drawn: false, mode: mode, warning: '请上传一张码图片' };
      }
      var ru = drawImageCode(ctx, a.uploadImage, cx, cy, codeSize);
      if (ru.ok) return { drawn: true, mode: mode, warning: null };
      return { drawn: false, mode: mode, warning: '上传的码图片无法绘制' };
    }

    // miniprogram：默认小程序码
    if (!a.minicodeImage) {
      return { drawn: false, mode: 'miniprogram', warning: '小程序码未加载' };
    }
    var rm = drawImageCode(ctx, a.minicodeImage, cx, cy, codeSize);
    if (rm.ok) return { drawn: true, mode: 'miniprogram', warning: null };
    return { drawn: false, mode: 'miniprogram', warning: '小程序码无法绘制' };
  }

  return {
    drawCode: drawCode,
    drawUrlCode: drawUrlCode,
    drawImageCode: drawImageCode,
    drawSafePlate: drawSafePlate,
    roundRectPath: roundRectPath
  };
});
