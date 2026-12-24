// 网上那份的练枪半屏:站进左边那同一座沙盘,沿画好的那条线走一遍,准星把冒出来的靶一个个点掉。
// 模型、颜色、靶全是自己的,没有任何游戏画面。本机不加载这个文件(放练枪的实录)。
// 单位跟沙盘一样:1 = 俯视图 1 像素;高度 1 米 = M。
const HI = 1.12, SKY = `uniform vec3 sun;vec3 sky(vec3 v){float h=max(v.y,0.);vec3 c=mix(vec3(.98,.56,.47),vec3(.52,.36,.68),smoothstep(0.,.24,h));c=mix(c,vec3(.13,.1,.25),smoothstep(.14,.8,h));
  float s=max(dot(v,sun),0.);return c+vec3(1.,.6,.4)*(pow(s,4.)*.24+pow(s,48.)*.45)+vec3(1.,.92,.82)*smoothstep(.9984,.9992,s)*.9;}`;

export function eye(S, R, { d, l }, { road, foes, smokes, r, lap }) {
  const { T, U } = S, M = HI / d.s, V = (x, y, z) => new T.Vector3(x, y, z), scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, 1, 2400);
  const sun = { value: V(-.62, .5, -.6).normalize() };
  // 场地:沙盘的墙是矮的(为了从上面看得见人),站进去要还它真高度
  const m = S.buildModel({ ...d, f: d.f.map(f => f.k === 'wall' ? { ...f, z: 5 } : f) }), light = new T.Texture(l); light.flipY = false; light.colorSpace = T.NoColorSpace; light.anisotropy = 8; light.needsUpdate = true;
  m.table.geometry.dispose();
  // 从正上方拍一张高度图,再顺着太阳算一遍「这儿多高以下晒不到」存成一张图。只算一次,画的时候查一下就有真的影子
  const top = new T.WebGLRenderTarget(2048, 2048), shade = new T.WebGLRenderTarget(2048, 2048, { depthBuffer: false }), down = new T.OrthographicCamera(-512, 512, 512, -512, 1, 400); down.position.y = 200; down.up.set(0, 0, -1); down.lookAt(0, 0, 0);
  m.mesh.material = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'varying float h;void main(){h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(h/64.,0.,0.,1.);}' });
  m.lines.visible = false; scene.add(m.mesh); R.setRenderTarget(top); R.clear(); R.render(scene, down); m.mesh.material.dispose(); m.lines.visible = true;
  const bake = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { high: { value: top.texture }, sun }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'uniform sampler2D high;uniform vec3 sun;varying vec2 u;void main(){float l=length(sun.xz),s=0.;vec2 g=vec2(sun.x,-sun.z)/l/1024.;for(int i=1;i<=240;i++){float k=float(i)*.4;s=max(s,texture2D(high,u+g*k).r*64.-k*sun.y/l);}gl_FragColor=vec4(s/64.,0.,0.,1.);}' }));
  bake.frustumCulled = false; const once = new T.Scene(); once.add(bake); R.setRenderTarget(shade); R.render(once, down); R.setRenderTarget(null); bake.geometry.dispose(); bake.material.dispose(); top.dispose();
  m.mesh.material = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { light: { value: light }, high: { value: shade.texture }, sun, M: { value: M } },
    vertexShader: 'attribute vec3 tint,up;varying vec3 vW,vT,vU;varying float vH;void main(){vW=position;vT=tint;vU=up;vH=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D light,high;uniform float M;varying vec3 vW,vT,vU;varying float vH;${SKY}
      float K(vec2 q,float y){return smoothstep(-.5,.9,y-texture2D(high,q/2048.).r*64.);}
      float lit(vec3 p){vec2 q=vec2(p.x,-p.z)*2.+1023.5,f=fract(q),o=vec2(1.,0.);q=floor(q)+.5;return mix(mix(K(q,p.y),K(q+o,p.y),f.x),mix(K(q+o.yx,p.y),K(q+1.,p.y),f.x),f.y);}          // 相邻四格各自比完再混,影子边才不是锯齿
      float seam(float x,float w){float f=fwidth(x);return (1.-smoothstep(w,w+f*1.5,abs(fract(x-.5)-.5)))*clamp(.1/f,0.,1.);}
      void main(){
        vec3 v=vW-cameraPosition;float far=length(v);v/=far;vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));if(dot(n,v)>0.)n=-n;
        float side=step(.5,vU.x),h=vH/M;vec2 q=(vW.xz+n.xz*3.*side)/1024.+.5;
        float ao=texture2D(light,vec2(q.x,(q.y+(1.-side)*(1.-vU.z))*.5)).r;ao=mix(.42,1.05,ao);ao=mix(ao,mix(ao,1.,.6),side*smoothstep(0.,2.4,h));
        float s=max(dot(n,sun),0.);if(s>0.)s*=lit(vW+n*.7);
        vec3 b=side>.5?vec3(.82,.79,.82):vT+.12;
        vec3 c=b*(vec3(.52,.43,.72)*ao*(.86+.24*n.y+.16*n.z)+vec3(1.32,.8,.55)*s*1.3);
        c+=b*vec3(.9,.42,.34)*max(dot(n,normalize(vec3(-sun.x,.1,-sun.z))),0.)*.24*ao;                                       // 对面墙弹回来的一点暖
        if(side<.5)c*=1.-.22*max(seam(vW.x/M*.56,.006),seam(vW.z/M*.56,.006))*vU.z;
        else{float a=abs(n.x)>.5?vW.z:vW.x;c*=1.-.2*max(seam(h/1.25,.007),seam(a/M*.28,.003))*step(.05,h);c*=mix(.62,1.,smoothstep(.0,.3,h));
          float w=fwidth(h);c=mix(c,vec3(1.,.27,.33),(1.-smoothstep(.012,.012+w*1.3,abs(h-1.5)))*clamp(.03/w,.2,1.)*.85*exp(-far*.006));}      // 头的高度:墙上一道细红线
        c=mix(c,sky(normalize(vec3(v.x,.05,v.z))),1.-exp(-far*far*1.2e-5));
        gl_FragColor=vec4(c,1.);}` });
  const dome = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.ShaderMaterial({ uniforms: { sun }, side: T.BackSide, depthWrite: false, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position*100.,1.)).xyww;}', fragmentShader: `${SKY}varying vec3 d;void main(){gl_FragColor=vec4(sky(normalize(d))+(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)-.5)/170.,1.);}` }));
  dome.frustumCulled = false; dome.renderOrder = 1; scene.add(dome);
  for (const [sx, sy] of smokes) { const s = new T.Mesh(S.DOME, S.volMat('#a78bfa', true)); s.position.set(sx - 512, S.height(m, sx - 512, sy - 512), sy - 512); s.scale.set(r, r * 1.1, r); s.renderOrder = 4; scene.add(s); }
  // 脚下那条黄线,就是左边画的那条,箭头往前跑
  const N = 240, pos = [], uv = [], len = road.getLength(), line = new T.BufferGeometry();
  for (let i = 0; i <= N; i++) { const p = road.getPointAt(i / N), q = road.getTangentAt(i / N); for (const k of [-1, 1]) { pos.push(p.x - q.z * k * 1.5, .35, p.z + q.x * k * 1.5); uv.push(k, i / N * len / 10); } }
  line.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); line.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); line.setIndex(Array.from({ length: N }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => k + i * 2)).flat());
  const way = new T.Mesh(line, new T.ShaderMaterial({ uniforms: { t: { value: 0 } }, side: T.DoubleSide, transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;varying float f;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);f=-p.z;gl_Position=projectionMatrix*p;}',
    fragmentShader: 'uniform float t;varying vec2 u;varying float f;void main(){float c=fract(u.y-abs(u.x)*.22-t);float a=smoothstep(1.,.8,abs(u.x))*mix(.62,1.,smoothstep(.62,.66,c)*smoothstep(1.,.96,c));gl_FragColor=vec4(1.,.84,.42,a*exp(-f*.004));}' })); way.frustumCulled = false; way.renderOrder = 3; scene.add(way);
  // 靶:一颗发光的红球,打中炸成一圈
  const quad = new T.PlaneGeometry(2, 2), balls = foes.map(([fx, fy]) => { const b = new T.Mesh(quad, new T.ShaderMaterial({ uniforms: { a: { value: 0 }, x: { value: 0 } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, vertexShader: 'varying vec2 u;void main(){u=position.xy*5.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float a,x;varying vec2 u;float hh(float n){return fract(sin(n*91.7)*43758.5);}void main(){float r=length(u),k=1.-x;
      vec3 n=vec3(u,sqrt(max(0.,1.-r*r)));float body=smoothstep(1.,.95,r)*step(x,.001);vec3 c=mix(vec3(.86,.1,.18),vec3(1.,.56,.5),max(0.,dot(n,normalize(vec3(-.45,.6,.6)))))+vec3(1.,.8,.7)*pow(1.-n.z,3.)*.5;
      vec3 g=vec3(1.,.27,.33)*exp(-max(0.,r-.8)*1.5)*(.7*k*k)*smoothstep(5.,3.,r);
      float w=atan(u.y,u.x),s=floor(w*3.5),ray=step(.45,hh(s))*smoothstep(.3,.08,abs(fract(w*3.5)-.5))*smoothstep(.5,0.,abs(r-1.-x*(1.4+1.8*hh(s+7.))));
      vec3 p=(vec3(1.,.9,.84)*smoothstep(.22*k+.02,0.,abs(r-1.-x*1.5))+vec3(1.,.5,.42)*ray*1.4)*k*step(.001,x);gl_FragColor=vec4((c*body+g*(1.-body)+p)*a,body*a);}` })); b.position.set(fx - 512, S.height(m, fx - 512, fy - 512) + 1.5 * M, fy - 512); b.frustumCulled = false; b.renderOrder = 6; scene.add(b); return b; });
  // 贴在屏幕上的三片:弹道、准星(带命中的叉,打的那一下撑开)、一趟走完黑一下。at:准星在哪、屏幕多大(像素,从左下角量);z:大小;w:这一半多宽
  const HUD = { at: { value: new T.Vector4() }, z: { value: 1 }, w: { value: 1 }, kick: { value: 0 }, dark: { value: 0 } };
  const [shot, , dusk] = [
    ['vec2 a=vec2(at.x+w*.3,-2.),b=at.xy+vec2(12.,-14.)*z,d=normalize(b-a);vec2 s=mix(a,b,p.x*.5+.5)+vec2(-d.y,d.x)*p.y*1.1*z;', 'gl_FragColor=vec4(1.,.925,.745,(kick-.45)*1.5);'],
    ['p*=30.*z;vec2 s=at.xy+p;', `vec2 q=abs(p)/z;float k=1./fwidth(p.x),g=5.+kick*7.,a=max(q.x,q.y),b=min(q.x,q.y),
      d=max(abs(a-g-4.5)-4.5,b-1.)*z*k,w=clamp(.5-d,0.,1.),o=clamp(.5-d+k,0.,1.)*.55,e=max((a-b)*.707-1.3,abs((a+b)*.5-19.5)-4.5)*z*k;
      gl_FragColor=mix(mix(vec4(0.,0.,0.,o),vec4(1.),w),vec4(1.,.275,.333,1.),clamp(.5-e,0.,1.)*kick);`],
    ['vec2 s=(p*.5+.5)*at.zw;', 'gl_FragColor=vec4(.051,.043,.078,dark);'],
  ].map(([v, f], i) => { const q = new T.Mesh(quad, new T.ShaderMaterial({ uniforms: HUD, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: `uniform vec4 at;uniform float z,w;varying vec2 p;void main(){p=position.xy;${v}gl_Position=vec4(s/at.zw*2.-1.,-.9999,1.);}`, fragmentShader: `uniform float z,kick,dark;varying vec2 p;void main(){${f}}` })); q.frustumCulled = false; q.renderOrder = 20 + i; scene.add(q); return q; });

  let bob = 0, was = 0;
  return { draw(W, H, from, wide, clock, me) {                                   // 接在沙盘后面画进同一张画布,斜线左边由 home.js 那把刀挡着。from:这一半从哪儿开始(占宽,竖屏占高)
    const x0 = wide ? W * from : 0, y0 = wide ? 0 : H * from, w = W - x0, h = H - y0, cx = Math.round(x0 + w * (wide ? .53 : .5)), cy = Math.round(y0 + h * (wide ? .43 : .36)), f = .74 * Math.max(w, h * .95);
    bob += Math.max(0, clock - was) * (clock > 0 && clock < 7.9 ? 1 : 0); was = clock; const y = S.height(m, me.x, me.z) + M * (1.6 + Math.sin(bob * 11) * .022), pitch = -.015 + me.kick * .02;
    cam.fov = 2 * Math.atan(H / 2 / f) * 180 / Math.PI; cam.aspect = W / H; cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H); cam.position.set(me.x, y, me.z); cam.lookAt(me.x + Math.sin(me.yaw) * 100, y + pitch * 100, me.z - Math.cos(me.yaw) * 100);
    way.material.uniforms.t.value = clock * 1.6;
    balls.forEach((b, i) => { const c = clock - foes[i][2], g = Math.max(0, Math.min(1, (c + .75) * 6)), u = b.material.uniforms; b.visible = g > 0 && c < .32; b.quaternion.copy(cam.quaternion); b.scale.setScalar(M * .34 * 5 * (g * (1.7 - .7 * g))); u.x.value = Math.max(0, Math.min(1, c * 3.2)); u.a.value = g; });
    const kick = me.kick; HUD.at.value.set(cx, H - cy, W, H); HUD.z.value = Math.max(1, Math.min(1.6, w / 520)); HUD.w.value = w; HUD.kick.value = kick; shot.visible = kick > .45;
    HUD.dark.value = Math.min(1, clock < lap ? Math.max(0, 1 - clock * 3, (clock - lap + .3) * 3.4) : 0); dusk.visible = HUD.dark.value > 0;
    const old = Object.entries(U).map(([n, u]) => [u, u.value]); U.t.value = 1; U.mixv.value = 1;                                                       // 墙顶那道亮边还是沙盘的材质,借用一下再还回去
    R.setScissorTest(true); R.setScissor(x0, 0, w, H - y0); R.render(scene, cam); R.setScissorTest(false); old.forEach(([u, v]) => { u.value = v; });
  } };
}
