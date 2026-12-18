/**
 * 图片批量下载 · 高清原图 Pro — Background Service Worker (Manifest V3)
 * 职责：页面级网络图片捕获（源头过滤头像/表情/UI图标）、高清原图归档下载、格式转换（JPG/PNG）与右键菜单。
 */
const DEFAULT_SETTINGS = {
  folder: '图片批量下载',
  prefix: '图片',
  namingMode: 'seq',         // 'seq' (前缀+序号) | 'orig' (原文件名)
  convertFormat: 'original', // 'original' | 'jpg' | 'png'
  sizeFilter: '600',         // '0' | '300' | '600' | '1000'
  formatFilter: 'all',       // 'all' | 'jpg' | 'png' | 'webp' | 'gif'
  sortBy: 'size',            // 'size' | 'order'
  viewMode: 'grid',          // 'grid' | 'list'
  theme: 'dark',             // 'dark' | 'light'
  smartClean: true           // 智能仅看正文原图（过滤头像、表情包、侧边栏缩略图与网站图标）
};

const MAX_CAPTURED_PER_TAB = 600;
// tabId -> { scope: string, urls: Map(url -> { url, ts }) }
const captured = new Map();
let persistTimer = null;
let lastDownloadId = null;

// 根据标签页 URL 计算页面作用域，切换帖子/推文或跨页面跳转时自动隔离旧缓存，避免历史刷屏图片混入
function getPageScopeKey(rawUrl) {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return '';
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const path = u.pathname;

    // X / Twitter：按具体推文 status ID 隔离（在同一推文内点开 /photo/1..4 保持同一作用域）
    if (/(^|\.)(x\.com|twitter\.com)$/i.test(host)) {
      const m = path.match(/^\/[^/]+\/status\/(\d+)/i);
      if (m) return `x:status:${m[1]}`;
      return `x:feed:${path}`;
    }

    // Instagram：按具体帖子 /p/<code> 或 /reel/<code> 隔离
    if (/(^|\.)instagram\.com$/i.test(host)) {
      const m = path.match(/^\/(p|reel|tv)\/([^/?#]+)/i);
      if (m) return `ig:post:${m[2]}`;
      return `ig:feed:${path}`;
    }

    // 小红书：按具体笔记 ID 隔离
    if (/(^|\.)xiaohongshu\.com$/i.test(host)) {
      const m = path.match(/^\/(?:explore|discovery\/item)\/([a-zA-Z0-9]+)/i);
      if (m) return `xhs:note:${m[1]}`;
      return `xhs:feed:${path}`;
    }

    // Reddit：按具体帖子 ID 隔离
    if (/(^|\.)reddit\.com$/i.test(host)) {
      const m = path.match(/\/comments\/([a-z0-9]+)/i);
      if (m) return `reddit:post:${m[1]}`;
      return `reddit:feed:${path}`;
    }

    // Facebook：相册灯箱翻页会改变路径/参数，保持同域共享以便方向键翻页攒齐整套相册原图
    if (/(^|\.)facebook\.com$/i.test(host)) {
      return `fb:${host}`;
    }

    return `${u.origin}${path}`;
  } catch (e) {
    return rawUrl;
  }
}

// 启动时从 storage.session 恢复捕获记录
const capturedReady = (async function loadCaptured() {
  try {
    const res = await chrome.storage.session.get('captured_v2');
    const data = (res && res.captured_v2) || {};
    for (const [rawTabId, entry] of Object.entries(data)) {
      const tabId = Number(rawTabId);
      if (!Number.isFinite(tabId) || !entry || !Array.isArray(entry.items)) continue;
      let rec = captured.get(tabId);
      if (!rec) {
        rec = { scope: entry.scope || '', urls: new Map() };
        captured.set(tabId, rec);
      }
      for (const item of entry.items) {
        const u = typeof item === 'string' ? item : item && item.url;
        const ts = (item && item.ts) || Date.now();
        if (u && !rec.urls.has(u) && rec.urls.size < MAX_CAPTURED_PER_TAB) {
          rec.urls.set(u, { url: u, ts });
        }
      }
    }
  } catch (e) {}
})();

function persistCaptured() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(async () => {
    await capturedReady;
    const out = {};
    for (const [tabId, rec] of captured) {
      out[tabId] = {
        scope: rec.scope,
        items: [...rec.urls.values()]
      };
    }
    chrome.storage.session.set({ captured_v2: out }).catch(() => {});
  }, 500);
}

// 识别追踪像素、网站 UI 图标、社交平台头像与表情包，直接从源头拒绝入库
function isNoiseNetworkUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return true;
  if (/\.(svg|ico|cur)(\?|#|$)/i.test(url)) return true;

  // 统计追踪像素
  if (/(google-analytics\.com|doubleclick\.net|facebook\.com\/tr\b|analytics\.tiktok\.com|hm\.baidu\.com\/hm\.gif|1x1\.gif|pixel\.gif|spacer\.gif|cleardot\.gif)/i.test(url)) {
    return true;
  }

  // X / Twitter 头像、Banner、表情、外链小卡片、视频预览封面、UI 资源
  if (/(pbs\.twimg\.com\/(profile_images|profile_banners|semantic_core_img|card_img|tweet_video_thumb|ext_tw_video_thumb|amplify_video_thumb|hashflag)|abs(-0)?\.twimg\.com\/)/i.test(url)) {
    return true;
  }

  // Facebook / Instagram 静态 UI 精灵图、表情与小尺寸方形头像缩略图
  if (/(static\.[^/]+\.fbcdn\.net|\/rsrc\.php|\/images\/emoji\.php|\/images\/stickers\/)/i.test(url)) {
    return true;
  }
  if (/(fbcdn\.net|cdninstagram\.com)/i.test(url) && /[?_&]stp=[^&#]*_[sp](?:16|20|24|28|32|36|40|44|48|50|56|60|64|72|75|80|96|100|118|120|130|148|150|160|168|180|200|206|240)x\d+/i.test(url)) {
    return true;
  }

  // 微博头像与表情、小红书头像、B站头像与装扮、Google/YouTube/Reddit/Discord/GitHub/Pinterest 头像
  if (/(tva[x]?\d*\.sinaimg\.cn|face\.t\.sinajs\.cn|\/emoticon\/|sns-avatar[^/]*\.xhscdn\.com|picasso-static\.xhscdn\.com|hdslb\.com\/bfs\/(face|emote|garb)\/|yt3\.ggpht\.com|googleusercontent\.com\/(a|ogw)\/|redditstatic\.com\/(avatars|desktop2x)\/|styles\.redditmedia\.com|cdn\.discordapp\.com\/(avatars|emojis|role-icons)\/|avatars\.githubusercontent\.com|pinimg\.com\/(30x30|75x75|140x140))/i.test(url)) {
    return true;
  }

  // 通用头像 / 表情 / 图标路径特征
  if (/\/(avatars?|user[_-]?avatars?|profile[_-]?images?|profile[_-]?pics?|head[_-]?imgs?|emojis?|twemoji|emoticons?|stickers?|favicons?|sprites?|hashflags?)(\/|_|\.|-|\?|$)/i.test(url)) {
    return true;
  }

  return false;
}

function isStrictMediaCandidate(url) {
  if (isNoiseNetworkUrl(url)) return false;
  if (/\.(jpe?g|png|webp|gif|avif|bmp)(\?|#|$)/i.test(url)) return true;
  return /(pbs\.twimg\.com\/media\/|scontent|fbcdn|cdninstagram|pinimg\.com\/(originals|736x|564x)|xhscdn|qpic\.cn|wx\d+\.sinaimg\.cn|alicdn|360buyimg|byteimg|i\.redd\.it|preview\.redd\.it)/i.test(url);
}

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const url = details.url;
    if (details.type === 'image') {
      if (isNoiseNetworkUrl(url)) return;
    } else {
      if (!isStrictMediaCandidate(url)) return;
    }

    let rec = captured.get(details.tabId);
    if (!rec) {
      rec = { scope: '', urls: new Map() };
      captured.set(details.tabId, rec);
    }
    if (!rec.urls.has(url)) {
      if (rec.urls.size >= MAX_CAPTURED_PER_TAB) {
        const oldestKey = rec.urls.keys().next().value;
        if (oldestKey) rec.urls.delete(oldestKey);
      }
      rec.urls.set(url, { url, ts: Date.now() });
      persistCaptured();
    }
  },
  { urls: ['<all_urls>'], types: ['image', 'xmlhttprequest'] }
);

// 监听标签页刷新或跳转到新帖子/新页面，自动清理过期缓存图片
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const rec = captured.get(tabId);
  if (!rec) {
    if (tab && tab.url) {
      captured.set(tabId, { scope: getPageScopeKey(tab.url), urls: new Map() });
    }
    return;
  }

  if (changeInfo.url) {
    const newScope = getPageScopeKey(changeInfo.url);
    if (rec.scope && newScope && rec.scope !== newScope) {
      rec.urls.clear();
      rec.scope = newScope;
      persistCaptured();
    } else if (!rec.scope && newScope) {
      rec.scope = newScope;
    }
  } else if (changeInfo.status === 'loading' && tab && tab.url) {
    // 用户手动刷新当前页面时清空旧请求缓存
    const currentScope = getPageScopeKey(tab.url);
    if (!rec.scope || rec.scope === currentScope) {
      rec.urls.clear();
      rec.scope = currentScope;
      persistCaptured();
    }
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (captured.delete(tabId)) persistCaptured();
});

// 右键菜单初始化
function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'dl-image-folder',
      title: '保存到扩展设定目录（高清原图）',
      contexts: ['image']
    });
    chrome.contextMenus.create({
      id: 'dl-image',
      title: '直接下载此图片到默认下载目录',
      contexts: ['image']
    });
  });
}

chrome.runtime.onInstalled.addListener(setupContextMenus);

async function getSettings() {
  const s = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const out = {};
  for (const [k, defVal] of Object.entries(DEFAULT_SETTINGS)) {
    out[k] = s[k] !== undefined ? s[k] : defVal;
  }
  return out;
}

// Windows 安全路径分段清洗
function sanitizeSegment(raw, fallback = '_') {
  let s = String(raw || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/g, '')
    .trim();
  if (!s) return fallback;
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(s)) {
    s = '_' + s;
  }
  return s.slice(0, 90);
}

function sanitizeFolder(rawFolder) {
  const str = String(rawFolder ?? '').replace(/\\/g, '/').trim();
  if (!str) return '';
  return str
    .split('/')
    .map((seg) => sanitizeSegment(seg, ''))
    .filter(Boolean)
    .join('/');
}

function extOf(url) {
  if (!url) return 'jpg';
  const dataMatch = String(url).match(/^data:image\/([a-zA-Z0-9+.-]+);/i);
  if (dataMatch) {
    const sub = dataMatch[1].toLowerCase();
    if (sub === 'jpeg') return 'jpg';
    if (sub.includes('svg')) return 'svg';
    return sub;
  }
  try {
    const u = new URL(url);
    for (const param of ['format', 'wx_fmt', 'fm', 'ext', 'type']) {
      const val = (u.searchParams.get(param) || '').toLowerCase();
      const pm = val.match(/^(jpe?g|png|webp|gif|avif|bmp|svg)$/);
      if (pm) return pm[1] === 'jpeg' ? 'jpg' : pm[1];
    }
    const p = u.pathname.toLowerCase();
    const m = p.match(/\.(jpe?g|png|webp|gif|avif|bmp|svg)(?:_[^/]*)?$/i);
    if (m) return m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
  } catch (e) {}
  return 'jpg';
}

function baseNameOf(url, index) {
  try {
    const u = new URL(url);
    const segs = u.pathname.split('/').filter(Boolean);
    let last = decodeURIComponent(segs[segs.length - 1] || '');
    last = last.replace(/\.(jpe?g|png|webp|gif|avif|bmp|svg)(?:_[^/]*)?$/i, '');
    const clean = sanitizeSegment(last, '');
    if (clean && clean.length >= 2) return clean.slice(0, 72);
  } catch (e) {}
  return '图片_' + String(index + 1).padStart(2, '0');
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

async function convertImageToDataUrl(url, targetFormat) {
  const mime = targetFormat === 'png' ? 'image/png' : 'image/jpeg';
  const resp = await fetch(url, { credentials: 'include' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const blob = await resp.blob();
  const bmp = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d');
    if (targetFormat === 'jpg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, bmp.width, bmp.height);
    }
    ctx.drawImage(bmp, 0, 0);
    const outBlob = await canvas.convertToBlob({
      type: mime,
      quality: targetFormat === 'jpg' ? 0.94 : undefined
    });
    const buf = await outBlob.arrayBuffer();
    return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
  } finally {
    bmp.close();
  }
}

// 右键单图下载也自动尝试升级 X/Twitter 等原图链接
function upgradeSingleUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (/pbs\.twimg\.com$/i.test(u.hostname) && u.pathname.includes('/media/')) {
      u.searchParams.set('name', 'orig');
      return u.href;
    }
  } catch (e) {}
  return rawUrl;
}

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== 'dl-image' && info.menuItemId !== 'dl-image-folder') return;
  const rawUrl = info.srcUrl;
  if (!rawUrl) return;
  const url = upgradeSingleUrl(rawUrl);
  const settings = await getSettings();
  const cleanFolder = info.menuItemId === 'dl-image-folder' ? sanitizeFolder(settings.folder) : '';
  const cleanPrefix = sanitizeSegment(settings.prefix || '图片', '图片');
  const ext = extOf(url);
  const now = new Date();
  const ts =
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0') +
    String(now.getSeconds()).padStart(2, '0');
  const filename = (cleanFolder ? cleanFolder + '/' : '') + `${cleanPrefix}_${ts}.${ext}`;
  try {
    const id = await chrome.downloads.download({
      url,
      filename,
      conflictAction: 'uniquify',
      saveAs: false
    });
    if (typeof id === 'number') lastDownloadId = id;
  } catch (e) {
    if (url !== rawUrl) {
      try {
        await chrome.downloads.download({ url: rawUrl, filename, conflictAction: 'uniquify', saveAs: false });
      } catch (_) {}
    }
  }
});

async function downloadItems({ items, folder, prefix, namingMode = 'seq', convertFormat = 'original' }) {
  let ok = 0;
  let fail = 0;
  const cleanFolder = sanitizeFolder(folder);
  const cleanPrefix = sanitizeSegment(prefix || '图片', '图片');
  const padLen = Math.max(2, String(items.length).length);

  for (let i = 0; i < items.length; i++) {
    const rawUrl = items[i].url;
    const fallbackUrl = items[i].fallbackUrl || null;
    const origExt = extOf(rawUrl);
    const wantConvert =
      (convertFormat === 'jpg' || convertFormat === 'png') &&
      origExt !== convertFormat &&
      origExt !== 'svg';

    let finalUrl = rawUrl;
    let finalExt = origExt;

    if (wantConvert) {
      try {
        finalUrl = await convertImageToDataUrl(rawUrl, convertFormat);
        finalExt = convertFormat;
      } catch (err) {
        if (fallbackUrl) {
          try {
            finalUrl = await convertImageToDataUrl(fallbackUrl, convertFormat);
            finalExt = convertFormat;
          } catch (_) {
            finalUrl = rawUrl;
            finalExt = origExt;
          }
        }
      }
    }

    const stem =
      namingMode === 'orig'
        ? baseNameOf(rawUrl, i)
        : `${cleanPrefix}_${String(i + 1).padStart(padLen, '0')}`;
    const filename = (cleanFolder ? cleanFolder + '/' : '') + `${stem}.${finalExt}`;

    try {
      const id = await chrome.downloads.download({
        url: finalUrl,
        filename,
        conflictAction: 'uniquify',
        saveAs: false
      });
      if (typeof id === 'number') lastDownloadId = id;
      ok++;
    } catch (e) {
      if (fallbackUrl && finalUrl !== fallbackUrl) {
        try {
          const fbExt = extOf(fallbackUrl);
          const fbFile = (cleanFolder ? cleanFolder + '/' : '') + `${stem}.${fbExt}`;
          const id = await chrome.downloads.download({
            url: fallbackUrl,
            filename: fbFile,
            conflictAction: 'uniquify',
            saveAs: false
          });
          if (typeof id === 'number') lastDownloadId = id;
          ok++;
        } catch (e2) {
          fail++;
          console.warn('download fallback failed', fallbackUrl, e2);
        }
      } else {
        fail++;
        console.warn('download failed', rawUrl, e);
      }
    }

    chrome.runtime
      .sendMessage({
        type: 'download:progress',
        current: i + 1,
        total: items.length,
        ok,
        fail
      })
      .catch(() => {});

    if (i < items.length - 1) {
      await new Promise((r) => setTimeout(r, 110));
    }
  }

  return { ok, fail, lastDownloadId };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || !msg.type) return sendResponse(null);

    if (msg.type === 'captured:get') {
      await capturedReady;
      const rec = captured.get(msg.tabId);
      return sendResponse(rec ? [...rec.urls.values()] : []);
    }

    if (msg.type === 'captured:clear') {
      await capturedReady;
      const rec = captured.get(msg.tabId);
      if (rec) rec.urls.clear();
      persistCaptured();
      return sendResponse({ ok: true });
    }

    if (msg.type === 'download') {
      const res = await downloadItems(msg);
      return sendResponse(res);
    }

    if (msg.type === 'downloads:openFolder') {
      try {
        if (typeof lastDownloadId === 'number') {
          chrome.downloads.show(lastDownloadId);
        } else {
          chrome.downloads.showDefaultFolder();
        }
      } catch (e) {
        chrome.downloads.showDefaultFolder();
      }
      return sendResponse({ ok: true });
    }

    if (msg.type === 'settings:get') {
      const settings = await getSettings();
      return sendResponse(settings);
    }

    if (msg.type === 'settings:set') {
      const patch = {};
      for (const k of Object.keys(DEFAULT_SETTINGS)) {
        if (msg[k] !== undefined) patch[k] = msg[k];
      }
      await chrome.storage.local.set(patch);
      return sendResponse({ ok: true });
    }

    sendResponse(null);
  })().catch((e) => sendResponse({ error: String(e) }));
  return true;
});
