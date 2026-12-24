// ValoPlant 战术板 - Service Worker
// 让 PWA 真正离线可用:首次访问后,所有静态文件 + valorant-api 多语言资源都走 cache

const CACHE_VER = 'valoplant-v220';
const CORE_FILES = [
  './',
  // './index.html' 不放进预缓存:有的静态托管(如 Cloudflare Pages)会把它 308 到 './',
  // 存下来的是一条「转过向的响应」,之后直接打开 …/index.html 会整页打不开。入口用 './' 就够了。
  './boot.js?v=220',
  './style.css?v=220',
  './app.js?v=220',
  './vendor/fabric-5.3.0/fabric.min.js',
  './vendor/fuse.js-7.0.0/fuse.min.js',
  './manifest.json',
  './assets/data/maps.json',
  './assets/data/agents.json',
  './assets/data/weapons.json',
  './assets/data/skins.json',
  './assets/data/zh.json',
  './assets/data/knowledge.json',
  './assets/data/lineups_seed.json',
];

// 安装时预 cache 核心文件
// 每个文件都向服务器确认一次(cache: 'no-cache',没变就回 304,不重下):
// 不这样的话,浏览器自己那份还没过期的旧页面(托管给页面 5 分钟有效期)会被原样存进新版本的缓存桶,
// 之后这一版一直给旧页面 —— 点了「发现新版本」也还是旧的,要等再下一次升版本号。
// 先把同名的桶倒空:同一个版本号重出过的话(12-24 本机那份 v219 就换过几次),打开过早一份的人才拿得到新的。平时升版本,这个桶本来就不存在。
self.addEventListener('install', e => {
  e.waitUntil(
    caches.delete(CACHE_VER).then(() => caches.open(CACHE_VER)).then(cache => cache.addAll(CORE_FILES.map(u => new Request(u, { cache: 'no-cache' }))).catch(() => {}))
  );
  // 不自动 skipWaiting,等用户点"刷新"按钮触发 SKIP_WAITING message
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 激活时清掉旧版本 cache(只清自己的:缓存桶是整个域名共用的,挂在别的站下面时不能动人家的)
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('valoplant-') && k !== CACHE_VER).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// fetch 策略:
//   - 同源静态资源 / valorant-api PNG (媒体 CDN) → cache-first
//   - valorant-api.com JSON(多语言)→ stale-while-revalidate
//   - 其他 → network-first
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // valorant-api JSON 多语言:stale-while-revalidate
  if (url.hostname === 'valorant-api.com') {
    e.respondWith(swr(req));
    return;
  }
  // 同源 + media.valorant-api(图片 CDN):cache-first
  if (url.origin === location.origin || url.hostname === 'media.valorant-api.com') {
    e.respondWith(cacheFirst(req));
    return;
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_VER);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    // 这一版头一回存它,先向服务器确认一次(没变就回 304)。沙盘数据、地图这些地址不带版本号,
    // 浏览器自己那份可能还没过期(托管给 5–10 分钟),照原样存进来,这一版就一直是旧的。
    const own = req.mode !== 'navigate' && new URL(req.url).origin === location.origin;
    const res = await fetch(req, own ? { cache: 'no-cache' } : undefined);
    if (res && res.status === 200) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return cached || new Response('offline', { status: 503 });
  }
}

async function swr(req) {
  const cache = await caches.open(CACHE_VER);
  const cached = await cache.match(req);
  const fetchP = fetch(req).then(res => {
    if (res && res.status === 200) cache.put(req, res.clone());
    return res;
  }).catch(() => cached);
  return cached || fetchP;
}
