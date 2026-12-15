/* ============================================================
 * 夜行手令 · 本机手势输入
 * MediaPipe GestureRecognizer 在本机 WASM 内运行；视频帧不离开浏览器。
 * 输出只有：三种稳定手印、掌心位置、置信度、骨架关键点。
 * ============================================================ */

export const SEALS = {
  open: {
    name: '开掌', role: '启明印', gate: '启明门', color: '#ffd08a',
    rawLabel: 'Open_Palm', threshold: 0.55, symbol: 'glyph-open'
  },
  fist: {
    name: '握拳', role: '定波印', gate: '重岳门', color: '#ff7885',
    rawLabel: 'Closed_Fist', threshold: 0.55, symbol: 'glyph-fist'
  },
  victory: {
    name: '比耶', role: '双子印', gate: '双子门', color: '#78efd0',
    rawLabel: 'Victory', threshold: 0.55, symbol: 'glyph-victory'
  }
};

const LABEL_TO_SEAL = {
  Open_Palm: 'open',
  Closed_Fist: 'fist',
  Victory: 'victory'
};

/* 0=腕；4=拇指尖；8=食指尖；12=中指；16=无名指；20=小指尖 */
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** 把识别器的一帧输出变为简单的游戏输入。 */
export function readHandSample(result, now) {
  const landmarks = result && result.landmarks && result.landmarks[0];
  const category = result && result.gestures && result.gestures[0] && result.gestures[0][0];
  const rawLabel = category ? category.categoryName : 'None';
  const score = category && Number.isFinite(category.score) ? category.score : 0;

  if (!landmarks || landmarks.length < 21) {
    return { handSeen: false, pose: 'none', rawLabel, score: 0, steer: null, handX: null, palmY: null, landmarks: null, now };
  }

  /* 掌心：以腕部和四个掌指关节的平均位置为准，比单个指尖稳。 */
  const ids = [0, 5, 9, 13, 17];
  let sx = 0, sy = 0, sz = 0;
  for (const i of ids) {
    sx += landmarks[i].x;
    sy += landmarks[i].y;
    sz += landmarks[i].z || 0;
  }
  const cx = sx / ids.length, cy = sy / ids.length, cz = sz / ids.length;

  /* 自拍画面左右镜像：人向右移动，掌心在预览中也向右。 */
  const handX = clamp(1 - cx, 0, 1);
  const steer = clamp((handX - 0.5) * 2.28, -1, 1);
  const mapped = LABEL_TO_SEAL[rawLabel];
  const pose = mapped && score >= SEALS[mapped].threshold ? mapped : 'unknown';

  return {
    handSeen: true, pose, rawLabel, score, steer,
    handX, palmY: cy, palmZ: cz, landmarks, now
  };
}

/**
 * 手势防抖：有效手印需要连续两帧一致；短暂抖动时保留上一次稳定结果。
 * 空帧先宽限一下，避免相机掉一帧就让提示灯闪烁。
 */
export class SealStabilizer {
  constructor() {
    this.reset();
  }
  reset() {
    this.pose = 'none';
    this.candidate = null;
    this.candidateCount = 0;
    this.lastHandAt = -Infinity;
    this.lastChangeAt = 0;
    this.score = 0;
    this.history = [];
    this.totals = { open: 0, fist: 0, victory: 0 };
  }
  push(sample, now) {
    if (sample.handSeen) this.lastHandAt = now;

    if (!sample.handSeen) {
      if (now - this.lastHandAt > 210 && this.pose !== 'none') this._commit('none', 0, now);
      return this.pose;
    }

    const raw = sample.pose;
    if (raw === this.candidate) {
      this.candidateCount++;
    } else {
      this.candidate = raw;
      this.candidateCount = 1;
    }
    const needed = raw === 'open' || raw === 'fist' || raw === 'victory' ? 2 : 3;
    if (this.candidateCount >= needed && raw !== this.pose) {
      this._commit(raw, sample.score, now);
    } else if (raw === this.pose && sample.score > 0) {
      this.score = this.score * 0.55 + sample.score * 0.45;
    }
    return this.pose;
  }
  _commit(raw, score, now) {
    this.pose = raw;
    this.score = score;
    this.lastChangeAt = now;
    if (raw !== 'none' && raw !== 'unknown') {
      this.totals[raw] = (this.totals[raw] || 0) + 1;
      this.history.push({ pose: raw, at: Math.round(now) });
      if (this.history.length > 120) this.history.shift();
    }
  }
}

/** 高清骨架覆盖层：画在预览 canvas 上，不进入模型，也不上传。 */
export class HandOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }
  resize(width, height) {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }
  clear() {
    const c = this.ctx;
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  draw(sample, stablePose) {
    const w = this.canvas.width, h = this.canvas.height;
    const c = this.ctx;
    if (!w || !h) return;
    c.clearRect(0, 0, w, h);
    const lms = sample.landmarks;
    if (!sample.handSeen || !lms) return;

    const color = SEALS[stablePose] ? SEALS[stablePose].color : '#f8f0e3';
    const unit = Math.max(0.72, w / 640);
    const points = lms.map(lm => ({ x: (1 - lm.x) * w, y: lm.y * h }));
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';

    /* 外层柔光 */
    c.globalAlpha = 0.32;
    c.shadowColor = color;
    c.shadowBlur = 14 * unit;
    c.strokeStyle = color;
    c.lineWidth = 4.4 * unit;
    c.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      c.moveTo(points[a].x, points[a].y);
      c.lineTo(points[b].x, points[b].y);
    }
    c.stroke();

    /* 清晰主线 */
    c.globalAlpha = 0.95;
    c.lineWidth = 1.65 * unit;
    c.strokeStyle = color;
    c.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      c.moveTo(points[a].x, points[a].y);
      c.lineTo(points[b].x, points[b].y);
    }
    c.stroke();

    /* 关节：指尖稍大，掌心节点稍小 */
    const tips = new Set([4, 8, 12, 16, 20]);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      c.beginPath();
      c.arc(p.x, p.y, (tips.has(i) ? 3.8 : 2.4) * unit, 0, Math.PI * 2);
      c.fillStyle = 'rgba(7, 12, 32, 0.86)';
      c.fill();
      c.lineWidth = 1.5 * unit;
      c.strokeStyle = color;
      c.stroke();
      if (tips.has(i)) {
        c.beginPath();
        c.arc(p.x, p.y, 1.4 * unit, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
      }
    }

    /* 掌心十字：告诉玩家转向依据的是掌心，而非某一根手指 */
    const palm = [0, 5, 9, 13, 17].reduce((acc, i) => ({ x: acc.x + points[i].x / 5, y: acc.y + points[i].y / 5 }), { x: 0, y: 0 });
    c.globalAlpha = 0.78;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1 * unit;
    c.beginPath();
    c.moveTo(palm.x - 5 * unit, palm.y); c.lineTo(palm.x + 5 * unit, palm.y);
    c.moveTo(palm.x, palm.y - 5 * unit); c.lineTo(palm.x, palm.y + 5 * unit);
    c.stroke();
    c.beginPath();
    c.arc(palm.x, palm.y, 8.5 * unit, 0, Math.PI * 2);
    c.globalAlpha = 0.48;
    c.stroke();
    c.restore();
  }
}

/** 把浏览器媒体错误翻译成能告诉用户下一步做什么的文案。 */
export function cameraErrorMessage(error) {
  const name = error && error.name ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return '镜头权限没有打开。点击地址栏的摄像头图标，允许本页使用镜头，然后按「重新唤醒镜头」。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '这台设备上没有找到可用摄像头。接好摄像头后重试，或者先用下方的键盘模式试玩。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return '摄像头正被其他程序占用，或者系统没有把它交给浏览器。关掉占用摄像头的应用后再试。';
  }
  if (name === 'OverconstrainedError') {
    return '摄像头不支持当前的分辨率请求。重新点击「唤醒镜头」，浏览器会选择较低一档的画质。';
  }
  if (error && error.message === 'CAMERA_NO_FRAMES') {
    return '镜头已经打开，但迟迟没有送来画面。检查系统的摄像头开关，或换成键盘模式试玩。';
  }
  return '镜头没有成功启动' + (name ? '（' + name + '）' : '') + '。可以重新尝试，或者先用键盘模式试玩。';
}

/**
 * 识别核心 + 摄像头。
 * load() 只载入模型，不碰镜头；requestCamera() 必须在用户点击后调用。
 */
export class GestureInput {
  constructor({ video, overlay, onUpdate, onStatus, onError }) {
    this.video = video;
    this.overlay = new HandOverlay(overlay);
    this.onUpdate = onUpdate || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onError = onError || (() => {});
    this.modelReady = false;
    this.isLive = false;
    this.running = false;
    this.recognizer = null;
    this.stream = null;
    this.stabilizer = new SealStabilizer();
    this.steer = null;
    this.sample = { handSeen: false, pose: 'none', score: 0, steer: null, landmarks: null };
    this.lastVideoTime = -1;
    this.lastFrameAt = 0;
    this.lastResultAt = 0;
    this.frameCounter = 0;
    this.inferenceMs = 0;
    this.fps = 0;
    this._fpsWindowStart = 0;
    this._fpsFrames = 0;
    this._raf = 0;
    this._tick = this._tick.bind(this);
  }

  async load() {
    if (this.modelReady) return;
    this.onStatus('model-loading');
    const vision = await import('../vendor/mediapipe/vision_bundle.js');
    const wasmDir = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
    const modelUrl = new URL('../vendor/mediapipe/gesture_recognizer.task', import.meta.url).href;
    const fileset = await vision.FilesetResolver.forVisionTasks(wasmDir);
    this.recognizer = await vision.GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5
    });
    this.modelReady = true;
    this.onStatus('model-ready');
  }

  async requestCamera() {
    if (!this.modelReady) throw new Error('MODEL_NOT_READY');
    this.onStatus('camera-requesting');
    this.releaseStream();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          aspectRatio: { ideal: 4 / 3 },
          frameRate: { ideal: 30, max: 30 }
        }
      });
    } catch (firstError) {
      if (firstError && firstError.name === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } else {
        throw firstError;
      }
    }
    this.stream = stream;
    this.video.srcObject = stream;
    try {
      await this.video.play();
    } catch (e) {
      /* 有些浏览器在 muted+autoplay 下仍要求等 loadedmetadata，继续由视频事件推进。 */
    }
    for (let i = 0; i < 30 && !this.video.videoWidth; i++) await sleep(100);
    if (!this.video.videoWidth) throw new Error('CAMERA_NO_FRAMES');

    this.stabilizer.reset();
    this.steer = null;
    this.sample = { handSeen: false, pose: 'none', rawLabel: 'None', score: 0, steer: null, handX: null, palmY: null, landmarks: null };
    this._lastSteerAt = 0;
    this.inferenceMs = 0;
    this.fps = 0;
    this.overlay.clear();
    this.lastVideoTime = -1;
    this.lastFrameAt = 0;
    this.lastResultAt = 0;
    this._fpsWindowStart = performance.now();
    this._fpsFrames = 0;
    this.isLive = true;
    this.running = true;
    this.onStatus('camera-live');
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(this._tick);
  }

  releaseStream() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try { track.stop(); } catch (e) {}
      }
      this.stream = null;
    }
    try { this.video.pause(); } catch (e) {}
    try { this.video.srcObject = null; } catch (e) {}
    this.isLive = false;
  }

  stop() {
    this.releaseStream();
    this.overlay.clear();
    this.onStatus('camera-stopped');
  }

  _tick() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.videoWidth && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      const now = performance.now();
      /* 即使浏览器重复同一时间戳，也保证送入模型的时间严格递增。 */
      if (now - this.lastFrameAt >= 8) {
        this.lastFrameAt = now;
        let result = null;
        const t0 = performance.now();
        try {
          result = this.recognizer.recognizeForVideo(v, Math.round(now));
        } catch (error) {
          this.onError(error);
        }
        this.inferenceMs = this.inferenceMs * 0.7 + (performance.now() - t0) * 0.3;
        this.frameCounter++;
        if (result) this._consume(result, now);
      }
    }
    this._raf = requestAnimationFrame(this._tick);
  }

  _consume(result, now) {
    this.lastResultAt = now;
    const sample = readHandSample(result, now);
    const stable = this.stabilizer.push(sample, now);
    this.sample = sample;

    if (sample.handSeen) {
      const dt = this._lastSteerAt ? Math.max(8, now - this._lastSteerAt) : 33;
      this._lastSteerAt = now;
      const alpha = 1 - Math.exp(-dt / 52);
      this.steer = this.steer == null ? sample.steer : this.steer + (sample.steer - this.steer) * alpha;
    } else if (now - this.stabilizer.lastHandAt > 450) {
      this.steer = null;
    }

    this._fpsFrames++;
    if (now - this._fpsWindowStart >= 500) {
      this.fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsWindowStart));
      this._fpsFrames = 0;
      this._fpsWindowStart = now;
    }

    /* 以两倍内部分辨率绘制骨架，预览放大后轮廓仍然干净。 */
    this.overlay.resize(this.video.videoWidth * 2, this.video.videoHeight * 2);
    this.overlay.draw(sample, stable);
    this.onUpdate(this.getState());
  }

  getState() {
    const raw = this.sample;
    return {
      modelReady: this.modelReady,
      live: this.isLive,
      pose: this.stabilizer.pose,
      rawLabel: raw.rawLabel || 'None',
      score: Number((this.stabilizer.score || raw.score || 0).toFixed(3)),
      handSeen: !!raw.handSeen,
      steer: this.steer == null ? null : Number(this.steer.toFixed(4)),
      handX: raw.handX == null ? null : Number(raw.handX.toFixed(4)),
      palmY: raw.palmY == null ? null : Number(raw.palmY.toFixed(4)),
      landmarks: raw.landmarks ? raw.landmarks.map(p => [p.x, p.y]) : null,
      fps: this.fps,
      inferenceMs: Number(this.inferenceMs.toFixed(2)),
      frames: this.frameCounter,
      lastResultAt: this.lastResultAt,
      totals: { ...this.stabilizer.totals },
      history: this.stabilizer.history.slice(-40)
    };
  }
}
