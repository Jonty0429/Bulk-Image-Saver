<div align="center">
  <img src="icons/icon128.png" width="84" height="84" alt="图片批量下载 Logo" />
  <h1>图片批量下载 · 高清原图 Pro</h1>
  <p><strong>专为社交媒体与内容网页打造的高颜值、零干扰高清原图批量下载扩展</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-6366f1?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Chrome_%7C_Edge_%7C_Brave-114%2B-10b981?style=flat-square" alt="Browser Support" />
    <img src="https://img.shields.io/badge/Dependencies-Zero-f59e0b?style=flat-square" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/Privacy-100%25_Local-0ea5e9?style=flat-square" alt="100% Local" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-slate?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <strong>简体中文</strong> · <a href="./README_EN.md">English</a> · <a href="./CHANGELOG.md">更新日志</a> · <a href="./PRIVACY.md">隐私声明</a>
  </p>
</div>

---

<p align="center">
  <img src="docs/screenshots/preview-dark.png" width="48%" alt="深色模式网格视图" />
  &nbsp;
  <img src="docs/screenshots/preview-light.png" width="48%" alt="浅色模式网格视图" />
</p>

## 为什么做这款扩展？

传统网页图片下载插件在打开 **X (Twitter)、Facebook、Instagram、微博、小红书** 等社交媒体时，往往会把页面里成百上千个**用户头像、Emoji 表情、侧边栏缩略图、网站 SVG 图标**一股脑全部扫出来，挑选真正想要的正文配图极其费力。

**图片批量下载 · 高清原图 Pro** 默认内置 **「✨ 仅正文图」智能净化引擎**，从网络请求源头与 DOM 结构双重识别并剔除杂项元素，自动将推文/帖子缩略图还原为最高清原图，让你点开扩展就能一键归档真正有价值的高清大图。

---

## 核心特性

- **✨ 智能「仅正文图」净化（默认开启）**
  - **精准剔除杂项**：自动排除社交平台用户头像（URL 规则 + `border-radius` 圆形头像容器识别）、Emoji 表情包、外链预览小卡片、视频小封面、导航栏/侧边栏推荐以及 `.svg` / `.ico` 网站图标。
  - **页面作用域自动隔离**：在单页应用（SPA）中从首页时间线点进某条具体推文/帖子时，自动隔离历史刷屏缓存，只展示当前帖子的配图。
  - **一键自由切换**：如需下载头像或小图标，点击工具栏 `✨ 仅正文图` 即可随时关闭过滤。
- **🔍 智能还原高清原图**
  - 深度解析 DOM、`srcset`、`<picture>` 响应式图片源、常见懒加载属性与浏览器已加载的网络缓存。
  - 支持将 X / Twitter 推文缩略图自动升级为 `name=orig` 原图、微博配图升级为 `/large/` 大图、淘宝/天猫剥离尺寸后缀还原原图，并按唯一媒体 ID 智能去重。
- **🖼️ 高颜值双视图 & 内置灯箱预览**
  - **3 列大图网格 / 列表详情**一键切换，内置 **深色 / 浅色** 双主题，带透明 PNG 棋盘格底纹与 `HD` 高清徽章。
  - 悬停点击放大镜即可在弹窗内查看高清大图，支持键盘 `←` `→` 左右翻页、`Space` 勾选、`Esc` 关闭。
- **⚡ 顺滑的批量挑选体验**
  - 点击卡片即勾选，支持 **`Shift` + 点击** 连续区间选图，配合 `全选 (Ctrl+A)` / `反选` / `清空`、多档尺寸筛选（`全部` / `≥300` / `≥600` / `超清 ≥1000`）、格式筛选与 **尺寸优先 / 网页顺序** 排序。
- **📁 省心归档命名与格式转换**
  - **一键填入网页标题**：自动提取并清洗当前标签页标题作为文件名前缀；也支持保留原文件名。
  - **格式自动转换**：支持在后台通过 `OffscreenCanvas` 将 `WebP` / `AVIF` 无缝转换为通用的 **JPG** 或 **PNG**。
  - **实时路径预览与一键定位**：底部实时预览最终保存路径与命名示例；下载完成后点击右上角 **文件夹按钮** 直接在系统文件管理器中高亮定位下载文件。

---

## 安装指南

支持所有基于 Chromium 内核的现代浏览器（**Google Chrome 114+**、**Microsoft Edge**、**Brave**、**Arc**、**Vivaldi**）。

### 方式一：下载 Release 压缩包安装（推荐普通用户）

1. 前往本仓库右侧的 **[Releases](../../releases)** 页面，下载最新版本的 `.zip` 压缩包（或点击本仓库右上角 `Code` → `Download ZIP`）并解压到本地固定文件夹。
2. 在浏览器地址栏输入 `chrome://extensions/`（Edge 浏览器输入 `edge://extensions/`）并回车。
3. 打开右上角的 **开发者模式（Developer mode）** 开关。
4. 点击左上角 **加载已解压的扩展程序（Load unpacked）**，选择刚才解压出来的文件夹（包含 `manifest.json` 的目录）。
5. 点击浏览器右上角拼图图标，将 **图片批量下载 · 高清原图 Pro** 固定（📌）到工具栏即可使用。

### 方式二：克隆源码安装（开发者）

```bash
git clone https://github.com/Jonty0429/Bulk-Image-Saver.git
```

在 `chrome://extensions/` 开启开发者模式后，点击 **加载已解压的扩展程序** 选择克隆下来的项目根目录即可（纯原生开发，零外部依赖，无需编译构建）。

---

## 使用技巧与快捷键

1. **常规网页 & X (Twitter) / 微博 / 小红书**：打开目标推文或帖子，点击工具栏扩展图标，插件会自动精选出正文高清原图并默认全选，确认保存子目录后点击 **下载所选** 即可。
2. **Facebook 相册多图帖子**：由于 Facebook 原图链接带动态签名，建议先在帖子中点开第一张图并用键盘方向键翻页浏览一遍（让高清原图进入浏览器缓存），再点开扩展即可一次性批量保存整套高清原图。
3. **右键快捷保存**：在网页任意图片上右键，可选择 **「保存到扩展设定目录（高清原图）」** 快速单张归档。

| 快捷键 / 操作 | 功能说明 |
| :--- | :--- |
| `单击卡片` | 勾选 / 取消勾选该图片 |
| `Shift + 单击卡片` | 连续选中（或取消）两张图片之间的全部图片 |
| `Ctrl / Cmd + A` | 全选当前筛选结果中的所有图片 |
| `←` / `→`（预览灯箱内） | 切换查看上一张 / 下一张大图 |
| `Space`（预览灯箱内） | 将当前预览图片加入或移出批量下载列表 |
| `Esc`（预览灯箱内） | 关闭大图预览灯箱 |

---

## 权限说明与隐私承诺

本扩展严格遵循最小权限原则，**100% 纯本地运行，无任何后端服务器、无第三方统计代码、不上传任何浏览数据或图片链接**。

| 权限名称 | 用途说明 |
| :--- | :--- |
| `downloads` | 将所选图片批量保存至本地下载目录指定子文件夹，并支持在文件管理器中定位文件 |
| `scripting` / `activeTab` | 在当前标签页扫描 DOM、`srcset` 与响应式图片节点 |
| `tabs` | 获取当前网页标题（用于一键生成文件名前缀）并在切换页面时自动清理过期图片缓存 |
| `webRequest` | 只读监听当前标签页已加载的图片请求，用于捕获相册灯箱翻页产生的高清原图地址 |
| `storage` | 在本地保存你的子目录、前缀、视图模式与深浅色主题偏好 |
| `contextMenus` | 提供网页图片右键快速归档保存菜单 |
| `<all_urls>` | 支持在任意网站扫描图片及在本地将跨域 `WebP` 图片转换为 `JPG` / `PNG` |

详细隐私政策请参阅 [PRIVACY.md](./PRIVACY.md)。

---

## 项目目录结构

```text
.
├── manifest.json             # Chrome Extension Manifest V3 配置文件
├── background.js             # 后台 Service Worker（网络图片捕获、格式转换、下载队列、右键菜单）
├── popup.html                # 扩展弹窗界面结构
├── popup.css                 # 双主题（Dark / Light）现代视觉样式表
├── popup.js                  # 弹窗交互、智能正文去杂算法、原图 URL 升级与尺寸探测逻辑
├── icons/                    # 扩展多尺寸应用图标 (16 / 32 / 48 / 128 px)
├── docs/screenshots/         # README 界面预览截图
├── scripts/build-release.ps1 # 一键生成纯净发布版 ZIP 包的 PowerShell 脚本
├── CHANGELOG.md              # 版本更新记录
├── PRIVACY.md                # 隐私声明（可直接用于应用商店审核链接）
└── LICENSE                   # MIT 开源许可证
```

### 打包纯净发布版 ZIP

当你需要生成用于 **GitHub Releases** 或上传至 **Chrome Web Store** 的纯净安装包（自动剔除 `docs/`、`scripts/` 等非运行文件）时，在 PowerShell 中运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-release.ps1
```

打包产物将输出至 `dist/Bulk-Image-Saver-v2.2.0.zip`。

---

## 开源许可

本项目基于 [MIT License](./LICENSE) 开源，欢迎提交 Issue、Pull Request 或 Fork 改进！如果这个小工具帮到了你，欢迎点亮右上角的 **Star ⭐** 支持。
