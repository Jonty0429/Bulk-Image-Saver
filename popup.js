/**
 * 图片批量下载 · 高清原图 Pro — Popup UI & Content Scanner
 * 职责：智能正文原图提取（过滤头像/表情/UI缩略图）、高清原图还原、多维筛选、网格/列表预览与批量下载调度。
 */
const $ = (id) => document.getElementById(id);

const SVG_CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
const SVG_ZOOM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>`;
const SVG_DL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
const SVG_COPY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const SVG_BROKEN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;

let tabId = null;
let currentTabTitle = '';
let currentTabUrl = '';
let isRestrictedPage = false;
let hasScannedOnce = false;

let items = []; // { key, url, fallbackUrl, displayName, host, ext, w, h, source, order, isNoise, isPostMedia, wasUpgraded }
const selected = new Set();
const knownKeys = new Set();
let lastClickedIndex = -1;
let lightboxIndex = -1;
let isDownloading = false;

const state = {
  sizeFilter: '600',
  formatFilter: 'all',
  sortBy: 'size',
  viewMode: 'grid',
  theme: 'dark',
  smartClean: true,
  keyword: ''
};

// 注入页面执行的深度扫描函数：不仅采集图片，还分析 DOM 语义（精确区分推文/帖子配图 vs 用户头像/侧边栏/表情包）
function scanPageInTab() {
  const out = [];
  let seq = 0;

  const resolveUrl = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || /^(javascript:|about:|mailto:|blob:)/i.test(trimmed)) return null;
    if (/^data:image\//i.test(trimmed)) {
      if (/^data:image\/svg/i.test(trimmed) && trimmed.length < 400) return null;
      if (trimmed.length < 350) return null;
      return trimmed;
    }
    try {
      const abs = new URL(trimmed, document.baseURI).href;
      if (/^https?:\/\//i.test(abs)) return abs;
    } catch (e) {}
    return null;
  };

  // 检测圆形头像容器（border-radius: 50% 或 9999px 的方形小节点几乎 100% 是用户头像）
  const isCircularAvatarNode = (el) => {
    let cur = el;
    for (let depth = 0; depth < 3 && cur && cur !== document.body; depth++) {
      const cw = cur.clientWidth || 0;
      const ch = cur.clientHeight || 0;
      if (cw > 0 && ch > 0 && cw <= 180 && ch <= 180 && Math.abs(cw - ch) <= 24) {
        try {
          const br = getComputedStyle(cur).borderTopLeftRadius || '';
          if (br.includes('%') && parseFloat(br) >= 38) return true;
          const px = parseFloat(br);
          if (px >= Math.min(cw, ch) * 0.38) return true;
        } catch (e) {}
      }
      cur = cur.parentElement;
    }
    return false;
  };

  // 识别高置信度的社交帖子/推文正文配图容器
  const isPrimaryPostMedia = (el) => {
    if (!el || !el.closest) return false;
    if (el.closest('[data-testid*="Avatar"], [data-testid*="UserAvatar"]')) return false;
    return Boolean(
      el.closest(
        [
          '[data-testid="tweetPhoto"]',
          'a[href*="/photo/"]',
          'a[href*="/photos/"]',
          '[data-pagelet*="MediaViewer"]',
          'article ._aagv',
          '[class*="woo-picture"]',
          '.swiper-slide',
          '[class*="note-slider"]',
          'shreddit-post [slot="post-media-container"]',
          '[data-test-id="post-content"]'
        ].join(', ')
      )
    );
  };

  // 识别页面头像、表情、导航栏、侧边栏推荐、外链小卡片等杂项元素
  const isNoiseDomElement = (el, isPost) => {
    if (!el || !el.closest) return false;
    if (el.closest('svg')) return true;
    if (el.closest('[data-testid*="Avatar"], [data-testid*="UserAvatar"], [data-testid="UserCell"]')) return true;
    if (isPost) return false;

    if (
      el.closest(
        [
          '[data-testid="sidebarColumn"]',
          '[data-testid*="trend"]',
          '[data-testid*="card.layoutSmall"]',
          '[data-testid="card.wrapper"]',
          'nav',
          'aside',
          'footer',
          '[role="navigation"]',
          '[role="complementary"]',
          '[role="menuitem"]'
        ].join(', ')
      )
    ) {
      return true;
    }

    const hdr = el.closest('header, [role="banner"]');
    if (hdr && !hdr.closest('article, main')) return true;

    if (isCircularAvatarNode(el)) return true;

    const cw = el.clientWidth || 0;
    const ch = el.clientHeight || 0;
    const nw = el.naturalWidth || 0;
    const nh = el.naturalHeight || 0;

    // 渲染尺寸与原尺寸都很小的 UI 图标 / 迷你缩略图 / 表情
    if (cw > 0 && ch > 0 && cw <= 92 && ch <= 92 && nw <= 256 && nh <= 256) {
      return true;
    }

    const alt = (el.getAttribute && el.getAttribute('alt')) || '';
    // Emoji 表情图（alt 仅为单个或两个 emoji 字符且尺寸较小）
    if (alt && alt.length <= 4 && cw <= 72 && /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(alt)) {
      return true;
    }

    const cls = typeof el.className === 'string' ? el.className : '';
    const id = el.id || '';
    const aria = (el.getAttribute && el.getAttribute('aria-label')) || '';
    const metaStr = `${alt} ${cls} ${id} ${aria}`;
    if (
      /(avatar|profile[-_ ]?pic|profile[-_ ]?img|user[-_ ]?icon|head[-_ ]?img|emoticon|emoji|twemoji|site[-_ ]?logo|brand[-_ ]?logo|头像|表情)/i.test(
        metaStr
      ) &&
      Math.max(cw, ch) < 300
    ) {
      return true;
    }

    return false;
  };

  const push = (rawUrl, w, h, source, isNoiseDom = false, isPostMedia = false) => {
    const url = resolveUrl(rawUrl);
    if (!url) return;
    out.push({
      url,
      w: Number(w) || 0,
      h: Number(h) || 0,
      source,
      order: seq++,
      isNoiseDom: Boolean(isNoiseDom),
      isPostMedia: Boolean(isPostMedia)
    });
  };

  const bestSrcset = (srcset) => {
    if (!srcset || typeof srcset !== 'string') return null;
    let bestUrl = null;
    let bestScore = -1;
    const re = /(\S+)(?:\s+(\d+(?:\.\d+)?)(w|x))?(?:\s*,\s*|$)/g;
    let m;
    while ((m = re.exec(srcset))) {
      if (!m[0]) break;
      const u = m[1].replace(/,+$/, '');
      if (!u) continue;
      const val = parseFloat(m[2] || '1') || 1;
      const unit = (m[3] || 'x').toLowerCase();
      const score = unit === 'w' ? val : val * 1000;
      if (score > bestScore) {
        bestScore = score;
        bestUrl = u;
      }
    }
    return bestUrl;
  };

  const lazyAttrs = [
    'data-hi-res-src',
    'data-large_image',
    'data-zoom-image',
    'data-original',
    'data-actualsrc',
    'data-croporisrc',
    'data-lazy-src',
    'data-src',
    'data-url'
  ];

  // 1. 扫描 <img>
  document.querySelectorAll('img').forEach((img) => {
    const isPost = isPrimaryPostMedia(img);
    const isNoise = isNoiseDomElement(img, isPost);
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;

    if (img.currentSrc) push(img.currentSrc, w, h, isPost ? '正文原图' : 'DOM', isNoise, isPost);
    if (img.src && img.src !== img.currentSrc) push(img.src, w, h, isPost ? '正文原图' : 'DOM', isNoise, isPost);

    if (img.srcset) {
      const b = bestSrcset(img.srcset);
      if (b) push(b, 0, 0, '高清源', isNoise, isPost);
    }
    const ds = img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset');
    if (ds) {
      const b = bestSrcset(ds);
      if (b) push(b, 0, 0, '高清源', isNoise, isPost);
    }
    for (const attr of lazyAttrs) {
      const v = img.getAttribute(attr);
      if (v) push(v, 0, 0, '原图属性', isNoise, isPost);
    }
  });

  // 2. 扫描 <picture> <source>
  document.querySelectorAll('picture source').forEach((srcEl) => {
    const ss = srcEl.getAttribute('srcset') || srcEl.getAttribute('data-srcset');
    const b = bestSrcset(ss);
    if (b) {
      const pic = srcEl.closest('picture');
      const img = pic ? pic.querySelector('img') : null;
      const isPost = isPrimaryPostMedia(img || srcEl);
      const isNoise = isNoiseDomElement(img || srcEl, isPost);
      push(b, 0, 0, '高清源', isNoise, isPost);
    }
  });

  // 3. CSS 背景图（小尺寸或头像圆形背景自动标记为杂项）
  const seenBg = new Set();
  document.querySelectorAll('*').forEach((el) => {
    let bg;
    try {
      bg = getComputedStyle(el).backgroundImage;
    } catch (e) {
      return;
    }
    if (!bg || bg === 'none' || !bg.includes('url(')) return;
    const cw = el.clientWidth || 0;
    const ch = el.clientHeight || 0;
    const isPost = isPrimaryPostMedia(el);
    const isSmallBg = !isPost && (cw < 180 || ch < 140);
    const isNoise = isSmallBg || isNoiseDomElement(el, isPost);

    const re = /url\((["']?)(.*?)\1\)/g;
    let m;
    while ((m = re.exec(bg))) {
      const u = m[2];
      if (u && !seenBg.has(u)) {
        seenBg.add(u);
        push(u, cw, ch, '背景图', isNoise, isPost);
      }
    }
  });

  // 4. 直链大图 <a href="*.jpg">
  document.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (/\.(jpe?g|png|webp|gif|avif|bmp)(\?|#|$)/i.test(href)) {
      const isNoise = isNoiseDomElement(a, false);
      push(a.href, 0, 0, '超链接', isNoise, true);
    }
  });

  return out;
}

// URL 级头像 / 表情 / 网站图标 / 缩略图识别
function isNoiseImageUrl(url) {
  if (!url) return true;
  if (/^data:image\/svg/i.test(url)) return true;
  if (!/^https?:\/\//i.test(url)) return false;

  if (/\.(svg|ico|cur)(\?|#|$)/i.test(url)) return true;

  // 统计追踪像素
  if (/(google-analytics\.com|doubleclick\.net|facebook\.com\/tr\b|hm\.baidu\.com\/hm\.gif|1x1\.gif|pixel\.gif|spacer\.gif|cleardot\.gif)/i.test(url)) {
    return true;
  }

  // X / Twitter 非推文照片资源（头像、Banner、表情、外链卡片缩略图、视频预览图、UI图标）
  if (
    /(pbs\.twimg\.com\/(profile_images|profile_banners|semantic_core_img|card_img|tweet_video_thumb|ext_tw_video_thumb|amplify_video_thumb|hashflag)|abs(-0)?\.twimg\.com\/)/i.test(
      url
    )
  ) {
    return true;
  }

  // Facebook / Instagram 静态 UI 精灵图、表情与小头像裁切图
  if (/(static\.[^/]+\.fbcdn\.net|\/rsrc\.php|\/images\/emoji\.php|\/images\/stickers\/)/i.test(url)) {
    return true;
  }
  if (
    /(fbcdn\.net|cdninstagram\.com)/i.test(url) &&
    /[?_&]stp=[^&#]*_[sp](?:16|20|24|28|32|36|40|44|48|50|56|60|64|72|75|80|96|100|118|120|130|148|150|160|168|180|200|206|240)x\d+/i.test(
      url
    )
  ) {
    return true;
  }

  // 微博头像/表情、小红书头像、B站头像/表情、YouTube/Google/Reddit/Discord/GitHub/Pinterest 头像
  if (
    /(tva[x]?\d*\.sinaimg\.cn|face\.t\.sinajs\.cn|\/emoticon\/|sns-avatar[^/]*\.xhscdn\.com|picasso-static\.xhscdn\.com|hdslb\.com\/bfs\/(face|emote|garb)\/|yt3\.ggpht\.com|googleusercontent\.com\/(a|ogw)\/|redditstatic\.com\/(avatars|desktop2x)\/|styles\.redditmedia\.com|cdn\.discordapp\.com\/(avatars|emojis|role-icons)\/|avatars\.githubusercontent\.com|pinimg\.com\/(30x30|75x75|140x140))/i.test(
      url
    )
  ) {
    return true;
  }

  // 通用头像 / 表情 / 图标路径
  if (
    /\/(avatars?|user[_-]?avatars?|profile[_-]?images?|profile[_-]?pics?|head[_-]?imgs?|emojis?|twemoji|emoticons?|stickers?|favicons?|sprites?|hashflags?)(\/|_|\.|-|\?|$)/i.test(
      url
    )
  ) {
    return true;
  }

  return false;
}

// 判断是否为无限滚动信息流首页（此类页面只展示当前视口/DOM 内的帖子，不混入滚走的历史网络缓存）
function isInfiniteFeedUrl(rawUrl) {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return false;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const path = u.pathname;

    if (/(^|\.)(x\.com|twitter\.com)$/i.test(host)) {
      return !/^\/[^/]+\/status\/\d+/i.test(path);
    }
    if (/(^|\.)instagram\.com$/i.test(host)) {
      return !/^\/(p|reel|tv)\//i.test(path);
    }
    if (/(^|\.)xiaohongshu\.com$/i.test(host)) {
      return !/^\/(?:explore|discovery\/item)\/[a-zA-Z0-9]+/i.test(path);
    }
    if (/(^|\.)weibo\.com$/i.test(host)) {
      return path === '/' || /^\/(mygroups|hot|u\/)/i.test(path);
    }
  } catch (e) {}
  return false;
}

// 判断 CDN URL 是否带有缩略图降采样标记（去重时优先保留未降采样原图）
function isDownscaledCdnUrl(url) {
  if (!url) return false;
  if (/(fbcdn\.net|cdninstagram\.com)/i.test(url) && /[?_&]stp=[^&#]*_[sp]\d+x\d+/i.test(url)) {
    return true;
  }
  if (/pbs\.twimg\.com\/media\//i.test(url) && /[?&]name=(small|medium|thumb|\d+x\d+)/i.test(url)) {
    return true;
  }
  if (/\.(jpe?g|png|webp)_\d+x\d+/i.test(url)) {
    return true;
  }
  return false;
}

// 智能升级电商与社交平台缩略图 URL 到高清原图（保留 fallbackUrl 确保稳定）
function upgradeImageUrl(rawUrl) {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    return { url: rawUrl, fallbackUrl: null, wasUpgraded: false, isPostUrl: false };
  }
  try {
    const u = new URL(rawUrl);

    // Next.js /_next/image 还原源图
    if (u.pathname.endsWith('/_next/image') && u.searchParams.get('url')) {
      const inner = new URL(u.searchParams.get('url'), u.origin).href;
      return { url: inner, fallbackUrl: rawUrl, wasUpgraded: true, isPostUrl: false };
    }

    // X / Twitter 推文配图统一升级为 name=orig 原图
    if (/pbs\.twimg\.com$/i.test(u.hostname) && u.pathname.includes('/media/')) {
      const copy = new URL(rawUrl);
      const extMatch = copy.pathname.match(/\.(jpe?g|png|webp)$/i);
      if (extMatch && !copy.searchParams.get('format')) {
        copy.pathname = copy.pathname.replace(/\.(jpe?g|png|webp)$/i, '');
        copy.searchParams.set('format', extMatch[1].toLowerCase() === 'jpeg' ? 'jpg' : extMatch[1].toLowerCase());
      }
      const prevName = copy.searchParams.get('name');
      copy.searchParams.set('name', 'orig');
      return {
        url: copy.href,
        fallbackUrl: prevName === 'orig' ? null : rawUrl,
        wasUpgraded: prevName !== 'orig',
        isPostUrl: true
      };
    }

    // 淘宝 / 天猫 / 1688 AliCDN 缩略图后缀剥离
    if (/alicdn\.com$|taobaocdn\.com$/i.test(u.hostname)) {
      const cleaned = rawUrl.replace(/(\.(?:jpe?g|png|webp|gif))_\d+x\d+[^/?#]*/i, '$1');
      if (cleaned !== rawUrl) {
        return { url: cleaned, fallbackUrl: rawUrl, wasUpgraded: true, isPostUrl: true };
      }
    }

    // 微博正文配图升级为 /large/ 原图（排除 tva 头像域名）
    if (/^w[xw]\d*\.sinaimg\.cn$/i.test(u.hostname)) {
      const upgraded = rawUrl.replace(/\/(orj360|orj480|mw690|mw1024|mw2000|bmiddle|thumb150|small|square)\//i, '/large/');
      return {
        url: upgraded,
        fallbackUrl: upgraded !== rawUrl ? rawUrl : null,
        wasUpgraded: upgraded !== rawUrl,
        isPostUrl: true
      };
    }
  } catch (e) {}
  return { url: rawUrl, fallbackUrl: null, wasUpgraded: false, isPostUrl: false };
}

function detectExt(url) {
  if (!url) return 'jpg';
  const dm = String(url).match(/^data:image\/([a-zA-Z0-9+.-]+);/i);
  if (dm) {
    const sub = dm[1].toLowerCase();
    if (sub === 'jpeg') return 'jpg';
    if (sub.includes('svg')) return 'svg';
    return sub;
  }
  try {
    const u = new URL(url);
    for (const k of ['format', 'wx_fmt', 'fm', 'ext', 'type']) {
      const v = (u.searchParams.get(k) || '').toLowerCase();
      const m = v.match(/^(jpe?g|png|webp|gif|avif|bmp|svg)$/);
      if (m) return m[1] === 'jpeg' ? 'jpg' : m[1];
    }
    const pm = u.pathname.toLowerCase().match(/\.(jpe?g|png|webp|gif|avif|bmp|svg)(?:_[^/]*)?$/i);
    if (pm) return pm[1].toLowerCase() === 'jpeg' ? 'jpg' : pm[1].toLowerCase();
  } catch (e) {}
  return 'jpg';
}

function parseUrlDims(url) {
  try {
    const u = new URL(url);
    const p = u.searchParams;
    for (const k of ['cstp', 'stp', 'ctp']) {
      const m = (p.get(k) || '').match(/(\d{2,5})x(\d{2,5})/);
      if (m) return { w: +m[1], h: +m[2] };
    }
    const pw = +(p.get('w') || p.get('width') || 0);
    const ph = +(p.get('h') || p.get('height') || 0);
    if (pw >= 60 && ph >= 60) return { w: pw, h: ph };
  } catch (e) {}
  return null;
}

function fastHash(str) {
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(str.length / 512));
  for (let i = 0; i < str.length; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// 智能去重 Key 与可读文件名提取
function buildKeyAndName(url) {
  if (/^data:image\//i.test(url)) {
    const h = fastHash(url);
    const key = `data:${h}:${url.length}`;
    return { key, displayName: `内嵌图片_${h.slice(0, 5)}.${detectExt(url)}`, host: '当前页面' };
  }
  try {
    const u = new URL(url);
    const host = u.hostname;
    const parts = u.pathname.split('/').filter(Boolean);
    let last = parts[parts.length - 1] || '';
    try {
      last = decodeURIComponent(last);
    } catch (_) {}

    // X / Twitter 推文媒体按唯一 Media ID 去重（避免 small / 360x360 / large / orig 重复出现）
    if (/pbs\.twimg\.com$/i.test(host) && u.pathname.includes('/media/') && last) {
      const mediaId = last.replace(/\.[a-z0-9]+$/i, '');
      const ext = detectExt(url);
      return {
        key: `twimg:media:${mediaId}`,
        displayName: `${mediaId}.${ext}`,
        host
      };
    }

    const normalizedLast = last.replace(/(\.(?:jpe?g|png|webp|gif))_\d+x\d+.*$/i, '$1');

    // 微信公众号 mmbiz.qpic.cn/.../<token>/640
    if (/qpic\.cn$/i.test(host) && parts.length >= 2 && /^\d+$/.test(last)) {
      const token = parts[parts.length - 2];
      const ext = detectExt(url);
      return {
        key: `qpic:${token}`,
        displayName: `微信图片_${token.slice(0, 10)}.${ext}`,
        host
      };
    }

    const hasImageExt = /\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i.test(normalizedLast);
    const isGenericSegment =
      !normalizedLast ||
      /^(image|img|media|photo|view|download|file|index|default|\d{1,4})$/i.test(normalizedLast) ||
      (!hasImageExt && normalizedLast.length < 10);

    if (isGenericSegment) {
      const idParam =
        u.searchParams.get('id') ||
        u.searchParams.get('media_id') ||
        u.searchParams.get('url') ||
        u.searchParams.get('img') ||
        '';
      const pathSig = parts.slice(-2).join('/') || host;
      const key = `${host}:${u.pathname}${idParam ? '?' + idParam : ''}`;
      const ext = detectExt(url);
      const disp = (idParam || pathSig).replace(/[^a-zA-Z0-9_\u4e00-\u9fa5.-]/g, '_').slice(-28);
      return { key, displayName: `${disp || '图片'}.${ext}`, host };
    }

    const rootDomain = host.split('.').slice(-2).join('.');
    return {
      key: `${rootDomain}/${normalizedLast}`,
      displayName: normalizedLast,
      host
    };
  } catch (e) {
    return { key: url, displayName: url.slice(-32), host: '' };
  }
}

function area(it) {
  return (it.w || 0) * (it.h || 0);
}

function isAlwaysJunkIcon(it) {
  if (/favicon\.ico/i.test(it.url)) return true;
  if (it.w > 0 && it.h > 0 && it.w <= 28 && it.h <= 28) return true;
  return false;
}

function toast(text, ms = 2200) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => t.classList.remove('show'), ms);
}

// 分批并发探测所有未知尺寸候选图的真实分辨率（解决超过 48 张后小缩略图因尺寸未知而漏过筛选的问题）
async function probeUnknownDimensions(list, perBatchTimeoutMs = 650) {
  const targets = list.filter((it) => (!it.w || !it.h) && /^https?:\/\//i.test(it.url)).slice(0, 240);
  if (!targets.length) return;

  const probeOne = (it) =>
    new Promise((resolve) => {
      const img = new Image();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(finish, perBatchTimeoutMs);
      img.onload = () => {
        clearTimeout(timer);
        if (img.naturalWidth && img.naturalHeight) {
          it.w = img.naturalWidth;
          it.h = img.naturalHeight;
        }
        finish();
      };
      img.onerror = () => {
        clearTimeout(timer);
        if (it.fallbackUrl && it.url !== it.fallbackUrl) {
          it.url = it.fallbackUrl;
          it.fallbackUrl = null;
          it.ext = detectExt(it.url);
        } else {
          it.broken = true;
        }
        finish();
      };
      img.src = it.url;
    });

  const BATCH = 24;
  for (let i = 0; i < targets.length; i += BATCH) {
    await Promise.all(targets.slice(i, i + BATCH).map(probeOne));
  }
}

// 单项筛选判定（供列表渲染与异步加载尺寸后二次校验复用）
function passesActiveFilter(it) {
  if (it.broken || isAlwaysJunkIcon(it)) return false;

  const minDim = Number(state.sizeFilter) || 0;
  const fmt = state.formatFilter;
  const kw = state.keyword.trim().toLowerCase();
  const hasDims = it.w > 0 && it.h > 0;

  if (state.smartClean) {
    if (it.isNoise) return false;
    if (it.ext === 'svg' || it.ext === 'ico') return false;

    if (hasDims) {
      const longSide = Math.max(it.w, it.h);
      const shortSide = Math.min(it.w, it.h);
      // 过滤细长广告横幅/分割条（短边过窄）
      if (shortSide < 120 || (longSide / Math.max(1, shortSide) > 5.5 && shortSide < 200)) {
        return false;
      }
      // 过滤典型 1:1 方形小头像（<= 250x250 且非明确正文配图）
      if (it.w === it.h && it.w <= 250 && !it.isPostMedia) {
        return false;
      }
    } else if (minDim >= 300 && !it.isPostMedia && !it.wasUpgraded) {
      // 智能模式下，既无真实尺寸又非正文配图的不明请求直接过滤
      return false;
    }
  }

  if (minDim > 0 && hasDims) {
    const longSide = Math.max(it.w, it.h);
    const shortSide = Math.min(it.w, it.h);
    if (longSide < minDim) return false;
    if (state.smartClean && shortSide < Math.min(180, Math.round(minDim * 0.3))) {
      return false;
    }
  }

  if (fmt !== 'all') {
    if (fmt === 'gif') {
      if (['jpg', 'png', 'webp'].includes(it.ext)) return false;
    } else if (it.ext !== fmt) {
      return false;
    }
  }

  if (kw) {
    const hay = `${it.displayName} ${it.host} ${it.source}`.toLowerCase();
    if (!hay.includes(kw)) return false;
  }

  return true;
}

function visibleItems() {
  const filtered = items.filter(passesActiveFilter);

  if (state.sortBy === 'order') {
    filtered.sort((a, b) => a.order - b.order);
  } else {
    filtered.sort((a, b) => area(b) - area(a) || a.order - b.order);
  }

  return filtered;
}

function formatDimsLabel(it) {
  if (it.w && it.h) return `${it.w}×${it.h}`;
  return '高清原图';
}

function isHdItem(it) {
  return Math.max(it.w || 0, it.h || 0) >= 1000;
}

function handleItemToggle(index, vis, shiftKey) {
  const targetItem = vis[index];
  if (!targetItem) return;
  const shouldSelect = !selected.has(targetItem.key);

  if (shiftKey && lastClickedIndex >= 0 && lastClickedIndex < vis.length) {
    const start = Math.min(lastClickedIndex, index);
    const end = Math.max(lastClickedIndex, index);
    for (let i = start; i <= end; i++) {
      if (shouldSelect) selected.add(vis[i].key);
      else selected.delete(vis[i].key);
    }
  } else {
    if (shouldSelect) selected.add(targetItem.key);
    else selected.delete(targetItem.key);
  }

  lastClickedIndex = index;
  syncSelectionClasses(vis);
  updateSummary(vis);
  updatePathPreview();
}

function syncSelectionClasses(vis) {
  const nodes = $('gallery').querySelectorAll('[data-key]');
  nodes.forEach((el) => {
    const k = el.getAttribute('data-key');
    el.classList.toggle('selected', selected.has(k));
  });
  if (!vis) vis = visibleItems();
}

function bindImageLoadEvents(imgEl, containerEl, itemRootEl, it, dimsTextEl) {
  imgEl.addEventListener('load', () => {
    if ((!it.w || !it.h) && imgEl.naturalWidth && imgEl.naturalHeight) {
      it.w = imgEl.naturalWidth;
      it.h = imgEl.naturalHeight;

      // 异步加载完真实宽高后二次校验：若发现其实是小于阈值的小缩略图，自动剔除避免误下
      if (!passesActiveFilter(it)) {
        selected.delete(it.key);
        if (itemRootEl && itemRootEl.isConnected) {
          itemRootEl.remove();
          if (!$('gallery').querySelector('[data-key]')) {
            renderEmptyState($('gallery'));
          }
          updateSummary();
          updatePathPreview();
        }
        return;
      }

      if (dimsTextEl) {
        dimsTextEl.innerHTML =
          (isHdItem(it) ? '<span class="hd-dot">HD</span>' : '') +
          `<span>${formatDimsLabel(it)}</span>`;
      }
    }
  });

  imgEl.addEventListener('error', () => {
    if (it.fallbackUrl && it.url !== it.fallbackUrl) {
      it.url = it.fallbackUrl;
      it.fallbackUrl = null;
      it.ext = detectExt(it.url);
      imgEl.src = it.url;
      return;
    }
    it.broken = true;
    imgEl.remove();
    const fb = document.createElement('div');
    fb.className = 'img-fallback';
    fb.innerHTML = SVG_BROKEN;
    containerEl.appendChild(fb);
  });
}

function render() {
  const gallery = $('gallery');
  gallery.className = `gallery ${state.viewMode === 'list' ? 'list-view' : 'grid-view'}`;
  gallery.innerHTML = '';

  const vis = visibleItems();

  if (!vis.length) {
    renderEmptyState(gallery);
    updateSummary(vis);
    updatePathPreview();
    return;
  }

  vis.forEach((it, idx) => {
    const isSel = selected.has(it.key);

    if (state.viewMode === 'grid') {
      const card = document.createElement('div');
      card.className = `card${isSel ? ' selected' : ''}`;
      card.setAttribute('data-key', it.key);

      const stage = document.createElement('div');
      stage.className = 'card-stage';

      const check = document.createElement('div');
      check.className = 'check-badge';
      check.innerHTML = SVG_CHECK;

      const tools = document.createElement('div');
      tools.className = 'card-tools';

      const btnZoom = document.createElement('button');
      btnZoom.type = 'button';
      btnZoom.className = 'tool-mini';
      btnZoom.title = '查看大图预览';
      btnZoom.innerHTML = SVG_ZOOM;
      btnZoom.addEventListener('click', (e) => {
        e.stopPropagation();
        openLightbox(idx);
      });

      const btnOne = document.createElement('button');
      btnOne.type = 'button';
      btnOne.className = 'tool-mini';
      btnOne.title = '立即单独下载此图';
      btnOne.innerHTML = SVG_DL;
      btnOne.addEventListener('click', (e) => {
        e.stopPropagation();
        downloadSingle(it);
      });

      tools.append(btnZoom, btnOne);

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = it.url;
      img.alt = it.displayName;

      stage.append(check, tools, img);

      const foot = document.createElement('div');
      foot.className = 'card-foot';

      const dimsEl = document.createElement('div');
      dimsEl.className = 'dims-text';
      dimsEl.innerHTML =
        (isHdItem(it) ? '<span class="hd-dot">HD</span>' : '') +
        `<span>${formatDimsLabel(it)}</span>`;

      const fmtEl = document.createElement('span');
      fmtEl.className = 'fmt-tag';
      fmtEl.textContent = it.ext;

      foot.append(dimsEl, fmtEl);
      card.append(stage, foot);

      bindImageLoadEvents(img, stage, card, it, dimsEl);

      card.addEventListener('click', (e) => {
        handleItemToggle(idx, visibleItems(), e.shiftKey);
      });

      gallery.appendChild(card);
    } else {
      const row = document.createElement('div');
      row.className = `list-row${isSel ? ' selected' : ''}`;
      row.setAttribute('data-key', it.key);

      const check = document.createElement('div');
      check.className = 'row-check';
      check.innerHTML = SVG_CHECK;

      const thumb = document.createElement('div');
      thumb.className = 'row-thumb';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = it.url;
      img.alt = it.displayName;
      thumb.appendChild(img);

      const meta = document.createElement('div');
      meta.className = 'row-meta';

      const name = document.createElement('div');
      name.className = 'row-name';
      name.textContent = it.displayName;
      name.title = it.displayName;

      const sub = document.createElement('div');
      sub.className = 'row-sub';

      const dimsEl = document.createElement('span');
      dimsEl.className = 'dims-text';
      dimsEl.innerHTML =
        (isHdItem(it) ? '<span class="hd-dot">HD</span>' : '') +
        `<span>${formatDimsLabel(it)}</span>`;

      const fmtEl = document.createElement('span');
      fmtEl.className = 'fmt-tag';
      fmtEl.textContent = it.ext;

      const hostEl = document.createElement('span');
      hostEl.className = 'row-host';
      hostEl.textContent = `${it.source}${it.host ? ' · ' + it.host : ''}`;

      sub.append(dimsEl, fmtEl, hostEl);
      meta.append(name, sub);

      const actions = document.createElement('div');
      actions.className = 'row-actions';

      const btnZoom = document.createElement('button');
      btnZoom.type = 'button';
      btnZoom.className = 'icon-btn';
      btnZoom.style.width = '26px';
      btnZoom.style.height = '26px';
      btnZoom.title = '查看大图预览';
      btnZoom.innerHTML = SVG_ZOOM;
      btnZoom.addEventListener('click', (e) => {
        e.stopPropagation();
        openLightbox(idx);
      });

      const btnCopy = document.createElement('button');
      btnCopy.type = 'button';
      btnCopy.className = 'icon-btn';
      btnCopy.style.width = '26px';
      btnCopy.style.height = '26px';
      btnCopy.title = '复制图片链接';
      btnCopy.innerHTML = SVG_COPY;
      btnCopy.addEventListener('click', (e) => {
        e.stopPropagation();
        copyText(it.url);
      });

      const btnOne = document.createElement('button');
      btnOne.type = 'button';
      btnOne.className = 'icon-btn';
      btnOne.style.width = '26px';
      btnOne.style.height = '26px';
      btnOne.title = '立即单独下载此图';
      btnOne.innerHTML = SVG_DL;
      btnOne.addEventListener('click', (e) => {
        e.stopPropagation();
        downloadSingle(it);
      });

      actions.append(btnZoom, btnCopy, btnOne);
      row.append(check, thumb, meta, actions);

      bindImageLoadEvents(img, thumb, row, it, dimsEl);

      row.addEventListener('click', (e) => {
        handleItemToggle(idx, visibleItems(), e.shiftKey);
      });

      gallery.appendChild(row);
    }
  });

  updateSummary(vis);
  updatePathPreview();
}

function renderEmptyState(container) {
  const box = document.createElement('div');
  box.className = 'empty-state';

  const icon = document.createElement('div');
  icon.className = 'empty-icon';
  icon.innerHTML = SVG_BROKEN;

  const title = document.createElement('div');
  title.className = 'empty-title';

  const desc = document.createElement('div');
  desc.className = 'empty-desc';

  box.append(icon, title, desc);

  const nonJunkTotal = items.filter((it) => !it.broken && !isAlwaysJunkIcon(it)).length;

  if (isRestrictedPage) {
    title.textContent = '当前页面不支持扫描';
    desc.textContent = '浏览器内置页面（如 chrome:// 或应用商店）受安全策略保护，请切换到普通网页标签页后再使用。';
  } else if (nonJunkTotal > 0) {
    title.textContent = '当前未匹配到正文高清大图';
    desc.textContent = `已自动隐藏 ${nonJunkTotal} 张头像、图标或较小尺寸图片。如果你需要下载这些小图，可放宽筛选条件。`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'empty-btn';
    btn.textContent = `显示全部 ${nonJunkTotal} 张图片（含小图/图标）`;
    btn.addEventListener('click', () => {
      setSizeFilter('0');
      applySmartClean(false);
      state.formatFilter = 'all';
      $('formatFilter').value = 'all';
      state.keyword = '';
      $('keyword').value = '';
      $('clearKeyword').classList.add('hidden');
      saveSettingsPatch({ sizeFilter: '0', formatFilter: 'all', smartClean: false });
      const allVis = visibleItems();
      if (!allVis.some((it) => selected.has(it.key))) {
        allVis.forEach((it) => selected.add(it.key));
      }
      render();
    });
    box.appendChild(btn);
  } else {
    title.textContent = '暂未发现可下载的正文图片';
    desc.textContent = '如果是动态加载的推文或相册，请先滚动到图片位置或点开大图完成加载，再点「重新扫描」。';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'empty-btn';
    btn.textContent = '重新扫描页面';
    btn.addEventListener('click', () => scanCurrentTab(true));
    box.appendChild(btn);
  }

  container.appendChild(box);
}

function updateSummary(vis) {
  if (!vis) vis = visibleItems();
  const selCount = vis.filter((it) => selected.has(it.key)).length;
  const totalNonJunk = items.filter((it) => !it.broken && !isAlwaysJunkIcon(it)).length;
  const hiddenCount = Math.max(0, totalNonJunk - vis.length);

  $('count').innerHTML = `已选 <strong>${selCount}</strong> / ${vis.length} 张`;
  if (hiddenCount > 0) {
    $('filterHint').textContent = state.smartClean
      ? `已智能排除 ${hiddenCount} 个头像/缩略图/图标`
      : `已按尺寸或格式过滤 ${hiddenCount} 张图片`;
  } else {
    $('filterHint').textContent = '点击卡片勾选 · 按住 Shift 可连选';
  }

  if (!isDownloading) {
    $('download').disabled = selCount === 0;
    $('downloadText').textContent = selCount > 0 ? `下载所选 (${selCount})` : '下载所选';
  }
}

function cleanPreviewSegment(raw, fallback = '') {
  const s = String(raw || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .trim()
    .replace(/\.+$/g, '')
    .trim();
  return s || fallback;
}

function updatePathPreview() {
  const rawFolder = $('folder').value.replace(/\\/g, '/').trim();
  const cleanFolder = rawFolder
    ? rawFolder
        .split('/')
        .map((seg) => cleanPreviewSegment(seg))
        .filter(Boolean)
        .join(' / ')
    : '';

  const namingMode = $('namingMode').value;
  const convertFormat = $('convertFormat').value;

  $('prefix').disabled = namingMode === 'orig';
  $('useTitle').disabled = namingMode === 'orig';

  const vis = visibleItems();
  const sampleItem = vis.find((it) => selected.has(it.key)) || vis[0] || items[0] || null;
  let ext = sampleItem ? sampleItem.ext : 'jpg';
  if ((convertFormat === 'jpg' || convertFormat === 'png') && ext !== 'svg') {
    ext = convertFormat;
  }

  let sampleName;
  if (namingMode === 'orig') {
    const rawDisp = sampleItem
      ? sampleItem.displayName.replace(/\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i, '')
      : '原文件名';
    sampleName = `${cleanPreviewSegment(rawDisp, '原文件名').slice(0, 28)}.${ext}`;
  } else {
    const prefix = cleanPreviewSegment($('prefix').value, '图片');
    sampleName = `${prefix}_01.${ext}`;
  }

  const fullPreview = cleanFolder
    ? `保存至：默认下载目录 / ${cleanFolder} / ${sampleName}`
    : `保存至：默认下载目录 / ${sampleName}`;

  $('pathPreviewText').textContent = fullPreview;
  $('clearFolder').classList.toggle('hidden', !$('folder').value);
}

// 大图灯箱预览
function openLightbox(idx) {
  const vis = visibleItems();
  if (!vis.length || idx < 0 || idx >= vis.length) return;
  lightboxIndex = idx;
  $('lightbox').classList.remove('hidden');
  renderLightbox();
}

function closeLightbox() {
  lightboxIndex = -1;
  $('lightbox').classList.add('hidden');
  $('lbImg').src = '';
}

function renderLightbox() {
  const vis = visibleItems();
  if (lightboxIndex < 0 || lightboxIndex >= vis.length) return closeLightbox();
  const it = vis[lightboxIndex];

  $('lbImg').src = it.url;
  $('lbTitle').textContent = it.displayName;
  $('lbInfo').textContent =
    `${it.w && it.h ? it.w + ' × ' + it.h : '高清原图'} · ${it.ext.toUpperCase()} · ${it.source}` +
    (it.host ? ` (${it.host})` : '');
  $('lbIndex').textContent = `${lightboxIndex + 1} / ${vis.length}`;

  $('lbPrev').disabled = lightboxIndex === 0;
  $('lbNext').disabled = lightboxIndex === vis.length - 1;

  const isSel = selected.has(it.key);
  const toggleBtn = $('lbToggleSelect');
  toggleBtn.textContent = isSel ? '✓ 已加入批量' : '+ 加入批量';
  toggleBtn.classList.toggle('accent', isSel);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制图片链接');
  } catch (e) {
    toast('复制失败');
  }
}

function extractCleanPageTitle(rawTitle) {
  let t = String(rawTitle || '').trim();
  t = t.replace(/^\(\d+\+?\)\s*/, '');
  t = t.split(/\s+[-|–—·_/]\s+/)[0].trim();
  t = cleanPreviewSegment(t, '');
  return t.slice(0, 36) || '图片';
}

let saveTimer = null;
function saveSettingsPatch(patch) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    chrome.runtime.sendMessage({ type: 'settings:set', ...patch }).catch(() => {});
  }, 200);
}

function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  const isDark = state.theme === 'dark';
  $('iconSun').classList.toggle('hidden', !isDark);
  $('iconMoon').classList.toggle('hidden', isDark);
  $('toggleTheme').title = isDark ? '切换为浅色外观' : '切换为深色外观';
}

function applyViewMode(mode) {
  state.viewMode = mode === 'list' ? 'list' : 'grid';
  const isGrid = state.viewMode === 'grid';
  $('iconGrid').classList.toggle('hidden', isGrid);
  $('iconList').classList.toggle('hidden', !isGrid);
  $('toggleView').title = isGrid ? '切换为列表详情视图' : '切换为大图网格视图';
}

function applySmartClean(enabled) {
  state.smartClean = Boolean(enabled);
  const btn = $('smartClean');
  btn.classList.toggle('smart-active', state.smartClean);
  btn.title = state.smartClean
    ? '已开启仅正文图：自动排除用户头像、表情包、侧边栏缩略图与网站图标（点击可关闭）'
    : '已关闭智能过滤：显示页面所有图片元素（点击开启仅看正文高清图）';
}

function setSizeFilter(val) {
  state.sizeFilter = String(val);
  document.querySelectorAll('#sizePills .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-size') === state.sizeFilter);
  });
}

// 核心扫描入口
async function scanCurrentTab(isManualRescan = false) {
  $('rescan').classList.add('spinning');
  $('status').textContent = '正在提取页面正文高清原图…';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      $('status').textContent = '未找到活动标签页';
      return;
    }

    tabId = tab.id;
    currentTabTitle = tab.title || '';
    currentTabUrl = tab.url || '';

    isRestrictedPage =
      !currentTabUrl ||
      /^(chrome|edge|about|devtools|view-source|chrome-extension):/i.test(currentTabUrl) ||
      /chromewebstore\.google\.com|chrome\.google\.com\/webstore/i.test(currentTabUrl);

    let domItems = [];
    if (!isRestrictedPage) {
      try {
        const res = await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          func: scanPageInTab
        });
        domItems = (res || []).flatMap((r) => (r && Array.isArray(r.result) ? r.result : []));
      } catch (e) {
        try {
          const resMain = await chrome.scripting.executeScript({
            target: { tabId },
            func: scanPageInTab
          });
          domItems = (resMain && resMain[0] && resMain[0].result) || [];
        } catch (_) {
          domItems = [];
        }
      }
    }

    let netItems = [];
    if (!isRestrictedPage) {
      try {
        netItems = (await chrome.runtime.sendMessage({ type: 'captured:get', tabId })) || [];
      } catch (e) {
        netItems = [];
      }
    }

    const map = new Map();
    const domKeys = new Set();
    let globalOrder = 0;

    const mergeCandidate = (raw, defaultSource, isFromNet = false) => {
      if (!raw || !raw.url) return;
      const upgraded = upgradeImageUrl(raw.url);
      const finalUrl = upgraded.url;
      const { key, displayName, host } = buildKeyAndName(finalUrl);

      if (!isFromNet) {
        domKeys.add(key);
      }

      // 升级后的原图 URL（如 Twitter name=orig / 微博 large）不沿用 DOM 缩略图的小尺寸，交由后续探测真实原图宽高
      let w = upgraded.wasUpgraded ? 0 : Number(raw.w) || 0;
      let h = upgraded.wasUpgraded ? 0 : Number(raw.h) || 0;
      if (!w || !h) {
        const d = parseUrlDims(finalUrl);
        if (d) {
          w = d.w;
          h = d.h;
        }
      }

      const urlNoise = isNoiseImageUrl(finalUrl) || isNoiseImageUrl(raw.url);
      const isPostMedia = Boolean(raw.isPostMedia || upgraded.isPostUrl) && !urlNoise;
      const isNoise = Boolean(urlNoise || (raw.isNoiseDom && !isPostMedia));

      const candidate = {
        key,
        url: finalUrl,
        fallbackUrl: upgraded.fallbackUrl,
        displayName,
        host,
        ext: detectExt(finalUrl),
        w,
        h,
        source: isPostMedia ? '正文原图' : raw.source || defaultSource,
        order: typeof raw.order === 'number' ? raw.order : 10000 + globalOrder++,
        isNoise,
        isPostMedia,
        wasUpgraded: upgraded.wasUpgraded,
        isDownscaled: isDownscaledCdnUrl(finalUrl)
      };

      const existing = map.get(key);
      if (!existing) {
        map.set(key, candidate);
      } else {
        // 聚合同一图片的多版本：保留首次顺序与正文标记，优先未降采样的原图与更大尺寸版本
        const mergedIsPost = existing.isPostMedia || candidate.isPostMedia;
        const mergedIsNoise = mergedIsPost ? false : existing.isNoise && candidate.isNoise;
        const minOrder = Math.min(existing.order, candidate.order);

        const candBetter =
          (!candidate.isDownscaled && existing.isDownscaled) ||
          (candidate.isDownscaled === existing.isDownscaled && area(candidate) > area(existing)) ||
          (!area(existing) && candidate.wasUpgraded && !existing.wasUpgraded);

        const winner = candBetter ? candidate : existing;
        winner.order = minOrder;
        winner.isPostMedia = mergedIsPost;
        winner.isNoise = mergedIsNoise;
        if (mergedIsPost) winner.source = '正文原图';
        map.set(key, winner);
      }
    };

    domItems.forEach((r) => mergeCandidate(r, 'DOM', false));

    // 在无限滚动首页（如 X/Twitter Home 时间线）上，智能模式下只用网络缓存升级当前屏幕内的图片，不塞入滚走的历史帖子
    const onInfiniteFeed = isInfiniteFeedUrl(currentTabUrl);
    netItems.forEach((r) => {
      if (!r || !r.url) return;
      if (onInfiniteFeed && state.smartClean) {
        const up = upgradeImageUrl(r.url);
        const { key } = buildKeyAndName(up.url);
        if (!domKeys.has(key)) return;
      }
      mergeCandidate(r, '网络捕获', true);
    });

    // 先对非明显杂项的未知尺寸图片做高速并发探测，确保筛选准确无漏网小图
    const mergedList = [...map.values()];
    const probeTargets = mergedList.filter((it) => !it.isNoise || !state.smartClean);
    await probeUnknownDimensions(probeTargets);

    items = mergedList;
    const vis = visibleItems();

    let newlyAdded = 0;
    if (!hasScannedOnce) {
      selected.clear();
      vis.forEach((it) => selected.add(it.key));
      vis.forEach((it) => knownKeys.add(it.key));
      hasScannedOnce = true;
    } else {
      for (const it of vis) {
        if (!knownKeys.has(it.key)) {
          knownKeys.add(it.key);
          newlyAdded++;
          selected.add(it.key);
        }
      }
    }

    lastClickedIndex = -1;
    render();

    if (isRestrictedPage) {
      $('status').textContent = '系统页面无法扫描，请切换至普通网页';
    } else {
      $('status').textContent = state.smartClean
        ? `精选出 ${vis.length} 张正文高清图（共扫描 ${items.length} 个元素）`
        : `当前共显示 ${vis.length} 张图片（共扫描 ${items.length} 个元素）`;
      if (isManualRescan) {
        toast(newlyAdded > 0 ? `扫描完成，新增 ${newlyAdded} 张高清图` : `已刷新，当前共 ${vis.length} 张匹配图片`);
      }
    }
  } finally {
    $('rescan').classList.remove('spinning');
  }
}

async function triggerDownload(targetItems) {
  if (!targetItems.length || isDownloading) return;
  isDownloading = true;

  const folder = $('folder').value.trim();
  const prefix = $('prefix').value.trim() || '图片';
  const namingMode = $('namingMode').value;
  const convertFormat = $('convertFormat').value;

  await chrome.runtime.sendMessage({
    type: 'settings:set',
    folder,
    prefix,
    namingMode,
    convertFormat
  });

  $('download').disabled = true;
  $('progressWrap').classList.remove('hidden');
  $('progressBar').style.width = '6%';
  $('downloadText').textContent = `下载中 0/${targetItems.length}`;
  $('status').textContent = `正在保存 ${targetItems.length} 张图片…`;

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'download',
      items: targetItems.map((it) => ({ url: it.url, fallbackUrl: it.fallbackUrl })),
      folder,
      prefix,
      namingMode,
      convertFormat
    });

    $('progressBar').style.width = '100%';
    const ok = (res && res.ok) || 0;
    const fail = (res && res.fail) || 0;
    const destLabel = folder || '默认下载目录';
    $('status').textContent = `下载完成：成功 ${ok} 张${fail ? `，失败 ${fail} 张` : ''}（可点右上角文件夹查看）`;
    toast(`✓ 已保存 ${ok} 张图片 → ${destLabel}`, 2800);
  } catch (e) {
    $('status').textContent = '下载过程中出现异常，请重试';
    toast('下载失败，请检查权限或重试');
  } finally {
    setTimeout(() => {
      $('progressWrap').classList.add('hidden');
      $('progressBar').style.width = '0%';
    }, 900);
    isDownloading = false;
    updateSummary();
  }
}

async function downloadSingle(it) {
  await triggerDownload([it]);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'download:progress' && isDownloading) {
    const pct = Math.round((msg.current / Math.max(1, msg.total)) * 100);
    $('progressBar').style.width = `${pct}%`;
    $('downloadText').textContent = `下载中 ${msg.current}/${msg.total}`;
  }
});

async function initSettings() {
  const s = (await chrome.runtime.sendMessage({ type: 'settings:get' })) || {};
  $('folder').value = s.folder !== undefined ? s.folder : '图片批量下载';
  $('prefix').value = s.prefix !== undefined ? s.prefix : '图片';
  $('namingMode').value = s.namingMode || 'seq';
  $('convertFormat').value = s.convertFormat || 'original';
  $('formatFilter').value = s.formatFilter || 'all';
  $('sortBy').value = s.sortBy || 'size';

  state.formatFilter = $('formatFilter').value;
  state.sortBy = $('sortBy').value;

  setSizeFilter(s.sizeFilter !== undefined ? s.sizeFilter : '600');
  applyViewMode(s.viewMode || 'grid');
  applyTheme(s.theme || 'dark');
  applySmartClean(s.smartClean !== undefined ? s.smartClean : true);
  updatePathPreview();
}

// 事件绑定
$('rescan').addEventListener('click', () => scanCurrentTab(true));

$('openFolder').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'downloads:openFolder' });
});

$('toggleView').addEventListener('click', () => {
  applyViewMode(state.viewMode === 'grid' ? 'list' : 'grid');
  saveSettingsPatch({ viewMode: state.viewMode });
  render();
});

$('toggleTheme').addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  saveSettingsPatch({ theme: state.theme });
});

$('smartClean').addEventListener('click', async () => {
  applySmartClean(!state.smartClean);
  saveSettingsPatch({ smartClean: state.smartClean });
  // 切换模式时重新扫描合并以还原或过滤无限流缓存与未知尺寸元素
  await scanCurrentTab(false);
  const vis = visibleItems();
  $('status').textContent = state.smartClean
    ? `精选出 ${vis.length} 张正文高清图（共扫描 ${items.length} 个元素）`
    : `当前共显示 ${vis.length} 张图片（共扫描 ${items.length} 个元素）`;
  toast(state.smartClean ? '已开启「仅正文图」：自动过滤头像与缩略图' : '已切换为显示全部图片元素');
});

document.querySelectorAll('#sizePills .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setSizeFilter(btn.getAttribute('data-size'));
    saveSettingsPatch({ sizeFilter: state.sizeFilter });
    lastClickedIndex = -1;
    const vis = visibleItems();
    render();
    $('status').textContent = state.smartClean
      ? `精选出 ${vis.length} 张正文高清图（共扫描 ${items.length} 个元素）`
      : `当前共显示 ${vis.length} 张图片（共扫描 ${items.length} 个元素）`;
  });
});

$('formatFilter').addEventListener('change', (e) => {
  state.formatFilter = e.target.value;
  saveSettingsPatch({ formatFilter: state.formatFilter });
  lastClickedIndex = -1;
  render();
});

$('sortBy').addEventListener('change', (e) => {
  state.sortBy = e.target.value;
  saveSettingsPatch({ sortBy: state.sortBy });
  lastClickedIndex = -1;
  render();
});

$('selAll').addEventListener('click', () => {
  const vis = visibleItems();
  vis.forEach((it) => selected.add(it.key));
  syncSelectionClasses(vis);
  updateSummary(vis);
  updatePathPreview();
});

$('selInvert').addEventListener('click', () => {
  const vis = visibleItems();
  vis.forEach((it) => {
    if (selected.has(it.key)) selected.delete(it.key);
    else selected.add(it.key);
  });
  syncSelectionClasses(vis);
  updateSummary(vis);
  updatePathPreview();
});

$('selNone').addEventListener('click', () => {
  selected.clear();
  const vis = visibleItems();
  syncSelectionClasses(vis);
  updateSummary(vis);
  updatePathPreview();
});

$('keyword').addEventListener('input', (e) => {
  state.keyword = e.target.value;
  $('clearKeyword').classList.toggle('hidden', !state.keyword);
  lastClickedIndex = -1;
  render();
});

$('clearKeyword').addEventListener('click', () => {
  state.keyword = '';
  $('keyword').value = '';
  $('clearKeyword').classList.add('hidden');
  render();
});

$('folder').addEventListener('input', () => {
  updatePathPreview();
  saveSettingsPatch({ folder: $('folder').value.trim() });
});

$('clearFolder').addEventListener('click', () => {
  $('folder').value = '';
  updatePathPreview();
  saveSettingsPatch({ folder: '' });
  $('folder').focus();
});

$('prefix').addEventListener('input', () => {
  updatePathPreview();
  saveSettingsPatch({ prefix: $('prefix').value.trim() });
});

$('useTitle').addEventListener('click', () => {
  const cleanTitle = extractCleanPageTitle(currentTabTitle);
  $('prefix').value = cleanTitle;
  updatePathPreview();
  saveSettingsPatch({ prefix: cleanTitle });
  toast(`已填入前缀：${cleanTitle}`);
});

$('namingMode').addEventListener('change', () => {
  updatePathPreview();
  saveSettingsPatch({ namingMode: $('namingMode').value });
});

$('convertFormat').addEventListener('change', () => {
  updatePathPreview();
  saveSettingsPatch({ convertFormat: $('convertFormat').value });
});

$('download').addEventListener('click', () => {
  const vis = visibleItems().filter((it) => selected.has(it.key));
  triggerDownload(vis);
});

// 灯箱事件
$('lbClose').addEventListener('click', closeLightbox);
$('lbBackdrop').addEventListener('click', closeLightbox);
$('lbPrev').addEventListener('click', () => {
  if (lightboxIndex > 0) {
    lightboxIndex--;
    renderLightbox();
  }
});
$('lbNext').addEventListener('click', () => {
  const vis = visibleItems();
  if (lightboxIndex < vis.length - 1) {
    lightboxIndex++;
    renderLightbox();
  }
});
$('lbToggleSelect').addEventListener('click', () => {
  const vis = visibleItems();
  const it = vis[lightboxIndex];
  if (!it) return;
  if (selected.has(it.key)) selected.delete(it.key);
  else selected.add(it.key);
  renderLightbox();
  syncSelectionClasses(vis);
  updateSummary(vis);
});
$('lbCopyUrl').addEventListener('click', () => {
  const vis = visibleItems();
  const it = vis[lightboxIndex];
  if (it) copyText(it.url);
});
$('lbDownloadOne').addEventListener('click', () => {
  const vis = visibleItems();
  const it = vis[lightboxIndex];
  if (it) downloadSingle(it);
});

// 键盘快捷键
document.addEventListener('keydown', (e) => {
  const inLightbox = !$('lightbox').classList.contains('hidden');
  if (inLightbox) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeLightbox();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      $('lbPrev').click();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      $('lbNext').click();
    } else if (e.key === ' ') {
      e.preventDefault();
      $('lbToggleSelect').click();
    }
    return;
  }

  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    $('selAll').click();
  }
});

(async function init() {
  await initSettings();
  await scanCurrentTab(false);
})();
