/* ============================================================
 * VANTA — launch.js
 * 菜单 ↔ HexGL。文案/配色/语言取自 brand.js。
 * 新增：赛艇 / 赛道选择（4 × 4），带动菜单右侧实时 3D 展台。
 * 支持 ?lang=zh|en、?craft=vesper|lyra|nova|feisar、
 *      ?track=cityscape|aurora|ember|solaris、?autostart=1&debug=1。
 * ============================================================ */
(function () {
  var Y = window.YG || {};
  var $ = function (id) { return document.getElementById(id); };
  var u = bkcore.Utils.getURLParameter;
  var touch = bkcore.Utils.isTouchDevice();

  /* ?debug=1：把加载状态 / 异常写进 document.title，便于无头环境排查 */
  var DEBUG = u('debug') === '1';
  if (DEBUG) {
    window.addEventListener('error', function (e) {
      document.title = 'ERR ' + (e.message || e.type);
    });
    var ce = console.error;
    console.error = function () {
      document.title = 'ERR ' + Array.prototype.join.call(arguments, ' ');
      ce.apply(console, arguments);
    };
  }

  /* ---------------- 赛艇 / 赛道清单 ---------------- */
  var CRAFTS = bkcore.hexgl.craftList();
  var TRACKS = [
    { id: 'cityscape', key: 'Cityscape', no: '01', zh: '夜行线', en: 'NIGHTLINE', km: '约 3.8 km', weather: { zh: '霓虹都市', en: 'NEON CITY' }, accent: '#8b5cf6', ice: '#7ee0ff' },
    { id: 'aurora', key: 'AuroraVeil', no: '02', zh: '极光冰原', en: 'AURORA VEIL', km: '约 3.7 km', weather: { zh: '极光 · 冰晶', en: 'AURORA · ICE' }, accent: '#67e8ff', ice: '#a99bff' },
    { id: 'ember', key: 'EmberRift', no: '03', zh: '熔核裂谷', en: 'EMBER RIFT', km: '约 3.8 km', weather: { zh: '熔岩 · 火山灰', en: 'LAVA · ASH' }, accent: '#ff9a4d', ice: '#ffd06a' },
    { id: 'solaris', key: 'SolarisRing', no: '04', zh: '霞光天环', en: 'SOLARIS RING', km: '约 3.8 km', weather: { zh: '晚霞 · 云海', en: 'SUNSET · CLOUDS' }, accent: '#ffc46b', ice: '#ff8fb0' }
  ];

  function indexOfParam(list, value) {
    if (value == null) return -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === value || list[i].key === value) return i;
    return -1;
  }

  /* ---------------- 选项定义 ---------------- */
  var ITEMS = [
    { key: 'difficulty', labels: ['casual', 'pro'], dflt: (Y.difficulty && Y.difficulty.default) || 0 },
    /* labels 是菜单显示项；values 是引擎控制编号（原 Leap 通道已从可选操作中移除）。 */
    { key: 'controlType', prefix: 'controls', labels: ['keyboard', 'touch', 'gamepad'], values: [0, 1, 3], dflt: touch ? 1 : 0 },
    { key: 'quality', labels: ['low', 'mid', 'high', 'veryhigh'], dflt: 3 },
    { key: 'hud', labels: ['off', 'on'], dflt: 1 },
    { key: 'godmode', labels: ['off', 'on'], dflt: 0 }
  ];

  var state = {};
  ITEMS.forEach(function (it) {
    var fromUrl = parseInt(u(it.key), 10);
    var v = isNaN(fromUrl) ? it.dflt : fromUrl;
    if (it.values) {
      var valueIndex = it.values.indexOf(v);
      state[it.key] = valueIndex >= 0 ? valueIndex : it.dflt;
    } else {
      state[it.key] = ((v % it.labels.length) + it.labels.length) % it.labels.length;
    }
  });
  state.craft = indexOfParam(CRAFTS, u('craft')); if (state.craft < 0) state.craft = 0;
  state.track = indexOfParam(TRACKS, u('track')); if (state.track < 0) state.track = 0;

  function craftName(c) {
    if (c.id === 'feisar') return 'FEISAR MK II';
    return Y.lang === 'zh' ? c.name + ' · ' + c.cn : c.name;
  }
  function trackName(t) { return t[Y.lang] || t.en; }

  /* ---------------- 文案渲染（可反复调用） ---------------- */
  function render() {
    document.documentElement.setAttribute('data-lang', Y.lang);
    document.documentElement.setAttribute('lang', Y.lang === 'zh' ? 'zh-CN' : 'en');
    document.title = Y.lang === 'zh'
      ? Y.name + ' ' + Y.cn + ' — ' + Y.series
      : Y.name + ' — ' + Y.series;

    $('brand-mark').textContent = Y.latin || Y.name || '';
    $('brand-cn').textContent = Y.cn || '';
    $('brand-series').textContent = Y.series || '';

    $('start').textContent = Y.t('start');
    $('s-handline').textContent = Y.t('handline');
    $('s-credits').textContent = Y.t('credits');
    $('s-lang').textContent = Y.t('lang');
    $('version').textContent = 'V' + (Y.version || '');

    ITEMS.forEach(function (it) {
      var el = $('s-' + it.key);
      if (!el) return;
      var label = it.labels[state[it.key]];
      el.textContent = Y.tn('prefix', it.prefix || it.key) + Y.tn('opt', label);
    });

    var craft = CRAFTS[state.craft], track = TRACKS[state.track];
    $('s-craft').textContent = Y.tn('prefix', 'craft') + craftName(craft);
    $('s-track').textContent = Y.tn('prefix', 'track') + track.no + ' · ' + trackName(track);

    $('k-circuit').textContent = Y.tn('spec', 'circuit');
    $('k-laps').textContent = Y.tn('spec', 'laps');
    $('k-craft').textContent = Y.tn('spec', 'craft');
    $('spec-circuit').textContent = trackName(track);
    $('spec-laps').textContent = String(Y.laps || 3);
    $('spec-craft').textContent = craftName(craft);

    $('loading-label').textContent = Y.t('loading');
    $('ctrl-help').textContent = Y.t('clickContinue');
    $('ctrl-help-end').textContent = Y.t('raceAgain');

    /* 键位表：紧凑键盘（无独立方向键）也能一眼看到 WASD */
    var pack = Y.i18n[Y.lang] || Y.i18n.en;
    var keys = pack.keys || Y.i18n.en.keys || [];
    $('keys-panel').innerHTML = keys.map(function (k) {
      return '<div class="key-row"><span class="key-cap">' + k[0] +
        '</span><span class="key-desc">' + k[1] + '</span></div>';
    }).join('');


    /* 菜单主题随所选赛道变色；3D 展台切换模型与灯光 */
    document.documentElement.setAttribute('data-track', track.id);
    document.documentElement.style.setProperty('--accent', track.accent);
    document.documentElement.style.setProperty('--signal', track.accent);
    if (window.VantaShowroom) {
      window.VantaShowroom.setCraft(craft);
      window.VantaShowroom.setTheme(track);
      window.VantaShowroom.setLang(Y.lang);
    }
  }

  render();

  /* ---------------- 选项点击 ---------------- */
  ITEMS.forEach(function (it) {
    var el = $('s-' + it.key);
    if (!el) return;
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      state[it.key] = (state[it.key] + 1) % it.labels.length;
      render();
    });
  });
  $('s-craft').addEventListener('click', function (e) { e.stopPropagation(); state.craft = (state.craft + 1) % CRAFTS.length; render(); showroomKick(); });
  $('s-track').addEventListener('click', function (e) { e.stopPropagation(); state.track = (state.track + 1) % TRACKS.length; render(); showroomKick(); });
  function showroomKick() { if (window.VantaShowroom) window.VantaShowroom.kick(); }

  /* ---------------- 游戏启动 ---------------- */
  function init(controlType, quality, hud, godmode, difficulty, trackKey, craftId) {
    // 清掉展台画布，把 WebGL 资源留给主渲染器
    if (window.VantaShowroom) window.VantaShowroom.pause();
    // HUD 取色：按所选赛道主题切换；夜行线保持经典紫 / 冰蓝
    var selTrack = TRACKS[state.track];
    if (selTrack && Y.css && Y.css.signal) {
      if (!Y._baseCss) Y._baseCss = { signal: Y.css.signal, ice: Y.css.ice };
      Y.css.signal = selTrack.id === 'cityscape' ? Y._baseCss.signal : selTrack.accent;
      Y.css.ice = selTrack.id === 'cityscape' ? Y._baseCss.ice : selTrack.ice;
    }
    var hexGL = new bkcore.hexgl.HexGL({
      document: document,
      width: window.innerWidth,
      height: window.innerHeight,
      container: $('main'),
      overlay: $('overlay'),
      gameover: $('step-5'),
      quality: quality,
      difficulty: difficulty,
      hud: hud === 1,
      controlType: controlType,
      godmode: godmode,
      track: trackKey,
      craftId: craftId
    });
    window.hexGL = hexGL;

    var progressbar = $('progressbar');
    return hexGL.load({
      onLoad: function () {
        hexGL.init();
        $('step-3').style.display = 'none';
        $('step-4').style.display = 'block';
        hexGL.start();
      },
      onError: function (s) {
        console.error('Resource load error: ' + s);
        var label = $('loading-label');
        if (label) label.textContent = Y.t('loadFail') + ' · ' + s;
      },
      onProgress: function (p, t, n) {
        progressbar.style.width = (p.loaded / p.total * 100) + '%';
        if (DEBUG) document.title = 'LOAD ' + p.loaded + '/' + p.total + ' ' + t + ':' + n;
      }
    });
  }

  function startSelected() {
    var craft = CRAFTS[state.craft], track = TRACKS[state.track];
    var controlItem = ITEMS.find(function (it) { return it.key === 'controlType'; });
    var controlValue = controlItem.values ? controlItem.values[state.controlType] : state.controlType;
    return init(controlValue, state.quality, state.hud, state.godmode, state.difficulty, track.key, craft.id);
  }

  /* ---------------- 界面动作 ---------------- */
  $('step-2').addEventListener('click', function () {
    $('step-2').style.display = 'none';
    $('step-3').style.display = 'block';
    startSelected();
  });

  $('step-5').addEventListener('click', function () {
    window.location.reload();
  });

  $('s-credits').addEventListener('click', function (e) {
    e.stopPropagation();
    $('step-1').style.display = 'none';
    $('credits').style.display = 'block';
  });

  /* 真正使用摄像头识别的独立手势游戏；旧 Leap 入口不再出现在操作轮盘。 */
  $('s-handline').addEventListener('click', function (e) {
    e.stopPropagation();
    window.location.href = 'handline.html';
  });

  $('credits').addEventListener('click', function () {
    $('step-1').style.display = 'block';
    $('credits').style.display = 'none';
  });

  $('s-lang').addEventListener('click', function (e) {
    e.stopPropagation();
    Y.toggleLang();
    render();
  });

  /* ---------------- WebGL 检测 ---------------- */
  function hasWebGL() {
    var canvas = document.createElement('canvas');
    var gl = null;
    try { gl = canvas.getContext('webgl'); } catch (err) {}
    if (gl == null) { try { gl = canvas.getContext('experimental-webgl'); } catch (err) {} }
    return gl != null;
  }

  var startBtn = $('start');
  if (!hasWebGL()) {
    startBtn.textContent = Y.t('noWebgl');
    startBtn.addEventListener('click', function () {
      window.location.href = 'https://get.webgl.org/';
    });
  } else {
    startBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (window.VantaShowroom) window.VantaShowroom.pause();
      $('step-1').style.display = 'none';
      $('step-2').style.display = 'block';
    });
  }

  /* ---------- 开发用直达：?autostart=1 跳过菜单 ---------- */
  if (u('autostart') === '1' && hasWebGL()) {
    $('step-1').style.display = 'none';
    $('step-2').style.display = 'none';
    $('step-3').style.display = 'block';
    if (window.VantaShowroom) window.VantaShowroom.pause();
    startSelected();
  }
})();
