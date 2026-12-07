/* ============================================================
 * VANTA — launch.js
 * 菜单 ↔ HexGL。文案/配色/语言全部取自 brand.js。
 * 支持 ?lang=zh|en、?autostart=1、?debug=1，以及菜单内语言切换（写 localStorage）。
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

  /* ---------------- 选项定义 ---------------- */
  var ITEMS = [
    { key: 'difficulty', labels: ['casual', 'pro'], dflt: (Y.difficulty && Y.difficulty.default) || 0 },
    { key: 'controlType', prefix: 'controls', labels: ['keyboard', 'touch', 'leap', 'gamepad'], dflt: touch ? 1 : 0 },
    { key: 'quality', labels: ['low', 'mid', 'high', 'veryhigh'], dflt: 3 },
    { key: 'hud', labels: ['off', 'on'], dflt: 1 },
    { key: 'godmode', labels: ['off', 'on'], dflt: 0 }
  ];

  var state = {};
  ITEMS.forEach(function (it) {
    var fromUrl = parseInt(u(it.key), 10);
    var v = isNaN(fromUrl) ? it.dflt : fromUrl;
    state[it.key] = ((v % it.labels.length) + it.labels.length) % it.labels.length;
  });

  /* ---------------- 文案渲染（可反复调用） ---------------- */
  function circuitName() {
    var c = (Y.circuit && Y.circuit[Y.lang]) || '';
    return c.split('·').pop().trim();
  }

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
    $('s-credits').textContent = Y.t('credits');
    $('s-lang').textContent = Y.t('lang');
    $('version').textContent = 'V' + (Y.version || '');

    ITEMS.forEach(function (it) {
      var el = $('s-' + it.key);
      if (!el) return;
      var label = it.labels[state[it.key]];
      el.textContent = Y.tn('prefix', it.prefix || it.key) + Y.tn('opt', label);
    });

    $('k-circuit').textContent = Y.tn('spec', 'circuit');
    $('k-laps').textContent = Y.tn('spec', 'laps');
    $('k-craft').textContent = Y.tn('spec', 'craft');
    $('spec-circuit').textContent = circuitName();
    $('spec-laps').textContent = String(Y.laps || 3);
    $('spec-craft').textContent = Y.craft || '';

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

    $('c-this-build-title').textContent = Y.t('credits_thisBuild');
    $('c-original-title').textContent = Y.t('credits_original');
    $('c-contrib-title').textContent = Y.t('credits_contributors');
    $('c-graphics-title').textContent = Y.t('credits_graphics');
    $('c-engine-title').textContent = Y.t('credits_engine');
    $('c-close').textContent = Y.t('credits_close');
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

  /* ---------------- 游戏启动 ---------------- */
  function init(controlType, quality, hud, godmode, difficulty) {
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
      track: 'Cityscape'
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

  /* ---------------- 界面动作 ---------------- */
  $('step-2').addEventListener('click', function () {
    $('step-2').style.display = 'none';
    $('step-3').style.display = 'block';
    init(state.controlType, state.quality, state.hud, state.godmode, state.difficulty);
  });

  $('step-5').addEventListener('click', function () {
    window.location.reload();
  });

  $('s-credits').addEventListener('click', function (e) {
    e.stopPropagation();
    $('step-1').style.display = 'none';
    $('credits').style.display = 'block';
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
      $('step-1').style.display = 'none';
      $('step-2').style.display = 'block';
    });
  }

  /* ---------- 开发用直达：?autostart=1 跳过菜单 ---------- */
  if (u('autostart') === '1' && hasWebGL()) {
    $('step-1').style.display = 'none';
    $('step-2').style.display = 'none';
    $('step-3').style.display = 'block';
    init(state.controlType, state.quality, state.hud, state.godmode, state.difficulty);
  }
})();