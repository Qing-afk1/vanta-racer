/* ============================================================
 * 夜行手令 · 界面、输入编排与状态机
 * ============================================================ */
import { SEALS, GestureInput, cameraErrorMessage } from './gestures.js';
import { HandlineGame, RUN_DURATION, MAX_SHIELD } from './game.js';
import { NightAudio } from './audio.js';

const $ = id => document.getElementById(id);
const pad6 = n => String(Math.max(0, Math.round(n))).padStart(6, '0');

const els = {
  world: $('world'), camera: $('camera'), handfx: $('handfx'),
  sensor: $('sensorBay'), sensorState: $('sensorState'), fpsReadout: $('fpsReadout'),
  recognizedNow: $('recognizedNow'), recognizedScore: $('recognizedScore'),
  armBtn: $('armBtn'), armLabel: document.querySelector('#armBtn .cta-label'), armHint: $('armHint'),
  keyboardBtn: $('keyboardBtn'), lobbyError: $('lobbyError'),
  scoreValue: $('scoreValue'), comboHud: $('comboHud'), comboValue: $('comboValue'),
  timeValue: $('timeValue'), timeFill: $('timeFill'), timeMarker: $('timeMarker'),
  shieldPips: Array.from(document.querySelectorAll('#shieldPips .pip')), shieldCaption: $('shieldCaption'),
  commandHud: $('commandHud'), commandIcon: $('commandIcon'), commandName: $('commandName'), commandRole: $('commandRole'),
  poseHud: $('poseHud'), poseIcon: $('poseIcon'), poseName: $('poseName'), feedback: $('feedback'),
  trackingPause: $('trackingPause'), trackingPauseText: $('trackingPauseText'),
  manualPause: $('manualPause'), resumeBtn: $('resumeBtn'),
  result: $('result'), resultMode: $('resultMode'), resultKicker: $('resultKicker'), resultTitle: $('resultTitle'),
  resultGrade: $('resultGrade'), resultScore: $('resultScore'), bestBadge: $('bestBadge'),
  statMatched: $('statMatched'), statTotal: $('statTotal'), statCombo: $('statCombo'), statAccuracy: $('statAccuracy'),
  bestScore: $('bestScore'), againBtn: $('againBtn'), lobbyBtn: $('lobbyBtn'),
  soundBtn: $('soundBtn'), liveRegion: $('liveRegion'),
  seals: Array.from(document.querySelectorAll('.seal'))
};

const state = {
  mode: 'boot', inputMode: 'gesture', cameraStatus: 'idle',
  cameraError: null, modelError: null, pendingAutoStart: false,
  gesture: { modelReady: false, live: false, pose: 'none', rawLabel: 'None', score: 0, handSeen: false, steer: null, fps: 0, inferenceMs: 0, landmarks: null, history: [], totals: {} },
  seen: { open: false, fist: false, victory: false },
  lastHandSeenAt: 0, returnSince: 0,
  result: null,
  lastOutcome: null,
  best: 0,
  keyboard: { targetX: 0, left: false, right: false, held: [], pose: 'none' },
  lastTime: 1, lastStepAt: 1
};

try {
  const stored = Number(localStorage.getItem('vanta-handline-best-v1'));
  state.best = Number.isFinite(stored) && stored > 0 ? stored : 0;
} catch (e) {}

const audio = new NightAudio();
const game = new HandlineGame(els.world, { onEvent: handleGameEvent, onFinish: handleFinish });

const input = new GestureInput({
  video: els.camera, overlay: els.handfx,
  onUpdate: handleGestureUpdate,
  onStatus: handleCameraStatus,
  onError: error => { console.error('[handline] inference:', error); }
});

const KEY_SEALS = {
  z: 'open', x: 'fist', c: 'victory',
  '1': 'open', '2': 'fist', '3': 'victory'
};
const ROAD_TARGET_RANGE = 3.18 * 0.875;

/* ------------------------------------------------------------
 * 模式切换
 * ------------------------------------------------------------ */
function setScreenMode(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
}

function setSealCards() {
  for (const el of els.seals) {
    const seal = el.dataset.seal;
    el.classList.toggle('is-seen', !!state.seen[seal]);
    el.classList.toggle('is-active', state.cameraStatus === 'live' && state.gesture.handSeen && state.gesture.pose === seal);
  }
}

function updatePoseHud(pose, handSeen) {
  const seal = SEALS[pose];
  if (seal) {
    els.poseHud.dataset.seal = pose;
    els.poseName.textContent = seal.name;
    els.poseIcon.setAttribute('href', '#' + seal.symbol);
  } else {
    els.poseHud.dataset.seal = 'none';
    els.poseName.textContent = state.inputMode === 'keyboard' ? '等待手令' : (handSeen ? '识别中' : '未检测到');
    els.poseIcon.setAttribute('href', '#glyph-open');
  }
}

function updatePreviewDom(g) {
  const live = !!g.live && state.cameraStatus === 'live';
  els.sensor.dataset.state = live ? 'live' : 'idle';
  els.sensor.dataset.hand = live && g.handSeen ? 'yes' : 'no';
  const seal = SEALS[g.pose];
  const tint = seal ? seal.color : (g.handSeen ? '#f8f0e3' : '#78efd0');
  els.sensor.style.setProperty('--live-color', tint);

  if (!live) {
    els.recognizedNow.textContent = state.cameraStatus === 'requesting' ? '正在请求镜头…'
      : state.cameraStatus === 'error' ? '镜头没有就绪' : '等待唤醒镜头';
    els.recognizedScore.textContent = '离线识别';
    els.sensorState.textContent = '镜头待命';
    els.fpsReadout.textContent = 'LOCAL · WASM';
  } else if (seal) {
    els.recognizedNow.textContent = seal.name + ' · 已识别';
    els.recognizedScore.textContent = '置信度 ' + Math.round(g.score * 100) + '%';
    els.sensorState.textContent = '实时取景 · 合印';
    els.fpsReadout.textContent = (g.fps || '--') + ' FPS · ' + (g.inferenceMs || '--') + ' MS';
  } else if (g.handSeen) {
    els.recognizedNow.textContent = '看见手了 · 请摆正手印';
    els.recognizedScore.textContent = (g.fps || '--') + ' FPS';
    els.sensorState.textContent = '实时取景 · 追踪中';
    els.fpsReadout.textContent = (g.fps || '--') + ' FPS · ' + (g.inferenceMs || '--') + ' MS';
  } else {
    els.recognizedNow.textContent = '把手放进取景框';
    els.recognizedScore.textContent = (g.fps || '--') + ' FPS';
    els.sensorState.textContent = '实时取景 · 寻找手掌';
    els.fpsReadout.textContent = (g.fps || '--') + ' FPS · ' + (g.inferenceMs || '--') + ' MS';
  }
  setSealCards();
  if (state.inputMode === 'gesture') updatePoseHud(live ? g.pose : 'none', live && g.handSeen);
}

function armIdle(label) {
  els.armLabel.textContent = label;
}

function handleCameraStatus(status) {
  if (status === 'model-loading') {
    state.cameraStatus = 'idle';
    return;
  }
  if (status === 'model-ready') {
    if (state.mode === 'lobby' || state.mode === 'boot') {
      els.armBtn.disabled = false;
      armIdle('唤醒镜头');
      els.armHint.textContent = '点击后请求前置摄像头；识别在本机离线完成，画面不上传、不录制。';
    }
    return;
  }
  if (status === 'camera-requesting') {
    state.cameraStatus = 'requesting';
    state.cameraError = null;
    els.lobbyError.hidden = true;
    els.armBtn.disabled = true;
    armIdle('等待镜头授权…');
    els.armHint.textContent = '请在浏览器弹出的提示里允许使用摄像头。授权只用于本页的手势识别。';
    els.sensor.dataset.state = 'idle';
    els.recognizedNow.textContent = '正在请求镜头…';
    els.recognizedScore.textContent = '等待授权';
    return;
  }
  if (status === 'camera-live') {
    state.cameraStatus = 'live';
    state.gesture = input.getState();
    state.returnSince = 0;
    els.armBtn.disabled = false;
    armIdle('进入夜航');
    els.armHint.textContent = '让掌心朝向镜头。左右移动手掌驾驶；看清来门上的手印，再摆出同一个手势。';
    els.lobbyError.hidden = true;
    els.sensor.dataset.state = 'live';
    updatePreviewDom(state.gesture);
    return;
  }
  if (status === 'camera-stopped') {
    state.cameraStatus = 'stopped';
    els.sensor.dataset.state = 'idle';
    if (state.mode === 'lobby') {
      els.armBtn.disabled = !input.modelReady;
      if (input.modelReady) armIdle('唤醒镜头');
      els.armHint.textContent = input.modelReady
        ? '识别核心已留在本机。点击唤醒镜头，开始手势夜航。'
        : '正在载入本机手势模型。';
      updatePreviewDom({ live: false, pose: 'none', handSeen: false });
    }
  }
}

/* ------------------------------------------------------------
 * 摄像头与手势更新
 * ------------------------------------------------------------ */
function showCameraError(error) {
  state.cameraError = error;
  state.cameraStatus = 'error';
  els.sensor.dataset.state = 'idle';
  els.armBtn.disabled = !input.modelReady;
  armIdle('重新唤醒镜头');
  els.armHint.textContent = '镜头就绪后，把手抬进取景框。也可以先用键盘模式体验完整玩法。';
  els.lobbyError.textContent = cameraErrorMessage(error);
  els.lobbyError.hidden = false;
  els.recognizedNow.textContent = '镜头没有就绪';
  els.recognizedScore.textContent = '可重试或键盘试玩';
  els.sensorState.textContent = '镜头待命';
  els.fpsReadout.textContent = 'LOCAL · WASM';
  state.pendingAutoStart = false;
}

function handleGestureUpdate(g) {
  state.gesture = g;
  if (!g.live) return;
  if (state.cameraStatus !== 'live') state.cameraStatus = 'live';
  const now = performance.now();
  if (g.handSeen) state.lastHandSeenAt = g.lastResultAt || now;

  if (SEALS[g.pose] && !state.seen[g.pose]) {
    state.seen[g.pose] = true;
    audio.ui();
    els.liveRegion.textContent = '已识别手印：' + SEALS[g.pose].name;
  }
  updatePreviewDom(g);

  if (state.mode === 'tracking') {
    if (g.handSeen && SEALS[g.pose]) {
      if (!state.returnSince) state.returnSince = now;
      if (now - state.returnSince >= 360) resumeFromTracking();
    } else {
      state.returnSince = 0;
    }
    return;
  }

  if (state.pendingAutoStart && state.mode === 'lobby' && g.handSeen && SEALS[g.pose]) {
    state.pendingAutoStart = false;
    startGestureRun();
  }
}

async function wakeCamera() {
  state.cameraError = null;
  els.lobbyError.hidden = true;
  try {
    await input.requestCamera();
  } catch (error) {
    try { input.stop(); } catch (e) {}
    showCameraError(error);
  }
}

/* ------------------------------------------------------------
 * 开始、暂停、结算
 * ------------------------------------------------------------ */
function resetKeyboard() {
  state.keyboard.targetX = 0;
  state.keyboard.left = false; state.keyboard.right = false;
  state.keyboard.held = [];
  state.keyboard.pose = 'none';
}

function hideOverlays() {
  els.result.hidden = true;
  els.manualPause.hidden = true;
  els.trackingPause.hidden = true;
}

function startGestureRun() {
  audio.unlock();
  state.pendingAutoStart = false;
  state.lastOutcome = null;
  state.returnSince = 0;
  state.inputMode = 'gesture';
  document.body.dataset.input = 'gesture';
  hideOverlays();
  els.lobbyError.hidden = true;
  setScreenMode('playing');
  resetKeyboard();
  game.startRun('gesture');
  state.lastHandSeenAt = state.gesture.lastResultAt || performance.now();
  updatePoseHud(state.gesture.pose, state.gesture.handSeen);
  syncHud();
  els.liveRegion.textContent = '手势夜航开始。第一道启明门即将到来。';
}

function startKeyboardRun() {
  audio.unlock();
  try { input.stop(); } catch (e) {}
  state.pendingAutoStart = false;
  state.lastOutcome = null;
  state.inputMode = 'keyboard';
  document.body.dataset.input = 'keyboard';
  hideOverlays();
  els.lobbyError.hidden = true;
  resetKeyboard();
  setScreenMode('playing');
  game.startRun('keyboard');
  updatePoseHud('none', false);
  syncHud();
  els.liveRegion.textContent = '键盘试玩开始。A、D 转向，Z 开掌，X 握拳，C 比耶。';
}

function pauseTracking() {
  if (state.mode !== 'playing' || state.inputMode !== 'gesture') return;
  game.setMode('tracking');
  setScreenMode('tracking');
  state.returnSince = 0;
  els.trackingPause.hidden = false;
  audio.pause();
  els.liveRegion.textContent = '镜头暂时找不到你的手，夜航已暂停。把手抬回取景框即可继续。';
}

function resumeFromTracking() {
  if (state.mode !== 'tracking') return;
  game.setMode('playing');
  els.trackingPause.hidden = true;
  state.returnSince = 0;
  state.lastHandSeenAt = state.gesture.lastResultAt || performance.now();
  setScreenMode('playing');
  audio.resume();
  els.liveRegion.textContent = '看见手印了，夜航继续。';
}

function pauseManual() {
  if (state.mode !== 'playing') return;
  game.setMode('paused');
  setScreenMode('paused');
  els.manualPause.hidden = false;
  audio.pause();
  els.liveRegion.textContent = '夜航已暂停。';
}

function resumeManual() {
  if (state.mode !== 'paused') return;
  game.setMode('playing');
  els.manualPause.hidden = true;
  state.returnSince = 0;
  state.lastHandSeenAt = state.gesture.lastResultAt || performance.now();
  setScreenMode('playing');
  audio.resume();
  els.liveRegion.textContent = '夜航继续。';
}

function checkTracking(now) {
  if (state.mode !== 'playing' || state.inputMode !== 'gesture') return;
  const g = state.gesture;
  if (!g.live) return;
  if (g.handSeen) state.lastHandSeenAt = g.lastResultAt || now;
  /* 可见手连续缺失约 0.6 秒即暂停；单帧漏检或推理偶发卡顿不打断夜航。 */
  if (now - state.lastHandSeenAt > 600 || now - g.lastResultAt > 1700) pauseTracking();
}

function handleGameEvent(ev) {
  if (ev.type === 'start') {
    audio.start();
    return;
  }
  if (ev.type === 'success') {
    state.lastOutcome = { type: 'success', gesture: ev.gate.gesture, points: ev.points, combo: ev.combo, atElapsed: Number(game.elapsed.toFixed(3)), gateIndex: ev.gate.index };
    audio.success(ev.gate.gesture, ev.combo);
    const prefix = ev.multiplier > 1 ? '共鸣 ×' + ev.multiplier + '  +' + ev.points : '合印  +' + ev.points;
    showFeedback(prefix, ev.seal.color);
    bumpCombo();
    els.liveRegion.textContent = ev.seal.name + '合印，加 ' + ev.points + ' 分，当前连印 ' + ev.combo + '。';
    syncHud();
    return;
  }
  if (ev.type === 'fail') {
    state.lastOutcome = { type: 'fail', reason: ev.reason, required: ev.gate.gesture, pose: ev.pose, laneOk: ev.laneOk, lane: ev.gate.lane, playerX: Number(game.player.x.toFixed(3)), atElapsed: Number(game.elapsed.toFixed(3)), gateIndex: ev.gate.index };
    audio.fail();
    showFeedback(ev.reason + ' · 护盾 −1', '#ff8590');
    els.liveRegion.textContent = ev.reason + '，损失一枚护盾，还剩 ' + ev.shield + ' 枚。';
    syncHud();
    return;
  }
  if (ev.type === 'ending') {
    setScreenMode('ending');
    els.liveRegion.textContent = '护盾耗尽，夜航即将结束。';
  }
}

function showFeedback(text, color) {
  els.feedback.textContent = text;
  els.feedback.style.color = color;
  els.feedback.classList.remove('is-show');
  void els.feedback.offsetWidth;
  els.feedback.classList.add('is-show');
}

function bumpCombo() {
  els.comboHud.classList.remove('is-bump');
  void els.comboHud.offsetWidth;
  els.comboHud.classList.add('is-bump');
}

function syncHud() {
  els.scoreValue.textContent = pad6(game.score);
  els.comboValue.textContent = '×' + game.combo;
  els.comboHud.classList.toggle('is-hot', game.combo > 0);
  const remaining = Math.max(0, Math.ceil(RUN_DURATION - game.elapsed));
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  if (els.timeValue.textContent !== mm + ':' + ss) els.timeValue.textContent = mm + ':' + ss;
  const progress = game.getProgress();
  els.timeFill.style.width = (progress * 100).toFixed(2) + '%';
  els.timeMarker.style.left = (progress * 100).toFixed(2) + '%';
  for (let i = 0; i < els.shieldPips.length; i++) els.shieldPips[i].classList.toggle('is-lost', i >= game.shield);
  els.shieldCaption.textContent = game.shield === MAX_SHIELD ? '三次失印后夜航结束'
    : game.shield === 1 ? '护盾将熄 · 再失一印即结束' : `余 ${game.shield} 枚护盾 · 还能失印 ${game.shield} 次`;

  const next = game.getNextGate();
  if (next) {
    const seal = SEALS[next.gesture];
    const left = Math.max(0, next.due - game.elapsed);
    els.commandHud.dataset.seal = next.gesture;
    els.commandIcon.setAttribute('href', '#' + seal.symbol);
    els.commandName.textContent = seal.name;
    els.commandRole.textContent = seal.gate + ' · 约 ' + Math.max(0, Math.round(left * game.speed)) + ' 米';
    els.commandHud.classList.toggle('is-urgent', left <= 0.72);
  } else {
    els.commandHud.dataset.seal = 'none';
    els.commandName.textContent = '晨光在望';
    els.commandRole.textContent = '守住最后一段夜路';
    els.commandHud.classList.remove('is-urgent');
  }
}

function handleFinish(summary) {
  state.result = summary;
  const newBest = summary.score > state.best && summary.score > 0;
  if (newBest) {
    state.best = summary.score;
    try { localStorage.setItem('vanta-handline-best-v1', String(state.best)); } catch (e) {}
  }
  try { input.stop(); } catch (e) {}
  setScreenMode('result');
  audio.finish(summary.reason === 'dawn');

  const won = summary.reason === 'dawn';
  els.result.classList.toggle('is-lost', !won);
  els.resultMode.textContent = summary.inputMode === 'gesture' ? '手势 · 一分钟夜航' : '键盘试玩 · 一分钟夜航';
  els.resultKicker.textContent = won ? '晨光已抵达 · 夜航完成' : '护盾熄灭 · 信号中断';
  els.resultTitle.innerHTML = won ? '灯城为你<br>亮了一夜。' : '灯火未熄，<br>再握一次。';
  els.resultGrade.textContent = summary.grade;
  els.resultScore.textContent = pad6(summary.score);
  els.bestBadge.hidden = !newBest;
  els.statMatched.textContent = String(summary.matched);
  els.statTotal.textContent = String(summary.total);
  els.statCombo.textContent = String(summary.maxCombo);
  els.statAccuracy.textContent = String(summary.accuracy);
  els.bestScore.textContent = pad6(state.best);
  els.againBtn.querySelector('.cta-label').textContent = summary.inputMode === 'gesture' ? '再握一次手令' : '再跑一次键盘夜航';
  els.result.hidden = false;
  els.liveRegion.textContent = (won ? '夜航完成，' : '夜航结束，') + '夜航评阶 ' + summary.grade + '，辉光值 ' + summary.score + '，合印 ' + summary.matched + ' 次，最高连印 ' + summary.maxCombo + '。';
  syncHud();
}

function returnToLobby(options = {}) {
  state.pendingAutoStart = false;
  state.returnSince = 0;
  state.inputMode = 'gesture';
  try { input.stop(); } catch (e) {}
  resetKeyboard();
  hideOverlays();
  game.setLobby();
  document.body.dataset.input = 'gesture';
  setScreenMode('lobby');
  state.seen = { open: false, fist: false, victory: false };
  state.result = null;
  state.cameraError = null;
  els.lobbyError.hidden = true;
  els.armBtn.disabled = !input.modelReady;
  armIdle(input.modelReady ? '唤醒镜头' : '正在准备识别核心');
  els.armHint.textContent = input.modelReady
    ? '识别核心已留在本机。点击唤醒镜头，把手抬起即可再次出发。'
    : '正在载入本机手势模型。首次进入需要下载约 38 MB 识别资源。';
  els.sensor.dataset.state = 'idle';
  els.sensor.dataset.hand = 'no';
  updatePreviewDom({ live: false, pose: 'none', handSeen: false });
  updatePoseHud('none', false);
  if (!options.silent) { audio.ui(); els.liveRegion.textContent = '已回到夜行手令大厅。'; }
}

/* ------------------------------------------------------------
 * HUD 同步与主循环
 * ------------------------------------------------------------ */
function frame(now) {
  /* 低帧率设备也尽量按真实时间推进；最多只截断一次极端卡顿，避免瞬移。 */
  const dt = Math.min(0.36, Math.max(0, (now - state.lastTime) / 1000));
  state.lastTime = now;

  if (state.mode === 'playing' && game.mode === 'playing') {
    let gameInput;
    if (state.inputMode === 'keyboard') {
      const dir = (state.keyboard.right ? 1 : 0) - (state.keyboard.left ? 1 : 0);
      if (dir) state.keyboard.targetX = Math.max(-ROAD_TARGET_RANGE, Math.min(ROAD_TARGET_RANGE, state.keyboard.targetX + dir * 5.5 * dt));
      gameInput = { pose: state.keyboard.pose, steer: state.keyboard.targetX / ROAD_TARGET_RANGE };
    } else {
      checkTracking(now);
      if (state.mode === 'playing') gameInput = { pose: state.gesture.pose, steer: state.gesture.steer == null ? 0 : state.gesture.steer };
    }
    if (state.mode === 'playing') {
      game.update(dt, gameInput);
      if (game.mode === 'ending' && state.mode === 'playing') setScreenMode('ending');
      if (state.mode !== 'result') syncHud();
    }
  } else if (state.mode === 'ending') {
    game.update(dt, {});
    if (state.mode !== 'result') syncHud();
  } else if (state.mode === 'lobby' || state.mode === 'result') {
    game.update(dt, {});
  }
  game.render(now);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------
 * 交互事件
 * ------------------------------------------------------------ */
els.armBtn.addEventListener('click', async () => {
  if (state.mode !== 'lobby') return;
  audio.unlock(); audio.ui();
  els.lobbyError.hidden = true;
  if (!input.modelReady) return;
  if (state.cameraStatus === 'live') {
    if (!state.gesture.handSeen) {
      els.lobbyError.textContent = '镜头还没有看见你的手。把掌心朝向镜头，移到取景框中央，再进入夜航。';
      els.lobbyError.hidden = false;
      return;
    }
    startGestureRun();
  } else {
    await wakeCamera();
  }
});

els.keyboardBtn.addEventListener('click', () => {
  if (state.mode !== 'lobby') return;
  startKeyboardRun();
});

els.againBtn.addEventListener('click', async () => {
  if (!state.result) return;
  audio.unlock(); audio.ui();
  const mode = state.result.inputMode;
  if (mode === 'keyboard') {
    returnToLobby({ silent: true });
    startKeyboardRun();
  } else {
    returnToLobby({ silent: true });
    state.pendingAutoStart = true;
    armIdle('唤醒镜头');
    await wakeCamera();
  }
});

els.lobbyBtn.addEventListener('click', () => returnToLobby());
els.resumeBtn.addEventListener('click', resumeManual);

els.soundBtn.addEventListener('click', () => {
  audio.setEnabled(!audio.enabled);
  els.soundBtn.setAttribute('aria-pressed', String(audio.enabled));
  els.soundBtn.textContent = audio.enabled ? '声音 开' : '声音 关';
  if (audio.enabled) audio.ui();
});

window.addEventListener('keydown', event => {
  const k = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (k === 'Escape') {
    if (state.mode === 'playing') { pauseManual(); event.preventDefault(); }
    else if (state.mode === 'paused') { resumeManual(); event.preventDefault(); }
    return;
  }
  if (state.mode !== 'playing' || state.inputMode !== 'keyboard') return;
  if (k === 'arrowleft' || k === 'a') { state.keyboard.left = true; event.preventDefault(); }
  else if (k === 'arrowright' || k === 'd') { state.keyboard.right = true; event.preventDefault(); }
  else if (KEY_SEALS[k]) {
    const seal = KEY_SEALS[k];
    state.keyboard.held = state.keyboard.held.filter(s => s !== seal);
    state.keyboard.held.push(seal);
    state.keyboard.pose = seal;
    updatePoseHud(seal, true);
    audio.ui();
    event.preventDefault();
  }
});

window.addEventListener('keyup', event => {
  const k = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (state.inputMode !== 'keyboard') return;
  if (k === 'arrowleft' || k === 'a') state.keyboard.left = false;
  else if (k === 'arrowright' || k === 'd') state.keyboard.right = false;
  else if (KEY_SEALS[k]) {
    const seal = KEY_SEALS[k];
    state.keyboard.held = state.keyboard.held.filter(s => s !== seal);
    state.keyboard.pose = state.keyboard.held.length ? state.keyboard.held[state.keyboard.held.length - 1] : 'none';
    updatePoseHud(state.keyboard.pose, state.keyboard.pose !== 'none');
  }
});

window.addEventListener('blur', () => {
  state.keyboard.left = false; state.keyboard.right = false;
  state.keyboard.held = []; state.keyboard.pose = 'none';
  if (state.mode === 'playing') updatePoseHud('none', false);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'playing') pauseManual();
});
window.addEventListener('pagehide', () => { try { input.stop(); } catch (e) {} });
window.addEventListener('resize', () => game.resize());

/* ------------------------------------------------------------
 * 调试 / 自动验证接口（只读状态，不改变游戏规则）
 * ------------------------------------------------------------ */
window.__handline = {
  version: '1.0.0',
  getState() {
    const g = state.gesture || {};
    return {
      mode: state.mode, inputMode: state.inputMode, cameraStatus: state.cameraStatus,
      cameraError: state.cameraError ? String(state.cameraError.name || state.cameraError.message || state.cameraError) : null,
      modelReady: input.modelReady, pendingAutoStart: state.pendingAutoStart,
      gesture: {
        live: !!g.live, pose: g.pose || 'none', rawLabel: g.rawLabel || 'None', score: g.score || 0,
        handSeen: !!g.handSeen, steer: g.steer, handX: g.handX, palmY: g.palmY,
        fps: g.fps || 0, inferenceMs: g.inferenceMs || 0, frames: g.frames || 0,
        totals: g.totals || {}, history: g.history || []
      },
      game: {
        mode: game.mode, elapsed: Number(game.elapsed.toFixed(3)), duration: RUN_DURATION,
        score: Math.round(game.score), combo: game.combo, maxCombo: game.maxCombo,
        shield: game.shield, matched: game.matched, total: game.gates.length || game.plan.length,
        playerX: Number(game.player.x.toFixed(3)), pose: game.pose, steer: Number((game.steer || 0).toFixed(3)),
        endReason: game.endReason, grade: game.grade,
        unresolved: game.gates.filter(g => !g.resolved).slice(0, 4).map(g => ({ index: g.index, gesture: g.gesture, due: g.due })),
        nextGate: (() => { const n = game.getNextGate(); return n ? { index: n.index, due: n.due, gesture: n.gesture, lane: n.lane, laneIndex: n.laneIndex } : null; })(),
        plan: game.plan.map(g => ({ index: g.index, due: g.due, gesture: g.gesture, laneIndex: g.laneIndex }))
      },
      result: state.result ? { ...state.result } : null,
      lastOutcome: state.lastOutcome ? { ...state.lastOutcome } : null,
      keyboard: state.inputMode === 'keyboard' ? {
        targetX: Number(state.keyboard.targetX.toFixed(3)), pose: state.keyboard.pose,
        left: state.keyboard.left, right: state.keyboard.right, held: state.keyboard.held.slice()
      } : null,
      best: state.best
    };
  }
};

/* ------------------------------------------------------------
 * 启动
 * ------------------------------------------------------------ */
updateSoundButton();
function updateSoundButton() {
  els.soundBtn.setAttribute('aria-pressed', String(audio.enabled));
  els.soundBtn.textContent = audio.enabled ? '声音 开' : '声音 关';
}
updatePreviewDom(state.gesture);
syncHud();
requestAnimationFrame(now => { state.lastTime = now; requestAnimationFrame(frame); });

input.load().then(() => {
  requestAnimationFrame(() => {
    if (state.mode === 'boot') setScreenMode('lobby');
    updatePreviewDom({ live: false, pose: 'none', handSeen: false });
  });
}).catch(error => {
  console.error('[handline] model:', error);
  state.modelError = error;
  setScreenMode('lobby');
  els.armBtn.disabled = true;
  armIdle('识别核心载入失败');
  els.armHint.textContent = '手势模型资源没有载入。可以先使用键盘模式体验完整玩法，然后刷新页面重试手势。';
  els.lobbyError.textContent = '识别核心载入中断（' + (error.message || error.name || '网络错误') + '）。';
  els.lobbyError.hidden = false;
  els.recognizedNow.textContent = '识别核心离线';
  els.recognizedScore.textContent = '键盘模式可用';
});
