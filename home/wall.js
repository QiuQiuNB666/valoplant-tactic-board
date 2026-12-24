// 18 张图的墙:滚到哪儿,哪几座沙盘就从一块平的地图一座座立起来,然后一直慢慢转,指到的那座凑近。
// 一张画布盖住整面墙(字在画布上面),只画看得见的那几格;墙不在屏幕里就停。起不来或显卡重置:画布拿掉,换回 18 张静图。
export function wall(S, el, dress, flop) {
  const { T, U } = S, FOV = 26, touch = matchMedia('(hover: none)').matches, ease = S.ease;
  const dot = (...c) => { const x = new T.DataTexture(new Uint8Array(c), 1, 1); x.needsUpdate = true; return x; }, flat = dot(58, 60, 74, 255), none = dot(0, 0, 0, 0);
  const cells = [...el.querySelectorAll('a')].map(a => ({ a, name: a.dataset.map, t: 0, hot: 0, wait: 0 }));
  let R, scene, cam, raf = 0, seen = false, last = 0, spin = 0, over = null;
  const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  // 从中心到最远那个角多远:沙盘一直在转,按它定远近,长条的图(小镇、商街)转到横着时两头才不会顶出格子
  const far = m => { const p = m.mesh.geometry.attributes.position.array; let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i] - m.cx, p[i + 2] - m.cz)); return r; };

  async function load(c) {
    if (c.asked) return; c.asked = true;
    try {
      const p = `board/assets/sand/${c.name}`, [d, l] = await Promise.all([fetch(p + '.json').then(r => { if (!r.ok) throw new Error(c.name); return r.json(); }), image(p + '.webp')]);
      const s = document.createElement('canvas'); s.width = 512; s.height = 1024; s.getContext('2d').drawImage(l, 0, 0, 512, 1024);       // 格子小,光照图用一半大的就够,18 张不占地方
      const light = new T.Texture(s); light.format = T.RedFormat; light.colorSpace = T.NoColorSpace; light.flipY = false; light.anisotropy = 4; light.needsUpdate = true;
      c.light = light; c.m = S.buildModel(d); c.lamps = dress(c.m, c.name); c.r = far(c.m); c.m.table.visible = c.m.mesh.visible = false; scene.add(c.m.table, c.m.mesh); run();
      const w = c.a.offsetWidth; c.wait = (Math.round(c.a.offsetLeft / w) + Math.round(c.a.parentNode.offsetLeft / w) + Math.round(c.a.parentNode.offsetTop / c.a.offsetHeight) % 4) * .09;       // 斜着一排排起
    } catch { c.a.classList.add('flat'); }                                       // 这一格没下来:用静图
  }
  function frame(now) {
    raf = seen ? requestAnimationFrame(frame) : 0; const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; spin += dt * .11;
    const W = el.clientWidth, H = el.clientHeight, k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(6e6 / W / H)), cv = R.domElement, box = el.getBoundingClientRect(), keep = Object.values(U).map(u => [u, u.value]);
    if (cv.width !== Math.floor(W * k) || cv.height !== Math.floor(H * k)) { R.setPixelRatio(k); R.setSize(W, H, false); }
    const rects = cells.map(c => c.a.getBoundingClientRect()), mid = innerHeight / 2;
    if (touch) over = cells[rects.reduce((b, r, i) => Math.hypot(r.top + r.height / 2 - mid, (r.left + r.width / 2 - W / 2) * .2) < Math.hypot(rects[b].top + rects[b].height / 2 - mid, (rects[b].left + rects[b].width / 2 - W / 2) * .2) ? i : b, 0)];
    U.plan.value = flat; U.over.value = none;
    cells.forEach((c, i) => {
      const b = rects[i], w = b.width, h = b.height, m = c.m; if (!m || b.bottom < -60 || b.top > innerHeight + 60) return;
      if ((c.wait -= dt) <= 0) c.t = Math.min(1, c.t + dt / 1.5); c.hot += ((c === over) - c.hot) * (1 - Math.exp(-dt * 6));
      const az = -.5 + spin + c.hot * .35, tilt = .74 - c.hot * .1, tan = Math.tan(FOV * Math.PI / 360), dist = c.r * Math.max(h / w * 1.08, .95) / tan * (1 - c.hot * .06), n = dist * Math.sin(tilt);
      cam.aspect = w / h; cam.near = dist / 20; cam.far = dist * 4; cam.setViewOffset(w, h, 0, h * (h < w * 1.15 ? .1 : .05), w, h);
      cam.position.set(m.cx + n * Math.sin(az), dist * Math.cos(tilt), m.cz + n * Math.cos(az)); cam.up.set(-Math.sin(az), 0, -Math.cos(az)); cam.lookAt(m.cx, 0, m.cz);
      U.light.value = c.light; [U.la.value, U.lb.value] = c.lamps; U.t.value = c.t; U.mixv.value = ease(c.t * 1.3 - .08);
      const x = b.left - box.left, y = box.bottom - b.bottom; R.setViewport(x, y, w, h); R.setScissor(x, y, w, h);
      m.table.visible = m.mesh.visible = true; R.render(scene, cam); m.table.visible = m.mesh.visible = false;
    });
    keep.forEach(([u, v]) => { u.value = v; });                                   // 着色用的公共量是和第一屏共用的,用完还回去
  }
  const run = () => { if (R && !raf && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  function boot() {
    R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); R.outputColorSpace = T.LinearSRGBColorSpace; R.setScissorTest(true);
    scene = new T.Scene(); cam = new T.PerspectiveCamera(FOV, 1, 10, 9000); R.domElement.setAttribute('aria-hidden', 'true'); el.append(R.domElement);
    R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; R.domElement.remove(); R = null; near.disconnect(); flop(); });
  }
  const near = new IntersectionObserver(xs => xs.forEach(x => { if (x.isIntersecting) { if (!R) boot(); load(cells.find(c => c.a === x.target)); near.unobserve(x.target); } }), { rootMargin: '70% 0px' });
  cells.forEach(c => near.observe(c.a));
  new IntersectionObserver(xs => { seen = xs[xs.length - 1].intersectionRatio > 0; run(); }, { threshold: [0, .0001] }).observe(el);
  el.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') over = cells.find(c => c.a === e.target.closest('a')) || null; }); el.addEventListener('pointerleave', () => { over = null; });
  el.addEventListener('focusin', e => { over = cells.find(c => c.a === e.target) || null; }); el.addEventListener('focusout', () => { over = null; });
  return () => ({ up: cells.filter(c => c.t === 1).length, ready: cells.filter(c => c.m).length, running: !!raf, mem: R && { ...R.info.memory } });       // 自检看的
}
