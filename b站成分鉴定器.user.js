// ==UserScript==
// @name b站成分鉴定器 V1.4
// @namespace https://greasyfork.org/zh-CN/scripts
// @version 1.4
// @author Deepseek+Openclaw
// @license MIT
// @homepageURL https://greasyfork.org/zh-CN/scripts
// @supportURL https://greasyfork.org/zh-CN/scripts
// @run-at document-idle
// @description 在B站评论区自动标记成分：关注UID匹配 + 昵称/签名关键词 + 作品标题关键词三重检测，支持13款游戏/虚拟主播
// @match https://www.bilibili.com/video/*
// @match https://www.bilibili.com/read/*
// @match https://www.bilibili.com/bangumi/*
// @match https://t.bilibili.com/*
// @icon https://static.hdslb.com/images/favicon.ico
// @grant none
// @downloadURL https://update.greasyfork.org/scripts/582295/b%E7%AB%99%E6%88%90%E5%88%86%E9%89%B4%E5%AE%9A%E5%99%A8.user.js
// @updateURL https://update.greasyfork.org/scripts/582295/b%E7%AB%99%E6%88%90%E5%88%86%E9%89%B4%E5%AE%9A%E5%99%A8.meta.js
// ==/UserScript==

/*
 * 哔哩哔哩成分检测器 (Bilibili Stalker Detector)
 *
 * 工作原理：
 * 1. 遍历B站评论区所有用户，提取UID
 * 2. 通过B站 API 查询用户的关注列表
 * 3. 三重检测：UID精确匹配 → 昵称/签名关键词匹配 → 作品标题关键词匹配
 * 4. 匹配到则在该用户的头像旁显示成分标签（最多5个）
 *
 * 技术细节：
 * - Shadow DOM 穿透：B站评论区使用多层 Shadow DOM，脚本递归穿透查找
 * - 请求队列 + 300ms 间隔：避免触发 B站 API 风控
 * - 持续重扫：每3秒检测新加载的评论（B站虚拟滚动会复用/新增DOM）
 * - UID 去重：已标记的用户不再重复请求
 *
 * 颜色方案：各游戏的品牌色
 * 数据来源：各游戏官方B站账号的UID及关键词
 */

(function() {
 'use strict';

 window.__BILI_COMP_LOADED__ = true;

 /* 改显示名称直接改 name 就行，颜色和头像自动对应，不用改别处 */
 const CHECKERS = [
 { name:"原神", uids:[401742377], keywords:["原神","米哈游"], workKeywords:["原神"],
 bg:"rgba(67,183,100,0.25)", txt:"#43b764",
 img:"https://i2.hdslb.com/bfs/face/d2a95376140fb1e5efbcbed70ef62891a3e5284f.jpg@48w_48h_1s.avif" },
 { name:"崩坏3", uids:[27534330], keywords:["崩坏3"], workKeywords:["崩坏3"],
 bg:"rgba(196,73,79,0.25)", txt:"#c4494f",
 img:"https://i0.hdslb.com/bfs/face/f861b2ff49d2bb996ec5fd05ba7a1eeb320dbf7b.jpg@48w_48h_1s.avif" },
 { name:"崩铁", uids:[1340190821,508103429], keywords:["崩铁","星穹铁道","崩坏：星穹铁道"], workKeywords:["崩铁","星穹铁道"],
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
 { name:"绝区零", uids:[1636034895], keywords:["绝区零"], workKeywords:["绝区零"],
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
 { name:"米哈游股东", type:"mhy-shareholder", uids:[], keywords:[], workKeywords:[],
 bg:"rgba(255,215,0,0.25)", txt:"#b8860b",
 img:"https://i2.hdslb.com/bfs/face/ad15d0c73aeed1eae54a6948b94b44230a405eea.jpg@48w_48h_1s.avif" },
 { name:"米哈游长老", type:"mhy-elder", uids:[], keywords:[], workKeywords:[],
 bg:"rgba(205,127,50,0.22)", txt:"#8b5a2b",
 img:"https://i2.hdslb.com/bfs/face/ad15d0c73aeed1eae54a6948b94b44230a405eea.jpg@48w_48h_1s.avif" },
 ];

 /* 注入米哈游股东闪烁动画 */
 if (!document.getElementById('mhy-flash-anim')) {
 var animStyle = document.createElement('style');
 animStyle.id = 'mhy-flash-anim';
 animStyle.textContent = '@keyframes mhyFlash { ' +
   '0%,100% { background:rgba(255,215,0,0.25); } ' +
   '50% { background:rgba(255,215,0,0.55); } ' +
 '} @keyframes mhyFlashDim { ' +
   '0%,100% { background:rgba(205,127,50,0.18); } ' +
   '50% { background:rgba(205,127,50,0.45); } ' +
 '}';
 document.head.appendChild(animStyle);
 }

 /* 构建标签快速查找表 */
 var TAG = {};
 var MERGED_TAGS = {};  /* 合并标签 type→name 映射 */
 CHECKERS.forEach(function(c) {
 TAG[c.name] = c;
 if (c.type) MERGED_TAGS[c.type] = c.name;
 });

 const followsApi = 'https://api.bilibili.com/x/relation/followings?vmid=';
 const worksApi = 'https://api.bilibili.com/x/space/wbi/arc/search?mid=';
 const cache = {};
 var processedUids = {};
 var requestQueue = [];
 var processing = false;

 function makeBadgeEl(badges) {
 var wrap = document.createElement('span');
 wrap.style.cssText = 'display:inline-flex;align-items:center;gap:1px;margin:0 1px;vertical-align:middle';
 for (var i = 0; i < badges.length; i++) {
 var c = TAG[badges[i]];
 if (!c || !c.name) continue;
 if (c.img) {
 var img = document.createElement('img');
 img.src = c.img;
 img.alt = c.name;
 img.style.cssText = 'width:12px;height:12px;border-radius:50%;border:1px solid #fff;display:inline-block';
 wrap.appendChild(img);
 }
 var span = document.createElement('span');
 span.textContent = c.name;
 span.style.cssText = 'background:' + (c.bg || 'rgba(128,128,128,0.2)') + ';color:' + (c.txt || '#666') + ';border-radius:4px;padding:0 3px;font-size:9px;line-height:14px';
 if (c.type === 'mhy-shareholder') {
 span.style.animation = 'mhyFlash 0.8s ease-in-out infinite';
 span.style.fontWeight = '700';
 span.style.border = '1px solid rgba(255,215,0,0.6)';
 }
 if (c.type === 'mhy-elder') {
 span.style.animation = 'mhyFlashDim 1.2s ease-in-out infinite';
 span.style.fontWeight = '600';
 span.style.border = '1px solid rgba(205,127,50,0.5)';
 }
 wrap.appendChild(span);
 }
 return wrap;
 }

 function extractUserInfo(userInfoEl) {
 try {
 var userSr = userInfoEl.shadowRoot;
 if (!userSr) return null;
 var a = userSr.querySelector('#user-name > a');
 if (!a) return null;
 var href = a.getAttribute('href') || '';
 var m = href.match(/space\.bilibili\.com\/(\d+)/);
 if (!m) return null;
 return m[1];
 } catch (e) { return null; }
 }

 function extractUserFromThread(threadEl) {
 try {
 var sr = threadEl.shadowRoot;
 if (!sr) return null;
 var cr = sr.querySelector('bili-comment-renderer#comment');
 if (!cr) return null;
 var csr = cr.shadowRoot;
 if (!csr) return null;
 var ui = csr.querySelector('#header > bili-comment-user-info');
 if (!ui) return null;
 var uid = extractUserInfo(ui);
 return uid ? { uid: uid, el: ui, shadowRoot: csr } : null;
 } catch (e) { return null; }
 }

 function extractUserFromReply(replyEl) {
 try {
 var sr = replyEl.shadowRoot;
 if (!sr) return null;
 var ui = sr.querySelector('#body > #main > bili-comment-user-info');
 if (!ui) return null;
 var uid = extractUserInfo(ui);
 return uid ? { uid: uid, el: ui, shadowRoot: sr } : null;
 } catch (e) { return null; }
 }

 function enqueue(uid, callback) {
 if (cache[uid]) { callback(cache[uid].badges); return; }
 requestQueue.push({ uid: uid, cb: callback });
 if (!processing) processQueue();
 }

 /* 第一关：关注列表匹配（UID + 昵称/签名关键词）*/
 function matchFollowings(list) {
 var badges = [];
 for (var i = 0; i < CHECKERS.length; i++) {
 var c = CHECKERS[i];
 for (var j = 0; j < list.length; j++) {
 var f = list[j];
 /* UID 匹配 */
 if (c.uids && Array.isArray(c.uids) && c.uids.indexOf(f.mid) >= 0) {
 badges.push(c.name); j = list.length; break;
 }
 /* 关键词匹配（昵称+签名）*/
 var text = (f.uname || '') + ' ' + (f.sign || '');
 for (var k = 0; k < c.keywords.length; k++) {
 if (text.indexOf(c.keywords[k]) >= 0) {
 badges.push(c.name); j = list.length; break;
 }
 }
 }
 }
 return badges;
 }

 /* 米哈游合并：集齐3个→长老，集齐4个→股东，空出槽位递进显示 */
 function mergeMihoyoTags(badges) {
 var mihoyo = ['原神','崩坏3','崩铁','绝区零'];
 var count = 0;
 for (var i = 0; i < mihoyo.length; i++) {
 if (badges.indexOf(mihoyo[i]) >= 0) count++;
 }
 if (count >= 4) {
 var result = [];
 for (var i = 0; i < badges.length; i++) {
 if (mihoyo.indexOf(badges[i]) < 0) {
 result.push(badges[i]);
 }
 }
 result.push(MERGED_TAGS['mhy-shareholder'] || '米哈游股东');
 return result;
 }
 if (count === 3) {
 var result = [];
 for (var i = 0; i < badges.length; i++) {
 if (mihoyo.indexOf(badges[i]) < 0) {
 result.push(badges[i]);
 }
 }
 result.push(MERGED_TAGS['mhy-elder'] || '米哈游长老');
 return result;
 }
 return badges;
 }

 /* 第二关：作品标题关键词匹配（仅对第一关未命中的人执行）*/
 function matchWorks(titles, currentBadges) {
 var badges = currentBadges.slice();
 for (var i = 0; i < CHECKERS.length; i++) {
 /* 已命中则跳过 */
 if (badges.indexOf(CHECKERS[i].name) >= 0) continue;
 var c = CHECKERS[i];
 for (var j = 0; j < titles.length; j++) {
 for (var k = 0; k < c.workKeywords.length; k++) {
 if (titles[j].indexOf(c.workKeywords[k]) >= 0) {
 badges.push(c.name); j = titles.length; break;
 }
 }
 }
 }
 return badges;
 }

 async function processQueue() {
 processing = true;
 while (requestQueue.length > 0) {
 var item = requestQueue.shift();
 if (cache[item.uid]) { item.cb(cache[item.uid].badges); continue; }

 var badges = [];

 /* 第一关：关注列表 */
 try {
 var resp = await fetch(followsApi + item.uid + '&ps=50', { credentials: 'include' });
 var data = await resp.json();
 if (data.code === 0 && data.data && data.data.list) {
 badges = matchFollowings(data.data.list);
 }
 } catch (e) { /* 静默 */ }

 /* 第二关：作品标题（第一关没匹配上的才查）*/
 if (badges.length === 0) {
 try {
 var resp = await fetch(worksApi + item.uid + '&ps=10&pn=1', { credentials: 'include' });
 var data = await resp.json();
 if (data.code === 0 && data.data && data.data.list && data.data.list.vlist) {
 var titles = data.data.list.vlist.map(function(v) { return v.title || ''; });
 badges = matchWorks(titles, badges);
 }
 } catch (e) { /* 静默 */ }
 }

 badges = mergeMihoyoTags(badges);
 cache[item.uid] = { badges: badges };
 item.cb(badges);

 if (requestQueue.length > 0) await new Promise(function(r) { setTimeout(r, 300); });
 }
 processing = false;
 }

 function insertBadgeAfter(hostSR, userEl, wrap) {
 if (!hostSR || !userEl) return;
 /* Shadow DOM 内注入动画样式（外部 @keyframes 不穿透 Shadow DOM）*/
 try {
 if (!hostSR.querySelector('#mhy-flash-anim')) {
 var srStyle = document.createElement('style');
 srStyle.id = 'mhy-flash-anim';
 srStyle.textContent = '@keyframes mhyFlash { ' +
   '0%,100% { background:rgba(255,215,0,0.25); } ' +
   '50% { background:rgba(255,215,0,0.55); } ' +
 '} @keyframes mhyFlashDim { ' +
   '0%,100% { background:rgba(205,127,50,0.18); } ' +
   '50% { background:rgba(205,127,50,0.45); } ' +
 '}';
 hostSR.appendChild(srStyle);
 }
 } catch(e) {}
 var parent = hostSR.querySelector('#header') || hostSR.querySelector('#body > #main');
 if (!parent) return;
 var next = userEl.nextSibling;
 if (next && next.style && next.style.cssText && next.style.cssText.indexOf('inline-flex') >= 0) return;
 parent.insertBefore(wrap, userEl.nextSibling);
 }

 function processOne(info) {
 if (!info) return;
 if (processedUids[info.uid]) return;
 processedUids[info.uid] = true;
 enqueue(info.uid, function(badges) {
 if (badges.length === 0) return;
 var unique = [];
 for (var i = 0; i < badges.length; i++) { if (unique.indexOf(badges[i]) < 0) unique.push(badges[i]); }
 if (unique.length > 5) unique.length = 5;
 try {
 insertBadgeAfter(info.shadowRoot, info.el, makeBadgeEl(unique));
 } catch(e) { /* DOM 可能已分离 */ }
 });
 }

 function processWithRetry(fn, el, retries) {
 if (retries === undefined) retries = 5;
 var info = fn(el);
 if (!info) { if (retries > 0) setTimeout(function() { processWithRetry(fn, el, retries - 1); }, 600); return; }
 processOne(info);
 }

 function scanThreadReplies(thread, retries) {
 if (retries === undefined) retries = 5;
 try {
 var tsr = thread.shadowRoot;
 if (!tsr) { if (retries > 0) setTimeout(function() { scanThreadReplies(thread, retries - 1); }, 600); return; }
 var replies = tsr.querySelector('#replies > bili-comment-replies-renderer');
 if (!replies) return;
 var rsr = replies.shadowRoot;
 if (!rsr) return;
 var contents = rsr.querySelector('#expander-contents');
 if (!contents) return;
 var replyEls = contents.querySelectorAll('bili-comment-reply-renderer');
 for (var j = 0; j < replyEls.length; j++) processWithRetry(extractUserFromReply, replyEls[j]);
 } catch (e) {}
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
 processWithRetry(extractUserFromThread, threads[i]);
 scanThreadReplies(threads[i]);
 }
 }

 function observeComments() {
 var comments = document.querySelector('bili-comments');
 if (!comments) return;
 var sr = comments.shadowRoot;
 if (!sr) { setTimeout(observeComments, 500); return; }
 var feed = sr.querySelector('#feed');
 if (!feed) {
 var ro = new MutationObserver(function() { if (sr.querySelector('#feed')) { ro.disconnect(); observeComments(); } });
 ro.observe(sr, { childList: true, subtree: true });
 return;
 }
 var observer = new MutationObserver(function() { scanComments(); });
 observer.observe(feed, { childList: true, subtree: true });
 scanComments();
 }

 function waitForComments() {
 if (document.querySelector('bili-comments')) {
 observeComments();
 setInterval(function() { scanComments(); }, 3000);
 return;
 }
 setTimeout(waitForComments, 500);
 }

 if (document.readyState === 'complete') { waitForComments(); }
 else { window.addEventListener('load', waitForComments); }
})();
