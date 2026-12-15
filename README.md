# VANTA 2.0 · YGR CIRCUIT SERIES

> 在 HexGL 既有引擎与夜行线场景之上扩展的 **4 赛道 × 4 赛艇** 版本。  
> 原版作者与许可：Thibaut “BKcore” Despoulain / HexGL，见仓库 `LICENSE` 与各源文件头部的版权声明。

## 2.1 新作：夜行手令 · 真正的手势夜航

主菜单新增「**手势新作 · 夜行手令**」，进入 [`handline.html`](handline.html)：一个**真正用摄像头和本机 MediaPipe GestureRecognizer 识别手势**的独立一分钟街机模式。

- 张开手掌、握拳、比耶分别对应开掌 / 握拳 / 胜利三种手印；左右移动手掌同时控制夜梭变道。
- 60 秒、36 道手令门、三枚夜航护盾、连印倍率、S–D 评阶与本机最佳成绩；缺手自动暂停冻结计时，手回来再继续。
- 摄像头帧不离开浏览器：模型与 WASM 均随站点本地提供，不依赖 Leap Motion 或其他体感外设。
- 主菜单旧操作循环仅保留键盘 / 触控 / 手柄，旧的失联 Leap 选项已移除且不再加载脚本；夜行手令中的键盘模式明确标注为试玩。
- 实现、操作、隐私、第三方许可与实测记录见 [`handline/README.md`](handline/README.md)。

在线入口：<https://qing-afk1.github.io/vanta-racer/handline.html>

---

## 2.0 新增内容

### 三台原创赛艇（运行时建模，无外部模型文件）

| 赛艇 | 定位 | 颜色 / 构型 | 手感倍率（相对基础） |
| --- | --- | --- | --- |
| **VESPER · 暮星** | 重型远航拦截机 | 酒红 / 香槟金；双体宽翼、三喷口 | 极速 ×1.085、转向 ×0.89、护盾损耗 ×0.78 |
| **LYRA · 天琴** | 流线全能型 | 珠光白 / 钛紫 / 冰蓝；针鼻长身、大三角翼、紫焰 | 极速 ×1.03、推力 ×1.07、转向 ×1.07 |
| **NOVA · 新星** | 实验轻型截击机 | 碳黑 / 霓虹青柠 / 冰青；前掠鹰翼、四联推进器 | 极速 ×0.98、推力 ×1.16、转向 ×1.15、护盾损耗 ×1.2 |
| FEISAR MK II | 经典全能 | 原版模型与贴图 | 原始数值 |

原 FEISAR 仍可选；四台赛艇在任意赛道可用。`VantaShips.js` 以放样机身（椭圆截面沿 z 轴）、后掠翼切片、垂尾/座舱/喷口构建原创模型，并用真实 Three.js 网格呈现。

### 三条原创赛道

| 赛道 | 主题 | 走向 | 特点 |
| --- | --- | --- | --- |
| **AURORA VEIL · 极光冰原** | 青蓝极光 / 冰晶群 | 高速流畅的泪滴回环 | 自写 GLSL 极光帘、星点、冰晶簇、飘雪、桥墩冰晶支撑 |
| **EMBER RIFT · 熔核裂谷** | 熔金橙 / 火山灰 | 多节奏点弯道 | 玄武岩尖柱群、巨型火山锥、裂纹余烬路面、上升火星 |
| **SOLARIS RING · 霞光天环** | 晚霞金 / 紫红 / 玫瑰 | 高速 + 节奏弯 | 自写条纹落日 GLSL、悬浮金环雕塑、白金方尖碑、浮空光尘 |

每条新赛道在运行时由一个向心 Catmull-Rom 闭合中心线同时生成：

- **可驾驶碰撞图（照原版 Cityscape 约定）**：纯白 `r=255` 是完整可行驶路面，边缘抗锯齿灰阶 `r<255` 即碰撞区，外场纯黑。原版 `ShipControls.collisionCheck` 判定：`r<255` 立即擦碰减速并扣护盾；左右探针（±4px）与前方探针（+2px）都 `r<128` 时调用 `fall()`，1.5 秒后 `destroyed=true` → `DESTROYED`。没有额外改判定条件。检查点 `rgb(255,255,0..2)`、加速带 `rgb(255,0,0)` 沿用原编码。
- **路面宽度与边界一致**：半宽 `W=82`、`runoff=22`（原版 Cityscape 纯白路面约 82 世界单位宽，这里约为 2 倍，留出键盘操控余量）。碰撞白区半宽 `W+1=83`，与两侧 `W..W+22` 的宽路缘石内沿对齐；路缘石用亮色/深色交替块（极光青蓝、熔岩橙、晚霞金），外缘之外即迅速进入致死区。内部虚线光轨降为细、低透明度辅助线，不再是误认的边界。
- **高度场（解析求解，非粗糙栅格）**：`heightMap.getPixelFBilinear(fx,fy)` 将世界坐标投影到最近中心线段并线性插值两端高度，返回 `(elevation - 4) * 10`；`ShipControls.heightCheck` 用 `raw/10 + heightBias(4.65)` 得到 `elevation + 0.65`。路面网格使用同一组 `elevation` 采样，因此全赛道一致，不会再出现局部高度图错误把车吸到路面以下。
- **几何与灯光**：平铺科技纹理路面、宽幅交替色路缘石、低透明辅助光轨、侧裙、底缘光；景物偏移按新路宽重新留白。
- **主题天际与景观**：三套天空着色器、各自的地标群与粒子动画；
- **门架**：起终点及两个 Sector 分段门的霓虹立柱与 Canvas 纹理横幅。

### 菜单与 HUD 升级

- 新增 **载具** 与 **赛道** 选择项，直接点击循环切换。
- 右侧 **实时 3D 展台**：`showroom.js` 用独立 Three.js 渲染器展示所选赛艇，自动旋转、全息刻度盘、主题色灯环与星尘；切换赛道时整页背景随主题变色。
- 新展台参数卡片：定位、极速 / 操控 / 护盾三项评分（随赛艇切换动画更新）、当前赛道 / 里程 / 气候。
- HUD 主题化：赛艇数字 / 护盾条 / 光条颜色随赛道配色。
- URL 直达参数：`?craft=feisar|vesper|lyra|nova`、`?track=cityscape|aurora|ember|solaris`；与 `?lang=zh|en`、`?autostart=1`、`?godmode=1`、`?difficulty=1` 可组合，例如：
  `http://127.0.0.1:8124/?lang=zh&track=aurora&craft=vesper`
- 版本号 `2.0.0`。

## 新增 / 修改文件

| 文件 | 说明 |
| --- | --- |
| `bkcore/hexgl/VantaShips.js` | **新增** 3 台原创赛艇的放样/机翼/推进器建模与手感注册表 |
| `bkcore/hexgl/VantaWorlds.js` | **新增** 三条主题赛道的中心线、原版约定碰撞图、解析高度场、路面/路缘石/光轨、天空 GLSL、景观、门架与主题动画 |
| `showroom.js` | **新增** 菜单实时 3D 展台、全息底盘与参数卡片逻辑 |
| `launch.js` | 接入赛艇/赛道状态、URL 参数、主题切换与 HUD 取色；开赛时暂停展台释放 GPU |
| `brand.js` | 版本 2.0.0，中英文 craft / track 前缀 |
| `index.html` | 展台画布、选择按钮、参数卡片、新脚本、完整原作者署名 |
| `css/theme.css` | 展台/卡片样式、四套主题菜单底色、紧凑布局与响应式隐藏 |
| `bkcore/hexgl/HexGL.js` | 接收 `craftId`、按 `craft.tune` 调校、Bloom 强度读取赛道主题值 |
| `bkcore/hexgl/ShipEffects.js` | 支持原创赛艇的矢量光焰数组（脉动、按油门/加速拉伸） |
| `bkcore/hexgl/tracks/Cityscape.js` | 原夜行线兼容三种新赛艇；不改变 FEISAR 原始路径 |

## 运行

```bash
node serve.mjs
# 打开 http://127.0.0.1:8124/
```

默认组合为 FEISAR MK II + 夜行线（保持原版体验）；点击「载具」「赛道」切换，或使用上方 URL 参数。键位沿用 WASD / 方向键、Q/E 气刹、Esc 重开。

## 已完成验证

在 Chrome 158 Headless（SwiftShader WebGL）无头实测：

- 4 条赛道均可加载并进入 step=4，控制台无脚本异常；
- 新赛道与雪碧/粒子/光轨/主题天空经 composer 实际渲染截图核对；
- 三条新赛道 `Gameplay.checkPoint()` 在整条可行驶宽度内返回 `0/1/2`，加速带像素为 `rgb(255,0,0)`；碰撞图径向采样：中心到 `±82` 纯白 255，边缘灰阶后到外场 0（死亡探针阈值 128 与原版一致）。
- 高度回归：对 aurora / ember / solaris 所有中心线采样点，解析高度与路面几何误差恒为 `+0.65` 悬浮余量（即零误差）；修复前旧栅格法在三条赛道分别最大偏低 29.5 / 41.5 / 30.1 世界单位，已废弃。
- 固定 60Hz 物理步进验证（每条 9000 步 ≈150 秒）：AURORA×LYRA、EMBER×LYRA、SOLARIS×NOVA、EMBER×VESPER 全部持续循线超过 7.6 圈；最大横向偏移 ≤64.4（< 路面半宽 82），护盾始终 100%，从未碰撞、坠落或下穿路面；运动时相对目标高度的最大滞后 ≤1.52 单位（正常阻尼跟踪）。
- 菜单按钮循环切换 craft/track、点击开始 → 提示页 → 实际载入正确 `hexgl.craftId / track.trackId`；经典夜行线分别用原版 FEISAR 与原创 NOVA 回归截图正常。

## 说明与边界

- 三条新赛道复用原版 HexGL 的 HUD/音效资源清单（`Cityscape.load`），避免复制资源；几何、材质、天空、碰撞与高度图均为本次新增。
- r53 的 `shipEffects` 碰撞粒子挂载在原创 `Object3D` 根上会出现异常放大，原创赛艇关闭旧粒子池，由各主题粒子系统承担氛围效果。
- 原创模型为运行时程序化建模（低多边形硬表面风格），不是外部手工雕刻高模；若后续需要进一步提升写实度，可独立替换 `VantaShips.js` 中对应 build 函数。
- VANTA 2.0 已推送到 GitHub `main`，后续修复（高度场 / 边界规则）继续以 `main` 为准。

---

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
  libs/               Three.js r53、后处理（Leap Motion 仅留原始档案，页面不再加载）
  handline.html       夜行手令 · 手势夜航仪表页面
  css/handline.css    手势新作独立视觉系统
  handline/js/        手势输入 / 游戏规则与渲染 / 合成音效 / 界面状态机
  handline/vendor/    本地 MediaPipe GestureRecognizer 模型、WASM 与许可
  textures/           低清贴图；textures.full/ 是高清版（互换两个目录即可切换）
  geometries/         赛道与飞船几何
  audio/              ogg
```

## 还没做 / 可以接着做

- 天空盒换成真正生成的夜空（现在是原图调色），配城市灯火自发光贴图
- 幽灵车 / 最佳圈速回放（`RaceData.js` 已有导出雏形）
- 在线排行榜（原来是写死的 `Ladder.js`，可接自己的接口）
- 手机端触控 UI（`css/mobile-controls-*.jpg` 现成素材没启用）

## 授权

见 `LICENSE` 与各源文件头部的版权声明。
美术资源：HexMKI 船体模型 Charnel，赛道贴图 Nobiax。
