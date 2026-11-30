// 歐洲皇宮布景 Palace theme：把掃描到的牆、地板、天花板換成凡爾賽宮風格。
// 元素：白金色鑲板牆 (boiserie)、凡爾賽拼花地板 (parquet de Versailles)、
// 天頂壁畫、水晶吊燈、拱形鏡牆、燭台壁燈、紅絲絨窗簾、油畫。
// 安全設計：真實的門、窗、家具不覆蓋，地板上的雜物會從虛擬地板「穿出來」。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);
const WALL_OFFSET = 0.05; // 虛擬牆面往房間內推 5 公分，避免跟真實網格互相干擾 (z-fighting)
const FLOOR_OFFSET = 0.04;

// ---------- 由中心擴散的金色顯現效果 ----------
const reveal = {
  center: { value: new THREE.Vector3() },
  radius: { value: 0 },
};

function withReveal(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRevealCenter = reveal.center;
    shader.uniforms.uRevealRadius = reveal.radius;
    shader.vertexShader = 'varying vec3 vRevealWorld;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vRevealWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vRevealWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`,
    );
    shader.fragmentShader = 'uniform vec3 uRevealCenter;\nuniform float uRevealRadius;\nvarying vec3 vRevealWorld;\n' + shader.fragmentShader
      .replace('void main() {', `void main() {
        float revealDist = distance(vRevealWorld, uRevealCenter);
        if (revealDist > uRevealRadius) discard;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float revealEdge = 1.0 - smoothstep(0.0, 0.4, uRevealRadius - revealDist);
        gl_FragColor.rgb += vec3(1.0, 0.75, 0.3) * revealEdge * 1.6;`);
  };
  mat.customProgramCacheKey = () => 'palace-reveal';
  return mat;
}

// ---------- 程式繪製的貼圖 ----------
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function goldGradient(g, x0, y0, x1, y1) {
  const grd = g.createLinearGradient(x0, y0, x1, y1);
  grd.addColorStop(0, '#7a5510');
  grd.addColorStop(0.45, '#f6d980');
  grd.addColorStop(0.6, '#e2b54a');
  grd.addColorStop(1, '#8c6416');
  return grd;
}

function goldRect(g, x, y, w, h, lw) {
  g.strokeStyle = goldGradient(g, x, y, x + w, y + h);
  g.lineWidth = lw;
  g.strokeRect(x, y, w, h);
}

function rosette(g, x, y, r) {
  g.fillStyle = goldGradient(g, x - r, y - r, x + r, y + r);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.45, r * 0.2, a, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath(); g.arc(x, y, r * 0.3, 0, Math.PI * 2); g.fill();
}

// 一個「開間」(bay) 的牆面：底部護牆板、扶手線、上方高鑲板、兩側壁柱、頂部飾帶
function wallTexture() {
  const W = 512, H = 1024;
  const [c, g] = canvas(W, H);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#f4ecd9');
  bg.addColorStop(1, '#e7dcc2');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 壁柱 pilasters
  for (const x of [0, W - 46]) {
    g.fillStyle = '#e2d5b6';
    g.fillRect(x, 0, 46, H);
    g.strokeStyle = 'rgba(160,120,40,0.55)';
    g.lineWidth = 2;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x + k * 11.5, 120); g.lineTo(x + k * 11.5, H - 80); g.stroke(); }
    goldRect(g, x + 4, 110, 38, H - 180, 3);
  }
  // 頂部飾帶 frieze（canvas 上方 = 牆面頂端）
  g.fillStyle = goldGradient(g, 0, 0, 0, 90);
  g.fillRect(0, 40, W, 18);
  g.fillStyle = '#d9c9a2';
  g.fillRect(0, 58, W, 40);
  g.fillStyle = goldGradient(g, 0, 60, 0, 100);
  for (let x = 12; x < W; x += 32) { g.beginPath(); g.ellipse(x, 78, 9, 13, 0, 0, Math.PI * 2); g.fill(); }
  g.fillRect(0, 98, W, 8);
  // 上方高鑲板（圓拱頂）
  const px = 80, pw = W - 160, top = 150, bottom = H * 0.62;
  g.fillStyle = '#efe5cf';
  g.beginPath();
  g.moveTo(px, bottom);
  g.lineTo(px, top + pw / 2);
  g.arc(px + pw / 2, top + pw / 2, pw / 2, Math.PI, 0);
  g.lineTo(px + pw, bottom);
  g.closePath();
  g.fill();
  g.strokeStyle = goldGradient(g, px, top, px + pw, bottom);
  g.lineWidth = 7;
  g.stroke();
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(px + 16, bottom - 16);
  g.lineTo(px + 16, top + pw / 2);
  g.arc(px + pw / 2, top + pw / 2, pw / 2 - 16, Math.PI, 0);
  g.lineTo(px + pw - 16, bottom - 16);
  g.closePath();
  g.stroke();
  // 中央花環徽章 medallion
  const mx = W / 2, my = top + pw / 2 + 40;
  g.strokeStyle = goldGradient(g, mx - 50, my - 60, mx + 50, my + 60);
  g.lineWidth = 6;
  g.beginPath(); g.ellipse(mx, my, 46, 60, 0, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.fillStyle = goldGradient(g, mx - 60, my - 70, mx + 60, my + 70);
    g.beginPath();
    g.ellipse(mx + Math.cos(a) * 58, my + Math.sin(a) * 72, 10, 5, a + Math.PI / 2, 0, Math.PI * 2);
    g.fill();
  }
  rosette(g, mx, my, 24);
  rosette(g, px + 30, bottom - 30, 12);
  rosette(g, px + pw - 30, bottom - 30, 12);
  // 扶手線 chair rail
  const rail = H * 0.69;
  g.fillStyle = goldGradient(g, 0, rail - 8, 0, rail + 8);
  g.fillRect(0, rail - 7, W, 14);
  // 護牆板 dado
  g.fillStyle = '#e4d7b9';
  g.fillRect(80, rail + 40, W - 160, H - rail - 110);
  goldRect(g, 80, rail + 40, W - 160, H - rail - 110, 5);
  goldRect(g, 96, rail + 56, W - 192, H - rail - 142, 2);
  rosette(g, W / 2, rail + 40 + (H - rail - 110) / 2, 16);
  return toTexture(c, true);
}

// 凡爾賽拼花地板：方框內斜向交錯的木條（1 張 = 1 公尺見方）
function parquetTexture() {
  const S = 1024;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3b2410';
  g.fillRect(0, 0, S, S);
  const wood = (x, y, w, h, rot, tone) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    const grd = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    const base = 120 + tone * 40;
    grd.addColorStop(0, `rgb(${base + 40},${base - 10},${base - 60})`);
    grd.addColorStop(0.5, `rgb(${base + 60},${base + 10},${base - 45})`);
    grd.addColorStop(1, `rgb(${base + 35},${base - 15},${base - 65})`);
    g.fillStyle = grd;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = 'rgba(70,40,15,0.25)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      const yy = -h / 2 + (h / 6) * (k + 1) + Math.sin(k * 7.3 + tone * 10) * 3;
      g.beginPath(); g.moveTo(-w / 2, yy); g.bezierCurveTo(-w / 6, yy + 4, w / 6, yy - 4, w / 2, yy); g.stroke();
    }
    g.restore();
  };
  // 外框木條
  const b = 70;
  wood(S / 2, b / 2, S - 4, b - 6, 0, 0.6);
  wood(S / 2, S - b / 2, S - 4, b - 6, 0, 0.5);
  wood(b / 2, S / 2, S - 2 * b - 4, b - 6, Math.PI / 2, 0.7);
  wood(S - b / 2, S / 2, S - 2 * b - 4, b - 6, Math.PI / 2, 0.55);
  // 內部斜向編織
  g.save();
  g.beginPath(); g.rect(b, b, S - 2 * b, S - 2 * b); g.clip();
  const step = (S - 2 * b) / 4;
  const lat = 34;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const cx = b + i * step, cy = b + j * step;
      // 菱形小方塊
      g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4);
      g.fillStyle = `rgb(${150 + ((i + j) % 2) * 20},${100 + ((i + j) % 2) * 15},${55})`;
      g.fillRect(-step * 0.33, -step * 0.33, step * 0.66, step * 0.66);
      g.restore();
    }
  }
  for (let k = -6; k <= 6; k++) {
    const off = k * step;
    wood(S / 2 + off / 2, S / 2 - off / 2, S * 1.5, lat, Math.PI / 4, ((k + 7) % 3) / 3);
    wood(S / 2 + off / 2, S / 2 + off / 2, S * 1.5, lat, -Math.PI / 4, ((k + 8) % 3) / 3);
  }
  g.restore();
  // 一層蠟面光澤
  const sheen = g.createLinearGradient(0, 0, S, S);
  sheen.addColorStop(0, 'rgba(255,230,180,0.08)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,230,180,0.06)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, S, S);
  return toTexture(c, true);
}

// 天頂壁畫：藍天雲彩 + 金色邊框
function frescoTexture() {
  const S = 1024;
  const [c, g] = canvas(S, S);
  const sky = g.createRadialGradient(S / 2, S / 2, 40, S / 2, S / 2, S * 0.7);
  sky.addColorStop(0, '#fff1c9');
  sky.addColorStop(0.25, '#bcd8f0');
  sky.addColorStop(0.7, '#7fa9d6');
  sky.addColorStop(1, '#c9a16a');
  g.fillStyle = sky;
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 160; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 180 + rnd() * 260;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const cr = 30 + rnd() * 70;
    const cl = g.createRadialGradient(x, y, 0, x, y, cr);
    const warm = rnd() < 0.3;
    cl.addColorStop(0, warm ? 'rgba(255,225,190,0.55)' : 'rgba(255,255,255,0.6)');
    cl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cl;
    g.beginPath(); g.arc(x, y, cr, 0, Math.PI * 2); g.fill();
  }
  // 中央光芒
  g.save(); g.translate(S / 2, S / 2);
  for (let i = 0; i < 24; i++) {
    g.rotate(Math.PI / 12);
    g.fillStyle = 'rgba(255,230,150,0.08)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-18, -320); g.lineTo(18, -320); g.fill();
  }
  g.restore();
  // 金色邊框與四角飾板
  const fr = 70;
  g.fillStyle = goldGradient(g, 0, 0, S, S);
  g.fillRect(0, 0, S, fr); g.fillRect(0, S - fr, S, fr);
  g.fillRect(0, 0, fr, S); g.fillRect(S - fr, 0, fr, S);
  g.fillStyle = '#f2e8d2';
  g.fillRect(fr, fr, S - 2 * fr, 14); g.fillRect(fr, S - fr - 14, S - 2 * fr, 14);
  g.fillRect(fr, fr, 14, S - 2 * fr); g.fillRect(S - fr - 14, fr, 14, S - 2 * fr);
  goldRect(g, fr + 20, fr + 20, S - 2 * fr - 40, S - 2 * fr - 40, 6);
  for (const [x, y] of [[fr + 60, fr + 60], [S - fr - 60, fr + 60], [fr + 60, S - fr - 60], [S - fr - 60, S - fr - 60]]) rosette(g, x, y, 40);
  for (let x = fr; x < S - fr; x += 48) { rosette(g, x + 24, fr / 2, 14); rosette(g, x + 24, S - fr / 2, 14); }
  return toTexture(c, false);
}

// 古典風景油畫（每幅隨機）
function paintingTexture(seed) {
  const [c, g] = canvas(320, 256);
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const sky = g.createLinearGradient(0, 0, 0, 180);
  sky.addColorStop(0, `hsl(${200 + rnd() * 20},45%,${55 + rnd() * 10}%)`);
  sky.addColorStop(1, `hsl(${35 + rnd() * 15},60%,80%)`);
  g.fillStyle = sky; g.fillRect(0, 0, 320, 256);
  g.fillStyle = 'rgba(255,240,200,0.8)';
  g.beginPath(); g.arc(60 + rnd() * 200, 60 + rnd() * 40, 18, 0, Math.PI * 2); g.fill();
  for (let layer = 0; layer < 3; layer++) {
    g.fillStyle = `hsl(${90 + layer * 15},${30 + layer * 8}%,${45 - layer * 12}%)`;
    g.beginPath(); g.moveTo(0, 256);
    for (let x = 0; x <= 320; x += 20) g.lineTo(x, 140 + layer * 30 + Math.sin(x * 0.02 + rnd() * 6) * 20);
    g.lineTo(320, 256); g.fill();
  }
  for (let i = 0; i < 4; i++) {
    const x = rnd() * 320, y = 170 + rnd() * 50;
    g.fillStyle = '#5a3a1c'; g.fillRect(x - 3, y - 10, 6, 40);
    g.fillStyle = `hsl(${100 + rnd() * 30},35%,${22 + rnd() * 10}%)`;
    g.beginPath(); g.arc(x, y - 20, 22 + rnd() * 10, 0, Math.PI * 2); g.fill();
  }
  const v = g.createRadialGradient(160, 128, 60, 160, 128, 210);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(40,20,0,0.55)');
  g.fillStyle = v; g.fillRect(0, 0, 320, 256);
  g.fillStyle = 'rgba(200,150,60,0.12)'; g.fillRect(0, 0, 320, 256); // 舊凡尼斯色調
  return toTexture(c, false);
}

// ---------- 幾何工具 ----------
function archShape(w, h, inset = 0) {
  const s = new THREE.Shape();
  const r = w / 2 - inset;
  s.moveTo(inset, inset);
  s.lineTo(w - inset, inset);
  s.lineTo(w - inset, h - w / 2);
  s.absarc(w / 2, h - w / 2, r, 0, Math.PI, false);
  s.lineTo(inset, inset);
  return s;
}

// 垂直表面的局部座標：原點在左下角，x 沿牆、y 往上、z 朝房間內
function verticalFrame(points, normal, inside) {
  const n = normal.clone().setY(0).normalize();
  const center = points.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(points.length);
  if (inside && n.dot(new THREE.Vector3().subVectors(inside, center).setY(0)) < 0) n.negate();
  const t = new THREE.Vector3().crossVectors(UP, n).normalize();
  let umin = Infinity, umax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const p of points) {
    const u = t.dot(_tmp.subVectors(p, center));
    umin = Math.min(umin, u); umax = Math.max(umax, u);
    ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y);
  }
  const origin = center.clone().addScaledVector(t, umin);
  origin.y = ymin;
  const matrix = new THREE.Matrix4().makeBasis(t, UP, n).setPosition(origin);
  return { origin, t, n, width: umax - umin, height: ymax - ymin, matrix, center };
}
const _tmp = new THREE.Vector3();
const _flicker = new THREE.Matrix4();
const _flicker2 = new THREE.Matrix4();

// 把世界座標點投影到某面牆的局部座標
function toLocal(frame, p) {
  _tmp.subVectors(p, frame.origin);
  return { x: frame.t.dot(_tmp), y: _tmp.y, z: frame.n.dot(_tmp) };
}

export class Palace {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.group.name = 'palace';
    this.group.visible = false;
    scene.add(this.group);
    this.colliders = [];
    this.flames = [];
    this.lights = [];
    this.chandeliers = [];
    this.mirrors = [];
    this.visible = false;
    this.target = 0;
    this.revealSpeed = 0;
    this.time = 0;
    this.needsCapture = false;

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.tex = { wall: wallTexture(), parquet: parquetTexture(), fresco: frescoTexture() };
    const M = {};
    M.wall = withReveal(new THREE.MeshLambertMaterial({ map: this.tex.wall }));
    M.floor = withReveal(new THREE.MeshLambertMaterial({ map: this.tex.parquet, side: THREE.DoubleSide }));
    M.floorSafe = withReveal(new THREE.MeshLambertMaterial({ map: this.tex.parquet, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false }));
    M.ceiling = withReveal(new THREE.MeshBasicMaterial({ map: this.tex.fresco, side: THREE.DoubleSide, color: 0xe8e0d0 }));
    M.gold = withReveal(new THREE.MeshStandardMaterial({ color: 0xe8b84a, metalness: 1, roughness: 0.25, envMap: this.env, envMapIntensity: 1.2 }));
    M.marble = withReveal(new THREE.MeshStandardMaterial({ color: 0x6b2f2a, roughness: 0.2, metalness: 0, envMap: this.env, envMapIntensity: 0.6 }));
    M.velvet = withReveal(new THREE.MeshLambertMaterial({ color: 0x8e1420, emissive: 0x1a0204, side: THREE.DoubleSide }));
    M.mirror = withReveal(new THREE.MeshStandardMaterial({ color: 0xe6ecf5, metalness: 1, roughness: 0.04, envMap: this.env }));
    M.crystal = withReveal(new THREE.MeshStandardMaterial({ color: 0xf2f8ff, emissive: 0x334455, metalness: 0.2, roughness: 0, envMap: this.env, envMapIntensity: 2, transparent: true, opacity: 0.85 }));
    M.candle = withReveal(new THREE.MeshLambertMaterial({ color: 0xfff6e6, emissive: 0x332a1a }));
    M.flame = withReveal(new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    M.glow = withReveal(new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.M = M;

    this.geo = {
      flame: new THREE.ConeGeometry(0.011, 0.04, 8).translate(0, 0.02, 0),
      glow: new THREE.SphereGeometry(0.04, 10, 8),
      candle: new THREE.CylinderGeometry(0.011, 0.011, 0.11, 10).translate(0, 0.055, 0),
      cup: new THREE.CylinderGeometry(0.024, 0.012, 0.025, 12),
      crystal: new THREE.OctahedronGeometry(0.018, 0).scale(0.8, 1.9, 0.8),
    };
  }

  // ---------- 建造 ----------
  clear() {
    for (const c of this.colliders) c.geometry.disposeBoundsTree?.();
    this.group.traverse((o) => { if (o.geometry && !Object.values(this.geo).includes(o.geometry)) o.geometry.dispose(); });
    this.group.clear();
    this.colliders = [];
    this.flames = [];
    this.lights = [];
    this.chandeliers = [];
    this.mirrors = [];
    this.flameMesh = null;
    this.glowMesh = null;
  }

  build(surfaces, inside, hasGlobalMesh) {
    this.clear();
    const walls = surfaces.filter((s) => s.label === 'wall');
    const floors = surfaces.filter((s) => s.label === 'floor');
    const ceilings = surfaces.filter((s) => s.label === 'ceiling');
    const openings = surfaces.filter((s) => s.label === 'window' || s.label === 'door' || s.label === 'door frame' || s.label === 'window frame');
    const arts = surfaces.filter((s) => s.label === 'wall art');

    const floorY = floors.length ? Math.min(...floors.map((f) => f.points[0].y)) : 0;

    for (const w of walls) this._buildWall(w, inside, openings, arts);
    for (const f of floors) this._buildFlat(f, 'floor', hasGlobalMesh);
    for (const c of ceilings) this._buildFlat(c, 'ceiling');
    for (const o of openings) this._buildOpening(o, inside, floorY);
    arts.forEach((a, i) => this._buildPainting(a, inside, i));
    if (ceilings.length) this._buildChandeliers(ceilings[0], floorY);

    for (const c of this.colliders) { c.geometry.computeBoundsTree(); c.updateMatrixWorld(true); c.userData.label = 'palace'; }
    this._optimize();
    this.needsCapture = true;
    return { walls: walls.length, floors: floors.length, ceilings: ceilings.length };
  }

  _buildWall(wall, inside, openings, arts) {
    const f = verticalFrame(wall.points, wall.normal, inside);
    const W = f.width, H = f.height;
    if (W < 0.3 || H < 1) return;

    // 這面牆上的門窗（挖洞，保留真實門窗可見）
    const holes = [];
    for (const o of openings) {
      const pts = o.points.map((p) => toLocal(f, p));
      const zAvg = pts.reduce((a, p) => a + p.z, 0) / pts.length;
      if (Math.abs(zAvg) > 0.25) continue;
      if (Math.abs(o.normal.clone().setY(0).normalize().dot(f.n)) < 0.8) continue;
      let x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
      let y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
      x0 = Math.max(0.02, x0); x1 = Math.min(W - 0.02, x1);
      y0 = Math.max(0, y0); y1 = Math.min(H - 0.02, y1);
      if (x1 - x0 < 0.1 || y1 - y0 < 0.1) continue;
      holes.push({ x0, x1, y0, y1, door: o.label.startsWith('door') || y0 < 0.08 });
    }
    holes.sort((a, b) => a.x0 - b.x0);

    // 外框：碰到地面的門做成缺口，其他做成洞
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    let cursor = 0;
    for (const h of holes.filter((h) => h.door)) {
      if (h.x0 <= cursor) continue;
      shape.lineTo(h.x0, 0); shape.lineTo(h.x0, h.y1); shape.lineTo(h.x1, h.y1); shape.lineTo(h.x1, 0);
      cursor = h.x1;
    }
    shape.lineTo(W, 0); shape.lineTo(W, H); shape.lineTo(0, H); shape.lineTo(0, 0);
    for (const h of holes.filter((h) => !h.door)) {
      const p = new THREE.Path();
      p.moveTo(h.x0, h.y0); p.lineTo(h.x1, h.y0); p.lineTo(h.x1, h.y1); p.lineTo(h.x0, h.y1); p.lineTo(h.x0, h.y0);
      shape.holes.push(p);
    }
    const bays = Math.max(1, Math.round(W / 1.2));
    const bayW = W / bays;
    const geo = new THREE.ShapeGeometry(shape);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / bayW, pos.getY(i) / H);
    const local = new THREE.Matrix4().makeTranslation(0, 0, WALL_OFFSET);
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(f.matrix, local));
    const mesh = new THREE.Mesh(geo, this.M.wall);
    this.group.add(mesh);
    this.colliders.push(mesh);

    // 裝飾放在牆的局部座標系
    const deco = new THREE.Group();
    deco.matrixAutoUpdate = false;
    deco.matrix.copy(f.matrix).multiply(local);
    this.group.add(deco);

    const blocked = (x, margin) => holes.some((h) => x > h.x0 - margin && x < h.x1 + margin)
      || arts.some((a) => {
        const pts = a.points.map((p) => toLocal(f, p));
        if (Math.abs(pts[0].z) > 0.3) return false;
        const ax0 = Math.min(...pts.map((p) => p.x)), ax1 = Math.max(...pts.map((p) => p.x));
        return x > ax0 - margin && x < ax1 + margin;
      });

    // 頂部金色線腳 crown molding
    const crown = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, 0.05), this.M.gold);
    crown.position.set(W / 2, H - 0.06, 0.025);
    const crown2 = new THREE.Mesh(new THREE.BoxGeometry(W, 0.035, 0.08), this.M.gold);
    crown2.position.set(W / 2, H - 0.15, 0.04);
    deco.add(crown, crown2);

    // 大理石踢腳板（門的位置跳過）
    let start = 0;
    const segs = [];
    for (const h of holes.filter((h) => h.door)) { segs.push([start, h.x0]); start = h.x1; }
    segs.push([start, W]);
    for (const [a, b] of segs) {
      if (b - a < 0.05) continue;
      const base = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.16, 0.03), this.M.marble);
      base.position.set((a + b) / 2, 0.08, 0.015);
      deco.add(base);
    }

    // 拱形鏡子與燭台壁燈，交錯排列
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5) * bayW;
      if (i % 2 === 1 && H >= 2.2 && bayW > 0.8 && !blocked(x, 0.45)) {
        this._mirror(deco, x, Math.min(0.75 * bayW, 0.85), 0.95, Math.min(H - 0.35, 2.55));
      } else if (!blocked(x, 0.2)) {
        this._sconce(deco, x, Math.min(1.75, H - 0.5));
      }
    }
  }

  _mirror(parent, x, w, y0, y1) {
    const h = y1 - y0;
    if (h < w * 0.8) return;
    const glass = new THREE.Mesh(new THREE.ShapeGeometry(archShape(w, h)), this.M.mirror);
    glass.position.set(x - w / 2, y0, 0.012);
    parent.add(glass);
    this.mirrors.push(glass);
    // 金框：外拱減掉內拱再擠出厚度
    const outer = archShape(w + 0.12, h + 0.06);
    outer.holes.push(archShape(w + 0.12, h + 0.06, 0.06));
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.035, bevelEnabled: false, curveSegments: 24 }), this.M.gold);
    frame.position.set(x - w / 2 - 0.06, y0 - 0.06, 0.0);
    parent.add(frame);
    // 鏡子上方的小冠飾
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.M.gold);
    crest.position.set(x, y1 + 0.03, 0.02);
    crest.scale.set(1.6, 1.2, 0.5);
    parent.add(crest);
  }

  // 兩點之間的金色細桿
  _rod(parent, a, b, r) {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), this.M.gold);
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, new THREE.Vector3().subVectors(b, a).normalize());
    parent.add(m);
  }

  _candle(parent, x, y, z) {
    const cup = new THREE.Mesh(this.geo.cup, this.M.gold);
    cup.position.set(x, y, z);
    const candle = new THREE.Mesh(this.geo.candle, this.M.candle);
    candle.position.set(x, y + 0.01, z);
    const flame = new THREE.Mesh(this.geo.flame, this.M.flame);
    flame.position.set(x, y + 0.125, z);
    const glow = new THREE.Mesh(this.geo.glow, this.M.glow);
    glow.position.set(x, y + 0.14, z);
    parent.add(cup, candle, flame, glow);
  }

  _sconce(parent, x, y) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 16), this.M.gold);
    plate.rotation.x = Math.PI / 2;
    plate.scale.set(1, 1, 2.2);
    plate.position.set(x, y, 0.008);
    parent.add(plate);
    for (const s of [-1, 1]) {
      this._rod(parent, new THREE.Vector3(x, y - 0.02, 0.012), new THREE.Vector3(x + s * 0.06, y - 0.06, 0.05), 0.007);
      this._rod(parent, new THREE.Vector3(x + s * 0.06, y - 0.06, 0.05), new THREE.Vector3(x + s * 0.12, y - 0.02, 0.07), 0.007);
      this._candle(parent, x + s * 0.12, y - 0.02, 0.07);
    }
  }

  _buildFlat(surface, kind, hasGlobalMesh = true) {
    const pts = surface.points;
    if (pts.length < 3) return;
    const y = pts.reduce((a, p) => a + p.y, 0) / pts.length + (kind === 'floor' ? FLOOR_OFFSET : -WALL_OFFSET);
    const contour = pts.map((p) => new THREE.Vector2(p.x, p.z));
    if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const minX = Math.min(...contour.map((p) => p.x)), maxX = Math.max(...contour.map((p) => p.x));
    const minZ = Math.min(...contour.map((p) => p.y)), maxZ = Math.max(...contour.map((p) => p.y));
    const pos = [], uv = [];
    for (const p of contour) {
      pos.push(p.x, y, p.y);
      if (kind === 'floor') uv.push(p.x, p.y); // 1 公尺一格拼花
      else uv.push((p.x - minX) / (maxX - minX || 1), (p.y - minZ) / (maxZ - minZ || 1));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(tris.flat());
    geo.computeVertexNormals();
    // 沒有整個房間網格時，地上的雜物無法「穿出」虛擬地板，所以改用半透明地板以策安全
    const mat = kind === 'ceiling' ? this.M.ceiling : (hasGlobalMesh ? this.M.floor : this.M.floorSafe);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = kind === 'floor' && !hasGlobalMesh ? 1 : 0;
    this.group.add(mesh);
    this.colliders.push(mesh);
    if (kind === 'ceiling') this.ceilingInfo = { y: y + WALL_OFFSET, minX, maxX, minZ, maxZ, contour };
  }

  _buildOpening(o, inside, floorY) {
    const f = verticalFrame(o.points, o.normal, inside);
    const W = f.width, H = f.height;
    if (W < 0.2 || H < 0.2) return;
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    g.matrix.copy(f.matrix).multiply(new THREE.Matrix4().makeTranslation(0, 0, WALL_OFFSET));
    this.group.add(g);
    const b = 0.07;
    const bar = (w, h, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.045), this.M.gold); m.position.set(x, y, 0.02); g.add(m); };
    const isDoor = o.label.startsWith('door') || f.origin.y - floorY < 0.1;
    bar(W + 2 * b, b, W / 2, H + b / 2);
    if (!isDoor) bar(W + 2 * b, b, W / 2, -b / 2);
    bar(b, H + (isDoor ? b : 2 * b), -b / 2, isDoor ? (H + b) / 2 : H / 2);
    bar(b, H + (isDoor ? b : 2 * b), W + b / 2, isDoor ? (H + b) / 2 : H / 2);
    // 門楣 cornice
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 0.35, 0.06, 0.09), this.M.gold);
    cornice.position.set(W / 2, H + b + 0.05, 0.04);
    g.add(cornice);
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.M.gold);
    crest.position.set(W / 2, H + b + 0.08, 0.03);
    crest.scale.set(1.8, 1.1, 0.4);
    g.add(crest);

    if (!isDoor) {
      // 紅絲絨窗簾 + 上方帷幔
      const top = H + 0.3;
      const bottomY = -(f.origin.y - floorY) + 0.02;
      const ch = top - bottomY;
      for (const s of [-1, 1]) {
        const cw = 0.45;
        const geo = new THREE.PlaneGeometry(cw, ch, 16, 1);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 + Math.sin((p.getX(i) / cw) * Math.PI * 7) * 0.025);
        geo.computeVertexNormals();
        const curtain = new THREE.Mesh(geo, this.M.velvet);
        curtain.position.set(s < 0 ? -0.12 : W + 0.12, bottomY + ch / 2, 0.02);
        g.add(curtain);
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 16), this.M.gold);
        tie.position.set(curtain.position.x, Math.max(bottomY + 0.9, 0.2), 0.09);
        tie.scale.set(1.6, 0.5, 1);
        g.add(tie);
      }
      const valance = new THREE.Mesh(new THREE.BoxGeometry(W + 1.1, 0.26, 0.1), this.M.velvet);
      valance.position.set(W / 2, top - 0.05, 0.07);
      g.add(valance);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(W + 1.1, 0.03, 0.11), this.M.gold);
      fringe.position.set(W / 2, top - 0.19, 0.07);
      g.add(fringe);
    }
  }

  _buildPainting(a, inside, i) {
    const f = verticalFrame(a.points, a.normal, inside);
    const W = Math.max(0.3, f.width), H = Math.max(0.3, f.height);
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    g.matrix.copy(f.matrix).multiply(new THREE.Matrix4().makeTranslation(0, 0, WALL_OFFSET + 0.01));
    this.group.add(g);
    const canvasMat = withReveal(new THREE.MeshLambertMaterial({ map: paintingTexture(i + 3) }));
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(W, H), canvasMat);
    pic.position.set(W / 2, H / 2, 0.01);
    g.add(pic);
    const b = 0.08;
    const bar = (w, h, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), this.M.gold); m.position.set(x, y, 0.02); g.add(m); };
    bar(W + 2 * b, b, W / 2, H + b / 2); bar(W + 2 * b, b, W / 2, -b / 2);
    bar(b, H, -b / 2, H / 2); bar(b, H, W + b / 2, H / 2);
  }

  _buildChandeliers(ceiling, floorY) {
    const info = this.ceilingInfo;
    if (!info) return;
    const clearance = info.y - floorY;
    const scale = THREE.MathUtils.clamp((clearance - 2.15) / 0.85, 0.45, 1);
    const w = info.maxX - info.minX, d = info.maxZ - info.minZ;
    const area = w * d;
    const count = THREE.MathUtils.clamp(Math.round(area / 14), 1, 3);
    const along = w > d ? 'x' : 'z';
    const inside = (x, z) => {
      let c = false;
      const poly = info.contour;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > z) !== (b.y > z) && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    for (let k = 0; k < count; k++) {
      const f = (k + 0.5) / count;
      const x = along === 'x' ? info.minX + w * f : (info.minX + info.maxX) / 2;
      const z = along === 'z' ? info.minZ + d * f : (info.minZ + info.maxZ) / 2;
      if (!inside(x, z)) continue;
      const ch = this._chandelier(scale);
      ch.position.set(x, info.y, z);
      this.group.add(ch);
      this.chandeliers.push(ch);
    }
  }

  _chandelier(scale) {
    const root = new THREE.Group();
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    root.add(g);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6), this.M.gold);
    chain.position.y = -0.15;
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.05, 16), this.M.gold);
    canopy.position.y = -0.025;
    g.add(chain, canopy);
    // 車床旋轉體做成的花瓶型中柱
    const profile = [[0.0, 0], [0.04, -0.02], [0.03, -0.08], [0.07, -0.16], [0.09, -0.22], [0.05, -0.28], [0.025, -0.33], [0.06, -0.4], [0.02, -0.46], [0.0, -0.5]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 20), this.M.gold);
    body.position.y = -0.3;
    g.add(body);
    const tiers = [{ r: 0.42, y: -0.62, n: 8 }, { r: 0.26, y: -0.45, n: 6 }];
    const crystals = [];
    for (const t of tiers) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(t.r, 0.012, 8, 40), this.M.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = t.y;
      g.add(ring);
      for (let i = 0; i < t.n; i++) {
        const a = (i / t.n) * Math.PI * 2;
        const x = Math.cos(a) * t.r, z = Math.sin(a) * t.r;
        this._rod(g, new THREE.Vector3(x * 0.15, t.y + 0.08, z * 0.15), new THREE.Vector3(x, t.y + 0.005, z), 0.007);
        this._candle(g, x, t.y + 0.01, z);
        // 垂墜水晶串
        for (let k = 0; k < 3; k++) crystals.push([x * 0.97, t.y - 0.04 - k * 0.045, z * 0.97]);
        const mid = a + Math.PI / t.n;
        for (let k = 0; k < 5; k++) {
          const sag = Math.sin((k / 4) * Math.PI) * 0.07;
          const aa = a + (mid - a) * 2 * (k / 4);
          crystals.push([Math.cos(aa) * t.r * 1.02, t.y - 0.03 - sag, Math.sin(aa) * t.r * 1.02]);
        }
      }
    }
    for (let k = 0; k < 6; k++) crystals.push([0, -0.82 - k * 0.04, 0]);
    const inst = new THREE.InstancedMesh(this.geo.crystal, this.M.crystal, crystals.length);
    const m = new THREE.Matrix4();
    crystals.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); inst.setMatrixAt(i, m); });
    g.add(inst);
    const light = new THREE.PointLight(0xffc77a, 5 * scale, 0, 2);
    light.position.y = -0.55 * scale;
    root.add(light);
    this.lights.push(light);
    return root;
  }

  // 效能優化：把數百個靜態小物件依材質合併成少數幾個網格，燭火改用 InstancedMesh，
  // 讓 Quest 的繪製呼叫 (draw call) 從幾百次降到幾十次
  _optimize() {
    this.group.updateMatrixWorld(true);
    const buckets = new Map();
    const remove = [];
    const flameMats = [], glowMats = [];
    const shared = new Set(Object.values(this.geo));
    this.group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || this.colliders.includes(o) || o.material === this.M.mirror) return;
      remove.push(o);
      if (o.material === this.M.flame) { flameMats.push(o.matrixWorld.clone()); return; }
      if (o.material === this.M.glow) { glowMats.push(o.matrixWorld.clone()); return; }
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.clearGroups();
      g.applyMatrix4(o.matrixWorld);
      if (!buckets.has(o.material)) buckets.set(o.material, []);
      buckets.get(o.material).push(g);
    });
    for (const o of remove) {
      o.removeFromParent();
      if (!shared.has(o.geometry)) o.geometry.dispose();
    }
    for (const [mat, list] of buckets) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      this.group.add(mesh);
    }
    const inst = (geo, mat, mats) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
      m.count = mats.length;
      mats.forEach((x, i) => m.setMatrixAt(i, x));
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    this.flameMesh = inst(this.geo.flame, this.M.flame, flameMats);
    this.glowMesh = inst(this.geo.glow, this.M.glow, glowMats);
    this.flames = flameMats.map((m, i) => ({ base: m, glowBase: glowMats[i], phase: Math.random() * 100 }));
  }

  // ---------- 顯示 / 隱藏 ----------
  show(center) {
    if (!this.group.children.length) return;
    this.visible = true;
    this.group.visible = true;
    reveal.center.value.copy(center);
    reveal.radius.value = Math.min(reveal.radius.value, 0.01);
    this.revealSpeed = 5;
  }

  hide(center) {
    this.visible = false;
    if (center) reveal.center.value.copy(center);
    reveal.radius.value = Math.min(reveal.radius.value, 14);
    this.revealSpeed = -8;
  }

  get activeColliders() { return this.visible ? this.colliders : []; }

  // 用 CubeCamera 拍一次皇宮全景，讓鏡子反射出水晶燈與金飾
  _captureMirrors() {
    if (!this.mirrors.length || !this.chandeliers.length) return;
    if (!this.cubeRT) {
      this.cubeRT = new THREE.WebGLCubeRenderTarget(256);
      this.cubeCam = new THREE.CubeCamera(0.05, 40, this.cubeRT);
      this.scene.add(this.cubeCam);
    }
    const c = this.chandeliers[0].position;
    this.cubeCam.position.set(c.x, Math.max(1.4, c.y - 1.2), c.z);
    const r = this.renderer;
    const oldColor = r.getClearColor(new THREE.Color());
    const oldAlpha = r.getClearAlpha();
    const oldRadius = reveal.radius.value;
    reveal.radius.value = 1e4;
    for (const m of this.mirrors) m.visible = false;
    // 只拍皇宮本身：暫時隱藏房間遮擋網格、敵人、特效等其他物件
    const hidden = [];
    for (const o of this.scene.children) {
      if (o === this.group || o === this.cubeCam || o.isLight || !o.visible) continue;
      o.visible = false;
      hidden.push(o);
    }
    r.setClearColor(0x3a2614, 1);
    this.cubeCam.update(r, this.scene);
    r.setClearColor(oldColor, oldAlpha);
    for (const o of hidden) o.visible = true;
    for (const m of this.mirrors) m.visible = true;
    reveal.radius.value = oldRadius;
    this.M.mirror.envMap = this.cubeRT.texture;
    this.M.mirror.needsUpdate = true;
  }

  update(dt) {
    this.time += dt;
    if (this.revealSpeed !== 0) {
      reveal.radius.value += this.revealSpeed * dt * (0.4 + reveal.radius.value * 0.25);
      if (this.revealSpeed > 0 && reveal.radius.value > 30) { reveal.radius.value = 1e4; this.revealSpeed = 0; }
      if (this.revealSpeed < 0 && reveal.radius.value <= 0) { reveal.radius.value = 0; this.revealSpeed = 0; this.group.visible = false; }
    }
    if (!this.group.visible) return;
    if (this.needsCapture && this.visible && this.revealSpeed === 0) {
      this.needsCapture = false;
      this._captureMirrors();
    }
    // 燭光閃爍、吊燈輕微擺動
    if (this.flameMesh && this.flames.length) {
      const m = _flicker;
      this.flames.forEach((f, i) => {
        const k = 0.85 + Math.sin(this.time * 17 + f.phase) * 0.08 + Math.sin(this.time * 31 + f.phase * 2) * 0.06;
        m.makeScale(1, k, 1);
        this.flameMesh.setMatrixAt(i, _flicker2.multiplyMatrices(f.base, m));
        if (f.glowBase) {
          m.makeScale(0.9 + (k - 0.85) * 1.5, 0.9 + (k - 0.85) * 1.5, 0.9 + (k - 0.85) * 1.5);
          this.glowMesh.setMatrixAt(i, _flicker2.multiplyMatrices(f.glowBase, m));
        }
      });
      this.flameMesh.instanceMatrix.needsUpdate = true;
      this.glowMesh.instanceMatrix.needsUpdate = true;
    }
    for (const l of this.lights) {
      if (l.userData.base === undefined) l.userData.base = l.intensity;
      l.intensity = l.userData.base * (0.93 + Math.sin(this.time * 13) * 0.04 + Math.random() * 0.03);
    }
  }
}

export { WALL_OFFSET };
