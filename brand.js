/* ============================================================
 * VANTA — 品牌 + 语言配置
 * 一个文件改完品牌：名称、口号、配色、文案、手感调参。
 * 加载顺序：brand.js 必须最先加载（index.html 里第一个 script）。
 * ============================================================ */
(function () {
  var LANGS = ['zh', 'en'];
  var stored = null;
  try { stored = localStorage.getItem('vanta-lang'); } catch (e) {}
  var initial = (location.search.match(/[?&]lang=(zh|en)/) || [])[1] || stored || 'zh';
  if (LANGS.indexOf(initial) < 0) initial = 'zh';

  window.YG = {
    name: 'VANTA',
    latin: 'VANTA',
    cn: '夜行线',
    series: 'YGR CIRCUIT SERIES',
    version: '2.1.0',
    tagline: '以 700 km/h 掠过这座不睡的城市。',

    lang: initial,
    langs: LANGS,

    /* 十六进制整数，给 three.js / canvas 用 */
    color: {
      base: 0x0b0a10,
      panel: 0x15121f,
      ink: 0xefeaf7,
      signal: 0x8b5cf6,   /* 品牌紫：HUD 数字、暗角 */
      ice: 0x7ee0ff,      /* 冰蓝：加速焰、速度条 */
      danger: 0xff3355,   /* 护盾告急 */
      ambient: 0x9b93b8,  /* 场景环境光 */
      sun: 0xfff0e2
    },

    /* 给 CSS 用的字符串形式 */
    css: {
      signal: '#8b5cf6',
      ice: '#7ee0ff',
      danger: '#ff3355'
    },

    /* 手感：difficulty 0 = 休闲，1 = 竞技（原版 tweakShipControls 已支持） */
    difficulty: { default: 0 },

    /* 键位：值与 KeyboardEvent.key 一致（小写）。
     * 默认 WASD 主控，方向键 / Q / E / Shift / 空格 为并列别名。
     * 想做自己的配列就整块替换。 */
    keymap: {
      forward: ['arrowup', 'w'],
      backward: ['arrowdown', 's'],
      left: ['arrowleft', 'a'],
      right: ['arrowright', 'd'],
      ltrigger: ['q', 'shift'],
      rtrigger: ['e', ' ']
    },

    /* 音频：撞毁时的爆炸与尾音 */
    audio: {
      explosionVolume: 0.95,   // 合成爆炸 audio/explosion.wav
      destroyedVolume: 0.5,    // 原版 destroyed.ogg 尾音
      destroyedDelay: 620      // 尾音延后（毫秒）
    },

    /* 赛历 */
    circuit: { zh: '01 · 夜行线', en: '01 · NIGHTLINE' },
    craft: 'FEISAR MK II',
    laps: 3,

    /* ---------------- 文案 ---------------- */
    i18n: {
      zh: {
        /* 菜单 */
        start: '开始比赛',
        handline: '手势新作 · 夜行手令',
        credits: '制作名单',
        lang: 'EN',
        prefix: { craft: '载具：', track: '赛道：', difficulty: '等级：', controls: '操作：', quality: '画质：', hud: 'HUD：', godmode: '无敌：' },
        opt: {
          casual: '休闲', pro: '竞技',
          keyboard: '键盘', touch: '触控', gamepad: '手柄',
          low: '低', mid: '中', high: '高', veryhigh: '极高',
          off: '关', on: '开'
        },
        /* 规格列 */
        spec: { circuit: '赛道', laps: '圈数', craft: '载具' },
        /* 步骤页 */
        loading: '正在载入赛道',
        loadFail: '载入失败',
        clickContinue: '点击 / 触摸继续',
        raceAgain: '点击 / 触摸再跑一次',
        noWebgl: '浏览器不支持 WebGL',
        /* 游戏内 HUD */
        ready: '准备',
        go: '出发',
        lapFinal: '最后一圈',
        finish: '完成',
        destroyed: '已撞毁',
        /* 名单 */
        credits_thisBuild: '本版本',
        credits_original: '渲染',
        credits_contributors: '音频',
        credits_graphics: '美术资源',
        credits_engine: '工程',
        credits_close: '点击任意处返回',
        /* 键位说明（紧凑键盘友好） */
        keys: [
          ['W', '加速'],
          ['S', '减速'],
          ['A / D', '转向'],
          ['Q / Shift', '左侧气刹'],
          ['E / 空格', '右侧气刹'],
          ['Esc', '重开一局']
        ]
      },
      en: {
        start: 'START',
        handline: 'NEW · HANDLINE',
        credits: 'CREDITS',
        lang: '中文',
        prefix: { craft: 'CRAFT: ', track: 'CIRCUIT: ', difficulty: 'CLASS: ', controls: 'CONTROLS: ', quality: 'QUALITY: ', hud: 'HUD: ', godmode: 'GODMODE: ' },
        opt: {
          casual: 'CASUAL', pro: 'PRO',
          keyboard: 'KEYBOARD', touch: 'TOUCH', gamepad: 'GAMEPAD',
          low: 'LOW', mid: 'MID', high: 'HIGH', veryhigh: 'VERY HIGH',
          off: 'OFF', on: 'ON'
        },
        spec: { circuit: 'CIRCUIT', laps: 'LAPS', craft: 'CRAFT' },
        loading: 'LOADING CIRCUIT',
        loadFail: 'LOAD FAILED',
        clickContinue: 'Click / touch to continue',
        raceAgain: 'Click / touch to race again',
        noWebgl: 'WebGL is not supported!',
        ready: 'GET READY',
        go: 'GO',
        lapFinal: 'FINAL LAP',
        finish: 'FINISH',
        destroyed: 'WRECKED',
        credits_thisBuild: 'This build',
        credits_original: 'Rendering',
        credits_contributors: 'Audio',
        credits_graphics: 'Artwork',
        credits_engine: 'Engineering',
        credits_close: 'Click anywhere to continue.',
        keys: [
          ['W / ↑', 'Thrust'],
          ['S / ↓', 'Brake'],
          ['A D / ← →', 'Steer'],
          ['Q / Shift', 'Left airbrake'],
          ['E / Space', 'Right airbrake'],
          ['Esc', 'Restart']
        ]
      }
    }
  };

  /* 卡片式取值：YG.t('start')，缺失回退英文，再回退 fallback */
  window.YG.t = function (key, fallback) {
    var Y = window.YG;
    var pack = Y.i18n[Y.lang] || Y.i18n.en;
    var v = pack[key];
    if (v == null) v = Y.i18n.en[key];
    return v == null ? fallback : v;
  };

  window.YG.tn = function (group, key, fallback) {
    var Y = window.YG;
    var pack = Y.i18n[Y.lang] || Y.i18n.en;
    var v = (pack[group] || {})[key];
    if (v == null) v = (Y.i18n.en[group] || {})[key];
    return v == null ? fallback : v;
  };

  window.YG.c = function (key, fallback) {
    var c = window.YG && window.YG.color;
    var v = c && c[key];
    return typeof v === 'number' ? v : fallback;
  };

  /* HUD canvas 的字体栈：中文必须带回退，否则 Bebas 里没有字形 */
  window.YG.fontStack = function () {
    return window.YG.lang === 'zh'
      ? '"BebasNeueRegular", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
      : '"BebasNeueRegular", Arial, sans-serif';
  };

  window.YG.setLang = function (lang) {
    if (window.YG.langs.indexOf(lang) < 0) return window.YG.lang;
    window.YG.lang = lang;
    try { localStorage.setItem('vanta-lang', lang); } catch (e) {}
    document.documentElement.setAttribute('data-lang', lang);
    document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-CN' : 'en');
    return lang;
  };

  window.YG.toggleLang = function () {
    return window.YG.setLang(window.YG.lang === 'zh' ? 'en' : 'zh');
  };

  document.documentElement.setAttribute('data-lang', initial);
})();
