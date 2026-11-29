// 音效 Sound effects：全部用 Web Audio 程式合成，不需要音檔。
// 使用空間音效 (positional audio)，敵人在背後也聽得出方向。
import * as THREE from 'three';

function synth(ctx, duration, fn) {
  const sr = ctx.sampleRate;
  const n = Math.max(1, Math.floor(sr * duration));
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  const state = { phase: 0, lp: 0 };
  for (let i = 0; i < n; i++) d[i] = fn(i / sr, i / n, state, sr);
  return buf;
}

const osc = (s, f, sr) => { s.phase += (2 * Math.PI * f) / sr; return s.phase; };

export class Sfx {
  constructor(camera, scene) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    this.scene = scene;
    this.pool = [];
    this.flat = [];
    this.enabled = true;
    const c = this.ctx;
    this.buffers = {
      laser: synth(c, 0.16, (t, p, s, sr) => {
        const f = 200 + 1500 * (1 - p) ** 2;
        return Math.sin(osc(s, f, sr)) * (1 - p) ** 1.5 * 0.45;
      }),
      thud: synth(c, 0.09, (t, p, s, sr) => (Math.random() * 2 - 1) * (1 - p) ** 3 * 0.25 + Math.sin(osc(s, 160, sr)) * (1 - p) * 0.2),
      boom: synth(c, 0.7, (t, p, s) => {
        const k = 0.25 * (1 - p) + 0.02;
        s.lp += ((Math.random() * 2 - 1) - s.lp) * k;
        return s.lp * (1 - p) ** 2 * 1.6;
      }),
      pop: synth(c, 0.22, (t, p, s, sr) => Math.sin(osc(s, 500 + 900 * p, sr)) * (1 - p) ** 2 * 0.5),
      portal: synth(c, 1.1, (t, p, s, sr) => {
        const f = 90 + 380 * p + 25 * Math.sin(2 * Math.PI * 9 * t);
        return (Math.sin(osc(s, f, sr)) * 0.35 + (Math.random() * 2 - 1) * 0.05) * Math.sin(Math.PI * p);
      }),
      charge: synth(c, 0.55, (t, p, s, sr) => Math.sin(osc(s, 220 + 700 * p * p, sr)) * p * 0.3),
      orb: synth(c, 0.25, (t, p, s, sr) => {
        const x = osc(s, 420 - 200 * p, sr);
        return (2 * Math.abs(((x / Math.PI) % 2) - 1) - 1) * (1 - p) * 0.35;
      }),
      hurt: synth(c, 0.35, (t, p, s, sr) => (Math.sin(osc(s, 110 - 40 * p, sr)) > 0 ? 1 : -1) * (1 - p) * 0.35),
      wave: synth(c, 0.75, (t, p, s, sr) => {
        const notes = [523.25, 659.25, 783.99];
        const f = notes[Math.min(2, Math.floor(p * 3))];
        const lp = (p * 3) % 1;
        return Math.sin(osc(s, f, sr)) * (1 - lp) * 0.3;
      }),
      over: synth(c, 1.2, (t, p, s, sr) => Math.sin(osc(s, 330 - 200 * p, sr)) * (1 - p) * 0.35),
    };
    this.container = new THREE.Group();
    scene.add(this.container);
    for (let i = 0; i < 16; i++) {
      const a = new THREE.PositionalAudio(this.listener);
      a.setRefDistance(0.8);
      a.setRolloffFactor(1.2);
      this.container.add(a);
      this.pool.push(a);
    }
    for (let i = 0; i < 4; i++) this.flat.push(new THREE.Audio(this.listener));
  }

  resume() {
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  play(name, position = null, volume = 1, rate = 1) {
    if (!this.enabled || this.ctx.state !== 'running') return;
    const buffer = this.buffers[name];
    if (!buffer) return;
    const list = position ? this.pool : this.flat;
    const a = list.find((x) => !x.isPlaying) || list[0];
    if (a.isPlaying) a.stop();
    a.setBuffer(buffer);
    a.setVolume(volume);
    a.setPlaybackRate(rate * (0.95 + Math.random() * 0.1));
    if (position) {
      a.position.copy(position);
      a.updateMatrixWorld();
    }
    a.play();
  }
}
