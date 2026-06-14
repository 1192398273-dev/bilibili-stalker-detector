# B站成分鉴定器 (Bilibili Stalker Detector)

> 油猴脚本 — 在 B 站评论区自动标记用户成分标签

## 基本信息

| 项目 | 内容 |
|------|------|
| 版本 | **V1.6** |
| 作者 | Deepseek + Openclaw |
| 许可证 | MIT |

## 功能

在 B 站评论区自动标记用户的"成分"（所属游戏/圈子），支持：

- ✅ **原神** · **崩坏3** · **崩铁** · **绝区零** · **鸣潮**
- ✅ **王者荣耀** · **VTB** · **Asoul**
- ✅ **明日方舟** · **战双帕弥什** · **碧蓝航线** · **重返未来1999**
- ✅ **共13款游戏/虚拟主播**

## 检测机制（四重递进）

1. **UID 精确匹配** → 关注列表中的已知账号
2. **昵称/签名关键词** → 用户资料文本匹配
3. **作品标题关键词** → 用户投稿作品标题匹配
4. **动态内容关键词** → 近期动态文本匹配（跳过直播、评分等）

## 技术特点

- 🔍 **Shadow DOM 穿透** — 评论区多层 Shadow DOM，递归穿透查找
- ⏱ **请求队列 + 300ms 间隔** — 避免触发 B 站 API 风控
- 👀 **MutationObserver + 定时器双保险** — 覆盖虚拟滚动、懒加载等场景
- 🎯 **UID 去重** — 已标记的用户不重复请求
- ⚡ **v1.5 优化** — 作品/动态并行请求，减少 API 等待时间
- 🛡️ **v1.6 优化** — 防重复执行守卫 + 缓存定期清理机制

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展
2. [点击安装脚本](https://raw.githubusercontent.com/bamboocat88/bilibili-stalker-detector/main/bili-stalker-detector.user.js)
3. 访问 B 站视频/专栏/动态页面即可生效

## 自定义标签

编辑脚本中的 `CHECKERS` 数组即可增删改标签项目。

```js
{ name:"标签名", uids:[], keywords:[], workKeywords:[], mhy:true,
  bg:"背景色", txt:"文字色",
  img:"头像URL" }
```

## 文件结构

```
bili-stalker-detector/
├── bili-stalker-detector.user.js   ← 油猴脚本主文件
└── README.md                       ← 本文件
```
