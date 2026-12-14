/* ============================================================
 * VANTA — VantaShips.js
 * 三台原创反重力赛艇的运行时建模（VESPER / LYRA / NOVA）。
 * 纯 Three.js r53 Geometry，无外部模型文件；FEISAR MK II 保留原版。
 * 每台赛艇由放样机身、侧舱、后掠翼、垂尾、座舱与推进器组成，
 * 并通过 bkcore.hexgl.crafts[id].tune 提供少量手感差异。
 * ============================================================ */
var bkcore = bkcore || {};
bkcore.hexgl = bkcore.hexgl || {};

(function () {
  var PI = Math.PI, TAU = PI * 2;
  var crafts = bkcore.hexgl.crafts = bkcore.hexgl.crafts || {};

  function extend(dst, src) { for (var k in src) if (src.hasOwnProperty(k)) dst[k] = src[k]; return dst; }
  function phong(color, specular, shininess, extra) {
    return new THREE.MeshPhongMaterial(extend({ color: color, ambient: 0x2a2a2a, specular: specular === undefined ? 0xffffff : specular, shininess: shininess === undefined ? 70 : shininess }, extra || {}));
  }
  function glowMat(color) { return new THREE.MeshBasicMaterial({ color: color, fog: false }); }
  function addMesh(parent, geometry, material, pos, rot, scl, doubleSided) {
    var m = new THREE.Mesh(geometry, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) m.scale.set(scl[0], scl[1], scl[2]);
    if (doubleSided) m.doubleSided = true;
    parent.add(m);
    return m;
  }

  /* ---------- 机身放样：沿 z 轴排列椭圆截面，生成平滑封闭外壳 ---------- */
  function loftGeometry(stations, N, opt) {
    opt = opt || {};
    var g = new THREE.Geometry();
    var power = opt.power || 1.0;
    for (var i = 0; i < stations.length; i++) {
      var s = stations[i], cx = s.x || 0;
      for (var j = 0; j < N; j++) {
        var a = j / N * TAU + (opt.phase || 0);
        var ca = Math.cos(a), sa = Math.sin(a);
        if (power !== 1.0) { ca = (ca < 0 ? -1 : 1) * Math.pow(Math.abs(ca), power); sa = (sa < 0 ? -1 : 1) * Math.pow(Math.abs(sa), power); }
        g.vertices.push(new THREE.Vector3(cx + s.w * ca, s.y + s.h * sa, s.z));
      }
    }
    for (var r = 0; r < stations.length - 1; r++) {
      for (var k = 0; k < N; k++) {
        var a0 = r * N + k, a1 = r * N + (k + 1) % N, b0 = (r + 1) * N + k, b1 = (r + 1) * N + (k + 1) % N;
        g.faces.push(new THREE.Face3(a0, b0, a1));
        g.faces.push(new THREE.Face3(a1, b0, b1));
      }
    }
    g.computeFaceNormals();
    g.computeVertexNormals();
    return g;
  }

  /* ---------- 后掠翼/鸭翼：沿展向给出每个切片的 前缘z / 后缘z / 厚度 / 高度 ---------- */
  function wingGeometry(sections, mirror) {
    var g = new THREE.Geometry();
    function V(x, y, z) { return new THREE.Vector3(mirror ? -x : x, y, z); }
    function tri(a, b, c) {
      var base = g.vertices.length;
      g.vertices.push(a, b, c);
      if (mirror) g.faces.push(new THREE.Face3(base, base + 2, base + 1));
      else g.faces.push(new THREE.Face3(base, base + 1, base + 2));
    }
    function quad(a, b, c, d) { tri(a, b, c); tri(a, c, d); }
    for (var i = 0; i < sections.length - 1; i++) {
      var A = sections[i], B = sections[i + 1];
      var aft = V(A.x, A.y + A.t, A.zf), abt = V(A.x, A.y + A.t, A.zb), afb = V(A.x, A.y - A.t, A.zf), abb = V(A.x, A.y - A.t, A.zb);
      var bft = V(B.x, B.y + B.t, B.zf), bbt = V(B.x, B.y + B.t, B.zb), bfb = V(B.x, B.y - B.t, B.zf), bbb = V(B.x, B.y - B.t, B.zb);
      // 顶面 / 底面 / 前缘 / 后缘（镜像时 tri 自动翻转绕序）
      quad(aft, abt, bbt, bft);          // 这里顺序在非镜像时产生朝下的法线，下面的 material 用 doubleSided 兜底
      quad(afb, bfb, bbb, abb);
      quad(afb, aft, bft, bfb);
      quad(abt, abb, bbb, bbt);
    }
    // 翼尖封口
    var L = sections[sections.length - 1];
    var lft = V(L.x, L.y + L.t, L.zf), lbt = V(L.x, L.y + L.t, L.zb), lfb = V(L.x, L.y - L.t, L.zf), lbb = V(L.x, L.y - L.t, L.zb);
    quad(lft, lbt, lbb, lfb);
    g.computeFaceNormals();
    g.computeVertexNormals();
    return g;
  }

  /* ---------- 径向光斑贴图（推进器火焰） ---------- */
  var glowCache = {};
  function glowTexture(css) {
    if (glowCache[css]) return glowCache[css];
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.14, 'rgba(255,255,255,0.96)');
    gr.addColorStop(0.3, css.replace('rgb(', 'rgba(').replace(')', ',0.85)'));
    gr.addColorStop(0.62, css.replace('rgb(', 'rgba(').replace(')', ',0.24)'));
    gr.addColorStop(1, css.replace('rgb(', 'rgba(').replace(')', ',0)'));
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    var t = new THREE.Texture(c); t.needsUpdate = true;
    glowCache[css] = t;
    return t;
  }
  function addThruster(parent, list, x, y, z, size, css, coreColor) {
    // r53 的 Sprite 在独立 Object3D 下表现不稳定：改用叠加发光球壳，追逐视角下同样有喷射光晕
    var core = addMesh(parent, new THREE.SphereGeometry(size * 0.23, 12, 8), new THREE.MeshBasicMaterial({ color: coreColor || 0xffffff, fog: false }), [x, y, z + 0.02]);
    var parts = css.match(/(\d+)\D+(\d+)\D+(\d+)/);
    var tint = parts ? ((+parts[1]) << 16 | (+parts[2]) << 8 | (+parts[3])) : 0xffffff;
    var haloMat = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var halo = addMesh(parent, new THREE.SphereGeometry(size * 0.88, 12, 10), haloMat, [x, y, z - 0.06]);
    halo.scale.set(1, 0.92, 1.35);
    var halo2Mat = new THREE.MeshBasicMaterial({ color: coreColor || 0xffffff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var halo2 = addMesh(parent, new THREE.SphereGeometry(size * 0.45, 10, 8), halo2Mat, [x, y, z]);
    halo2.scale.set(1, 0.95, 1.6);
    list.push({ mesh: halo, mesh2: halo2, core: core, baseOpacity: 0.36, phase: list.length * 1.7 });
    return halo;
  }
  function rgbCss(c) { return 'rgb(' + ((c >> 16) & 255) + ',' + ((c >> 8) & 255) + ',' + (c & 255) + ')'; }

  /* ============================================================
   *  VESPER · 暮星 — 重型远航拦截机
   *  酒红漆面 / 香槟金饰条 / 双体宽翼 / 三喷口
   * ============================================================ */
  function buildVesper() {
    var root = new THREE.Object3D();
    var P = { paint: 0x7c1230, paintLight: 0xa22245, carbon: 0x15101a, gold: 0xd9a757, glow: 0xffb24a, core: 0xfff0c8, glass: 0x130a12 };
    var paint = phong(P.paint, 0xffdcc6, 92, { emissive: 0x160208 });
    var carbon = phong(P.carbon, 0x8c7b90, 62, { emissive: 0x060409 });
    var gold = phong(P.gold, 0xfff3d0, 110, { emissive: 0x2a1704 });
    var goldGlow = glowMat(P.glow);
    var glass = phong(P.glass, 0xffffff, 160, { emissive: 0x1d0b06, transparent: true, opacity: 0.94 });
    var thrusters = [];

    // 机身：楔形车鼻 → 宽肩 → 收束尾段
    addMesh(root, loftGeometry([
      { z: 4.35, w: 0.02, h: 0.025, y: 0.30 },
      { z: 3.92, w: 0.25, h: 0.11, y: 0.305 },
      { z: 3.15, w: 0.55, h: 0.235, y: 0.335 },
      { z: 2.05, w: 0.84, h: 0.36, y: 0.405 },
      { z: 0.7, w: 1.0, h: 0.45, y: 0.475 },
      { z: -0.7, w: 1.08, h: 0.49, y: 0.505 },
      { z: -2.0, w: 1.0, h: 0.46, y: 0.51 },
      { z: -3.0, w: 0.82, h: 0.39, y: 0.505 },
      { z: -3.7, w: 0.63, h: 0.32, y: 0.50 },
      { z: -3.95, w: 0.42, h: 0.27, y: 0.50 }
    ], 18), paint);

    // 鼻尖金色脊线（细长放样贴在机背上）
    addMesh(root, loftGeometry([
      { z: 4.25, w: 0.012, h: 0.012, y: 0.327 },
      { z: 3.5, w: 0.055, h: 0.036, y: 0.382 },
      { z: 2.35, w: 0.085, h: 0.05, y: 0.50 },
      { z: 1.55, w: 0.08, h: 0.045, y: 0.64 }
    ], 8), goldGlow);
    // 尾脊发光条
    addMesh(root, loftGeometry([
      { z: -1.25, w: 0.03, h: 0.025, y: 0.905 },
      { z: -2.05, w: 0.11, h: 0.055, y: 0.865 },
      { z: -3.15, w: 0.095, h: 0.05, y: 0.80 },
      { z: -3.82, w: 0.025, h: 0.02, y: 0.755 }
    ], 8), goldGlow);

    // 座舱：深色茶金玻璃水滴罩
    addMesh(root, loftGeometry([
      { z: 1.95, w: 0.028, h: 0.022, y: 0.735 },
      { z: 1.6, w: 0.27, h: 0.145, y: 0.79 },
      { z: 0.95, w: 0.475, h: 0.275, y: 0.83 },
      { z: 0.05, w: 0.545, h: 0.335, y: 0.86 },
      { z: -0.62, w: 0.49, h: 0.30, y: 0.875 },
      { z: -1.12, w: 0.265, h: 0.165, y: 0.87 },
      { z: -1.3, w: 0.03, h: 0.025, y: 0.855 }
    ], 16), glass);
    // 座舱框：金色细环
    addMesh(root, new THREE.TorusGeometry(0.42, 0.032, 8, 22), gold, [0, 0.875, -0.55], [0, 0, 0], [1.12, 0.62, 1]);
    // 座舱下侧金色腰线
    addMesh(root, loftGeometry([
      { z: 2.9, w: 0.02, h: 0.018, y: 0.29, x: 0.56 },
      { z: 2.1, w: 0.03, h: 0.026, y: 0.33, x: 0.86 },
      { z: 0.8, w: 0.03, h: 0.028, y: 0.39, x: 1.02 },
      { z: -0.8, w: 0.03, h: 0.026, y: 0.40, x: 1.06 },
      { z: -2.2, w: 0.025, h: 0.022, y: 0.385, x: 0.94 }
    ], 8), goldGlow);
    addMesh(root, loftGeometry([
      { z: 2.9, w: 0.02, h: 0.018, y: 0.29, x: -0.56 },
      { z: 2.1, w: 0.03, h: 0.026, y: 0.33, x: -0.86 },
      { z: 0.8, w: 0.03, h: 0.028, y: 0.39, x: -1.02 },
      { z: -0.8, w: 0.03, h: 0.026, y: 0.40, x: -1.06 },
      { z: -2.2, w: 0.025, h: 0.022, y: 0.385, x: -0.94 }
    ], 8), goldGlow);

    // 侧舱：双发推进舱
    var podStations = [
      { z: 2.55, w: 0.035, h: 0.035, y: 0.40 },
      { z: 2.12, w: 0.31, h: 0.275, y: 0.42 },
      { z: 1.2, w: 0.50, h: 0.45, y: 0.46 },
      { z: -0.2, w: 0.58, h: 0.54, y: 0.48 },
      { z: -1.7, w: 0.60, h: 0.56, y: 0.49 },
      { z: -3.05, w: 0.565, h: 0.53, y: 0.495 },
      { z: -3.66, w: 0.49, h: 0.46, y: 0.495 },
      { z: -3.82, w: 0.40, h: 0.38, y: 0.495 }
    ];
    var pL = [], pR = [];
    for (var i = 0; i < podStations.length; i++) { pL.push(extend(extend({}, podStations[i]), { x: 1.98 })); pR.push(extend(extend({}, podStations[i]), { x: -1.98 })); }
    addMesh(root, loftGeometry(pL, 18), paint);
    addMesh(root, loftGeometry(pR, 18), paint);
    // 侧舱碳纤维护环与金色进气口
    [1.98, -1.98].forEach(function (sx) {
      addMesh(root, new THREE.TorusGeometry(0.565, 0.052, 8, 24), carbon, [sx, 0.48, 0.55], [0, 0, 0]);
      addMesh(root, new THREE.TorusGeometry(0.60, 0.035, 8, 24), gold, [sx, 0.49, -1.25], [0, 0, 0], [1, 0.93, 1]);
      // 进气口暗槽
      addMesh(root, new THREE.SphereGeometry(0.155, 12, 8), glowMat(0xff8a2a), [sx * 0.94, 0.52, 1.74], [0, 0, 0], [0.62, 0.78, 2.4]);
      // 喷口：深色扩张段 + 香槟金外环 + 发光内核
      addMesh(root, new THREE.CylinderGeometry(0.36, 0.47, 0.42, 20, 1, true), carbon, [sx, 0.495, -3.96], [PI / 2, 0, 0], null, true);
      addMesh(root, new THREE.TorusGeometry(0.405, 0.045, 8, 24), gold, [sx, 0.495, -4.15]);
      addMesh(root, new THREE.CylinderGeometry(0.34, 0.34, 0.06, 20), new THREE.MeshBasicMaterial({ color: 0x2a1408, fog: false }), [sx, 0.495, -4.08], [PI / 2, 0, 0]);
      addThruster(root, thrusters, sx, 0.495, -4.22, 0.44, rgbCss(P.glow), P.core);
    });
    addThruster(root, thrusters, 0, 0.50, -4.08, 0.30, rgbCss(P.glow), P.core);

    // 主翼：宽体箭形后掠翼，连接机身与两侧推进舱
    var wingMain = wingGeometry([
      { x: 0.5, zf: 1.72, zb: -3.15, y: 0.40, t: 0.115 },
      { x: 1.35, zf: 1.38, zb: -3.40, y: 0.375, t: 0.09 },
      { x: 2.25, zf: 0.72, zb: -3.52, y: 0.355, t: 0.062 },
      { x: 2.95, zf: 0.22, zb: -3.16, y: 0.345, t: 0.042 },
      { x: 3.42, zf: -0.48, zb: -2.52, y: 0.345, t: 0.022 }
    ], false);
    addMesh(root, wingMain, paint, null, null, null, true);
    addMesh(root, wingGeometry([
      { x: 0.5, zf: 1.72, zb: -3.15, y: 0.40, t: 0.115 },
      { x: 1.35, zf: 1.38, zb: -3.40, y: 0.375, t: 0.09 },
      { x: 2.25, zf: 0.72, zb: -3.52, y: 0.355, t: 0.062 },
      { x: 2.95, zf: 0.22, zb: -3.16, y: 0.345, t: 0.042 },
      { x: 3.42, zf: -0.48, zb: -2.52, y: 0.345, t: 0.022 }
    ], true), paint, null, null, null, true);
    // 机翼前缘香槟金饰条（左右）
    [false, true].forEach(function (mir) {
      addMesh(root, wingGeometry([
        { x: 0.62, zf: 1.70, zb: 1.52, y: 0.485, t: 0.016 },
        { x: 1.35, zf: 1.38, zb: 1.24, y: 0.448, t: 0.014 },
        { x: 2.25, zf: 0.72, zb: 0.60, y: 0.405, t: 0.011 },
        { x: 2.95, zf: 0.22, zb: 0.12, y: 0.38, t: 0.009 },
        { x: 3.40, zf: -0.46, zb: -0.56, y: 0.366, t: 0.006 }
      ], mir), gold, null, null, null, true);
    });
    // 翼尖航行灯
    addMesh(root, new THREE.SphereGeometry(0.09, 10, 8), glowMat(0xff6a58), [3.44, 0.37, -0.86]);
    addMesh(root, new THREE.SphereGeometry(0.09, 10, 8), glowMat(0x63f3ff), [-3.44, 0.37, -0.86]);

    // 双垂尾：由后掠翼旋转 90° 竖立，外倾 15°
    function fin(mirror, sx) {
      var angle = (mirror ? -1 : 1) * (PI / 2 - 0.24);
      var geom = wingGeometry([
        { x: 0, zf: -1.55, zb: -3.42, y: 0, t: 0.07 },
        { x: 0.42, zf: -2.0, zb: -3.42, y: 0, t: 0.058 },
        { x: 0.86, zf: -2.62, zb: -3.40, y: 0, t: 0.036 },
        { x: 1.12, zf: -3.10, zb: -3.405, y: 0, t: 0.018 }
      ], mirror);
      addMesh(root, geom, carbon, [sx, 0.79, 0], [0, 0, angle], null, true);
      var accent = wingGeometry([
        { x: 0.045, zf: -1.54, zb: -1.76, y: 0.074, t: 0.012 },
        { x: 0.42, zf: -2.0, zb: -2.21, y: 0.062, t: 0.011 },
        { x: 0.86, zf: -2.62, zb: -2.79, y: 0.04, t: 0.008 },
        { x: 1.11, zf: -3.08, zb: -3.2, y: 0.024, t: 0.006 }
      ], mirror);
      addMesh(root, accent, goldGlow, [sx, 0.79, 0], [0, 0, angle], null, true);
    }
    fin(false, 1.98); fin(true, -1.98);

    // 底部导流鳍（暗色）
    addMesh(root, new THREE.CubeGeometry(0.08, 0.52, 1.45), carbon, [0, 0.08, -2.55], [0.12, 0, 0]);

    root.thrusters = thrusters;
    root.craftId = 'vesper';
    return root;
  }

  /* ============================================================
   *  LYRA · 天琴 — 珠光白 / 钛紫的流线型轻量赛艇
   *  长针鼻、双曲线侧舱、大三角翼、双发紫焰
   * ============================================================ */
  function buildLyra() {
    var root = new THREE.Object3D();
    var P = { pearl: 0xe9edff, pearlDim: 0xaeb8e0, violet: 0x7d5cff, cyan: 0x66e6ff, dark: 0x16132e, glow: 0x8f7dff, core: 0xe9f6ff, glass: 0x0a1124 };
    var pearl = phong(P.pearl, 0xffffff, 125, { emissive: 0x1c2034 });
    var pearlDim = phong(P.pearlDim, 0xe6eaff, 90, { emissive: 0x0b0d1c });
    var dark = phong(P.dark, 0x8d8fd0, 75, { emissive: 0x06051a });
    var violet = phong(P.violet, 0xe6dcff, 100, { emissive: 0x1a0b4a });
    var glowV = glowMat(P.violet), glowC = glowMat(P.cyan);
    var glass = phong(P.glass, 0xffffff, 160, { emissive: 0x07162e, transparent: true, opacity: 0.93 });
    var thrusters = [];

    // 流线机身：长针鼻 → 珠光背脊 → 收束尾椎
    addMesh(root, loftGeometry([
      { z: 4.42, w: 0.02, h: 0.02, y: 0.29 },
      { z: 4.02, w: 0.17, h: 0.085, y: 0.30 },
      { z: 3.15, w: 0.42, h: 0.21, y: 0.335 },
      { z: 2.1, w: 0.69, h: 0.33, y: 0.395 },
      { z: 0.85, w: 0.9, h: 0.43, y: 0.46 },
      { z: -0.45, w: 1.0, h: 0.47, y: 0.495 },
      { z: -1.75, w: 0.96, h: 0.45, y: 0.5 },
      { z: -2.8, w: 0.8, h: 0.39, y: 0.49 },
      { z: -3.55, w: 0.55, h: 0.3, y: 0.48 },
      { z: -3.98, w: 0.3, h: 0.22, y: 0.47 }
    ], 20), pearl);

    // 机腹深紫腹线
    addMesh(root, loftGeometry([
      { z: 3.9, w: 0.06, h: 0.02, y: 0.237 },
      { z: 3.05, w: 0.2, h: 0.07, y: 0.175 },
      { z: 1.9, w: 0.42, h: 0.13, y: 0.115 },
      { z: 0.4, w: 0.58, h: 0.16, y: 0.085 },
      { z: -1.3, w: 0.6, h: 0.16, y: 0.085 },
      { z: -2.8, w: 0.4, h: 0.13, y: 0.12 },
      { z: -3.6, w: 0.15, h: 0.06, y: 0.2 }
    ], 14), violet);

    // 背脊光带（细长能量线）
    addMesh(root, loftGeometry([
      { z: 3.95, w: 0.015, h: 0.015, y: 0.38 },
      { z: 2.95, w: 0.07, h: 0.035, y: 0.49 },
      { z: 1.9, w: 0.085, h: 0.04, y: 0.63 },
      { z: 1.38, w: 0.05, h: 0.03, y: 0.76 }
    ], 8), glowC);
    addMesh(root, loftGeometry([
      { z: -1.2, w: 0.03, h: 0.025, y: 0.92 },
      { z: -2.1, w: 0.11, h: 0.045, y: 0.88 },
      { z: -3.15, w: 0.085, h: 0.035, y: 0.8 },
      { z: -3.85, w: 0.02, h: 0.018, y: 0.70 }
    ], 8), glowC);

    // 座舱：宽而扁的未来感气泡罩，冰蓝镀膜
    addMesh(root, loftGeometry([
      { z: 1.95, w: 0.025, h: 0.02, y: 0.70 },
      { z: 1.62, w: 0.245, h: 0.14, y: 0.755 },
      { z: 0.95, w: 0.435, h: 0.255, y: 0.805 },
      { z: 0.15, w: 0.51, h: 0.315, y: 0.84 },
      { z: -0.52, w: 0.46, h: 0.285, y: 0.855 },
      { z: -1.0, w: 0.25, h: 0.16, y: 0.85 },
      { z: -1.18, w: 0.025, h: 0.02, y: 0.84 }
    ], 16), glass);
    // 座舱镀铬窗框
    addMesh(root, new THREE.TorusGeometry(0.40, 0.028, 8, 24), violet, [0, 0.865, -0.45], [0, 0, 0], [1.14, 0.6, 1]);

    // 琴弦腰部发光线（左右各一）
    [1, -1].forEach(function (s) {
      addMesh(root, loftGeometry([
        { z: 2.75, w: 0.02, h: 0.022, y: 0.335, x: s * 0.43 },
        { z: 1.95, w: 0.03, h: 0.03, y: 0.365, x: s * 0.73 },
        { z: 0.7, w: 0.032, h: 0.034, y: 0.41, x: s * 0.935 },
        { z: -0.85, w: 0.03, h: 0.032, y: 0.40, x: s * 0.985 },
        { z: -2.2, w: 0.025, h: 0.025, y: 0.365, x: s * 0.87 }
      ], 8), s > 0 ? glowC : glowV);
    });

    // 侧舱：纤细流线舱体，外倾悬挂
    var podStations = [
      { z: 2.25, w: 0.03, h: 0.03, y: 0.41 },
      { z: 1.85, w: 0.22, h: 0.2, y: 0.42 },
      { z: 0.95, w: 0.38, h: 0.34, y: 0.43 },
      { z: -0.35, w: 0.44, h: 0.39, y: 0.425 },
      { z: -1.75, w: 0.43, h: 0.38, y: 0.43 },
      { z: -3.05, w: 0.37, h: 0.33, y: 0.435 },
      { z: -3.6, w: 0.32, h: 0.28, y: 0.44 }
    ];
    var pL = [], pR = [];
    for (var i = 0; i < podStations.length; i++) { pL.push(extend(extend({}, podStations[i]), { x: 1.72 })); pR.push(extend(extend({}, podStations[i]), { x: -1.72 })); }
    addMesh(root, loftGeometry(pL, 18), dark);
    addMesh(root, loftGeometry(pR, 18), dark);
    [1.72, -1.72].forEach(function (sx) {
      // 珠光舱首与紫色环
      addMesh(root, loftGeometry([
        { z: 2.24, w: 0.03, h: 0.03, y: 0.41, x: sx },
        { z: 1.93, w: 0.21, h: 0.18, y: 0.42, x: sx },
        { z: 1.42, w: 0.335, h: 0.29, y: 0.428, x: sx },
        { z: 1.16, w: 0.37, h: 0.32, y: 0.43, x: sx }
      ], 16), pearlDim);
      addMesh(root, new THREE.TorusGeometry(0.40, 0.032, 8, 24), violet, [sx, 0.425, -0.55], [0, 0, 0], [1, 0.94, 1]);
      addMesh(root, new THREE.TorusGeometry(0.315, 0.036, 8, 24), pearl, [sx, 0.44, -3.64]);
      addMesh(root, new THREE.CylinderGeometry(0.27, 0.315, 0.22, 18, 1, true), dark, [sx, 0.44, -3.78], [PI / 2, 0, 0], null, true);
      addThruster(root, thrusters, sx, 0.44, -3.94, 0.33, 'rgb(143,125,255)', P.core);
      // 侧舱上的青色小灯
      addMesh(root, new THREE.SphereGeometry(0.055, 8, 6), glowC, [sx + Math.sign(sx) * 0.21, 0.55, -1.15]);
    });
    addThruster(root, thrusters, 0, 0.47, -4.08, 0.24, 'rgb(102,230,255)', P.core);

    // 大后掠三角翼：珠光白主翼 + 紫色前缘
    var sections = [
      { x: 0.45, zf: 1.82, zb: -2.95, y: 0.40, t: 0.105 },
      { x: 1.2, zf: 1.25, zb: -3.12, y: 0.375, t: 0.082 },
      { x: 1.95, zf: 0.55, zb: -3.25, y: 0.36, t: 0.06 },
      { x: 2.7, zf: -0.32, zb: -3.15, y: 0.35, t: 0.04 },
      { x: 3.28, zf: -1.28, zb: -2.92, y: 0.345, t: 0.02 }
    ];
    addMesh(root, wingGeometry(sections, false), pearl, null, null, null, true);
    addMesh(root, wingGeometry(sections, true), pearl, null, null, null, true);
    [false, true].forEach(function (mir) {
      addMesh(root, wingGeometry([
        { x: 0.5, zf: 1.80, zb: 1.63, y: 0.485, t: 0.016 },
        { x: 1.2, zf: 1.25, zb: 1.085, y: 0.448, t: 0.014 },
        { x: 1.95, zf: 0.55, zb: 0.395, y: 0.415, t: 0.011 },
        { x: 2.7, zf: -0.32, zb: -0.47, y: 0.39, t: 0.008 },
        { x: 3.27, zf: -1.27, zb: -1.4, y: 0.365, t: 0.006 }
      ], mir), glowV, null, null, null, true);
      // 翼面琴弦细线（青色）
      addMesh(root, wingGeometry([
        { x: 0.74, zf: 1.58, zb: 1.545, y: 0.452, t: 0.012 },
        { x: 1.2, zf: 1.18, zb: 1.145, y: 0.432, t: 0.012 },
        { x: 1.95, zf: 0.5, zb: 0.46, y: 0.402, t: 0.01 },
        { x: 2.68, zf: -0.36, zb: -0.405, y: 0.38, t: 0.008 }
      ], mir), glowC, null, null, null, true);
      // 翼尖小翼（上反的优雅弯刀）
      addMesh(root, wingGeometry([
        { x: 2.78, zf: -1.22, zb: -3.06, y: 0.35, t: 0.05 },
        { x: 3.05, zf: -1.46, zb: -2.99, y: 0.35, t: 0.038 },
        { x: 3.26, zf: -1.86, zb: -2.88, y: 0.35, t: 0.02 }
      ], mir), dark, null, null, null, true);
    });
    // 翼尖小翼竖立：改用细长放样（左右外倾）
    [1, -1].forEach(function (s) {
      addMesh(root, loftGeometry([
        { z: -1.05, w: 0.035, h: 0.035, y: 0.46, x: s * 2.86 },
        { z: -1.65, w: 0.045, h: 0.065, y: 0.58, x: s * 3.0 },
        { z: -2.25, w: 0.032, h: 0.05, y: 0.74, x: s * 3.08 },
        { z: -2.82, w: 0.012, h: 0.02, y: 0.89, x: s * 3.13 }
      ], 8), s > 0 ? dark : dark);
      addMesh(root, new THREE.SphereGeometry(0.075, 10, 8), glowC, [s * 3.13, 0.9, -2.84]);
    });
    // 前鸭翼：两片纤细水晶刃
    [1, -1].forEach(function (s) {
      var g = wingGeometry([
        { x: 0, zf: 1.85, zb: 1.2, y: 0, t: 0.055 },
        { x: 0.42, zf: 1.52, zb: 1.18, y: 0, t: 0.036 },
        { x: 0.9, zf: 1.02, zb: 0.82, y: 0, t: 0.014 }
      ], s < 0);
      addMesh(root, g, violet, [s * 0.62, 0.35, 0], [0, 0, s * 0.11], null, true);
      addMesh(root, new THREE.SphereGeometry(0.05, 8, 6), glowV, [s * 1.51, 0.36, 0.93]);
    });

    // 中央腹鳍/尾刺
    addMesh(root, new THREE.CylinderGeometry(0.02, 0.16, 1.5, 10), dark, [0, 0.12, -3.2], [PI / 2 - 0.17, 0, 0]);

    root.thrusters = thrusters;
    root.craftId = 'lyra';
    return root;
  }

  /* ============================================================
   *  NOVA · 新星 — 暗物质碳黑 + 霓虹青柠的实验截击机
   *  分体双体前掠翼 / 四联推进器 / 锐利折线
   * ============================================================ */
  function buildNova() {
    var root = new THREE.Object3D();
    var P = { dark: 0x0d1016, dark2: 0x1b2128, titanium: 0x3c4654, lime: 0xc4ff4a, cyan: 0x5dfaff, glow: 0xbaff47, core: 0xf4ffd6, glass: 0x07140a };
    var carbon = phong(P.dark, 0x7e96ad, 88, { emissive: 0x030709 });
    var titanium = phong(P.titanium, 0xdbe8f5, 110, { emissive: 0x05090d });
    var dark2 = phong(P.dark2, 0x9fb4c8, 95, { emissive: 0x05090c });
    var lime = phong(P.lime, 0xf2ffd4, 95, { emissive: 0x4a7a00 });
    var glowL = glowMat(P.lime), glowC = glowMat(P.cyan);
    var glass = phong(P.glass, 0xffffff, 170, { emissive: 0x0b2a12, transparent: true, opacity: 0.94 });
    var thrusters = [];

    // 中央机身：暗色锐利楔形
    addMesh(root, loftGeometry([
      { z: 4.45, w: 0.02, h: 0.02, y: 0.30 },
      { z: 3.98, w: 0.2, h: 0.09, y: 0.31 },
      { z: 3.05, w: 0.46, h: 0.22, y: 0.36 },
      { z: 1.9, w: 0.72, h: 0.34, y: 0.42 },
      { z: 0.55, w: 0.87, h: 0.42, y: 0.465 },
      { z: -0.8, w: 0.9, h: 0.43, y: 0.48 },
      { z: -2.0, w: 0.8, h: 0.39, y: 0.475 },
      { z: -3.05, w: 0.6, h: 0.31, y: 0.46 },
      { z: -3.7, w: 0.36, h: 0.23, y: 0.45 }
    ], 10, { power: 0.82 }), carbon);

    // 钛灰腹部装甲块（第二层放样，更锐利）
    addMesh(root, loftGeometry([
      { z: 3.4, w: 0.03, h: 0.03, y: 0.28 },
      { z: 2.7, w: 0.3, h: 0.12, y: 0.245 },
      { z: 1.5, w: 0.56, h: 0.17, y: 0.205 },
      { z: 0.0, w: 0.67, h: 0.19, y: 0.19 },
      { z: -1.5, w: 0.6, h: 0.18, y: 0.195 },
      { z: -2.7, w: 0.38, h: 0.12, y: 0.235 }
    ], 8, { power: 0.8 }), titanium);

    // 座舱：窄长黑色镀膜滴罩
    addMesh(root, loftGeometry([
      { z: 2.0, w: 0.022, h: 0.018, y: 0.69 },
      { z: 1.65, w: 0.24, h: 0.135, y: 0.755 },
      { z: 0.95, w: 0.4, h: 0.235, y: 0.805 },
      { z: 0.15, w: 0.455, h: 0.275, y: 0.835 },
      { z: -0.55, w: 0.41, h: 0.25, y: 0.85 },
      { z: -1.08, w: 0.22, h: 0.135, y: 0.84 },
      { z: -1.28, w: 0.022, h: 0.016, y: 0.83 }
    ], 12, { power: 0.9 }), glass);
    // 座舱下缘霓虹灯线
    addMesh(root, new THREE.TorusGeometry(0.37, 0.024, 8, 22), glowL, [0, 0.862, -0.52], [0, 0, 0], [1.12, 0.58, 1]);

    // 机首两侧霓虹刃
    [1, -1].forEach(function (s) {
      addMesh(root, loftGeometry([
        { z: 3.9, w: 0.015, h: 0.015, y: 0.34, x: s * 0.12 },
        { z: 3.05, w: 0.035, h: 0.03, y: 0.40, x: s * 0.47 },
        { z: 1.95, w: 0.04, h: 0.03, y: 0.49, x: s * 0.77 },
        { z: 1.48, w: 0.02, h: 0.02, y: 0.64, x: s * 0.64 }
      ], 8), s > 0 ? glowL : glowC);
    });

    // 双前掠翼：箭形，像展开的利刃，翼尖朝前
    var wingSec = [
      { x: 0.48, zf: 1.46, zb: -3.05, y: 0.40, t: 0.10 },
      { x: 1.15, zf: 1.95, zb: -2.75, y: 0.375, t: 0.085 },
      { x: 1.85, zf: 2.38, zb: -2.15, y: 0.35, t: 0.062 },
      { x: 2.52, zf: 2.58, zb: -1.3, y: 0.33, t: 0.042 },
      { x: 3.12, zf: 2.45, zb: -0.35, y: 0.315, t: 0.024 }
    ];
    addMesh(root, wingGeometry(wingSec, false), dark2, null, null, null, true);
    addMesh(root, wingGeometry(wingSec, true), dark2, null, null, null, true);
    [false, true].forEach(function (mir) {
      // 后缘青柠能量刃
      addMesh(root, wingGeometry([
        { x: 0.6, zf: -2.72, zb: -3.04, y: 0.49, t: 0.016 },
        { x: 1.15, zf: -2.42, zb: -2.74, y: 0.45, t: 0.015 },
        { x: 1.85, zf: -1.84, zb: -2.14, y: 0.405, t: 0.012 },
        { x: 2.52, zf: -1.05, zb: -1.3, y: 0.37, t: 0.01 },
        { x: 3.1, zf: -0.34, zb: -0.52, y: 0.34, t: 0.007 }
      ], mir), mir ? glowC : glowL, null, null, null, true);
      // 翼面钛灰折线
      addMesh(root, wingGeometry([
        { x: 0.72, zf: 0.82, zb: 0.42, y: 0.477, t: 0.014 },
        { x: 1.15, zf: 1.2, zb: 0.85, y: 0.452, t: 0.014 },
        { x: 1.85, zf: 1.72, zb: 1.42, y: 0.407, t: 0.012 },
        { x: 2.5, zf: 2.05, zb: 1.8, y: 0.37, t: 0.01 }
      ], mir), titanium, null, null, null, true);
    });

    // 前置双推进舱：像两把前伸的枪刃（x ±1.42），前端进气口，后端喷口在 z=-2.1? 不，喷口朝后放尾部
    [1, -1].forEach(function (s) {
      addMesh(root, loftGeometry([
        { z: 3.55, w: 0.025, h: 0.025, y: 0.43, x: s * 1.05 },
        { z: 3.15, w: 0.18, h: 0.16, y: 0.43, x: s * 1.36 },
        { z: 2.25, w: 0.32, h: 0.3, y: 0.43, x: s * 1.64 },
        { z: 1.05, w: 0.39, h: 0.36, y: 0.43, x: s * 1.86 },
        { z: -0.5, w: 0.40, h: 0.37, y: 0.435, x: s * 1.94 },
        { z: -2.0, w: 0.36, h: 0.34, y: 0.44, x: s * 1.98 },
        { z: -3.15, w: 0.33, h: 0.31, y: 0.445, x: s * 1.96 },
        { z: -3.55, w: 0.3, h: 0.28, y: 0.45, x: s * 1.94 }
      ], 12, { power: 0.8 }), carbon);
      // 舱首钛灰进气锥
      addMesh(root, loftGeometry([
        { z: 3.58, w: 0.022, h: 0.022, y: 0.43, x: s * 1.02 },
        { z: 3.2, w: 0.165, h: 0.15, y: 0.43, x: s * 1.35 },
        { z: 2.86, w: 0.22, h: 0.205, y: 0.43, x: s * 1.46 }
      ], 12, { power: 0.82 }), titanium);
      addMesh(root, new THREE.TorusGeometry(0.265, 0.038, 8, 22), titanium, [s * 1.46, 0.43, 2.86]);
      addMesh(root, new THREE.SphereGeometry(0.14, 10, 8), s > 0 ? glowL : glowC, [s * 1.46, 0.43, 2.92], [0, 0, 0], [0.9, 0.9, 0.4]);
      // 舱身霓虹线
      addMesh(root, loftGeometry([
        { z: 2.45, w: 0.02, h: 0.02, y: 0.43, x: s * 1.79 },
        { z: 1.75, w: 0.025, h: 0.028, y: 0.43, x: s * 2.08 },
        { z: 0.4, w: 0.028, h: 0.03, y: 0.43, x: s * 2.325 },
        { z: -1.1, w: 0.026, h: 0.028, y: 0.43, x: s * 2.325 },
        { z: -2.4, w: 0.02, h: 0.02, y: 0.43, x: s * 2.27 }
      ], 8), s > 0 ? glowL : glowC);
      // 喷口：双联装（每侧舱尾部上下两枚小喷口）
      addMesh(root, new THREE.CylinderGeometry(0.2, 0.27, 0.26, 14, 1, true), titanium, [s * 1.94, 0.45, -3.66], [PI / 2, 0, 0], null, true);
      addMesh(root, new THREE.TorusGeometry(0.215, 0.03, 8, 18), glowMat(P.lime), [s * 1.94, 0.45, -3.78]);
      addThruster(root, thrusters, s * 1.94, 0.45, -3.86, 0.27, 'rgb(186,255,71)', P.core);
      // 上方小推力器（翼根后方）
      addMesh(root, new THREE.CylinderGeometry(0.11, 0.16, 0.2, 12, 1, true), titanium, [s * 1.2, 0.58, -3.45], [PI / 2, 0, 0], null, true);
      addThruster(root, thrusters, s * 1.2, 0.58, -3.62, 0.155, 'rgb(93,250,255)', P.core);
    });
    // 中央尾喷口
    addMesh(root, new THREE.CylinderGeometry(0.21, 0.3, 0.3, 14, 1, true), titanium, [0, 0.45, -3.76], [PI / 2, 0, 0], null, true);
    addThruster(root, thrusters, 0, 0.45, -3.95, 0.24, 'rgb(186,255,71)', P.core);

    // X 形外向尾翼：两片黑色刀锋斜向外上，青柠描边
    [1, -1].forEach(function (s) {
      var wing = wingGeometry([
        { x: 0, zf: -1.62, zb: -3.42, y: 0, t: 0.065 },
        { x: 0.46, zf: -2.12, zb: -3.43, y: 0, t: 0.05 },
        { x: 0.95, zf: -2.72, zb: -3.41, y: 0, t: 0.032 },
        { x: 1.34, zf: -3.15, zb: -3.405, y: 0, t: 0.016 }
      ], s < 0);
      addMesh(root, wing, dark2, [s * 1.14, 0.83, 0], [0, 0, s * (PI / 2 - 0.5)], null, true);
      var line = wingGeometry([
        { x: 0.04, zf: -1.61, zb: -1.8, y: 0.07, t: 0.01 },
        { x: 0.46, zf: -2.12, zb: -2.3, y: 0.055, t: 0.009 },
        { x: 0.95, zf: -2.72, zb: -2.86, y: 0.036, t: 0.007 },
        { x: 1.33, zf: -3.14, zb: -3.23, y: 0.02, t: 0.005 }
      ], s < 0);
      addMesh(root, line, s > 0 ? glowL : glowC, [s * 1.14, 0.83, 0], [0, 0, s * (PI / 2 - 0.5)], null, true);
    });
    // 后部横向稳定翼（钛灰）
    addMesh(root, wingGeometry([
      { x: 0.25, zf: -2.95, zb: -3.52, y: 0.48, t: 0.055 },
      { x: 1.1, zf: -3.16, zb: -3.52, y: 0.48, t: 0.04 },
      { x: 1.95, zf: -3.3, zb: -3.5, y: 0.48, t: 0.028 }
    ], false), titanium, null, null, null, true);
    addMesh(root, wingGeometry([
      { x: 0.25, zf: -2.95, zb: -3.52, y: 0.48, t: 0.055 },
      { x: 1.1, zf: -3.16, zb: -3.52, y: 0.48, t: 0.04 },
      { x: 1.95, zf: -3.3, zb: -3.5, y: 0.48, t: 0.028 }
    ], true), titanium, null, null, null, true);

    root.thrusters = thrusters;
    root.craftId = 'nova';
    return root;
  }

  /* ---------------- 注册表 ---------------- */
  crafts.feisar = {
    id: 'feisar', order: 0, name: 'FEISAR', cn: 'MK II', full: 'FEISAR MK II',
    role: { zh: '经典全能型', en: 'CLASSIC ALL-ROUNDER' }, accent: 0x7ee0ff, accentCss: '#7ee0ff',
    rating: { speed: 0.72, handling: 0.74, shield: 0.76 },
    tune: {}, build: null
  };
  crafts.vesper = {
    id: 'vesper', order: 1, name: 'VESPER', cn: '暮星', full: 'VESPER · 暮星',
    role: { zh: '重型远航拦截机', en: 'HEAVY GRAND TOURER' }, accent: 0xffb24a, accentCss: '#ffb24a',
    rating: { speed: 0.92, handling: 0.56, shield: 0.94 },
    tune: { maxSpeed: 1.085, boosterSpeed: 1.085, thrust: 0.97, angularSpeed: 0.89, airAngularSpeed: 0.9, rollAngle: 0.86, shieldDamage: 0.78, airDrift: 0.96 },
    build: buildVesper
  };
  crafts.lyra = {
    id: 'lyra', order: 2, name: 'LYRA', cn: '天琴', full: 'LYRA · 天琴',
    role: { zh: '流线均衡型', en: 'FLOWING ALL-ROUNDER' }, accent: 0x8f7dff, accentCss: '#a99bff',
    rating: { speed: 0.84, handling: 0.84, shield: 0.74 },
    tune: { maxSpeed: 1.03, boosterSpeed: 1.03, thrust: 1.07, angularSpeed: 1.07, airAngularSpeed: 1.05, rollAngle: 1.0, shieldDamage: 1.03, airDrift: 1.03 },
    build: buildLyra
  };
  crafts.nova = {
    id: 'nova', order: 3, name: 'NOVA', cn: '新星', full: 'NOVA · 新星',
    role: { zh: '实验轻型截击机', en: 'EXPERIMENTAL INTERCEPTOR' }, accent: 0xc4ff4a, accentCss: '#c4ff4a',
    rating: { speed: 0.78, handling: 0.96, shield: 0.58 },
    tune: { maxSpeed: 0.98, boosterSpeed: 0.99, thrust: 1.16, angularSpeed: 1.15, airAngularSpeed: 1.18, rollAngle: 1.08, shieldDamage: 1.2, airDrift: 0.97 },
    build: buildNova
  };

  bkcore.hexgl.buildCraft = function (id) {
    var c = crafts[id] || crafts.feisar;
    if (!c.build) return null;
    return c.build();
  };
  bkcore.hexgl.craftList = function () {
    return [crafts.feisar, crafts.vesper, crafts.lyra, crafts.nova];
  };
  bkcore.hexgl.rgbCss = rgbCss;
  bkcore.hexgl.glowTexture = glowTexture;
})();
