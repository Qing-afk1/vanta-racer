# VANTA · 夜行线

在线试玩：<https://qing-afk1.github.io/vanta-racer/>　源码：<https://github.com/Qing-afk1/vanta-racer>

一款在浏览器里跑的反重力竞速游戏：WebGL 渲染 + Canvas HUD，中英双语。
品牌、文案、赛历、键位、手感全部收敛到单一配置文件——改一处，全局生效。

```
cd yg-racer
node serve.mjs          # 打开 http://127.0.0.1:8124/
```

必须走 HTTP，`file://` 下浏览器会拦掉纹理和音频。

---

## 已经改了什么

| 位置 | 改动 |
| --- | --- |
| `brand.js` | **新增**。品牌唯一真相来源：名称、中文副标、赛历、配色、文案、语言包、手感档位。引擎各处读它，缺字段回退英文。 |
| `index.html` | 重写外壳：去掉第三方统计脚本与站外分享链接；菜单左对齐为任务简报；新增 CLASS（难度）与语言切换；**默认中文**。 |
| `css/theme.css` | **新增**。整站视觉：夜行紫 `#8b5cf6` + 冰蓝 `#7ee0ff`，发丝分隔线，六边形 hover 标记，响应式与 reduced-motion。 |
| `css/bg.jpg` | 重新调色为夜间色调（原图备份在 `../assets-orig/css/bg.jpg`）。 |
| `launch.js` | 重写：文案/配色取自 `brand.js`，新增难度选项、`?autostart=1` 与 `?debug=1` 开发开关。 |
| `bkcore/hexgl/HUD.js` | 数字与圈数换品牌色；速度条叠品牌紫、护盾条叠冰蓝（`source-atop` 着色，保留原贴图明暗）；中文字幕按 0.58 缩放。 |
| `bkcore/hexgl/HexGL.js` | 暗角颜色改为品牌色。 |
| `bkcore/hexgl/tracks/Cityscape.js` | 环境光/太阳光/加速焰/暗角改为品牌色，护盾告急用 `#ff3355`。 |
| `bkcore/hexgl/Gameplay.js` | HUD 文案走 `YG.t()`，"Get ready / Go / Final lap / Finish / Destroyed" 全部可改。 |
| `textures/`、`textures.full/` | 天空盒 6 面 + 赛道/楼体/起点 diffuse 重新做夜间调色（20 张，原图在 `../assets-orig/`）。 |
| `serve.mjs` | **新增**。零依赖静态服务器，带 ogg/字体 MIME。 |

## 汉化 / 多语言

界面**默认中文**，右上角 `EN / 中文` 一键切换，选择写进 `localStorage`，也能用 URL 指定：
`?lang=zh` / `?lang=en`。

覆盖范围：

- 主菜单：开始比赛、等级、操作、画质、HUD、制作名单、版本
- 右下赛历：赛道 / 圈数 / 载具
- 载入页：正在载入赛道（失败时"载入失败 · 资源名"）
- 过场：点击 / 触摸继续、点击 / 触摸再跑一次
- 游戏内 HUD：准备、出发、最后一圈、完成、已撞毁
- 制作名单整页（含授权说明）

实现方式：`brand.js` 里 `i18n.zh` / `i18n.en` 两套词条，引擎用 `YG.t()`（平铺键）和
`YG.tn('prefix'|'opt'|'spec', key)`（分组键）取值，缺失自动回退英文。

排版上有个坑：**Bebas Neue 没有汉字字形**，中文界面在 `css/theme.css` 里用
`[data-lang="zh"]` 切回 `--text` 字体栈并收紧字距；HUD 是 canvas 绘制，走
`YG.fontStack()` 返回带 `Microsoft YaHei / PingFang SC` 回退的字体栈，中文提示语再乘
`messageScale`（0.58）缩放，否则四个字会撑满屏。

**仍未汉化**（烘焙在贴图里的美术）：赛道起点横梁的 `START` 字样、飞船机身编号贴花。
要改就得重画 `textures*/tracks/cityscape/start/start.jpg` 和飞船 diffuse，属于美术活。

## 键位

初版只有方向键（上下左右 + A/D 气刹），60% / 紧凑键盘没有独立方向键就玩不动。
现在改成 **WASD 主控**，方向键仍然可用：

| 动作 | 默认键 | 别名 |
| --- | --- | --- |
| 加速 | `W` | `↑` |
| 减速 | `S` | `↓` |
| 转向 | `A` `D` | `←` `→` |
| 左侧气刹 | `Q` | `Shift` |
| 右侧气刹 | `E` | `空格` |
| 重开 | `Esc` | — |

注意 **`A`/`D` 不再是气刹**，改成了转向 —— 气刹整体挪到 `Q`/`E`，
再加 `Shift`/`空格` 作别名。两套同时生效，不用选。

实现：`ShipControls.js` 里把原来的 `switch(event.keyCode)` 换成查表，键位表在
`brand.js` 的 `keymap`，值是 `KeyboardEvent.key`（小写）：

```js
keymap: {
  forward:  ['arrowup', 'w'],
  backward: ['arrowdown', 's'],
  left:     ['arrowleft', 'a'],
  right:    ['arrowright', 'd'],
  ltrigger: ['q', 'shift'],
  rtrigger: ['e', ' ']      // ' ' 是空格
}
```

想换成右手配列（`i`/`k`/`j`/`l`）或加小键盘，改这一个对象即可。

进入赛道前会显示一张键位表（`#keys-panel`，文案在 `brand.js` 的 `i18n.*.keys`）。

> 进游戏前把输入法切到英文。中文输入法激活时浏览器报的 `key` 是 `Process`，
> 任何键位映射都收不到，表现就是"按了没反应"。

## 撞毁音效

原来 DESTROYED 状态只有一行文字：`destroyed.ogg` 虽然加载了，但代码里从来没播过。

现在：

- `audio/explosion.wav` —— 用 Python + NumPy **程序化合成**的 2.8 秒分层爆炸：
  低频冲击（90 Hz 快速下滑到 32 Hz）、宽带爆裂（白噪声 2.6 kHz 低通）、
  260 个随机金属碎片脉冲（2.5–7.8 kHz）、长尾轰鸣（远处反射），左右声道去相关。
  生成脚本 `tools/make_explosion.py`，重跑即可换种子/时长/厚度。
- 触发时序：撞毁瞬间先掐掉 `wind` → 播 `explosion` → 620 ms 后叠 `destroyed` 尾音。
- 音量与延时在 `brand.js` 的 `audio` 段：

```js
audio: {
  explosionVolume: 0.95,
  destroyedVolume: 0.5,
  destroyedDelay: 620
}
```

```bash
python tools/make_explosion.py     # 重新合成（需要 numpy）
```

## 改你自己的东西

**改名字和配色**：只动 `brand.js`。

```js
window.YG = {
  name: 'VANTA', latin: 'VANTA', cn: '夜行线',
  series: 'YGR CIRCUIT SERIES', circuit: '01 · NIGHTLINE',
  color: { signal: 0x8b5cf6, ice: 0x7ee0ff, danger: 0xff3355, ambient: 0x9b93b8, sun: 0xfff0e2 },
  css:   { signal: '#8b5cf6', ice: '#7ee0ff', danger: '#ff3355' },
  copy:  { start: 'START', ready: 'GET READY', go: 'GO', lapFinal: 'FINAL LAP', ... }
};
```

`color` 给 WebGL/Canvas，`css` 给样式表，两套要一起改。
`index.html` 里的 `<h1 id="brand-mark">` 由 `launch.js` 用 `YG.latin` 覆盖，写死也不怕。

**改手感**：`HexGL.prototype.tweakShipControls`（`bkcore/hexgl/HexGL.js` 末尾）。
`difficulty === 0` 是休闲档，`=== 1` 是竞技档；菜单里的 CLASS 就是切这个。
现在菜单默认给的是 **0（CASUAL）**，竞技档更快、漂移更凶、护盾更脆。

**还原原始画风**：

```
python _grade_night.py --restore     # 在上级目录，把 assets-orig/ 拷回 textures/
```

## 开发开关

| URL 参数 | 作用 |
| --- | --- |
| `?autostart=1` | 跳过菜单直接开赛（截图 / 冒烟测试用） |
| `?quality=0..3` | LOW / MID / HIGH / VERY HIGH |
| `?hud=0` | 关 HUD |
| `?difficulty=1` | 竞技档 |
| `?debug=1` | 把加载进度和异常写进 `document.title` |

## 目录

```
yg-racer/
  brand.js            品牌配置（先改这里）
  index.html          外壳
  launch.js           菜单 ↔ 引擎
  css/theme.css       视觉
  bkcore/hexgl/       游戏逻辑：主循环 / HUD / Gameplay / ShipControls / tracks
  bkcore.coffee/      工具与控制器（CoffeeScript 源 + 编译产物）
  libs/               Three.js r53、后处理、Leap Motion
  textures/           低清贴图；textures.full/ 是高清版（互换两个目录即可切换）
  geometries/         赛道与飞船几何
  audio/              ogg
```

## 还没做 / 可以接着做

- 天空盒换成真正生成的夜空（现在是原图调色），配城市灯火自发光贴图
- 第二赛道（复制 `Cityscape.js` 改 `lib` 路径与 `checkpoints`）
- 幽灵车 / 最佳圈速回放（`RaceData.js` 已有导出雏形）
- 在线排行榜（原来是写死的 `Ladder.js`，可接自己的接口）
- 手机端触控 UI（`css/mobile-controls-*.jpg` 现成素材没启用）

## 授权

见 `LICENSE` 与各源文件头部的版权声明。
美术资源：HexMKI 船体模型 Charnel，赛道贴图 Nobiax。