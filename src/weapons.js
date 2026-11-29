// 武器 Weapons：雷射槍模型與子彈。子彈每一幀用「線段」檢查是否打到敵人或真實牆面。
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, -1);

export function makeBlaster(color) {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2f38 });
  const glow = new THREE.MeshBasicMaterial({ color });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.042, 0.13), dark);
  body.position.set(0, -0.012, 0.01);
  g.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.09, 12), dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, -0.004, -0.09);
  g.add(barrel);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.008, 0.1), glow);
  strip.position.set(0, 0.012, 0.01);
  g.add(strip);
  const tip = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.004, 8, 16), glow);
  tip.position.set(0, -0.004, -0.136);
  g.add(tip);

  // 瞄準輔助線：從槍口往前淡出
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.004, -0.14), new THREE.Vector3(0, -0.004, -0.9)]);
  const c = new THREE.Color(color);
  lineGeo.setAttribute('color', new THREE.Float32BufferAttribute([c.r, c.g, c.b, 0, 0, 0], 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(line);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -0.004, -0.15);
  g.add(muzzle);

  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  flash.position.copy(muzzle.position);
  g.add(flash);

  g.userData = { muzzle, flash, cooldown: 0 };
  return g;
}

export class Bullets {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.pool = [];
    this.geo = new THREE.CapsuleGeometry(0.007, 0.11, 3, 6);
    this.geo.rotateX(Math.PI / 2); // 讓長軸對齊 -Z
    this.mats = new Map();
  }

  _mat(color) {
    let m = this.mats.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      this.mats.set(color, m);
    }
    return m;
  }

  fire(origin, dir, color, speed = 20) {
    let b = this.pool.pop();
    if (!b) {
      b = new THREE.Mesh(this.geo, this._mat(color));
      b.userData.prev = new THREE.Vector3();
      b.userData.vel = new THREE.Vector3();
    }
    b.material = this._mat(color);
    b.userData.color = color;
    b.position.copy(origin);
    b.userData.prev.copy(origin);
    b.userData.vel.copy(dir).multiplyScalar(speed);
    b.userData.life = 1.6;
    b.quaternion.setFromUnitVectors(FWD, _a.copy(dir).normalize());
    b.visible = true;
    this.scene.add(b);
    this.list.push(b);
    return b;
  }

  // hitTest(prev, cur) 回傳 true 代表已處理掉這顆子彈
  update(dt, hitTest) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      b.userData.life -= dt;
      b.userData.prev.copy(b.position);
      b.position.addScaledVector(b.userData.vel, dt);
      if (b.userData.life <= 0 || hitTest(b, b.userData.prev, b.position)) this._kill(i);
    }
  }

  _kill(i) {
    const b = this.list[i];
    this.scene.remove(b);
    this.list.splice(i, 1);
    this.pool.push(b);
  }

  clear() { while (this.list.length) this._kill(this.list.length - 1); }
}

// 線段 [p0,p1] 與球 (c, r) 是否相交
export function segmentHitsSphere(p0, p1, c, r) {
  _a.subVectors(p1, p0);
  _b.subVectors(c, p0);
  const len2 = _a.lengthSq();
  let t = len2 > 0 ? _b.dot(_a) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = p0.x + _a.x * t - c.x, y = p0.y + _a.y * t - c.y, z = p0.z + _a.z * t - c.z;
  return x * x + y * y + z * z <= r * r;
}
