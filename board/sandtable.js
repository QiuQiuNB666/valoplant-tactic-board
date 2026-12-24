// 立体沙盘:把平面画板原样立起来。点到「沙盘」才加载(连同 vendor/three)。
// 平面画板一直是唯一的数据源:这里每一帧从 fabric 画板上读位置,自己不存任何战术数据,所以存档、撤销、播放都不用管。
//   地图、线条、报点、技能的底 → 画成一张贴图铺在模型上(贴着地形走);特工、武器、标记、文字 → 立着的牌;烟、墙、火、范围 → 有体积的罩子
// 单位:1 = 俯视图的 1 像素;x 右、z 下(和俯视图同向)、y 上。镜头在正上方、高度为 0 时,画面和平面图逐点重合。
import * as T from './vendor/three-0.169.0/three.module.min.js';

const FOV = 26, TALL = 1.12;                       // TALL:高低比实际夸张一点,整张图看才有起伏
const MAX_PX = 5e6;                                 // 一帧最多画这么多像素:大窗口 + 高分屏时把倍数压下来,转着才不掉帧
const TILT = 0.76, TOKENS = new Set(['agent', 'weapon', 'marker', 'text', 'callout']);
const HIDE = new Set(['align-guide', 'label']);
const ease = x => (x = Math.min(1, Math.max(0, x)), x * x * x * (x * (x * 6 - 15) + 10));
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let R, gl, cam, scene, host, api, model = null, mapName = '', raf = 0, on = false, W = 1, H = 1, K = 0, D = 0;
let hooked = false, t = 0, goal = 0, last = 0, onFlat = null, dirty = true, hold = false, waiting = false, turn = 0;
let plan = null, over = null, planOf = null, overSig = null;      // 两张画布贴图,和上面现在画着什么
const view = { az: 0, tilt: TILT, zoom: 1, x: 0, z: 0 };      // 用户转到哪了
const tokens = new Map(), vols = new Map();
const BLANK = new T.DataTexture(new Uint8Array(4), 1, 1); BLANK.needsUpdate = true;
const U = { t: { value: 0 }, mixv: { value: 0 }, k: { value: 1 }, plan: { value: BLANK }, over: { value: BLANK }, light: { value: BLANK } };

// 每个点按离中心的远近先后长起来
const RISE = 'float rise(vec2 p,float t){float d=length(p-512.)/724.;float x=clamp(t*1.55-d*.55,0.,1.);return x*x*x*(x*(x*6.-15.)+10.);}';
const rise = (x, z) => ease(t * 1.55 - Math.hypot(x, z) / 724 * .55);

function makeCanvasTex(n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const x = new T.CanvasTexture(c); x.colorSpace = T.NoColorSpace; x.flipY = false; x.premultiplyAlpha = true;
  x.anisotropy = 8; x.generateMipmaps = true; x.minFilter = T.LinearMipmapLinearFilter;
  return x;
}

export function supported() {                           // 试得出来就留着给渲染器用,不另开第二块
  try { gl = window.WebGL2RenderingContext && document.createElement('canvas').getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch { gl = null; }
  return !!gl;
}

function boot() {
  if (!gl && !supported()) throw new Error('no-webgl');
  R = new T.WebGLRenderer({ canvas: gl.canvas, context: gl });
  R.outputColorSpace = T.LinearSRGBColorSpace;    // 颜色全程按屏幕值算,平面图过来才一点不变色
  R.domElement.id = 'sandCanvas';
  R.domElement.setAttribute('aria-label', '立体沙盘');
  host.insertBefore(R.domElement, host.querySelector('#floatingControls'));
  R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); drop('显卡刚重置过，先回到平面图，再点一次就能立起来'); });
  cam = new T.PerspectiveCamera(FOV, 1, 10, 9000);
  scene = new T.Scene();
  // 着色器趁数据还在路上先编,而且常驻一份:以后换图、放第一颗烟都不用停下来再编
  const keep = new T.Group(), m = (o, tex) => new T.MeshBasicMaterial({ transparent: true, map: tex ? new T.Texture() : null, ...o });
  for (const x of [MAP, TABLE, EDGE, m({ depthTest: false, premultipliedAlpha: true }, 1), m({ depthWrite: false }), volMat('#fff', true), volMat('#fff', false)]) keep.add(new T.Mesh(DISC, x));
  R.compile(keep, cam);
  controls(R.domElement);
  if (!hooked) {
    hooked = true;
    api.canvas.on('after:render', () => { dirty = true; wake(); });
    new ResizeObserver(() => { if (on) { size(); draw(); wake(); } }).observe(host);
  }
}

// 立刻收摊(显卡重置、出错):平面图照常用;下次点会从头再起
function drop(msg) {
  t = goal = 0; turn++; hold = waiting = false;
  clearScene();
  if (R) { R.domElement.remove(); R.dispose(); R = gl = null; K = 0; }
  for (const x of [plan, over, BLANK]) if (x) x.dispose();
  plan = over = planOf = overSig = null; U.plan.value = U.over.value = BLANK;
  flat();
  api.changed(false, msg);
}

function clearScene() {
  for (const m of [tokens, vols]) { m.forEach(o => freeObj(o)); m.clear(); }
  if (model) { scene.remove(model.mesh, model.table); for (const o of [model.mesh, model.lines, model.table]) o.geometry.dispose(); U.light.value.dispose(); U.light.value = BLANK; model = null; }
  mapName = '';
}
function freeObj(o) {
  o.traverse(c => { if (c.material) { if (c.material.map) c.material.map.dispose(); c.material.dispose(); } if (c.geometry && c.geometry !== DISC && c.geometry !== RING && c.geometry !== DOME) c.geometry.dispose(); });
  scene.remove(o);
}

// ================= 地图 =================
// 三种材质只有一份,换图只换几何和光照
const MAP = new T.ShaderMaterial({
  uniforms: U, side: T.DoubleSide,
  vertexShader: `attribute vec3 tint,up;uniform float t;varying vec3 vT,vU,vN;varying vec2 vP;${RISE}
    void main(){vT=tint;vU=up;vN=normal;vP=(position.xz+512.)/1024.;vec3 p=position;p.y*=rise(position.xz+512.,t);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader: `uniform sampler2D plan,over,light;uniform float mixv;varying vec3 vT,vU,vN;varying vec2 vP;
    void main(){float l;
      if(vU.x<.5){l=texture2D(light,vec2(vP.x,(vP.y+1.-vU.z)*.5)).r;l=mix(.4,1.16,l);l*=.82+.18*vN.y;}
      else{vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;n.xz=abs(n.xz);l=mix(.44,1.02,n.z*.75+n.x*.2)*mix(.6,1.,smoothstep(0.,1.,vU.y));}
      vec3 c=mix(texture2D(plan,vP).rgb,vT*l,mixv);
      vec4 o=texture2D(over,vP)*(vU.x<.5?1.:.35);
      gl_FragColor=vec4(c*(1.-o.a)+o.rgb,1.);}`,
});
const TABLE = new T.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 vP;void main(){vP=(position.xz+512.)/1024.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position-vec3(0.,.6,0.),1.);}',
  fragmentShader: `uniform sampler2D plan,over,light;uniform float mixv;varying vec2 vP;
    void main(){vec3 c=texture2D(plan,vP).rgb;float e=smoothstep(0.,.05,min(min(vP.x,1.-vP.x),min(vP.y,1.-vP.y)));float s=(1.-texture2D(light,vec2(vP.x,vP.y*.5)).r)*.85*e;
      float a=mix(1.,s,smoothstep(0.,.45,mixv));vec3 k=c*(1.-mixv);vec4 o=texture2D(over,vP);gl_FragColor=vec4(mix(k,vec3(0.),mixv)*(1.-o.a)+o.rgb,max(a,o.a));gl_FragColor.rgb/=max(gl_FragColor.a,.001);}`,
});
const EDGE = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,     // 墙顶、箱顶的边:一道细亮边
  vertexShader: `uniform float t;${RISE}void main(){vec3 p=position;p.y=p.y*rise(position.xz+512.,t)+.25;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader: 'uniform float mixv;void main(){gl_FragColor=vec4(.86,.89,.96,.5*mixv);}' });

// 能走的地方亮、房子的实心部分暗:一眼看见路,棋子和线也压得住
const TINT = { floor: [.6, .61, .635], box: [.83, .84, .86], rail: [.8, .81, .83], wall: [.285, .295, .32], site: [.68, .665, .47] }, SIDE = [.6, .61, .64];
function buildModel(d) {
  const pos = [], nor = [], col = [], up = [];       // up:x = 0 顶面 / 1 竖面,y = 竖面从脚到顶的位置,z = 1 要贴平面图上的线
  const V = i => [d.v[i * 2] / 10 - 512, d.v[i * 2 + 1] / 10 - 512], k = TALL / d.s;
  const edges = new Map(), faces = [], rim = [];
  const put = (x, y, z, n, c, a) => { pos.push(x, y, z); nor.push(...n); col.push(...c); up.push(...a); };
  for (const f of d.f) {
    const flat = f.r.flat(), h = new Map(flat.map((v, i) => [v, (Array.isArray(f.z) ? f.z[i] : f.z) * k]));
    const c = f.k === 'floor' && f.site ? TINT.site : TINT[f.k], top = f.k === 'wall' ? 0 : 1;
    const rings = f.r.map(r => r.map(i => new T.Vector2(...V(i))));
    const pts = rings.flat();
    for (const [a, b, e] of T.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) {
      const A = [pts[a].x, h.get(flat[a]), pts[a].y], B = [pts[b].x, h.get(flat[b]), pts[b].y], C = [pts[e].x, h.get(flat[e]), pts[e].y];
      let n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
      const s = Math.hypot(...n) || 1; let tri = [A, B, C];
      if (n[1] < 0) { tri = [A, C, B]; n = n.map(x => -x); }
      for (const p of tri) put(...p, n.map(x => x / s), c, [0, 1, top]);
    }
    for (const r of f.r) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], key = a < b ? a + '_' + b : b + '_' + a;
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({ a: Math.min(a, b), b: Math.max(a, b), ha: h.get(Math.min(a, b)), hb: h.get(Math.max(a, b)), c: f.k === 'wall' ? SIDE : c, top: f.k });
    });
    const xs = rings[0].map(p => p.x), ys = rings[0].map(p => p.y);
    faces.push({ rings, hs: f.r.map(r => r.map(i => h.get(i))), k: f.k, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  for (const [, e] of edges) {                          // 共用的边上两面不一样高,补一块竖面;只有一面的是模型外沿,补到桌面
    let [p, q] = e.length > 1 ? e : [e[0], { a: e[0].a, b: e[0].b, ha: 0, hb: 0, c: e[0].c }];
    if (p.ha + p.hb < q.ha + q.hb) [p, q] = [q, p];
    if (Math.abs(p.ha - q.ha) + Math.abs(p.hb - q.hb) < .05) continue;
    const [ax, az] = V(p.a), [bx, bz] = V(p.b), l = Math.hypot(bx - ax, bz - az) || 1, n = [(bz - az) / l, 0, -(bx - ax) / l], c = p.c;
    if (p.top !== 'floor') rim.push(ax, p.ha, az, bx, p.hb, bz);
    const quad = [[ax, q.ha, az, 0], [bx, q.hb, bz, 0], [bx, p.hb, bz, 1], [ax, q.ha, az, 0], [bx, p.hb, bz, 1], [ax, p.ha, az, 1]];
    for (const [x, y, z, g] of quad) put(x, y, z, n, c, [1, g, 0]);
  }
  const g = new T.BufferGeometry();
  for (const [name, arr] of [['position', pos], ['normal', nor], ['tint', col], ['up', up]]) g.setAttribute(name, new T.Float32BufferAttribute(arr, 3));
  g.boundingSphere = new T.Sphere(new T.Vector3(), 900);
  const mesh = new T.Mesh(g, MAP), table = new T.Mesh(new T.PlaneGeometry(1024, 1024).rotateX(-Math.PI / 2), TABLE);
  table.renderOrder = -1;
  const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(rim, 3)); rg.boundingSphere = g.boundingSphere;
  const lines = new T.LineSegments(rg, EDGE); lines.renderOrder = 1; mesh.add(lines);
  const bx = [1e9, 1e9, -1e9, -1e9]; faces.forEach(f => { bx[0] = Math.min(bx[0], f.box[0]); bx[1] = Math.min(bx[1], f.box[1]); bx[2] = Math.max(bx[2], f.box[2]); bx[3] = Math.max(bx[3], f.box[3]); });
  return { mesh, table, lines, faces, roof: d.wall * k, cx: (bx[0] + bx[2]) / 2, cz: (bx[1] + bx[3]) / 2, w: bx[2] - bx[0], d: bx[3] - bx[1] };
}
// 某个点脚下的地面多高(墙里按 0 算,棋子放在墙上时照样看得见)
const ground = (x, z) => height(model, x, z) * rise(x, z);
function height(m, x, z) {
  for (const f of m.faces) {
    const b = f.box;
    if (f.k === 'wall' || x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
    let inside = false, best = 0, w = 0;
    f.rings.forEach((r, ri) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i].y > z) !== (r[j].y > z) && x < (r[j].x - r[i].x) * (z - r[i].y) / (r[j].y - r[i].y) + r[i].x) inside = !inside;
      const q = 1 / (1 + (r[i].x - x) ** 2 + (r[i].y - z) ** 2); best += f.hs[ri][i] * q; w += q;
    } });
    if (inside) return best / w;
  }
  return 0;
}

// ================= 从平面画板读 =================
function board() {                                     // 画板坐标 → 俯视图像素
  const c = api.canvas, bg = c.backgroundImage;
  return { c, bg, s: bg ? 1 / bg.scaleX * (1024 / bg.width) : 1024 / c.getWidth(), o: c.getWidth() / 2 };
}
// 贴地的那些东西现在长什么样:一样就不重画。整张 2048 的画布往显卡里传,是以前每一下最慢的一段
const ids = new WeakMap(); let lastId = 0;
const look = o => { if (!ids.has(o)) ids.set(o, ++lastId); return [ids.get(o), o.left, o.top, o.width, o.height, o.scaleX, o.scaleY, o.angle, o.flipX, o.flipY, o.opacity, o.visible, o.fill, o.stroke, o.strokeWidth, o.radius, ...(o._objects || []).map(look)].join(); };
function paintBoard() {                                // 地图一张、贴地的线条一张,都由 fabric 自己画,和平面图是同一套笔触
  const { c, bg, s, o } = board();
  const draw = (tex, fn) => { const cv = tex.image, x = cv.getContext('2d'), k = cv.width / 1024 * s; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.setTransform(k, 0, 0, k, cv.width / 2 - o * k, cv.width / 2 - o * k); fn(x); tex.needsUpdate = true; };
  if (bg && bg !== planOf) {                           // 俯视图本来就是 1024 的,画大了也不会更清楚
    planOf = bg; plan ||= makeCanvasTex(1024); U.plan.value = plan;
    draw(plan, x => { x.fillStyle = c.backgroundColor || '#0a0e14'; x.fillRect(-1e4, -1e4, 2e4, 2e4); bg.render(x); });
  }
  const list = c.getObjects().filter(ob => { const ty = ob.data && ob.data.type; return ob.visible !== false && !TOKENS.has(ty) && !HIDE.has(ty); }), sig = s + list.map(look).join('|');
  if (sig === overSig) return;
  overSig = sig;
  if (!list.length) { U.over.value = BLANK; return; }
  over ||= makeCanvasTex(W < 600 ? 1536 : 2048); U.over.value = over;
  draw(over, x => list.forEach(ob => {
    if (!(ob.data && ob.data.type === 'ability') || !ob._objects) return ob.render(x);
    const icon = ob._objects[ob._objects.length - 1], v = icon.visible; icon.visible = false; ob.dirty = true; ob.render(x); icon.visible = v; ob.dirty = true;   // 图标另外立着
  }));
}

const V3 = new T.Vector3(), DISC = new T.PlaneGeometry(1, 1), RING = new T.RingGeometry(.8, 1, 48).rotateX(-Math.PI / 2), DOME = new T.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
const keyOf = (o, i) => (o.data && o.data.uid) || (o.data && o.data.type === 'callout' ? `c${o.text}|${Math.round(o.left)}|${Math.round(o.top)}` : 'i' + i);
const sig = o => [o.scaleX, o.scaleY, o.angle, o.text, o.fill, o.data && o.data.num, o.flipX, o._objects && o._objects.length].join();
// 把一颗棋子的中心画在 (cx,cy) 上,放大 k 倍。lens 是借来报放大倍数的空画板:fabric 照它重画自己的缓存,拍出来才清楚(原来每颗新建再销毁一块,慢好几倍)
let lens = null;
function print(x, o, k, cx, cy) {
  lens ||= new fabric.StaticCanvas(null, { enableRetinaScaling: false, renderOnAddRemove: false, skipOffscreen: false });
  const own = o.canvas, op = o.opacity, c = o.getCenterPoint(); lens.setZoom(k); o.set('canvas', lens); o.opacity = 1;
  x.setTransform(k, 0, 0, k, cx - c.x * k, cy - c.y * k); o.render(x);
  o.opacity = op; o.set('canvas', own);
}
function face(c) { const x = new T.CanvasTexture(c); x.colorSpace = T.NoColorSpace; x.premultiplyAlpha = true; x.anisotropy = 4; return x; }
function snap(o) {                                     // 棋子的牌面:直接用平面图上那颗的样子
  const b = o.getBoundingRect(true, true), k = 192 / Math.max(24, o.getScaledWidth(), o.getScaledHeight()) + 1;
  let c = document.createElement('canvas'); c.width = Math.ceil(b.width) * k; c.height = Math.ceil(b.height) * k;
  if (o.shadow) { const op = o.opacity; o.opacity = 1; c = o.toCanvasElement({ multiplier: k }); o.opacity = op; } else print(c.getContext('2d'), o, k, c.width / 2, c.height / 2);
  return { x: face(c), w: c.width / k, h: c.height / k };
}
function snapNames(list) {                             // 报点名全画在同一张上:二十几张小贴图并成一张,只传一次
  const k = 5, box = list.map(o => { const b = o.getBoundingRect(true, true); return [Math.min(1024, Math.ceil(b.width) * k), Math.ceil(b.height) * k]; }), c = document.createElement('canvas');
  let x = 0, y = 0, row = 0; const at = box.map(([w, h]) => { if (x + w > 1024) { x = 0; y += row + 4; row = 0; } const p = [x, y]; x += w + 4; row = Math.max(row, h); return p; });
  c.width = 1024; c.height = y + row; const g = c.getContext('2d'), all = face(c);
  return list.map((o, i) => { const [w, h] = box[i], [l, u] = at[i], m = all.clone(); print(g, o, k, l + w / 2, u + h / 2); m.repeat.set(w / 1024, h / c.height); m.offset.set(l / 1024, 1 - (u + h) / c.height); return { x: m, w: w / k, h: h / k }; });
}
function tokenMesh(o, tint, { x, w, h } = snap(o)) {
  const g = new T.Group(), { s } = board();
  const card = new T.Mesh(DISC, new T.MeshBasicMaterial({ map: x, transparent: true, depthTest: false, premultipliedAlpha: true }));
  g.w = w * s; g.h = h * s; card.renderOrder = 20; g.add(card); g.card = card; g.half = h * s / 2;
  if (tint) { const r = new T.Mesh(RING, new T.MeshBasicMaterial({ color: new T.Color().setStyle(tint, T.LinearSRGBColorSpace), transparent: true, depthWrite: false })); r.renderOrder = 5; g.add(r); g.ring = r; }
  scene.add(g); return g;
}
function volMat(color, dome) {
  return new T.ShaderMaterial({ uniforms: { c: { value: new T.Color().setStyle(color, T.LinearSRGBColorSpace) }, a: { value: 1 } }, transparent: true, depthWrite: dome, side: dome ? T.FrontSide : T.DoubleSide,
    vertexShader: 'varying vec3 vN,vV;varying float y;void main(){y=position.y;vec4 p=modelViewMatrix*vec4(position,1.);vV=-p.xyz;vN=mat3(modelViewMatrix)*normal;gl_Position=projectionMatrix*p;}',
    fragmentShader: dome
      ? 'uniform vec3 c;uniform float a;varying vec3 vN,vV;varying float y;void main(){float f=abs(dot(normalize(vN),normalize(vV)));gl_FragColor=vec4(mix(c,vec3(.93),.45)*mix(.62,1.05,y),a*mix(.5,.9,f));}'
      : 'uniform vec3 c;uniform float a;varying vec3 vN,vV;varying float y;void main(){gl_FragColor=vec4(c,a*(.72*pow(1.-y,1.4)+.08));}' });
}
function fence(p, closed) {                            // 一圈(或一条)立着的光墙,底到顶变淡
  const v = [], n = p.length, e = closed ? n : n - 1;
  for (let i = 0; i < e; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % n]; v.push(a, 0, b, c, 0, d, c, 1, d, a, 0, b, c, 1, d, a, 1, b); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
}
function abilityVols(o) {
  const kind = api.kindOf(o.data.abilityName), out = [];
  o._objects.slice(0, -1).forEach(ch => {
    const color = ch.stroke || '#fff', w = ch.width / 2, h = ch.height / 2; let geo, tall, dome = false;
    if (ch.type === 'circle') { dome = kind === 'smoke' && ch.radius > 10; const r = ch.radius; geo = dome ? DOME : fence(Array.from({ length: 48 }, (_, i) => [Math.cos(i / 24 * Math.PI) * r, Math.sin(i / 24 * Math.PI) * r]), true); tall = dome ? r * 1.05 : kind === 'molly' ? 9 : 14; ch._sr = r; }
    else if (ch.type === 'triangle') { geo = fence([[-w, h], [0, -h], [w, h]], true); tall = 16; }
    else if (ch.type === 'rect') { geo = fence([[-w, 0], [w, 0]], false); tall = 46; }
    else if (ch.type === 'polyline') { geo = fence(ch.points.map(p => [p.x - ch.pathOffset.x, p.y - ch.pathOffset.y]), false); tall = ch.strokeWidth > 5 ? 40 : 16; }
    else return;
    const m = new T.Mesh(geo, volMat(color, dome)); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 10; m.ch = ch; m.tall = tall; m.dome = dome; out.push(m);
  });
  const g = new T.Group(); out.forEach(m => g.add(m)); g.vols = out; g.sig = g.obj = o; scene.add(g); return g;
}

function sync() {                                      // 返回 true = 还有东西没停稳,下一帧接着画
  const { c, s, o: mid } = board(), seen = new Set(), labels = [], objs = c.getObjects();
  const stand = Math.sin(pose.tilt), at = (x, y) => [(x - mid) * s, (y - mid) * s];
  const fresh = objs.map((o, i) => [o, keyOf(o, i)]).filter(([o, key]) => o.data && o.data.type === 'callout' && o.visible !== false && !(tokens.has(key) && tokens.get(key).mark === sig(o) + s));
  if (fresh.length) snapNames(fresh.map(f => f[0])).forEach((pic, i) => { const [o, key] = fresh[i], tk = tokenMesh(o, null, pic); if (tokens.has(key)) freeObj(tokens.get(key)); tk.mark = sig(o) + s; tokens.set(key, tk); });
  objs.forEach((o, i) => {
    const ty = o.data && o.data.type; if (o.visible === false || !(TOKENS.has(ty) || (ty === 'ability' && o._objects))) return;
    const key = keyOf(o, i); seen.add(key);
    const ctr = o.getCenterPoint(), [x, z] = at(ctr.x, ctr.y), y = ground(x, z), op = o.opacity == null ? 1 : o.opacity;
    let tk = tokens.get(key);
    const src = ty === 'ability' ? o._objects[o._objects.length - 1] : o, mark = sig(o) + s;
    if (!tk || tk.mark !== mark) {
      if (tk) freeObj(tk);
      if (ty === 'ability') {                         // 图标在组里:照它在画板上的大小单独拍一张
        const g = o.group; src.group = null; const l = src.left, tp = src.top, sx = src.scaleX, sy = src.scaleY; src.scaleX *= o.scaleX; src.scaleY *= o.scaleY;
        tk = tokenMesh(src); src.scaleX = sx; src.scaleY = sy; src.left = l; src.top = tp; src.group = o; o.group = g;
      } else tk = tokenMesh(o, ty === 'agent' && o._objects ? o._objects[1].stroke : null);
      tk.mark = mark; tokens.set(key, tk);
    }
    const fat = 1 + (.86 / view.zoom ** .7 - 1) * ease(t);                         // 放大看的时候牌子不跟着一起变大,免得把图挡住
    tk.position.set(x, y, z); tk.card.scale.set(tk.w * fat, tk.h * fat, 1); if (tk.ring) tk.ring.scale.setScalar(tk.half * .55 * fat);
    tk.card.position.set(0, tk.half * stand * 1.12 * fat, 0); tk.card.quaternion.copy(cam.quaternion);
    if (ty === 'ability') tk.card.quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -(o.angle || 0) * Math.PI / 180 * (1 - stand)));
    tk.card.material.opacity = op; tk.card.renderOrder = 20 + (z * Math.cos(view.az) + x * Math.sin(view.az)) / 4096;
    if (ty === 'callout') { const big = 1 + (1.45 / view.zoom ** .8 - 1) * ease(t); tk.card.scale.set(tk.w * big, tk.h * big, 1); tk.card.renderOrder = 15; tk.th = tk.h * big; tk.tw = tk.w * big; labels.push(tk); }
    if (tk.ring) { tk.ring.position.y = .7; tk.ring.material.opacity = op * U.mixv.value; tk.ring.visible = t > .02; }
    if (ty !== 'ability') return;
    let v = vols.get(key);
    if (!v || v.obj !== o) { if (v) freeObj(v); v = abilityVols(o); vols.set(key, v); }
    const up = rise(x, z);
    v.visible = up > .01;
    v.vols.forEach(m => {
      const a = m.ch.calcTransformMatrix(), r = m.dome ? m.ch._sr : 1, grow = m.dome ? .55 + .45 * op : 1, q = s * r * grow, [px, pz] = at(a[4], a[5]);
      m.matrix.set(a[0] * q, 0, a[2] * q, px, 0, m.tall * Math.hypot(a[0], a[1]) * s * grow * up, 0, y + .5, a[1] * q, 0, a[3] * q, pz, 0, 0, 0, 1);
      m.material.uniforms.a.value = op * up;
    });
  });
  // 报点名:浮在墙顶上方;近处的先占位,后面的撞上了就往上让
  const e = ease(t), got = [], small = W < 600; let moving = false; labels.map(k => [k, V3.copy(k.position).applyMatrix4(cam.matrixWorldInverse).z]).sort((a, b) => b[1] - a[1]).forEach(([k, d]) => {
    const lift = model.roof * rise(k.position.x, k.position.z) + k.th * .6 * stand - k.position.y * e;
    V3.set(k.position.x, model.roof + k.th * .6, k.position.z).applyMatrix4(cam.matrixWorldInverse);
    const x = V3.x / -V3.z, w = k.tw * .52 / -V3.z, h = k.th * .8 / -V3.z; let y = V3.y / -V3.z, n = 0;
    while (n < (small ? 1 : 4) && got.some(r => Math.abs(r[0] - x) < r[2] + w && Math.abs(r[1] - y) < h)) { y += h; n++; }
    if (small && got.some(r => Math.abs(r[0] - x) < r[2] + w && Math.abs(r[1] - y) < h)) { k.card.material.opacity *= 1 - e; k.card.position.set(0, lift, 0); return; }   // 手机上挤不下的先不写,转过去或放大就出来
    const to = n * k.th * .8; got.push([x, y, w]); k.off = k.off == null || Math.abs(to - k.off) < .1 ? to : k.off + (to - k.off) * .2; if (k.off !== to) moving = true;
    k.card.position.set(0, lift + k.off * e, 0);
  });
  for (const m of [tokens, vols]) m.forEach((o, k) => { if (!seen.has(k)) { freeObj(o); m.delete(k); } });
  return moving;
}

// ================= 镜头 =================
const pose = { tilt: 0, az: 0, zoom: 1, x: 0, z: 0 };
function size() {                                      // 版面大小、屏幕倍数变了才重新分一块画面
  D = devicePixelRatio; const w = host.clientWidth, h = host.clientHeight, k = Math.min(D || 1, 2, Math.sqrt(MAX_PX / (w * h)));
  if (w === W && h === H && k === K) return;
  W = w; H = h; K = k; R.setPixelRatio(k); R.setSize(w, h);
}
function aim() {
  const e = ease(t), { c, s } = board(), tan = Math.tan(FOV * Math.PI / 360);
  let flat = 0, ox = 0, oz = 0;
  if (e < 1) {                                         // 平面图那块正方形在版面里的位置和大小 → 正上方时镜头要多高、偏多少。立稳了就用不着,不去量
    const b = c.lowerCanvasEl.getBoundingClientRect(), h = host.getBoundingClientRect(), per = c.getWidth() * s / b.width;        // per:屏幕 1px = 模型几个单位
    flat = H * per / 2 / tan; ox = (h.left + W / 2 - (b.left + b.width / 2)) * per; oz = (h.top + H / 2 - (b.top + b.height / 2)) * per;
  }
  const fit = Math.max(model.w * 1.1 / (W / H), model.d * .86) / 2 / tan, turn = Math.atan2(Math.sin(view.az), Math.cos(view.az));
  pose.tilt = view.tilt * e; pose.az = turn * e;
  const dist = flat + (fit / view.zoom - flat) * e, tx = ox + (model.cx + view.x - ox) * e, tz = oz + (model.cz + model.d * .03 + view.z - oz) * e;
  const ct = Math.cos(pose.tilt), st = Math.sin(pose.tilt);
  cam.aspect = W / H; cam.near = dist / 20; cam.far = dist * 4; cam.updateProjectionMatrix();
  cam.position.set(tx + dist * st * Math.sin(pose.az), dist * ct, tz + dist * st * Math.cos(pose.az));
  cam.up.set(-Math.sin(pose.az), 0, -Math.cos(pose.az));
  cam.lookAt(tx, 0, tz); cam.updateMatrixWorld();
}

// 有东西在动才一帧接一帧地画:升降、播放、报点名在让位。都停了就不画,等下一次拖、换回合、改版面来叫
function wake() { if (on && !raf && !hold) { last = 0; raf = requestAnimationFrame(frame); } }
function frame(now) {
  raf = 0; if (hold) return; if (devicePixelRatio !== D) size();      // 拖到另一块屏幕上;版面变大小有 ResizeObserver 管,别每帧去量
  const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60, play = t === 1 && goal === 1 && api.playing() && !still(); last = now;
  if (t !== goal && !waiting) t = still() ? goal : goal > t ? Math.min(1, t + dt / 1.7) : Math.max(0, t - dt / 1.2);
  if (play && !drag.size) follow(dt);
  const moving = draw();
  if (t === 0 && goal === 0) return flat();
  if (moving || play || t !== goal && !waiting) raf ||= requestAnimationFrame(frame);
}
function draw() {
  U.t.value = t; U.mixv.value = ease(t * 1.3 - .08);
  if (dirty) { dirty = false; paintBoard(); }
  aim(); const moving = sync(); R.render(scene, cam); return moving;
}
function follow(dt) {                                  // 播放时慢慢转,朝人堆挪一点
  let x = 0, z = 0, n = 0; tokens.forEach(k => { if (k.ring) { x += k.position.x; z += k.position.z; n++; } });
  const q = 1 - Math.exp(-dt * .8); view.az += dt * .05;
  if (n) { view.x += ((x / n - model.cx) * .45 - view.x) * q; view.z += ((z / n - model.cz) * .45 - view.z) * q; }
}
function flat() {
  cancelAnimationFrame(raf); raf = 0; on = false; host.classList.remove('sand-on'); document.body.classList.remove('sand-on');
  if (onFlat) { onFlat(); onFlat = null; }
}

// 拖 = 转,滚轮 / 两指 = 放大,右键拖或两指一起拖 = 平移,双击 = 回到开头那个角度
const drag = new Map();
function controls(el) {
  const pan = (dx, dy) => { const k = 1.3 / view.zoom, c = Math.cos(view.az), s = Math.sin(view.az); const lim = v => Math.max(-460, Math.min(460, v)); view.x = lim(view.x - (dx * c + dy * s) * k); view.z = lim(view.z - (dy * c - dx * s) * k); };
  const zoom = k => { view.zoom = Math.max(.6, Math.min(5, view.zoom * k)); };
  el.addEventListener('pointerdown', e => { drag.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    const p = drag.get(e.pointerId); if (!p || goal !== 1) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (drag.size === 2) { const o = [...drag].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (a > 10) zoom(b / a); pan(dx / 2, dy / 2); }
    else if (e.buttons & 2 || e.shiftKey) pan(dx, dy);
    else { view.az -= dx * .006; view.tilt = Math.max(0, Math.min(1.32, view.tilt - dy * .005)); }
    p[0] = e.clientX; p[1] = e.clientY; wake();
  });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, e => drag.delete(e.pointerId));
  el.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015)); wake(); }, { passive: false });
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('dblclick', () => { home(); wake(); });
}
function home() { Object.assign(view, { az: 0, tilt: TILT, zoom: 1, x: 0, z: 0 }); }

// ================= 对外 =================
export async function open(a) {
  api = a; host = a.host;
  if (!R) boot();
  while (mapName !== a.mapName()) await setMap(a.mapName());       // 等的时候人又换了图,就接着取新的那张
  if (!on) { home(); t = 0; }
  goal = 1; dirty = true; onFlat = null;
  if (!on) { on = true; size(); draw(); host.classList.add('sand-on'); document.body.classList.add('sand-on'); }
  wake();
}
export function close() { goal = 0; wake(); return new Promise(r => { if (!on) return r(); onFlat = r; }); }
export const isOn = () => on && goal === 1;
// 装着旧版(v218 及以前)的人,离线缓存里没有这个文件,点沙盘时拿到的是新的,而旧页面不会给 data:自己去取
const grab = name => { const get = x => fetch(`./assets/sand/${name.replace(/[^\w]/g, '_')}.${x}`).then(r => { if (!r.ok) throw new Error('no-map'); return r; }); return Promise.all([get('json').then(r => r.json()), get('webp').then(r => r.blob()).then(b => createImageBitmap(b))]); };
export async function setMap(name) {
  const my = ++turn; dirty = true; hold = waiting = false;
  if (name === mapName) return wake();
  hold = on;                                           // 数据多半已经在手边了:先不画,免得拿旧模型配新报点白画一帧
  // 网慢:先把新图的平面图铺上(和平面画板一个样),数据到了再从平面立起来
  const late = on && setTimeout(() => { if (my !== turn) return; hold = false; waiting = true; t = 0; clearScene(); stand({ s: 1, wall: 0, v: [], f: [] }); wake(); }, 250);
  let got; try { got = await (api.data || grab)(name); } finally { clearTimeout(late); if (my === turn) hold = waiting = false; }
  if (my !== turn) return;                             // 又换了别的图,这张晚到了
  const [d, l] = got, x = new T.Texture(l);
  x.colorSpace = T.NoColorSpace; x.flipY = false; x.needsUpdate = true; x.onUpdate = () => { x.onUpdate = null; l.close(); };      // 传进显卡就把解好的那份放掉
  clearScene(); U.light.value = x; stand(d); mapName = name; wake();
}
function stand(d) { model = buildModel(d); scene.add(model.table, model.mesh); }
export { T, U, buildModel, ease, height, volMat, DOME };                             // 主页那座活的沙盘也用这一套(github-pages/home/home.js)
export const canvasEl = () => R && R.domElement;
export function shot(w = 2560, clear) {                       // 当前角度的高清图;底色用画板的深色
  draw(); R.setPixelRatio(Math.min(4, w / W)); R.setSize(W, H, false); scene.background = clear ? null : new T.Color().setStyle('#0b0d11', T.LinearSRGBColorSpace); R.render(scene, cam);
  const url = R.domElement.toDataURL('image/png'); scene.background = null; R.setPixelRatio(K); R.setSize(W, H, false); draw(); return url;
}
// 自检用:某个棋子现在画在屏幕哪儿(相对版面左上角的 px)、内存里有几块几何和贴图、画到第几帧;改 view 会自己重画
export const probe = {
  at: uid => { const k = tokens.get(uid); if (!k) return null; const v = k.card.getWorldPosition(new T.Vector3()).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; },
  mem: () => ({ ...R.info.memory, programs: R.info.programs.length, calls: R.info.render.calls, tri: R.info.render.triangles }), t: () => t, freeze: v => { t = goal = v; draw(); }, gl: () => R.getContext(),
  view: new Proxy(view, { set(o, k, v) { o[k] = v; wake(); return true; } }), map: () => mapName, frames: () => R.info.render.frame,
};
