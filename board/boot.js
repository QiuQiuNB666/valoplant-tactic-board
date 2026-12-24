// 页面最早跑的一小段。原先是 index.html 里的两段内联脚本,搬成文件是为了能在
// 「不许内联脚本」的内容安全策略(CSP)下运行;内容没改。要放在 <head> 里、样式表之前。

// v81: embed-mode 提前检测 — 在 stylesheet 之前设置 data-embed,避免 UI 闪一下
if (/embed=1/.test(location.hash) || /embed=1/.test(location.search)) {
  document.documentElement.setAttribute('data-embed', '1');
}

// 从主页点进来:画板还在载入时,先垫上同一张图、同一束底光,接着主页压平的那一下(样式在 style.css 的 html.landing)
try {
  const land = JSON.parse(sessionStorage.getItem('valoplant-land')), root = document.documentElement;
  sessionStorage.removeItem('valoplant-land');
  if (land && location.hash === '#map=' + land.map && /^\w+$/.test(land.map)) {
    root.classList.add('landing', 'landing-wait');      // landing-wait:地图图片没到,画板先别露出来(它的底色不透明,会把垫的这张盖黑)
    root.style.setProperty('--land', `url("${new URL(`assets/maps/${land.map}_displayIcon.png`, location.href).href}")`);
    root.style.setProperty('--land-a', land.a); root.style.setProperty('--land-b', land.b);
  }
} catch (e) {}

// Service Worker 注册 + 新版本检测
if ('serviceWorker' in navigator) {
  window.addEventListener('boardready', async () => {   // app.js 在画板能用、大文件也下完之后喊的;早装会和画板抢网速
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            // 新版本就绪,旧 SW 还在控制 → 显示提示
            const banner = document.getElementById('updateBanner');
            banner.classList.remove('hidden');
            const go = () => {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
              setTimeout(() => location.reload(), 200);
            };
            // 文字写的就是「点这里刷新」,点文字也要有反应(以前只有按钮管用)
            document.getElementById('updateBannerBtn').onclick = go;
            document.getElementById('updateBannerText').onclick = go;
            document.getElementById('updateBannerClose').onclick = () => {
              banner.classList.add('hidden');
            };
            // 多语言文本
            const txt = document.getElementById('updateBannerText');
            const btn = document.getElementById('updateBannerBtn');
            if (typeof t === 'function') {
              txt.textContent = t('updateAvail');
              btn.textContent = t('refresh');
            }
          }
        });
      });
    } catch (e) {}
  });
  // controllerchange 表示新 SW 已 takeover
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // 已经 reload 中,无需再 reload
  });
}
