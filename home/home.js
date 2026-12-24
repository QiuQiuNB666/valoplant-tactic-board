// 主页第一屏:左边战术板的沙盘(board/sandtable.js 拿来自己转),右边练枪。首屏先是静图,这里加载好了再接上去。
// 没有 WebGL、或系统设了「减少动态」:停在静图上,入口照常是普通链接。
// 练枪那半两种来路:网上 = eye.js(站进同一座沙盘走一遍,全是自己的模型);本机 = local.js(练枪的实录)。
window.homeUp = 1;          // 告诉 go.js:这份脚本跑起来了
const $ = s => document.querySelector(s), root = document.documentElement, stage = $('#stage'), door = $('#door'), fire = $('#fire'), aim = $('#aim'), now = $('#now'), seat = $('#seat'), wall = $('#wall');
const tiles = [...document.querySelectorAll('.wall a')], tileOf = n => tiles.find(a => a.dataset.map === n);
const HOLD = 5, AZ = -.5, FOV = 26;
let S, T, R, cam, scene, model, next, blank, eye, raf = 0, last = 0, seen = true, shown = 'Ascent';
let t = 1, goal = 1, fade = 1, hold = HOLD, spin = 0, top = 0, leaving = '', mx = 0, my = 0, px = 0, py = 0;     // t:立起来多少;top:镜头到正上方多少
let cut = .5, at = '', near = 0, walls;                                                                              // cut:分界线在哪(和 home.css 的 --cut 一个数);at:指着哪边;near:沙盘凑近多少

// 指到哪边哪边醒:分界线往另一边让,另一边暗下去、慢下来(触屏没有「指着」,两边一直都醒着)
const wake = w => { if (w !== at) { at = w; stage.dataset.at = w; } }, half = e => e.target.closest('.aim') ? 'aim' : 'plan';
stage.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') wake(half(e)); });
stage.addEventListener('pointerleave', () => wake(''));
stage.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) wake(half(e)); }); stage.addEventListener('focusout', () => wake(''));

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
  foes: [[500, 266, 1.2], [508, 280, 1.95], [508, 146, 3.3], [490, 108, 4], [398, 128, 5.3], [368, 178, 6], [298, 112, 6.75], [252, 168, 7.6], [392, 104, 8.5], [300, 172, 9.3]],       // 敌人在哪、第几秒打掉。改了跑一下 主页-检查/foes.mjs
  men: [['Jett', '#ef4444'], ['Omen', '#a78bfa', 480, 225], ['Sova', '#fbbf24', 498, 78], ['Sage', '#10b981', 566, 292], ['Killjoy', '#10b981', 690, 290]] };
let play = null, DOT, clock = 0;                            // clock:这一趟到第几秒。左边的 Jett 和右边的第一视角用同一个,走到 LAP 从头再来
const LAP = 10.6, me = { x: 0, z: 0, yaw: 0, kick: 0 }, turn = a => Math.atan2(Math.sin(a), Math.cos(a));
const at3 = (x, y) => new T.Vector3(x - 512, 0, y - 512), road = () => PLAY.road ||= new T.CatmullRomCurve3(PLAY.walk.map(p => at3(...p)), false, 'centripetal');
function step(dt) {                                    // 走到哪、看哪:平时看前面的路,快打的时候甩过去
  if (clock > LAP) { clock = 0; me.yaw = NaN; }
  const u = Math.min(1, Math.max(0, clock) / 8), s = u * u * (3 - 2 * u), p = road().getPointAt(s), foe = PLAY.foes.find(f => clock > f[2] - .3 && clock < f[2] + .2);
  const q = foe ? at3(foe[0], foe[1]) : s < .93 ? road().getPointAt(s + .07) : at3(300, 150), want = Math.atan2(q.x - p.x, p.z - q.z);
  me.x = p.x; me.z = p.z; me.yaw = Number.isNaN(me.yaw) ? want : me.yaw + turn(want - me.yaw) * (1 - Math.exp(-dt * (foe ? 20 : 4.5)));
  me.kick = PLAY.foes.reduce((k, f) => clock >= f[2] ? Math.max(k, 1 - (clock - f[2]) * 5) : k, 0);
}
function badge(img, color) {                           // 圆头像,描一圈位置色,和战术板里的棋子一个样子
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 192;
  x.beginPath(); x.arc(96, 96, 84, 0, 7); x.fillStyle = '#14161c'; x.fill(); x.save(); x.clip(); x.drawImage(img, 12, 12, 168, 168); x.restore(); x.lineWidth = 11; x.strokeStyle = color; x.stroke(); return c;
}
function lay(faces) {
  const g = new T.Group(), c = document.createElement('canvas'), at = at3; c.width = c.height = 2048;
  const path = road(), over = new T.CanvasTexture(c); over.colorSpace = T.NoColorSpace; over.flipY = false; over.premultiplyAlpha = true; over.anisotropy = 8;
  const men = PLAY.men.map(([, color, x, y], i) => { const map = new T.CanvasTexture(badge(faces[i], color)); map.colorSpace = T.NoColorSpace; const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false })); s.at = x && at(x, y); s.renderOrder = 20 + i; g.add(s); return s; });
  const smokes = PLAY.smokes.map(([x, y]) => { const s = new T.Mesh(S.DOME, S.volMat('#a78bfa', true)); s.position.copy(at(x, y)); s.position.y = S.height(model, x - 512, y - 512); s.renderOrder = 10; g.add(s); return s; });
  // Jett 看着的那一片,和几个敌人:红点,打掉一个少一个
  const fan = new T.Mesh(new T.CircleGeometry(1, 24, Math.PI / 2 - .52, 1.04).rotateX(-Math.PI / 2), new T.ShaderMaterial({ uniforms: { a: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'varying float r;void main(){r=length(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float a;varying float r;void main(){gl_FragColor=vec4(1.,.95,.82,a*.9*pow(1.-r,1.2));}' }));
  fan.renderOrder = 12; g.add(fan);
  const foes = PLAY.foes.map(([x, y]) => { const s = new T.Mesh(DOT ||= new T.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new T.ShaderMaterial({ uniforms: { a: { value: 0 }, x: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'varying float r;void main(){r=length(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float a,x;varying float r;void main(){float d=smoothstep(.36,.32,r)*(1.-x)+smoothstep(.1,.02,abs(r-mix(.52,.88,x)))*.8;gl_FragColor=vec4(1.,.275,.333,a*d);}' })); s.position.copy(at(x, y)); s.renderOrder = 13; g.add(s); return s; });
  scene.add(g); S.U.over.value = over; play = { g, men, smokes, path, over, fan, foes, u: 0, ink: -1 };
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
function act() {
  if (t === 1 && !play.go) { play.go = true; clock = 0; me.yaw = NaN; step(0); }                                  // 立稳了,左右一起从头走
  if (play.go && !leaving) play.u = Math.max(play.u, Math.min(1, clock / 8));
  const k = S.ease(t), size = stage.clientWidth < 700 ? 62 : 46; ink(Math.round((1 - Math.min(1, top * 2)) * 8) / 8);
  play.men.forEach(m => { const p = m.at || play.path.getPointAt(play.u * play.u * (3 - 2 * play.u)); m.scale.setScalar(size); m.position.set(p.x, S.height(model, p.x, p.z) * k + size * .56 * k, p.z); m.material.opacity = k; });
  play.smokes.forEach(s => { s.scale.set(PLAY.r, PLAY.r * k + .01, PLAY.r); s.material.uniforms.a.value = k; });
  play.fan.position.set(me.x, 2, me.z); play.fan.rotation.y = -me.yaw; play.fan.scale.setScalar(118); play.fan.material.uniforms.a.value = play.go && t === 1 && !leaving ? 1 : 0;
  play.foes.forEach((s, i) => { const d = clock - PLAY.foes[i][2], x = Math.min(1, Math.max(0, d * 3)), u = s.material.uniforms; s.scale.setScalar(size * .42 * (1 + x)); u.x.value = x; u.a.value = play.go && t === 1 && !leaving ? Math.min(1, Math.max(0, (d + 1.6) * 5)) * (1 - x) : 0; });
}
function clearPlay() {
  if (!play) return; scene.remove(play.g); play.men.forEach(m => { m.material.map.dispose(); m.material.dispose(); }); [...play.smokes, ...play.foes, play.fan].forEach(s => s.material.dispose()); play.fan.geometry.dispose(); play.over.dispose(); play = null; S.U.over.value = blank;
}

// 模型到手换两种材质:桌面只留影子,不要那块方底;模型染上这张图自己的两束光(压平以后就没有了,和战术板里的平面图一个颜色)。
// 照沙盘的着色器改出来,只做一份、所有图共用(会变的都在 S.U 里);沙盘自己的材质不改也不销毁:它那边可能也是大家共用一份
let MAP, TABLE;
function dress(m, name) {
  const mine = (o, fix) => new T.ShaderMaterial({ uniforms: S.U, side: o.side, transparent: o.transparent, depthWrite: o.depthWrite, vertexShader: o.vertexShader, fragmentShader: fix(o.fragmentShader) });
  TABLE ||= mine(m.table.material, f => f.replace('mix(1.,s,', 'mix(0.,s,'));
  MAP ||= mine(m.mesh.material, f => f.replace('uniform float mixv;', 'uniform float mixv;uniform vec3 la,lb;').replace('vT*l,mixv', 'vT*l*mix(la,lb,smoothstep(.2,.8,vP.y*.8+vP.x*.2))*(vU.x+vU.z<.5?1.45:1.),mixv'));
  m.table.material = TABLE; m.mesh.material = MAP;
  const c = getComputedStyle(tileOf(name)), lamp = v => { const q = new T.Color().setStyle(c.getPropertyValue(v).trim(), T.LinearSRGBColorSpace); return new T.Color(1, 1, 1).lerp(q.multiplyScalar(1 / Math.max(q.r, q.g, q.b)), .7).multiplyScalar(1.34); };
  return [lamp('--a'), lamp('--b')];
}
function put({ name, d, l, m, faces }) {
  clearPlay(); if (model) { scene.remove(model.table, model.mesh); for (const o of [model.mesh, model.lines, model.table]) o.geometry.dispose(); S.U.light.value.dispose(); S.U.plan.value.dispose(); }
  S.U.light.value = tex(l); S.U.plan.value = tex(plan(m)); model = S.buildModel(d); [model.near, model.fx, model.fz] = faces ? [.62, model.cx - 30, model.cz - 205] : [1, model.cx, model.cz];   // 有打法的那张推近一点,朝着 A 点
  [S.U.la.value, S.U.lb.value] = dress(model, name);
  scene.add(model.table, model.mesh); if (faces) lay(faces); hold = faces ? 10 : HOLD; label(name);
}
function label(name) {
  const a = tileOf(name), c = getComputedStyle(a), amb = $('.ambient').style; shown = name;
  amb.setProperty('--amb-a', c.getPropertyValue('--a')); amb.setProperty('--amb-b', c.getPropertyValue('--b'));
  now.querySelector('b').textContent = a.querySelector('b').textContent; now.querySelector('small').textContent = name;
  door.href = a.href;
}
const others = tiles.map(a => a.dataset.map), tour = others.splice(others.indexOf(PLAY.map)).slice(1).concat(others); let stop = 0;      // 逛的顺序:每过三张别的图,回到摆着打法的那张一次
const queue = () => { const n = ++stop % 4 ? tour[(stop - (stop / 4 | 0) - 1) % tour.length] : PLAY.map; next = null; load(n).then(x => { next = x; }, () => { hold = 1e9; }); };   // 断网了就停在这一张

// 切斜线的刀:沙盘画完,斜线右边擦成透明(本机露出底下的录像,网上接着画第一视角),左边立一堵贴着镜头的墙,后画的过不来。
// 换图时左边淡出淡入也归它:只淡左边,不能连右边一起
const KNIFE = { cut: { value: 0 }, lean: { value: 0 }, tall: { value: 0 } }; let knife;
function whet() {
  knife = new T.Scene(); knife.keep = { value: 1 };
  for (const right of [0, 1]) {
    const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { ...KNIFE, right: { value: right }, keep: right ? { value: 0 } : knife.keep }, side: T.DoubleSide, depthFunc: T.AlwaysDepth, blending: T.CustomBlending, blendSrc: T.ZeroFactor, blendDst: T.SrcAlphaFactor,
      vertexShader: `uniform float cut,lean,tall,right;void main(){vec2 p=position.xy;
        if(tall<.5){float e=2.*(cut+lean*p.y)-1.;p.x=right>.5?(p.x<0.?e:1.):(p.x>0.?e:-1.);}
        else{float e=1.-2.*(cut-lean*p.x);p.y=right>.5?(p.y>0.?e:-1.):(p.y<0.?e:1.);}
        gl_Position=vec4(p,right*2.-1.,1.);}`, fragmentShader: 'uniform float keep;void main(){gl_FragColor=vec4(0.,0.,0.,keep);}' }));
    m.frustumCulled = false; knife.add(m);
  }
}
const lean = (W, H) => W * .04 / (W > H ? W : H);         // 和 home.css 的 --lean 一样是 4vw,换算成占宽(竖屏占高)的几分之几
function draw(whole) {                                    // whole:出静图用,左边不切斜线(静图的斜边由样式表切,什么窗口比例都对得上)
  const W = stage.clientWidth, H = stage.clientHeight, k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / W / H)), el = R.domElement;           // 一帧最多 500 万像素,和战术板的沙盘一样
  if (el.width !== Math.floor(W * k) || el.height !== Math.floor(H * k)) { R.setPixelRatio(k); R.setSize(W, H, false); }
  const e = S.ease(top), tan = Math.tan(FOV * Math.PI / 360), wide = W > H, big = Math.max(model.w, model.d), l = lean(W, H);
  const b = seat.getBoundingClientRect(), s = stage.getBoundingClientRect(), per = 1024 / b.width;                 // 正上方时:和战术板里那块画板逐点对上
  const ox = (s.left + W / 2 - b.left - b.width / 2) * per, oz = (s.top + H / 2 - b.top - b.height / 2) * per;
  const w = wide ? W * cut : W, h = wide ? H : H * cut, stand = big * model.near * (1 - near * .1) * Math.max((wide ? .98 : .9) * H / w, (wide ? .62 : .7) * H / h) / 2 / tan, dist = stand + (H * per / 2 / tan - stand) * e;   // 立着时占满自己那半;往上推一点给字让地方,窗口矮就少推、竖着的矮屏往下挪(iPhone 的 Safari 带工具栏时只有六百多高),头像别顶到页头那行字
  const tx = model.fx + (ox - model.fx) * e, tz = model.fz + (oz - model.fz) * e, a = AZ + spin + px * .16;
  const az = Math.atan2(Math.sin(a), Math.cos(a)) * (1 - e), tilt = (.86 + py * .07) * (1 - e), c = Math.cos(tilt), n = Math.sin(tilt);
  cam.aspect = W / H; cam.near = dist / 20; cam.far = dist * 4; cam.setViewOffset(W, H, (W - w) / 2 * (1 - e), ((H - h) / 2 + h * (wide ? Math.min(.1, H / 4000 - .07, H / 1500 - .29) : Math.min(-.05, .5 - (Math.min(W / 1.5, H * .425) + 148) / H))) * (1 - e), W, H);
  cam.position.set(tx + dist * n * Math.sin(az), dist * c, tz + dist * n * Math.cos(az)); cam.up.set(-Math.sin(az), 0, -Math.cos(az)); cam.lookAt(tx, 0, tz);
  S.U.t.value = t; S.U.mixv.value = S.ease(t * 1.3 - .08);
  const x = Math.max(0, Math.min(1, cut + l)); R.setScissorTest(false); R.clear(); R.setScissorTest(true); wide ? R.setScissor(0, 0, W * x, H) : R.setScissor(0, H * (1 - x), W, H * x); R.render(scene, cam); R.setScissorTest(false);   // 斜线右边不用画
  if (whole) return; KNIFE.cut.value = cut; KNIFE.lean.value = l; KNIFE.tall.value = +!wide; knife.keep.value = fade; R.render(knife, cam);
  if (eye && cut - l < 1) eye.draw(W, H, Math.max(0, cut - l), wide, clock, me);
}
function frame(now_) {
  raf = seen ? requestAnimationFrame(frame) : 0;
  const dt = Math.min(.05, (now_ - last) / 1000 || 0), q = 1 - Math.exp(-dt * 3); last = now_;
  spin += dt * (at === 'plan' ? .16 : at ? .02 : .07) * (1 - top); px += (mx - px) * q; py += (my - py) * q; near += ((at === 'plan') - near) * q;
  const want = leaving ? (leaving === door.href ? 1.2 : -.2) : at === 'plan' ? .54 : at ? .42 : .5, was = cut;
  cut += (want - cut) * (1 - Math.exp(-dt * (leaving ? 5 : 6))); if (Math.abs(cut - was) > 1e-4) stage.style.setProperty('--cut', cut.toFixed(4));
  if (!leaving) { clock += dt * (at === 'plan' ? .5 : 1); step(dt); }
  t = goal > t ? Math.min(1, t + dt / 1.7) : Math.max(goal, t - dt / 1);
  if (leaving && leaving !== door.href) { if (cut < -.05) return go(); }                                         // 去练枪:画面铺满再走
  else if (leaving) { fade = Math.min(1, fade + dt * 5); top = Math.min(1, top + dt / 1.1); if (top === 1 && t === 0) { if (play) act(); return go(); } }
  else if (goal === 1) { fade = Math.min(1, fade + dt * 4); if (t === 1 && (hold -= dt) <= 0 && next) { goal = 0; now.classList.add('off'); } }
  else if (t === 0 && (fade -= dt * 4) <= 0) { fade = 0; put(next); now.classList.remove('off'); goal = 1; queue(); }
  if (play) act();
  draw();
}
const go = () => { cancelAnimationFrame(raf); raf = 0; const u = leaving; leaving = ''; seen = false; draw(); location.href = u; };
const run = () => { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } };

// 显卡重置、出错:退回静图,名字和入口也退回静图上那张
function drop() { cancelAnimationFrame(raf); raf = 0; seen = false; stage.classList.remove('live'); R = eye = null; label('Ascent'); now.classList.remove('off'); }

async function start() {
  const c = document.createElement('canvas');
  if (!root.classList.contains('gl')) return;
  if (!c.getContext('webgl2')) return root.classList.remove('gl');
  const [lib, first, ghost] = await Promise.all([import('../board/sandtable.js?v=220'), load('Ascent'), Promise.resolve(local).then(l => l ? null : import('./eye.js?v=3ca860ce').then(m => m.eye))]);     // 三样一起下,慢网少等几个来回
  S = lib; T = S.T; S.U.la = { value: null }; S.U.lb = { value: null };
  R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); R.outputColorSpace = T.LinearSRGBColorSpace; R.autoClear = false; whet();
  R.domElement.id = 'model'; R.domElement.setAttribute('aria-hidden', 'true'); seat.after(R.domElement);
  cam = new T.PerspectiveCamera(FOV, 1, 10, 9000); scene = new T.Scene();
  S.U.over.value = blank = new T.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  if (ghost) { eye = ghost(S, R, first, { road: road(), foes: PLAY.foes, smokes: PLAY.smokes, r: PLAY.r, lap: LAP }); }
  put(first); act(); draw(); await Promise.allSettled((stage.getAnimations ? stage.getAnimations() : []).map(a => a.finished)); stage.classList.add('live'); queue();
  R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); drop(); });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; } });
  new IntersectionObserver(xs => { seen = !!R && xs[xs.length - 1].intersectionRatio > .02; run(); }, { threshold: [0, .02] }).observe(stage);          // 滚到下面就不画了(剩一条边也算走了)。忙的时候几次进出会攒成一批,最后一条才是现在
  for (const a of [door, fire]) a.addEventListener('click', e => {
    if (!R || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); if (leaving) return;
    leaving = a.href; now.classList.remove('off'); stage.classList.add('leaving'); if (a === door) { goal = 0; stage.classList.add('to-board'); } scrollTo(0, 0); run();
  });
  addEventListener('pageshow', e => { if (e.persisted && R) { stage.classList.remove('leaving', 'to-board'); leaving = ''; wake(''); top = 0; goal = 1; hold = HOLD; seen = stage.getBoundingClientRect().bottom > 0; run(); } });   // 从战术板退回来
  run(); walls = (await import('./wall.js?v=bab903f0')).wall(S, wall, dress, () => root.classList.remove('gl'));
  // 趁闲先把战术板的几个大文件取来,点进去不用等(版本号从它自己的页面里读)
  const html = await fetch('board/').then(r => r.text()).catch(() => '');          // 拿不到就算了:只是预取,别惊动下面的总兜底
  for (const [, u] of html.matchAll(/(?:src|href)="((?:app|style|boot|vendor)[^"]+\.(?:js|css)[^"]*)"/g)) { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = 'board/' + u; document.head.append(l); }
}
const local = root.classList.contains('local') && import('./local.js').then(m => (m.clips(aim, fire), true), () => root.classList.remove('local'));     // 没带那个文件:按网上那份来
start().catch(e => { console.warn('沙盘没起来,停在静图上', e); root.classList.remove('gl'); if (R) drop(); });

// 自检、出静图用:poster 出沙盘那张,still 出第一视角那张(走到第几秒)
export const probe = { get: () => ({ t, top, cut, clock, shown, live: stage.classList.contains('live'), eye: !!eye, wall: walls && walls(), mem: R && { ...R.info.memory } }), poster: () => { t = 1; spin = px = py = 0; at = ''; cut = .5; clock = 0; step(0); if (play) act(); draw(true); return R.domElement.toDataURL('image/webp', .74); }, still: s => { cut = -.2; clock = 0; me.yaw = NaN; while (clock < s) { clock += 1 / 60; step(1 / 60); } draw(); return R.domElement.toDataURL('image/webp', .8); }, soon: () => { hold = 0; } };
