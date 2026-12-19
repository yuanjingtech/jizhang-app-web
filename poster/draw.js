/**
 * 活动长海报 · 绘制内核
 *
 * 版式（spec.md §5.1，中国式留白构图）：
 *   品牌区 → 标题区 → 副标题 → 正文区 → 信息区 → [留白] → 行动区(CTA+码) → 页脚
 *
 * 纯绘制：只依赖传入的 ctx（CanvasRenderingContext2D 或兼容 mock），不碰 DOM。
 * 同时兼容标准 Canvas2D（fillStyle/font）与小程序旧 API（setFillStyle/setFontSize）。
 *
 * 对外：
 *   computeSize(model, ctx) -> { width, height, overflow, raw }
 *   drawPoster(ctx, model, size) -> { codeDrawn, codeWarning }
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants.js'), require('./layout.js'), require('./code.js'));
  } else {
    root.Poster = root.Poster || {};
    root.Poster.draw = factory(null, null, null);
  }
})(typeof self !== 'undefined' ? self : this, function (nodeConstants, nodeLayout, nodeCode) {
  function mod(name, nodeMod) {
    if (nodeMod) return nodeMod;
    var g = typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : null);
    return g && g.Poster ? g.Poster[name] : null;
  }
  function C() {
    if (nodeConstants) return nodeConstants;
    var g = typeof self !== 'undefined' ? self : null;
    return (g && g.Poster && g.Poster.constants) || {};
  }

  // ---- ctx 兼容层 ----
  function setFill(ctx, color) {
    if (typeof ctx.setFillStyle === 'function') ctx.setFillStyle(color);
    else ctx.fillStyle = color;
  }
  function setStroke(ctx, color) {
    if (typeof ctx.setStrokeStyle === 'function') ctx.setStrokeStyle(color);
    else ctx.strokeStyle = color;
  }
  function setLineWidth(ctx, w) {
    if (typeof ctx.setLineWidth === 'function') ctx.setLineWidth(w);
    else ctx.lineWidth = w;
  }
  function setFont(ctx, size, serif) {
    var c = C();
    var fam = serif ? (c.FONT_SERIF || 'serif') : (c.FONT_FAMILY || 'sans-serif');
    if (typeof ctx.setFontSize === 'function') ctx.setFontSize(size);
    if ('font' in ctx || typeof ctx.font !== 'undefined') {
      try { ctx.font = size + 'px ' + fam; } catch (e) {}
    }
    if ('textBaseline' in ctx) {
      try { ctx.textBaseline = 'top'; } catch (e) {}
    }
  }
  function fillText(ctx, text, x, y) {
    if (typeof ctx.fillText === 'function') ctx.fillText(text, x, y);
  }
  function measure(ctx, text) {
    var m = ctx.measureText ? ctx.measureText(text) : null;
    return m && typeof m.width === 'number' ? m.width : 0;
  }
  function fillRect(ctx, x, y, w, h) {
    if (typeof ctx.fillRect === 'function') ctx.fillRect(x, y, w, h);
  }
  function roundRect(ctx, x, y, w, h, r) {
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
  function theme(key) {
    if (typeof module === 'object' && module.exports) {
      return require('./themes.js').getTheme(key);
    }
    var g = typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : null);
    return g.Poster.themes.getTheme(key);
  }

  function computeLayouts(ctx, model) {
    var c = C();
    var L = mod('layout', nodeLayout);
    var w = c.CONTENT_WIDTH || 630;
    var title = L.layoutText(ctx, model.title || '', w, c.TITLE_MAX_LINES || 2, c.TITLE_FONT_STEPS || [64, 54, 46, 38, 32]);
    var subtitle = L.layoutText(ctx, model.subtitle || '', w, c.SUBTITLE_MAX_LINES || 2, c.SUBTITLE_FONT_STEPS || [30, 26]);
    var body = L.layoutText(ctx, model.body || '', w, c.BODY_MAX_LINES || 24, c.BODY_FONT_STEPS || [34, 30, 26]);
    return { title: title, subtitle: subtitle, body: body };
  }

  function infoItems(model) {
    var items = [];
    if (model.time) items.push({ label: '时间', value: model.time });
    if (model.place) items.push({ label: '地点', value: model.place });
    if (model.price) items.push({ label: '价格', value: model.price });
    return items;
  }

  function computeSize(model, ctx) {
    var c = C();
    var items = infoItems(model);
    var lay;
    if (ctx) {
      lay = computeLayouts(ctx, model);
    } else {
      var step0 = (c.TITLE_FONT_STEPS || [64])[0];
      var fakeTitle = (model.title || '').length > 18 ? 2 : 1;
      lay = {
        title: { span: fakeTitle * Math.round(step0 * 1.36), fontSize: step0 },
        subtitle: { span: model.subtitle ? Math.round((c.SUBTITLE_FONT_STEPS || [30])[0] * 1.36) : 0 },
        body: { span: (model.body ? Math.max(1, Math.ceil(Array.from(model.body || '').length / 18)) : 0) * Math.round((c.BODY_FONT_STEPS || [34])[0] * 1.36) }
      };
    }

    var padTop = 48;
    var brandH = c.BRAND_H || 120;
    var titleGap = 30, subGap = 16, bodyGap = 26, infoGap = 22;
    var hasAction = !!model.action;
    var infoH = 0;
    if (items.length || hasAction) {
      // 信息芯片块 + 动手环节行（有值时多一行，无值时零高度）
      var itemPart = items.length * 52;                                  // 芯片实际高度（含末芯片后 8px 间隙）
      var actionPart = hasAction ? (c.ACTION_LINE_H || 28) + 8 : 0;      // 动手环节行 + 其后间隙
      infoH = Math.min(c.INFO_MAX_H || 240, itemPart + actionPart);
    }
    var actionH = c.ACTION_H || 260;
    var footerH = c.FOOTER_H || 60;
    var padBottom = 24;

    var contentH = padTop + brandH + titleGap + lay.title.span +
      (model.subtitle ? subGap + lay.subtitle.span : 0) +
      (model.body ? bodyGap + lay.body.span : 0) +
      (infoH ? infoGap + infoH : 0);

    var raw = contentH + actionH + footerH + padBottom;
    var minH = c.MIN_HEIGHT || 1334;
    var maxH = c.MAX_HEIGHT || 3200;
    var overflow = raw > maxH;
    var height = Math.max(minH, Math.min(maxH, Math.round(raw)));

    return { width: c.WIDTH || 750, height: height, overflow: overflow, raw: Math.round(raw) };
  }

  function drawBackground(ctx, W, H, t) {
    setFill(ctx, t.bg || '#F7F3E8');
    fillRect(ctx, 0, 0, W, H);
    if (typeof ctx.createLinearGradient === 'function') {
      try {
        var grad = ctx.createLinearGradient(0, 0, 0, 360);
        grad.addColorStop(0, t.primary + '22');
        grad.addColorStop(1, t.bg);
        setFill(ctx, grad);
        fillRect(ctx, 0, 0, W, 360);
      } catch (e) {}
    }
  }

  function drawBrand(ctx, y, W, t, brand) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    var b = brand || {};
    setFill(ctx, t.primary);
    fillRect(ctx, mx, y + 6, 6, 52);
    setFill(ctx, t.textDark);
    setFont(ctx, 40, true);
    fillText(ctx, b.name || c.BRAND_NAME || '远景记账', mx + 22, y + 2);
    setFill(ctx, t.textMuted);
    setFont(ctx, 18);
    if (b.sub) fillText(ctx, b.sub, mx + 22, y + 52);
    setFill(ctx, t.accent);
    setFont(ctx, 20);
    var tg = b.tagline || c.BRAND_TAGLINE || '';
    if (tg) {
      var tw = measure(ctx, tg);
      fillText(ctx, tg, W - mx - tw, y + 20);
    }
  }

  function drawTitle(ctx, y, lay, W, t) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    setFill(ctx, t.textDark);
    var used = 0;
    for (var i = 0; i < lay.title.lines.length; i++) {
      setFont(ctx, lay.title.fontSize, true);
      fillText(ctx, lay.title.lines[i], mx, y + used);
      used += lay.title.lineHeight;
    }
    return used;
  }

  function drawSubtitle(ctx, y, lay, t) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    setFill(ctx, t.primary);
    for (var i = 0; i < lay.subtitle.lines.length; i++) {
      setFont(ctx, lay.subtitle.fontSize);
      fillText(ctx, lay.subtitle.lines[i], mx, y + i * lay.subtitle.lineHeight);
    }
    return lay.subtitle.lines.length * lay.subtitle.lineHeight;
  }

  function drawBody(ctx, y, lay, t) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    setFill(ctx, '#46525f');
    for (var i = 0; i < lay.body.lines.length; i++) {
      setFont(ctx, lay.body.fontSize);
      fillText(ctx, lay.body.lines[i], mx, y + i * lay.body.lineHeight);
    }
    return lay.body.lines.length * lay.body.lineHeight;
  }

  function drawInfo(ctx, y, items, W, t, action) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    var chipH = 44;
    var gap = 8;
    var cy = y;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      setFont(ctx, 22);
      var label = item.label + '  ';
      var lw = measure(ctx, label);
      var vw = measure(ctx, item.value);
      var chipW = Math.min(c.CONTENT_WIDTH || 630, lw + vw + 40);
      setStroke(ctx, t.primary);
      setLineWidth(ctx, 2);
      roundRect(ctx, mx, cy, chipW, chipH, 8);
      ctx.stroke();
      setFill(ctx, t.textMuted);
      setFont(ctx, 20);
      fillText(ctx, label, mx + 14, cy + 12);
      setFill(ctx, t.textDark);
      setFont(ctx, 22);
      fillText(ctx, item.value, mx + 14 + lw, cy + 9);
      cy += chipH + gap;
    }
    // 动手环节：有值才渲染，无值整行不渲染、不占高度（spec §11.2）
    if (action) {
      drawActionLine(ctx, cy, action, W, t);
      cy += (c.ACTION_LINE_H || 28) + gap;
    }
    return cy - y;
  }

  function drawActionLine(ctx, y, action, W, t) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    var w = c.CONTENT_WIDTH || 630;
    var L = mod('layout', nodeLayout);
    var prefix = c.ACTION_PREFIX || '现场可做 · ';
    var size = c.ACTION_FONT_SIZE || 20;
    setFill(ctx, t.textMuted);
    setFont(ctx, size);
    var line;
    if (L && typeof L.actionLine === 'function') {
      line = L.actionLine(ctx, action, w, prefix).line;
    } else if (L && typeof L.wrapByWidth === 'function') {
      line = L.wrapByWidth(ctx, prefix + String(action), w, 1)[0];
    } else {
      line = prefix + String(action);
    }
    fillText(ctx, line, mx, y);
  }

  function drawAction(ctx, y, model, size, W, t, assets) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    var codeSize = c.CODE_SIZE || 200;
    var codeCx = W - mx - codeSize / 2;
    var codeCy = y + 96;
    setFill(ctx, t.textDark);
    setFont(ctx, 30, true);
    var cta = model.cta || c.DEFAULT_CTA || '扫码了解详情';
    // 左侧文字必须停在码安全区（白底板）左缘之外：留 16px 呼吸，再留 1 个字宽吸收行首禁则。
    var plateW = codeSize * 1.5;
    var plateLeft = codeCx - plateW / 2;
    var maxW = Math.max(120, plateLeft - 16 - mx - 30);
    var L = mod('layout', nodeLayout);
    var ctaLines = L ? L.wrapByWidth(ctx, cta, maxW, 2) : [cta];
    for (var i = 0; i < ctaLines.length; i++) {
      fillText(ctx, ctaLines[i], mx, y + 8 + i * 42);
    }
    // 按钮与码旁说明随码模式联动（企业码不能挂「扫码进入小程序」）
    var codeMode = (model.code && model.code.mode) || 'enterprise';
    var ctaMap = c.CODE_CTA || {};
    var btnText = ctaMap[codeMode] || '扫码查看';
    // 纯净版不画导流按钮，只留 CTA 文案与码
    if (!model.clean) {
      var btnY = y + 8 + ctaLines.length * 42 + 16;
      setFont(ctx, 24);
      var bw = measure(ctx, btnText) + 48;
      setFill(ctx, t.primary);
      roundRect(ctx, mx, btnY, bw, 56, 28);
      ctx.fill();
      setFill(ctx, '#123B33');
      setFont(ctx, 24);
      fillText(ctx, btnText, mx + 24, btnY + 15);
    }

    var res = { drawn: false, warning: null };
    var CodeMod = mod('code', nodeCode);
    if (CodeMod) {
      res = CodeMod.drawCode(ctx, model, { cx: codeCx, cy: codeCy, codeSize: codeSize }, assets || {});
    }
    if (!model.clean) {
      setFill(ctx, t.textMuted);
      setFont(ctx, 18);
      var tipMap = c.CODE_TIP || {};
      var tip = tipMap[codeMode] || c.FOOTER_TIP || '扫码查看';
      var tw = measure(ctx, tip);
      fillText(ctx, tip, codeCx - tw / 2, codeCy + codeSize / 2 + 14);
    }
    return res;
  }

  function drawFooter(ctx, H, model, W, t) {
    var c = C();
    var mx = c.MARGIN_X || 60;
    setFill(ctx, t.textMuted);
    setFont(ctx, 18);
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var dateStr = d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
    fillText(ctx, dateStr, mx, H - (c.FOOTER_H || 60) + 12);
    if (!model.clean) {
      var pure = (model.brand && model.brand.footer) || c.FOOTER_PURE || '';
      var pw = measure(ctx, pure);
      fillText(ctx, pure, W - mx - pw, H - (c.FOOTER_H || 60) + 12);
    }
  }

  function drawPoster(ctx, model, size) {
    var c = C();
    var W = size.width || c.WIDTH || 750;
    var H = size.height || c.MIN_HEIGHT || 1334;
    var t = theme(model.theme);
    var lay = computeLayouts(ctx, model);
    var assets = model._assets || {};

    drawBackground(ctx, W, H, t);

    // 内容少时高度被补足到 1334：把一部分留白也分给顶部，避免头重脚轻
    var slack = Math.max(0, H - (size.raw || H));
    var topShift = Math.round(Math.min(slack * 0.15, 110));
    var y = 48 + topShift;
    drawBrand(ctx, y, W, t, model.brand);
    y += (c.BRAND_H || 120);

    y += 30;
    y += drawTitle(ctx, y, lay, W, t) + 16;

    if (model.subtitle && lay.subtitle.lines.length) {
      y += drawSubtitle(ctx, y, lay, t) + 18;
    }
    if (model.body && lay.body.lines.length) {
      y += 8;
      y += drawBody(ctx, y, lay, t) + 24;
    }
    var items = infoItems(model);
    if (items.length || model.action) {
      y += drawInfo(ctx, y, items, W, t, model.action) + 16;
    }

    var actionH = c.ACTION_H || 260;
    var footerH = c.FOOTER_H || 60;
    var actionY = H - footerH - actionH;
    if (actionY < y + 20) actionY = y + 20;
    var res = drawAction(ctx, actionY, model, size, W, t, assets);

    drawFooter(ctx, H, model, W, t);

    return { codeDrawn: res.drawn, codeWarning: res.warning };
  }

  return {
    computeSize: computeSize,
    drawPoster: drawPoster,
    computeLayouts: computeLayouts,
    infoItems: infoItems
  };
});
