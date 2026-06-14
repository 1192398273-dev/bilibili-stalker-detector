// ==UserScript==
// @name b站成分鉴定器 V1.6
// @namespace https://greasyfork.org/zh-CN/scripts
// @version 1.6
// @author Deepseek+Openclaw
// @license MIT
// @homepageURL https://github.com/bamboocat88/bilibili-stalker-detector
// @supportURL https://github.com/bamboocat88/bilibili-stalker-detector/issues
// @run-at document-idle
// @description 在B站评论区自动标记成分：关注UID+签名+作品+动态内容四重检测，支持13款游戏/虚拟主播
// @match https://www.bilibili.com/video/*
// @match https://www.bilibili.com/read/*
// @match https://www.bilibili.com/bangumi/*
// @match https://t.bilibili.com/*
// @icon https://static.hdslb.com/images/favicon.ico
// @grant none
// @downloadURL https://raw.githubusercontent.com/bamboocat88/bilibili-stalker-detector/main/bili-stalker-detector.user.js
// @updateURL https://raw.githubusercontent.com/bamboocat88/bilibili-stalker-detector/main/bili-stalker-detector.meta.js
// ==/UserScript==

/*
 * 哔哩哔哩成分检测器 (Bilibili Stalker Detector)
 *
 * 工作原理：
 * 1. 穿透B站评论区多层 Shadow DOM，提取所有用户 UID
 * 2. 四重检测逐层递进：
 *    ① 关注列表 → UID精确匹配 + 昵称/签名关键词匹配
 *    ② 作品列表 → 作品标题关键词匹配
 *    ③ 动态内容 → 用户近期动态关键词匹配（跳过直播/评分等无文本类型）
 * 3. 匹配到则在该用户的头像旁显示成分标签（最多5个）
 *
 * 技术细节：
 * - Shadow DOM 穿透：评论区多层 Shadow DOM，脚本递归穿透查找
 * - 请求队列 + 300ms 间隔：避免触发 B站 API 风控
 * - MutationObserver + 定时器双保险：覆盖虚拟滚动、懒加载等场景
 * - UID 去重：已标记的用户不再重复请求
 * - v1.5 优化：作品+动态并行请求，关注列表命中5标签提前退出
 * - v1.6 优化：防重复执行守卫 + 缓存定期清理机制
 *
 * 自定义标签：
 * - 修改 CHECKERS 中任意 name 即可更改显示名称
 * - 米哈游股东/长老标签通过 type 字段自动识别，改 name 不影响合并逻辑
 * - 增删条目只需在 CHECKERS 数组中操作，颜色和头像跟随条目
 */

(function() {
 'use strict';

 if (window.__BILI_COMP_LOADED__) return;
window.__BILI_COMP_LOADED__ = true;

 /* ─────────────── 用户可编辑配置区 ─────────────── */
 /* 改显示名称直接改 name 就行，颜色和头像自动对应，不用改别处 */
 const CHECKERS = [
 { name:"原神", uids:[401742377], keywords:["原神","米哈游"], workKeywords:["原神"], mhy:true,
 bg:"rgba(67,183,100,0.25)", txt:"#43b764",
 img:"https://i2.hdslb.com/bfs/face/d2a95376140fb1e5efbcbed70ef62891a3e5284f.jpg@48w_48h_1s.avif" },
 { name:"崩坏3", uids:[27534330], keywords:["崩坏3"], workKeywords:["崩坏3"], mhy:true,
 bg:"rgba(196,73,79,0.25)", txt:"#c4494f",
 img:"https://i0.hdslb.com/bfs/face/f861b2ff49d2bb996ec5fd05ba7a1eeb320dbf7b.jpg@48w_48h_1s.avif" },
 { name:"崩铁", uids:[1340190821,508103429], keywords:["崩铁","星穹铁道","崩坏：星穹铁道"], workKeywords:["崩铁","星穹铁道"], mhy:true,
 bg:"rgba(84,119,204,0.25)", txt:"#5477cc",
 img:"https://i2.hdslb.com/bfs/face/c27e19b8861be105b9d80b6743756c35027ae736.jpg@48w_48h_1s.avif" },
 { name:"王者荣耀", uids:[57863910,392836434], keywords:["王者荣耀"], workKeywords:["王者荣耀","王者"],
 bg:"rgba(236,172,48,0.25)", txt:"#ecac30",
 img:"https://i2.hdslb.com/bfs/face/effbafff589a27f02148d15bca7e97031a31d772.jpg@48w_48h_1s.avif" },
 { name:"VTB", uids:[672328094,1437582453,1265680561], keywords:["虚拟主播","vtb","vup","vtuber","ヴァーチャル","official","Official","OFFICIAL"], workKeywords:["虚拟主播","vtb","vup"],
 bg:"rgba(183,130,217,0.25)", txt:"#b782d9",
 img:"https://i2.hdslb.com/bfs/face/d399d6f5cf7943a996ae96999ba3e6ae2a2988de.jpg@48w_48h_1s.avif" },
 { name:"Asoul", uids:[703007996,547510303,672342685,351609538,672346917,672353429], keywords:["asoul","贝拉","乃琳","珈乐","向晚","嘉然"], workKeywords:["asoul","贝拉","乃琳","珈乐","向晚","嘉然"],
 bg:"rgba(43,178,201,0.25)", txt:"#2bb2c9",
 img:"https://i2.hdslb.com/bfs/face/43b21998da8e7e210340333f46d4e2ae7ec046eb.jpg@48w_48h_1s.avif" },
 { name:"明日方舟", uids:[161775300], keywords:["明日方舟","鹰角"], workKeywords:["明日方舟"],
 bg:"rgba(45,52,54,0.25)", txt:"#2d3436",
 img:"https://i2.hdslb.com/bfs/face/d4005a0f9b898d8bb049caf9c6355f8e8f772a8f.jpg@48w_48h_1s.avif" },
 { name:"鸣潮", uids:[1955897084], keywords:["鸣潮","库洛"], workKeywords:["鸣潮"],
 bg:"rgba(225,112,85,0.25)", txt:"#e17055",
 img:"https://i2.hdslb.com/bfs/face/d5e2f2f5f5a9e82d0c4fd4f66b40b883d7a4e336.jpg@48w_48h_1s.avif" },
 { name:"绝区零", uids:[1636034895], keywords:["绝区零"], workKeywords:["绝区零"], mhy:true,
 bg:"rgba(255,211,67,0.25)", txt:"#b7950b",
 img:"https://i2.hdslb.com/bfs/face/f013e3aacdc4e3254a476648e1cec3f39b7df097.jpg@48w_48h_1s.avif" },
 { name:"战双帕弥什", uids:[382651856], keywords:["战双","帕弥什"], workKeywords:["战双","帕弥什"],
 bg:"rgba(108,92,231,0.25)", txt:"#6c5ce7",
 img:"https://i2.hdslb.com/bfs/face/29d40886bc649fd2b81793c17077728820d411b6.jpg@48w_48h_1s.avif" },
 { name:"碧蓝航线", uids:[233114659], keywords:["碧蓝航线","蛮啾"], workKeywords:["碧蓝航线"],
 bg:"rgba(9,132,227,0.25)", txt:"#0984e3",
 img:"https://i2.hdslb.com/bfs/face/1fd5b43d5f619e6df8c8adcf13c962a3e80ee971.jpg@48w_48h_1s.avif" },
 { name:"重返未来1999", uids:[1197454103], keywords:["重返未来1999","重返未来","深蓝互动"], workKeywords:["重返未来"],
 bg:"rgba(179,57,57,0.25)", txt:"#b33939",
 img:"https://i2.hdslb.com/bfs/face/6a1936d5cb5b315311fedbf2d4793c4d404cac83.jpg@48w_48h_1s.avif" },
 { name:"异环", uids:[3546636978489848], keywords:["异环"], workKeywords:["异环"],
 bg:"rgba(0,184,148,0.25)", txt:"#00b894",
 img:"https://i2.hdslb.com/bfs/face/5790579b2517b237df23d765719157ddf3537091.jpg@48w_48h_1s.avif" },
 /* ↓ 合并标签：type 是内部标识（不要改），name 是显示名称（可以改） */
 { name:"米哈游股东", type:"mhy-shareholder", uids:[], keywords:[], workKeywords:[],
 bg:"rgba(255,215,0,0.25)", txt:"#b8860b",
 img:"https://i2.hdslb.com/bfs/face/ad15d0c73aeed1eae54a6948b94b44230a405eea.jpg@48w_48h_1s.avif" },
 { name:"米哈游长老", type:"mhy-elder", uids:[], keywords:[], workKeywords:[],
 bg:"rgba(205,127,50,0.22)", txt:"#8b5a2b",
 img:"https://i2.hdslb.com/bfs/face/ad15d0c73aeed1eae54a6948b94b44230a405eea.jpg@48w_48h_1s.avif" },
 ];
 /* ─────────────── 配置区结束 ─────────────── */

 /* 构建查找表 */
 var TAG = {};
 var MERGED_TAGS = {};      /* type → name */
 var ACTIVE_CHECKERS = [];  /* 剔除合并标签后的检测条目 */
 var MIHOYO_GAMES = [];     /* 参与合并的米家游戏名列表 */

 CHECKERS.forEach(function(c) {
 TAG[c.name] = c;
 if (c.type) { MERGED_TAGS[c.type] = c.name; return; }
 ACTIVE_CHECKERS.push(c);
 if (c.mhy) MIHOYO_GAMES.push(c.name);
 });

 /* ─────────────── 动画CSS ─────────────── */
 var ANIM_CSS = '@keyframes mhyFlash{' +
 '0%,100%{background:rgba(255,215,0,0.25)}50%{background:rgba(255,215,0,0.55)}' +
 '}@keyframes mhyFlashDim{' +
 '0%,100%{background:rgba(205,127,50,0.18)}50%{background:rgba(205,127,50,0.45)}' +
 '}';

 function injectAnimStyle(target) {
 if (!target || target.querySelector('#mhy-flash-anim')) return;
 var s = document.createElement('style');
 s.id = 'mhy-flash-anim';
 s.textContent = ANIM_CSS;
 target.appendChild(s);
 }
 injectAnimStyle(document.head);

 /* ─────────────── 请求队列 ─────────────── */
 var MAX_PROCESSED_UIDS = 500;
 var cache = {};
 var processedUids = {};
 var requestQueue = [];
 var processing = false;

 const FOLLOWS_API = 'https://api.bilibili.com/x/relation/followings?vmid=';
 const WORKS_API   = 'https://api.bilibili.com/x/space/wbi/arc/search?mid=';
 const DYNAMICS_API = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=';

 /* 跳过的动态类型：直播推荐/直播 */
 const DYNAMIC_SKIP_TYPES = {
 'DYNAMIC_TYPE_LIVE_RCMD': true,
 'DYNAMIC_TYPE_LIVE': true
 };

 function makeBadgeEl(badges) {
 var wrap = document.createElement('span');
 wrap.style.cssText = 'display:inline-flex;align-items:center;gap:1px;margin:0 1px;vertical-align:middle';
  wrap.setAttribute('data-bili-stalker', '');
 for (var i = 0; i < badges.length; i++) {
 var c = TAG[badges[i]];
 if (!c || !c.name) continue;
 if (c.img) {
 var img = document.createElement('img');
 img.src = c.img; img.alt = c.name; img.onerror = function(){ img.style.display = 'none'; };
 img.style.cssText = 'width:12px;height:12px;border-radius:50%;border:1px solid #fff;display:inline-block';
 wrap.appendChild(img);
 }
 var span = document.createElement('span');
 span.textContent = c.name;
 span.style.cssText =
 'background:' + (c.bg || 'rgba(128,128,128,0.2)') + ';' +
 'color:' + (c.txt || '#666') + ';' +
 'border-radius:4px;padding:0 3px;font-size:9px;line-height:14px';
 if (c.type === 'mhy-shareholder') {
 span.style.animation = 'mhyFlash 0.8s ease-in-out infinite';
 span.style.fontWeight = '700';
 span.style.border = '1px solid rgba(255,215,0,0.6)';
 } else if (c.type === 'mhy-elder') {
 span.style.animation = 'mhyFlashDim 1.2s ease-in-out infinite';
 span.style.fontWeight = '600';
 span.style.border = '1px solid rgba(205,127,50,0.5)';
 }
 wrap.appendChild(span);
 }
 return wrap;
 }

 /* ─────────────── DOM提取 ─────────────── */
 function extractUidFromUserInfo(el) {
 try {
 var sr = el.shadowRoot;
 if (!sr) return null;
 var a = sr.querySelector('#user-name > a');
 if (!a) return null;
 var m = (a.getAttribute('href') || '').match(/space\.bilibili\.com\/(\d+)/);
 return m ? m[1] : null;
 } catch(e) { return null; }
 }

 function extractFromThread(threadEl) {
 try {
 var sr = threadEl.shadowRoot;
 if (!sr) return null;
 var cr = sr.querySelector('bili-comment-renderer#comment');
 if (!cr) return null;
 var csr = cr.shadowRoot;
 if (!csr) return null;
 var ui = csr.querySelector('#header > bili-comment-user-info');
 if (!ui) return null;
 var uid = extractUidFromUserInfo(ui);
 return uid ? { uid:uid, el:ui, shadowRoot:csr } : null;
 } catch(e) { return null; }
 }

 function extractFromReply(replyEl) {
 try {
 var sr = replyEl.shadowRoot;
 if (!sr) return null;
 var ui = sr.querySelector('#body > #main > bili-comment-user-info');
 if (!ui) return null;
 var uid = extractUidFromUserInfo(ui);
 return uid ? { uid:uid, el:ui, shadowRoot:sr } : null;
 } catch(e) { return null; }
 }

 /* ─────────────── 成分匹配 ─────────────── */
 function matchFollowings(list) {
 var badges = [];
 for (var i = 0; i < ACTIVE_CHECKERS.length && badges.length < 5; i++) {
 var c = ACTIVE_CHECKERS[i];
 for (var j = 0; j < list.length; j++) {
 var f = list[j];
 if (c.uids && c.uids.indexOf(f.mid) >= 0) {
 badges.push(c.name); j = list.length; break;
 }
 var text = (f.uname || '') + ' ' + (f.sign || '');
 for (var k = 0; k < (c.keywords || []).length; k++) {
 if (text.indexOf(c.keywords[k]) >= 0) {
 badges.push(c.name); j = list.length; break;
 }
 }
 }
 }
 return badges;
 }

 function mergeMihoyoTags(badges) {
 if (MIHOYO_GAMES.length === 0) return badges;
 var count = 0;
 for (var i = 0; i < MIHOYO_GAMES.length; i++) {
 if (badges.indexOf(MIHOYO_GAMES[i]) >= 0) count++;
 }
 if (count >= 4) {
 var result = [];
 for (var i = 0; i < badges.length; i++) {
 if (MIHOYO_GAMES.indexOf(badges[i]) < 0) result.push(badges[i]);
 }
 result.push(MERGED_TAGS['mhy-shareholder'] || '米哈游股东');
 return result;
 }
 if (count === 3) {
 var result = [];
 for (var i = 0; i < badges.length; i++) {
 if (MIHOYO_GAMES.indexOf(badges[i]) < 0) result.push(badges[i]);
 }
 result.push(MERGED_TAGS['mhy-elder'] || '米哈游长老');
 return result;
 }
 return badges;
 }

 function matchWorks(titles, currentBadges) {
 var badges = currentBadges.slice();
 for (var i = 0; i < ACTIVE_CHECKERS.length && badges.length < 5; i++) {
 var c = ACTIVE_CHECKERS[i];
 if (badges.indexOf(c.name) >= 0) continue;
 var wks = c.workKeywords || [];
 for (var j = 0; j < titles.length; j++) {
 for (var k = 0; k < wks.length; k++) {
 if (titles[j].indexOf(wks[k]) >= 0) {
 badges.push(c.name); j = titles.length; break;
 }
 }
 }
 }
 return badges;
 }

 /* ─────────────── 动态内容提取与匹配 ─────────────── */
 function extractMajorText(major, texts) {
 if (!major) return;
 if (major.archive) {
 if (major.archive.title) texts.push(major.archive.title);
 if (major.archive.desc) texts.push(major.archive.desc);
 }
 if (major.draw && major.draw.items) {
 for (var d = 0; d < major.draw.items.length; d++) {
 var desc = major.draw.items[d].description;
 if (desc && typeof desc === 'string') texts.push(desc);
 }
 }
 if (major.article) {
 if (major.article.title) texts.push(major.article.title);
 if (major.article.desc) texts.push(major.article.desc);
 }
 if (major.opus) {
 if (major.opus.title) texts.push(major.opus.title);
 if (major.opus.summary && major.opus.summary.text) texts.push(major.opus.summary.text);
 }
 }

 function extractDynamicText(item) {
 var m = item.modules;
 if (!m) return '';
 var texts = [];
 var dyn = m.module_dynamic;
 if (dyn) {
 if (dyn.desc && dyn.desc.text) texts.push(dyn.desc.text);
 extractMajorText(dyn.major, texts);
 }
 if (m.module_interaction && m.module_interaction.items) {
 for (var i = 0; i < m.module_interaction.items.length; i++) {
 var inter = m.module_interaction.items[i];
 if (inter.desc && inter.desc.text) texts.push(inter.desc.text);
 }
 }
 if (m.module_author) {
 if (m.module_author.name) texts.push(m.module_author.name);
 if (m.module_author.pub_action) texts.push(m.module_author.pub_action);
 }
 if (item.orig) texts.push(extractDynamicText(item.orig));
 return texts.join(' | ');
 }

 function matchDynamics(items, currentBadges) {
 var badges = currentBadges.slice();
 var remaining = [];
 for (var i = 0; i < ACTIVE_CHECKERS.length; i++) {
 if (badges.indexOf(ACTIVE_CHECKERS[i].name) < 0) remaining.push(ACTIVE_CHECKERS[i]);
 }
 if (remaining.length === 0) return badges;

 var matchCount = 0;
 for (var i = 0; i < items.length; i++) {
 var item = items[i];
 if (DYNAMIC_SKIP_TYPES[item.type]) continue;
 var text = extractDynamicText(item);
 if (text.length < 3) continue;
 if (/^[\d.\s★☆\-+×÷⭐🌟✨]+$/.test(text)) continue;

 for (var j = 0; j < remaining.length; j++) {
 var c = remaining[j];
 var kw = c.workKeywords || [];
 for (var k = 0; k < kw.length; k++) {
 if (text.indexOf(kw[k]) >= 0) {
 badges.push(c.name);
 remaining.splice(j, 1);
 j--;
 matchCount++;
 break;
 }
 }
 if (remaining.length === 0) break;
 }
 if (remaining.length === 0 || badges.length >= 5) break;
 if (matchCount >= 3) break;
 }
 return badges;
 }

 function hasUnmatched(badges) {
 for (var i = 0; i < ACTIVE_CHECKERS.length; i++) {
 if (badges.indexOf(ACTIVE_CHECKERS[i].name) < 0) return true;
 }
 return false;
 }

 /* ─────────────── 异步处理流程 ─────────────── */
 async function processQueue() {
 processing = true;
 while (requestQueue.length > 0) {
 var item = requestQueue.shift();
 if (cache[item.uid]) { item.cb(cache[item.uid].badges); continue; }

 var badges = [];

 // ① 关注列表
 try {
 var r1 = await fetch(FOLLOWS_API + item.uid + '&ps=50', { credentials:'include' });
 var d1 = await r1.json();
 if (d1.code === 0 && d1.data && d1.data.list) {
 badges = matchFollowings(d1.data.list);
 }
 } catch(e) {}

 // ② 作品 + 动态 并行请求（标签未满且还有未匹配条目时）
 if (badges.length < 5 && hasUnmatched(badges)) {
 try {
 var results = await Promise.allSettled([
 fetch(WORKS_API + item.uid + '&ps=10&pn=1', { credentials:'include' }),
 fetch(DYNAMICS_API + item.uid, { credentials:'include' })
 ]);
 // 作品
 if (results[0].status === 'fulfilled') {
 var d2 = await results[0].value.json();
 if (d2.code === 0 && d2.data && d2.data.list && d2.data.list.vlist) {
 var titles = d2.data.list.vlist.map(function(v){ return v.title || ''; });
 badges = matchWorks(titles, badges);
 }
 }
 // 动态
 if (results[1].status === 'fulfilled' && badges.length < 5 && hasUnmatched(badges)) {
 var d3 = await results[1].value.json();
 if (d3.code === 0 && d3.data && d3.data.items) {
 badges = matchDynamics(d3.data.items, badges);
 }
 }
 } catch(e) {}
 }

 badges = mergeMihoyoTags(badges);
 cache[item.uid] = { badges:badges };
 item.cb(badges);

 if (requestQueue.length > 0) await new Promise(function(r){ setTimeout(r, 300); });
 }
 processing = false;
 }

 function insertBadgeAfter(hostSR, userEl, wrap) {
 if (!hostSR || !userEl) return;
 injectAnimStyle(hostSR);
 var parent = hostSR.querySelector('#header') || hostSR.querySelector('#body > #main');
 if (!parent) return;
 var next = userEl.nextSibling;
 if (next && next.hasAttribute && next.hasAttribute('data-bili-stalker')) return;
 try { parent.insertBefore(wrap, userEl.nextSibling); } catch(e) {}
 }

 function enqueue(uid, callback) {
 if (cache[uid]) { callback(cache[uid].badges); return; }
 requestQueue.push({ uid:uid, cb:callback });
 if (!processing) processQueue();
 }

 function processOne(info) {
 if (!info || processedUids[info.uid]) return;
 processedUids[info.uid] = true;
  if (Object.keys(processedUids).length > MAX_PROCESSED_UIDS) { processedUids = {}; cache = {}; }
 enqueue(info.uid, function(badges) {
 if (!badges || badges.length === 0) return;
 var seen = {};
 var unique = [];
 for (var i = 0; i < badges.length; i++) {
 if (!seen[badges[i]]) { seen[badges[i]] = true; unique.push(badges[i]); }
 }
 if (unique.length > 5) unique.length = 5;
 try { insertBadgeAfter(info.shadowRoot, info.el, makeBadgeEl(unique)); } catch(e) {}
 });
 }

 /* 带重试的元素提取（首次可能 ShadowDOM 未就绪） */
 function extractWithRetry(extractor, el, retries) {
 if (retries === undefined) retries = 5;
 var info = extractor(el);
 if (!info) {
 if (retries > 0) { setTimeout(function(){ extractWithRetry(extractor, el, retries - 1); }, 600); }
 return;
 }
 processOne(info);
 }

 /* ─────────────── 评论区扫描 ─────────────── */
 function scanReplies(thread) {
 try {
 var tsr = thread.shadowRoot;
 if (!tsr) return;
 var replies = tsr.querySelector('#replies > bili-comment-replies-renderer');
 if (!replies) return;
 var rsr = replies.shadowRoot;
 if (!rsr) {
 var ro = new MutationObserver(function() {
 var r = replies.shadowRoot;
 if (r && r.querySelector('#expander-contents')) {
 ro.disconnect();
 scanReplies(thread);
 }
 });
 ro.observe(replies, { childList:true });
 return;
 }
 var contents = rsr.querySelector('#expander-contents');
 if (!contents) return;
 var replyEls = contents.querySelectorAll('bili-comment-reply-renderer');
 for (var j = 0; j < replyEls.length; j++) extractWithRetry(extractFromReply, replyEls[j]);
 } catch(e) {}
 }

 function scanComments() {
 var comments = document.querySelector('bili-comments');
 if (!comments) return;
 var sr = comments.shadowRoot;
 if (!sr) return;
 var feed = sr.querySelector('#feed');
 if (!feed) return;
 var threads = feed.querySelectorAll('bili-comment-thread-renderer');
 for (var i = 0; i < threads.length; i++) {
 extractWithRetry(extractFromThread, threads[i]);
 scanReplies(threads[i]);
 }
 }

 function observeComments() {
 var comments = document.querySelector('bili-comments');
 if (!comments) return;
 var sr = comments.shadowRoot;
 if (!sr) { setTimeout(observeComments, 500); return; }
 var feed = sr.querySelector('#feed');
 if (!feed) {
 var ro = new MutationObserver(function() {
 if (sr.querySelector('#feed')) { ro.disconnect(); observeComments(); }
 });
 ro.observe(sr, { childList:true, subtree:true });
 return;
 }
 var obs = new MutationObserver(function() { scanComments(); });
 obs.observe(feed, { childList:true, subtree:true });
 scanComments();
 }

 function waitForComments() {
 if (document.querySelector('bili-comments')) {
 observeComments();
 setInterval(scanComments, 3000);
 return;
 }
 setTimeout(waitForComments, 500);
 }

 if (document.readyState === 'complete') { waitForComments(); }
 else { window.addEventListener('load', waitForComments); }

})();
