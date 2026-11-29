// 視覺特效 Visual effects：火花粒子、牆面焦痕、衝擊波、得分字、受傷閃紅。
import * as THREE from 'three';

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function scorchTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(10,6,4,0.95)');
  grd.addColorStop(0.35, 'rgba(25,12,6,0.85)');
  grd.addColorStop(0.6, 'rgba(255,120,30,0.55)');
  grd.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = grd;
  g.beginPath();
  // 不規則的破洞形狀
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 46 + Math.sin(i * 2.7) * 10 + Math.cos(i * 1.3) * 6;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function textTexture(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 72px "Noto Sans TC", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.strokeText(text, 128, 64);
  g.fillStyle = color;
  g.fillText(text, 128, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Effects {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    // ---- 粒子 ----
    const N = 700;
    this.N = N;
    this.pos = new Float32Array(N * 3).fill(9999);
    this.col = new Float32Array(N * 3);
    this.base = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.life = new Float32Array(N);
    this.maxLife = new Float32Array(N).fill(1);
    this.grav = new Float32Array(N);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.04, map: dotTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    scene.add(this.points);

    // ---- 牆面焦痕 decals ----
    this.decals = [];
    this.decalCursor = 0;
    const scorch = scorchTexture();
    const dgeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 50; i++) {
      const m = new THREE.Mesh(dgeo, new THREE.MeshBasicMaterial({
        map: scorch, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }));
      m.visible = false;
      m.renderOrder = 2;
      m.userData.life = 0;
      scene.add(m);
      this.decals.push(m);
    }

    // ---- 衝擊波 rings ----
    this.rings = [];
    const rgeo = new THREE.RingGeometry(0.8, 1, 40);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(rgeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }));
      m.visible = false;
      m.userData.life = 0;
      scene.add(m);
      this.rings.push(m);
    }

    // ---- 得分字 ----
    this.textCache = new Map();
    this.popups = [];

    // ---- 受傷閃紅 ----
    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff1030, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false }),
    );
    this.flash.renderOrder = 100;
    this.flash.visible = false;
    camera.add(this.flash);
  }

  burst(position, color, count = 20, speed = 2, life = 0.6, gravity = 2) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.N;
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.3 + Math.random() * 0.7);
      this.pos[i * 3] = position.x; this.pos[i * 3 + 1] = position.y; this.pos[i * 3 + 2] = position.z;
      this.vel[i * 3] = r * Math.cos(th) * s; this.vel[i * 3 + 1] = u * s; this.vel[i * 3 + 2] = r * Math.sin(th) * s;
      const j = 0.75 + Math.random() * 0.5;
      this.base[i * 3] = c.r * j; this.base[i * 3 + 1] = c.g * j; this.base[i * 3 + 2] = c.b * j;
      this.maxLife[i] = this.life[i] = life * (0.5 + Math.random() * 0.5);
      this.grav[i] = gravity;
    }
  }

  // 沿著表面法線噴出的火花
  sparks(position, normal, color, count = 12) {
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.N;
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.4).add(normal).normalize();
      const s = 1 + Math.random() * 2.5;
      this.pos[i * 3] = position.x; this.pos[i * 3 + 1] = position.y; this.pos[i * 3 + 2] = position.z;
      this.vel[i * 3] = d.x * s; this.vel[i * 3 + 1] = d.y * s; this.vel[i * 3 + 2] = d.z * s;
      this.base[i * 3] = c.r; this.base[i * 3 + 1] = c.g; this.base[i * 3 + 2] = c.b;
      this.maxLife[i] = this.life[i] = 0.25 + Math.random() * 0.3;
      this.grav[i] = 6;
    }
  }

  decal(point, normal, size = 0.09) {
    const m = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    m.position.copy(point).addScaledVector(normal, 0.004);
    m.lookAt(point.clone().add(normal));
    m.rotateZ(Math.random() * Math.PI * 2);
    m.scale.setScalar(size * (0.8 + Math.random() * 0.4));
    m.userData.life = 12;
    m.material.opacity = 1;
    m.visible = true;
  }

  ring(position, color, size = 0.5) {
    const m = this.rings.find((r) => !r.visible) || this.rings[0];
    m.position.copy(position);
    m.material.color.set(color);
    m.userData.life = 0.45;
    m.userData.size = size;
    m.visible = true;
  }

  popup(position, text, color = '#ffe14a') {
    const key = text + color;
    let tex = this.textCache.get(key);
    if (!tex) { tex = textTexture(text, color); this.textCache.set(key, tex); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    s.renderOrder = 50;
    s.scale.set(0.3, 0.15, 1);
    s.position.copy(position);
    s.userData.life = 1;
    this.scene.add(s);
    this.popups.push(s);
  }

  hurt() {
    this.flash.visible = true;
    this.flash.material.opacity = 0.55;
  }

  clearDecals() { for (const d of this.decals) d.visible = false; }

  update(dt) {
    const N = this.N;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.pos[i3 + 1] = 9999;
        this.col[i3] = this.col[i3 + 1] = this.col[i3 + 2] = 0;
        continue;
      }
      this.vel[i3 + 1] -= this.grav[i] * dt;
      const drag = 1 - 1.8 * dt;
      this.vel[i3] *= drag; this.vel[i3 + 1] *= drag; this.vel[i3 + 2] *= drag;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.col[i3] = this.base[i3] * f; this.col[i3 + 1] = this.base[i3 + 1] * f; this.col[i3 + 2] = this.base[i3 + 2] * f;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;

    for (const d of this.decals) {
      if (!d.visible) continue;
      d.userData.life -= dt;
      if (d.userData.life < 2) d.material.opacity = Math.max(0, d.userData.life / 2);
      if (d.userData.life <= 0) d.visible = false;
    }

    const camPos = this.camera.getWorldPosition(new THREE.Vector3());
    for (const r of this.rings) {
      if (!r.visible) continue;
      r.userData.life -= dt;
      const f = 1 - r.userData.life / 0.45;
      r.scale.setScalar(0.05 + f * r.userData.size);
      r.material.opacity = (1 - f) * 0.9;
      r.lookAt(camPos);
      if (r.userData.life <= 0) r.visible = false;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const s = this.popups[i];
      s.userData.life -= dt;
      s.position.y += dt * 0.35;
      s.material.opacity = Math.min(1, s.userData.life * 2);
      if (s.userData.life <= 0) {
        this.scene.remove(s);
        s.material.dispose();
        this.popups.splice(i, 1);
      }
    }

    if (this.flash.visible) {
      this.flash.material.opacity -= dt * 1.2;
      if (this.flash.material.opacity <= 0) this.flash.visible = false;
    }
  }
}
