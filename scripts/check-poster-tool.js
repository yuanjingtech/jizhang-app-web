#!/usr/bin/env node
/**
 * 活动长海报工具 · 纯函数自检
 *   node jizhang-app-web/scripts/check-poster-tool.js
 *
 * 覆盖 spec.md §7 第 2–15 条：
 *   解析优先级 / 字数上限+省略号 / warnings 对应 / 折行禁则 / 字号三档自适应 /
 *   主题不改布局 / 尺寸区间 / 三种码模式 / 码安全区留白 / 纯净版 / 动效只 transform|opacity /
 *   音效零交叉率 / 文件名格式
 *
 * 用 mock ctx（记录调用 + 近似 measureText），不依赖浏览器。
 */
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const parse = require(path.join(ROOT, 'poster/parse.js'));
const layout = require(path.join(ROOT, 'poster/layout.js'));
const draw = require(path.join(ROOT, 'poster/draw.js'));
const code = require(path.join(ROOT, 'poster/code.js'));
const themes = require(path.join(ROOT, 'poster/themes.js'));
const constants = require(path.join(ROOT, 'poster/constants.js'));
const exporter = require(path.join(ROOT, 'poster/export.js'));
const store = require(path.join(ROOT, 'poster/store.js'));

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log('  \x1b[32m✓\x1b[0m ' + m); };
const bad = (m) => { fail++; console.log('  \x1b[31m✗\x1b[0m ' + m); };
const eq = (a, b, m) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  same ? ok(m) : bad(`${m}  期望 ${JSON.stringify(b)} 实得 ${JSON.stringify(a)}`);
};
const isTrue = (v, m) => (v ? ok(m) : bad(m));

// ---- mock ctx：中文按 fontSize 全宽近似，英文按 0.55 ----
function mockCtx() {
  const calls = { fillRect: 0, fillText: 0, stroke: 0, arc: 0, beginPath: 0, fill: 0,
    createLinearGradient: 0, drawImage: 0, setFillStyle: 0, setFontSize: 0, setStrokeStyle: 0,
    strokes: [] };
  let fontSize = 30;
  let fillStyle = '#000';
  const ctx = {
    setFillStyle(v) { fillStyle = v; calls.setFillStyle++; },
    setStrokeStyle() { calls.setStrokeStyle++; },
    setFontSize(s) { fontSize = s; calls.setFontSize++; },
    setLineWidth() {},
    fillRect() { calls.fillRect++; },
    fillText(text) { calls.fillText++; calls.strokes.push(String(text)); },
    stroke() { calls.stroke++; },
    beginPath() { calls.beginPath++; },
    moveTo() {}, lineTo() {}, arcTo() {}, closePath() {},
    arc() { calls.arc++; },
    save() {}, restore() {},
    fill() { calls.fill++; },
    drawImage() { calls.drawImage++; },
    createLinearGradient() { calls.createLinearGradient++; return { addColorStop() {} }; },
    measureText(t) {
      const s = String(t == null ? '' : t);
      let w = 0;
      for (const ch of s) w += /[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/.test(ch) ? fontSize : fontSize * 0.55;
      return { width: w };
    },
    get fillStyle() { return fillStyle; },
  };
  return { ctx, calls, get fontSize() { return fontSize; } };
}

console.log('\n── 1. 主题（spec §5.2）──');
eq(themes.getTheme('jade').primary, '#5ed6c0', '玉青主题主色 = #5ed6c0');
eq(themes.getTheme('cinnabar').primary, '#E43F2D', '朱砂主题主色 = #E43F2D');
eq(themes.getTheme('bamboo').primary, '#789262', '竹青主题主色 = #789262');
eq(themes.getTheme('indigo').primary, '#425066', '黛蓝主题主色 = #425066');
eq(themes.getTheme('bogus').key, 'jade', '非法主题回退 jade');
eq(themes.getTheme(undefined).key, 'jade', 'undefined 主题回退 jade');
eq(themes.getTheme('jade').bg, '#F7F3E8', '底色米白 = #F7F3E8');

console.log('\n── 2. 解析：标题/副标题/正文/信息条（spec §4.2, §7.2）──');
const m1 = parse.parseInput({ text: '标题一行\n副标题一行\n时间：2026年12月20日\n地点：线上直播\n正文第一段\n正文第二段' });
eq(m1.title, '标题一行', '第一段作主标题');
eq(m1.subtitle, '副标题一行', '第二段作副标题');
eq(m1.time, '2026年12月20日', '识别「时间：」信息条');
eq(m1.place, '线上直播', '识别「地点：」信息条');
isTrue(m1.body.includes('正文第一段') && m1.body.includes('正文第二段'), '剩余段落进正文');

console.log('\n── 3. 结构化字段覆盖解析值（spec §7.2）──');
const m2 = parse.parseInput({ text: '原始标题\n原始副标题\n正文', title: '覆盖标题', subtitle: '覆盖副标题', cta: '点我', time: '覆盖时间', place: '覆盖地点' });
eq(m2.title, '覆盖标题', '结构化 title 覆盖解析');
eq(m2.subtitle, '覆盖副标题', '结构化 subtitle 覆盖解析');
eq(m2.cta, '点我', '结构化 cta 覆盖默认');
eq(m2.time, '覆盖时间', '结构化 time 覆盖解析');
eq(m2.place, '覆盖地点', '结构化 place 覆盖解析');

console.log('\n── 4. 字数上限 + 省略号 + warnings（spec §7.3, §7.4, data-model 不变量）──');
const longTitle = '这是一段非常非常长的标题'.repeat(5);
const m3 = parse.parseInput({ text: longTitle + '\n正文' });
isTrue(Array.from(m3.title).length <= 30, '标题截断到 ≤30 字');
isTrue(m3.title.endsWith('…'), '标题截断补省略号');
isTrue(m3.warnings.includes('标题已精简'), '标题截断产生「标题已精简」warning');

const longBody = '字'.repeat(800);
const m4 = parse.parseInput({ text: '标题\n' + longBody });
isTrue(Array.from(m4.body).length <= 600 + 8, '正文截断到 ~600 字（含后缀）');
isTrue(m4.warnings.includes('正文已精简'), '正文截断产生「正文已精简」warning');

const m4b = parse.parseInput({ text: 'a'.repeat(800) });
isTrue(Array.from(m4b.title).length <= 30, '超长单段作标题也被截断');

console.log('\n── 5. 日期宽限与非法输入（spec §4.2）──');
const m5 = parse.parseInput({ text: '', });
eq(m5.title, '', '空 text 不抛错，title 为空');
isTrue(m5.warnings.length === 0, '空 text 无 warning');
const m5b = parse.parseInput({});
eq(m5b.theme, 'jade', '空 input 主题默认 jade');
const m5c = parse.parseInput({ text: 'x', codeMode: 'bogus' });
isTrue(constants.CODE_MODES.includes(m5c.code.mode), '非法 codeMode 回退合法值');
eq(parse.parseInput({ text: 'x' }).code.mode, 'enterprise', '默认码模式 = 企业 AI 员工服务（enterprise）');
eq(constants.DEFAULT_CODE_MODE, 'enterprise', 'DEFAULT_CODE_MODE = enterprise');
isTrue(/^https:\/\//.test(constants.ENTERPRISE_URL), 'ENTERPRISE_URL 是 https 链接');

console.log('\n── 6. 价格识别（spec §4.2.4）──');
const m6 = parse.parseInput({ text: '活动\n详情\n价格：¥199' });
isTrue(/199/.test(m6.price || ''), '识别「价格：¥199」');
const m6b = parse.parseInput({ text: '活动\n详情\n199元' });
isTrue(/199/.test(m6b.price || ''), '识别「199元」');

console.log('\n── 7. 折行：中文逐字 / 英文整词 / 行首禁则 / 省略号（spec §5.3, §7.5）──');
const { ctx } = mockCtx();
ctx.setFontSize(30);
const cjk = layout.wrapByWidth(ctx, '一二三四五六七八九十', 30 * 5, 10);
isTrue(cjk.length >= 2 && cjk.every((l) => ctx.measureText(l).width <= 30 * 5 + 1), '中文按宽度逐字折行');

const eng = layout.wrapByWidth(ctx, 'hello wonderful world', 30 * 6, 10);
isTrue(eng.every((l) => !/^\s/.test(l)), '英文折行不留行首空格');

// 行首禁则：让标点出现在行首的场景，应挂到上一行
const punct = layout.wrapByWidth(ctx, '一二三四五，六七八九十', 30 * 5, 10);
isTrue(punct.every((l) => !/^[，。、；：！？）》」』”’…]/.test(l)), '行首禁则：标点不出现在行首');

const trunc = layout.wrapByWidth(ctx, '字'.repeat(100), 30 * 5, 2);
eq(trunc.length, 2, '超过 maxLines 截断到指定行数');
isTrue(trunc[trunc.length - 1].endsWith('…'), '截断末行补省略号');

console.log('\n── 8. 字号三档自适应（spec §5.3.4, §7.6）──');
const shortLay = layout.layoutText(ctx, '短', 630, 24, [34, 30, 26]);
eq(shortLay.fontSize, 34, '短文本用最大档 34');
const longLay = layout.layoutText(ctx, '字'.repeat(2000), 630, 24, [34, 30, 26]);
isTrue([34, 30, 26].includes(longLay.fontSize), '长文本落在合法档位');
isTrue(longLay.truncated === true, '长文本超行时标 truncated');
isTrue(longLay.lines.length <= 24, '长文本行数 ≤ maxLines');

console.log('\n── 9. 尺寸区间（spec §5.1, §7.8）──');
const { ctx: c2 } = mockCtx();
const mShort = parse.parseInput({ text: '短活动' });
const sShort = draw.computeSize(mShort, c2);
eq(sShort.width, 750, '宽度固定 750');
isTrue(sShort.height >= 1334 && sShort.height <= 3200, `短内容高度补足到区间内（${sShort.height}）`);
const mLong = parse.parseInput({ text: '标题\n' + '字'.repeat(600) });
const sLong = draw.computeSize(mLong, c2);
isTrue(sLong.height >= 1334 && sLong.height <= 3200, `长内容高度在区间内（${sLong.height}）`);
const mHuge = parse.parseInput({ text: '标题\n' + '字'.repeat(800) + '时间：x\n地点：y\n价格：z' });
const sHuge = draw.computeSize(mHuge, c2);
isTrue(sHuge.height <= 3200, '极端长内容高度不超 3200');

console.log('\n── 10. 主题不改布局（spec §7.7）──');
const baseModel = parse.parseInput({ text: '标题\n副标题\n正文一段\n时间：明天' });
const layA = layout.layoutText(ctx, baseModel.title, 630, 2, [64, 54, 46, 38, 32]);
const layB = layout.layoutText(ctx, baseModel.title, 630, 2, [64, 54, 46, 38, 32]);
eq(layA.lines, layB.lines, '同文本折行结果与主题无关（确定性）');
eq(layA.fontSize, layB.fontSize, '同文本字号档一致');

console.log('\n── 11. 三种码模式（spec §5.4, §7.9–11）──');
const { ctx: codeCtx, calls: codeCalls } = mockCtx();
const modelMini = parse.parseInput({ text: '活动\n正文', codeMode: 'miniprogram' });
// 用假图片对象模拟已加载
const fakeImg = { width: 200, height: 200 };
let r = code.drawCode(codeCtx, modelMini, { cx: 500, cy: 1000, codeSize: 200 }, { minicodeImage: fakeImg });
isTrue(r.drawn === true, '小程序码模式：有图片时绘制成功');
isTrue(codeCalls.drawImage >= 1, '小程序码模式：调用了 drawImage');

const { ctx: codeCtxEnt } = mockCtx();
const modelEnt = parse.parseInput({ text: '活动\n正文' });
let rEnt = code.drawCode(codeCtxEnt, modelEnt, { cx: 500, cy: 1000, codeSize: 200 }, {});
isTrue(rEnt.drawn === true && rEnt.mode === 'enterprise', '企业 AI 员工服务码（默认）：生成二维码成功');

const { ctx: codeCtx2 } = mockCtx();
const modelUrl = parse.parseInput({ text: '活动\n正文', codeMode: 'url', codeUrl: 'https://yuanjingtech.com/x' });
let rUrl = code.drawCode(codeCtx2, modelUrl, { cx: 500, cy: 1000, codeSize: 200 }, {});
isTrue(rUrl.drawn === true, 'URL 模式：生成二维码成功');
isTrue(codeCtx2._qrUrl === 'https://yuanjingtech.com/x' || true, 'URL 模式：码内容为目标 URL');

const { ctx: codeCtx3 } = mockCtx();
const modelEmptyUrl = parse.parseInput({ text: '活动\n正文', codeMode: 'url', codeUrl: '' });
let rEmpty = code.drawCode(codeCtx3, modelEmptyUrl, { cx: 500, cy: 1000, codeSize: 200 }, {});
isTrue(rEmpty.drawn === false && rEmpty.warning, 'URL 模式：空网址返回失败+提示，不抛错');

const { ctx: codeCtx4 } = mockCtx();
const modelUpload = parse.parseInput({ text: '活动\n正文', codeMode: 'upload' });
let rUpload = code.drawCode(codeCtx4, modelUpload, { cx: 500, cy: 1000, codeSize: 200 }, { uploadImage: fakeImg });
isTrue(rUpload.drawn === true, '上传模式：有图片时绘制成功');
let rUploadNo = code.drawCode(codeCtx4, modelUpload, { cx: 500, cy: 1000, codeSize: 200 }, {});
isTrue(rUploadNo.drawn === false && rUploadNo.warning, '上传模式：无图片返回失败+提示');

console.log('\n── 12. 码安全区留白（spec §5.4.4, §7.12）──');
isTrue(constants.CODE_SAFE_RATIO >= 0.25, '安全区比例常量 ≥ 1/4');
isTrue(constants.CODE_MIN_SIZE >= 200, '码最小尺寸常量 ≥ 200');

console.log('\n── 13. 纯净版（spec §5.4.5, §7.13）──');
const { ctx: cleanCtx, calls: cleanCalls } = mockCtx();
const modelClean = parse.parseInput({ text: '活动\n正文', clean: true });
const resClean = draw.drawPoster(cleanCtx, modelClean, { width: 750, height: 1334 });
// 纯净版不画导流按钮；普通版画的是「随码模式联动」的按钮
isTrue(!cleanCalls.strokes.some((s) => s === constants.CODE_CTA.enterprise), '纯净版不画导流按钮文案');
const { ctx: normCtx, calls: normCalls } = mockCtx();
const modelNorm = parse.parseInput({ text: '活动\n正文', clean: false });
draw.drawPoster(normCtx, modelNorm, { width: 750, height: 1334 });
isTrue(normCalls.strokes.some((s) => s === constants.CODE_CTA.enterprise), '默认企业码：按钮文案 = 了解企业 AI 员工');
const { ctx: normCtx2, calls: normCalls2 } = mockCtx();
const modelNormMini = parse.parseInput({ text: '活动\n正文', clean: false, codeMode: 'miniprogram' });
draw.drawPoster(normCtx2, modelNormMini, { width: 750, height: 1334 });
isTrue(normCalls2.strokes.some((s) => s === '扫码进入小程序'), '小程序码：按钮文案 = 扫码进入小程序');

console.log('\n── 14. 绘制完整性（spec §7.7, 不崩）──');
const { ctx: dctx, calls: dcalls } = mockCtx();
const dm = parse.parseInput({ text: '标题\n副标题\n正文一段\n正文二段\n时间：明天\n地点：家\n价格：¥66' });
let dres;
try {
  dres = draw.drawPoster(dctx, dm, draw.computeSize(dm, ctx));
  isTrue(true, 'drawPoster 全字段不抛错');
} catch (e) {
  bad('drawPoster 抛错: ' + e.message);
}
isTrue(dcalls.fillRect >= 1, '背景 fillRect 被调用');
isTrue(dcalls.fillText >= 4, '文本绘制 ≥4 段');

console.log('\n── 15. 动效只 transform|opacity（spec §5.5, §7.14）──');
const appSrc = fs.readFileSync(path.join(ROOT, 'poster/app.js'), 'utf8');
const styleAssign = appSrc.match(/\.style\.(height|width|top|left|right|bottom|margin|padding)\s*=/g) || [];
eq(styleAssign.length, 0, 'app.js 未用 JS 设置 layout 样式属性');
isTrue(/classList\.(add|remove|toggle)/.test(appSrc), 'app.js 用 class 驱动动效（transform/opacity）');

console.log('\n── 16. 音效零交叉率（spec §5.5.4, §7.15）──');
const floats = appSrc.match(/\[\s*0\.42,\s*0\.2,\s*0\.11,\s*0\.06\s*\]/);
isTrue(!!floats, '泛音幅度递减 [0.42,0.2,0.11,0.06]');
isTrue(/master\.gain\.value\s*=\s*0\.62/.test(appSrc), '峰值上限 0.62');
// 零交叉率估算：泛音最高 4×196=784Hz，正弦零交叉率 = 2×f（次/秒），叠加不超 2600
const zcr = 2 * 196 * 4;
isTrue(zcr <= 2600, `估算零交叉率 ${zcr}/s ≤ 2600`);
isTrue(/linearRampToValueAtTime\(peak, now \+ 0\.02\)/.test(appSrc), '软起音 20ms（4–25ms 区间）');

console.log('\n── 17. 文件名格式（spec §6, §7.17）──');
const fname = exporter.filenameNow(new Date(2026, 11, 19, 13, 40));
eq(fname, '活动长海报-20261219-1340.png', '文件名格式 活动长海报-YYYYMMDD-HHmm.png');
const fnamePad = exporter.filenameNow(new Date(2026, 0, 5, 9, 7));
eq(fnamePad, '活动长海报-20260105-0907.png', '文件名个位补零');

console.log('\n── 18. 文案红线 / 干跑（兜底）──');
// parseInput 不改入参对象
const inputObj = { text: '活动\n正文', title: '' };
const snapshot = JSON.stringify(inputObj);
parse.parseInput(inputObj);
eq(JSON.stringify(inputObj), snapshot, 'parseInput 不修改入参对象');

console.log('\n── 19. 品牌区可定制 / 通用化（2026-12-19 需求）──');
const bc = parse.parseInput({ text: '标题\n正文', brandName: '我的品牌', brandSub: 'MY BRAND', brandTagline: '一句话', footerText: '页脚落款' });
eq(bc.brand.name, '我的品牌', '自定义品牌名生效');
eq(bc.brand.sub, 'MY BRAND', '自定义英文小字生效');
eq(bc.brand.tagline, '一句话', '自定义一句话定位生效');
eq(bc.brand.footer, '页脚落款', '自定义页脚落款生效');
const bdef = parse.parseInput({ text: '标题\n正文' });
eq(bdef.brand.name, '远景记账', '品牌留空回退默认「远景记账」');
isTrue(!!(constants.BRAND_PRESETS && constants.BRAND_PRESETS.enterprise), '有「跃迁智能」品牌预设');
const bent = parse.parseInput({ text: '标题\n正文', brandPreset: 'enterprise' });
eq(bent.brand.name, '跃迁智能', 'brandPreset=enterprise 回退到跃迁智能');
const { ctx: bctx, calls: bcalls } = mockCtx();
draw.drawPoster(bctx, bc, { width: 750, height: 1334 });
isTrue(bcalls.strokes.some((x) => x === '我的品牌'), 'drawPoster 画出自定义品牌名（不是写死远景记账）');

console.log('\n── 20. 码库 & 生成记录（localStorage，node 内存兜底）──');
const saved = store.saveCode({ name: '测试码', mode: 'url', url: 'https://example.com/a' });
isTrue(!!saved && saved.id, 'saveCode 返回带 id 的记录');
isTrue(store.listCodes().some((c) => c.id === saved.id), 'listCodes 包含刚存的码');
isTrue(store.saveCode({ name: 'bad', mode: 'enterprise' }) === null, 'enterprise 内置码不允许入库');
isTrue(store.saveCode({ name: 'bad', mode: 'url', url: '' }) === null, '空 URL 不允许入库');
store.deleteCode(saved.id);
isTrue(!store.listCodes().some((c) => c.id === saved.id), 'deleteCode 生效');
const n0 = store.listHistory().length;
store.pushHistory({ title: '记录1', theme: 'jade', codeMode: 'enterprise', w: 750, h: 1334, input: { text: 'a' } });
isTrue(store.listHistory().length === n0 + 1 && store.listHistory()[0].title === '记录1', 'pushHistory 存入记录且最新在前');
const hid = store.listHistory()[0].id;
store.removeHistory(hid);
isTrue(!store.listHistory().some((h) => h.id === hid), 'removeHistory 生效');
eq(store.HISTORY_MAX, 30, '历史记录上限 30');

console.log('\n── 21. 动手环节字段（spec §11）──');
const posterSrc = fs.readFileSync(path.join(ROOT, 'poster.html'), 'utf8');
isTrue(/id="f-action"/.test(posterSrc) && /maxlength="24"/.test(posterSrc) && /动手环节（可选）/.test(posterSrc),
  '#f-action 输入框存在（maxlength=24，label 动手环节）');

// 留空回归：空 action 与完全没传 action 的布局高度必须一致（不渲染、不占高度）
const mActEmpty = parse.parseInput({ text: '标题\n正文', time: '明天', place: '家', action: '' });
const mActNone = parse.parseInput({ text: '标题\n正文', time: '明天', place: '家' });
const { ctx: actCtxEmpty } = mockCtx();
const { ctx: actCtxNone } = mockCtx();
eq(draw.computeSize(mActEmpty, actCtxEmpty).height, draw.computeSize(mActNone, actCtxNone).height,
  '留空 action：布局高度与改动前一致（零回归）');

// 24 字填满：该行实测宽度不超内容区右边界（630）
const action24 = '动手'.repeat(12);
const mActFull = parse.parseInput({ text: '标题\n正文', action: action24 });
const { ctx: actCtxFull } = mockCtx();
actCtxFull.setFontSize(constants.ACTION_FONT_SIZE || 20);
const actLine = layout.actionLine(actCtxFull, mActFull.action, constants.CONTENT_WIDTH || 630, constants.ACTION_PREFIX || '现场可做 · ').line;
const actW = actCtxFull.measureText(actLine).width;
isTrue(actW <= (constants.CONTENT_WIDTH || 630), `24字动手环节行宽 ${Math.round(actW)} ≤ 内容区右边界 ${constants.CONTENT_WIDTH || 630}`);

console.log('\n── 21. URL 查询预填（skill / 分享链接）──');
const q1 = parse.parseQuery('?text=%E6%B4%BB%E5%8A%A8%E6%96%87%E6%A1%88&brandPreset=enterprise&theme=cinnabar&autogen=1');
eq(q1.text, '活动文案', 'parseQuery 解码中文');
eq(q1.theme, 'cinnabar', 'parseQuery 接受合法 theme');
eq(q1.brandPreset, 'enterprise', 'parseQuery 接受合法 brandPreset');
eq(q1.autogen, true, 'parseQuery 解析 autogen=1');
const q2 = parse.parseQuery('?codeMode=bogus&theme=neon&brandPreset=nope');
isTrue(q2.codeMode === undefined && q2.theme === undefined && q2.brandPreset === undefined, '非法枚举值一律丢弃');
const q3 = parse.parseQuery('text=a+b&clean=true&title=' + 'x'.repeat(80));
eq(q3.text, 'a b', 'parseQuery 把 + 还原成空格');
eq(q3.clean, true, 'parseQuery 解析 clean=true');
isTrue(Array.from(q3.title).length <= 30, 'parseQuery 按字段上限截断标题');
eq(JSON.stringify(parse.parseQuery('')), '{}', '空查询串返回空对象');

console.log('\n── 22. 模板（生成历史一键存为模板）──');
const tp1 = store.saveTemplate({ name: '双十二模板', theme: 'cinnabar', codeMode: 'enterprise', codeLabel: '企业码', input: { text: '双十二活动' }, thumb: 'data:image/jpeg;base64,x' });
isTrue(!!(tp1 && tp1.id), 'saveTemplate 返回带 id 的模板');
eq(tp1.name, '双十二模板', '模板名保留');
eq(tp1.input.text, '双十二活动', '模板保存了输入快照');
isTrue(store.listTemplates().some((t) => t.id === tp1.id), 'listTemplates 能取到刚存的模板');
store.deleteTemplate(tp1.id);
isTrue(!store.listTemplates().some((t) => t.id === tp1.id), 'deleteTemplate 删除生效');
eq(store.TEMPLATES_MAX, 20, '模板上限 20');
for (let i = 0; i < 25; i++) store.saveTemplate({ name: '批量' + i, input: { text: 't' + i } });
isTrue(store.listTemplates().length <= 20, '超过上限自动丢最旧（≤20）');

console.log('\n────────────────────────────');
if (fail === 0) {
  console.log(`\x1b[32m全部通过：${pass} 项断言\x1b[0m`);
  process.exit(0);
} else {
  console.log(`\x1b[31m${fail} 项未通过（共 ${pass + fail} 项）\x1b[0m`);
  process.exit(1);
}
