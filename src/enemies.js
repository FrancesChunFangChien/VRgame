// 敵人 Enemies：從真實牆面/天花板上打開的「裂隙傳送門」鑽出來。
// 三種原創外星生物：漂浮怪 Drifter、砲手 Gunner、俯衝怪 Diver。
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

const TYPES = {
  drifter: { hp: 1, radius: 0.15, score: 100, color: 0x3fffc0, speed: 0.45 },
  gunner: { hp: 3, radius: 0.17, score: 300, color: 0xff9a2e, speed: 0.6 },
  diver: { hp: 2, radius: 0.13, score: 200, color: 0xff3b5c, speed: 1.7 },
};

// ---------- 傳送門 ----------
const portalVert = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const portalFrag = /* glsl */`
varying vec2 vUv;
uniform float uTime; uniform float uOpen; uniform vec3 uColor;
void main(){
  vec2 p = vUv*2.0-1.0; float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);
  float s = sin(a*5.0 + r*14.0 - uTime*7.0)*0.5+0.5;
  float core = 1.0 - r;
  vec3 col = vec3(0.01,0.0,0.04) + uColor * s * core * 0.8;
  float rim = smoothstep(0.7, 1.0, r);
  col += uColor * rim * 1.4;
  float stars = step(0.985, fract(sin(dot(floor(p*40.0), vec2(12.9898,78.233)))*43758.5453));
  col += vec3(stars) * (1.0 - rim) * 0.8;
  gl_FragColor = vec4(col, uOpen * (0.9 + 0.1*rim));
}`;

class Portal {
  constructor(color) {
    this.group = new THREE.Group();
    this.mat = new THREE.ShaderMaterial({
      vertexShader: portalVert, fragmentShader: portalFrag, transparent: true, depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    });
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.3, 40), this.mat);
    this.disc.renderOrder = 3;
    this.group.add(this.disc);
    this.ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 48), this.ringMat);
    this.ring.renderOrder = 4;
    this.group.add(this.ring);
    this.t = 0;
    this.life = 3.2;
    this.done = false;
  }
  place(point, normal) {
    this.group.position.copy(point).addScaledVector(normal, 0.02);
    this.group.quaternion.setFromUnitVectors(Z, normal);
    this.normal = normal.clone();
  }
  update(dt) {
    this.t += dt;
    const open = this.t < 0.5 ? this.t / 0.5 : (this.t > this.life - 0.5 ? Math.max(0, (this.life - this.t) / 0.5) : 1);
    const s = THREE.MathUtils.smoothstep(open, 0, 1);
    this.group.scale.setScalar(0.05 + s * 0.95);
    this.mat.uniforms.uOpen.value = s;
    this.mat.uniforms.uTime.value = this.t;
    this.ringMat.opacity = s;
    this.ring.rotation.z += dt * 2;
    if (this.t >= this.life) this.done = true;
  }
}

// ---------- 模型 ----------
function eye(size) {
  const g = new THREE.Group();
  const white = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 10), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 }));
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(size * 0.55, 12, 8), new THREE.MeshBasicMaterial({ color: 0x111111 }));
  pupil.position.z = size * 0.62;
  g.add(white, pupil);
  return g;
}

function buildModel(type) {
  const cfg = TYPES[type];
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: cfg.color, emissive: new THREE.Color(cfg.color).multiplyScalar(0.35) });
  const parts = { bodyMat };
  if (type === 'drifter') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), bodyMat);
    body.scale.set(1, 0.9, 1);
    g.add(body);
    const e1 = eye(0.042); e1.position.set(-0.045, 0.03, 0.1);
    const e2 = eye(0.042); e2.position.set(0.045, 0.03, 0.1);
    g.add(e1, e2);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xfff27a });
    for (const sx of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.09, 6), bodyMat);
      ant.position.set(sx * 0.05, 0.15, 0);
      ant.rotation.z = -sx * 0.35;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), tipMat);
      tip.position.set(sx * 0.068, 0.195, 0);
      g.add(ant, tip);
    }
    // 小觸手
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.08, 6), bodyMat);
      t.position.set(Math.cos(a) * 0.07, -0.13, Math.sin(a) * 0.07);
      t.rotation.x = Math.PI;
      g.add(t);
    }
  } else if (type === 'gunner') {
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.06, 24), bodyMat);
    g.add(saucer);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0x9fe8ff, emissive: 0x204050, transparent: true, opacity: 0.85 }));
    dome.position.y = 0.03;
    g.add(dome);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    const bigEye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), eyeMat);
    bigEye.position.set(0, 0.06, 0.04);
    g.add(bigEye);
    parts.eye = bigEye;
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff0a0 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), lightMat);
      l.position.set(Math.cos(a) * 0.16, -0.01, Math.sin(a) * 0.16);
      g.add(l);
    }
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.08, 8), new THREE.MeshLambertMaterial({ color: 0x333333 }));
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0, -0.04, 0.12);
    g.add(cannon);
  } else {
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), bodyMat);
    g.add(core);
    parts.core = core;
    const spikeMat = new THREE.MeshLambertMaterial({ color: 0x5a0a1a, emissive: 0x300008 });
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const p = ico.attributes.position;
    const seen = new Set();
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize();
      const k = v.toArray().map((x) => x.toFixed(2)).join();
      if (seen.has(k)) continue;
      seen.add(k);
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.08, 6), spikeMat);
      s.position.copy(v).multiplyScalar(0.1);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      g.add(s);
    }
    const e = eye(0.035); e.position.set(0, 0, 0.08);
    g.add(e);
  }
  return { group: g, parts };
}

// ---------- 敵人 ----------
class Enemy {
  constructor(type, portal) {
    const cfg = TYPES[type];
    this.type = type;
    this.cfg = cfg;
    this.hp = cfg.hp;
    this.radius = cfg.radius;
    const { group, parts } = buildModel(type);
    this.object = group;
    this.parts = parts;
    this.vel = new THREE.Vector3();
    this.state = 'emerging';
    this.t = 0;
    this.portal = portal;
    this.start = portal.group.position.clone().addScaledVector(portal.normal, -0.35);
    this.exit = portal.group.position.clone().addScaledVector(portal.normal, 0.45);
    this.object.position.copy(this.start);
    this.hitFlash = 0;
    this.fireTimer = 2 + Math.random() * 2;
    this.charge = 0;
    this.phase = Math.random() * 10;
    this.orbitDir = Math.random() < 0.5 ? 1 : -1;
    this.diveTimer = 1.2 + Math.random() * 1.2;
    this.wanderGoal = null;
    this.dead = false;
  }
}

export class Enemies {
  constructor(scene, room, fx, sfx) {
    this.scene = scene;
    this.room = room;
    this.fx = fx;
    this.sfx = sfx;
    this.list = [];
    this.portals = [];
    this.orbs = [];
    this.orbGeo = new THREE.SphereGeometry(0.055, 14, 10);
    this.orbMat = new THREE.MeshBasicMaterial({ color: 0xff40ff });
    this.orbGlowMat = new THREE.MeshBasicMaterial({ color: 0xff40ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  }

  spawn(type, head) {
    const surf = this.room.findSpawnSurface(head);
    const portal = new Portal(TYPES[type].color);
    portal.place(surf.point, surf.normal);
    this.scene.add(portal.group);
    this.portals.push(portal);
    const e = new Enemy(type, portal);
    e.object.visible = false;
    this.scene.add(e.object);
    this.list.push(e);
    this.sfx.play('portal', surf.point, 1.2);
    return e;
  }

  get aliveCount() { return this.list.filter((e) => !e.dead).length; }

  damage(e, amount, dir) {
    if (e.dead) return false;
    e.hp -= amount;
    e.hitFlash = 0.12;
    if (dir) e.vel.addScaledVector(dir, 0.8);
    if (e.hp <= 0) {
      e.dead = true;
      const p = e.object.position;
      this.fx.burst(p, e.cfg.color, 45, 2.8, 0.9, 1.5);
      this.fx.burst(p, 0xffffff, 15, 1.5, 0.4, 0);
      this.fx.ring(p, e.cfg.color, 0.7);
      this.sfx.play(e.type === 'drifter' ? 'pop' : 'boom', p, 1.4);
      this.scene.remove(e.object);
      return true;
    }
    this.fx.burst(e.object.position, 0xffffff, 8, 1.2, 0.3, 0);
    return false;
  }

  clear() {
    for (const e of this.list) this.scene.remove(e.object);
    for (const p of this.portals) this.scene.remove(p.group);
    for (const o of this.orbs) this.scene.remove(o);
    this.list = []; this.portals = []; this.orbs = [];
  }

  explodeAll() {
    for (const e of this.list) if (!e.dead) { e.hp = 1; this.damage(e, 1); }
    for (const o of this.orbs) { this.fx.burst(o.position, 0xff40ff, 10, 1, 0.4, 0); this.scene.remove(o); }
    this.orbs = [];
  }

  _fireOrb(e, head) {
    const o = new THREE.Mesh(this.orbGeo, this.orbMat);
    const glow = new THREE.Mesh(this.orbGeo, this.orbGlowMat);
    glow.scale.setScalar(1.8);
    o.add(glow);
    o.position.copy(e.object.position);
    o.userData.vel = _v.subVectors(head, o.position).normalize().multiplyScalar(2.1).clone();
    o.userData.life = 6;
    o.userData.hp = 1;
    o.userData.radius = 0.07;
    this.scene.add(o);
    this.orbs.push(o);
    this.sfx.play('orb', o.position, 1);
  }

  // callbacks.onPlayerHit(source)
  update(dt, head, callbacks) {
    for (let i = this.portals.length - 1; i >= 0; i--) {
      const p = this.portals[i];
      p.update(dt);
      if (p.done) { this.scene.remove(p.group); this.portals.splice(i, 1); }
    }

    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (e.dead) { this.list.splice(i, 1); continue; }
      e.t += dt;
      const o = e.object;

      if (e.state === 'emerging') {
        const k = THREE.MathUtils.clamp((e.t - 0.6) / 1.0, 0, 1);
        o.visible = e.t > 0.6;
        o.position.lerpVectors(e.start, e.exit, THREE.MathUtils.smoothstep(k, 0, 1));
        o.lookAt(head);
        if (k >= 1) {
          e.state = 'active';
          e.vel.copy(e.portal.normal).multiplyScalar(0.4);
        }
        continue;
      }

      const toHead = _v.subVectors(head, o.position);
      const dist = toHead.length();
      toHead.divideScalar(dist || 1);
      const steer = _w.set(0, 0, 0);

      if (e.type === 'drifter') {
        // 在玩家周圍 1.4~2.6m 的範圍隨機漂浮
        if (!e.wanderGoal || o.position.distanceTo(e.wanderGoal) < 0.3 || Math.random() < dt * 0.15) {
          const a = Math.random() * Math.PI * 2;
          const r = 1.4 + Math.random() * 1.2;
          e.wanderGoal = this.room.clampInside(new THREE.Vector3(head.x + Math.cos(a) * r, 0.9 + Math.random() * 1.3, head.z + Math.sin(a) * r), 0.35);
        }
        steer.subVectors(e.wanderGoal, o.position).normalize().multiplyScalar(e.cfg.speed);
        steer.y += Math.sin(e.t * 2.3 + e.phase) * 0.25;
        e.vel.lerp(steer, Math.min(1, dt * 1.2));
      } else if (e.type === 'gunner') {
        // 保持 2.2~3m 距離並繞著玩家橫移，定時蓄力發射能量球
        const want = 2.6;
        const tangent = new THREE.Vector3(-toHead.z, 0, toHead.x).multiplyScalar(e.orbitDir * e.cfg.speed);
        steer.copy(toHead).multiplyScalar((dist - want) * 0.8).add(tangent);
        steer.y += (head.y + 0.2 - o.position.y) * 0.8;
        e.vel.lerp(steer, Math.min(1, dt * 1.5));
        if (Math.random() < dt * 0.2) e.orbitDir *= -1;
        e.fireTimer -= dt;
        if (e.fireTimer < 0.6 && e.charge === 0) { e.charge = 0.001; this.sfx.play('charge', o.position, 0.8); }
        if (e.charge > 0) {
          e.charge += dt;
          e.parts.eye.scale.setScalar(1 + e.charge * 2.5);
        }
        if (e.fireTimer <= 0) {
          this._fireOrb(e, head);
          e.fireTimer = 2.6 + Math.random() * 1.8;
          e.charge = 0;
          e.parts.eye.scale.setScalar(1);
        }
      } else if (e.type === 'diver') {
        e.diveTimer -= dt;
        if (e.diveTimer > 0) {
          // 先在空中抖動盤旋，預告即將衝刺
          steer.set(Math.sin(e.t * 13) * 0.3, Math.sin(e.t * 9) * 0.2, Math.cos(e.t * 11) * 0.3);
          e.vel.lerp(steer, Math.min(1, dt * 4));
          e.parts.core.rotation.y += dt * 4;
        } else {
          steer.copy(toHead).multiplyScalar(e.cfg.speed);
          e.vel.lerp(steer, Math.min(1, dt * 2.2));
          e.parts.core.rotation.y += dt * 14;
          if (dist < 0.28) {
            e.hp = 1;
            this.damage(e, 1);
            callbacks.onPlayerHit('diver');
            continue;
          }
        }
      }

      // 碰撞：撞到真實牆面/家具就反彈
      const speed = e.vel.length();
      if (speed > 1e-4) {
        const next = _w.copy(o.position).addScaledVector(e.vel, dt);
        const probe = next.clone().addScaledVector(e.vel, e.radius / speed);
        const hit = this.room.segment(o.position, probe);
        if (hit) {
          const vn = e.vel.dot(hit.normal);
          if (vn < 0) e.vel.addScaledVector(hit.normal, -1.6 * vn);
          o.position.addScaledVector(hit.normal, 0.01);
          if (e.type === 'drifter') e.wanderGoal = null;
        } else {
          o.position.copy(next);
        }
      }
      this.room.clampInside(o.position, 0.15);

      // 外觀：面向玩家、上下浮動、受擊閃白
      o.lookAt(head);
      if (e.type !== 'diver') o.position.y += Math.sin(e.t * 3 + e.phase) * 0.0015;
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        e.parts.bodyMat.emissive.setRGB(1, 1, 1);
      } else {
        e.parts.bodyMat.emissive.set(e.cfg.color).multiplyScalar(0.35);
      }
    }

    // 敵方能量球
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const ob = this.orbs[i];
      ob.userData.life -= dt;
      const prev = ob.position.clone();
      ob.position.addScaledVector(ob.userData.vel, dt);
      ob.rotation.y += dt * 5;
      let remove = ob.userData.life <= 0 || ob.userData.hp <= 0;
      if (!remove && ob.position.distanceTo(head) < 0.2) {
        callbacks.onPlayerHit('orb');
        remove = true;
      }
      if (!remove) {
        const hit = this.room.segment(prev, ob.position);
        if (hit) { this.fx.sparks(hit.point, hit.normal, 0xff40ff, 10); remove = true; }
      }
      if (remove) {
        if (ob.userData.hp <= 0) this.fx.burst(ob.position, 0xff40ff, 14, 1.4, 0.4, 0);
        this.scene.remove(ob);
        this.orbs.splice(i, 1);
      }
    }
  }
}

export { TYPES };
