/**
 * 活动长海报 · 中文折行与字号自适应内核
 *
 * 纯函数，不碰 DOM。算法移植自 jizhang-app-miniapp/utils/poster.js
 * 的 wrapByWidth / wrapParagraph / ellipsize，Canvas2D 的 measureText
 * 语义与小程序一致。
 *
 * 对外 API：
 *   layoutText(ctx, text, maxWidth, maxLines, steps) -> Layout
 *   applyFont(ctx, size)
 *   wrapByWidth(ctx, text, maxWidth, maxLines)
 *   ellipsize(ctx, text, maxWidth)
 *
 * Layout = { lines, fontSize, lineHeight, span, truncated }
 *
 * 浏览器 file:// 直接 <script src> 可用（挂到 self.Poster.layout）；
 * node require 可用（依赖 ./constants.js）。
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants.js'));
  } else {
    root.Poster = root.Poster || {};
    root.Poster.layout = factory(null);
  }
})(typeof self !== 'undefined' ? self : this, function (nodeConstants) {
  // 浏览器分支从 self.Poster.constants 取；node 分支用传入的模块。
  function getConstants() {
    if (nodeConstants) return nodeConstants;
    var g = typeof self !== 'undefined' ? self : null;
    if (g && g.Poster && g.Poster.constants) return g.Poster.constants;
    return null;
  }

  var CJK_RE = /[⺀-鿿豈-﫿＀-￯　-〿]/;
  // 行首禁则：这些标点不放行首，宁可挂在上一行末。
  var CLOSING_PUNCT = '，。、；：！？）》」』”’…';

  // 设置当前字号。
  // 先试 setFontSize；再试 ctx.font；都没有就静默跳过。
  function applyFont(ctx, size) {
    if (!ctx) return;
    if (typeof ctx.setFontSize === 'function') {
      ctx.setFontSize(size);
      return;
    }
    var c = getConstants();
    var family = (c && c.FONT_FAMILY) || 'sans-serif';
    try {
      ctx.font = size + 'px ' + family;
    } catch (e) {
      // 只读属性等异常：忽略，不打断排版。
    }
  }

  // 取一个字符的实测宽度。
  function widthOf(ctx, s) {
    var m = ctx.measureText(s);
    return m && typeof m.width === 'number' ? m.width : 0;
  }

  // 逐字硬断：单个词比整行还宽时才走到这里。
  // 把 rest 按像素宽度切成多行，追加到 out。
  function hardBreak(ctx, rest, maxWidth, out) {
    var line = '';
    for (var k = 0; k < rest.length; k += 1) {
      var ch = rest[k];
      var test = line + ch;
      if (line !== '' && widthOf(ctx, test) > maxWidth) {
        out.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    return line;
  }

  // 折一个段落。结果追加到 out。
  function wrapParagraph(ctx, para, maxWidth, out) {
    var text = String(para == null ? '' : para);
    if (text === '') {
      out.push('');
      return;
    }
    var line = '';
    var i = 0;
    while (i < text.length) {
      var ch = text.charAt(i);
      var token;
      if (CJK_RE.test(ch) || ch === ' ') {
        // 中文 / 全角标点 / 空格：逐字可断。
        token = ch;
        i += 1;
      } else {
        // 英文 / 数字：连成整词，优先整词换行。
        var j = i + 1;
        while (j < text.length && !CJK_RE.test(text.charAt(j)) && text.charAt(j) !== ' ') {
          j += 1;
        }
        token = text.slice(i, j);
        i = j;
      }
      // 行首空格直接丢弃。
      if (line === '' && token === ' ') continue;

      if (line !== '' && widthOf(ctx, line + token) > maxWidth) {
        if (token.length === 1 && CLOSING_PUNCT.indexOf(token) !== -1) {
          // 行首禁则：标点挂在行末（略超一点，由版心留白吸收）。
          line += token;
          continue;
        }
        out.push(line.replace(/\s+$/, ''));
        line = token === ' ' ? '' : token;
      } else {
        line += token;
      }

      // 当前行仍超宽且不止一个字符：整词 / 首词超宽，逐字硬断。
      if (line.length > 1 && widthOf(ctx, line) > maxWidth) {
        line = hardBreak(ctx, line, maxWidth, out);
      }
    }
    if (line !== '') out.push(line.replace(/\s+$/, ''));
    else if (out.length === 0) out.push('');
  }

  // 完整折行，不截断。返回所有行。
  function wrapAll(ctx, text, maxWidth) {
    var s = String(text == null ? '' : text);
    if (s === '') return [];
    var lines = [];
    var paragraphs = s.split('\n');
    for (var p = 0; p < paragraphs.length; p += 1) {
      wrapParagraph(ctx, paragraphs[p], maxWidth, lines);
    }
    return lines;
  }

  // 末行超宽时裁到能放下并补省略号。
  function ellipsize(ctx, text, maxWidth) {
    var s = String(text == null ? '' : text);
    if (widthOf(ctx, s) <= maxWidth) return s;
    var out = '';
    for (var i = 0; i < s.length; i += 1) {
      var test = out + s.charAt(i);
      if (widthOf(ctx, test + '…') > maxWidth) break;
      out = test;
    }
    return out + '…';
  }

  // 折行并按 maxLines 截断：保留前 maxLines-1 行，
  // 其余行首尾相连后用省略号裁到 maxWidth 作末行。
  function wrapByWidth(ctx, text, maxWidth, maxLines) {
    var lines = wrapAll(ctx, text, maxWidth);
    if (maxLines && lines.length > maxLines) {
      var tail = lines.slice(maxLines - 1).join('');
      var kept = lines.slice(0, maxLines - 1);
      kept.push(ellipsize(ctx, tail, maxWidth));
      return kept;
    }
    return lines;
  }

  // 动手环节行（spec §11.2）：复用 CJK 折行 + 省略号，最多一行。
  // action 为空返回空行（不渲染、不占高度）；前缀恒在最前。
  function actionLine(ctx, action, maxWidth, prefix) {
    var s = String(action == null ? '' : action);
    var p = prefix == null ? '现场可做 · ' : String(prefix);
    if (s === '') return { line: '', truncated: false };
    var lines = wrapByWidth(ctx, p + s, maxWidth, 1);
    var line = lines[0] || '';
    return { line: line, truncated: line !== p + s };
  }

  // 字号自适应：按 steps 顺序试档。
  // 第一档放得下就采用；都放不下用最后一档并截断补省略号。
  function layoutText(ctx, text, maxWidth, maxLines, steps) {
    var sizes = steps && steps.length ? steps : [];
    var fontSize = sizes.length ? sizes[0] : 0;
    var lineHeight = Math.round(fontSize * 1.36);

    var s = String(text == null ? '' : text);
    if (s === '' || sizes.length === 0) {
      return {
        lines: [],
        fontSize: fontSize,
        lineHeight: lineHeight,
        span: 0,
        truncated: false
      };
    }

    var lines = [];
    var chosen = sizes[0];
    for (var i = 0; i < sizes.length; i += 1) {
      applyFont(ctx, sizes[i]);
      lines = wrapAll(ctx, s, maxWidth);
      chosen = sizes[i];
      if (!maxLines || lines.length <= maxLines) {
        fontSize = chosen;
        lineHeight = Math.round(fontSize * 1.36);
        return {
          lines: lines,
          fontSize: fontSize,
          lineHeight: lineHeight,
          span: lines.length * lineHeight,
          truncated: false
        };
      }
    }

    // 全部档都放不下：用最后一档完整折行，再按 maxLines 截断。
    var tail = lines.slice(maxLines - 1).join('');
    var kept = lines.slice(0, maxLines - 1);
    kept.push(ellipsize(ctx, tail, maxWidth));
    fontSize = chosen;
    lineHeight = Math.round(fontSize * 1.36);
    return {
      lines: kept,
      fontSize: fontSize,
      lineHeight: lineHeight,
      span: kept.length * lineHeight,
      truncated: true
    };
  }

  return {
    layoutText: layoutText,
    applyFont: applyFont,
    wrapByWidth: wrapByWidth,
    ellipsize: ellipsize,
    actionLine: actionLine
  };
});
