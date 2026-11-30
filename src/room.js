// 房間模型 Room model：把 Quest 3 的空間設定 (Space Setup) 掃描結果轉成
// 遮擋 (occlusion) 與碰撞 (collision) 用的幾何。
// 來源優先順序：WebXR mesh-detection → plane-detection → 虛擬房間 (fallback)。
import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

export class Room {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'room';
    scene.add(this.group);

    this.entries = new Map(); // XRPlane / XRMesh -> { mesh, viz, time, space }
    this.virtual = [];
    this.colliders = [];
    this.extraColliders = []; // 例如皇宮布景的虛擬牆面
    this.virtualSurfaces = [];
    this.source = 'none'; // 'xr' | 'virtual' | 'none'
    this.planeCount = 0;
    this.meshCount = 0;
    this.labels = new Map();
    this.bounds = new THREE.Box3(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2.7, 3));
    this.frameCounter = 0;

    // 只寫入深度、不畫顏色：真實的牆和家具會擋住後面的虛擬物件
    this.occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.vizMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff, wireframe: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.vizOpacity = 0;
    this.vizTarget = 0;
    this.vizPinned = false;
    this.revealTimer = 0;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.firstHitOnly = true;
  }

  // ---------- WebXR 場景資料 ----------
  updateFromXR(frame, refSpace) {
    const planes = frame.detectedPlanes || frame.session?.detectedPlanes;
    const meshes = frame.detectedMeshes;
    let changed = false;
    const seen = new Set();

    if (meshes) {
      for (const m of meshes) {
        seen.add(m);
        const e = this.entries.get(m);
        if (!e || e.time !== m.lastChangedTime) {
          if (e) this._removeEntry(m);
          this._addMesh(m);
          changed = true;
        }
      }
    }
    if (planes) {
      for (const p of planes) {
        seen.add(p);
        const e = this.entries.get(p);
        if (!e || e.time !== p.lastChangedTime) {
          if (e) this._removeEntry(p);
          this._addPlane(p);
          changed = true;
        }
      }
    }
    for (const key of [...this.entries.keys()]) {
      if (!seen.has(key)) { this._removeEntry(key); changed = true; }
    }

    // 姿態 (pose) 偶爾更新即可：場景資料是靜態的
    this.frameCounter++;
    if (changed || this.frameCounter % 15 === 0) {
      for (const e of this.entries.values()) {
        const pose = frame.getPose(e.space, refSpace);
        if (!pose) continue;
        e.mesh.matrix.fromArray(pose.transform.matrix);
        e.mesh.matrixWorldNeedsUpdate = true;
        e.mesh.updateMatrixWorld(true);
        e.posed = true;
      }
      if (changed) this._refresh();
    }
    return changed;
  }

  _addMesh(xrMesh) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(xrMesh.vertices), 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(xrMesh.indices), 1));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.computeBoundsTree();
    this._addEntry(xrMesh, geo, xrMesh.meshSpace, xrMesh.semanticLabel || 'mesh', 'mesh');
  }

  _addPlane(xrPlane) {
    const poly = xrPlane.polygon || [];
    if (poly.length < 3) return;
    const pos = [];
    for (const p of poly) pos.push(p.x, 0, p.z);
    const idx = [];
    for (let i = 1; i < poly.length - 1; i++) idx.push(0, i, i + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.computeBoundsTree();
    this._addEntry(xrPlane, geo, xrPlane.planeSpace, xrPlane.semanticLabel || xrPlane.orientation || 'plane', 'plane');
  }

  _addEntry(key, geo, space, label, kind) {
    const mesh = new THREE.Mesh(geo, this.occluderMat);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = -10;
    mesh.userData.label = label;
    mesh.userData.kind = kind;
    const viz = new THREE.Mesh(geo, this.vizMat);
    viz.renderOrder = 5;
    viz.visible = false;
    mesh.add(viz);
    this.group.add(mesh);
    this.entries.set(key, { mesh, viz, space, time: key.lastChangedTime, kind, label, posed: false });
  }

  _removeEntry(key) {
    const e = this.entries.get(key);
    if (!e) return;
    this.group.remove(e.mesh);
    e.mesh.geometry.disposeBoundsTree?.();
    e.mesh.geometry.dispose();
    this.entries.delete(key);
  }

  _refresh() {
    if (this.entries.size > 0 && this.virtual.length) this.clearVirtual();
    this.planeCount = 0;
    this.meshCount = 0;
    this.labels.clear();
    for (const e of this.entries.values()) {
      if (e.kind === 'plane') this.planeCount++; else this.meshCount++;
      this.labels.set(e.label, (this.labels.get(e.label) || 0) + 1);
    }
    this.source = this.entries.size ? 'xr' : (this.virtual.length ? 'virtual' : 'none');
    this._rebuildColliders();
  }

  _rebuildColliders() {
    this.colliders = this.source === 'virtual'
      ? this.virtual.filter((m) => m.userData.collider)
      : [...this.entries.values()].map((e) => e.mesh);
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    for (const c of this.colliders) {
      c.updateMatrixWorld(true);
      if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
      tmp.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld);
      box.union(tmp);
    }
    if (!box.isEmpty()) {
      const size = box.getSize(_v);
      if (size.x > 0.5 && size.z > 0.5) {
        this.bounds.copy(box);
        if (this.bounds.max.y - this.bounds.min.y < 2.2) this.bounds.max.y = this.bounds.min.y + 2.6;
      }
    }
  }

  get hasData() { return this.source !== 'none'; }

  // ---------- 虛擬房間（找不到掃描資料、或桌機預覽時使用） ----------
  buildVirtual(center, { visible = false } = {}) {
    this.clearVirtual();
    const W = 5, D = 5, H = 2.7;
    const cx = center.x, cz = center.z;
    const wallMat = visible
      ? new THREE.MeshLambertMaterial({ color: 0x2a3550, side: THREE.DoubleSide })
      : new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false });
    const floorMat = visible
      ? new THREE.MeshLambertMaterial({ color: 0x1b2233, side: THREE.DoubleSide })
      : wallMat;
    const furnMat = visible
      ? new THREE.MeshLambertMaterial({ color: 0x6b5a48 })
      : new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.1, depthWrite: false });

    const add = (geo, mat, x, y, z, rx = 0, ry = 0, label = 'wall') => {
      geo.computeBoundsTree();
      const m = new THREE.Mesh(geo, mat);
      m.position.set(cx + x, y, cz + z);
      m.rotation.set(rx, ry, 0);
      m.userData.collider = true;
      m.userData.label = label;
      this.group.add(m);
      m.updateMatrixWorld(true);
      if (visible || label !== 'wall') {
        const grid = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: visible ? 0.25 : 0.5 }));
        m.add(grid);
      }
      this.virtual.push(m);
      return m;
    };
    add(new THREE.PlaneGeometry(W, D, 10, 10), floorMat, 0, 0, 0, -Math.PI / 2, 0, 'floor');
    add(new THREE.PlaneGeometry(W, D), wallMat, 0, H, 0, Math.PI / 2, 0, 'ceiling');
    add(new THREE.PlaneGeometry(W, H, 10, 5), wallMat, 0, H / 2, -D / 2, 0, 0, 'wall');
    add(new THREE.PlaneGeometry(W, H, 10, 5), wallMat, 0, H / 2, D / 2, 0, Math.PI, 'wall');
    add(new THREE.PlaneGeometry(D, H, 10, 5), wallMat, -W / 2, H / 2, 0, 0, Math.PI / 2, 'wall');
    add(new THREE.PlaneGeometry(D, H, 10, 5), wallMat, W / 2, H / 2, 0, 0, -Math.PI / 2, 'wall');
    add(new THREE.BoxGeometry(1.2, 0.75, 0.7), furnMat, 1.2, 0.375, -1.2, 0, 0.3, 'table');
    add(new THREE.BoxGeometry(1.8, 0.85, 0.8), furnMat, -1.3, 0.425, 1.0, 0, -0.2, 'couch');

    // 給布景系統用的表面描述（世界座標）
    const P = (x, y, z) => new THREE.Vector3(cx + x, y, cz + z);
    const hw = W / 2, hd = D / 2;
    const S = (label, normal, ...pts) => ({ label, normal: normal.clone(), points: pts });
    this.virtualSurfaces = [
      S('floor', new THREE.Vector3(0, 1, 0), P(-hw, 0, -hd), P(hw, 0, -hd), P(hw, 0, hd), P(-hw, 0, hd)),
      S('ceiling', new THREE.Vector3(0, -1, 0), P(-hw, H, -hd), P(hw, H, -hd), P(hw, H, hd), P(-hw, H, hd)),
      S('wall', new THREE.Vector3(0, 0, 1), P(-hw, 0, -hd), P(hw, 0, -hd), P(hw, H, -hd), P(-hw, H, -hd)),
      S('wall', new THREE.Vector3(0, 0, -1), P(-hw, 0, hd), P(hw, 0, hd), P(hw, H, hd), P(-hw, H, hd)),
      S('wall', new THREE.Vector3(1, 0, 0), P(-hw, 0, -hd), P(-hw, 0, hd), P(-hw, H, hd), P(-hw, H, -hd)),
      S('wall', new THREE.Vector3(-1, 0, 0), P(hw, 0, -hd), P(hw, 0, hd), P(hw, H, hd), P(hw, H, -hd)),
    ];
    if (visible) {
      // 桌機預覽：加一扇窗、一扇門、一幅掛畫，展示布景效果
      const deco = (label, color, w, h, x, y, z, ry) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ color }));
        m.position.set(cx + x, y, cz + z);
        m.rotation.y = ry;
        m.userData.label = label;
        this.group.add(m);
        this.virtual.push(m);
        m.updateMatrixWorld(true);
        const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => new THREE.Vector3(a, b, 0).applyMatrix4(m.matrixWorld));
        this.virtualSurfaces.push(S(label, new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion), ...corners));
      };
      deco('window', 0x9cc8ff, 1.3, 1.5, 0.6, 1.45, -hd + 0.01, 0);
      deco('door', 0x5a3c26, 0.9, 2.05, hw - 0.01, 1.025, 0.9, -Math.PI / 2);
      deco('wall art', 0x445566, 0.8, 0.6, -hw + 0.01, 1.6, -0.6, Math.PI / 2);
    }

    this.source = this.entries.size ? 'xr' : 'virtual';
    this._rebuildColliders();
    this.bounds.set(new THREE.Vector3(cx - W / 2, 0, cz - D / 2), new THREE.Vector3(cx + W / 2, H, cz + D / 2));
  }

  clearVirtual() {
    for (const m of this.virtual) {
      this.group.remove(m);
      m.geometry.disposeBoundsTree?.();
      m.geometry.dispose();
    }
    this.virtual = [];
    this.virtualSurfaces = [];
  }

  get hasGlobalMesh() {
    for (const e of this.entries.values()) if (e.kind === 'mesh' && e.label === 'global mesh') return true;
    return this.source === 'virtual';
  }

  // 平面類表面（牆、地板、天花板、門窗…）的世界座標，給布景系統使用
  surfaces() {
    if (this.source === 'virtual') return this.virtualSurfaces;
    const out = [];
    for (const e of this.entries.values()) {
      if (e.kind !== 'plane' || !e.posed) continue;
      const pos = e.mesh.geometry.attributes.position;
      const points = [];
      for (let i = 0; i < pos.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(e.mesh.matrixWorld));
      const normal = new THREE.Vector3(0, 1, 0).transformDirection(e.mesh.matrixWorld);
      out.push({ label: String(e.label).toLowerCase(), normal, points });
    }
    return out;
  }

  // ---------- 查詢 ----------
  raycast(origin, dir, far = 20) {
    if (!this.colliders.length && !this.extraColliders.length) return null;
    this.raycaster.set(origin, dir);
    this.raycaster.near = 0;
    this.raycaster.far = far;
    const hits = this.raycaster.intersectObjects(this.extraColliders.length ? [...this.colliders, ...this.extraColliders] : this.colliders, false);
    if (!hits.length) return null;
    const h = hits[0];
    const normal = new THREE.Vector3(0, 1, 0);
    if (h.face) {
      _m3.getNormalMatrix(h.object.matrixWorld);
      normal.copy(h.face.normal).applyMatrix3(_m3).normalize();
    }
    if (normal.dot(dir) > 0) normal.negate();
    return { point: h.point.clone(), normal, distance: h.distance, label: h.object.userData.label };
  }

  segment(from, to) {
    _dir.subVectors(to, from);
    const len = _dir.length();
    if (len < 1e-5) return null;
    _dir.divideScalar(len);
    return this.raycast(from, _dir.clone(), len);
  }

  // 在牆面/天花板上找一個出生點：從玩家頭部往外射線，取打到的表面
  findSpawnSurface(head, minDist = 1.4) {
    for (let i = 0; i < 40; i++) {
      const yaw = Math.random() * Math.PI * 2;
      const pitch = (Math.random() < 0.2) ? 0.6 + Math.random() * 0.6 : -0.15 + Math.random() * 0.45;
      _dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
      const hit = this.raycast(head, _dir.clone(), 12);
      if (!hit || hit.distance < minDist) continue;
      if (hit.point.y < 0.4) continue;
      if (-hit.normal.dot(_dir) < 0.35) continue;
      return hit;
    }
    // 沒找到：在玩家前方空中開門
    _dir.set(Math.random() - 0.5, 0, -1).normalize();
    const p = head.clone().addScaledVector(_dir, 3);
    return { point: p, normal: _dir.clone().negate(), distance: 3, label: 'air' };
  }

  clampInside(p, margin = 0.25) {
    const b = this.bounds;
    p.x = THREE.MathUtils.clamp(p.x, b.min.x + margin, b.max.x - margin);
    p.y = THREE.MathUtils.clamp(p.y, b.min.y + 0.3, b.max.y - margin);
    p.z = THREE.MathUtils.clamp(p.z, b.min.z + margin, b.max.z - margin);
    return p;
  }

  // ---------- 掃描網格視覺化 ----------
  reveal() { this.revealTimer = 2.5; }
  toggleViz() { this.vizPinned = !this.vizPinned; }

  update(dt) {
    if (this.revealTimer > 0) this.revealTimer -= dt;
    this.vizTarget = this.vizPinned ? 0.55 : (this.revealTimer > 0 ? Math.min(1, this.revealTimer) * 0.7 : 0);
    this.vizOpacity += (this.vizTarget - this.vizOpacity) * Math.min(1, dt * 6);
    this.vizMat.opacity = this.vizOpacity;
    const show = this.vizOpacity > 0.01;
    for (const e of this.entries.values()) e.viz.visible = show && e.posed;
  }

  summary() {
    const parts = [];
    for (const [k, v] of this.labels) parts.push(`${k}×${v}`);
    return parts.join('  ');
  }
}

