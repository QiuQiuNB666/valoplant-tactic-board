// 战术板以前就在根地址:老的分享链接、嵌入、准星链接原样转到 board/。放在 <head> 里最先跑
if (/[#&](s|ch)=/.test(location.hash) || /embed=1/.test(location.hash + location.search)) location.replace('board/' + location.search + location.hash);
// 本机和网上是同一份文件,只在这里分:本机才有练枪的实录(home/local.js,网站上不带那个文件),别的主机名一律按网上的来。
// 本机的主页在根地址;在 127.0.0.1 上预览整个网站时主页在 /demo/ 这样的子目录里,那也按网上的来
if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && !location.pathname.lastIndexOf('/')) document.documentElement.classList.add('local');
// 能画立体的,墙上就不下那 18 张静图了(home.js 发现真起不来会摘掉这个类,静图再补上)
if (window.WebGL2RenderingContext && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('gl');
// home.js 没下来或读不懂:把上面藏掉的 18 张静图放回来
addEventListener('load', () => { if (!window.homeUp) document.documentElement.classList.remove('gl'); });
