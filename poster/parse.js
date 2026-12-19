/**
 * 活动长海报 · 文案解析（纯函数）
 *
 * 输入一段活动描述文字 + 可选结构化字段，输出 PosterModel。
 * 规则唯一真值：spec.md §4.2 / data-model.md。不碰 DOM、不碰 canvas。
 *
 *   parseInput(input) -> PosterModel
 *
 * 浏览器 <script src> 与 node require 双端通用（UMD）。
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants.js'));
  } else {
    root.Poster = root.Poster || {};
    root.Poster.parse = factory(null);
  }
})(typeof self !== 'undefined' ? self : this, function (nodeConstants) {
  function getConstants() {
    if (nodeConstants) return nodeConstants;
    var g = typeof self !== 'undefined' ? self : null;
    if (g && g.Poster && g.Poster.constants) return g.Poster.constants;
    // 最后兜底：极简常量，保证纯函数在任何环境不崩
    return {
      LIMITS: { text: 800, title: 30, subtitle: 40, cta: 20, time: 40, place: 40, price: 20, action: 24, body: 600, codeUrl: 500 },
      DEFAULT_CTA: '扫码了解详情',
      BODY_TRUNCATE_SUFFIX: '…（文案已精简）',
      ELLIPSIS: '…',
      THEME_KEYS: ['jade', 'cinnabar', 'bamboo', 'indigo'],
      DEFAULT_THEME: 'jade',
      CODE_MODES: ['enterprise', 'miniprogram', 'url', 'upload'],
      DEFAULT_CODE_MODE: 'enterprise'
    };
  }

  // 截断到"含省略号不超过 n 个字"（按码点，避免把 emoji 劈开）。
  // 未超限原样返回；超限则保留 n - 省略号长度 个字，再补省略号，保证总长 ≤ n。
  function clampStr(s, n, ellipsis) {
    var str = String(s == null ? '' : s).trim();
    var chars = Array.from(str);
    if (chars.length <= n) return { text: str, cut: false };
    var mark = ellipsis || '…';
    var markLen = Array.from(mark).length;
    var keep = Math.max(0, n - markLen);
    return { text: chars.slice(0, keep).join('') + mark, cut: true };
  }

  // 信息条识别：时间/地点/日期/地址 → 冒号后内容。
  var INFO_RE = /^(时间|地点|日期|地址)\s*[:：]\s*(.+)$/;
  // 价格识别：¥12 / ¥ 12.5 / 12元 / 12 元
  var PRICE_RE = /(?:[¥￥]\s?(\d+(?:\.\d+)?))|(?:(\d+(?:\.\d+)?)\s?元)/;
  // CTA 触发词
  var CTA_HINT_RE = /扫码|立即|报名|领取|点击|马上|预约|进群|了解详情/;

  function parseInput(input) {
    var C = getConstants();
    var LIM = C.LIMITS || {};
    var inObj = input || {};
    var warnings = [];

    var rawText = String(inObj.text == null ? '' : inObj.text);
    // 1. 按换行拆段落，去空白，丢空段
    var paras = rawText.split(/\r?\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p !== ''; });

    // 结构化字段优先；未填再看解析
    var titleIn = (inObj.title == null ? '' : String(inObj.title)).trim();
    var subtitleIn = (inObj.subtitle == null ? '' : String(inObj.subtitle)).trim();
    var ctaIn = (inObj.cta == null ? '' : String(inObj.cta)).trim();
    var timeIn = (inObj.time == null ? '' : String(inObj.time)).trim();
    var placeIn = (inObj.place == null ? '' : String(inObj.place)).trim();
    var priceIn = (inObj.price == null ? '' : String(inObj.price)).trim();
    var actionIn = (inObj.action == null ? '' : String(inObj.action)).trim();

    // 2. 主标题：结构化优先，否则第一段
    var title = '';
    var usedFirstAsTitle = false;
    if (titleIn) {
      var tc = clampStr(titleIn, LIM.title || 30, C.ELLIPSIS);
      title = tc.text;
      if (tc.cut) warnings.push('标题已精简');
    } else if (paras.length) {
      var t0 = clampStr(paras[0], LIM.title || 30, C.ELLIPSIS);
      title = t0.text;
      usedFirstAsTitle = true;
      if (t0.cut) warnings.push('标题已精简');
    }

    // 3. 副标题：结构化优先，否则第二段（且不能是信息条、不能太长——太长说明是正文）
    var subtitle = '';
    var usedSecondAsSubtitle = false;
    if (subtitleIn) {
      var sc = clampStr(subtitleIn, LIM.subtitle || 40, C.ELLIPSIS);
      subtitle = sc.text;
      if (sc.cut) warnings.push('副标题已精简');
    } else if (paras.length > 1 && !INFO_RE.test(paras[1]) &&
               Array.from(paras[1]).length <= (LIM.subtitle || 40) * 2) {
      // 第二段明显是正文段落（超过副标题上限的 2 倍）时不抢作副标题，直接进正文
      var s0 = clampStr(paras[1], LIM.subtitle || 40, C.ELLIPSIS);
      subtitle = s0.text;
      usedSecondAsSubtitle = true;
      if (s0.cut) warnings.push('副标题已精简');
    }

    // 4. 遍历剩余段落：识别信息条 / 价格，其余进正文
    var time = timeIn, place = placeIn, price = priceIn;
    var bodyParas = [];
    var startIdx = 0;
    if (usedFirstAsTitle) startIdx = 1;
    if (usedSecondAsSubtitle) startIdx = Math.max(startIdx, 2);

    for (var i = startIdx; i < paras.length; i += 1) {
      var para = paras[i];
      var m = para.match(INFO_RE);
      if (m) {
        var key = m[1];
        var val = m[2].trim();
        if (key === '时间' || key === '日期') { if (!time) time = val; }
        else if (key === '地点' || key === '地址') { if (!place) place = val; }
        continue;
      }
      var pm = para.match(PRICE_RE);
      if (pm && !price) {
        price = pm[0].replace(/\s/g, '');
        // 价格条若整段只是价格，不再进正文；否则保留正文
        if (para.replace(PRICE_RE, '').replace(/[:：\s]/g, '') === '') continue;
      }
      bodyParas.push(para);
    }

    // 5. 正文：段落之间空一行；超 600 字截断并提示
    var body = bodyParas.join('\n\n');
    if (!body && !usedFirstAsTitle && paras.length) {
      // 无第一段作标题的极端情况：整段做正文
      body = paras.join('\n\n');
    }
    var bodyLimit = LIM.body || 600;
    var bodyChars = Array.from(body);
    if (bodyChars.length > bodyLimit) {
      body = bodyChars.slice(0, bodyLimit).join('') + (C.BODY_TRUNCATE_SUFFIX || '…（文案已精简）');
      warnings.push('正文已精简');
    }

    // 字段截断（time/place/price 也受上限）
    function clampField(v, n) {
      if (!v) return v;
      var c = clampStr(v, n, C.ELLIPSIS);
      if (c.cut) warnings.push('信息条已精简');
      return c.text;
    }
    time = clampField(time, LIM.time || 40);
    place = clampField(place, LIM.place || 40);
    price = clampField(price, LIM.price || 20);

    // 动手环节：只透传显式输入，不从描述自动识别（spec §11.1）；超 24 字截断补省略号
    var action = '';
    if (actionIn) {
      var ac = clampStr(actionIn, LIM.action || 24, C.ELLIPSIS);
      action = ac.text;
      if (ac.cut) warnings.push('动手环节已精简');
    }

    // 6. CTA：结构化优先，否则正文/副标题里含触发词取短句，最后默认
    var cta = '';
    if (ctaIn) {
      var cc = clampStr(ctaIn, LIM.cta || 20, C.ELLIPSIS);
      cta = cc.text;
      if (cc.cut) warnings.push('CTA 已精简');
    } else {
      var source = [subtitle, body, title].filter(Boolean).join('\n');
      if (CTA_HINT_RE.test(source)) {
        var sent = source.split(/[。！？\n]/).map(function (s) { return s.trim(); }).filter(function (s) { return CTA_HINT_RE.test(s); });
        if (sent.length) {
          cta = clampStr(sent[0], LIM.cta || 20, C.ELLIPSIS).text;
        }
      }
      if (!cta) cta = C.DEFAULT_CTA || '扫码了解详情';
    }

    // 7. 主题 / 码模式：非法回退默认
    var themeKeys = C.THEME_KEYS || ['jade'];
    var theme = (inObj.theme && themeKeys.indexOf(inObj.theme) !== -1) ? inObj.theme : (C.DEFAULT_THEME || 'jade');

    var codeModes = C.CODE_MODES || ['enterprise', 'miniprogram', 'url', 'upload'];
    var codeMode = (inObj.codeMode && codeModes.indexOf(inObj.codeMode) !== -1) ? inObj.codeMode : (C.DEFAULT_CODE_MODE || 'enterprise');
    var codeUrl = clampStr(String(inObj.codeUrl == null ? '' : inObj.codeUrl), LIM.codeUrl || 500, C.ELLIPSIS).text;
    var codeImageData = inObj.codeImageData || null; // app.js 把 File 读成 dataURL 后传入

    var clean = !!inObj.clean;

    // 8. 品牌区（可定制/通用化）：字段为空时回退 constants 默认（远景记账）
    var bPresets = C.BRAND_PRESETS || {};
    var bPreset = bPresets[inObj.brandPreset || ''] || null;
    function brandField(field) {
      var v = inObj[field] == null ? '' : String(inObj[field]).trim();
      if (v === '' && bPreset && bPreset[field.replace('brand', '').toLowerCase()] != null) {
        v = bPreset[field.replace('brand', '').toLowerCase()];
      }
      return v;
    }
    // 页脚落款：传了就用传的（空串 = 不要落款，通用化）；没传才回退预设 / 默认
    var footerRaw = inObj.footerText;
    var footerTx = '';
    if (footerRaw === undefined || footerRaw === null) {
      footerTx = (bPreset && bPreset.footer) || C.FOOTER_PURE || '';
    } else {
      footerTx = String(footerRaw).trim();
    }
    var brand = {
      name: clampStr(brandField('brandName') || C.BRAND_NAME || '远景记账', 20, C.ELLIPSIS).text,
      sub: clampStr(brandField('brandSub') || C.BRAND_SUB || '', 30, C.ELLIPSIS).text,
      tagline: clampStr(brandField('brandTagline') || C.BRAND_TAGLINE || '', 40, C.ELLIPSIS).text,
      footer: clampStr(footerTx, 30, C.ELLIPSIS).text
    };

    return {
      title: title,
      subtitle: subtitle,
      body: body,
      time: time,
      place: place,
      price: price,
      action: action,
      cta: cta,
      theme: theme,
      code: {
        mode: codeMode,
        url: codeMode === 'url' ? codeUrl : '',
        imageData: codeMode === 'upload' ? codeImageData : null
      },
      clean: clean,
      brand: brand,
      warnings: warnings
    };
  }

  // 解析 URL 查询串（供 skill / 分享链接预填表单）。
  // 纯函数：不读 location，调用方传入 search（含或不含 '?'）。
  function parseQuery(search) {
    var C = getConstants();
    var out = {};
    var s = String(search == null ? '' : search).replace(/^\?/, '');
    if (!s) return out;
    var LIM = C.LIMITS || {};
    function dec(v) {
      var x = String(v == null ? '' : v).replace(/\+/g, ' ');
      try { return decodeURIComponent(x); } catch (e) { return x; }
    }
    function clampField(v, n) {
      return clampStr(v, n || 200, C.ELLIPSIS).text;
    }
    var allowed = {
      text: LIM.text || 800, title: LIM.title || 30, subtitle: LIM.subtitle || 40,
      time: LIM.time || 40, place: LIM.place || 40, price: LIM.price || 20,
      cta: LIM.cta || 20, codeUrl: LIM.codeUrl || 500,
      brandName: 20, brandSub: 30, brandTagline: 40, footerText: 30
    };
    s.split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = dec(i === -1 ? pair : pair.slice(0, i));
      var v = dec(i === -1 ? '' : pair.slice(i + 1));
      if (k === 'theme') {
        if ((C.THEME_KEYS || []).indexOf(v) !== -1) out.theme = v;
        return;
      }
      if (k === 'codeMode') {
        if ((C.CODE_MODES || []).indexOf(v) !== -1) out.codeMode = v;
        return;
      }
      if (k === 'brandPreset') {
        if (v === 'custom' || (C.BRAND_PRESETS && C.BRAND_PRESETS[v])) out.brandPreset = v;
        return;
      }
      if (k === 'clean' || k === 'autogen') {
        out[k] = (v === '1' || v === 'true' || v === 'yes');
        return;
      }
      if (Object.prototype.hasOwnProperty.call(allowed, k)) {
        out[k] = clampField(v, allowed[k]);
      }
    });
    return out;
  }

  return { parseInput: parseInput, clampStr: clampStr, parseQuery: parseQuery };
});
