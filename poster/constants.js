/**
 * 活动长海报 · 常量（唯一真值）
 *
 * 尺寸、字号档、留白、行首禁则、字数上限、码安全区等全部集中在这里，
 * 供 parse / layout / draw / code / export 共用；改版式只改本文件。
 *
 * 纯数据，无 DOM 依赖，浏览器与 node 通用（UMD）。
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Poster = root.Poster || {};
    root.Poster.constants = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------- 画布 ----------
  var WIDTH = 750;               // 海报宽（固定）
  var MIN_HEIGHT = 1334;        // 海报高下限（内容少时补足到这）
  var MAX_HEIGHT = 3200;        // 海报高上限（超出提示精简，拒绝生成）
  var MARGIN_X = 60;            // 左右留白
  var CONTENT_WIDTH = WIDTH - MARGIN_X * 2; // 630 版心宽

  // ---------- 字号档 ----------
  var BODY_FONT_STEPS = [34, 30, 26];      // 正文三档（spec §5.3.4）
  var TITLE_FONT_STEPS = [64, 54, 46, 38, 32]; // 标题自适应档
  var SUBTITLE_FONT_STEPS = [30, 26];      // 副标题自适应档
  var LINE_HEIGHT_RATIO = 1.36;            // 行高 = 字号 × 1.36

  // ---------- 行数上限 ----------
  var TITLE_MAX_LINES = 2;
  var SUBTITLE_MAX_LINES = 2;
  var BODY_MAX_LINES = 24;

  // ---------- 各区高度（spec §5.1） ----------
  var BRAND_H = 120;      // 品牌区
  var TITLE_MIN_H = 180;  // 标题区下限
  var TITLE_MAX_H = 320;  // 标题区上限
  var INFO_MIN_H = 0;     // 信息区（有几条画几条）
  var INFO_MAX_H = 240;   // 含动手环节行（spec §11.2）
  var ACTION_H = 260;     // 行动区（CTA + 码）
  var FOOTER_H = 60;      // 页脚

  // ---------- 动手环节（spec §11） ----------
  var ACTION_PREFIX = '现场可做 · ';   // 动手环节行前缀
  var ACTION_FONT_SIZE = 20;           // 比时间/地点（22）小一号
  var ACTION_LINE_H = 28;              // 动手环节单行高度

  // ---------- 码 ----------
  var CODE_SIZE = 200;            // 码位边长
  var CODE_MIN_SIZE = 200;        // 二维码最小边长（spec §5.4.2）
  var CODE_SAFE_RATIO = 0.25;     // 码四周安全区 >= 码宽 1/4（spec §5.4.4）
  var CODE_ECC = 'M';             // 纠错级别固定 M
  var CODE_QUIET_MODULES = 4;     // 二维码静默区（模块数，QR 规范）
  var MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 上传码图上限 2MB

  // ---------- 文案 ----------
  var DEFAULT_CTA = '扫码了解详情';
  var BODY_TRUNCATE_SUFFIX = '…（文案已精简）';
  var ELLIPSIS = '…';

  // 行首禁则：这些标点不放行首，宁可挂在上一行末（spec §5.3.3）
  var CLOSING_PUNCT = '，。、；：！？）》」』”’…';

  // ---------- 字数上限（data-model.md） ----------
  var LIMITS = {
    text: 800,
    title: 30,
    subtitle: 40,
    cta: 20,
    time: 40,
    place: 40,
    price: 20,
    action: 24,
    body: 600,
    codeUrl: 500
  };

  // ---------- 主题键 ----------
  var THEME_KEYS = ['jade', 'cinnabar', 'bamboo', 'indigo'];
  var DEFAULT_THEME = 'jade';

  // ---------- 码模式 ----------
  // enterprise = 企业 AI 员工服务引流码（默认）：现场生成指向企业服务落地页的二维码
  var ENTERPRISE_URL = 'https://lotosbin.github.io/yueqian-kb/';
  var CODE_MODES = ['enterprise', 'miniprogram', 'url', 'upload'];
  var DEFAULT_CODE_MODE = 'enterprise';

  // ---------- 字体（不打包字库，用系统字体；spec 风险 R3） ----------
  var FONT_FAMILY = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",-apple-system,"Helvetica Neue",sans-serif';
  var FONT_SERIF = '"Songti SC","STSong","SimSun",serif';

  // ---------- 品牌区文案（默认 = 远景记账；可用表单字段覆盖，实现通用化） ----------
  var BRAND_PRESETS = {
    jizhang: {
      key: 'jizhang', name: '远景记账', sub: 'YUANJING BOOKKEEPING',
      tagline: '让钱为你工作 · 记账 · 抽卡 · 理财成长', footer: '远景记账 · 记录每一天'
    },
    enterprise: {
      key: 'enterprise', name: '跃迁智能', sub: 'YUEQIAN AI',
      tagline: '企业知识库 · 客服机器人 · 验收制交付', footer: '跃迁智能 · 企业 AI 员工服务'
    }
  };
  var DEFAULT_BRAND = 'jizhang';
  var BRAND_NAME = '远景记账';
  var BRAND_SUB = 'YUANJING BOOKKEEPING';
  var BRAND_TAGLINE = '让钱为你工作 · 记账 · 抽卡 · 理财成长';

  // ---------- 码旁文案（随码模式联动）----------
  var CODE_CTA = {
    enterprise: '了解企业 AI 员工',
    miniprogram: '扫码进入小程序',
    url: '扫码打开链接',
    upload: '扫码查看'
  };
  var CODE_TIP = {
    enterprise: '扫码了解企业 AI 员工服务',
    miniprogram: '扫码进入远景记账小程序',
    url: '扫码打开链接',
    upload: '扫码查看'
  };
  var FOOTER_TIP = '扫码进入远景记账小程序';
  var FOOTER_PURE = '远景记账 · 记录每一天';

  // ---------- 动效 ----------
  var SCROLL_ANIM_MS = 420;   // 卷轴展开时长（300–500ms）
  var GLOW_ANIM_MS = 900;     // 墨迹光晕淡入时长

  // ---------- 音效（股东黄金标准） ----------
  var AUDIO_PEAK_MAX = 0.62;        // 峰值上限
  var AUDIO_ZCR_MAX = 2600;         // 零交叉率上限（次/秒）
  var AUDIO_ATTACK_MIN = 0.004;     // 软起音下限 4ms
  var AUDIO_ATTACK_MAX = 0.025;     // 软起音上限 25ms
  var AUDIO_HARMONICS = [1, 2, 3, 4];       // 整数倍泛音
  var AUDIO_HARMONIC_GAIN = [1, 0.5, 0.25, 0.125]; // 幅度递减
  var AUDIO_BASE_FREQ = 196;        // 基频 G3 附近
  var AUDIO_DURATION = 2.6;         // 长余韵（秒）
  var AUDIO_TAIL_GAIN = 0.12;       // 尾部底噪幅度

  return {
    WIDTH: WIDTH,
    MIN_HEIGHT: MIN_HEIGHT,
    MAX_HEIGHT: MAX_HEIGHT,
    MARGIN_X: MARGIN_X,
    CONTENT_WIDTH: CONTENT_WIDTH,

    BODY_FONT_STEPS: BODY_FONT_STEPS,
    TITLE_FONT_STEPS: TITLE_FONT_STEPS,
    SUBTITLE_FONT_STEPS: SUBTITLE_FONT_STEPS,
    LINE_HEIGHT_RATIO: LINE_HEIGHT_RATIO,

    TITLE_MAX_LINES: TITLE_MAX_LINES,
    SUBTITLE_MAX_LINES: SUBTITLE_MAX_LINES,
    BODY_MAX_LINES: BODY_MAX_LINES,

    BRAND_H: BRAND_H,
    TITLE_MIN_H: TITLE_MIN_H,
    TITLE_MAX_H: TITLE_MAX_H,
    INFO_MIN_H: INFO_MIN_H,
    INFO_MAX_H: INFO_MAX_H,
    ACTION_H: ACTION_H,
    FOOTER_H: FOOTER_H,
    ACTION_PREFIX: ACTION_PREFIX,
    ACTION_FONT_SIZE: ACTION_FONT_SIZE,
    ACTION_LINE_H: ACTION_LINE_H,

    CODE_SIZE: CODE_SIZE,
    CODE_MIN_SIZE: CODE_MIN_SIZE,
    CODE_SAFE_RATIO: CODE_SAFE_RATIO,
    CODE_ECC: CODE_ECC,
    CODE_QUIET_MODULES: CODE_QUIET_MODULES,
    MAX_UPLOAD_BYTES: MAX_UPLOAD_BYTES,

    DEFAULT_CTA: DEFAULT_CTA,
    BODY_TRUNCATE_SUFFIX: BODY_TRUNCATE_SUFFIX,
    ELLIPSIS: ELLIPSIS,
    CLOSING_PUNCT: CLOSING_PUNCT,

    LIMITS: LIMITS,
    THEME_KEYS: THEME_KEYS,
    DEFAULT_THEME: DEFAULT_THEME,
    ENTERPRISE_URL: ENTERPRISE_URL,
    CODE_MODES: CODE_MODES,
    DEFAULT_CODE_MODE: DEFAULT_CODE_MODE,

    FONT_FAMILY: FONT_FAMILY,
    FONT_SERIF: FONT_SERIF,

    BRAND_NAME: BRAND_NAME,
    BRAND_SUB: BRAND_SUB,
    BRAND_TAGLINE: BRAND_TAGLINE,
    CODE_CTA: CODE_CTA,
    CODE_TIP: CODE_TIP,
    FOOTER_TIP: FOOTER_TIP,
    FOOTER_PURE: FOOTER_PURE,
    BRAND_PRESETS: BRAND_PRESETS,
    DEFAULT_BRAND: DEFAULT_BRAND,

    SCROLL_ANIM_MS: SCROLL_ANIM_MS,
    GLOW_ANIM_MS: GLOW_ANIM_MS,

    AUDIO_PEAK_MAX: AUDIO_PEAK_MAX,
    AUDIO_ZCR_MAX: AUDIO_ZCR_MAX,
    AUDIO_ATTACK_MIN: AUDIO_ATTACK_MIN,
    AUDIO_ATTACK_MAX: AUDIO_ATTACK_MAX,
    AUDIO_HARMONICS: AUDIO_HARMONICS,
    AUDIO_HARMONIC_GAIN: AUDIO_HARMONIC_GAIN,
    AUDIO_BASE_FREQ: AUDIO_BASE_FREQ,
    AUDIO_DURATION: AUDIO_DURATION,
    AUDIO_TAIL_GAIN: AUDIO_TAIL_GAIN
  };
});
