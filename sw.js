// 只做一件事:把以前装在根地址的 Service Worker 注销掉(战术板已经搬到 board/,它有自己的一份 sw.js)。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim();
  // 缓存桶是整个域名共用的:只清搬家以前的(v213 和更早),board/ 的从 v214 起,不碰
  for (const k of await caches.keys()) { const m = k.match(/^valoplant-v(\d+)$/); if (m && +m[1] <= 213) await caches.delete(k); }
  await fetch('./', { cache: 'reload' }).catch(() => {});      // 浏览器自己那份旧首页也换掉
  await self.registration.unregister();
  // 正开着旧首页的:它要的文件都搬走了,带它去新的地方
  const root = new URL('./', self.location).pathname;
  for (const c of await self.clients.matchAll({ type: 'window' })) {
    const u = new URL(c.url);
    if (u.pathname !== root && u.pathname !== root + 'index.html') continue;
    const old = /[#&](s|ch)=/.test(u.hash) || /embed=1/.test(u.hash + u.search);
    await c.navigate(old ? root + 'board/' + u.search + u.hash : root).catch(() => {});
  }
})()));
