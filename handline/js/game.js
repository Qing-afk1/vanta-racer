/* ============================================================
 * 夜行手令 · 航路模拟与 Canvas 渲染
 * 无外部美术依赖：夜空、灯城、光路、赛艇、手印与粒子全部程序化绘制。
 * ============================================================ */
import { SEALS } from './gestures.js';

export const RUN_DURATION = 60;
export const MAX_SHIELD = 3;
export const LANES = [-1.86, 0, 1.86];
const ROAD_HALF = 3.18;
const LANE_BOUNDARY = 0.93;
const GATE_RADIUS = 1.15;
/* 手印门是悬在夜路上的光构体，用较慢的景深速度让玩家在约一秒前就能读清手印。 */
const GATE_VISUAL_SPEED = 26;
const GATE_Y = 1.08;
const SHIP_Y = 0.62;
const CAMERA_Z = 7.6;
const CAMERA_Y = 2.28;
const BASE_SPEED = 54;
const LEAD_TIME = 0.115;
const TAU = Math.PI * 2;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function rngFrom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 固定种子的 60 秒手令表：前三次在中央教学，随后逐渐提速、换位、混序。 */
export function buildGatePlan() {
  const gates = [];
  const kinds = ['open', 'fist', 'victory'];
  const rand = rngFrom(0x4e494748);
  const opening = [
    { due: 3.8, gesture: 'open', laneIndex: 1 },
    { due: 5.75, gesture: 'fist', laneIndex: 1 },
    { due: 7.65, gesture: 'victory', laneIndex: 1 }
  ];
  let t = 9.35, i = 0, previous = 'victory', repeat = 0;
  while (t < RUN_DURATION - 1.45) {
    if (i < opening.length) {
      gates.push({ ...opening[i], index: i });
      i++;
      continue;
    }
    let gesture;
    do {
      gesture = kinds[Math.floor(rand() * kinds.length)];
    } while (gesture === previous && repeat >= 1);
    repeat = gesture === previous ? repeat + 1 : 0;
    previous = gesture;
    let laneIndex = Math.floor(rand() * 3);
    /* 不在连续两道门上要求同样的站位，让手真的要跟路。 */
    if (gates.length && laneIndex === gates[gates.length - 1].laneIndex) laneIndex = (laneIndex + 1 + Math.floor(rand() * 2)) % 3;
    gates.push({ index: i, due: +t.toFixed(3), gesture, laneIndex });
    i++;
    const progress = clamp((t - 9.35) / (RUN_DURATION - 10.6), 0, 1);
    t += lerp(1.78, 1.28, progress);
  }
  return gates.map(g => ({ ...g, lane: LANES[g.laneIndex] }));
}

export class HandlineGame {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onEvent = options.onEvent || (() => {});
    this.onFinish = options.onFinish || (() => {});
    this.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.mode = 'lobby';
    this.inputMode = 'gesture';
    this.visualTime = 0;
    this.travel = 0;
    this.elapsed = 0;
    this.speed = BASE_SPEED;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.matched = 0;
    this.shield = MAX_SHIELD;
    this.plan = buildGatePlan();
    this.gates = [];
    this.endReason = null;
    this.grade = 'D';
    this.endingTime = 0;
    this.player = { x: 0, vx: 0, bank: 0 };
    this.pose = 'none';
    this.steer = 0;
    this.particles = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '#ffd08a';
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.cx = 0;
    this.horizon = 0;
    this.focal = 0;
    this._lastAmbientX = null;
    this._stars = [];
    this._makeBackdrop();
    this.resize();
  }

  /* ------------------------------------------------------------
   * 视图与背景资产
   * ------------------------------------------------------------ */
  resize() {
    const w = Math.max(320, window.innerWidth || 1440);
    const h = Math.max(320, window.innerHeight || 900);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cx = w * 0.5;
    this.horizon = h * 0.392;
    this.focal = Math.min(h * 0.84, w * 0.72);
    this._buildBackdrop();
  }

  _makeBackdrop() {
    const rand = rngFrom(0x56414e54);
    this._stars = [];
    for (let i = 0; i < 110; i++) {
      this._stars.push({
        x: rand(), y: Math.pow(rand(), 1.38) * 0.39 + 0.012,
        r: lerp(0.45, 1.65, Math.pow(rand(), 2.5)),
        alpha: lerp(0.18, 0.8, rand()), phase: rand() * TAU,
        tint: rand() > 0.84 ? 'warm' : (rand() > 0.72 ? 'cool' : 'plain')
      });
    }
  }

  _buildBackdrop() {
    if (!this.w || !this.h) return;
    const { w, h, dpr } = this;
    const extra = 320;
    const cw = w + extra;
    const make = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(cw * dpr); c.height = Math.round(h * dpr);
      const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { c, x };
    };
    const far = make(), near = make();
    const horizon = this.horizon;

    /* 远层：薄雾里的高塔，微微偏蓝。 */
    {
      const g = far.x, r = rngFrom(0x20131231);
      let x = 0;
      while (x < cw) {
        const bw = lerp(18, 64, r());
        const tall = r() > 0.84;
        const bh = lerp(h * 0.035, h * (tall ? 0.215 : 0.125), Math.pow(r(), 1.55));
        const top = horizon - bh + 16;
        const grad = g.createLinearGradient(0, top, 0, horizon + 23);
        grad.addColorStop(0, tall ? 'rgba(39,51,101,0.72)' : 'rgba(31,43,87,0.66)');
        grad.addColorStop(1, 'rgba(22,26,63,0.18)');
        g.fillStyle = grad;
        g.fillRect(x, top, bw - 1, bh + 22);
        if (tall) {
          g.fillRect(x + bw * 0.47, top - bh * 0.15 - 2, Math.max(1, bw * 0.045), bh * 0.15 + 3);
          g.fillStyle = 'rgba(255,200,142,0.45)';
          g.fillRect(x + bw * 0.47 - 2, top - bh * 0.15 - 3, 5, 2);
        }
        /* 稀疏的窗，保持克制 */
        const cols = Math.max(1, Math.floor((bw - 5) / 5.2));
        const rows = Math.max(1, Math.floor(bh / 6.6));
        for (let cy = 0; cy < rows; cy++) {
          for (let cxi = 0; cxi < cols; cxi++) {
            if (r() > 0.19) continue;
            const warm = r() > 0.24;
            g.fillStyle = warm ? `rgba(255,204,143,${lerp(0.18, 0.52, r())})` : `rgba(118,191,255,${lerp(0.13, 0.38, r())})`;
            g.fillRect(x + 4 + cxi * 5.2, top + 5 + cy * 6.6, 1.8, 2.2);
          }
        }
        x += bw + lerp(1, 5, r());
      }
    }

    /* 近层：更暗、更具体量，偶尔有一条屋顶灯带。 */
    {
      const g = near.x, r = rngFrom(0x7761726d), cw2 = cw;
      let x = -25;
      while (x < cw2) {
        const bw = lerp(28, 94, r());
        const bh = lerp(h * 0.04, h * 0.172, Math.pow(r(), 1.8));
        const top = horizon - bh + 21;
        const grad = g.createLinearGradient(0, top, 0, horizon + 25);
        grad.addColorStop(0, 'rgba(13,21,46,0.96)');
        grad.addColorStop(0.8, 'rgba(8,13,32,0.94)');
        grad.addColorStop(1, 'rgba(10,12,32,0.22)');
        g.fillStyle = grad;
        g.fillRect(x, top, bw - 2, bh + 27);
        const crownKind = r();
        if (crownKind > 0.8) {
          g.fillStyle = 'rgba(12,18,42,0.95)';
          g.beginPath();
          g.moveTo(x + 5, top); g.lineTo(x + bw * 0.27, top - bh * 0.16); g.lineTo(x + bw * 0.52, top);
          g.closePath(); g.fill();
        } else if (crownKind > 0.68) {
          g.fillStyle = 'rgba(14,21,48,0.95)';
          g.fillRect(x + bw * 0.3, top - bh * 0.26, bw * 0.26, bh * 0.27);
        }
        if (r() > 0.41) {
          const strip = r() > 0.45 ? 'rgba(255,184,125,0.43)' : 'rgba(108,213,231,0.37)';
          g.fillStyle = strip;
          g.fillRect(x + 3, top + 4, Math.max(6, bw * lerp(0.24, 0.62, r())), 1.15);
        }
        const cols = Math.max(1, Math.floor((bw - 7) / 7.5));
        const rows = Math.max(1, Math.floor(bh / 10.5));
        for (let cy = 0; cy < rows; cy++) {
          for (let cxi = 0; cxi < cols; cxi++) {
            if (r() > 0.13) continue;
            const warm = r() > 0.22;
            g.fillStyle = warm ? `rgba(255,190,121,${lerp(0.22, 0.66, r())})` : `rgba(116,195,236,${lerp(0.15, 0.42, r())})`;
            g.fillRect(x + 5 + cxi * 7.5, top + 12 + cy * 10.5, 2.1, 2.6);
          }
        }
        x += bw + lerp(2, 9, r());
      }
    }
    this._farCity = far.c; this._nearCity = near.c; this._cityExtra = extra;
  }

  _project(x, y, z) {
    const depth = z + CAMERA_Z;
    if (depth <= 0.22) return null;
    const s = this.focal / depth;
    return { x: this.cx + x * s, y: this.horizon + (CAMERA_Y - y) * s, s };
  }

  /** 赛道中心线（相对镜头所在的 z=0 处），让夜路缓慢蜿蜒。 */
  _roadCenter(z) {
    const t = this.travel;
    const f = q => Math.sin(q * 0.025) * 1.87 + Math.sin(q * 0.0117 + 0.9) * 0.78;
    return f(t + z) - f(t);
  }

  /* ------------------------------------------------------------
   * 一局的生命周期
   * ------------------------------------------------------------ */
  setLobby() {
    this.mode = 'lobby';
    this.inputMode = 'gesture';
    this.gates = [];
    this.particles = [];
    this.player.x = 0; this.player.vx = 0; this.player.bank = 0;
    this.shake = 0; this.flash = 0;
    this._lastAmbientX = null;
  }

  startRun(inputMode = 'gesture') {
    this.inputMode = inputMode;
    this.mode = 'playing';
    this.elapsed = 0;
    this.score = 0; this.combo = 0; this.maxCombo = 0; this.matched = 0;
    this.shield = MAX_SHIELD;
    this.endReason = null; this.grade = 'D';
    this.endingTime = 0;
    this.player.x = 0; this.player.vx = 0; this.player.bank = 0;
    this.pose = 'none'; this.steer = 0;
    this.particles = [];
    this.shake = 0; this.flash = 0;
    this.plan = buildGatePlan();
    this.gates = this.plan.map(g => ({ ...g, resolved: false, result: null }));
    this._lastAmbientX = this.player.x;
    this.onEvent({ type: 'start', inputMode });
  }

  setMode(mode) {
    this.mode = mode;
  }

  getNextGate() {
    for (const gate of this.gates) if (!gate.resolved) return gate;
    return null;
  }

  getProgress() {
    return clamp(this.elapsed / RUN_DURATION, 0, 1);
  }

  _finish(reason) {
    if (this.mode === 'result') return;
    this.mode = 'result';
    this.endReason = reason;
    this.gates.forEach(g => { if (!g.resolved) g.resolved = true; });
    const total = this.gates.length;
    const accuracy = total ? this.matched / total : 0;
    if (reason === 'lost') this.grade = 'D';
    else if (accuracy >= 0.9) this.grade = 'S';
    else if (accuracy >= 0.76) this.grade = 'A';
    else if (accuracy >= 0.58) this.grade = 'B';
    else this.grade = 'C';
    const summary = this.getSummary();
    this.onFinish(summary);
  }

  getSummary() {
    const total = this.gates.length || this.plan.length;
    return {
      reason: this.endReason, grade: this.grade, score: Math.round(this.score),
      matched: this.matched, total, maxCombo: this.maxCombo,
      accuracy: total ? Math.round((this.matched / total) * 100) : 0,
      elapsed: Number(this.elapsed.toFixed(2)), shield: this.shield, inputMode: this.inputMode
    };
  }

  /* ------------------------------------------------------------
   * 每帧推进
   * ------------------------------------------------------------ */
  update(dt, input = {}) {
    /* 极端卡顿最多截断到 0.36s；普通 30/60fps 不受影响，低帧率时赛程仍贴近真实时间。 */
    dt = Math.min(Math.max(dt, 0), 0.36);
    this.visualTime += dt;
    const pose = SEALS[input.pose] ? input.pose : 'none';
    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0;
    this.pose = pose; this.steer = steer;

    if (this.mode === 'lobby' || this.mode === 'result') {
      /* 大厅与结算背景：不用输入，夜梭自行巡游。 */
      const t = this.visualTime;
      const target = Math.sin(t * 0.47) * 1.48 + Math.sin(t * 0.23 + 1.1) * 0.34;
      const old = this.player.x;
      this.player.x += (target - this.player.x) * (1 - Math.exp(-dt * 2.6));
      this.player.vx = dt > 0 ? (this.player.x - old) / dt : 0;
      this.player.bank += (clamp(this.player.vx * 0.06, -0.22, 0.22) - this.player.bank) * (1 - Math.exp(-dt * 4));
      this.speed = this.mode === 'result' ? 16 : 36;
      this.travel += this.speed * dt;
      this._updateEffects(dt);
      return;
    }
    if (this.mode === 'paused' || this.mode === 'tracking') return;

    if (this.mode === 'ending') {
      this.endingTime += dt;
      this.speed += (15 - this.speed) * (1 - Math.exp(-dt * 2.4));
      this.travel += this.speed * dt;
      this.player.bank += (-0.28 - this.player.bank) * (1 - Math.exp(-dt * 3.5));
      this.player.x += (clamp(this.player.x + 0.25, -2.8, 2.8) - this.player.x) * (1 - Math.exp(-dt * 1.8));
      this._updateEffects(dt);
      if (this.endingTime >= 0.92) this._finish(this.endReason || 'lost');
      return;
    }

    this.elapsed += dt;
    if (this.elapsed >= RUN_DURATION) {
      this.elapsed = RUN_DURATION;
      this.endReason = 'dawn';
      this._finish('dawn');
      return;
    }
    const progress = this.getProgress();
    this.speed = BASE_SPEED * (1 + 0.36 * progress);
    this.travel += this.speed * dt;

    const targetX = steer * ROAD_HALF * 0.875;
    const oldX = this.player.x;
    this.player.x += (targetX - this.player.x) * (1 - Math.exp(-dt * 15));
    this.player.vx = dt > 0 ? (this.player.x - oldX) / dt : 0;
    const targetBank = clamp(this.player.vx * 0.017, -0.26, 0.26);
    this.player.bank += (targetBank - this.player.bank) * (1 - Math.exp(-dt * 9));

    for (const gate of this.gates) {
      if (!gate.resolved && this.elapsed >= gate.due) this._judgeGate(gate);
      if (this.mode !== 'playing') break;
    }
    this._updateEffects(dt);
  }

  _judgeGate(gate) {
    gate.resolved = true;
    const laneOk = Math.abs(this.player.x - gate.lane) <= 1.02;
    const sealOk = this.pose === gate.gesture;
    const zPixels = LEAD_TIME * GATE_VISUAL_SPEED;
    const point = this._project(this._roadCenter(zPixels) + gate.lane, GATE_Y, zPixels);
    const gx = point ? point.x : this.cx, gy = point ? point.y : this.horizon + 100;
    const seal = SEALS[gate.gesture];

    if (laneOk && sealOk) {
      gate.result = 'success';
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.matched++;
      const multiplier = 1 + Math.min(5, Math.floor(this.combo / 3));
      const points = 100 * multiplier;
      this.score += points;
      this.shake = Math.max(this.shake, 0.18);
      this.flash = 0.13; this.flashColor = seal.color;
      this._burst(gx, gy, seal.color, 46, 'success');
      this.onEvent({ type: 'success', gate, seal, points, combo: this.combo, multiplier });
    } else {
      gate.result = 'fail';
      const wrongSeal = !sealOk;
      const reason = wrongSeal
        ? (this.pose === 'none' ? '手印缺席' : '手令不符')
        : '偏离星轨';
      this.combo = 0;
      this.shield = Math.max(0, this.shield - 1);
      this.shake = Math.max(this.shake, 0.82);
      this.flash = 0.42; this.flashColor = '#ff536f';
      this._burst(gx, gy, '#ff6478', 28, 'fail');
      this.onEvent({ type: 'fail', gate, seal, reason, pose: this.pose, shield: this.shield, laneOk });
      if (this.shield <= 0) {
        this.endReason = 'lost';
        this.mode = 'ending';
        this.endingTime = 0;
        this.onEvent({ type: 'ending', reason });
      }
    }
  }

  _updateEffects(dt) {
    this.shake = Math.max(0, this.shake - dt * 2.15);
    this.flash = Math.max(0, this.flash - dt * 1.9);
    if (!dt) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      if (p.kind === 'wave') {
        p.radius += p.grow * dt * (1 - Math.min(0.8, (1 - p.life / p.maxLife) * 0.6));
      } else {
        const drag = Math.exp(-dt * (p.drag || 1.4));
        p.vx *= drag; p.vy *= drag;
        p.vy += (p.gravity || 65) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.rot += (p.spin || 0) * dt;
      }
    }
  }

  _burst(x, y, color, count, kind) {
    const lighter = ['#fff7e3', color, color, kind === 'fail' ? '#ffb3ad' : '#9edcff'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, v = lerp(55, kind === 'fail' ? 320 : 440, Math.pow(Math.random(), 0.62));
      const life = lerp(0.38, kind === 'fail' ? 0.9 : 1.18, Math.random());
      if (i % 5 === 0) {
        this.particles.push({ kind: 'shard', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, gravity: 150, drag: 1.1, life, maxLife: life, size: lerp(2, 6.4, Math.random()), color: lighter[i % lighter.length], rot: Math.random() * TAU, spin: lerp(-7, 7, Math.random()) });
      } else {
        this.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55, gravity: kind === 'fail' ? 210 : 125, drag: 1.45, life, maxLife: life, size: lerp(1.05, 3.2, Math.random()), color: lighter[i % lighter.length], rot: 0, spin: 0 });
      }
    }
    this.particles.push({ kind: 'wave', x, y, radius: 15, grow: kind === 'fail' ? 370 : 470, life: kind === 'fail' ? 0.48 : 0.68, maxLife: kind === 'fail' ? 0.48 : 0.68, color, width: kind === 'fail' ? 3 : 2.4 });
    if (kind === 'success') {
      this.particles.push({ kind: 'wave', x, y, radius: 6, grow: 250, life: 0.82, maxLife: 0.82, color: '#fff4de', width: 1.2 });
    }
    if (this.particles.length > 520) this.particles.splice(0, this.particles.length - 520);
  }

  /* ------------------------------------------------------------
   * 绘制：天空与灯城
   * ------------------------------------------------------------ */
  render(now = performance.now()) {
    const ctx = this.ctx, { w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    let ox = 0, oy = 0;
    if (this.shake > 0.005 && !this.reduceMotion) {
      ox = Math.sin(now * 0.071) * this.shake * 9;
      oy = Math.cos(now * 0.093) * this.shake * 5.5;
    }
    ctx.save();
    ctx.translate(ox, oy);
    this._drawSky(ctx, now);
    this._drawCity(ctx);
    this._drawGround(ctx);
    this._drawRoad(ctx);
    this._drawDust(ctx, now);
    this._drawShip(ctx, now);
    /* 光门在船身之前绘制：对齐车道时，手印悬在船头上方而不是被船头挡住。 */
    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'tracking' || this.mode === 'ending') {
      this._drawGates(ctx, now);
    }
    this._drawParticles(ctx);
    ctx.restore();

    if (this.flash > 0.002) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, this.flash);
      const g = ctx.createRadialGradient(w * 0.5, h * 0.62, 10, w * 0.5, h * 0.62, w * 0.65);
      g.addColorStop(0, this.flashColor); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  _drawSky(ctx, now) {
    const { w, h, cx, horizon } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#040613');
    g.addColorStop(0.19, '#07122b');
    g.addColorStop(0.34, '#10254c');
    g.addColorStop(0.392, '#3b335e');
    g.addColorStop(0.52, '#0b1233');
    g.addColorStop(1, '#050918');
    ctx.fillStyle = g;
    ctx.fillRect(-24, -24, w + 48, h + 48);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const px = clamp(this.player.x || 0, -3, 3);
    /* 地平线余晖：左暖右冷，像城市将熄的炉火与刚亮的霓虹。 */
    let glow = ctx.createRadialGradient(cx + px * -16, horizon + 14, 0, cx + px * -16, horizon + 14, w * 0.57);
    glow.addColorStop(0, 'rgba(255,137,118,0.26)');
    glow.addColorStop(0.33, 'rgba(224,113,146,0.105)');
    glow.addColorStop(1, 'rgba(80,72,170,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, horizon - h * 0.32, w, h * 0.48);
    glow = ctx.createRadialGradient(cx + w * 0.2, horizon - 8, 0, cx + w * 0.2, horizon - 8, w * 0.35);
    glow.addColorStop(0, 'rgba(82,165,255,0.15)');
    glow.addColorStop(1, 'rgba(58,88,214,0)');
    ctx.fillStyle = glow; ctx.fillRect(w * 0.48, horizon - h * 0.35, w * 0.56, h * 0.4);
    ctx.restore();

    /* 星屑 */
    for (const s of this._stars) {
      const tw = 0.68 + 0.32 * Math.sin(this.visualTime * (0.45 + s.alpha * 0.75) + s.phase);
      ctx.globalAlpha = s.alpha * tw * (1 - Math.max(0, (s.y - 0.32) / 0.1) * 0.8);
      ctx.fillStyle = s.tint === 'warm' ? '#ffe3b5' : (s.tint === 'cool' ? '#a8ddff' : '#f3f0ff');
      ctx.beginPath(); ctx.arc(s.x * w, s.y * h, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* 天幕上的“夜航环”：一圈缓慢自转的刻度，不是按钮，只是方向感。 */
    const ringX = cx - px * 12;
    const ringY = horizon - h * 0.007;
    const R = Math.min(h * 0.218, w * 0.16);
    ctx.save();
    let rim = ctx.createLinearGradient(0, ringY - R, 0, ringY + R);
    rim.addColorStop(0, 'rgba(255,224,172,0.58)');
    rim.addColorStop(0.42, 'rgba(255,160,154,0.38)');
    rim.addColorStop(0.72, 'rgba(140,148,255,0.24)');
    rim.addColorStop(1, 'rgba(111,208,255,0.08)');
    ctx.strokeStyle = rim; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ringX, ringY, R, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.42; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ringX, ringY, R + 10, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.26;
    ctx.beginPath(); ctx.arc(ringX, ringY, R - 13, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.72;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU + this.visualTime * 0.012;
      const inner = R + (i % 4 === 0 ? 4 : 7), outer = R + (i % 4 === 0 ? 14 : 11);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(255,213,156,0.67)' : 'rgba(173,207,255,0.44)';
      ctx.beginPath(); ctx.moveTo(ringX + Math.cos(a) * inner, ringY + Math.sin(a) * inner); ctx.lineTo(ringX + Math.cos(a) * outer, ringY + Math.sin(a) * outer); ctx.stroke();
    }
    ctx.globalAlpha = 0.17;
    const disc = ctx.createRadialGradient(ringX - R * 0.2, ringY - R * 0.32, 0, ringX, ringY, R);
    disc.addColorStop(0, 'rgba(255,212,165,0.62)'); disc.addColorStop(0.45, 'rgba(87,103,193,0.16)'); disc.addColorStop(1, 'rgba(11,22,63,0)');
    ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(ringX, ringY, R, 0, TAU); ctx.fill();
    ctx.restore();
  }

  _drawCity(ctx) {
    const { w, h } = this;
    const extra = this._cityExtra;
    const drift = (this.player.x || 0) * 11;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(this._farCity, -extra / 2 - drift * 0.32, 0, w + extra, h);
    ctx.globalAlpha = 0.98;
    ctx.drawImage(this._nearCity, -extra / 2 - drift * 0.6, 0, w + extra, h);
    ctx.restore();

    /* 地平线下的薄雾，把建筑底部融进路面。 */
    const fog = ctx.createLinearGradient(0, this.horizon - 42, 0, this.horizon + 80);
    fog.addColorStop(0, 'rgba(24,30,74,0)');
    fog.addColorStop(0.45, 'rgba(39,37,82,0.4)');
    fog.addColorStop(0.68, 'rgba(30,36,80,0.13)');
    fog.addColorStop(1, 'rgba(9,14,37,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, this.horizon - 42, w, 122);
  }

  _drawGround(ctx) {
    const g = ctx.createLinearGradient(0, this.horizon - 1, 0, this.h);
    g.addColorStop(0, 'rgba(21,25,61,0.93)');
    g.addColorStop(0.34, '#0a1028');
    g.addColorStop(1, '#030611');
    ctx.fillStyle = g;
    ctx.fillRect(0, this.horizon - 1, this.w, this.h - this.horizon + 1);
  }

  _drawRoad(ctx) {
    const { w, h, horizon } = this;
    const zFar = 168, zNear = -6.05;
    const steps = 52;
    const left = [], right = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = zFar + (zNear - zFar) * Math.pow(t, 0.93);
      const c = this._roadCenter(z);
      const a = this._project(c - ROAD_HALF, 0, z);
      const b = this._project(c + ROAD_HALF, 0, z);
      if (a && b) { left.push({ x: a.x, y: a.y, z }); right.push({ x: b.x, y: b.y, z }); }
    }
    if (left.length < 2) return;

    const surface = new Path2D();
    surface.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < left.length; i++) surface.lineTo(left[i].x, left[i].y);
    for (let i = right.length - 1; i >= 0; i--) surface.lineTo(right[i].x, right[i].y);
    surface.closePath();
    const roadGrad = ctx.createLinearGradient(0, horizon + 2, 0, h);
    roadGrad.addColorStop(0, '#302b59');
    roadGrad.addColorStop(0.09, '#181f47');
    roadGrad.addColorStop(0.34, '#0b1230');
    roadGrad.addColorStop(0.76, '#080d24');
    roadGrad.addColorStop(1, '#050917');
    ctx.fillStyle = roadGrad;
    ctx.fill(surface);

    /* 路面中心受天光反射的一条温热带。 */
    ctx.save();
    ctx.clip(surface);
    let sheen = ctx.createLinearGradient(0, horizon, 0, h * 0.82);
    sheen.addColorStop(0, 'rgba(255,152,135,0.19)');
    sheen.addColorStop(0.28, 'rgba(128,116,231,0.055)');
    sheen.addColorStop(1, 'rgba(48,82,172,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(w * 0.11, horizon, w * 0.78, h - horizon);
    /* 极淡的横向速度刻线，只在近处可见。 */
    ctx.globalCompositeOperation = 'lighter';
    const phase = (this.travel * 0.48) % 7.5;
    for (let n = 0; n < 25; n++) {
      let z = n * 7.5 - phase;
      if (z < -5.5 || z > 135) continue;
      const a = this._project(this._roadCenter(z), 0, z);
      if (!a || a.y > h + 100) continue;
      const alpha = clamp((a.y - horizon) / (h - horizon), 0, 1) * 0.095;
      ctx.strokeStyle = `rgba(160,194,255,${alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const half = Math.abs(z) < 1 ? 0 : 1;
      if (!half) continue;
      ctx.moveTo(a.x - ROAD_HALF * a.s * 0.94, a.y); ctx.lineTo(a.x + ROAD_HALF * a.s * 0.94, a.y);
      ctx.stroke();
    }
    ctx.restore();

    /* 车道分隔线：连续细线 + 有方向感的流动光段。 */
    ctx.save();
    ctx.lineCap = 'round';
    for (const side of [-LANE_BOUNDARY, LANE_BOUNDARY]) {
      ctx.beginPath();
      for (let i = 0; i < left.length; i++) {
        const z = left[i].z;
        const p = this._project(this._roadCenter(z) + side, 0.006, z);
        if (!p) continue;
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(156,190,255,0.115)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter';
    const period = 8.6, dash = 4.4;
    const flow = (this.travel * 0.64) % period;
    for (const side of [-LANE_BOUNDARY, LANE_BOUNDARY]) {
      for (let n = 0; n < 25; n++) {
        const z = n * period - flow;
        if (z + dash < zNear || z > zFar) continue;
        const a = this._project(this._roadCenter(z) + side, 0.013, z);
        const b = this._project(this._roadCenter(z + dash) + side, 0.013, z + dash);
        if (!a || !b) continue;
        const near = clamp((a.y - horizon) / (h - horizon), 0, 1);
        let g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        g.addColorStop(0, `rgba(166,224,255,${0.13 + near * 0.52})`);
        g.addColorStop(0.55, `rgba(147,172,255,${0.08 + near * 0.3})`);
        g.addColorStop(1, 'rgba(136,162,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = lerp(0.55, 2.45, near);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    ctx.restore();

    /* 两道发光路脊：左琥珀、右薄荷；多画几层形成霓虹灯管的柔光。 */
    const drawRail = (points, color, rgb) => {
      const path = new Path2D();
      path.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.globalAlpha = 0.25; ctx.shadowBlur = 27; ctx.lineWidth = 10; ctx.stroke(path);
      ctx.globalAlpha = 0.68; ctx.shadowBlur = 12; ctx.lineWidth = 3.5; ctx.stroke(path);
      ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.lineWidth = 1.15; ctx.strokeStyle = 'rgba(255,248,232,0.92)'; ctx.stroke(path);
      ctx.restore();
    };
    drawRail(left, '#ffb37f');
    drawRail(right, '#6fe7d4');

    /* 发光边线脚下的细碎倒影。 */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const p0 = left[left.length - 1], p1 = left[Math.max(0, left.length - 4)];
    let gg = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
    gg.addColorStop(0, 'rgba(255,170,119,0.13)'); gg.addColorStop(1, 'rgba(255,170,119,0)');
    ctx.strokeStyle = gg; ctx.lineWidth = Math.min(54, h * 0.064);
    ctx.beginPath(); ctx.moveTo(p0.x + 10 * (p0.x < w / 2 ? 1 : -1), p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    const q0 = right[right.length - 1], q1 = right[Math.max(0, right.length - 4)];
    gg = ctx.createLinearGradient(q0.x, q0.y, q1.x, q1.y);
    gg.addColorStop(0, 'rgba(111,231,212,0.11)'); gg.addColorStop(1, 'rgba(111,231,212,0)');
    ctx.strokeStyle = gg; ctx.lineWidth = Math.min(54, h * 0.064);
    ctx.beginPath(); ctx.moveTo(q0.x - 10, q0.y); ctx.lineTo(q1.x, q1.y); ctx.stroke();
    ctx.restore();
  }

  _drawDust(ctx, now) {
    const rand = rngFrom(0x44555354);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < 58; i++) {
      const period = 153;
      const base = rand() * period;
      const xr = rand();
      const yr = rand();
      let z = period - ((this.travel * 0.86 + base) % period) - 3;
      if (z > 152 || z < -3) continue;
      const t = clamp(z / 150, 0, 1);
      const localX = (xr * 2 - 1) * (ROAD_HALF + 1.3);
      const yy = 0.09 + yr * 3.7;
      const c = this._roadCenter(Math.max(z, -3));
      const a = this._project(c + localX, yy, z);
      const b = this._project(c + localX, yy, z + lerp(1.4, 3.8, yr));
      if (!a || !b || a.x < -30 || a.x > this.w + 30) continue;
      const alpha = (1 - t) * lerp(0.12, 0.52, xr) * (0.72 + 0.28 * Math.sin(now * 0.002 + i));
      const col = i % 4 === 0 ? '137,230,255' : (i % 3 === 0 ? '255,208,159' : '211,195,255');
      ctx.strokeStyle = `rgba(${col},${alpha})`;
      ctx.lineWidth = lerp(0.65, 2.1, 1 - t);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      if (i % 9 === 0 && a.y < this.h) {
        ctx.fillStyle = `rgba(${col},${alpha * 1.5})`;
        ctx.beginPath(); ctx.arc(a.x, a.y, lerp(0.6, 2.1, 1 - t), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------
   * 绘制：手印门
   * ------------------------------------------------------------ */
  _drawGates(ctx, now) {
    const unresolved = this.gates.filter(g => !g.resolved).sort((a, b) => b.due - a.due);
    const next = this.getNextGate();
    for (const gate of unresolved) {
      const z = (gate.due - this.elapsed + (this.mode === 'ending' ? this.endingTime : 0)) * GATE_VISUAL_SPEED + LEAD_TIME * GATE_VISUAL_SPEED;
      if (z < -1 || z > 142) continue;
      const depth = z + CAMERA_Z;
      const s = this.focal / depth;
      const wx = this._roadCenter(z) + gate.lane;
      const p = this._project(wx, GATE_Y, z);
      if (!p) continue;
      const r = GATE_RADIUS * s;
      if (r < 1.1 || p.x < -r - 50 || p.x > this.w + r + 50) continue;
      let alpha = clamp((150 - z) / 44, 0, 1);
      if (z < 3) alpha *= clamp((z + 1) / 4, 0, 1);
      const isNext = next && gate.index === next.index && this.mode !== 'ending';
      alpha *= isNext ? 1 : 0.44;
      const seal = SEALS[gate.gesture];
      const color = seal.color;
      const breathe = 0.92 + 0.08 * Math.sin(now * 0.0042 + gate.index * 1.3);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = alpha;

      /* 门内光幕 */
      const fill = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
      fill.addColorStop(0, 'rgba(4,8,25,0.3)');
      fill.addColorStop(0.57, this._rgba(color, 0.07));
      fill.addColorStop(0.86, this._rgba(color, isNext ? 0.16 * breathe : 0.09));
      fill.addColorStop(1, this._rgba(color, 0));
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();

      if (r > 3.2) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        /* 外圈 */
        ctx.globalAlpha = alpha * (isNext ? 0.95 : 0.68);
        ctx.shadowBlur = clamp(r * 0.27, 4, 23);
        ctx.lineWidth = clamp(r * 0.034, 0.9, 3.4);
        ctx.beginPath(); ctx.arc(0, 0, r * breathe, 0, TAU); ctx.stroke();
        /* 内圈刻度 */
        ctx.shadowBlur = 0;
        ctx.globalAlpha = alpha * 0.52;
        ctx.lineWidth = clamp(r * 0.016, 0.65, 1.5);
        ctx.setLineDash([r * 0.13, r * 0.095]);
        ctx.lineDashOffset = now * 0.017 * (gate.index % 2 ? -1 : 1);
        ctx.beginPath(); ctx.arc(0, 0, r * 0.873, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        if (r > 22) {
          ctx.globalAlpha = alpha * 0.48;
          ctx.strokeStyle = '#fff5e2';
          ctx.lineWidth = Math.max(0.7, r * 0.012);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU + now * 0.00025 * (gate.index % 2 ? -1 : 1);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r * 0.798, Math.sin(a) * r * 0.798);
            ctx.lineTo(Math.cos(a) * r * (i % 3 === 0 ? 0.745 : 0.772), Math.sin(a) * r * (i % 3 === 0 ? 0.745 : 0.772));
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      /* 手印本身 */
      if (r >= 7) {
        ctx.save();
        /* 实色手印用 source-over：叠在船头的香槟金上仍保持自己可辨的颜色。 */
        ctx.globalCompositeOperation = 'source-over';
        ctx.shadowColor = color;
        ctx.shadowBlur = clamp(r * 0.2, 3, 18);
        ctx.globalAlpha = alpha * (isNext ? 1 : 0.8);
        this._drawGlyph(ctx, gate.gesture, 0, 0, r * 0.64, color);
        ctx.restore();
      }

      /* 门名：给第一次玩的玩家一个可读的锚点。 */
      if (r > 24) {
        const fs = clamp(r * 0.155, 11, 17);
        ctx.globalAlpha = alpha * (isNext ? 0.95 : 0.68);
        ctx.font = `600 ${fs}px "Microsoft YaHei UI", "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = color;
        ctx.shadowColor = 'rgba(3,6,20,0.95)'; ctx.shadowBlur = 7;
        const label = seal.role;
        const spaced = label.split('').join('\u2009');
        ctx.fillText(spaced, 0, -r - fs * 0.68);
      }
      ctx.restore();
    }
  }

  _rgba(hex, alpha) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  _rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      const q = Math.min(r, w / 2, h / 2);
      ctx.moveTo(x + q, y); ctx.lineTo(x + w - q, y); ctx.quadraticCurveTo(x + w, y, x + w, y + q);
      ctx.lineTo(x + w, y + h - q); ctx.quadraticCurveTo(x + w, y + h, x + w - q, y + h); ctx.lineTo(x + q, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - q); ctx.lineTo(x, y + q); ctx.quadraticCurveTo(x, y, x + q, y); ctx.closePath();
    }
    ctx.fill();
  }

  /** Canvas 版手印，与 HTML 里的 SVG symbol 同一个造型。 */
  _drawGlyph(ctx, gesture, x, y, half, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(half / 50, half / 50);
    ctx.translate(-50, -50);
    ctx.fillStyle = color;
    if (gesture === 'open') {
      this._rr(ctx, 29, 34, 10, 38, 5);
      this._rr(ctx, 40, 20, 10, 52, 5);
      this._rr(ctx, 51, 15, 10, 57, 5);
      this._rr(ctx, 62, 22, 10, 50, 5);
      ctx.save(); ctx.translate(75.5, 73); ctx.rotate(36 * Math.PI / 180); this._rr(ctx, -5.5, -18, 11, 36, 5.5); ctx.restore();
      ctx.beginPath(); ctx.moveTo(29, 53); ctx.quadraticCurveTo(29, 47, 34, 47); ctx.lineTo(68, 47); ctx.quadraticCurveTo(74, 47, 74, 55); ctx.lineTo(74, 71); ctx.quadraticCurveTo(74, 91, 52, 94); ctx.quadraticCurveTo(30, 92, 29, 73); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(37, 88); ctx.quadraticCurveTo(45, 92, 52, 94); ctx.quadraticCurveTo(61, 92, 66, 88); ctx.lineTo(66, 99); ctx.quadraticCurveTo(52, 96, 37, 99); ctx.closePath(); ctx.fill();
    } else if (gesture === 'fist') {
      this._rr(ctx, 28, 40, 12, 23, 6);
      this._rr(ctx, 39, 34, 13, 29, 6.5);
      this._rr(ctx, 51, 33, 13, 30, 6.5);
      this._rr(ctx, 63, 38, 12, 25, 6);
      ctx.beginPath(); ctx.moveTo(28, 52); ctx.quadraticCurveTo(29, 46, 37, 47); ctx.lineTo(67, 47); ctx.quadraticCurveTo(76, 48, 77, 59); ctx.lineTo(76, 72); ctx.quadraticCurveTo(74, 86, 61, 90); ctx.quadraticCurveTo(51, 94, 39, 90); ctx.quadraticCurveTo(28, 86, 28, 72); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(38, 88); ctx.quadraticCurveTo(50, 92, 62, 88); ctx.lineTo(61, 99); ctx.quadraticCurveTo(49, 96, 38, 99); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.translate(69, 65); ctx.rotate(8 * Math.PI / 180); this._rr(ctx, -14.5, -6, 29, 12, 6); ctx.restore();
    } else {
      ctx.save(); ctx.translate(46.5, 42); ctx.rotate(-13 * Math.PI / 180); this._rr(ctx, -5.5, -29, 11, 55, 5.5); ctx.restore();
      ctx.save(); ctx.translate(57.5, 40); ctx.rotate(14 * Math.PI / 180); this._rr(ctx, -5.5, -30, 11, 56, 5.5); ctx.restore();
      ctx.beginPath(); ctx.moveTo(31, 55); ctx.quadraticCurveTo(32, 48, 40, 49); ctx.lineTo(64, 49); ctx.quadraticCurveTo(72, 49, 72, 59); ctx.lineTo(72, 71); ctx.quadraticCurveTo(71, 88, 52, 93); ctx.quadraticCurveTo(34, 90, 31, 72); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(38, 87); ctx.quadraticCurveTo(48, 92, 55, 92); ctx.quadraticCurveTo(62, 91, 67, 87); ctx.lineTo(65, 99); ctx.quadraticCurveTo(51, 96, 38, 99); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.translate(36.5, 66.5); ctx.rotate(-17 * Math.PI / 180); this._rr(ctx, -12.5, -5.5, 25, 11, 5.5); ctx.restore();
      ctx.save(); ctx.translate(55, 64.5); ctx.rotate(9 * Math.PI / 180); this._rr(ctx, -13, -5.5, 26, 11, 5.5); ctx.restore();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------
   * 绘制：夜梭
   * ------------------------------------------------------------ */
  _drawShip(ctx, now) {
    /* 大厅里取景器是主角，夜梭不出现在文字与仪表后面抢视线。 */
    if (this.mode === 'lobby') return;
    const p = this._project(this.player.x, SHIP_Y, 0);
    if (!p) return;
    const s = p.s;
    const idle = this.mode === 'lobby' || this.mode === 'result';
    const ending = this.mode === 'ending';
    const spin = this.reduceMotion ? 0 : (ending ? Math.sin(this.endingTime * 22) * 0.045 * Math.max(0, 1 - this.endingTime) : Math.sin(now * 0.021) * 0.007);

    /* 船体下方的冷色反重力光池 */
    ctx.save();
    ctx.translate(p.x, p.y + s * 0.93);
    ctx.scale(1, 0.23);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.15);
    pool.addColorStop(0, 'rgba(89,195,255,0.25)');
    pool.addColorStop(0.38, 'rgba(89,129,255,0.12)');
    pool.addColorStop(1, 'rgba(70,83,200,0)');
    ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, s * 2.15, 0, TAU); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(this.player.bank + spin);
    ctx.scale(s, s);

    const thrust = this.mode === 'playing' ? 1 + 0.36 * this.getProgress() : (idle ? 0.76 : (ending ? 0.22 : 0.72));
    const flick = this.reduceMotion ? 0 : 1;
    const jitter = flick * (0.06 * Math.sin(now * 0.033) + 0.04 * Math.sin(now * 0.071 + 1.1));
    /* 尾焰：外层冰蓝，内层暖白，叠加在夜色上。 */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const ex = side * 0.257;
      const len = (1.12 + 0.15 * Math.sin(now * 0.047 + side) + jitter) * thrust;
      let fg = ctx.createLinearGradient(0, 0.82, 0, 0.84 + len);
      fg.addColorStop(0, 'rgba(221,253,255,0.96)');
      fg.addColorStop(0.18, 'rgba(120,232,255,0.9)');
      fg.addColorStop(0.53, 'rgba(91,134,255,0.48)');
      fg.addColorStop(1, 'rgba(121,92,255,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(ex - 0.105, 0.85); ctx.quadraticCurveTo(ex - 0.115, 1.12 + len * 0.22, ex + side * 0.018, 0.93 + len);
      ctx.quadraticCurveTo(ex + 0.12, 1.15 + len * 0.18, ex + 0.105, 0.85); ctx.closePath();
      ctx.fill();
      /* 发动机口晕 */
      const eg = ctx.createRadialGradient(ex, 0.89, 0, ex, 0.89, 0.19);
      eg.addColorStop(0, 'rgba(255,252,237,0.96)'); eg.addColorStop(0.35, 'rgba(135,241,255,0.8)'); eg.addColorStop(1, 'rgba(105,161,255,0)');
      ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(ex, 0.89, 0.2, 0, TAU); ctx.fill();
    }
    /* 翼尖航行灯 */
    ctx.fillStyle = 'rgba(255,213,150,0.9)';
    ctx.beginPath(); ctx.arc(1.31, 0.39, 0.042, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(135,241,255,0.9)';
    ctx.beginPath(); ctx.arc(-1.31, 0.39, 0.042, 0, TAU); ctx.fill();
    ctx.restore();

    /* 纸鸢形机身：香槟金渐变到暮色珊瑚 */
    const body = new Path2D();
    body.moveTo(0, -1.78);
    body.bezierCurveTo(0.10, -1.40, 0.22, -0.85, 0.30, -0.30);
    body.bezierCurveTo(0.58, -0.03, 1.04, 0.13, 1.40, 0.29);
    body.bezierCurveTo(1.45, 0.37, 1.37, 0.56, 1.21, 0.61);
    body.bezierCurveTo(0.96, 0.60, 0.68, 0.52, 0.49, 0.44);
    body.bezierCurveTo(0.44, 0.60, 0.40, 0.79, 0.29, 0.95);
    body.bezierCurveTo(0.20, 1.02, 0.08, 1.04, 0, 1.10);
    body.bezierCurveTo(-0.08, 1.04, -0.20, 1.02, -0.29, 0.95);
    body.bezierCurveTo(-0.40, 0.79, -0.44, 0.60, -0.49, 0.44);
    body.bezierCurveTo(-0.68, 0.52, -0.96, 0.60, -1.21, 0.61);
    body.bezierCurveTo(-1.37, 0.56, -1.45, 0.37, -1.40, 0.29);
    body.bezierCurveTo(-1.04, 0.13, -0.58, -0.03, -0.30, -0.30);
    body.bezierCurveTo(-0.22, -0.85, -0.10, -1.40, 0, -1.78);
    body.closePath();

    ctx.save();
    ctx.shadowColor = 'rgba(255,159,127,0.5)'; ctx.shadowBlur = 19;
    const bg = ctx.createLinearGradient(0, -1.78, 0, 1.1);
    bg.addColorStop(0, '#fffbe9');
    bg.addColorStop(0.26, '#ffe0aa');
    bg.addColorStop(0.5, '#ffb68e');
    bg.addColorStop(0.72, '#d87d98');
    bg.addColorStop(1, '#704a86');
    ctx.fillStyle = bg; ctx.fill(body);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,246,224,0.86)'; ctx.lineWidth = 0.034; ctx.lineJoin = 'round'; ctx.stroke(body);

    /* 阴影侧翼：用一层薄暮蓝给右下翼塑形 */
    ctx.save(); ctx.clip(body);
    const shade = ctx.createLinearGradient(0.1, -0.4, 1.4, 0.58);
    shade.addColorStop(0, 'rgba(29,37,91,0)'); shade.addColorStop(0.6, 'rgba(34,34,92,0.14)'); shade.addColorStop(1, 'rgba(22,29,82,0.62)');
    ctx.fillStyle = shade; ctx.fillRect(-1.5, -1.8, 3, 3.2);
    /* 翼上的能量脉络 */
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(128,243,235,0.76)'; ctx.lineWidth = 0.029; ctx.lineCap = 'round';
    ctx.shadowColor = '#78efd0'; ctx.shadowBlur = 8;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.37, 0.075);
      ctx.quadraticCurveTo(side * 0.82, 0.205, side * 1.23, 0.405);
      ctx.stroke();
      ctx.globalAlpha = 0.56; ctx.beginPath();
      ctx.moveTo(side * 0.47, 0.33); ctx.quadraticCurveTo(side * 0.76, 0.39, side * 0.98, 0.50);
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.restore();

    /* 中轴机脊 */
    ctx.strokeStyle = 'rgba(255,250,236,0.65)'; ctx.lineWidth = 0.026; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -1.66); ctx.lineTo(0, -0.87); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,237,205,0.3)'; ctx.lineWidth = 0.032;
    ctx.beginPath(); ctx.moveTo(0, 0.05); ctx.lineTo(0, 0.88); ctx.stroke();

    /* 座舱：一滴蓝色的泪。 */
    const canopy = new Path2D();
    canopy.moveTo(0, -0.95);
    canopy.bezierCurveTo(0.205, -0.64, 0.24, -0.23, 0.135, 0.015);
    canopy.quadraticCurveTo(0, 0.115, -0.135, 0.015);
    canopy.bezierCurveTo(-0.24, -0.23, -0.205, -0.64, 0, -0.95);
    canopy.closePath();
    const cg = ctx.createLinearGradient(0, -0.94, 0, 0.08);
    cg.addColorStop(0, '#d4fcff'); cg.addColorStop(0.23, '#70cfe9'); cg.addColorStop(0.6, '#204d87'); cg.addColorStop(1, '#0b1538');
    ctx.fillStyle = cg; ctx.fill(canopy);
    ctx.strokeStyle = 'rgba(211,251,255,0.68)'; ctx.lineWidth = 0.025; ctx.stroke(canopy);
    ctx.strokeStyle = 'rgba(255,255,255,0.56)'; ctx.lineWidth = 0.028; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.115, -0.53); ctx.quadraticCurveTo(-0.135, -0.34, -0.095, -0.16); ctx.stroke();

    /* 发动机喷口的小金属环，让尾焰有“出口” */
    for (const side of [-1, 1]) {
      ctx.strokeStyle = 'rgba(255,237,210,0.60)'; ctx.lineWidth = 0.034;
      ctx.beginPath(); ctx.ellipse(side * 0.257, 0.88, 0.108, 0.063, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------
   * 绘制：粒子
   * ------------------------------------------------------------ */
  _drawParticles(ctx) {
    if (!this.particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'wave') {
        ctx.globalAlpha = a * a * 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.width * (0.45 + a * 0.65);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, TAU); ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        ctx.globalAlpha = a * 0.95; ctx.fillStyle = p.color;
        const s = p.size * (0.55 + a * 0.65);
        ctx.beginPath(); ctx.moveTo(0, -s * 1.45); ctx.lineTo(s * 0.68, 0); ctx.lineTo(0, s * 1.45); ctx.lineTo(-s * 0.68, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        ctx.globalAlpha = a * 0.92; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.35 + a * 0.65), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
}
