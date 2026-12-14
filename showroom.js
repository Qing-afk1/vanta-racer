/* ============================================================
 * VANTA — showroom.js
 * 主菜单右侧的实时 3D 展台：原创赛艇立体展示、主题灯效与参数卡片。
 * 赛艇几何来自 bkcore.hexgl.buildCraft；原版 FEISAR 读取经典模型与贴图。
 * ============================================================ */
(function () {
  var canvas = document.getElementById('showroom');
  if (!canvas || !window.THREE || !bkcore.hexgl.buildCraft) return;

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  } catch (e) { canvas.style.display = 'none'; return; }
  renderer.setSize(canvas.clientWidth || 900, canvas.clientHeight || 800, false);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(32, (canvas.clientWidth || 900) / (canvas.clientHeight || 800), 0.1, 300);
  camera.position.set(8.6, 3.25, 13.4);
  camera.lookAt(new THREE.Vector3(0, 0.34, -0.25));
  scene.add(camera);

  var ambient = new THREE.AmbientLight(0x3a4160);
  scene.add(ambient);
  var key = new THREE.DirectionalLight(0xfff2e2, 1.15); key.position.set(6, 10, 8); scene.add(key);
  var fill = new THREE.DirectionalLight(0x86b8ff, 0.72); fill.position.set(-9, 4, 4); scene.add(fill);
  var rim = new THREE.PointLight(0x8b5cf6, 1.2, 34); rim.position.set(-4.5, 2.2, -6); scene.add(rim);

  var paused = false;
  var currentCraft = null, pendingCraft = null, builtId = null, model = null, loadToken = 0;
  var currentTheme = null, currentLang = 'zh';

  /* ---------- 全息展台 ---------- */
  var deckMat = new THREE.MeshPhongMaterial({ color: 0x0d1020, ambient: 0x151a2c, specular: 0x99aadd, shininess: 70 });
  var base = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.62, 0.20, 64, 1), deckMat); base.position.y = -0.23; scene.add(base);
  var baseUnder = new THREE.Mesh(new THREE.CylinderGeometry(3.72, 3.4, 0.13, 64, 1), new THREE.MeshPhongMaterial({ color: 0x080a14, ambient: 0x101322, specular: 0x6677aa, shininess: 50 })); baseUnder.position.y = -0.40; scene.add(baseUnder);
  var ringMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, fog: false, transparent: true, opacity: 0.95 });
  var ring = new THREE.Mesh(new THREE.TorusGeometry(3.43, 0.028, 10, 96), ringMat); ring.rotation.x = PI / 2; ring.position.y = -0.14; scene.add(ring);
  var ring2Mat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, fog: false, transparent: true, opacity: 0.38 });
  var ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.95, 0.018, 8, 96), ring2Mat); ring2.rotation.x = PI / 2; ring2.position.y = -0.17; scene.add(ring2);
  var ring3Mat = new THREE.MeshBasicMaterial({ color: 0x7ee0ff, fog: false, transparent: true, opacity: 0.5 });
  var ring3 = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.014, 8, 80), ring3Mat); ring3.rotation.x = PI / 2; ring3.position.y = -0.13; scene.add(ring3);
  function PI() { return Math.PI; }

  var deckCanvas = document.createElement('canvas'); deckCanvas.width = deckCanvas.height = 1024;
  var deckTex = new THREE.Texture(deckCanvas); deckTex.needsUpdate = true;
  var deck = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), new THREE.MeshBasicMaterial({ map: deckTex, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  deck.rotation.x = -PI() / 2; deck.rotation.z = PI() / 2; deck.position.y = -0.12; deck.doubleSided = true; scene.add(deck);

  function paintDeck(css) {
    var c = deckCanvas, x = c.getContext('2d'), S = 1024, cx = S / 2, cy = S / 2;
    x.clearRect(0, 0, S, S);
    // 柔和底部光晕
    var g = x.createRadialGradient(cx, cy, 40, cx, cy, S / 2);
    g.addColorStop(0, 'rgba(160,190,255,0.10)'); g.addColorStop(0.55, 'rgba(140,160,240,0.045)'); g.addColorStop(0.9, 'rgba(120,140,240,0.02)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    x.strokeStyle = css; x.lineCap = 'butt';
    // 同心刻度环
    [[1, .55, 3], [.93, .26, 2], [.82, .18, 1.5], [.76, .5, 2], [.68, .22, 2], [.5, .3, 1.5], [.36, .45, 2]].forEach(function (r) {
      x.globalAlpha = r[1]; x.lineWidth = r[2]; x.beginPath(); x.arc(cx, cy, S / 2 * r[0] * 0.94, 0, Math.PI * 2); x.stroke();
    });
    // 环形刻度：每 5° 一条，每 30° 加长
    for (var i = 0; i < 72; i++) {
      var a = i / 72 * Math.PI * 2, long = i % 6 === 0, r0 = S / 2 * 0.845, r1 = S / 2 * (long ? 0.91 : 0.875);
      x.globalAlpha = long ? 0.85 : 0.32; x.lineWidth = long ? 3 : 1.6;
      x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); x.stroke();
    }
    // 四段圆弧强调
    x.globalAlpha = 0.9; x.lineWidth = 5;
    for (var k = 0; k < 4; k++) { x.beginPath(); x.arc(cx, cy, S / 2 * 0.70, k * Math.PI / 2 + 0.16, k * Math.PI / 2 + 0.52); x.stroke(); }
    // 轴心十字
    x.globalAlpha = 0.25; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx - 50, cy); x.lineTo(cx + 50, cy); x.moveTo(cx, cy - 50); x.lineTo(cx, cy + 50); x.stroke();
    x.globalAlpha = 1; deckTex.needsUpdate = true;
  }

  // 星尘粒子
  var dustGeo = new THREE.Geometry(), rndSeed = 7;
  function rnd() { rndSeed = (rndSeed * 1664525 + 1013904223) >>> 0; return rndSeed / 4294967296; }
  for (var i = 0; i < 110; i++) dustGeo.vertices.push(new THREE.Vector3((rnd() - 0.5) * 18, rnd() * 8, (rnd() - 0.5) * 16 - 3));
  var dc = document.createElement('canvas'); dc.width = dc.height = 64; var dx = dc.getContext('2d'), dg = dx.createRadialGradient(32, 32, 0, 32, 32, 32); dg.addColorStop(0, 'rgba(255,255,255,1)'); dg.addColorStop(0.4, 'rgba(255,255,255,0.5)'); dg.addColorStop(1, 'rgba(255,255,255,0)'); dx.fillStyle = dg; dx.fillRect(0, 0, 64, 64);
  var dtex = new THREE.Texture(dc); dtex.needsUpdate = true;
  var dustMat = new THREE.ParticleBasicMaterial({ size: 0.11, map: dtex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, color: 0xaaddff }); dustMat.fog = false;
  var dust = new THREE.ParticleSystem(dustGeo, dustMat); scene.add(dust);

  /* ---------- 建模 ---------- */
  function disposeModel(m) {
    if (!m) return;
    scene.remove(m);
    (function walk(o) { if (o.geometry && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} } if (o.material && o.material.dispose) { try { o.material.dispose(); } catch (e) {} } if (o.children) for (var i = 0; i < o.children.length; i++) walk(o.children[i]); })(m);
  }
  function materialize(m) {
    if (model) { scene.remove(model); model = null; }
    model = new THREE.Object3D(); model.add(m); scene.add(model);
    model.rotation.y = 0.32;
  }
  function build(id) {
    var token = ++loadToken;
    if (id === 'feisar') {
      // 先放一个占位，待 JSON 模型到达后替换（加载极快）
      var loader = new THREE.JSONLoader();
      loader.load('geometries/ships/feisar/feisar.js', function (geometry) {
        if (token !== loadToken) return;
        var tex = new THREE.Texture(); var img = new Image();
        var mat = new THREE.MeshPhongMaterial({ color: 0xffffff, ambient: 0x334455, specular: 0xffffff, shininess: 78, map: tex });
        img.onload = function () { tex.image = img; tex.needsUpdate = true; }; img.src = 'textures.full/ships/feisar/diffuse.jpg';
        var mesh = new THREE.Mesh(geometry, mat);
        materialize(mesh);
      });
    } else {
      var m = bkcore.hexgl.buildCraft(id);
      if (m) materialize(m);
    }
  }

  /* ---------- 参数卡片 ---------- */
  var TOTAL = 4;
  function $(id) { return document.getElementById(id); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  var TRACKS_META = {
    cityscape: { zh: '夜行线', en: 'NIGHTLINE', km: '3.8 km', weather: { zh: '霓虹都市', en: 'NEON CITY' } },
    aurora: { zh: '极光冰原', en: 'AURORA VEIL', km: '3.7 km', weather: { zh: '极光 · 冰晶', en: 'AURORA · ICE' } },
    ember: { zh: '熔核裂谷', en: 'EMBER RIFT', km: '3.8 km', weather: { zh: '熔岩 · 火山灰', en: 'LAVA · ASH' } },
    solaris: { zh: '霞光天环', en: 'SOLARIS RING', km: '3.8 km', weather: { zh: '晚霞 · 云海', en: 'SUNSET · CLOUDS' } }
  };
  var ACCENTS = { cityscape: { c: 0x9d7bff, ice: 0x7ee0ff, css: '#a78bfa' }, aurora: { c: 0x67e8ff, ice: 0xa477ff, css: '#67e8ff' }, ember: { c: 0xff8a24, ice: 0xffd06a, css: '#ff9a4d' }, solaris: { c: 0xffc46b, ice: 0xff7fae, css: '#ffc46b' } };

  function updateCard() {
    if (!currentCraft) return;
    var c = currentCraft, lang = currentLang, zh = lang === 'zh';
    if ($('cc-num')) $('cc-num').textContent = pad2(c.order + 1);
    if ($('cc-role')) $('cc-role').textContent = c.role[lang] || c.role.zh;
    if ($('cc-name')) $('cc-name').innerHTML = c.id === 'feisar' ? 'FEISAR <em>MK II</em>' : c.name + ' <em>' + c.cn + '</em>';
    $('cc-k-speed').textContent = zh ? '极速' : 'SPEED'; $('cc-k-handling').textContent = zh ? '操控' : 'HANDLING'; $('cc-k-shield').textContent = zh ? '护盾' : 'SHIELD';
    ['speed', 'handling', 'shield'].forEach(function (k) {
      var v = c.rating[k];
      $('cc-v-' + k).style.width = Math.round(v * 100) + '%';
      $('cc-n-' + k).textContent = Math.round(v * 100);
    });
    if (currentTheme) {
      var m = TRACKS_META[currentTheme.id] || TRACKS_META.cityscape;
      $('cc-track-k').textContent = zh ? '当前赛道' : 'CIRCUIT';
      $('cc-track-v').textContent = (zh ? '约 ' : '~') + m.km + '  ·  ' + (zh ? m.zh : m.en);
      $('cc-track-weather').textContent = m.weather[lang] || m.weather.zh;
    }
  }

  function resize() {
    var w = canvas.clientWidth || window.innerWidth * 0.6, h = canvas.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  var lastT = performance.now();
  function tick() {
    requestAnimationFrame(tick);
    var now = performance.now(), dt = Math.min(50, now - lastT); lastT = now;
    if (paused || document.getElementById('step-1').style.display === 'none') return;
    if (canvas.offsetParent === null) return;
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (w > 0 && (Math.abs(camera.aspect - w / h) > 0.002)) resize();
    var t = now * 0.001;
    if (model) {
      model.rotation.y = 0.28 + Math.sin(t * 0.42) * 0.52;
      model.position.y = 0.02 + Math.sin(t * 0.9) * 0.045;
    }
    ring.scale.set(1 + 0.006 * Math.sin(t * 1.4), 1 + 0.006 * Math.sin(t * 1.4), 1);
    ring2.rotation.z = t * 0.12; ring3.rotation.z = -t * 0.22;
    ring2.position.y = -0.17 + Math.sin(t * 0.8) * 0.03;
    dust.rotation.y = t * 0.025;
    var pulse = 0.5 + 0.5 * Math.sin(t * 0.7);
    dustMat.opacity = 0.45 + 0.2 * pulse;
    renderer.render(scene, camera);
  }

  window.VantaShowroom = {
    paused: false,
    pause: function () { paused = true; },
    kick: function () { paused = false; },
    setLang: function (lang) { currentLang = lang; updateCard(); },
    setCraft: function (craft) {
      if (!craft) return;
      currentCraft = craft;
      if (builtId !== craft.id) { builtId = craft.id; build(craft.id); }
      updateCard();
    },
    setTheme: function (track) {
      if (!track) return;
      currentTheme = track;
      var a = ACCENTS[track.id] || ACCENTS.cityscape;
      ringMat.color.setHex(a.c); ring2Mat.color.setHex(a.c); ring3Mat.color.setHex(a.ice);
      rim.color.setHex(a.c); dustMat.color.setHex(a.ice);
      paintDeck(a.css);
      updateCard();
    }
  };
  window.addEventListener('resize', resize);
  // 默认主题色，避免 launch 尚未调用时展台空白
  paintDeck('#a78bfa');
  window.VantaShowroom.setTheme({ id: 'cityscape' });
  if (window.YG && YG.lang) window.VantaShowroom.setLang(YG.lang);
  tick();
})();
