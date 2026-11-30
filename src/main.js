// 裂隙獵人 Rift Hunters — Meta Quest 3 WebXR 混合實境射擊遊戲
import * as THREE from 'three';
import { Room } from './room.js';
import { Sfx } from './audio.js';
import { Effects } from './effects.js';
import { makeBlaster, Bullets, segmentHitsSphere } from './weapons.js';
import { Enemies } from './enemies.js';
import { WristHud, MessagePanel, FONT } from './hud.js';
import { Palace } from './palace.js';

const $ = (id) => document.getElementById(id);
const ui = {
  overlay: $('overlay'), status: $('status'), btnXR: $('btn-xr'), btnDesk: $('btn-desktop'),
  deskHud: $('desk-hud'), crosshair: $('crosshair'),
};

// ---------- three.js 基本設定 ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0); // 透明背景 = 看到透視畫面 (passthrough)
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.domElement.id = 'game-canvas';
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.03, 60);
camera.position.set(0, 1.6, 0);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(1, 3, 2);
scene.add(sun);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const room = new Room(scene);
const sfx = new Sfx(camera, scene);
const fx = new Effects(scene, camera);
const bullets = new Bullets(scene);
const enemies = new Enemies(scene, room, fx, sfx);
const palace = new Palace(scene, renderer);
const hud = new WristHud();
const msg = new MessagePanel();
scene.add(msg.mesh);

// ---------- 遊戲狀態 ----------
const MAX_HP = 5;
const game = {
  mode: 'none', // 'xr' | 'desktop'
  state: 'idle', // idle | scanning | ready | playing | wavebreak | gameover
  t: 0, stateT: 0,
  hp: MAX_HP, score: 0, wave: 0,
  queue: [], spawnTimer: 0, maxAlive: 3, waveLeft: 0,
  best: 0,
  captureRequested: false, captureDeadline: 0, skipScan: false,
  session: null,
  invuln: 0,
};
try { game.best = Number(localStorage.getItem('rift-best') || 0); } catch { /* 無法存取 */ }
game.theme = 'palace';
try { game.theme = localStorage.getItem('rift-theme') || 'palace'; } catch { /* 無法存取 */ }
let palaceDirty = true;
let palaceRebuildTimer = 0;

// ---------- 布景（皇宮 / 真實房間） ----------
function applyTheme() {
  updateHead();
  if (game.theme === 'palace' && room.hasData) {
    if (palaceDirty) {
      palace.build(room.surfaces(), head, room.hasGlobalMesh);
      palaceDirty = false;
    }
    palace.show(head);
    room.extraColliders = palace.colliders;
  } else {
    if (palace.visible) palace.hide(head);
    room.extraColliders = [];
  }
}

function setTheme(theme) {
  game.theme = theme;
  try { localStorage.setItem('rift-theme', theme); } catch { /* 無法存取 */ }
  for (const b of document.querySelectorAll('[data-theme]')) b.setAttribute('aria-pressed', String(b.dataset.theme === theme));
  if (game.mode !== 'none') applyTheme();
}

function toggleTheme() {
  setTheme(game.theme === 'palace' ? 'real' : 'palace');
  sfx.play('wave', null, 0.5, game.theme === 'palace' ? 1.5 : 0.8);
}

const head = new THREE.Vector3();
const headFwd = new THREE.Vector3();

function setState(s) { game.state = s; game.stateT = 0; }

function updateHead() {
  camera.getWorldPosition(head);
  camera.getWorldDirection(headFwd);
}

function showMsg(title, lines, opts) {
  msg.show(title, lines, opts);
  updateHead();
  msg.place(head, headFwd);
}

// ---------- 控制器 / 槍 ----------
const COLORS = { right: 0x38e8ff, left: 0xffb02e };
const guns = [];
function setupControllers() {
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    c.userData.trigger = false;
    c.userData.buttons = [];
    c.addEventListener('connected', (e) => {
      const src = e.data;
      c.userData.source = src;
      const hand = src.handedness === 'left' ? 'left' : 'right';
      c.userData.hand = hand;
      if (c.userData.gun) c.remove(c.userData.gun);
      const gun = makeBlaster(COLORS[hand]);
      gun.userData.color = COLORS[hand];
      gun.userData.controller = c;
      c.add(gun);
      c.userData.gun = gun;
      if (!guns.includes(gun)) guns.push(gun);
      if (hand === 'left') attachHud(c);
    });
    c.addEventListener('disconnected', () => {
      const gun = c.userData.gun;
      if (gun) { c.remove(gun); guns.splice(guns.indexOf(gun), 1); }
      c.userData.gun = null;
      c.userData.source = null;
    });
    c.addEventListener('selectstart', () => { c.userData.trigger = true; onTriggerPressed(); });
    c.addEventListener('selectend', () => { c.userData.trigger = false; });
    scene.add(c);
  }
}

function attachHud(parent) {
  hud.mesh.removeFromParent();
  if (game.mode === 'xr') {
    // 左手腕上方，往使用者方向傾斜
    hud.mesh.position.set(0, 0.075, 0.07);
    hud.mesh.rotation.set(-Math.PI / 3, 0, 0);
  } else {
    hud.mesh.position.set(-0.27, -0.17, -0.5);
    hud.mesh.rotation.set(0, 0, 0);
  }
  parent.add(hud.mesh);
}

function haptic(controller, intensity, ms) {
  const act = controller?.userData.source?.gamepad?.hapticActuators?.[0];
  if (act?.pulse) act.pulse(intensity, ms).catch?.(() => {});
}

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
function fireGun(gun) {
  const m = gun.userData.muzzle;
  m.getWorldPosition(_o);
  if (game.mode === 'desktop') {
    // 桌機：子彈朝準心方向收斂
    const target = head.clone().addScaledVector(headFwd, 12);
    const hit = room.raycast(head, headFwd, 12);
    if (hit) target.copy(hit.point);
    _d.subVectors(target, _o).normalize();
  } else {
    m.getWorldQuaternion(_q);
    _d.set(0, 0, -1).applyQuaternion(_q);
  }
  bullets.fire(_o, _d, gun.userData.color);
  gun.userData.flash.material.opacity = 1;
  sfx.play('laser', _o, 0.55);
  haptic(gun.userData.controller, 0.35, 40);
}

// ---------- 波次 ----------
function buildWave(n) {
  const total = 4 + n * 2;
  const q = [];
  for (let i = 0; i < total; i++) {
    const r = Math.random();
    let type = 'drifter';
    if (n >= 3 && r < 0.18 + n * 0.02) type = 'diver';
    else if (n >= 2 && r < 0.5) type = 'gunner';
    q.push(type);
  }
  if (n === 2) q[1] = 'gunner';
  if (n === 3) q[2] = 'diver';
  return q;
}

function startWave() {
  game.wave++;
  game.queue = buildWave(game.wave);
  game.waveLeft = game.queue.length;
  game.maxAlive = Math.min(2 + game.wave, 8);
  game.spawnTimer = 1.2;
  setState('playing');
  const hint = game.wave === 1 ? ['牆上會打開裂隙，射擊鑽出來的外星生物！']
    : game.wave === 2 ? ['小心橘色砲手的能量球：閃開或把它打掉']
      : game.wave === 3 ? ['紅色俯衝怪會直接撞你，快點打掉！'] : [];
  showMsg(`第 ${game.wave} 波`, hint, { duration: 2.5 });
  sfx.play('wave', null, 0.8);
}

function startGame() {
  enemies.clear();
  bullets.clear();
  fx.clearDecals();
  game.hp = MAX_HP;
  game.score = 0;
  game.wave = 0;
  game.invuln = 0;
  room.reveal();
  startWave();
}

function gameOver() {
  setState('gameover');
  enemies.explodeAll();
  const newBest = game.score > game.best;
  if (newBest) {
    game.best = game.score;
    try { localStorage.setItem('rift-best', String(game.best)); } catch { /* 無法存取 */ }
  }
  sfx.play('over', null, 0.9);
  showMsg('遊戲結束', [`分數 ${game.score}${newBest ? '（新紀錄！）' : ''}`, `最高分 ${game.best} · 撐到第 ${game.wave} 波`,
    game.mode === 'xr' ? '扣下扳機再玩一次' : '點擊滑鼠再玩一次'], { color: '#ff3b5c' });
}

function onPlayerHit(source) {
  if (game.state !== 'playing' && game.state !== 'wavebreak') return;
  if (game.invuln > 0) return;
  game.hp--;
  game.invuln = 0.6;
  fx.hurt();
  sfx.play('hurt', null, 1);
  for (const g of guns) haptic(g.userData.controller, 1, 220);
  if (game.hp <= 0) gameOver();
}

function onTriggerPressed() {
  sfx.resume();
  if (game.state === 'scanning' && game.stateT > 8) { game.skipScan = true; return; }
  if ((game.state === 'ready' && game.stateT > 0.4) || (game.state === 'gameover' && game.stateT > 1.5)) {
    msg.hide();
    startGame();
  }
}

// ---------- 子彈碰撞 ----------
function bulletHit(b, p0, p1) {
  for (const e of enemies.list) {
    if (e.dead || e.state === 'emerging' && e.t < 1.0) continue;
    if (segmentHitsSphere(p0, p1, e.object.position, e.radius * 1.15)) {
      const killed = enemies.damage(e, 1, _d.copy(b.userData.vel).normalize());
      haptic(guns.find((g) => g.userData.color === b.userData.color)?.userData.controller, 0.6, 60);
      if (killed) {
        const pts = e.cfg.score * Math.max(1, game.wave);
        game.score += pts;
        game.waveLeft--;
        fx.popup(e.object.position, `+${pts}`);
      }
      return true;
    }
  }
  for (const o of enemies.orbs) {
    if (segmentHitsSphere(p0, p1, o.position, o.userData.radius * 1.4)) {
      o.userData.hp = 0;
      game.score += 50;
      fx.popup(o.position, '+50', '#ff9bff');
      sfx.play('pop', o.position, 0.8, 1.5);
      return true;
    }
  }
  const hit = room.segment(p0, p1);
  if (hit) {
    fx.sparks(hit.point, hit.normal, b.userData.color, 14);
    fx.decal(hit.point, hit.normal);
    sfx.play('thud', hit.point, 0.7);
    return true;
  }
  return false;
}

// ---------- 房間掃描流程（XR） ----------
function scanningUpdate() {
  const t = game.stateT;
  if (room.source === 'xr' && t > 1.0) {
    room.reveal();
    const lines = [`平面 ${room.planeCount} 個、網格 ${room.meshCount} 個`];
    const sum = room.summary();
    if (sum) lines.push(sum.length > 40 ? sum.slice(0, 40) + '…' : sum);
    lines.push('扣扳機開始 · 按下搖桿切換皇宮布景');
    showMsg('房間掃描已載入', lines);
    setState('ready');
    palaceDirty = true;
    applyTheme();
    return;
  }
  const session = game.session;
  if (!game.captureRequested && t > 3 && room.source !== 'xr' && session?.initiateRoomCapture) {
    game.captureRequested = true;
    game.captureDeadline = t + 90;
    showMsg('需要掃描房間', ['請依照系統指示完成空間設定（Space Setup）', '不想掃描？稍後扣扳機改用虛擬房間'], { color: '#ffb02e' });
    try {
      const p = session.initiateRoomCapture();
      // 掃描流程結束後最多再等 5 秒讓資料進來
      p?.then?.(() => { game.captureDeadline = Math.min(game.captureDeadline, game.stateT + 5); }, () => { game.captureDeadline = 0; });
    } catch { game.captureDeadline = 0; }
  }
  const deadline = game.captureRequested ? game.captureDeadline : 6;
  if (room.source !== 'xr' && (t > Math.max(6, deadline) || game.skipScan)) {
    game.skipScan = false;
    updateHead();
    room.buildVirtual(head, { visible: false });
    showMsg('使用虛擬房間', ['讀不到房間掃描資料（可能未授權或未完成空間設定）', '扣下扳機開始遊戲'], { color: '#ffb02e' });
    setState('ready');
    palaceDirty = true;
    applyTheme();
  }
}

// ---------- 主迴圈 ----------
const clock = new THREE.Clock();
let prevButtons = new Map();

function pollButtons() {
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    const gp = c.userData.source?.gamepad;
    if (!gp) continue;
    const prev = prevButtons.get(c) || [];
    const now = gp.buttons.map((b) => b.pressed);
    // 4 = A/X、5 = B/Y（xr-standard 對應）
    if (now[5] && !prev[5]) room.toggleViz();
    // 3 = 搖桿按下：切換皇宮布景
    if (now[3] && !prev[3] && game.state !== 'scanning') toggleTheme();
    if (now[4] && !prev[4]) onTriggerPressed();
    prevButtons.set(c, now);
  }
}

function loop(time, frame) {
  const dt = Math.min(clock.getDelta(), 0.05);
  game.t += dt;
  game.stateT += dt;
  if (game.invuln > 0) game.invuln -= dt;

  if (frame) {
    const ref = renderer.xr.getReferenceSpace();
    const changed = room.updateFromXR(frame, ref);
    if (changed && game.state !== 'scanning' && room.source === 'xr') {
      room.reveal();
      palaceDirty = true;
      palaceRebuildTimer = 1; // 資料稍後可能還會更新，等 1 秒再重建布景
    }
    pollButtons();
  }
  updateHead();
  if (game.mode === 'desktop') desktop.update(dt);

  if (game.state === 'scanning') scanningUpdate();

  // 射擊
  for (const g of guns) {
    g.userData.cooldown -= dt;
    const fm = g.userData.flash.material;
    if (fm.opacity > 0) fm.opacity = Math.max(0, fm.opacity - dt * 12);
    const held = game.mode === 'desktop' ? desktop.firing : g.userData.controller?.userData.trigger;
    if (held && g.userData.cooldown <= 0 && game.state !== 'scanning') {
      g.userData.cooldown = 0.16;
      fireGun(g);
    }
  }
  bullets.update(dt, bulletHit);

  if (game.state === 'playing') {
    game.spawnTimer -= dt;
    if (game.queue.length && game.spawnTimer <= 0 && enemies.aliveCount < game.maxAlive) {
      enemies.spawn(game.queue.shift(), head);
      game.spawnTimer = Math.max(0.7, 2.4 - game.wave * 0.2) * (0.7 + Math.random() * 0.6);
    }
    if (!game.queue.length && enemies.aliveCount === 0) {
      setState('wavebreak');
      if (game.hp < MAX_HP) game.hp++;
      showMsg('清除！', [`分數 ${game.score}`, game.hp < MAX_HP ? '生命 +1' : '生命全滿'], { duration: 2.5, color: '#3fffc0' });
      sfx.play('wave', null, 0.8, 1.25);
    }
  } else if (game.state === 'wavebreak' && game.stateT > 3.5) {
    startWave();
  }

  if (game.state !== 'idle') enemies.update(dt, head, { onPlayerHit });
  if (palaceRebuildTimer > 0) {
    palaceRebuildTimer -= dt;
    if (palaceRebuildTimer <= 0 && game.theme === 'palace') applyTheme();
  }
  palace.update(dt);
  fx.update(dt);
  room.update(dt);
  msg.update(dt);
  hud.set({ hp: game.hp, maxHp: MAX_HP, score: game.score, wave: game.wave, left: Math.max(0, game.waveLeft) });
  hud.draw();

  renderer.render(scene, camera);
}

// ---------- 桌機預覽模式 ----------
const desktop = {
  yaw: 0, pitch: 0, keys: new Set(), firing: false, gun: null,
  init() {
    const el = renderer.domElement;
    el.addEventListener('mousedown', (e) => {
      if (game.mode !== 'desktop') return;
      if (e.button === 0) {
        sfx.resume();
        if (document.pointerLockElement !== el && el.requestPointerLock) { try { el.requestPointerLock(); } catch { /* ignore */ } }
        if (game.state === 'ready' || game.state === 'gameover') onTriggerPressed();
        else this.firing = true;
      }
    });
    window.addEventListener('mouseup', () => { this.firing = false; });
    window.addEventListener('mousemove', (e) => {
      if (game.mode !== 'desktop') return;
      const locked = document.pointerLockElement === el;
      if (!locked && !(e.buttons & 2)) return;
      this.yaw -= e.movementX * 0.0025;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0025, -1.4, 1.4);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (game.mode === 'desktop' && e.code === 'KeyM') room.toggleViz();
      if (game.mode === 'desktop' && e.code === 'KeyP') toggleTheme();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  },
  start() {
    game.mode = 'desktop';
    ui.overlay.hidden = true;
    ui.deskHud.hidden = false;
    ui.crosshair.hidden = false;
    renderer.setClearColor(0x0a0f1c, 1);
    camera.position.set(0, 1.6, 0.5);
    camera.rotation.set(0, 0, 0, 'YXZ');
    this.yaw = 0; this.pitch = 0;
    room.buildVirtual(new THREE.Vector3(0, 0, 0), { visible: true });
    this.gun = makeBlaster(COLORS.right);
    this.gun.position.set(0.16, -0.14, -0.32);
    this.gun.userData.color = COLORS.right;
    camera.add(this.gun);
    guns.push(this.gun);
    attachHud(camera);
    setState('ready');
    palaceDirty = true;
    applyTheme();
    showMsg('裂隙獵人', ['桌機預覽：滑鼠瞄準、按住左鍵射擊', 'WASD 移動 · M 房間網格 · P 切換皇宮布景', '點擊開始'], {});
  },
  update(dt) {
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);
    const sp = 2 * dt;
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = new THREE.Vector3(-f.z, 0, f.x);
    if (this.keys.has('KeyW')) camera.position.addScaledVector(f, sp);
    if (this.keys.has('KeyS')) camera.position.addScaledVector(f, -sp);
    if (this.keys.has('KeyD')) camera.position.addScaledVector(r, sp);
    if (this.keys.has('KeyA')) camera.position.addScaledVector(r, -sp);
    room.clampInside(camera.position, 0.3);
    camera.position.y = 1.6;
  },
};
desktop.init();

// ---------- 進入 XR ----------
async function startXR() {
  let session;
  try {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['plane-detection', 'mesh-detection', 'hand-tracking'],
    });
  } catch (err) {
    ui.status.textContent = `無法啟動 MR：${err.message}`;
    return;
  }
  sfx.resume();
  game.mode = 'xr';
  game.session = session;
  game.captureRequested = false;
  renderer.setClearColor(0x000000, 0);
  session.addEventListener('end', onSessionEnd);
  await renderer.xr.setSession(session);
  ui.overlay.hidden = true;
  attachHud(renderer.xr.getController(0));
  for (let i = 0; i < 2; i++) { const c = renderer.xr.getController(i); if (c.userData.hand === 'left') attachHud(c); }
  setState('scanning');
  showMsg('讀取房間掃描中…', ['請稍候，若系統詢問「空間資料」權限請按允許'], {});
}

function onSessionEnd() {
  game.session = null;
  game.mode = 'none';
  enemies.clear();
  bullets.clear();
  setState('idle');
  msg.mesh.visible = false;
  palace.hide();
  palace.group.visible = false;
  room.extraColliders = [];
  ui.overlay.hidden = false;
}

// ---------- 啟動 ----------
async function init() {
  setupControllers();
  renderer.setAnimationLoop(loop);
  ui.btnDesk.addEventListener('click', () => { sfx.resume(); desktop.start(); });
  ui.btnXR.addEventListener('click', startXR);
  for (const b of document.querySelectorAll('[data-theme]')) b.addEventListener('click', () => setTheme(b.dataset.theme));
  setTheme(game.theme);
  // 先載入中文字型，讓頭盔裡的文字面板正常顯示
  try { await document.fonts.load(`bold 48px ${FONT}`, '裂隙獵人第波房間掃描遊戲結束分數'); } catch { /* ignore */ }
  let arOK = false;
  try { arOK = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'); } catch { arOK = false; }
  if (arOK) {
    ui.btnXR.disabled = false;
    ui.status.textContent = '偵測到支援 MR 的裝置，按下「進入 MR」開始。';
  } else {
    ui.status.textContent = '這個瀏覽器不支援 WebXR 混合實境（請用 Meta Quest 3 的瀏覽器開啟）。可以先用桌機預覽。';
  }
}
init();

// 方便除錯
window.__rift = { game, room, enemies, bullets, scene, camera, renderer, startXR, desktop, palace, setTheme };
