/**
 * 活动长海报 · 中国色主题（唯一真值，spec §5.2）
 *
 * 四套主题的色值全部取自《中国传统色》标准值：
 *   玉青 #5ed6c0 / 鎏金 #E6B422 / 朱砂 #E43F2D / 竹青 #789262
 *   黛蓝 #425066 / 缃色 #F0CE85 / 米白 #F7F3E8
 *   文字深 #2B3846 / 次要 #8FA6BC
 *
 * 主题只换配色，不动版式与折行逻辑（spec §5.2 末条）。
 * 纯数据，无 DOM 依赖。
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Poster = root.Poster || {};
    root.Poster.themes = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var C = (typeof module === 'object' && module.exports)
    ? require('./constants.js')
    : (typeof self !== 'undefined' ? self : this).Poster.constants;

  // 文字色四套主题共用，保证米白底可读
  var TEXT_DARK = '#2B3846';
  var TEXT_MUTED = '#8FA6BC';
  var BG = '#F7F3E8';

  var THEMES = {
    jade: {
      key: 'jade',
      name: '玉青米白',
      primary: '#5ed6c0',   // 玉青
      accent: '#E6B422',    // 鎏金
      bg: BG,               // 米白
      textDark: TEXT_DARK,
      textMuted: TEXT_MUTED
    },
    cinnabar: {
      key: 'cinnabar',
      name: '朱砂鎏金',
      primary: '#E43F2D',   // 朱砂
      accent: '#E6B422',    // 鎏金
      bg: BG,
      textDark: TEXT_DARK,
      textMuted: TEXT_MUTED
    },
    bamboo: {
      key: 'bamboo',
      name: '竹青',
      primary: '#789262',   // 竹青
      accent: '#F0CE85',    // 缃色
      bg: BG,
      textDark: TEXT_DARK,
      textMuted: TEXT_MUTED
    },
    indigo: {
      key: 'indigo',
      name: '黛蓝',
      primary: '#425066',   // 黛蓝
      accent: '#5ed6c0',    // 玉青
      bg: BG,
      textDark: TEXT_DARK,
      textMuted: TEXT_MUTED
    }
  };

  /**
   * 取主题；非法 key 回退 jade（data-model 不变量 4）。
   * @param {string} key
   * @returns {Object} theme
   */
  function getTheme(key) {
    if (key && Object.prototype.hasOwnProperty.call(THEMES, key)) {
      return THEMES[key];
    }
    return THEMES[C.DEFAULT_THEME];
  }

  return {
    THEMES: THEMES,
    getTheme: getTheme,
    TEXT_DARK: TEXT_DARK,
    TEXT_MUTED: TEXT_MUTED,
    BG: BG
  };
});
