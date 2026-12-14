/* ============================================================
 * VANTA — VantaWorlds.js
 * 三条原创赛道：AURORA VEIL / EMBER RIFT / SOLARIS RING。
 * 运行时由极坐标控制点生成向心 Catmull-Rom 中心线，同步产出：
 *   1) 可驾驶的碰撞图与高度图（与原版 HexGL 物理完全兼容）
 *   2) 带发光护栏、路肩、能量车道、坡道起伏的赛道几何
 *   3) 各主题的天空着色器、地形、地标与粒子动画
 * 存档/纪录系统沿用 track.name 作为键。
 * ============================================================ */
(function () {
  var PI = Math.PI, TAU = Math.PI * 2;
  var tracks = bkcore.hexgl.tracks = bkcore.hexgl.tracks || {};
  var RATIO = 2048 / 6000;
  var MAP = 2048;

  /* ---------------- 小工具 ---------------- */
  function rng(seed) { var s = seed >>> 0; return function () { s += 0x6D2B79F5; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rgba(hex, a) { return 'rgba(' + ((hex >> 16) & 255) + ',' + ((hex >> 8) & 255) + ',' + (hex & 255) + ',' + a + ')'; }
  function rgb(hex) { return 'rgb(' + ((hex >> 16) & 255) + ',' + ((hex >> 8) & 255) + ',' + (hex & 255) + ')'; }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function textureFromCanvas(c, repeat) {
    var t = new THREE.Texture(c); t.needsUpdate = true;
    if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipMapLinearFilter;
    return t;
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  /* ---------------- 赛道中心线：向心 Catmull-Rom（闭合） ---------------- */
  function sampleTrack(def) {
    var P = def.points, n = P.length, sub = def.sub || 26, C = [];
    for (var i = 0; i < n; i++) {
      var p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      var t0 = 0, t1 = t0 + Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5), t2 = t1 + Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5), t3 = t2 + Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5);
      for (var j = 0; j < sub; j++) {
        var t = t1 + (t2 - t1) * j / sub;
        function L(a, b, ta, tb) { var k = (t - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
        var A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
        var B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
        C.push(L(B1, B2, t1, t2));
      }
    }
    var N = C.length, tang = [], nor = [], cum = [0], ds = [];
    for (var k = 0; k < N; k++) {
      var a = C[(k - 1 + N) % N], b = C[(k + 1) % N];
      var tx = b[0] - a[0], tz = b[1] - a[1], len = Math.hypot(tx, tz) || 1; tx /= len; tz /= len;
      tang.push([tx, tz]); nor.push([-tz, tx]);
    }
    for (var d = 0; d < N; d++) {
      var q = C[(d + 1) % N]; var step = Math.hypot(q[0] - C[d][0], q[1] - C[d][1]); ds.push(step); cum.push(cum[d] + step);
    }
    var total = cum[N];
    var tr = { C: C, T: tang, Nrm: nor, ds: ds, cum: cum, total: total, count: N, width: def.width, runoff: def.runoff || 42, def: def };
    tr.tAt = function (i) { return cum[i] / total; };
    tr.y = function (t) {
      var e = def.elev; var y = e.base;
      for (var k = 0; k < e.terms.length; k++) { var term = e.terms[k]; y += term[0] * Math.sin(TAU * term[1] * t + term[2]); }
      return y;
    };
    tr.indexAt = function (t) { return Math.floor(((t % 1) + 1) % 1 * N) % N; };
    tr.pointAt = function (i, lateral) {
      i = ((i % N) + N) % N; var c = C[i], nn = nor[i];
      return [c[0] + nn[0] * lateral, tr.y(cum[i] / total), c[1] + nn[1] * lateral];
    };
    return tr;
  }

  /* ---------------- 碰撞图 + 高度图（运行时生成，无外部 PNG） ---------------- */
  function buildCollision(tr) {
    var def = tr.def, c = canvas(MAP, MAP), x = c.getContext('2d'), N = tr.count;
    x.fillStyle = '#000'; x.fillRect(0, 0, MAP, MAP);
    x.lineJoin = 'round'; x.lineCap = 'round';
    function path() { x.beginPath(); for (var i = 0; i <= N; i++) { var p = tr.C[i % N]; var px = MAP / 2 + p[0] * RATIO, py = MAP / 2 + p[1] * RATIO; if (i === 0) x.moveTo(px, py); else x.lineTo(px, py); } x.closePath(); }
    // 与原版 Cityscape collision.png 相同的约定：
    //   纯白 r=255 = 可行驶路面；边缘抗锯齿产生的灰阶/黑色为碰撞区；纯黑外场 r=0。
    // ShipControls.collisionCheck：r<255 立即擦碰减速并扣护盾；左右探针与前方探针 r<128 才触发坠落。
    // 白色路面的半宽与两侧实体霓虹护栏中心对齐（W + runoff - 7），所见即可跑区域。
    var roadHalf = tr.width + 1; // 与原版一致只把白色路面视为完整可行驶区；紧贴两侧路缘石内沿（W）
    tr.roadHalf = roadHalf;
    path(); x.strokeStyle = 'rgb(255,255,255)'; x.lineWidth = 2 * roadHalf * RATIO; x.stroke();
    // 检查点：起点 0 / 分段 1、2（g=255，b=索引）
    [0, 0.335, 0.668].forEach(function (t, idx) {
      var i = idx === 0 ? 0 : tr.indexAt(t); var p = tr.C[i], nn = tr.Nrm[i], tx = tr.T[i];
      // 判定带加宽到 28px（约 82 世界单位），低帧率下单帧位移较大也不会跳过检查点
      x.save(); x.strokeStyle = 'rgb(255,255,' + idx + ')'; x.lineWidth = 28; x.lineCap = 'butt';
      x.beginPath(); x.moveTo(MAP / 2 + (p[0] - nn[0] * roadHalf) * RATIO, MAP / 2 + (p[1] - nn[1] * roadHalf) * RATIO);
      x.lineTo(MAP / 2 + (p[0] + nn[0] * roadHalf) * RATIO, MAP / 2 + (p[1] + nn[1] * roadHalf) * RATIO); x.stroke();
      if (idx === 0) { // 起跑线：双线格纹的第 2 条用 b=0 不能加，留白间隔即可
        x.strokeStyle = 'rgb(254,254,254)'; // r!=255 仅作视觉刻度，不参与检查点判定
      }
      x.restore();
    });
    // 加速带：纯红 rgb(255,0,0)，沿切线方向的小矩形
    tr.pads = [];
    (def.pads || [0.096, 0.42, 0.735]).forEach(function (t) {
      var i = tr.indexAt(t); tr.pads.push({ i: i, t: t });
      var p = tr.C[i], tx = tr.T[i], tz = tr.T[i][1];
      var halfLen = 165 * RATIO, halfWid = Math.min(58, tr.width * 0.38) * RATIO;
      x.save(); x.translate(MAP / 2 + p[0] * RATIO, MAP / 2 + p[1] * RATIO); x.rotate(Math.atan2(tz, tx));
      x.fillStyle = 'rgb(255,0,0)'; x.fillRect(-halfLen, -halfWid, halfLen * 2, halfWid * 2);
      x.restore();
    });
    var cm = Object.create(bkcore.ImageData.prototype);
    cm.pixels = x.getImageData(0, 0, MAP, MAP); cm.loaded = true; cm.canvas = c;
    return cm;
  }

  function buildHeight(tr) {
    // 高度不再用粗线 Canvas 栅格化：宽笔画的圆角相互覆盖会留下大块错误高度，
    // 导致赛车沿坡道行驶时突然被吸到路面以下。改为按最近中心线段实时求精确高度。
    var c = canvas(MAP, MAP);
    var hm = Object.create(bkcore.ImageData.prototype);
    hm.pixels = c.getContext('2d').getImageData(0, 0, MAP, MAP);
    hm.loaded = true;
    hm.source = 'analytic-centerline';
    var N = tr.count, C = tr.C, yS = [];
    for (var k = 0; k < N; k++) yS.push(tr.y(tr.cum[k] / tr.total));
    hm.heightAtWorld = function (wx, wz) {
      var bestD = Infinity, bestY = 0;
      for (var i = 0; i < N; i++) {
        var j = (i + 1) % N, ax = C[i][0], az = C[i][1], bx = C[j][0], bz = C[j][1];
        var dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        var t = ((wx - ax) * dx + (wz - az) * dz) / l2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        var qx = ax + dx * t - wx, qz = az + dz * t - wz, d = qx * qx + qz * qz;
        if (d < bestD) { bestD = d; bestY = yS[i] + (yS[j] - yS[i]) * t; }
      }
      return bestY;
    };
    // ShipControls.heightCheck: height = raw / heightScale + heightBias
    // 返回 (elev - 4) * 10，使悬浮高度 = elev + 0.65（heightBias 4.65, scale 10）
    hm.getPixelFBilinear = function (fx, fy) {
      var wx = (fx - MAP / 2) / RATIO, wz = (fy - MAP / 2) / RATIO;
      return (hm.heightAtWorld(wx, wz) - 4.0) * 10.0;
    };
    return hm;
  }

  /* ---------------- 带状几何：沿中心线扫掠 ---------------- */
  function ribbon(tr, latA, latB, lift, uA, uB, vScale, yFromFn) {
    var g = new THREE.Geometry(), N = tr.count;
    for (var i = 0; i < N; i++) {
      var p = tr.pointAt(i, 0), nn = tr.Nrm[i], y = (yFromFn ? yFromFn(i) : p[1]) + lift, v = tr.cum[i] / (vScale || 1000);
      g.vertices.push(new THREE.Vector3(p[0] + nn[0] * latA, y, p[2] + nn[1] * latA));
      g.vertices.push(new THREE.Vector3(p[0] + nn[0] * latB, y, p[2] + nn[1] * latB));
    }
    for (var k = 0; k < N; k++) {
      var k2 = (k + 1) % N, a = k * 2, b = a + 1, c = k2 * 2, d = c + 1;
      var va = tr.cum[k] / (vScale || 1000), vb = (tr.cum[k] + tr.ds[k]) / (vScale || 1000);
      g.faces.push(new THREE.Face3(a, c, b)); g.faces.push(new THREE.Face3(b, c, d));
      g.faceVertexUvs[0].push([new THREE.UV(uA, va), new THREE.UV(uA, vb), new THREE.UV(uB, va)]);
      g.faceVertexUvs[0].push([new THREE.UV(uB, va), new THREE.UV(uA, vb), new THREE.UV(uB, vb)]);
    }
    g.computeFaceNormals(); g.computeVertexNormals();
    return g;
  }

  function wall(tr, lateral, yTopLift, yBotLift, vScale, flip) {
    var g = new THREE.Geometry(), N = tr.count;
    for (var i = 0; i < N; i++) {
      var p = tr.pointAt(i, lateral);
      g.vertices.push(new THREE.Vector3(p[0], p[1] + yTopLift, p[2]));
      g.vertices.push(new THREE.Vector3(p[0], p[1] + yBotLift, p[2]));
    }
    for (var k = 0; k < N; k++) {
      var k2 = (k + 1) % N, a = k * 2, b = a + 1, c = k2 * 2, d = c + 1;
      var va = tr.cum[k] / (vScale || 100), vb = (tr.cum[k] + tr.ds[k]) / (vScale || 100);
      if (flip) { g.faces.push(new THREE.Face3(a, b, c)); g.faces.push(new THREE.Face3(b, d, c)); g.faceVertexUvs[0].push([new THREE.UV(0, va), new THREE.UV(0, vb), new THREE.UV(1, va)]); g.faceVertexUvs[0].push([new THREE.UV(0, vb), new THREE.UV(1, vb), new THREE.UV(1, va)]); }
      else { g.faces.push(new THREE.Face3(a, c, b)); g.faces.push(new THREE.Face3(b, c, d)); g.faceVertexUvs[0].push([new THREE.UV(0, va), new THREE.UV(0, vb), new THREE.UV(1, va)]); g.faceVertexUvs[0].push([new THREE.UV(1, va), new THREE.UV(0, vb), new THREE.UV(1, vb)]); }
    }
    g.computeFaceNormals(); g.computeVertexNormals();
    return g;
  }

  /* ---------------- 天空着色器 ---------------- */
  var SKY_VS = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
  var SKY_AURORA_FS = [
    'precision highp float;',
    'varying vec3 vDir; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 accent; uniform vec3 accent2;',
    'void main(){',
    '  vec3 d = normalize(vDir); float h = d.y;',
    '  vec3 col = mix(horizon, zenith, smoothstep(-0.02, 0.55, h));',
    '  col += horizon * 0.28 * exp(-abs(h) * 10.0);',
    '  float az = atan(d.x, d.z);',
    '  float wave = sin(az * 3.0 + h * 3.0) * 0.5 + sin(az * 7.0 - h * 2.0) * 0.25;',
    '  float band = exp(-pow((h - 0.135 - wave * 0.07) * 8.5, 2.0));',
    '  float rays = 0.55 + 0.45 * sin(az * 34.0 + sin(az * 5.0 + h * 8.0) * 2.5);',
    '  float veil = smoothstep(0.02, 0.42, band) * rays;',
    '  float band2 = exp(-pow((h - 0.225 - sin(az * 2.5 + 1.7) * 0.05) * 11.0, 2.0));',
    '  float curtain = smoothstep(0.22, 0.9, veil + band2 * (0.5 + 0.5 * sin(az * 22.0 + h * 6.0)));',
    '  vec3 auCol = mix(accent, accent2, clamp(smoothstep(0.08, 0.62, h) * 0.7 + 0.3 * sin(az * 2.0 + 1.0), 0.0, 1.0));',
    '  float skyMask = smoothstep(-0.005, 0.06, h) * (1.0 - smoothstep(0.42, 0.9, h));',
    '  col += auCol * curtain * skyMask * 0.42;',
    '  vec2 q = vec2(az * 26.0, h * 72.0); vec2 id = floor(q); vec2 f = fract(q) - 0.5;',
    '  float n = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);',
    '  float star = smoothstep(0.11, 0.0, length(f + 0.2 * vec2(sin(n * 80.0), cos(n * 50.0)))) * step(0.9, n);',
    '  col += vec3(0.78, 0.92, 1.0) * star * skyMask * smoothstep(0.04, 0.18, h) * 0.8;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');
  var SKY_EMBER_FS = [
    'precision highp float;',
    'varying vec3 vDir; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 accent; uniform vec3 accent2; uniform vec3 sunDir;',
    'void main(){',
    '  vec3 d = normalize(vDir); float h = d.y;',
    '  vec3 col = mix(horizon, zenith, smoothstep(-0.02, 0.62, h));',
    '  float n = sin(d.x * 7.0 + sin(d.z * 5.0 + h * 4.0) * 1.5) + sin(d.z * 9.0 - h * 6.0 + 1.3) + sin((d.x + d.z) * 13.0 + h * 3.0);',
    '  float smoke = clamp(n / 6.0 + 0.5, 0.0, 1.0);',
    '  float band = exp(-pow((h - 0.12) * 4.8, 2.0));',
    '  col = mix(col, accent * 0.42, smoke * band * 0.6);',
    '  vec3 sd = normalize(sunDir); float s = max(dot(d, sd), 0.0);',
    '  col += vec3(1.0, 0.28, 0.06) * pow(s, 14.0) * 0.32;',
    '  col += vec3(1.0, 0.58, 0.20) * pow(s, 180.0) * 1.05;',
    '  col += accent * 0.20 * exp(-abs(h) * 11.0);',
    '  float dust = fract(sin(dot(floor(vec2(atan(d.x, d.z) * 50.0, h * 140.0)), vec2(12.9898, 78.233))) * 43758.5453);',
    '  col += vec3(1.0, 0.42, 0.12) * smoothstep(0.975, 1.0, dust) * smoothstep(0.1, 0.35, h) * 0.35;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');
  var SKY_SOLARIS_FS = [
    'precision highp float;',
    'varying vec3 vDir; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 accent; uniform vec3 accent2; uniform vec3 sunDir;',
    'void main(){',
    '  vec3 d = normalize(vDir); float h = d.y; float az = atan(d.x, d.z);',
    '  vec3 col = mix(horizon, accent, smoothstep(-0.03, 0.13, h));',
    '  col = mix(col, accent2, smoothstep(0.08, 0.30, h));',
    '  col = mix(col, zenith, smoothstep(0.22, 0.62, h));',
    '  vec3 sd = normalize(sunDir); float s = max(dot(d, sd), 0.0);',
    '  float disc = smoothstep(0.9952, 0.9972, s);',
    '  float lower = 1.0 - smoothstep(sd.y + 0.005, sd.y + 0.075, d.y);',
    '  float stripes = mix(1.0, step(0.28, fract((d.y - sd.y) * 150.0)), lower);',
    '  vec3 sunCol = mix(vec3(1.0, 0.72, 0.45), vec3(1.0, 0.96, 0.78), smoothstep(0.9952, 0.9988, s));',
    '  col = mix(col, sunCol, disc * stripes);',
    '  col += accent * 0.44 * pow(s, 28.0);',
    '  col += vec3(1.0, 0.50, 0.42) * pow(s, 5.0) * 0.10;',
    '  float cl = (sin(az * 9.0 + h * 22.0 + sin(az * 3.0) * 2.0) * 0.5 + 0.5) * (sin(az * 17.0 - h * 13.0) * 0.5 + 0.5);',
    '  cl = pow(cl, 2.6) * (1.0 - smoothstep(0.12, 0.58, h)) * smoothstep(0.0, 0.09, h);',
    '  col += mix(accent, vec3(1.0, 0.78, 0.72), 0.55) * cl * 0.26;',
    '  vec2 q = vec2(az * 24.0, h * 68.0); vec2 id = floor(q); vec2 f = fract(q) - 0.5;',
    '  float n = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);',
    '  float star = smoothstep(0.09, 0.0, length(f)) * step(0.955, n);',
    '  col += vec3(1.0, 0.95, 0.9) * star * smoothstep(0.42, 0.75, h) * 0.7;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function makeSky(ctx, sky) {
    var scene = new THREE.Scene();
    var cam = new THREE.PerspectiveCamera(70, ctx.width / ctx.height, 1, 70000);
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        zenith: { type: 'c', value: new THREE.Color(sky.zenith) }, horizon: { type: 'c', value: new THREE.Color(sky.horizon) },
        accent: { type: 'c', value: new THREE.Color(sky.accent) }, accent2: { type: 'c', value: new THREE.Color(sky.accent2) },
        sunDir: { type: 'v3', value: new THREE.Vector3(sky.sunDir[0], sky.sunDir[1], sky.sunDir[2]) }
      },
      vertexShader: SKY_VS, fragmentShader: sky.shader, depthWrite: false, depthTest: false
    });
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(30000, 40, 22), mat);
    mesh.flipSided = true; scene.add(mesh); scene.add(cam);
    ctx.manager.add('sky', scene, cam);
    return { scene: scene, camera: cam, material: mat };
  }

  /* ---------------- 共享的纹理生成 ---------------- */
  function roadTexture(theme) {
    var c = canvas(512, 512), x = c.getContext('2d'), r = rng(theme.seed || 7);
    var gr = x.createLinearGradient(0, 0, 512, 0);
    gr.addColorStop(0, theme.roadEdge); gr.addColorStop(0.18, theme.roadBase); gr.addColorStop(0.5, theme.roadMid || theme.roadBase); gr.addColorStop(0.82, theme.roadBase); gr.addColorStop(1, theme.roadEdge);
    x.fillStyle = gr; x.fillRect(0, 0, 512, 512);
    // 细颗粒噪声：让路面在 Bloom 下仍有材质
    for (var i = 0; i < 3200; i++) {
      var px = r() * 512, py = r() * 512;
      x.fillStyle = rgba(theme.speck || 0xffffff, r() * 0.13); x.fillRect(px, py, 1 + r() * 2, 1 + r() * 2);
    }
    // 纵向拼缝与横向板缝（加强科技路面分块感）
    x.strokeStyle = rgba(theme.roadLine || theme.accent, 0.20); x.lineWidth = 1.3;
    for (var k = 0; k < 4; k++) { x.beginPath(); x.moveTo(64 + k * 128, 0); x.lineTo(64 + k * 128, 512); x.stroke(); }
    for (var m = 0; m < 8; m++) { x.beginPath(); x.moveTo(0, 32 + m * 64); x.lineTo(512, 32 + m * 64); x.stroke(); }
    // 两侧暖场霓虹基带：近看时给路面边缘上色
    var sideL = x.createLinearGradient(0, 0, 52, 0); sideL.addColorStop(0, rgba(theme.mark || theme.accent, 0.30)); sideL.addColorStop(1, rgba(theme.mark || theme.accent, 0)); x.fillStyle = sideL; x.fillRect(0, 0, 52, 512);
    var sideR = x.createLinearGradient(512, 0, 460, 0); sideR.addColorStop(0, rgba(theme.mark || theme.accent, 0.30)); sideR.addColorStop(1, rgba(theme.mark || theme.accent, 0)); x.fillStyle = sideR; x.fillRect(460, 0, 52, 512);
    if (theme.roadMotif === 'ice') {
      // 冰面冷光反射碎片与晶体微纹
      for (var v = 0; v < 22; v++) {
        var gx = r() * 512, gy = r() * 512, w = 20 + r() * 70, h = 110 + r() * 300;
        var gg = x.createLinearGradient(0, gy, 0, gy + h); gg.addColorStop(0, rgba(theme.accent, 0)); gg.addColorStop(0.5, rgba(theme.accent, 0.16 + r() * 0.12)); gg.addColorStop(1, rgba(theme.accent, 0));
        x.fillStyle = gg; x.save(); x.translate(gx, gy); x.rotate((r() - 0.5) * 0.2); x.fillRect(-w / 2, 0, w, h); x.restore();
      }
    } else if (theme.roadMotif === 'lava') {
      // 黑曜石裂纹：暗红余烬沿缝隙透出
      for (var v2 = 0; v2 < 22; v2++) {
        var px0 = r() * 512, py0 = r() * 512; x.strokeStyle = rgba(theme.crack || 0xff5a1a, 0.22 + r() * 0.24); x.lineWidth = 1.4 + r() * 3.2;
        x.beginPath(); x.moveTo(px0, py0);
        for (var s = 0; s < 7; s++) { px0 += (r() - 0.5) * 60; py0 += 18 + r() * 44; x.lineTo(px0, py0); } x.stroke();
      }
      var vent = x.createRadialGradient(256, 256, 10, 256, 256, 320); vent.addColorStop(0, rgba(theme.accent, 0.19)); vent.addColorStop(1, rgba(theme.accent, 0)); x.fillStyle = vent; x.fillRect(0, 0, 512, 512);
    } else if (theme.roadMotif === 'sun') {
      // 紫晶玻璃路面的斜向虹彩
      for (var v3 = 0; v3 < 18; v3++) {
        var sx = r() * 512; x.save(); x.translate(sx, 0); x.rotate(0.24);
        var g3 = x.createLinearGradient(-40, 0, 40, 0); var col = v3 % 2 ? theme.accent : theme.accent2;
        g3.addColorStop(0, rgba(col, 0)); g3.addColorStop(0.5, rgba(col, 0.17)); g3.addColorStop(1, rgba(col, 0));
        x.fillStyle = g3; x.fillRect(-40, -60, 80, 660); x.restore();
      }
      for (var q = 0; q < 120; q++) { x.fillStyle = rgba(0xfff4e0, r() * 0.65); x.fillRect(r() * 512, r() * 512, 1.8, 1.8); }
    }
    var t = textureFromCanvas(c, true);
    return t;
  }

  function dashTexture() {
    var c = canvas(64, 256), x = c.getContext('2d');
    x.clearRect(0, 0, 64, 256);
    // 发光短划：尾部渐隐，沿赛道滚动形成速度脉冲
    var g = x.createLinearGradient(0, 34, 0, 160); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.22, 'rgba(255,255,255,0.82)'); g.addColorStop(0.72, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(23, 34, 18, 126);
    var g2 = x.createLinearGradient(0, 34, 0, 160); g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.5, 'rgba(255,255,255,0.28)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g2; x.fillRect(11, 42, 42, 112);
    return textureFromCanvas(c, true);
  }

  // 分段式赛道路缘石：亮色 / 深色块沿赛道交替，边界一眼可辨（同时是速度节奏参照）
  function curbTexture(theme) {
    var c = canvas(128, 128), x = c.getContext('2d');
    x.fillStyle = rgb(theme.skirt || 0x0a1220); x.fillRect(0, 0, 128, 128);
    x.fillStyle = rgb(theme.rail); x.fillRect(0, 0, 128, 68);
    // 亮块内的渐变高光与横向细刻线，避免看起来像纯色贴纸
    var g = x.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.45, 'rgba(255,255,255,0.34)'); g.addColorStop(0.55, 'rgba(255,255,255,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0.30)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 68);
    x.fillStyle = 'rgba(0,0,0,0.20)';
    for (var y = 0; y < 68; y += 11) x.fillRect(0, y, 128, 2);
    // 暗块也保留一点主题色反射，保证远处仍能连成一条边界
    var d = x.createLinearGradient(0, 68, 0, 128); d.addColorStop(0, rgba(theme.railDim || theme.rail, 0.28)); d.addColorStop(1, rgba(theme.railDim || theme.rail, 0.08));
    x.fillStyle = d; x.fillRect(0, 68, 128, 60);
    return textureFromCanvas(c, true);
  }

  function softDiscTexture() {
    var c = canvas(128, 128), x = c.getContext('2d'); var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(255,255,255,0.8)'); g.addColorStop(0.55, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return textureFromCanvas(c, false);
  }

  /* ---------------- 起终点 / 分段门 + 横幅 ---------------- */
  function gate(ctx, tr, scene, idx, title, sub, accent, accentCss, big) {
    var i = ((idx % tr.count) + tr.count) % tr.count; var p = tr.pointAt(i, 0), tx = tr.T[i][0], tz = tr.T[i][1];
    var g = new THREE.Object3D(); g.position.set(p[0], p[1], p[2]); g.rotation.y = Math.atan2(tx, tz);
    var W = tr.width, H = big ? 170 : 125, beam = big ? 20 : 12;
    var dark = new THREE.MeshPhongMaterial({ color: ctx.craftTheme ? 0x161824 : 0x151523, ambient: 0x222233, specular: 0xbbbbdd, shininess: 80 });
    var light = new THREE.MeshBasicMaterial({ color: accent, fog: false });
    var pW = big ? 16 : 10, side = W + 46;
    [-1, 1].forEach(function (s) {
      var pil = new THREE.Mesh(new THREE.CubeGeometry(pW, H, pW), dark); pil.position.set(s * side, H / 2, 0); g.add(pil);
      var strip = new THREE.Mesh(new THREE.CubeGeometry(big ? 5 : 3, H - 10, pW + 3), light); strip.position.set(s * side - s * 4, H / 2, 0); g.add(strip);
      var foot = new THREE.Mesh(new THREE.CubeGeometry(pW + 22, 10, pW + 22), dark); foot.position.set(s * side, 5, 0); g.add(foot);
    });
    var top = new THREE.Mesh(new THREE.CubeGeometry(2 * side + pW + 20, beam, pW + 6), dark); top.position.set(0, H, 0); g.add(top);
    var line = new THREE.Mesh(new THREE.CubeGeometry(2 * side + pW + 16, big ? 4 : 2.4, pW + 9), light); line.position.set(0, H - beam / 2 - 2, 0); g.add(line);
    // 横幅：Canvas 文本 → 纹理，双面显示
    var c = canvas(1024, 256), x = c.getContext('2d');
    x.clearRect(0, 0, 1024, 256);
    x.fillStyle = 'rgba(6,8,16,0.88)'; x.fillRect(0, 0, 1024, 256);
    x.strokeStyle = accentCss; x.lineWidth = 4; x.strokeRect(10, 10, 1004, 236);
    x.fillStyle = accentCss; x.fillRect(36, 38, 8, 180);
    x.font = '600 26px "Segoe UI", "Microsoft YaHei", sans-serif'; x.fillStyle = 'rgba(240,244,255,0.72)'; x.textBaseline = 'middle';
    x.fillText(sub, 70, 66);
    x.font = '900 ' + (big ? 112 : 96) + 'px "BebasNeueRegular", "Microsoft YaHei", sans-serif'; x.fillStyle = '#ffffff'; x.fillText(title, 66, 150);
    var t = textureFromCanvas(c, false);
    var mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.96, fog: false, depthWrite: false }); mat.fog = false;
    var sign = new THREE.Mesh(new THREE.PlaneGeometry(2 * (W - 12), (2 * (W - 12)) * 0.25), mat);
    sign.position.set(0, H - beam / 2 - (big ? 20 : 15), -pW / 2 - 4); sign.rotation.y = PI; sign.doubleSided = true; g.add(sign);
    scene.add(g); return g;
  }

  /* ============================================================
   * 场景主题 A：AURORA VEIL · 极光冰原
   * ============================================================ */
  function iceWorld(tr, scene, ctx, quality) {
    var def = tr.def, th = def.theme, r = rng(1207), anim = { time: 0 };
    var groundY = th.groundY;
    // ---- 冰原地面 ----
    var gc = canvas(512, 512), gx = gc.getContext('2d');
    var gg = gx.createLinearGradient(0, 0, 0, 512); gg.addColorStop(0, '#0a2238'); gg.addColorStop(1, '#061426'); gx.fillStyle = gg; gx.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 90; i++) {
      var px = r() * 512, py = r() * 512, rad = 20 + r() * 90, g2 = gx.createRadialGradient(px, py, 0, px, py, rad);
      var col = r() > 0.55 ? '120,220,255' : '60,120,210'; g2.addColorStop(0, 'rgba(' + col + ',0.12)'); g2.addColorStop(1, 'rgba(' + col + ',0)'); gx.fillStyle = g2; gx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    gx.strokeStyle = 'rgba(140,225,255,0.16)'; gx.lineWidth = 1.2;
    for (var q = 0; q < 22; q++) { var xx = r() * 512, yy = r() * 512; gx.beginPath(); gx.moveTo(xx, yy); for (var s = 0; s < 5; s++) { xx += (r() - 0.5) * 80; yy += (r() - 0.5) * 80; gx.lineTo(xx, yy); } gx.stroke(); }
    var gtex = textureFromCanvas(gc, true); gtex.repeat.set(14, 14);
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(32000, 32000), new THREE.MeshPhongMaterial({ map: gtex, ambient: 0x304a6a, color: 0x8fb8dd, specular: 0xaaddff, shininess: 55 }));
    ground.rotation.x = -PI / 2; ground.position.y = groundY; ground.doubleSided = true; ground.visible = false; scene.add(ground); // r53：超大平面会错误遮挡赛道，改为无地平线的天际场景

    // ---- 极光冰晶群 ----
    var geos = [new THREE.CylinderGeometry(0.10, 1.0, 4.2, 5, 1), new THREE.CylinderGeometry(0.04, 1.0, 6.8, 6, 1), new THREE.CylinderGeometry(0.16, 1.0, 2.4, 5, 1)];
    var mats = [new THREE.MeshPhongMaterial({ color: 0x4fc0f0, emissive: 0x0a3c72, ambient: 0x334466, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.92 }),
      new THREE.MeshPhongMaterial({ color: 0x9ce6ff, emissive: 0x15598f, ambient: 0x445577, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.9 }),
      new THREE.MeshPhongMaterial({ color: 0x2a78cf, emissive: 0x0b2b66, ambient: 0x223355, specular: 0xddeeff, shininess: 80, transparent: true, opacity: 0.95 }),
      new THREE.MeshPhongMaterial({ color: 0xa48bff, emissive: 0x2a1780, ambient: 0x333355, specular: 0xffffff, shininess: 100, transparent: true, opacity: 0.9 })];
    var crystals = [];
    function crystal(x, y0, z, rad, h, tilt, rz, matIdx, geoIdx) {
      var m = new THREE.Mesh(geos[geoIdx || 0], mats[matIdx]); m.position.set(x, y0 + h * 0.5, z); m.scale.set(rad, h / 4.2, rad);
      m.rotation.z = tilt || 0; m.rotation.y = rz || 0; m.matrixAutoUpdate = true; scene.add(m); if (quality > 1) { m.castShadow = false; m.receiveShadow = false; } crystals.push(m); return m;
    }
    // 路旁近景：高耸的“冰晶哨兵”
    for (var k = 0; k < tr.count; k += 4) {
      [-1, 1].forEach(function (sd) {
        if (r() < 0.34) return;
        var off = sd * (tr.width + tr.runoff + 170 + r() * 320);
        var p = tr.pointAt(k, 0), nn = tr.Nrm[k];
        var px = p[0] + nn[0] * off + (r() - 0.5) * 110, pz = p[2] + nn[1] * off + (r() - 0.5) * 110;
        var big = r();
        var h = 110 + big * big * 560; var rad = 18 + r() * 38 + h * 0.045;
        var mx = Math.floor(r() * 3.6); if (mx === 3 && r() < 0.55) mx = 1;
        crystal(px, groundY - 4, pz, rad, h, sd * (0.03 + r() * 0.18), r() * TAU, mx, h > 420 && r() > 0.45 ? 1 : 0);
      });
    }
    // 晶体簇：主晶旁斜生 2-4 根小晶
    for (var cIdx = 0; cIdx < 34; cIdx++) {
      var si = Math.floor(r() * tr.count), sd2 = r() < 0.5 ? -1 : 1, off2 = sd2 * (tr.width + tr.runoff + 230 + r() * 520);
      var cp = tr.pointAt(si, 0), cn = tr.Nrm[si]; var ax = cp[0] + cn[0] * off2, az = cp[2] + cn[1] * off2;
      var mainH = 240 + r() * 520, mainR = 34 + r() * 46; crystal(ax, groundY - 6, az, mainR, mainH, sd2 * 0.11, r() * TAU, Math.floor(r() * 3), 1);
      var cnt = 2 + Math.floor(r() * 3);
      for (var j = 0; j < cnt; j++) {
        var a2 = r() * TAU, dd = 28 + r() * 55, h2 = 110 + r() * mainH * 0.55, rr = 16 + r() * 26;
        crystal(ax + Math.cos(a2) * dd, groundY - 4, az + Math.sin(a2) * dd, rr, h2, Math.cos(a2) * (0.22 + r() * 0.3), r() * TAU, Math.floor(r() * 4), r() > 0.5 ? 0 : 2);
      }
    }
    // 远处冰川群：粗颗粒地标
    for (var fIdx = 0; fIdx < 46; fIdx++) {
      var sx = (r() - 0.5) * 6200, sz = (r() - 0.5) * 6200, sh = 300 + r() * 950;
      if (Math.hypot(sx, sz) < 2200) { sx += Math.sign(sx || 1) * 1400; sz += Math.sign(sz || 1) * 1200; }
      crystal(sx, groundY - 10, sz, 90 + r() * 170, sh, (r() - 0.5) * 0.18, r() * TAU, Math.floor(r() * 3), 1);
    }
    // 赛道下方冰晶桥墩
    var supportMat = new THREE.MeshPhongMaterial({ color: 0x24507a, emissive: 0x071d3a, ambient: 0x223344, specular: 0xccf0ff, shininess: 70 });
    for (var pk = 6; pk < tr.count; pk += 12) {
      var pp = tr.pointAt(pk, 0), nn2 = tr.Nrm[pk]; var baseY = groundY, topY = pp[1] - 26, hh = Math.max(20, topY - baseY);
      [-1, 1].forEach(function (sd) {
        var pos = tr.pointAt(pk, sd * (tr.width * 0.55));
        var m = new THREE.Mesh(new THREE.CylinderGeometry(13, 26, hh, 6, 1), supportMat); m.position.set(pos[0], baseY + hh / 2, pos[2]); m.rotation.z = sd * 0.06; scene.add(m);
      });
    }
    // 飘雪（Points 粒子随相机区漂移）
    var snowGeo = new THREE.Geometry(); for (var sp = 0; sp < 420; sp++) snowGeo.vertices.push(new THREE.Vector3((r() - 0.5) * 5200, 60 + r() * 1500, (r() - 0.5) * 5200));
    var snowMat = new THREE.ParticleBasicMaterial({ size: 3.2, map: softDiscTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, color: 0xcfefff }); snowMat.fog = false;
    var snow = new THREE.ParticleSystem(snowGeo, snowMat); snow.frustumCulled = false; scene.add(snow);
    tr.anim = anim;
    return function (time, dt) {
      var t = time * 0.001;
      snow.position.y = Math.sin(t * 0.22) * 22; snow.position.x = Math.sin(t * 0.11) * 30;
      snowMat.opacity = 0.6 + 0.18 * Math.sin(t * 1.3);
      for (var i = 0; i < crystals.length; i++) { /* 静态几何，保持低成本 */ }
    };
  }

  /* ============================================================
   * 场景主题 B：EMBER RIFT · 熔核裂谷
   * ============================================================ */
  function lavaTexture() {
    var c = canvas(512, 512), x = c.getContext('2d'), r = rng(991);
    x.fillStyle = '#0b0405'; x.fillRect(0, 0, 512, 512);
    // 玄武岩板块
    for (var i = 0; i < 46; i++) {
      var px = r() * 512, py = r() * 512, w = 40 + r() * 130, h = 30 + r() * 100, g = x.createRadialGradient(px, py, 0, px, py, w);
      g.addColorStop(0, 'rgba(52,18,12,0.55)'); g.addColorStop(0.7, 'rgba(24,8,8,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - w, py - w, w * 2, w * 2);
    }
    // 熔岩河：不只线条，还有由亮到暗的热晕
    function flow(startX, width, alpha) {
      var pts = [], px = startX, py = -20, seed = r() * 100;
      for (var k = 0; k < 34; k++) { py += 16; px += Math.sin(k * 0.55 + seed) * 17 + (r() - 0.5) * 9; pts.push([px, py, width * (0.45 + 0.55 * Math.sin(k * 0.35 + 1.2) * Math.sin(k * 0.35 + 1.2))]); }
      for (var pass = 0; pass < 3; pass++) {
        x.lineCap = 'round'; x.lineJoin = 'round';
        x.strokeStyle = pass === 0 ? 'rgba(255,60,0,' + (0.16 * alpha) + ')' : pass === 1 ? 'rgba(255,110,12,' + (0.42 * alpha) + ')' : 'rgba(255,215,120,' + (0.85 * alpha) + ')';
        x.lineWidth = pass === 0 ? width * 4.2 : pass === 1 ? width * 1.7 : width * 0.42;
        x.beginPath(); pts.forEach(function (p, idx) { if (idx === 0) x.moveTo(p[0], p[1]); else x.lineTo(p[0], p[1]); }); x.stroke();
      }
    }
    flow(90, 10, 0.9); flow(250, 14, 1); flow(390, 8, 0.8); flow(32, 6, 0.6);
    // 白色热点
    for (var j = 0; j < 60; j++) { var hx = r() * 512, hy = r() * 512, hr = 2 + r() * 6; x.fillStyle = 'rgba(255,230,150,' + (0.15 + r() * 0.45) + ')'; x.beginPath(); x.arc(hx, hy, hr, 0, TAU); x.fill(); }
    return textureFromCanvas(c, true);
  }

  function emberWorld(tr, scene, ctx, quality) {
    var def = tr.def, th = def.theme, r = rng(5521), anim = { time: 0 };
    var groundY = th.groundY;
    var ltex = lavaTexture(); ltex.repeat.set(9, 9);
    var lavaMat = new THREE.MeshBasicMaterial({ map: ltex, fog: true, color: 0xffffff }); lavaMat.fog = true;
    var lava = new THREE.Mesh(new THREE.PlaneGeometry(32000, 32000), lavaMat); lava.rotation.x = -PI / 2; lava.position.y = groundY; lava.doubleSided = true; lava.visible = false; scene.add(lava); // 由天空着色器表现熔岩辉光，避开 r53 大平面遮挡
    anim.lavaTex = ltex;

    // ---- 玄武岩尖柱 ----
    var rock = new THREE.MeshPhongMaterial({ color: 0x241418, emissive: 0x120505, ambient: 0x2a1618, specular: 0xff7a4a, shininess: 26 });
    var rock2 = new THREE.MeshPhongMaterial({ color: 0x301b19, emissive: 0x1a0604, ambient: 0x331919, specular: 0xff9b66, shininess: 36 });
    var hotMat = new THREE.MeshBasicMaterial({ color: 0xff7a22, fog: false });
    var geos = [new THREE.CylinderGeometry(0.08, 1.0, 4.6, 6, 1), new THREE.CylinderGeometry(0.22, 1.0, 3.0, 5, 1), new THREE.CylinderGeometry(0.02, 1.0, 6.4, 7, 1)];
    var pillars = [];
    function pillar(x, y0, z, rad, h, lean, rz, matIdx, geoIdx) {
      var m = new THREE.Mesh(geos[geoIdx || 0], matIdx ? rock2 : rock); m.position.set(x, y0 + h * 0.5, z); m.scale.set(rad, h / 4.6, rad); m.rotation.z = lean || 0; m.rotation.y = rz || 0; scene.add(m); pillars.push(m); return m;
    }
    for (var k = 0; k < tr.count; k += 3) {
      [-1, 1].forEach(function (sd) {
        if (r() < 0.24) return;
        var off = sd * (tr.width + tr.runoff + 160 + r() * 280);
        var p = tr.pointAt(k, 0), nn = tr.Nrm[k];
        var px = p[0] + nn[0] * off + (r() - 0.5) * 100, pz = p[2] + nn[1] * off + (r() - 0.5) * 100;
        var h = 80 + Math.pow(r(), 1.7) * 520; pillar(px, groundY - 6, pz, 18 + r() * 36 + h * 0.035, h, sd * (0.02 + r() * 0.16), r() * TAU, r() > 0.5 ? 1 : 0, r() > 0.6 ? 1 : 0);
      });
    }
    // 岩柱簇 + 熔岩热缝
    for (var cI = 0; cI < 30; cI++) {
      var si = Math.floor(r() * tr.count), sd2 = r() < 0.5 ? -1 : 1, off2 = sd2 * (tr.width + tr.runoff + 210 + r() * 480);
      var cp = tr.pointAt(si, 0), cn = tr.Nrm[si]; var ax = cp[0] + cn[0] * off2, az = cp[2] + cn[1] * off2;
      var mh = 220 + r() * 560, mr = 42 + r() * 62; pillar(ax, groundY - 8, az, mr, mh, sd2 * 0.08, r() * TAU, 0, 1);
      var cnt = 2 + Math.floor(r() * 3);
      for (var j = 0; j < cnt; j++) {
        var a2 = r() * TAU, dd = 45 + r() * 70, h2 = 120 + r() * mh * 0.55;
        pillar(ax + Math.cos(a2) * dd, groundY - 4, az + Math.sin(a2) * dd, 22 + r() * 32, h2, Math.cos(a2) * (0.12 + r() * 0.24), r() * TAU, 0, r() > 0.5 ? 0 : 1);
      }
    }
    // 远景巨型火山锥：自制环形截面火山体
    function volcano(x, z, radius, height, tint) {
      var seg = 26, rings = 10, g = new THREE.Geometry(), mat = new THREE.MeshPhongMaterial({ color: tint, emissive: 0x1c0704, ambient: 0x221010, specular: 0xff8844, shininess: 18 });
      for (var iy = 0; iy <= rings; iy++) {
        var t = iy / rings, rr = radius * Math.pow(1 - t, 1.5) * (1 + 0.09 * Math.sin(t * 34 + x)), yy = groundY + t * height;
        for (var ia = 0; ia < seg; ia++) { var a = ia / seg * TAU, rough = 1 + 0.10 * Math.sin(ia * 3.1 + iy * 1.7 + x); g.vertices.push(new THREE.Vector3(x + Math.cos(a) * rr * rough, yy + rr * 0.06 * Math.sin(ia * 2.3 + iy), z + Math.sin(a) * rr * rough)); }
      }
      for (var r2 = 0; r2 < rings; r2++) for (var j2 = 0; j2 < seg; j2++) { var j3 = (j2 + 1) % seg, a0 = r2 * seg + j2, a1 = r2 * seg + j3, b0 = (r2 + 1) * seg + j2, b1 = (r2 + 1) * seg + j3; g.faces.push(new THREE.Face3(a0, a1, b0)); g.faces.push(new THREE.Face3(a1, b1, b0)); }
      g.computeFaceNormals(); g.computeVertexNormals();
      var mesh = new THREE.Mesh(g, mat); mesh.doubleSided = true; scene.add(mesh);
      // 火山口亮线（熔岩溢出口）
      var glow = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.085, radius * 0.028, 8, 24), new THREE.MeshBasicMaterial({ color: 0xff8a2a, fog: false }));
      glow.position.set(x, groundY + height + 2, z); glow.rotation.x = PI / 2; scene.add(glow);
      return mesh;
    }
    volcano(-3900, -1200, 1250, 1380, 0x1c0d10); volcano(4200, 600, 1600, 1720, 0x160b0e); volcano(900, 4700, 1900, 1950, 0x1d0d0e); volcano(-2800, 3900, 1050, 1100, 0x201014);

    // 赛道下熔岩桥墩
    var supportMat = new THREE.MeshPhongMaterial({ color: 0x2a1414, emissive: 0x1d0804, ambient: 0x231111, specular: 0xff7744, shininess: 30 });
    for (var pk = 5; pk < tr.count; pk += 10) {
      [-1, 1].forEach(function (sd) {
        var pos = tr.pointAt(pk, sd * (tr.width * 0.55));
        var hh = Math.max(30, pos[1] - 24 - groundY);
        var m = new THREE.Mesh(new THREE.CylinderGeometry(16, 30, hh, 6, 1), supportMat); m.position.set(pos[0], groundY + hh / 2, pos[2]); m.rotation.z = sd * 0.04; scene.add(m);
        // 桥墩上的炽热裂纹光带
        var band = new THREE.Mesh(new THREE.CubeGeometry(34, 5, 34), new THREE.MeshBasicMaterial({ color: 0xff7a22, fog: false })); band.position.set(pos[0], pos[1] - 58, pos[2]); scene.add(band);
      });
    }
    // 上升余烬：复用粒子系统
    var eg = new THREE.Geometry(); for (var e = 0; e < 520; e++) eg.vertices.push(new THREE.Vector3((r() - 0.5) * 5600, groundY + r() * 1500, (r() - 0.5) * 5600));
    var emat = new THREE.ParticleBasicMaterial({ size: 2.4, map: softDiscTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75, color: 0xff8a2a }); emat.fog = false;
    var embers = new THREE.ParticleSystem(eg, emat); embers.frustumCulled = false; scene.add(embers);

    return function (time, dt) {
      var t = time * 0.001;
      ltex.offset.x = t * 0.004; ltex.offset.y = t * 0.006;
      embers.position.y = Math.sin(t * 0.35) * 160;
      emat.opacity = 0.72 + 0.22 * Math.sin(t * 2.1);
    };
  }

  /* ============================================================
   * 场景主题 C：SOLARIS RING · 霞光天环
   * ============================================================ */
  function cloudTexture() {
    var c = canvas(512, 512), x = c.getContext('2d'), r = rng(3477);
    var bg = x.createLinearGradient(0, 0, 0, 512); bg.addColorStop(0, '#38244f'); bg.addColorStop(0.45, '#6d3d7a'); bg.addColorStop(0.72, '#c96687'); bg.addColorStop(1, '#ffb27a'); x.fillStyle = bg; x.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 160; i++) {
      var px = r() * 512, py = r() * 512, rad = 25 + r() * 100;
      var g = x.createRadialGradient(px, py, 0, px, py, rad); var warm = r() > 0.35;
      g.addColorStop(0, warm ? 'rgba(255,225,205,0.22)' : 'rgba(180,145,230,0.20)'); g.addColorStop(0.6, warm ? 'rgba(255,175,150,0.08)' : 'rgba(140,120,220,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    return textureFromCanvas(c, true);
  }

  function solarisWorld(tr, scene, ctx, quality) {
    var def = tr.def, th = def.theme, r = rng(8842), anim = { time: 0 };
    var groundY = th.groundY;
    var ctex = cloudTexture(); ctex.repeat.set(7, 7);
    var clouds = new THREE.Mesh(new THREE.PlaneGeometry(34000, 34000), new THREE.MeshBasicMaterial({ map: ctex, fog: true })); clouds.rotation.x = -PI / 2; clouds.position.y = groundY; clouds.doubleSided = true; clouds.visible = false; scene.add(clouds);
    anim.cloudTex = ctex;

    // ---- 浮空圣环 / 环形轨道站 ----
    var gold = new THREE.MeshPhongMaterial({ color: 0xffce7a, ambient: 0x6a4a2a, emissive: 0x704016, specular: 0xfff0d0, shininess: 110 });
    var roseGold = new THREE.MeshPhongMaterial({ color: 0xffa8c6, ambient: 0x5a3a4a, emissive: 0x6a2246, specular: 0xffe0ee, shininess: 90 });
    var pearl = new THREE.MeshPhongMaterial({ color: 0xffeadf, ambient: 0x5a4a52, emissive: 0x64434c, specular: 0xffffff, shininess: 105 });
    var violetMat = new THREE.MeshPhongMaterial({ color: 0x7762c2, ambient: 0x3a3260, emissive: 0x2c1a68, specular: 0xe0d0ff, shininess: 80 });
    var glowWarm = new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false });
    var glowRose = new THREE.MeshBasicMaterial({ color: 0xff7fae, fog: false });
    var rings = [];
    function ringAt(x, y, z, R, tube, rx, ry, rz, mat, withEmbers) {
      var group = new THREE.Object3D(); group.position.set(x, y, z);
      var m = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 10, 52), mat); m.rotation.x = rx; m.rotation.z = rz; group.add(m);
      // 内圈细光带与若干悬浮小环
      var m2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.84, tube * 0.32, 8, 44), withEmbers === 'rose' ? glowRose : glowWarm); m2.rotation.x = rx; m2.rotation.z = rz; group.add(m2);
      if (R > 150) {
        for (var k = 0; k < 3; k++) {
          var a = k * TAU / 3 + R * 0.01;
          var bead = new THREE.Mesh(new THREE.SphereGeometry(tube * 2.8, 12, 10), mat === roseGold ? glowRose : glowWarm);
          bead.position.set(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, 0); group.add(bead);
        }
      }
      group.rotation.y = ry; scene.add(group); rings.push({ g: group, baseY: y, phase: r() * TAU, spin: (r() - 0.5) * 0.12, rx: rx }); return group;
    }
    // 沿路两侧：不同大小的环，错落悬浮
    for (var k = 0; k < tr.count; k += 7) {
      var sd = (k / 7) % 2 === 0 ? 1 : -1;
      var off = sd * (tr.width + tr.runoff + 340 + r() * 480);
      var p = tr.pointAt(k, 0), nn = tr.Nrm[k];
      var px = p[0] + nn[0] * off, pz = p[2] + nn[1] * off;
      var R = 0.0;
      px = p[0] + nn[0] * off;
      pz = p[2] + nn[1] * off;
      var idxS = k;
      var base = tr.pointAt(idxS, 0);
      var px = base[0] + nn[0] * off;
      var pz = base[2] + nn[1] * off;
      var R = 85 + r() * 175; R = ((k / 7) % 3 === 0) ? 200 + r() * 150 : R;
      var yy = p[1] + 120 + r() * 190;
      ringAt(px, yy, pz, R, 7 + R * 0.045, PI / 2 + (r() - 0.5) * 0.45, r() * TAU + (r() - 0.5) * 1.2, (r() - 0.5) * 0.3, r() > 0.45 ? gold : (r() > 0.55 ? roseGold : pearl), r() > 0.5 ? 'rose' : 'warm');
    }
    // 远景巨型环：城市天际线级别的雕塑
    ringAt(-4350, 1150, -1800, 1050, 34, 1.15, 0.55, 0.24, gold, 'warm');
    ringAt(4200, 1680, 3200, 1400, 46, 1.32, -0.6, -0.18, pearl, 'rose');
    ringAt(2400, 820, -4800, 760, 27, 1.26, 1.0, 0.3, roseGold, 'rose');
    ringAt(-3000, 1850, 4400, 1250, 38, 1.05, -0.25, 0.4, gold, 'warm');

    // ---- 白金方尖碑 / 光柱 ----
    var geos = [new THREE.CylinderGeometry(0.48, 1.0, 9.0, 4, 1), new THREE.CylinderGeometry(0.08, 1.0, 9.0, 4, 1), new THREE.CylinderGeometry(0.7, 1.0, 7.0, 6, 1)];
    var lights = [];
    function spire(x, y0, z, rad, h, rot, matIdx, geoIdx) {
      var m = new THREE.Mesh(geos[geoIdx || 0], matIdx === 0 ? pearl : matIdx === 1 ? violetMat : roseGold); m.position.set(x, y0 + h * 0.5, z); m.scale.set(rad, h / 9.0, rad); m.rotation.y = rot || 0; scene.add(m);
      // 塔尖与光带
      var tip = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.48, 12, 10), matIdx === 2 ? glowRose : glowWarm); tip.position.set(x, y0 + h + rad * 0.14, z); scene.add(tip); lights.push(tip);
      return m;
    }
    for (var k2 = 0; k2 < tr.count; k2 += 6) {
      [-1, 1].forEach(function (sdd) {
        if (r() < 0.38) return;
        var off2 = sdd * (tr.width + tr.runoff + 195 + r() * 260);
        var p2 = tr.pointAt(k2, 0), n2 = tr.Nrm[k2]; var px2 = p2[0] + n2[0] * off2, pz2 = p2[2] + n2[1] * off2;
        var hh = (r() < 0.25 ? 420 + r() * 330 : 110 + r() * 220);
        spire(px2, groundY + 40, pz2, 12 + hh * 0.045, hh, r() * TAU, r() < 0.5 ? 0 : (r() < 0.6 ? 2 : 1), r() < 0.65 ? 0 : (r() < 0.7 ? 1 : 2));
      });
    }
    // 远处巨型白金塔群
    for (var g = 0; g < 22; g++) {
      var ang = g / 22 * TAU + r() * 0.2, dist = 2700 + r() * 1500;
      spire(Math.cos(ang) * dist, groundY + 80, Math.sin(ang) * dist, 55 + r() * 65, 650 + r() * 850, r() * TAU, r() < 0.6 ? 0 : 1, g % 3 === 0 ? 2 : 1);
    }
    // 桥墩：细长的紫金支柱 + 底部金环
    for (var pk = 5; pk < tr.count; pk += 10) {
      [-1, 1].forEach(function (sd) {
        var pos = tr.pointAt(pk, sd * (tr.width * 0.53)); var hh = Math.max(40, pos[1] - 26 - (groundY + 40));
        var col = new THREE.Mesh(new THREE.CylinderGeometry(9, 15, hh, 8, 1), violetMat); col.position.set(pos[0], groundY + 40 + hh / 2, pos[2]); scene.add(col);
        var collar = new THREE.Mesh(new THREE.TorusGeometry(23, 5.5, 8, 20), gold); collar.position.set(pos[0], pos[1] - 70, pos[2]); collar.rotation.x = PI / 2; scene.add(collar);
      });
    }
    // 金色光尘粒子
    var pg = new THREE.Geometry(); for (var pidx = 0; pidx < 420; pidx++) pg.vertices.push(new THREE.Vector3((r() - 0.5) * 5600, groundY + 80 + r() * 1500, (r() - 0.5) * 5600));
    var pmat = new THREE.ParticleBasicMaterial({ size: 2.8, map: softDiscTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, color: 0xffd9a0 }); pmat.fog = false;
    var dust = new THREE.ParticleSystem(pg, pmat); dust.frustumCulled = false; scene.add(dust);

    return function (time, dt) {
      var t = time * 0.001;
      ctex.offset.x = t * 0.0035; ctex.offset.y = t * 0.002;
      for (var i = 0; i < rings.length; i++) { var rr = rings[i]; rr.g.position.y = rr.baseY + Math.sin(t * 0.32 + rr.phase) * 22; rr.g.rotation.y += dt * 0.00022 * (i % 3 + 1) * (i % 2 ? 1 : -1); }
      for (var l = 0; l < lights.length; l++) { var s = 1 + 0.2 * Math.sin(t * 2.0 + l * 1.3); lights[l].scale.set(s, s, s); }
      dust.position.y = Math.sin(t * 0.28) * 45;
    };
  }

  /* ============================================================
   *  赛道定义与通用构建器
   * ============================================================ */
  function radial(profile) {
    var n = profile.length, pts = [];
    for (var i = 0; i < n; i++) { var a = i / n * TAU; pts.push([profile[i] * Math.cos(a), profile[i] * Math.sin(a)]); }
    return pts;
  }

  var DEFS = {
    aurora: {
      id: 'aurora', name: 'AURORA VEIL', cn: '极光冰原', index: '02', order: 2, width: 82, runoff: 22, seed: 1207,
      profile: [2050, 1950, 1600, 1400, 1600, 1900, 1950, 1550, 1200, 1200, 1550, 1900],
      elev: { base: 62, terms: [[22, 2, -0.7], [9, 3, 0.4]] }, pads: [0.085, 0.405, 0.735],
      weather: '极光 / 冰原', lengthKm: '约 3.7 km', descent: '高速流畅', accentCss: '#63e8ff',
      theme: {
        seed: 1207, roadBase: '#12314f', roadEdge: '#0a1b31', roadMid: '#1a4466', roadLine: 0x63e8ff, accent: 0x67e8ff, accent2: 0xa477ff,
        specular: 0xbfeaff, shininess: 88, emissive: 0x062033, roadMotif: 'ice', mark: 0x7fe9ff, speck: 0xd6f6ff,
        sky: { zenith: 0x02040d, horizon: 0x08243a, accent: 0x22d6c4, accent2: 0x7a48f0, sunDir: [0, 0.2, 1], shader: SKY_AURORA_FS },
        ambient: 0x16263c, sun: 0xcfe2ff, sunIntensity: 0.85, sunPos: [-3600, 5200, -2400], fogColor: 0x040c18, fogNear: 1500, fogFar: 8800,
        groundY: -58, rail: 0x5cf2ff, railDim: 0x3f7fff, skirt: 0x0b1d34, apron: 0x0c1d31, bloom: 0.42, vignette: 0x2a5a9a, gateTitle: '极光冰原', gateSub: 'AURORA VEIL  //  YGR CIRCUIT 02'
      }
    },
    ember: {
      id: 'ember', name: 'EMBER RIFT', cn: '熔核裂谷', index: '03', order: 3, width: 82, runoff: 22, seed: 5521,
      profile: [1800, 1900, 1700, 1350, 1350, 1600, 2000, 1850, 1550, 1650, 1900, 1950],
      elev: { base: 372, terms: [[52, 2, 0.55], [17, 3, -0.2]] }, pads: [0.09, 0.385, 0.705, 0.875],
      weather: '熔岩 / 火山灰', lengthKm: '约 3.8 km', descent: '技术型多弯', accentCss: '#ff9a4d',
      theme: {
        seed: 5521, roadBase: '#301a17', roadEdge: '#1a0d0d', roadMid: '#43231b', roadLine: 0xff8a3d, accent: 0xff8a24, accent2: 0xffd06a, crack: 0xff5a1a,
        specular: 0xffb07a, shininess: 96, emissive: 0x1e0a04, roadMotif: 'lava', mark: 0xffa23d, speck: 0xffd2a0,
        sky: { zenith: 0x050203, horizon: 0x2c090b, accent: 0xc23a12, accent2: 0xff9a3d, sunDir: [0.22, 0.055, 0.97], shader: SKY_EMBER_FS },
        ambient: 0x2a1310, sun: 0xffb080, sunIntensity: 0.95, sunPos: [2600, 3200, 4200], fogColor: 0x120506, fogNear: 1500, fogFar: 9000,
        groundY: -36, rail: 0xff8a24, railDim: 0xff3b2f, skirt: 0x1a0c0c, apron: 0x1b0e0d, bloom: 0.50, vignette: 0x8f2c1c, gateTitle: '熔核裂谷', gateSub: 'EMBER RIFT  //  YGR CIRCUIT 03'
      }
    },
    solaris: {
      id: 'solaris', name: 'SOLARIS RING', cn: '霞光天环', index: '04', order: 4, width: 82, runoff: 22, seed: 8842,
      profile: [1950, 1700, 1350, 1400, 1750, 1950, 1800, 1400, 1300, 1600, 1950, 1850, 1650, 1750],
      elev: { base: 540, terms: [[42, 2, -0.9], [16, 3, 0.5]] }, pads: [0.078, 0.37, 0.64, 0.9],
      weather: '晚霞 / 云海', lengthKm: '约 3.8 km', descent: '高速 + 节奏弯', accentCss: '#ffc56b',
      theme: {
        seed: 8842, roadBase: '#2b1f50', roadEdge: '#181130', roadMid: '#3b2868', roadLine: 0xffc46b, accent: 0xffc46b, accent2: 0xff7fae,
        specular: 0xffd9e8, shininess: 105, emissive: 0x160c2a, roadMotif: 'sun', mark: 0xffd58a, speck: 0xfff0e0,
        sky: { zenith: 0x0a0828, horizon: 0xf58d58, accent: 0xd94f7e, accent2: 0x54288f, sunDir: [-0.27, 0.075, 0.96], shader: SKY_SOLARIS_FS },
        ambient: 0x2f2438, sun: 0xffe0c0, sunIntensity: 1.0, sunPos: [-2400, 3200, 5000], fogColor: 0x24182f, fogNear: 2000, fogFar: 10500,
        groundY: 40, rail: 0xffc86e, railDim: 0xff86b0, skirt: 0x1b1530, apron: 0x201636, bloom: 0.44, vignette: 0x82416e, gateTitle: '霞光天环', gateSub: 'SOLARIS RING  //  YGR CIRCUIT 04'
      }
    }
  };

  function makeTrack(def) {
    var T = {
      lib: null, materials: {}, name: def.name, def: def, trackId: def.id,
      spawn: { x: 0, y: 0, z: 0 }, spawnRotation: { x: 0, y: 0, z: 0 },
      checkpoints: { list: [0, 1, 2], start: 0, last: 2 }, analyser: null, pixelRatio: RATIO,
      load: function (opts, quality) {
        // 复用原版资源清单：HUD 贴图 / 音效 / 粒子贴图。新赛道不渲染原版几何与贴图。
        tracks.Cityscape.load.call(this, opts, quality);
      },
      buildMaterials: function (quality) {},
      buildScenes: function (ctx, quality) {
        var tr = sampleTrack(def); this.tr = tr;
        this.materials = {};
        this.analyser = buildCollision(tr);
        var heightMap = buildHeight(tr);
        var sp = tr.pointAt(0, 0); this.spawn = { x: sp[0], y: sp[1] + 0.2, z: sp[2] };
        this.spawnRotation = { x: 0, y: 0, z: 0 };

        // ---- 天空 ----
        makeSky(ctx, def.theme.sky);

        // ---- 主场景 ----
        var camera = new THREE.PerspectiveCamera(70, ctx.width / ctx.height, 1, 60000);
        var scene = new THREE.Scene();
        scene.add(camera);
        scene.fog = new THREE.Fog(def.theme.fogColor, def.theme.fogNear, def.theme.fogFar);
        scene.add(new THREE.AmbientLight(def.theme.ambient));
        var sun = new THREE.DirectionalLight(def.theme.sun, def.theme.sunIntensity, 30000);
        sun.position.set(def.theme.sunPos[0], def.theme.sunPos[1], def.theme.sunPos[2]); sun.lookAt(new THREE.Vector3()); scene.add(sun);
        if (quality > 2) {
          // r53 的物理着色路径要求启用阴影贴图时至少有一盏投射阴影的灯
          sun.castShadow = true;
          sun.shadowCameraNear = 50; sun.shadowCameraFar = camera.far * 2;
          sun.shadowCameraRight = 3600; sun.shadowCameraLeft = -3600; sun.shadowCameraTop = 3600; sun.shadowCameraBottom = -3600;
          sun.shadowBias = 0.0001; sun.shadowDarkness = 0.55; sun.shadowMapWidth = 2048; sun.shadowMapHeight = 2048;
        }

        // ---- 赛艇 ----
        var craftId = ctx.craftId || 'feisar';
        var ship, thrusters = null;
        if (craftId === 'feisar') {
          // 原版 FEISAR 模型 + 原版高光材质，保持经典手感与外观
          // 各画质档都加载了 diffuse；用标准 Phong 材质可避免低画质清单缺少 specular/normal 时取到 undefined
          var fm = new THREE.MeshPhongMaterial({ map: this.lib.get('textures', 'ship.feisar.diffuse'), ambient: 0xffffff, color: 0xffffff, specular: 0x99aacc, shininess: 55 });
          ship = ctx.createMesh(scene, this.lib.get('geometries', 'ship.feisar'), sp[0], sp[1] + 0.2, sp[2], fm);
          var booster = ctx.createMesh(ship, this.lib.get('geometries', 'booster'), 0, 0.665, -3.8, new THREE.MeshBasicMaterial({ map: this.lib.get('textures', 'booster.diffuse'), transparent: true }));
          booster.depthWrite = false;
          var boosterSprite = new THREE.Sprite({ map: this.lib.get('textures', 'booster.sprite'), blending: THREE.AdditiveBlending, useScreenCoordinates: false, color: 0xffffff });
          boosterSprite.scale.set(0.02, 0.02, 0.02); boosterSprite.mergeWith3D = false; booster.add(boosterSprite);
          var boosterLight = new THREE.PointLight(def.theme.rail, 4.0, 60); boosterLight.position.set(0, 0.665, -4); if (quality > 0) ship.add(boosterLight);
          ctx._origBoost = { booster: booster, boosterSprite: boosterSprite, boosterLight: boosterLight };
        } else {
          ship = bkcore.hexgl.buildCraft(craftId); ship.position.set(sp[0], sp[1] + 0.2, sp[2]);
          scene.add(ship);
          thrusters = ship.thrusters || [];
          // 尾焰点光源（直接挂在 ship 上，随根矩阵运动）
          // 尾焰发光由自发光网格 + Bloom 表现；不再附加点光源，避免在低机位路面上产生大片镜面高光
          var bl = new THREE.PointLight(def.theme.rail, 0.0, 1); bl.position.set(0, 0.55, -4.3);
          ctx._proceduralLight = bl;
          ctx._origBoost = null;
        }

        var shipControls = new bkcore.hexgl.ShipControls(ctx);
        shipControls.collisionMap = this.analyser; shipControls.collisionPixelRatio = RATIO; shipControls.collisionDetection = true;
        shipControls.heightMap = heightMap; shipControls.heightPixelRatio = RATIO; shipControls.heightBias = 4.65; shipControls.heightScale = 10.0;
        shipControls.control(ship); ctx.components.shipControls = shipControls; ctx.tweakShipControls();
        // 座驾手感倍率在 HexGL.tweakShipControls() 中统一应用（含原版夜行线）

        var fxParams = { scene: scene, shipControls: shipControls, booster: ctx._origBoost ? ctx._origBoost.booster : null, boosterSprite: ctx._origBoost ? ctx._origBoost.boosterSprite : null, boosterLight: ctx._origBoost ? ctx._origBoost.boosterLight : (ctx._proceduralLight || null), boosters: thrusters, useParticles: false };
        // r53 的 ShipEffects 粒子池挂在原创赛艇的 Object3D 根节点上会放大成光斑；新赛道改用各自的主题粒子
        fxParams.useParticles = false;
        ctx.components.shipEffects = new bkcore.hexgl.ShipEffects(fxParams);

        // ---- 赛道表面材质 ----
        function phong(opt) { var m = new THREE.MeshPhongMaterial(opt); return m; }
        var roadTex = roadTexture(def.theme);
        // 低视角长路面 + r53 物理着色会产生大块白色镜面高光；新赛道用低镜面哑光漆面，让纹理与光轨承担主要观感
        var matRoad = new THREE.MeshLambertMaterial({ map: roadTex, color: 0x8fa9c4, ambient: 0x4d5a6c, emissive: def.theme.emissive });
        var matApron = phong({ color: def.theme.apron, ambient: 0x333344, specular: def.theme.specular, shininess: 40, emissive: def.theme.emissive });
        var matSkirt = phong({ color: def.theme.skirt, ambient: 0x222233, specular: 0x8899bb, shininess: 50 });
        var matRail = new THREE.MeshBasicMaterial({ color: def.theme.rail, fog: false });
        var matRailDim = new THREE.MeshBasicMaterial({ color: def.theme.railDim, fog: false });
        var dashT = dashTexture();
        var matEnergy = new THREE.MeshBasicMaterial({ map: dashT, color: def.theme.railDim || 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        var matEnergyInner = new THREE.MeshBasicMaterial({ map: dashT, color: def.theme.accent, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        tr.dashTexture = dashT;

        function add(geom, mat, doubleSided) { var m = new THREE.Mesh(geom, mat); if (doubleSided) m.doubleSided = true; scene.add(m); if (quality > 2 && mat !== matRail && mat !== matRailDim && mat !== matEnergy) { m.receiveShadow = true; } return m; }
        var W = tr.width, runoff = tr.runoff;
        add(ribbon(tr, W + runoff, -(W + runoff), -1.0, 0, 1, 1000), matApron, true).receiveShadow = true;
        add(ribbon(tr, W, -W, 0.0, 0, 3, def.id === 'aurora' ? 105 : 118), matRoad, true).receiveShadow = true;
        // 路沿高光条
        // 两侧宽路缘石：横跨 W+runoff-22 .. W+runoff，覆盖碰撞图的可行驶边界，亮暗交替清晰标示能跑的区域
        var curbTex = curbTexture(def.theme);
        var matCurb = new THREE.MeshBasicMaterial({ map: curbTex, fog: false });
        add(ribbon(tr, W + runoff, W + runoff - 22, 1.0, 0, 1, 46), matCurb, true);
        add(ribbon(tr, -(W + runoff), -(W + runoff - 22), 1.0, 0, 1, 46), matCurb, true);
        // 内侧能量车道
        add(ribbon(tr, W * 0.74 + 3.4, W * 0.74 - 3.4, 0.9, 0, 1, 150), matEnergy, true);
        add(ribbon(tr, -(W * 0.74 + 3.4), -(W * 0.74 - 3.4), 0.9, 0, 1, 150), matEnergy, true);
        // 内侧细光轨（与外侧粗细呼应）
        add(ribbon(tr, W * 0.44 + 1.9, W * 0.44 - 1.9, 0.85, 0, 1, 105), matEnergyInner, true);
        add(ribbon(tr, -(W * 0.44 + 1.9), -(W * 0.44 - 1.9), 0.85, 0, 1, 105), matEnergyInner, true);
        // 中央双轨
        add(ribbon(tr, 4.0, 1.2, 0.85, 0, 1, 92), matEnergyInner, true);
        add(ribbon(tr, -1.2, -4.0, 0.85, 0, 1, 92), matEnergyInner, true);
        // 桥 skirt（两侧垂直侧面）
        add(wall(tr, W + runoff, -1.0, -34, 120, false), matSkirt, true);
        add(wall(tr, -(W + runoff), -1.0, -34, 120, true), matSkirt, true);
        // 底部轮廓光
        var underMat = new THREE.MeshBasicMaterial({ color: def.theme.railDim, transparent: true, opacity: 0.55, fog: false });
        add(ribbon(tr, W + runoff + 2, W + runoff - 2, -34, 0, 1, 300), underMat, true);
        add(ribbon(tr, -(W + runoff + 2), -(W + runoff - 2), -34, 0, 1, 300), underMat, true);
        // （加色垂直光墙在低机位近距离会放大成整屏光斑，已用路沿硬质护栏 + 底部轮廓光替代）

        // ---- 加速带视觉：发光箭头（与碰撞图红色区域重合）----
        var padGroup = new THREE.Object3D(); scene.add(padGroup);
        var padTex = canvas(256, 256), pctx = padTex.getContext('2d');
        pctx.clearRect(0, 0, 256, 256);
        for (var a = 0; a < 3; a++) {
          var yy0 = 52 + a * 60; pctx.strokeStyle = 'rgba(255,255,255,' + (0.95 - a * 0.22) + ')'; pctx.lineWidth = 15; pctx.lineJoin = 'miter';
          pctx.beginPath(); pctx.moveTo(48, yy0 + 28); pctx.lineTo(128, yy0); pctx.lineTo(208, yy0 + 28); pctx.stroke();
        }
        var padMap = textureFromCanvas(padTex, true);
        var padMat = new THREE.MeshBasicMaterial({ map: padMap, color: def.theme.rail, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        tr.pads.forEach(function (pd) {
          var i = pd.i, p = tr.pointAt(i, 0), tx = tr.T[i][0], tz = tr.T[i][1], len = 330;
          var pg = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(120, W * 0.76), len), padMat); pg.rotation.x = -PI / 2; pg.rotation.z = -Math.atan2(tz, tx) - PI / 2; pg.position.set(p[0], p[1] + 1.0, p[2]); pg.doubleSided = true; padGroup.add(pg);
        });
        tr.padTex = padMap;

        // ---- 主题景观 + 门 ----
        var worldUpdate;
        if (def.id === 'aurora') worldUpdate = iceWorld(tr, scene, ctx, quality);
        else if (def.id === 'ember') worldUpdate = emberWorld(tr, scene, ctx, quality);
        else worldUpdate = solarisWorld(tr, scene, ctx, quality);
        // 起点门 + 两个分段门
        gate(ctx, tr, scene, 1, def.theme.gateTitle, def.theme.gateSub, def.theme.rail, def.accentCss, true);
        gate(ctx, tr, scene, tr.indexAt(0.335) + 3, 'SECTOR 01', def.name + '  //  SPLIT 01', def.theme.railDim, def.accentCss, false);
        gate(ctx, tr, scene, tr.indexAt(0.668) + 3, 'SECTOR 02', def.name + '  //  SPLIT 02', def.theme.railDim, def.accentCss, false);

        // ---- 相机 ----
        ctx.components.cameraChase = new bkcore.hexgl.CameraChase({ target: ship, camera: camera, cameraCube: ctx.manager.get('sky').camera, lerp: 0.5, yoffset: 10.5, zoffset: 13.5, viewOffset: 14.5 });

        var self = T;
        ctx.manager.add('game', scene, camera, function (delta, renderer) {
          if (delta > 25 && this.objects.lowFPS < 1000) this.objects.lowFPS++;
          var dt = delta / 16.6; this.objects.time += delta;
          this.objects.components.shipControls.update(dt);
          this.objects.components.shipEffects.update(dt);
          this.objects.components.cameraChase.update(dt, this.objects.components.shipControls.getSpeedRatio());
          // 材质动画
          var mt = this.objects.time;
          tr.dashTexture.offset.y = (mt * 0.0016) % 1;
          tr.padTex.offset.y = (-mt * 0.0022) % 1;
          worldUpdate(mt, delta);
          this.objects.composers.game.render(dt);
          if (this.objects.hud) this.objects.hud.update(this.objects.components.shipControls.getRealSpeed(100), this.objects.components.shipControls.getRealSpeedRatio(), this.objects.components.shipControls.getShield(100), this.objects.components.shipControls.getShieldRatio());
          if (this.objects.components.shipControls.getShieldRatio() < 0.2) this.objects.extras.vignetteColor.setHex(window.YG ? YG.c('danger', 0xff3355) : 0xff3355);
          else this.objects.extras.vignetteColor.setHex(def.theme.vignette || def.theme.railDim);
        }, { components: ctx.components, composers: ctx.composers, extras: ctx.extras, quality: quality, hud: ctx.hud, time: 0.0, lowFPS: 0 });
      }
    };
    T.points = radial(def.profile);
    return T;
  }

  /* 将 HUD 的六边形暗角着色到主题色：原版的 hex 贴图是灰白，颜色直接由 uniforms.color 控制，无需改 */
  tracks.AuroraVeil = makeTrack(DEFS.aurora); tracks.AuroraVeil.def.points = tracks.AuroraVeil.points;
  tracks.EmberRift = makeTrack(DEFS.ember); tracks.EmberRift.def.points = tracks.EmberRift.points;
  tracks.SolarisRing = makeTrack(DEFS.solaris); tracks.SolarisRing.def.points = tracks.SolarisRing.points;
  bkcore.hexgl.trackDefs = DEFS;
})();
