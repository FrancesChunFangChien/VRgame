// 抬頭顯示 HUD：手腕面板（生命、分數、波次）與正前方訊息面板。
import * as THREE from 'three';

export const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

class CanvasPanel {
  constructor(w, h, worldW) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(worldW, (worldW * h) / w),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.mesh.renderOrder = 90;
  }
  roundRect(x, y, w, h, r) {
    const g = this.ctx;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
}

export class WristHud extends CanvasPanel {
  constructor() {
    super(512, 256, 0.15);
    this.state = { hp: 5, maxHp: 5, score: 0, wave: 0, left: 0 };
    this.dirty = true;
  }
  set(s) {
    for (const k in s) if (this.state[k] !== s[k]) { this.state[k] = s[k]; this.dirty = true; }
  }
  draw() {
    if (!this.dirty) return;
    this.dirty = false;
    const g = this.ctx, s = this.state;
    g.clearRect(0, 0, 512, 256);
    g.fillStyle = 'rgba(8,14,30,0.82)';
    this.roundRect(6, 6, 500, 244, 28); g.fill();
    g.strokeStyle = 'rgba(56,232,255,0.8)'; g.lineWidth = 4; g.stroke();
    // 生命
    for (let i = 0; i < s.maxHp; i++) {
      g.fillStyle = i < s.hp ? '#ff3b5c' : 'rgba(255,255,255,0.15)';
      this.roundRect(32 + i * 90, 30, 74, 44, 12); g.fill();
    }
    g.fillStyle = '#ffffff';
    g.font = `bold 64px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText(`${s.score}`, 32, 140);
    g.font = `600 38px ${FONT}`;
    g.fillStyle = '#38e8ff';
    g.fillText(s.wave > 0 ? `第 ${s.wave} 波 · 剩 ${s.left}` : '準備中', 32, 210);
    this.texture.needsUpdate = true;
  }
}

export class MessagePanel extends CanvasPanel {
  constructor() {
    super(1024, 512, 1.1);
    this.mesh.visible = false;
    this.timer = 0;
    this.fade = 0;
  }
  show(title, lines = [], { duration = 0, color = '#38e8ff' } = {}) {
    const g = this.ctx;
    g.clearRect(0, 0, 1024, 512);
    g.fillStyle = 'rgba(6,10,24,0.85)';
    this.roundRect(10, 10, 1004, 492, 40); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.font = `bold 96px ${FONT}`;
    g.fillText(title, 512, lines.length ? 150 : 256);
    g.fillStyle = '#ffffff';
    lines.slice(0, 4).forEach((l, i) => {
      // 太長的句子自動縮小字級，避免超出面板
      g.font = `500 44px ${FONT}`;
      const w = g.measureText(l).width;
      if (w > 940) g.font = `500 ${Math.floor((44 * 940) / w)}px ${FONT}`;
      g.fillText(l, 512, 270 + i * 62);
    });
    this.texture.needsUpdate = true;
    this.mesh.visible = true;
    this.timer = duration;
    this.fade = 1;
    this.mesh.material.opacity = 1;
    this.needsPlacement = true;
  }
  hide() { this.timer = 0.001; }
  // 放在玩家視線正前方 1.6m
  place(head, forward) {
    const f = forward.clone(); f.y = 0;
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    f.normalize();
    this.mesh.position.copy(head).addScaledVector(f, 1.6);
    this.mesh.position.y = head.y - 0.05;
    this.mesh.lookAt(head.x, this.mesh.position.y, head.z);
    this.needsPlacement = false;
  }
  update(dt) {
    if (!this.mesh.visible || this.timer === 0) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.fade -= dt * 3;
      this.mesh.material.opacity = Math.max(0, this.fade);
      if (this.fade <= 0) { this.mesh.visible = false; this.timer = 0; }
    }
  }
}
