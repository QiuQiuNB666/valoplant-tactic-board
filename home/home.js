// 主页第一屏:战术板的沙盘(board/sandtable.js)拿来自己转。首屏先是一张静图,这里加载好了再接上去。
// 没有 WebGL、或系统设了「减少动态」:什么都不做,停在静图上,入口照常是普通链接。
const $ = s => document.querySelector(s), stage = $('#stage'), door = $('#door'), now = $('#now'), seat = $('#seat');
const tiles = [...document.querySelectorAll('.wall a')], tileOf = n => tiles.find(a => a.dataset.map === n);
const HOLD = 5, AZ = -.5, FOV = 26;
let S, T, R, cam, scene, model, next, blank, raf = 0, last = 0, seen = true, shown = 'Ascent';
let t = 1, goal = 1, fade = 1, hold = HOLD, spin = 0, top = 0, leaving = '', mx = 0, my = 0, px = 0, py = 0;     // t:立起来多少;top:镜头到正上方多少

// 点进战术板之前留个条:哪张图、什么底光,那边一打开就先垫上
for (const a of [door, ...tiles]) a.addEventListener('click', () => { const map = a.hash.slice(5), c = getComputedStyle(tileOf(map)); try { sessionStorage.setItem('valoplant-land', JSON.stringify({ map, a: c.getPropertyValue('--a').trim(), b: c.getPropertyValue('--b').trim() })); } catch {} });

const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function load(name) {
  const p = `board/assets/sand/${name}`;
  const [d, l, m] = await Promise.all([fetch(p + '.json').then(r => { if (!r.ok) throw new Error(name); return r.json(); }), image(p + '.webp'), image(`board/assets/maps/${name}_displayIcon.png`)]);
  const faces = name === PLAY.map && await Promise.all(PLAY.men.map(([n]) => image(`board/assets/agents/${n}_displayIcon.png`)));
  return { name, d, l, m, faces };
}
// 压平时露出来的俯视图:和战术板里的底图一个颜色(#a4afe0 正片叠底、68%)
function plan(img) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; return [c, c.getContext('2d')]; };
  const [a, x] = mk(), [b, y] = mk();
  y.drawImage(img, 0, 0, 1024, 1024); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#a4afe0'; y.fillRect(0, 0, 1024, 1024); y.globalCompositeOperation = 'destination-in'; y.drawImage(img, 0, 0, 1024, 1024);
  x.fillStyle = '#0a0e14'; x.fillRect(0, 0, 1024, 1024); x.globalAlpha = .68; x.drawImage(b, 0, 0); return a;
}
const tex = src => { const x = new T.Texture(src); x.colorSpace = T.NoColorSpace; x.flipY = false; x.anisotropy = 8; x.needsUpdate = true; return x; };

// 开场那张摆着一套打法:A 点进攻,两颗烟封 Tree 口和 Rafters,Jett 从 A Lobby 走 A Main 进点。坐标 = 俯视图像素
const PLAY = { map: 'Ascent', walk: [[628, 268], [523, 270], [498, 248], [498, 172], [468, 151], [402, 153], [343, 160]], smokes: [[405, 243], [256, 150]], r: 29,
  men: [['Jett', '#ef4444'], ['Omen', '#a78bfa', 480, 225], ['Sova', '#fbbf24', 498, 78], ['Sage', '#10b981', 566, 292], ['Killjoy', '#10b981', 690, 290]] };
let play = null;
function badge(img, color) {                           // 圆头像,描一圈位置色,和战术板里的棋子一个样子
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 192;
  x.beginPath(); x.arc(96, 96, 84, 0, 7); x.fillStyle = '#14161c'; x.fill(); x.save(); x.clip(); x.drawImage(img, 12, 12, 168, 168); x.restore(); x.lineWidth = 11; x.strokeStyle = color; x.stroke(); return c;
}
function lay(faces) {
  const at = (x, y) => new T.Vector3(x - 512, 0, y - 512), g = new T.Group(), c = document.createElement('canvas'); c.width = c.height = 2048;
  const path = new T.CatmullRomCurve3(PLAY.walk.map(p => at(...p)), false, 'centripetal'), over = new T.CanvasTexture(c); over.colorSpace = T.NoColorSpace; over.flipY = false; over.premultiplyAlpha = true; over.anisotropy = 8;
  const men = PLAY.men.map(([, color, x, y], i) => { const map = new T.CanvasTexture(badge(faces[i], color)); map.colorSpace = T.NoColorSpace; const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false })); s.at = x && at(x, y); s.renderOrder = 20 + i; g.add(s); return s; });
  const smokes = PLAY.smokes.map(([x, y]) => { const s = new T.Mesh(S.DOME, S.volMat('#a78bfa', true)); s.position.copy(at(x, y)); s.position.y = S.height(model, x - 512, y - 512); s.renderOrder = 10; g.add(s); return s; });
  scene.add(g); S.U.over.value = over; play = { g, men, smokes, path, over, u: 0, ink: -1 };
}
function ink(a) {                                      // 箭头和烟的圈画在贴地的那层上;进战术板时跟着淡掉
  if (a === play.ink) return; play.ink = a;
  const x = play.over.image.getContext('2d'), P = v => [v.x + 512, v.z + 512], p = play.path.getSpacedPoints(120).map(P), [[bx, by], [ex, ey]] = [p[116], p[120]], w = Math.atan2(ey - by, ex - bx);
  x.setTransform(2, 0, 0, 2, 0, 0); x.clearRect(0, 0, 1024, 1024); x.globalAlpha = a; x.strokeStyle = x.fillStyle = '#ffd166'; x.lineWidth = 5; x.lineCap = x.lineJoin = 'round';
  x.beginPath(); p.slice(0, 117).forEach(q => x.lineTo(...q)); x.stroke();
  x.beginPath(); for (const [d, k] of [[0, 6], [2.5, 13], [-2.5, 13]]) x.lineTo(ex + Math.cos(w + d) * k, ey + Math.sin(w + d) * k); x.fill();
  x.strokeStyle = '#a78bfa'; x.lineWidth = 2.5; x.setLineDash([7, 6]); for (const [sx, sy] of PLAY.smokes) { x.beginPath(); x.arc(sx, sy, PLAY.r + 2, 0, 7); x.stroke(); } x.setLineDash([]);
  play.over.needsUpdate = true;
}
function act(dt) {                                     // 走一遍,停一下
  if (t === 1 && !leaving) play.u = Math.min(1, play.u + dt / 8);
  const k = S.ease(t), size = stage.clientWidth < 700 ? 62 : 46; ink(Math.round((1 - Math.min(1, top * 2)) * 8) / 8);
  play.men.forEach(m => { const p = m.at || play.path.getPointAt(play.u * play.u * (3 - 2 * play.u)); m.scale.setScalar(size); m.position.set(p.x, S.height(model, p.x, p.z) * k + size * .56 * k, p.z); m.material.opacity = k; });
  play.smokes.forEach(s => { s.scale.set(PLAY.r, PLAY.r * k + .01, PLAY.r); s.material.uniforms.a.value = k; });
}
function clearPlay() {
  if (!play) return; scene.remove(play.g); play.men.forEach(m => { m.material.map.dispose(); m.material.dispose(); }); play.smokes.forEach(s => s.material.dispose()); play.over.dispose(); play = null; S.U.over.value = blank;
}

function put({ name, d, l, m, faces }) {
  clearPlay(); if (model) { scene.remove(model.table, model.mesh); for (const o of [model.mesh, model.lines, model.table]) { o.geometry.dispose(); o.material.dispose(); } S.U.light.value.dispose(); S.U.plan.value.dispose(); }
  S.U.light.value = tex(l); S.U.plan.value = tex(plan(m)); model = S.buildModel(d); [model.near, model.fx, model.fz] = faces ? [.76, model.cx - 20, model.cz - 170] : [1, model.cx, model.cz];   // 有打法的那张推近一点,朝着 A 点
  const f = model.table.material; f.fragmentShader = f.fragmentShader.replace('mix(1.,s,', 'mix(0.,s,');            // 桌面只留影子,不要那块方底
  scene.add(model.table, model.mesh); if (faces) lay(faces); hold = faces ? 10 : HOLD; label(name);
}
function label(name) {
  const a = tileOf(name), c = getComputedStyle(a), amb = $('.ambient').style; shown = name;
  amb.setProperty('--amb-a', c.getPropertyValue('--a')); amb.setProperty('--amb-b', c.getPropertyValue('--b'));
  now.querySelector('b').textContent = a.querySelector('b').textContent; now.querySelector('small').textContent = name;
  door.href = a.href;
}
const queue = () => { const n = tiles[(tiles.indexOf(tileOf(shown)) + 1) % tiles.length].dataset.map; next = null; load(n).then(x => { next = x; }, () => { hold = 1e9; }); };   // 断网了就停在这一张

function draw() {
  const W = stage.clientWidth, H = stage.clientHeight, k = Math.min(devicePixelRatio || 1, 2), el = R.domElement;
  if (el.width !== Math.floor(W * k) || el.height !== Math.floor(H * k)) { R.setPixelRatio(k); R.setSize(W, H, false); }
  const e = S.ease(top), tan = Math.tan(FOV * Math.PI / 360), wide = W > H, big = Math.max(model.w, model.d);
  const b = seat.getBoundingClientRect(), s = stage.getBoundingClientRect(), per = 1024 / b.width;                 // 正上方时:和战术板里那块画板逐点对上
  const ox = (s.left + W / 2 - b.left - b.width / 2) * per, oz = (s.top + H / 2 - b.top - b.height / 2) * per;
  const stand = big * model.near * Math.max((wide ? 1.02 : .8) / (W / H), .66) / 2 / tan, dist = stand + (H * per / 2 / tan - stand) * e;
  const tx = model.fx + (ox - model.fx) * e, tz = model.fz + (oz - model.fz) * e, a = AZ + spin + px * .16;
  const az = Math.atan2(Math.sin(a), Math.cos(a)) * (1 - e), tilt = (.86 + py * .07) * (1 - e), c = Math.cos(tilt), n = Math.sin(tilt);
  cam.aspect = W / H; cam.near = dist / 20; cam.far = dist * 4; cam.setViewOffset(W, H, 0, H * (wide ? .13 : .2) * (1 - e), W, H);
  cam.position.set(tx + dist * n * Math.sin(az), dist * c, tz + dist * n * Math.cos(az)); cam.up.set(-Math.sin(az), 0, -Math.cos(az)); cam.lookAt(tx, 0, tz);
  S.U.t.value = t; S.U.mixv.value = S.ease(t * 1.3 - .08); R.render(scene, cam);
}
function frame(at) {
  raf = seen ? requestAnimationFrame(frame) : 0;
  const dt = Math.min(.05, (at - last) / 1000 || 0), q = 1 - Math.exp(-dt * 3); last = at;
  spin += dt * .07 * (1 - top); px += (mx - px) * q; py += (my - py) * q;
  t = goal > t ? Math.min(1, t + dt / 1.7) : Math.max(goal, t - dt / 1);
  if (leaving) {
    fade = Math.min(1, fade + dt * 5); top = Math.min(1, top + dt / 1.1);
    if (top === 1 && t === 0) { if (play) act(0); const u = leaving; leaving = ''; seen = false; draw(); location.href = u; return; }
  } else if (goal === 1) { fade = Math.min(1, fade + dt * 4); if (t === 1 && (hold -= dt) <= 0 && next) { goal = 0; now.classList.add('off'); } }
  else if (t === 0 && (fade -= dt * 4) <= 0) { fade = 0; put(next); now.classList.remove('off'); goal = 1; queue(); }
  if (play) act(dt);
  R.domElement.style.opacity = fade < 1 ? fade : ''; draw();
}
const run = () => { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } };

// 显卡重置、出错:退回静图,名字和入口也退回静图上那张
function drop() { cancelAnimationFrame(raf); raf = 0; seen = false; stage.classList.remove('live'); R = null; label('Ascent'); now.classList.remove('off'); }

async function start() {
  const c = document.createElement('canvas');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !window.WebGL2RenderingContext || !c.getContext('webgl2')) return;
  S = await import('../board/sandtable.js'); T = S.T;
  const first = await load('Ascent');
  R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); R.outputColorSpace = T.LinearSRGBColorSpace;
  R.domElement.id = 'model'; R.domElement.setAttribute('aria-hidden', 'true'); seat.after(R.domElement);
  cam = new T.PerspectiveCamera(FOV, 1, 10, 9000); scene = new T.Scene();
  S.U.over.value = blank = new T.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  put(first); act(0); draw(); stage.classList.add('live'); queue();
  R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); drop(); });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; } });
  new IntersectionObserver(([x]) => { seen = !!R && x.isIntersecting; run(); }).observe(stage);          // 滚到下面就不画了
  door.addEventListener('click', e => {
    if (!R || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); if (leaving) return;
    leaving = door.href; goal = 0; now.classList.remove('off'); stage.classList.add('leaving'); scrollTo(0, 0); run();
  });
  addEventListener('pageshow', e => { if (e.persisted && R) { stage.classList.remove('leaving'); leaving = ''; top = 0; goal = 1; hold = HOLD; seen = true; run(); } });   // 从战术板退回来
  run();
  // 趁闲先把战术板的几个大文件取来,点进去不用等(版本号从它自己的页面里读)
  const html = await fetch('board/').then(r => r.text());
  for (const [, u] of html.matchAll(/(?:src|href)="((?:app|style|boot|vendor)[^"]+\.(?:js|css)[^"]*)"/g)) { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = 'board/' + u; document.head.append(l); }
}
start().catch(e => { console.warn('沙盘没起来,停在静图上', e); if (R) drop(); });

// 自检、出静图用
export const probe = { get: () => ({ t, top, shown, live: stage.classList.contains('live'), mem: R && { ...R.info.memory } }), poster: () => { t = 1; spin = px = py = 0; if (play) { play.u = 0; act(0); } draw(); return R.domElement.toDataURL('image/webp', .74); }, soon: () => { hold = 0; } };
