/**
 * 活动长海报 · 本地存储（码库 + 生成记录）
 *
 * 全部存在浏览器 localStorage，不上传任何文案/码图。
 *   码库：  poster_codes_v1    用户保存的码（内置码由 constants 提供，不入库）
 *   记录：  poster_history_v1  每次「生成海报」的快照，最多 30 条，超了丢最旧
 *
 * 浏览器 <script src> 与 node require 双端通用（node 下用内存存储，便于单测）。
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Poster = root.Poster || {};
    root.Poster.store = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var CODES_KEY = 'poster_codes_v1';
  var HISTORY_KEY = 'poster_history_v1';
  var TEMPLATES_KEY = 'poster_templates_v1';
  var TEMPLATES_MAX = 20;
  var HISTORY_MAX = 30;
  var BYTES_MAX = 3 * 1024 * 1024; // 存储上限保护：超过就丢最旧

  // node 环境无 localStorage：用内存对象兜底（不影响功能，也不抛错）
  var mem = {};
  function ls() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) {}
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; }
    };
  }

  function readArr(key) {
    try {
      var raw = ls().getItem(key);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function writeArr(key, arr) {
    try {
      ls().setItem(key, JSON.stringify(arr));
      return true;
    } catch (e) {
      return false;
    }
  }
  function bytesOf(arr) {
    try { return JSON.stringify(arr).length; } catch (e) { return 0; }
  }
  function uid(prefix) {
    return (prefix || 'x') + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  }

  // ---------- 码库 ----------
  function listCodes() {
    return readArr(CODES_KEY).filter(function (c) { return c && c.id && c.mode; });
  }

  /**
   * 保存一条码到码库。
   * @param {Object} code { name, mode:'url'|'upload', url?, imageData? }
   *        mode 只允许 url/upload（enterprise/miniprogram 是内置码，不入库）
   */
  function saveCode(code) {
    if (!code || !code.mode) return null;
    if (code.mode !== 'url' && code.mode !== 'upload') return null;
    if (code.mode === 'url' && !code.url) return null;
    if (code.mode === 'upload' && !code.imageData) return null;
    var rec = {
      id: uid('code'),
      name: String(code.name || code.url || '未命名码').slice(0, 40),
      mode: code.mode,
      url: code.url || '',
      imageData: code.imageData || null,
      ts: Date.now()
    };
    var arr = listCodes();
    arr.unshift(rec);
    // 码图较大，最多 50 条 + 字节上限
    while (arr.length > 50 || bytesOf(arr) > BYTES_MAX) arr.pop();
    writeArr(CODES_KEY, arr);
    return rec;
  }

  function deleteCode(id) {
    var arr = listCodes().filter(function (c) { return c.id !== id; });
    writeArr(CODES_KEY, arr);
    return arr;
  }

  // ---------- 生成记录 ----------
  function listHistory() {
    return readArr(HISTORY_KEY).filter(function (h) { return h && h.id; });
  }

  /**
   * 存一条生成记录。rec = { title, theme, codeMode, codeLabel, w, h, input, thumb }
   * 返回实际存进去的条数。
   */
  function pushHistory(rec) {
    if (!rec) return listHistory().length;
    var arr = listHistory();
    arr.unshift({
      id: uid('h'),
      ts: rec.ts || Date.now(),
      title: String(rec.title || '（无标题）').slice(0, 40),
      theme: rec.theme || 'jade',
      codeMode: rec.codeMode || 'enterprise',
      codeLabel: rec.codeLabel || '',
      w: rec.w || 750,
      h: rec.h || 1334,
      input: rec.input || null,
      thumb: rec.thumb || null
    });
    while (arr.length > HISTORY_MAX || bytesOf(arr) > BYTES_MAX) arr.pop();
    writeArr(HISTORY_KEY, arr);
    return arr.length;
  }

  function removeHistory(id) {
    var arr = listHistory().filter(function (h) { return h.id !== id; });
    writeArr(HISTORY_KEY, arr);
    return arr;
  }

  function clearHistory() {
    writeArr(HISTORY_KEY, []);
    return 0;
  }

  // ---------- 模板（由生成历史一键存成，可反复套用） ----------
  function listTemplates() {
    return readArr(TEMPLATES_KEY).filter(function (t) { return t && t.id; });
  }

  function saveTemplate(rec) {
    if (!rec) return null;
    var arr = listTemplates();
    var t = {
      id: uid('tpl'),
      ts: Date.now(),
      name: String(rec.name || rec.title || '未命名模板').slice(0, 30),
      theme: rec.theme || 'jade',
      codeMode: rec.codeMode || 'enterprise',
      codeLabel: rec.codeLabel || '',
      input: rec.input || null,
      thumb: rec.thumb || null
    };
    arr.unshift(t);
    while (arr.length > TEMPLATES_MAX || bytesOf(arr) > BYTES_MAX) arr.pop();
    writeArr(TEMPLATES_KEY, arr);
    return t;
  }

  function deleteTemplate(id) {
    var arr = listTemplates().filter(function (t) { return t.id !== id; });
    writeArr(TEMPLATES_KEY, arr);
    return arr;
  }

  return {
    listCodes: listCodes,
    saveCode: saveCode,
    deleteCode: deleteCode,
    listHistory: listHistory,
    pushHistory: pushHistory,
    removeHistory: removeHistory,
    clearHistory: clearHistory,
    HISTORY_MAX: HISTORY_MAX,
    listTemplates: listTemplates,
    saveTemplate: saveTemplate,
    deleteTemplate: deleteTemplate,
    TEMPLATES_MAX: TEMPLATES_MAX
  };
});
