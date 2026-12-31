// Roadside Ruckus: rules, controls, enemies, effects, camera and sound.
import * as THREE from 'three';
import { MONSTERS, animate, vehicleGeo, itemGeo, personGeo, merge, mesh, paint, box, ball, cyl, rnd, pick, clamp, lerp, damp } from './models.js';
import { Building, rubble, TOWNS, scenery, skyMat, plan, weather, CW, CH } from './world.js';
import { connect, newCode, inClaude } from './net.js';

const $ = s => document.querySelector(s), store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const touch = matchMedia('(pointer:coarse)').matches, GRAV = 46;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio, touch ? 1.5 : 2); renderer.setPixelRatio(ratio);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, .5, 700), pmrem = new THREE.PMREMGenerator(renderer);
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), skyMat); scene.add(sky);
const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05;
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 30, bottom: -22, near: 1, far: 140 }); scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#cfe6ff', '#a07b4c', .7); scene.add(hemi);
function resize() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------- sound ----------
let ac, master, music, muted = store.get('rr-mute') === '1', noiseBuf;
function audio() {
  if (ac) { ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = muted ? 0 : .5; const comp = ac.createDynamicsCompressor(); master.connect(comp).connect(ac.destination); music = ac.createGain(); music.gain.value = .3; music.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function tone(f0, f1, t, v = .3, type = 'sine', at = 0, out = master) { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), T = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), T + t); g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(.001, T + t); o.connect(g).connect(out); o.start(T); o.stop(T + t); }
function noise(f0, f1, t, v = .3, type = 'lowpass', at = 0, out = master) { if (!ac) return; const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), T = ac.currentTime + at; s.buffer = noiseBuf; b.type = type; b.frequency.setValueAtTime(f0, T); b.frequency.exponentialRampToValueAtTime(f1, T + t); g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(.001, T + t); s.connect(b).connect(g).connect(out); s.start(T, Math.random()); s.stop(T + t); }
const sfx = {
  swing: () => noise(900, 300, .12, .12, 'bandpass'), crack: () => { noise(2500, 400, .18, .4); tone(150, 60, .14, .5); noise(6500, 4000, .25, .13, 'highpass', .02); },
  smash: () => { noise(1600, 120, .5, .7); tone(110, 35, .3, .8); }, fall: () => { noise(700, 60, 2.2, 1); tone(70, 25, 1.6, .8); noise(300, 80, 2.6, .6, 'lowpass', .4); },
  eat: () => { for (let i = 0; i < 3; i++) noise(1400, 700, .07, .4, 'bandpass', i * .11); tone(420, 840, .16, .2, 'triangle', .34); }, hurt: () => { tone(320, 110, .25, .3, 'sawtooth'); noise(800, 200, .15, .3); },
  gulp: () => { tone(500, 140, .2, .35); tone(150, 420, .12, .25, 'sine', .2); tone(95, 70, .28, .25, 'sawtooth', .55); }, yelp: () => tone(700, 1250, .2, .1, 'triangle'), thunder: () => { noise(500, 40, 2.4, .8); noise(180, 40, 3, .6, 'lowpass', .3); },
  jump: () => tone(130, 260, .16, .25, 'triangle'), land: () => { tone(90, 32, .2, .7); noise(400, 90, .2, .4); }, boom: () => { noise(2200, 50, .8, .9); tone(140, 28, .6, .8); }, zap: () => { for (let i = 0; i < 5; i++) tone(rnd(900, 2000), 200, .06, .2, 'square', i * .05); },
  shoot: () => { noise(1800, 600, .16, .2, 'bandpass'); tone(300, 140, .1, .15); }, roar: () => { tone(120, 60, .9, .5, 'sawtooth'); tone(181, 80, .8, .25, 'sawtooth'); noise(700, 200, .9, .4, 'bandpass'); }, win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .3, .22, 'triangle', i * .13))
};
let beat = 0, nextBeat = 0;
const BASS = [98, 0, 147, 0, 98, 0, 123, 147, 131, 0, 196, 0, 147, 0, 110, 123], LEAD = [392, 494, 587, 494, 659, 587, 494, 0, 523, 659, 784, 659, 587, 440, 494, 0];
function tune() { if (!ac || ac.state !== 'running' || muted) return; if (nextBeat < ac.currentTime) nextBeat = ac.currentTime + .05; while (nextBeat < ac.currentTime + .15) { const i = beat % 16, bar = Math.floor(beat / 16) % 4, at = nextBeat - ac.currentTime; if (BASS[i]) tone(BASS[i], BASS[i] * .99, .22, .6, 'triangle', at, music); if (bar > 0 && LEAD[i]) { tone(LEAD[i], LEAD[i], .13, .16, 'sawtooth', at, music); if (bar === 3) tone(LEAD[i] * 1.5, LEAD[i] * 1.5, .1, .08, 'square', at, music); } if (i % 4 === 0) tone(120, 40, .12, .8, 'sine', at, music); if (i % 4 === 2) noise(3500, 1500, .09, .4, 'bandpass', at, music); noise(8000, 7000, .03, .12, 'highpass', at, music); beat++; nextBeat += .142; } }

// ---------- particles ----------
class Dust {
  constructor(n, blend) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ l: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, g: 0, m: 1, gr: 1 }));
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); this.dat = new Float32Array(n * 2); this.col = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('dat', new THREE.BufferAttribute(this.dat, 2)); g.setAttribute('col', new THREE.BufferAttribute(this.col, 3));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 1 }, soft: { value: blend ? 0 : 1 } },
      vertexShader: 'attribute vec2 dat; attribute vec3 col; varying vec3 c; varying float a; varying float r; uniform float h; void main(){ c=col; a=dat.y; r=dat.x*3.7+position.x*.01; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=dat.x*h/-m.z; }',
      fragmentShader: `varying vec3 c; varying float a; varying float r; uniform float soft; float hh(vec2 p){return fract(sin(dot(p,vec2(12.98,78.2)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y);}
      void main(){ vec2 q=gl_PointCoord-.5; float d=length(q); float k=smoothstep(.5,.12,d+soft*(n(q*5.+floor(r*3.))-.5)*.3); if(k*a<.01) discard; gl_FragColor=vec4(c*(soft>.5?mix(.78,1.12,.5-q.y):1.),k*a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    this.o = new THREE.Points(g, this.mat); this.o.frustumCulled = false; this.o.renderOrder = 5; scene.add(this.o);
  }
  add(x, y, z, o = {}) { const p = this.p[this.i], j = this.i; this.i = (this.i + 1) % this.n; Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, s: 1, g: 0, gr: 1.5, l: 1, m: 1, a: .7, drag: 1.5 }, o); p.l = p.m; const c = tmpC.set(o.c || '#cbb79a'); this.col.set([c.r, c.g, c.b], j * 3); }
  step(dt) { this.mat.uniforms.h.value = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)); for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (p.l > 0) { p.l -= dt; const q = Math.exp(-p.drag * dt); p.vx *= q; p.vz *= q; p.vy = p.vy * q - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.gr * dt; } const t = Math.max(0, p.l / p.m); this.pos.set([p.x, p.y, p.z], i * 3); this.dat.set([p.l > 0 ? p.s : 0, p.l > 0 ? t * p.a * Math.min(1, (1 - t) * 8) : 0], i * 2); } const a = this.o.geometry.attributes; a.position.needsUpdate = a.dat.needsUpdate = a.col.needsUpdate = true; }
}
const tmpC = new THREE.Color(), tmpV = new THREE.Vector3(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
const dust = new Dust(700, false), spark = new Dust(260, true);
class Chunks {
  constructor(n, geo, mat) { this.n = n; this.i = 0; this.m = new THREE.InstancedMesh(geo, mat, n); this.m.castShadow = true; this.m.frustumCulled = false; this.p = Array.from({ length: n }, () => ({ l: 0 })); for (let i = 0; i < n; i++) { this.m.setMatrixAt(i, tmpM.makeScale(0, 0, 0)); this.m.setColorAt(i, tmpC.set('#fff')); } scene.add(this.m); }
  add(x, y, z, c, s, v = 7) { const i = this.i; this.i = (i + 1) % this.n; this.p[i] = { l: rnd(2, 4), x, y, z, vx: rnd(-v, v), vy: rnd(1, v * 1.4), vz: rnd(0, v), rx: rnd(6), ry: rnd(6), rz: rnd(6), w: rnd(-9, 9), sx: s * rnd(.5, 1.3), sy: s * rnd(.4, 1), sz: s * rnd(.5, 1.2) }; this.m.setColorAt(i, tmpC.set(c).multiplyScalar(rnd(.75, 1.1))); this.m.instanceColor.needsUpdate = true; }
  step(dt) { for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (p.l <= 0) continue; p.l -= dt; p.vy -= 30 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < .15 && p.vy < 0) { p.y = .15; p.vy *= -.32; p.vx *= .6; p.vz *= .6; p.w *= .5; } p.rx += p.w * dt; p.rz += p.w * .7 * dt; const k = clamp(p.l * 2, 0, 1); tmpM.compose(tmpV.set(p.x, p.y, p.z), tmpQ.setFromEuler(tmpE.set(p.rx, p.ry, p.rz)), new THREE.Vector3(p.sx * k, p.sy * k, p.sz * k)); this.m.setMatrixAt(i, tmpM); } this.m.instanceMatrix.needsUpdate = true; }
}
const bricks = new Chunks(320, box(1, 1, 1, .12), new THREE.MeshStandardMaterial({ roughness: .9 }));
const shards = new Chunks(120, new THREE.TetrahedronGeometry(.5), new THREE.MeshStandardMaterial({ roughness: .05, metalness: .6, transparent: true, opacity: .75 }));
const puff = (x, y, z, n, s, c, v = 3) => { for (let i = 0; i < n; i++) dust.add(x + rnd(-s, s) * .5, y + rnd(-s, s) * .4, z + rnd(0, .6), { vx: rnd(-v, v), vy: rnd(0, v), vz: rnd(0, v * .6), s: rnd(.6, 1.2) * s, gr: s * 1.1, m: rnd(.6, 1.3), c }); };
function boom(x, y, z, k = 1) { sfx.boom(); shake(.5 * k); for (let i = 0; i < 16; i++) spark.add(x, y, z, { vx: rnd(-8, 8), vy: rnd(-3, 9), vz: rnd(-2, 6), s: rnd(1, 2.6) * k, gr: 1, m: rnd(.25, .55), a: 1, c: pick(['#ff9a2a', '#ffd45a', '#ff5a1f']) }); puff(x, y, z, 9, 1.8 * k, '#4a4541', 5); for (let i = 0; i < 9; i++) bricks.add(x, y, z, pick(['#33383c', '#8a8f92', '#c81e1a']), .4, 9); }

// ---------- state ----------
// online: `net` is null offline. The host runs the town; each player runs their own monster.
let net = null, host = false, mePid = '', roster = [], want = 0, code = '', run = 0, seed = 1, seq = 0, evLog = [], sendT = 0, lastHost = 0, joined = false, runSeen = 0, wx = null, flashT = 4;
const guest = () => !!net && !host, peersSeen = new Map(), gone = new Set(); let uid = 1;
const tell = (to, ...e) => { evLog.push({ t: performance.now(), e: [++seq, to, ...e] }); if (evLog.length > 16) evLog.shift(); };
let mode = 'load', level = 0, score = 0, town, world = new THREE.Group(), L = 60, blds = [], players = [], foes = [], shots = [], items = [], folk = [], T = 0, trauma = 0, spawnT = 3, clearT = 0, twoP = false, sel = [0, 1], camX = 0, camY = 9, camZ = 40, slow = 0, scen, paused = false;
scene.add(world);
const shake = v => { trauma = Math.min(1, trauma + v); };
const vMat = paint({ roughness: .32, metalness: .15 }), itMat = paint({ roughness: .5, emissive: '#ffffff', emissiveIntensity: .0 }), VG = {}, IG = {};
const veh = k => { const m = new THREE.Mesh(VG[k] ||= vehicleGeo[k](), vMat); m.castShadow = m.receiveShadow = true; return m; };
const pops = $('#pops');
function pop(x, y, z, t, cls = '') { tmpV.set(x, y, z).project(cam); if (Math.abs(tmpV.x) > 1.1 || pops.childElementCount > 14) return; const e = document.createElement('div'); e.className = 'pop ' + cls; e.textContent = t; e.style.left = (tmpV.x * .5 + .5) * innerWidth + 'px'; e.style.top = (-tmpV.y * .5 + .5) * innerHeight + 'px'; pops.append(e); setTimeout(() => e.remove(), 900); }
let banT; function banner(a, b = '', t = 2.4) { $('#ban h2').textContent = a; $('#ban p').textContent = b; $('#ban').classList.add('on'); clearTimeout(banT); banT = setTimeout(() => $('#ban').classList.remove('on'), t * 1000); }
const addScore = n => { if (guest()) return; score += n; $('#score').textContent = score.toLocaleString(); };

function setTown(t) {
  town = t; const u = skyMat.uniforms; u.a.value.set(t.sky[0]); u.b.value.set(t.sky[1]); u.s.value.set(...t.az); u.sc.value.set(t.sun); u.n.value = t.night ? 1 : 0;
  sun.color.set(t.sun); sun.intensity = t.si; hemi.intensity = t.amb * .75; hemi.color.set(t.sky[1]); hemi.groundColor.set(t.field);
  scene.fog = new THREE.Fog(t.fog, 75, 330);
  const s2 = new THREE.Scene(), sm = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat), gr = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: t.field })); gr.rotation.x = -Math.PI / 2; gr.position.y = -1; gr.material.color.multiplyScalar(t.night ? .2 : .6); s2.add(sm, gr);
  scene.environment?.dispose(); scene.environment = pmrem.fromScene(s2, .02, .1, 200).texture; scene.environmentIntensity = t.amb * .62;
  if (wx) { scene.remove(wx); wx.geometry.dispose(); } wx = weather(t.wx); if (wx) scene.add(wx);
}
function clearWorld() { for (const b of blds) b.dispose(); for (const o of [...world.children]) { o.traverse(q => { if (q.isInstancedMesh) q.dispose(); }); world.remove(o); } blds = []; foes = []; shots = []; items = []; folk = []; gone.clear(); }
function loadTown(n) {
  clearWorld(); setTown(TOWNS[n % TOWNS.length]); const p = plan(n, seed); L = p.L; scen = scenery(town, L); world.add(scen);
  blds = p.list.map(b => { const B = new Building(b.t, b.x, b.f, town); world.add(B.group); return B; });
}

// ---------- players ----------
const cacheRig = {};
function newRig(i, slot) { const k = i + ':' + slot; return cacheRig[k] ||= MONSTERS[i].make(); }
function makePlayer(i, slot) {
  const def = MONSTERS[i], r = newRig(i, slot);
  return { slot, def, r, x: 0, y: 0, z: 2.6, vx: 0, vy: 0, st: 'ground', face: 1, yaw: 1.2, hp: 100, sp: 0, lives: 3, inv: 2, cd: 0, on: null, in: { x: 0, y: 0, j: 0, a: 0, s: 0 }, pv: {}, a: { phase: 0, time: rnd(9), punch: 0, fist: 0, pdx: 0, pdy: 0, state: 'ground', moving: 0, vy: 0, roar: 0, charge: 0, hurt: 0, look: 0, hold: 0 }, koT: 0, out: false, side: 0, hits: 0, gain: 0 };
}
function place(p, x) { Object.assign(p, { x, y: 14, vx: 0, vy: 0, z: 2.6, st: 'air', on: null, inv: 2.5, koT: 0, side: 0 }); p.a.hold = 0; p.a.charge = 0; p.r.tilt.rotation.set(0, 0, 0); p.r.furs.forEach(f => f.visible = true); }
const under = x => blds.find(b => !b.dead && x > b.x0 - .3 && x < b.x1 + .3);
const chest = p => p.y + 2.5;
const beside = x => { for (const b of blds) if (!b.dead && !b.fall) { if (x <= b.x0 && x > b.x0 - 2.7) return [b, -1]; if (x >= b.x1 && x < b.x1 + 2.7) return [b, 1]; } return null; };
const sideX = (b, s) => s < 0 ? b.x0 - .95 : b.x1 + .95;
const gain = (p, n) => { if (p.remote) p.gain += n; else p.sp = Math.min(100, p.sp + n); };
// Things a monster does to the town. Online guests ask the host to do them.
const ACTS = { k: strike, dig, stomp, sx: (p, id) => { const s = shots.find(s => s.id === id); if (s) s.dead = 1; }, pt: (p, n) => addScore(clamp(n, 0, 150)) };
function act(p, k, ...a) { if (!guest()) return ACTS[k](p, ...a); tell('h', k, ...a.map(v => typeof v === 'number' ? Math.round(v * 100) / 100 : v)); return k === 'k' && near(a[0], a[1], a[2]); }
const near = (x, y, r) => foes.some(f => !f.dead && Math.abs(f.x - x) < r + f.rx && Math.abs(f.y - y) < r + f.ry) || blds.some(b => !b.dead && x > b.x0 - r && x < b.x1 + r && y < b.top + r);
const pers = k => FC[k] ||= personGeo(['#c8372d', '#3f7fa8', '#e0a92e', '#6f8f4a'][k], ['#3a2418', '#d9a24a', '#1e1a18', '#8a4a24'][k]);
function grab(p, hp, look = 0) { p.a.hold = .62; p.look2 = look; p.meal = hp; p.cd = Math.max(p.cd, .5); p.a.punch = 0; sfx.yelp(); }
function grabFolk(p, hx, hy, reach) { if (p.a.hold > 0) return false; const f = folk.filter(f => !f.gone && Math.hypot(f.m.position.x - hx, (f.m.position.y + .8 - hy) * .6) < reach + .7)[0]; if (!f) return false; f.gone = 1; world.remove(f.m); grab(p, 10, f.k); act(p, 'pt', 75); return true; }
function stomp(p, x) { foes.forEach(f => { if (!f.air && Math.abs(f.x - x) < 2.6 + f.rx * .5) hurtFoe(f, 3, p); }); }
function dig(p, x) { const b = blds.filter(b => !b.dead && !b.fall).sort((a, c) => Math.abs(a.x - x) - Math.abs(c.x - x))[0]; if (b && Math.abs(b.x - x) < 14) { puff(b.x, .5, 2, 22, 3, '#a8814e', 7); for (const c of b.cells.filter(c => c.r < 2)) breakCell(b, c, 2, p); } foes.forEach(f => { if (!f.air && Math.abs(f.x - x) < 13) hurtFoe(f, 3, p); }); }

function strike(p, hx, hy, reach, power, o = {}) {
  let did = false;
  for (const s of shots) if (!s.dead && Math.hypot(s.x - hx, s.y - hy) < reach + .7) { s.dead = true; did = true; puff(s.x, s.y, s.z, 3, .7, '#ffffff'); addScore(25); }
  for (const f of foes) if (!f.dead && Math.abs(f.x - hx) < reach + f.rx && Math.abs(f.y - hy) < reach + f.ry) { hurtFoe(f, power, p); did = true; }
  if (!o.noItems) { const it = items.filter(i => Math.hypot(i.x - hx, i.y - hy) < reach + .5).sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy))[0]; if (it) { items.splice(items.indexOf(it), 1); it.m.removeFromParent(); if (p.remote) tell(p.pid, 'eat', it.k, it.x, it.y, it.look || 0); else eat(p, it); addScore(it.bad ? 0 : 100); return true; } }
  const cs = []; for (const b of blds) { if (b.dead || hx < b.x0 - reach || hx > b.x1 + reach) continue; for (const c of b.cells) if (c.hp > 0) { b.cellPos(c, tmpV); const dx = Math.max(0, Math.abs(tmpV.x - hx) - CW * .42), dy = Math.max(0, Math.abs(tmpV.y - hy) - CH * .42), d = Math.hypot(dx, dy); if (d < reach) cs.push([Math.hypot(tmpV.x - hx, tmpV.y - hy), b, c]); } }
  cs.sort((a, b) => a[0] - b[0]);
  for (const [, b, c] of cs.slice(0, o.max || 1)) { breakCell(b, c, power, p); did = true; }
  return did;
}
function breakCell(b, c, power, p) {
  const r = b.hit(c, power); if (!r) return; b.cellPos(c, tmpV); const { x, y } = tmpV; b.rumble = .25;
  if (r === 1) { sfx.crack(); shake(.1); puff(x, y, .5, 3, .9, '#e0d3bd'); for (let i = 0; i < 6; i++) shards.add(x + rnd(-.6, .6), y + rnd(-.6, .6), .5, '#cfeaf5', .32, 5); for (let i = 0; i < 3; i++) bricks.add(x, y, .5, b.color, .25, 5); addScore(10); }
  else {
    sfx.smash(); shake(.24); puff(x, y, .5, 7, 1.7, '#d2c2a6', 4); for (let i = 0; i < 10; i++) bricks.add(x + rnd(-1, 1), y + rnd(-1, 1), .5, i % 4 ? b.color : b.type.t, .55, 7); addScore(50); const w = items.find(i => i.b === b && i.c === c.i); if (Math.random() < .3 || w?.k === 'person') runner(x); if (guest()) return; if (w) { items.splice(items.indexOf(w), 1); w.m.removeFromParent(); }
    if (p) gain(p, 5); if (Math.random() < .34) drop(b, c);
    if (b.shouldFall() && !b.fall) { b.fall = .001; shake(.5); banner('Timber!', b.type.n, 1.2); for (let i = 0; i < 4; i++) runner(b.x + rnd(-3, 3)); }
  }
}
function drop(b, c, k, id, look = Math.floor(rnd(4))) {
  k ||= Math.random() < .2 ? pick(['wire', 'chili']) : pick(['pie', 'melon', 'corn', 'corndog', 'person', 'person', 'person']); const man = k === 'person', bad = k === 'wire' || k === 'chili', out = c.hp > 0;
  const m = new THREE.Mesh(man ? pers(look) : IG[k] ||= itemGeo[k](), man ? vMat : itMat); b.cellPos(c, tmpV); const x = tmpV.x, y = tmpV.y; m.castShadow = true; m.position.set(x - b.x, y - (man ? out ? .72 : 1.2 : .35), man ? out ? .16 : -.5 : -.55); m.scale.setScalar(.01); b.items.add(m); items.push({ id: id || uid++, k, bad, x, y, b, c: c.i, m, t: 0, look, out });
}
function eat(p, it) {
  if (it.k === 'person') return grab(p, 15, it.look);
  if (it.k === 'wire') { sfx.zap(); damage(p, 14, 'Zap!'); for (let i = 0; i < 14; i++) spark.add(it.x, it.y, 1.2, { vx: rnd(-9, 9), vy: rnd(-6, 9), s: .5, m: .4, a: 1, c: '#8fe6ff' }); }
  else if (it.k === 'chili') { damage(p, 10, 'Too hot!'); for (let i = 0; i < 12; i++) spark.add(p.x + p.face, p.y + 4.4, 3, { vx: p.face * rnd(3, 13), vy: rnd(-1, 4), s: 1, gr: 3, m: .5, a: 1, c: '#ff7a1f' }); }
  else { sfx.eat(); p.hp = Math.min(100, p.hp + 18); p.sp = Math.min(100, p.sp + 8); pop(it.x, it.y + 1, 2, 'Yum +18', 'good'); }
}
const FC = {}; let folkT = 1, winT = 2; function runner(x) { if (folk.length > 14) return; const k = Math.floor(rnd(4)), m = new THREE.Mesh(pers(k), vMat); m.castShadow = true; const d = Math.random() < .5 ? -1 : 1; m.position.set(x, .1, rnd(3.3, 5.8)); m.rotation.y = d * Math.PI / 2; world.add(m); folk.push({ m, k, d, v: rnd(5, 8), t: rnd(6) }); }
function damage(p, n, txt) {
  if (p.inv > 0 || p.st === 'ko' || p.out) return false; p.hp -= n * p.def.armor * (1 + level * .04); p.inv = .55; p.a.hurt = .25; sfx.hurt(); shake(.2); pop(p.x, p.y + 6, p.z, txt || 'Ouch', 'bad');
  if (p.hp <= 0) { p.hp = 0; p.st = 'ko'; p.koT = 3; p.lives--; p.vy = 9; p.on = null; p.a.charge = 0; sfx.roar(); p.r.furs.forEach(f => f.visible = false); puff(p.x, p.y + 2, 3, 14, 2, '#f0e6cf'); banner(p.def.name + ' is a statue again', p.lives > 0 ? 'Waking back up…' : 'Out of lives', 2.2); }
  return true;
}
function special(p) {
  if (p.sp < 100) return; p.sp = 0; sfx.roar(); shake(.4); p.inv = Math.max(p.inv, 1.2);
  if (p.def.id === 'thump') { p.a.charge = .85; p.hitSet = new Set(); if (p.st === 'climb') { p.st = 'air'; p.vy = 8; } }
  else if (p.def.id === 'pudge') { p.a.roar = .7; act(p, 'dig', p.x); }
  else { p.a.roar = .7; for (let i = 0; i < 70; i++) { const a = rnd(6.28), v = rnd(8, 20); spark.add(p.x, chest(p), 3, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(0, 5), s: rnd(.4, .9), gr: 0, m: rnd(.4, .8), a: 1, c: '#ffc53a' }); } act(p, 'k', p.x, chest(p), 5.2, 2, { max: 9, noItems: true }); }
}
function stepPlayer(p, dt) {
  if (p.remote) return stepRemote(p, dt);
  const i = p.in, d = p.def, a = p.a; a.time += dt; p.inv -= dt; p.cd -= dt; a.hurt -= dt; a.roar -= dt; a.punch = Math.max(0, a.punch - dt / d.rate * .85);
  const pj = i.j && !p.pv.j, pa = i.a && !p.pv.a, ps = i.s && !p.pv.s; p.pv = { j: i.j, a: i.a, s: i.s };
  if (p.out) return;
  if (p.st === 'ko') {
    p.koT -= dt; p.vy -= GRAV * dt; p.y += p.vy * dt; if (p.y < 0) { if (p.vy < -8) { sfx.land(); shake(.3); puff(p.x, .4, 3, 8, 1.5, '#cbb79a'); } p.y = 0; p.vy = 0; } p.z = damp(p.z, 5, 3, dt); p.r.tilt.rotation.x = damp(p.r.tilt.rotation.x, -1.45, 4, dt); p.yaw = damp(p.yaw, .5, 4, dt);
    if (p.koT <= 0) { if (p.lives > 0) { p.hp = 100; p.sp = Math.max(p.sp, 40); place(p, p.x); } else p.out = true; }
  } else {
    if (i.x && a.charge <= 0) p.face = Math.sign(i.x);
    if (ps) special(p);
    if (a.hold > 0) { const h0 = a.hold; a.hold -= dt; if (h0 > .12 && a.hold <= .12) { sfx.gulp(); p.hp = Math.min(100, p.hp + p.meal); p.sp = Math.min(100, p.sp + 6); pop(p.x, p.y + 6, p.z, 'Gulp +' + p.meal, 'good'); } }
    if (a.charge > 0) {
      a.charge -= dt; p.vx = p.face * 27; if (p.st === 'climb') p.st = 'air'; dust.add(p.x - p.face * 1.5, p.y + .4, 3, { vy: 2, s: 1.5, m: .6 }); p.chT = (p.chT || 0) - dt; if (p.chT <= 0) { p.chT = net ? .08 : 0; act(p, 'k', p.x + p.face * 2, p.y + 2.2, 1.9, 2, { max: 2, noItems: true }); } if (p.x < -L / 2 - 5 || p.x > L / 2 + 5) a.charge = 0;
    } else if (p.st === 'climb') { p.vx = damp(p.vx, i.x * d.climb * .85, 14, dt); p.vy = damp(p.vy, i.y * d.climb, 14, dt); }
    else p.vx = damp(p.vx, i.x * d.speed, p.st === 'ground' ? 12 : 5, dt);

    if (p.st === 'climb') {
      const b = p.on; if (!b || b.dead || b.fall > .5) { p.st = 'air'; p.on = null; p.side = 0; p.vy = 5; }
      else {
        p.y += p.vy * dt; p.turn = (p.turn || 0) - dt;
        // round the corner: past the edge of the front goes to the side, back toward the wall returns to the front
        if (p.side) { p.vx = 0; p.x = damp(p.x, sideX(b, p.side), 14, dt); if (i.x === -p.side && !i.a && p.turn <= 0) { p.side = 0; p.turn = .3; p.x = p.x < b.x ? b.x0 + 1.1 : b.x1 - 1.1; } }
        else { p.x += p.vx * dt; const o = p.x < b.x0 + 1.1 ? -1 : p.x > b.x1 - 1.1 ? 1 : 0; p.x = clamp(p.x, b.x0 + 1.1, b.x1 - 1.1); if (o && i.x === o && !i.a && p.turn <= 0) { p.side = o; p.turn = .3; } }
        if (p.y > b.top - 1.6 && i.y > 0) { p.st = 'air'; p.vy = 13; p.y = Math.max(p.y, b.top - 1.6); p.mount = b; p.mx = p.side ? p.side < 0 ? b.x0 + 1.2 : b.x1 - 1.2 : null; p.on = null; p.side = 0; }
        else if (p.y <= 0) { p.y = 0; p.st = 'ground'; p.on = null; p.side = 0; }
        else if (pj) { const sd = p.side; p.st = 'air'; p.on = null; p.side = 0; p.vy = i.y < 0 ? 0 : d.jump * .72; p.vx = (i.x || sd) * d.speed * 1.35; p.noGrab = .35; sfx.jump(); }
      }
    } else if (p.st === 'ground') {
      p.x += p.vx * dt;
      if (p.on) { const b = p.on; if (b.dead || b.fall > .5 || p.x < b.x0 - .5 || p.x > b.x1 + .5) { p.st = 'air'; p.vy = 0; p.on = null; } else { p.y = b.top - b.sink; if (i.y < 0 && !pa) { p.st = 'climb'; p.y = b.top - 2.2; p.vy = 0; p.x = clamp(p.x, b.x0 + 1.1, b.x1 - 1.1); } } }
      else if (i.y > 0) { const b = under(p.x); const n = !b && beside(p.x); if (b && !b.fall) { p.st = 'climb'; p.on = b; p.y = .3; p.side = 0; } else if (n) { p.st = 'climb'; p.on = n[0]; p.side = n[1]; p.y = .3; } }
      if (pj && p.st === 'ground') { p.st = 'air'; p.vy = d.jump; p.on = null; p.noGrab = .2; sfx.jump(); puff(p.x, p.y + .2, p.z, 4, 1, '#cbb79a'); }
    } else {
      p.noGrab = (p.noGrab || 0) - dt; const oy = p.y; p.vy -= GRAV * dt * (i.j && p.vy > 0 ? .8 : 1); p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.mount && p.mx != null) p.x = damp(p.x, p.mx, 7, dt);
      const b = under(p.x), nb = !b && i.y > 0 && p.noGrab <= 0 && !p.mount && beside(p.x);
      if (nb && p.y > .2 && p.y < nb[0].top - 1.6) { p.st = 'climb'; p.on = nb[0]; p.side = nb[1]; p.vy = 0; }
      else if (b && !b.fall && p.vy <= 0 && oy >= b.top - .3 && p.y <= b.top) { p.y = b.top; p.st = 'ground'; p.on = b; land(p, b); }
      else if (b && !b.fall && i.y > 0 && p.noGrab <= 0 && !p.mount && p.y < b.top - 1.6 && p.y > .2) { p.st = 'climb'; p.on = b; p.vy = 0; p.x = clamp(p.x, b.x0 + 1.1, b.x1 - 1.1); }
      else if (p.y <= 0) { p.y = 0; p.st = 'ground'; land(p); }
      if (p.vy < 0) p.mount = null;
    }
    p.x = clamp(p.x, -L / 2 - 8, L / 2 + 8);
    const ub = under(p.x), tz = p.st === 'climb' ? p.side ? -.7 : 1.15 : p.on ? -2.2 : p.st === 'air' && ub && p.y > ub.top - 1.4 ? -2.0 : 2.7; p.z = damp(p.z, tz, p.st === 'air' ? 8 : 12, dt);
    if (pa || (i.a && p.cd <= -.08)) if (p.cd <= 0 && a.charge <= 0 && a.hold <= 0) {
      p.cd = d.rate; a.punch = 1; p.hits++; sfx.swing(); let dx = i.x, dy = i.y, hx, hy; const cl = p.st === 'climb';
      if (cl) { if (p.side) { dx = 0; hx = p.x - p.side * 2.2; } else hx = p.x + dx * 2.3; hy = chest(p) + dy * 2.5 + (dx ? .3 : .4); a.fist = dx > 0 ? 0 : dx < 0 ? 1 : 1 - a.fist; }
      else { a.fist = 1 - a.fist; if (p.on && (dy < 0 || (!dx && !dy) || dx)) { hx = p.x + dx * 1.4; hy = p.y - 1.4; dy = -1; } else { hx = p.x + p.face * 2.3; hy = p.y + (dy > 0 ? 4.8 : 2.0); } }
      a.pdx = cl ? dx : 0; a.pdy = dy;
      const hit = (!p.on && grabFolk(p, hx, hy - .6, 1.5)) || act(p, 'k', hx, hy, 1.35, d.power, { max: d.power > 1 ? 2 : 1 }); if (p.on && !cl) act(p, 'k', p.x + p.face * 2.4, p.y + 2.6, 1.7, d.power, { max: .5 }); if (hit) { p.vx *= .4; if (!net) slow = .035; }
    }
  }
  pose(p, dt);
}
function pose(p, dt) {
  const a = p.a, i = p.in;
  const mv = p.st === 'climb' ? Math.hypot(p.vx, p.vy) : Math.abs(p.vx); a.state = p.st; a.moving = mv > .8 ? 1 : 0; a.vy = p.vy; a.look = clamp(-i.x, -1, 1); a.phase += dt * mv * (p.st === 'climb' ? 1.5 : 1.15);
  const ty = p.st === 'climb' && a.hold > 0 && !p.side ? .75 : p.st === 'climb' ? Math.PI + (p.side || 0) * 1.25 : p.face * 1.12; if (p.st !== 'ko') { if (p.st === 'climb' && p.yaw < 0) p.yaw += Math.PI * 2; if (p.st !== 'climb' && p.yaw > Math.PI && ty < 0) p.yaw -= Math.PI * 2; p.yaw = damp(p.yaw, ty, 13, dt); }
  const g = p.r.root; g.position.set(p.x, p.y + (p.on ? .05 : .1), p.z); g.rotation.y = p.yaw; g.visible = p.st === 'ko' || p.inv <= .6 || Math.floor(p.inv * 14) % 3 !== 0;
  for (const m of p.r.mats) { m.emissive.set('#ff2a10'); m.emissiveIntensity = a.hurt > 0 ? .7 : 0; }
  if (a.hold > .12) { const h = p.held ||= new THREE.Mesh(pers(0), vMat); h.geometry = pers(p.look2 || 0); h.visible = true; h.scale.setScalar(a.hold < .3 ? .75 : 1); const el = p.r.elbows[a.fist]; if (h.parent !== el) el.add(h); h.position.set(0, -.75, .45); h.rotation.set(Math.PI - .4, 0, Math.sin(a.time * 40) * .25); } else if (p.held) p.held.visible = false;
  animate(p.r, a, dt);
}
// another player's monster: glide to where they say it is
function stepRemote(p, dt) {
  const a = p.a; a.time += dt; p.inv -= dt; a.hurt -= dt; a.roar -= dt; a.hold -= dt; a.punch = Math.max(0, a.punch - dt / p.def.rate * .85); p.r.root.visible = !p.out;
  if (!p.n) return; const n = p.n; n.x += n.vx * dt; if (p.st === 'climb' || p.st === 'air') n.y += n.vy * dt; const far = Math.abs(n.x - p.x) > 12; p.x = far ? n.x : damp(p.x, n.x, 13, dt); p.y = Math.max(0, damp(p.y, n.y, 13, dt)); p.z = damp(p.z, n.z, 12, dt); p.vx = n.vx; p.vy = n.vy;
  p.r.tilt.rotation.x = damp(p.r.tilt.rotation.x, p.st === 'ko' ? -1.45 : 0, p.st === 'ko' ? 4 : 20, dt); p.r.furs.forEach(f => f.visible = p.st !== 'ko'); if (p.st === 'ko') p.yaw = damp(p.yaw, .5, 4, dt); if (a.charge > 0) dust.add(p.x - p.face * 1.5, p.y + .4, 3, { vy: 2, s: 1.5, m: .6 });
  p.out ? p.r.root.visible = false : pose(p, dt);
}
function land(p, b) { const v = -p.vy; p.vy = 0; if (v < 9) return; sfx.land(); shake(Math.min(.35, v * .012)); puff(p.x, p.y + .3, p.z, 7, 1.3, '#cbb79a', 5); if (!b) act(p, 'stomp', p.x); else if (v > 19) act(p, 'k', p.x, p.y - 1.4, .9, 1, { noItems: true }); }

// ---------- enemies ----------
const KINDS = { fire: { hp: 3, v: 7, rx: 2.4, ry: 1.6, shot: 'water', rate: 1.7, pts: 300 }, tractor: { hp: 3, v: 5, rx: 2, ry: 1.6, shot: 'bale', rate: 2.6, pts: 250 }, pickup: { hp: 2, v: 11, rx: 2, ry: 1.2, shot: 'net', rate: 2.1, pts: 200 }, copter: { hp: 2, v: 8, rx: 1.8, ry: 1.3, air: 1, shot: 'dart', rate: 1.8, pts: 400 }, plane: { hp: 1, v: 17, rx: 2.2, ry: 1.5, air: 1, shot: 'dust', rate: .7, pts: 500 } };
function spawn() {
  const pool = ['pickup', 'fire']; if (level > 0 || T > 30) pool.push('tractor', 'copter'); if (level > 0) pool.push('plane'); const k = pick(pool), K = KINDS[k], s = Math.random() < .5 ? -1 : 1, g = new THREE.Group(), m = veh(k), T0 = pick(players.filter(p => !p.out)); g.add(m);
  const f = { id: uid++, k, ...K, g, x: (T0 ? T0.x : camX) + s * 34, y: 1, z: K.air ? 4 : rnd(6.4, 9.5), d: -s, t: rnd(1, 2), hx: rnd(8, 13) * s, gap: rnd(-1.5, 1.5) };
  if (k === 'copter') { f.rot = veh('rotor'); f.rot.position.y = 1.45; g.add(f.rot); f.y = 14; } if (k === 'plane') { f.rot = veh('prop'); f.rot.position.x = 2.25; g.add(f.rot); f.y = clamp((players.find(p => !p.out)?.y || 0) + 9, 11, 21); }
  addFoe(f);
}
function addFoe(f) { world.add(f.g); foes.push(f); if (f.k === 'fire') for (let i = 0; i < 4; i++) tone(i % 2 ? 660 : 880, i % 2 ? 660 : 880, .22, .07, 'square', i * .24);
}
function hurtFoe(f, n, p) { if (f.dead || f.flash > .12) return; f.hp -= n; f.flash = .22; f.g.position.y += .3; sfx.crack(); puff(f.x, f.y, f.z + 1, 4, 1, '#ddd'); if (f.hp <= 0) { f.dead = 1; f.vy = rnd(9, 15); f.vx = rnd(6, 14) * (Math.sign(f.x - p.x) || 1); addScore(f.pts); gain(p, 14); pop(f.x, f.y + 2, f.z, '+' + f.pts); boom(f.x, f.y, f.z, 1); } }
const SHOT = { water: [() => new THREE.MeshStandardMaterial({ color: '#6fc8f5', roughness: .05, transparent: true, opacity: .8, emissive: '#2a86c0', emissiveIntensity: .5 }), () => ball(.42, 18), 7], bale: [() => new THREE.MeshStandardMaterial({ color: '#e3b84a', roughness: 1 }), () => cyl(.55, .55, .9, 20).rotateX(1.57), 11], net: [() => new THREE.MeshStandardMaterial({ color: '#c98a4a', roughness: .5 }), () => new THREE.TorusGeometry(.34, .17, 12, 24), 7], dart: [() => new THREE.MeshStandardMaterial({ color: '#ff5a3a', roughness: .3, emissive: '#ff3a1a', emissiveIntensity: .8 }), () => new THREE.ConeGeometry(.2, 1, 14).rotateX(1.57), 7], dust: [() => new THREE.MeshStandardMaterial({ color: '#ffd84a', roughness: .5 }), () => new THREE.CapsuleGeometry(.34, .5, 6, 16), 11] }, SC = {};
const shotMesh = k => { const S = SC[k] ||= { m: SHOT[k][0](), g: SHOT[k][1]() }, m = new THREE.Mesh(S.g, S.m); m.castShadow = true; world.add(m); return m; };
function shoot(f, q) { const m = shotMesh(f.shot), s = { id: uid++, k: f.shot, x: f.x + f.d * (f.air ? 1.5 : 1), y: f.y + (f.air ? -.6 : 1.8), z: f.z, m, dmg: SHOT[f.shot][2], g: f.shot === 'dart' ? 0 : 15, t: 0 }; const dx = q.x + q.vx * .3 - s.x, dy = q.y + 2.4 - s.y, dz = q.z - s.z; if (f.shot === 'dust') { s.vx = f.d * 7; s.vy = 0; s.vz = -1.5; } else { const time = Math.max(.5, Math.hypot(dx, dy) / (f.shot === 'dart' ? 13 : 14.5)); s.vx = dx / time; s.vy = (dy + .5 * s.g * time * time) / time; s.vz = dz / time; } shots.push(s); sfx.shoot(); }
function stepFoes(dt) {
  const live = players.filter(p => !p.out && p.st !== 'ko');
  for (const f of foes) {
    f.flash = (f.flash || 0) - dt; if (f.rot) f.k === 'copter' ? f.rot.rotation.y += dt * 32 : f.rot.rotation.x += dt * 40;
    if (f.dead) { f.vy -= 30 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += 4 * dt; f.g.rotation.z += 6 * dt; f.g.rotation.x += 3 * dt; if (Math.random() < .5) dust.add(f.x, f.y, f.z, { s: 1, c: '#3b3734', m: .8 }); if (f.y < -1) { boom(f.x, .5, f.z, .6); f.gone = 1; } }
    else if (guest()) { f.x += (f.nv || 0) * dt; f.x = damp(f.x, f.nx, 9, dt); f.y = damp(f.y, f.ny, 9, dt); f.z = f.nz; if (f.k === 'copter') f.g.rotation.z = -(f.nv || 0) * .03; }
    else {
      const q = live.sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x))[0], tx = (q ? q.x : 0) + f.hx;
      if (f.k === 'plane') { f.x += f.d * f.v * dt; f.life = (f.life || 0) + dt; if (f.life > 5) f.gone = 1; f.g.rotation.x = Math.sin(T * 2) * .15; }
      else { const v = clamp((tx - f.x) * 1.2, -f.v, f.v); f.vv = damp(f.vv || 0, v, 3, dt); f.x += f.vv * dt; if (q) f.d = Math.sign(q.x - f.x) || 1; if (f.k === 'copter') { f.y = damp(f.y, clamp((q ? q.y : 6) + 6.5 + f.gap, 7, 24) + Math.sin(T * 1.7) * .5, 1.2, dt); f.g.rotation.z = -f.vv * .03; } else { f.y = 1; for (const o of foes) if (o !== f && !o.air && !o.dead && Math.abs(o.x - f.x) < 4.5) f.x += Math.sign(f.x - o.x || 1) * dt * 5; if (Math.abs(f.vv) > 3 && Math.random() < .2) dust.add(f.x, .3, f.z, { s: .6, vy: 1, m: .6 }); } }
      f.t -= dt; if (q && f.t <= 0 && Math.abs(f.x - q.x) < 21) { f.t = f.rate * rnd(.85, 1.3) * (1.7 - Math.min(.95, level * .17)); shoot(f, q); }
    }
    const yw = f.d > 0 ? 0 : Math.PI; f.yaw = damp(f.yaw ?? yw, yw, 7, dt); f.g.rotation.y = f.yaw; f.g.position.set(f.x, f.air || f.dead ? f.y : 0, f.z); f.g.scale.setScalar(1.12 + (f.flash > 0 ? .1 : 0)); if (f.gone) world.remove(f.g);
  }
  foes = foes.filter(f => { if (f.gone) gone.add(f.id); return !f.gone; });
  for (const s of shots) {
    s.t += dt; s.vy -= s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.m.position.set(s.x, s.y, s.z); if (s.k === 'dart') s.m.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz); else { s.m.rotation.x += dt * 5; s.m.rotation.z += dt * 4; } if (s.k === 'water' && Math.random() < .7) dust.add(s.x, s.y, s.z, { s: .5, c: '#bfe8fb', m: .35, gr: .5 });
    for (const p of live) if (!p.remote && !s.dead && Math.abs(s.x - p.x) < 1.25 && s.y > p.y + .1 && s.y < p.y + 4.9 && Math.abs(s.z - p.z) < 1.9) { s.dead = 1; if (guest()) act(p, 'sx', s.id); if (damage(p, s.dmg) && s.k === 'water' && p.st === 'climb') { p.y = Math.max(0, p.y - 1); } puff(s.x, s.y, s.z, 5, 1, s.k === 'water' ? '#bfe8fb' : s.k === 'dust' ? '#ffe27a' : '#e8d5b0', 4); }
    if (s.y < .2 || s.t > 6) { if (s.k === 'dust') puff(s.x, .6, s.z, 9, 2, '#ffe27a', 4); s.dead = 1; } if (s.dead) { gone.add(s.id); world.remove(s.m); }
  }
  shots = shots.filter(s => !s.dead);
}
function stepWorld(dt) {
  for (const b of blds) {
    b.sink = 0; if (b.dead) continue; b.rumble -= dt; let ox = b.rumble > 0 ? Math.sin(T * 70) * .05 : 0;
    if (b.fall) {
      b.fall += dt; const q = Math.max(0, b.fall - .7); ox = Math.sin(T * 60) * .13; b.sink = 7 * q * q; b.group.position.y = -b.sink; b.group.rotation.z = Math.sin(b.x * 9) * .07 * Math.min(1, q); if (q > 0 && !b.snd) { b.snd = 1; sfx.fall(); } if (q > 0) { shake(dt * 2.2); for (let i = 0; i < 3; i++) { puff(b.x + rnd(-b.w / 2, b.w / 2), rnd(.3, 2.5), 1, 1, 3.4, '#cdbb9d', 7); bricks.add(b.x + rnd(-b.w / 2, b.w / 2), rnd(1, 4), .6, b.color, .7, 8); } }
      if (b.sink > b.h + 1) { b.dead = true; const n = 500 + b.rows * 100; addScore(n); pop(b.x, 4, 3, '+' + n); b.dispose(); world.add(rubble(b)); items = items.filter(i => i.b !== b); players.forEach(p => { if (!p.remote) p.sp = Math.min(100, p.sp + 12); }); left(); }
    }
    b.group.position.x = b.x + ox;
  }
  for (const i of items) { i.t += dt; i.m.scale.setScalar(Math.min(1, i.t * 4) * (1.1 + Math.sin(T * 5) * .06)); if (i.k === 'person') { i.m.rotation.set(0, Math.sin(T * 3 + i.x) * .3, Math.sin(T * 9 + i.x) * .12); if (i.out && i.t > 8 && !guest()) { i.off = 1; i.m.removeFromParent(); } } else i.m.rotation.y = Math.sin(T * 2) * .5; if (i.k === 'wire' && Math.random() < .25) spark.add(i.x + .4, i.y - .6, .3, { vx: rnd(-3, 3), vy: rnd(0, 4), g: 12, s: .22, gr: 0, m: .3, a: 1, c: '#9fe8ff' }); if (i.k === 'chili' && Math.random() < .12) dust.add(i.x, i.y + .4, .1, { vy: 1.4, s: .4, c: '#ff9a6a', m: .7, a: .4 }); }
  items = items.filter(i => !i.off); folkT -= dt; if (mode === 'play' && folkT <= 0) { folkT = rnd(1.4, 3.2); const b = pick(blds.filter(b => !b.dead)); if (b && Math.abs(b.x - camX) < 30) runner(b.x + rnd(-b.w / 3, b.w / 3)); }
  winT -= dt; if (mode === 'play' && winT <= 0 && !guest()) { winT = rnd(1.6, 3.4); const b = pick(blds.filter(b => !b.dead && !b.fall)), c = b && pick(b.cells.filter(c => c.r > 0 && !items.some(i => i.b === b && i.c === c.i))); if (c && items.filter(i => i.k === 'person').length < 7) drop(b, c, 'person'); }
  scen?.userData.bob?.forEach((o, i) => { o.rotation.z = Math.sin(T * .8 + i) * .05; o.position.x += dt * .5; });
  if (wx) { const u = wx.material.uniforms; u.t.value = T; u.x.value = camX; u.h.value = renderer.domElement.height; }
  if (town.wx === 'rain') { flashT -= dt; const k = flashT < .3 && flashT > 0 ? Math.max(0, Math.sin(flashT * 40)) * 3 : 0; hemi.intensity = town.amb * .75 + k; if (flashT <= 0) { flashT = rnd(6, 13); sfx.thunder(); } }
  for (const f of folk) { f.t += dt; f.m.position.x += f.d * f.v * dt; f.m.position.y = .1 + Math.abs(Math.sin(f.t * 13)) * .22; f.m.rotation.z = Math.sin(f.t * 13) * .12; if (Math.abs(f.m.position.x - camX) > 40) { f.gone = 1; world.remove(f.m); } } folk = folk.filter(f => !f.gone);
  scen?.userData.turbines.forEach((t, i) => t.rotation.z += dt * (.5 + i * .06)); skyMat.uniforms.t.value = T;
}
const alive = () => blds.filter(b => !b.dead).length;
const left = () => { const n = alive(); $('#left').textContent = `${town.n}: ${n} building${n === 1 ? '' : 's'} left`; };

// ---------- flow ----------
const chosen = [];
function startLevel(n, keep, sd) {
  seed = sd ?? Math.floor(Math.random() * 1e9); run++; level = n; loadTown(n); T = 0; spawnT = 6; clearT = 0; players.forEach((p, i) => { world.add(p.r.root); if (p.remote) { p.r.tilt.rotation.set(0, 0, 0); if (keep) p.out = false; p.face = 1; p.x = -L / 2; return; } if (keep && p.out) { p.out = false; p.lives = 1; p.hp = 100; } if (keep) p.hp = Math.min(100, p.hp + 35); place(p, -L / 2 - 4 + i * 5 + (i ? 0 : 1)); p.face = 1; }); camX = me().x; left(); addScore(0); banner(town.n, 'Knock down every building', 2.8); sfx.roar();
}
const me = () => players.find(p => !p.remote) || players[0];
function showPlay() { $('#quit').hidden = true; $('#menu').hidden = true; $('#over').hidden = true; $('#hud').hidden = false; $('#pause').hidden = false; $('#pause').textContent = net ? 'Leave' : 'Pause'; $('#touch').hidden = !touch; mode = 'play'; paused = false; }
function begin(two, n = 0) {
  audio(); twoP = two; if (two && sel[1] === sel[0]) sel[1] = (sel[0] + 1) % 3; clearWorld(); score = 0; players = [makePlayer(sel[0], 0)]; if (two) players.push(makePlayer(sel[1], 1)); showPlay(); startLevel(n);
}
function gameOver() { if (mode === 'over') return; mode = 'over'; const best = Math.max(score, +(store.get('rr-best') || 0)); store.set('rr-best', best); $('#over h2').textContent = 'Back to the roadside'; $('#over p').textContent = `Score ${score.toLocaleString()} in town ${level + 1}. Best ${best.toLocaleString()}.`; $('#again').textContent = net ? 'Back to the lobby' : 'Play again'; $('#again').hidden = guest(); if (guest()) $('#over p').textContent += ' Waiting for the host.'; $('#over').hidden = false; $('#touch').hidden = true; $('#pause').hidden = true; }
let lineup = [];
function menu() {
  mode = 'menu'; $('#quit').hidden = true; $('#over').hidden = true; $('#hud').hidden = true; $('#touch').hidden = true; $('#pause').hidden = true; $('#menu').hidden = false; level = 0; loadTown(0); lineup = MONSTERS.map((m, i) => { const p = makePlayer(i, 0); p.r.root.position.set((i - 1) * 4.7, .1, 4.6); p.r.root.rotation.y = -(i - 1) * .22; p.r.root.visible = true; p.r.tilt.rotation.set(0, 0, 0); p.r.furs.forEach(f => f.visible = true); p.r.mats.forEach(q => q.emissiveIntensity = 0); world.add(p.r.root); return p; }); drawPicks();
}
function drawPicks() { const mine = net ? roster.find(r => r[0] === mePid)?.[1] : sel[0], tag = i => { if (!net) return ''; const r = roster.find(r => r[1] === i); return r ? r[0] === mePid ? 'You' : 'Friend' : 'Open'; }; $('#picks').innerHTML = MONSTERS.map((m, i) => `<button data-i="${i}" aria-pressed="${mine === i}" class="${mine === i ? 's0' : tag(i) === 'Friend' ? 's1' : ''}">${net ? `<em>${tag(i)}</em>` : ''}<div class="slab">${m.name}</div><span>${m.what}</span><span class="blurb">${m.blurb}</span></button>`).join(''); }
$('#picks').onclick = e => { const b = e.target.closest('button'); if (!b) return; audio(); if (net) { want = +b.dataset.i; if (host && !roster.some(r => r[1] === want)) roster.find(r => r[0] === mePid)[1] = want; } sel[0] = +b.dataset.i; lineup[sel[0]].a.roar = .9; sfx.roar(); drawPicks(); };
$('#keys').innerHTML = touch ? 'Push the stick up at a wall to climb. Smash windows, grab people and snacks to heal, avoid the sparks.' : '<b>Move and climb</b> arrows or WASD &nbsp; <b>Smash</b> F or J &nbsp; <b>Jump</b> space or G &nbsp; <b>Special</b> H or K<br>Two players: <b>P1</b> WASD, F, G, H &nbsp; <b>P2</b> arrows, comma, period, slash<br>Smash next to people to grab and eat them for health. Climb the front or the sides.';
$('#one').onclick = () => begin(false); $('#two').onclick = () => begin(true); $('#again').onclick = () => net ? lobby() : menu(); if (touch) $('#two').hidden = true;
const setMute = () => { $('#mute').textContent = muted ? 'Sound off' : 'Sound on'; if (master) master.gain.value = muted ? 0 : .5; }; $('#mute').onclick = e => { muted = !muted; store.set('rr-mute', muted ? '1' : '0'); audio(); setMute(); e.currentTarget.blur(); }; setMute();
const setPause = v => { if (mode !== 'play' || net) return; paused = v; $('#quit').hidden = !v; $('#pause').textContent = v ? 'Resume' : 'Pause'; $('#ban').classList.toggle('on', v); if (v) { clearTimeout(banT); $('#ban h2').textContent = 'Paused'; $('#ban p').textContent = ''; } }; $('#quit').onclick = () => { paused = false; players = []; $('#ban').classList.remove('on'); menu(); panel('start'); };
$('#pause').onclick = e => { if (net) return leave(); setPause(!paused); e.currentTarget.blur(); };

// ---------- input ----------
const K = {}; const GAME = /^(Arrow|Space|Key[WASDFGHJK]$|Comma|Period|Slash)/;
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (mode === 'play' && GAME.test(e.code)) e.preventDefault(); K[e.code] = 1; if (e.code === 'Escape' || e.code === 'KeyP') setPause(!paused); }); addEventListener('keyup', e => K[e.code] = 0); addEventListener('blur', () => { for (const k in K) K[k] = 0; if (mode === 'play') setPause(true); });
const tc = { x: 0, y: 0, a: 0, j: 0, s: 0 }, stick = $('#stick'), nub = $('#stick i');
const mv = e => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.left - 65) / 50, y = (e.clientY - r.top - 65) / 50, m = Math.max(1, Math.hypot(x, y)); nub.style.transform = `translate(${x / m * 38}px,${y / m * 38}px)`; tc.x = Math.abs(x) > .35 ? Math.sign(x) : 0; tc.y = Math.abs(y) > .4 ? -Math.sign(y) : 0; };
stick.onpointerdown = e => { stick.setPointerCapture(e.pointerId); mv(e); }; stick.onpointermove = e => { if (e.buttons || e.pressure) mv(e); }; stick.onpointerup = stick.onpointercancel = () => { tc.x = tc.y = 0; nub.style.transform = ''; };
for (const [id, k] of [['#tA', 'a'], ['#tJ', 'j'], ['#tS', 's']]) { const b = $(id); b.onpointerdown = e => { b.setPointerCapture(e.pointerId); tc[k] = 1; }; b.onpointerup = b.onpointercancel = () => tc[k] = 0; }
const o = (...k) => k.some(c => K[c]) ? 1 : 0;
function readInput() {
  const A = { x: o('KeyD') - o('KeyA'), y: o('KeyW') - o('KeyS'), a: o('KeyF'), j: o('KeyG'), s: o('KeyH') }, B = { x: o('ArrowRight') - o('ArrowLeft'), y: o('ArrowUp') - o('ArrowDown'), a: o('Comma'), j: o('Period'), s: o('Slash') };
  if (!net && players[1]) { players[0].in = A; players[1].in = B; } else if (me()) me().in = { x: clamp(A.x + B.x + tc.x, -1, 1), y: clamp(A.y + B.y + tc.y, -1, 1), a: A.a || B.a || tc.a || o('KeyJ'), j: A.j || B.j || tc.j || o('Space'), s: A.s || B.s || tc.s || o('KeyK') };
}

// ---------- HUD, camera, loop ----------
const pls = [...document.querySelectorAll('.pl')].map(e => ({ box: e, n: e.querySelector('b'), l: e.querySelector('.lv'), h: e.querySelector('.hp i'), sb: e.querySelector('.sp'), s: e.querySelector('.sp i'), t: e.querySelector('small') }));
function hud() { const ps = [...players].sort((a, b) => !!a.remote - !!b.remote); pls.forEach((u, i) => u.box.hidden = !ps[i]); ps.slice(0, 3).forEach((p, i) => { const u = pls[i]; u.n.textContent = p.def.name + (net && !p.remote ? ' (you)' : ''); u.l.textContent = 'Lives ' + Math.max(0, p.lives); u.h.style.width = p.hp + '%'; u.s.style.width = p.sp + '%'; u.sb.classList.toggle('full', p.sp >= 100); u.t.textContent = p.sp >= 100 ? 'Special ready' : ''; }); }
function camera(dt) {
  const asp = cam.aspect; trauma = Math.max(0, trauma - dt * 1.5); const s = trauma * trauma * .9, sx = Math.sin(T * 61) * s, sy = Math.sin(T * 47 + 2) * s;
  if (mode === 'menu' || mode === 'lobby') { const d = Math.max(19, 23 / Math.min(asp, 1.6)); cam.position.set(Math.sin(T * .25) * 1.2, 3.4, 4.6 + d); cam.lookAt(0, 2.3, 4); camX = 0; }
  else {
    const mine = net && me(), q = mine && !mine.out ? [mine] : net ? players.filter(p => !p.out).slice(0, 1) : players.filter(p => !p.out); if (q.length) { const xs = q.map(p => p.x), ys = q.map(p => p.y), mx = (Math.min(...xs) + Math.max(...xs)) / 2, sp = Math.max(...xs) - Math.min(...xs), my = Math.max(...ys); camX = damp(camX, clamp(mx, -L / 2 + 4, L / 2 - 4), 4, dt); camY = damp(camY, 5.7 + my * .5, 3, dt); const wide = Math.max(29, sp + 15); camZ = damp(camZ, Math.max(27, wide / (2 * Math.tan(cam.fov * Math.PI / 360) * Math.max(.62, asp))) + my * .28, 3, dt); }
    cam.position.set(camX + sx, camY + 1.8 + sy, camZ + 4); cam.lookAt(camX + sx * .6, camY - .4 + sy, 0);
  }
  sky.position.copy(cam.position); const f = Math.round(camX); sun.target.position.set(f, 8, 0); sun.position.set(f + town.az[0] * 55, 8 + town.az[1] * 55, town.az[2] * 55);
}
let last = 0, slowAvg = 16, frames = 0;
function update(dt) {
  T += dt; readInput(); for (const p of players) stepPlayer(p, dt); stepFoes(dt); stepWorld(dt);
  if (mode === 'play' && !guest()) {
    if (players.length && players.every(p => p.out)) return gameOver();
    spawnT -= dt; const cap = Math.min(7, 1.3 + level * .9 + players.length * .7 + T / 70); if (spawnT <= 0 && foes.filter(f => !f.dead).length < Math.floor(cap)) { spawn(); spawnT = rnd(2.5, 5) - Math.min(1.5, level * .2); }
    if (!alive()) { if (!clearT) { clearT = 4.2; sfx.win(); foes.forEach(f => { if (!f.dead) hurtFoe(f, 9, players[0]); }); addScore(1000 + level * 250); banner('Town flattened', `Bonus ${(1000 + level * 250).toLocaleString()}. Next stop: ${TOWNS[(level + 1) % TOWNS.length].n}`, 3.8); players.forEach(p => p.a.roar = 2); } clearT -= dt; if (clearT <= 0) startLevel(level + 1, true); }
  }
}
function frame(now) {
  requestAnimationFrame(frame); netTick(); const raw = Math.min(.1, (now - last) / 1000 || 0); last = now; let dt = Math.min(raw, 1 / 24);
  if (!paused) {
    if (mode === 'play' || mode === 'over') { if (slow > 0) { slow -= raw; dt *= .15; } update(dt); hud(); tune(); }
    else if (mode === 'menu' || mode === 'lobby') { T += dt; lineup.forEach(p => { p.a.time += dt; p.a.roar -= dt; animate(p.r, p.a, dt); }); stepWorld(dt); }
    dust.step(dt); spark.step(dt); bricks.step(dt); shards.step(dt);
  }
  if (mode !== 'load') { camera(raw); renderer.render(scene, cam); }
  // keep it smooth on slower machines by easing resolution down
  if (++frames > 60 && raw < .1) { slowAvg = lerp(slowAvg, raw * 1000, .03); if (slowAvg > 23 && ratio > .8) { ratio = Math.max(.8, ratio * .85); renderer.setPixelRatio(ratio); resize(); slowAvg = 16; frames = 0; } }
}
// ---------- online ----------
const r2 = v => Math.round(v * 100) / 100, N = (v, d = 0) => Number.isFinite(+v) ? +v : d, STS = ['ground', 'air', 'climb', 'ko'];
const packP = p => [r2(p.x), r2(p.y), r2(p.z), r2(p.vx), r2(p.vy), STS.indexOf(p.st), p.face, Math.round(p.hp), Math.round(p.sp), p.lives, p.out ? 1 : 0, p.hits, p.a.fist, p.a.pdx, p.a.pdy, p.a.charge > 0 ? 1 : 0, p.a.roar > 0 ? 1 : 0, p.a.hold > .12 ? r2(p.a.hold) : 0, p.look2 || 0, p.side || 0, p.inv > .6 ? 1 : 0];
function unpackP(p, d) {
  if (!Array.isArray(d)) return; const v = d.map(x => N(x)); p.n = { x: clamp(v[0], -200, 200), y: clamp(v[1], -5, 80), z: v[2], vx: v[3], vy: v[4] }; p.st = STS[v[5]] || 'ground'; p.face = v[6] < 0 ? -1 : 1; if (v[7] < p.hp - 1) p.a.hurt = .25; p.hp = clamp(v[7], 0, 100); p.sp = clamp(v[8], 0, 100); p.lives = v[9]; p.out = !!v[10];
  if (v[11] !== p.hits) { if (p.hits) { p.a.punch = 1; sfx.swing(); } p.hits = v[11]; p.a.fist = v[12] ? 1 : 0; } p.a.pdx = v[13]; p.a.pdy = v[14]; p.a.charge = v[15] ? .2 : 0; if (v[16] && p.a.roar <= 0) p.a.roar = .4; if (v[17]) { p.a.hold = v[17]; p.a.fist = v[12] ? 1 : 0; } p.look2 = clamp(Math.floor(v[18]), 0, 3); p.side = Math.sign(v[19]); if (v[20]) p.inv = Math.max(p.inv, .7);
}
const KN = Object.keys(KINDS), SN = Object.keys(SHOT), IN = ['pie', 'melon', 'corn', 'corndog', 'wire', 'chili', 'person'];
function myData() {
  const now = performance.now(); evLog = evLog.filter(e => now - e.t < 2500); const m = players.find(p => !p.remote), d = { ev: evLog.map(e => e.e), r: run, n: beatN = (beatN + 1) % 1e6 };
  if (m && (mode === 'play' || mode === 'over')) d.p = packP(m);
  if (!host) { d.w = want; return d; }
  Object.assign(d, { h: 1, ro: roster, m: mode });
  if (mode === 'play' || mode === 'over') Object.assign(d, { lv: level, sd: seed, sc: score, cl: clearT > 0 ? 1 : 0, b: blds.map(b => (b.dead ? 'D' : b.fall ? 'F' : 'A') + b.cells.map(c => Math.max(0, c.hp)).join('')),
    f: foes.filter(f => !f.dead || f.vy > 0).slice(0, 10).map(f => [f.id, KN.indexOf(f.k), r2(f.x), r2(f.y), r2(f.z), f.d, r2(f.k === 'plane' ? f.d * f.v : f.vv || 0), f.dead ? 1 : 0, f.flash > 0 ? 1 : 0]), s: shots.slice(-16).map(s => [s.id, SN.indexOf(s.k), r2(s.x), r2(s.y), r2(s.z), r2(s.vx), r2(s.vy), r2(s.vz)]), i: items.slice(-18).map(i => [i.id, IN.indexOf(i.k), blds.indexOf(i.b), i.c, i.look]) });
  return d;
}
function syncRoster() {
  // the host's list decides who plays which monster; one of each, so three at most
  const ids = new Set(roster.map(r => r[0])); players.filter(p => !ids.has(p.pid)).forEach(p => p.r.root.removeFromParent()); players = players.filter(p => ids.has(p.pid));
  for (const [pid, i] of roster) if (!players.some(p => p.pid === pid)) { const p = makePlayer(i, 0); p.pid = pid; p.remote = pid !== mePid; p.r.tilt.rotation.set(0, 0, 0); p.r.furs.forEach(f => f.visible = true); players.push(p); if (mode === 'play') { world.add(p.r.root); if (p.remote) p.x = -L / 2; else place(p, clamp(players[0].x, -L / 2, L / 2)); } }
}
let drawn = '', beatN = 0, tickT = 0;
function netTick() {
  if (!net) return; const now = performance.now(); if (now - tickT > 500) lastHost += now - tickT; tickT = now; // our own hiccup is not the host's fault
  mePid = net.id || mePid; if (!mePid) return; const ps = net.peers(), others = ps.filter(p => !p.me && p.d && typeof p.d === 'object');
  if (host) {
    if (!roster.length) roster = [[mePid, want]];
    for (const p of others) { if (p.d.h) continue; if (!roster.some(r => r[0] === p.id) && roster.length < 3) { const w = N(p.d.w), free = [w, 0, 1, 2].find(i => MONSTERS[i] && !roster.some(r => r[1] === i)); roster.push([p.id, free]); if (mode === 'play') banner(MONSTERS[free].name + ' joined', '', 1.6); }
      const r = roster.find(r => r[0] === p.id); if (r && mode === 'lobby' && MONSTERS[N(p.d.w)] && !roster.some(q => q[1] === N(p.d.w))) r[1] = N(p.d.w); peersSeen.set(p.id, now); }
    roster = roster.filter(r => r[0] === mePid || now - (peersSeen.get(r[0]) || 0) < 3000 && others.some(p => p.id === r[0]) || now - (peersSeen.get(r[0]) || 0) < 1500);
    if (mode === 'play') { syncRoster(); for (const o of others) { const p = players.find(p => p.pid === o.id); if (!p) continue; if (N(o.d.r) === run && o.d.p !== p.raw) { p.raw = o.d.p; unpackP(p, o.d.p); } hear(o, p); } for (const p of players) if (p.gain >= 1 && (p.gt = (p.gt || 0) + 1) > 8) { tell(p.pid, 'sp', p.gain); p.gain = 0; p.gt = 0; } }
  } else {
    const h = others.find(p => p.d.h);
    if (h) { if (h.d !== net.last) { net.last = h.d; lastHost = now; joined = true; try { fromHost(h, others); } catch (e) { console.warn(e); } } }
    if (now - lastHost > (joined ? 9000 : 12000)) { const j = joined; leave(); return say(j ? 'The host left the game.' : 'No game found with that code.'); }
    if (roster.length === 3 && !roster.some(r => r[0] === mePid) && h) { leave(); return say('That game already has three players.'); }
  }
  if (mode === 'lobby') { const k = JSON.stringify([roster, mePid]); if (k !== drawn) { drawn = k; drawPicks(); $('#lobmsg').textContent = host ? roster.length < 2 ? 'Give friends this code. You can also start now, and they can join mid-game.' : `${roster.length} of 3 players here.` : 'Pick an open monster. The host starts the game.'; } }
  if (now > sendT) { sendT = now + 55; net.set(myData()); }
}
function hear(o, p) { const l = Array.isArray(o.d.ev) ? o.d.ev : []; if (o.d === p.evRaw) return; p.evRaw = o.d; const S = p.evSeq ?? 0; for (const e of l) { if (!Array.isArray(e) || !(e[0] > (p.evSeq ?? S))) continue; p.evSeq = e[0]; const [, to, k, ...a] = e;
  if (host && to === 'h' && Object.hasOwn(ACTS, k)) { if (k === 'k') ACTS.k(p, N(a[0]), N(a[1]), clamp(N(a[2]), 0, 5.5), clamp(N(a[3]), 1, 2), { max: clamp(N(a[4]?.max, 1), .5, 9), noItems: !!a[4]?.noItems }); else ACTS[k](p, N(a[0])); }
  if (!host && to === mePid) { const m = me(); if (k === 'sp') m.sp = clamp(m.sp + N(a[0]), 0, 100); if (k === 'eat' && IN.includes(a[0])) eat(m, { k: a[0], x: N(a[1]), y: N(a[2]), look: clamp(Math.floor(N(a[3])), 0, 3) }); } } }
function fromHost(h, others) {
  const d = h.d; roster = (Array.isArray(d.ro) ? d.ro : []).filter(r => Array.isArray(r) && MONSTERS[r[1]]).slice(0, 3).map(r => [String(r[0]), r[1]]); const mine = roster.find(r => r[0] === mePid);
  if (d.m === 'lobby') { if (mode !== 'lobby') lobby(); return; }
  if (!mine || !Array.isArray(d.b)) return;
  if (d.m === 'play' && (mode !== 'play' || d.r !== runSeen)) { const cont = mode === 'play' && N(d.lv) > 0; if (!cont) players = []; mode = 'net'; syncRoster(); showPlay(); startLevel(clamp(Math.floor(N(d.lv)), 0, 999), cont, N(d.sd)); run = runSeen = d.r; const hp = players.find(p => p.pid === h.id); hp.evSeq = Math.max(0, ...(d.ev || []).map(e => N(e?.[0]))); }
  if (mode !== 'play') return; syncRoster(); score = N(d.sc); $('#score').textContent = score.toLocaleString();
  for (const o of others) { const p = players.find(p => p.pid === o.id); if (p && N(o.d.r) === run) { if (o.d.p !== p.raw) { p.raw = o.d.p; unpackP(p, o.d.p); } if (o === h) hear(o, p); } }
  d.b.forEach((s, i) => { const b = blds[i]; if (!b || b.dead || typeof s !== 'string') return; b.cells.forEach((c, k) => { const v = +s[k + 1]; if (v < c.hp && c.hp > 0) breakCell(b, c, c.hp - v, null); }); if (s[0] === 'F' && !b.fall) { b.fall = .001; shake(.5); banner('Timber!', b.type.n, 1.2); } if (s[0] === 'D' && !b.fall) { b.dead = true; b.dispose(); world.add(rubble(b)); left(); } });
  const see = new Set(); for (const a of (d.f || []).slice(0, 12)) { const [id, ki, x, y, z, dir, vv, dead, fl] = a.map(v => N(v)); see.add(id); const k = KN[ki]; if (!k || gone.has(id)) continue; let f = foes.find(f => f.id === id); if (!f) { if (dead) continue; const g = new THREE.Group(); g.add(veh(k)); f = { id, k, ...KINDS[k], g, x, y, z, d: dir, t: 9 }; if (k === 'copter') { f.rot = veh('rotor'); f.rot.position.y = 1.45; g.add(f.rot); } if (k === 'plane') { f.rot = veh('prop'); f.rot.position.x = 2.25; g.add(f.rot); } addFoe(f); } f.nx = x; f.ny = y; f.nz = z; f.nv = vv; f.d = dir < 0 ? -1 : 1; if (fl && !(f.flash > 0)) { f.flash = .22; sfx.crack(); } if (dead && !f.dead) { f.dead = 1; f.vy = rnd(9, 15); f.vx = rnd(6, 14) * (Math.random() < .5 ? 1 : -1); pop(f.x, f.y + 2, f.z, '+' + f.pts); boom(f.x, f.y, f.z, 1); } }
  for (const f of foes) if (!f.dead && !see.has(f.id)) { f.gone = 1; world.remove(f.g); }
  const sh = new Set(); for (const a of (d.s || []).slice(0, 20)) { const [id, ki, x, y, z, vx, vy, vz] = a.map(v => N(v)); sh.add(id); const k = SN[ki]; if (!k || gone.has(id) || shots.some(s => s.id === id)) continue; shots.push({ id, k, x, y, z, vx, vy, vz, m: shotMesh(k), dmg: SHOT[k][2], g: k === 'dart' || k === 'dust' && false ? 0 : 15, t: 0 }); sfx.shoot(); }
  for (const s of shots) if (!s.dead && !sh.has(s.id) && s.t > .3) { s.dead = 1; gone.add(s.id); world.remove(s.m); puff(s.x, s.y, s.z, 3, .7, '#ffffff'); }
  const it = new Set(); for (const a of (d.i || []).slice(0, 20)) { const [id, ki, bi, ci, lk] = a.map(v => N(v)); it.add(id); const b = blds[bi], c = b?.cells[ci], k = IN[ki]; if (!k || !c || b.dead || b.fall || items.some(i => i.id === id)) continue; drop(b, c, k, id, clamp(Math.floor(lk), 0, 3)); } items = items.filter(i => { if (it.has(i.id)) return true; i.m.removeFromParent(); return false; });
  if (d.cl && !clearT) { clearT = 1; sfx.win(); banner('Town flattened', `Next stop: ${TOWNS[(level + 1) % TOWNS.length].n}`, 3.8); players.forEach(p => p.a.roar = 2); }
  if (d.m === 'over') gameOver();
}
const say = t => { $('#lobmsg').textContent = t; };
function panel(n) { $('#start').hidden = n !== 'start'; $('#online').hidden = n === 'start'; $('#ask').hidden = n !== 'ask'; $('#room').hidden = n !== 'room'; $('#keys').hidden = n !== 'start'; if (n === 'ask') say(inClaude ? 'Up to 3 players. Friends need to be invited to this page, then they enter your code.' : 'Up to 3 players. Send friends this web address and your code.'); }
function lobby() { players = []; roster = roster.filter(r => r[0]); drawn = ''; menu(); mode = 'lobby'; panel('room'); $('#code').textContent = code; $('#launch').hidden = !host; }
async function open(c, h) { audio(); say(h ? 'Opening a game…' : 'Looking for that game…'); $('#mk').disabled = $('#jn').disabled = true; try { const n = await connect(c, h); net = n; host = h; code = c; roster = []; want = sel[0]; joined = false; runSeen = 0; lastHost = tickT = performance.now(); peersSeen.clear(); evLog = []; mePid = n.id || ''; lobby(); if (!h) say('Looking for that game…'); } catch (e) { say(e?.message && !e.code ? e.message : 'Could not connect. Try again.'); } $('#mk').disabled = $('#jn').disabled = false; }
function hostGame() { return open(newCode(), true); }
function joinGame(c) { c = c.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length !== 4) return say('Codes are four letters.'); return open(c, false); }
function launch() { if (!host) return; audio(); players = []; score = 0; mode = 'net'; syncRoster(); showPlay(); startLevel(0); }
function leave() { net?.leave(); net = null; host = false; roster = []; players = []; paused = false; menu(); panel('ask'); }
$('#on').onclick = () => { audio(); panel('ask'); }; $('#back').onclick = () => net ? leave() : panel('start'); $('#mk').onclick = hostGame; $('#jn').onclick = () => joinGame($('#cin').value); $('#cin').onkeydown = e => { if (e.key === 'Enter') joinGame(e.target.value); }; $('#launch').onclick = launch;
$('#copy').onclick = () => navigator.clipboard?.writeText(code).then(() => say('Code copied.'), () => say('Copy did not work. Read the code out instead.'));
// a hidden tab stops drawing, so the host keeps the town running from a timer
try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)']))); let lt = 0; w.onmessage = () => { if (!document.hidden || !net) { lt = 0; return; } const n = performance.now(), dt = lt ? Math.min(.2, (n - lt) / 1000) : .05; lt = n; netTick(); if (net && mode === 'play') for (let k = dt; k > 0; k -= .04) update(Math.min(k, .04)); }; } catch { /* no worker: the host tab must stay in front */ }

// hand progress to a newer version of the page, if one is published mid-game
window.claude?.hot?.snapshot?.(() => ({ mode: net ? 'menu' : mode, level, score, sel, twoP, lives: players.map(p => p.lives) }));
const boot = d => setTimeout(() => {
  if (d?.sel) sel = d.sel; menu(); panel('start');
  if (d?.mode === 'play') { begin(d.twoP, d.level); score = d.score; addScore(0); d.lives?.forEach((l, i) => { if (players[i]) players[i].lives = Math.max(1, l); }); setPause(true); }
  $('#load').remove(); requestAnimationFrame(frame);
}, 30);
(document.fonts?.load('40px "Alfa Slab One"') || Promise.resolve()).catch(() => { }).then(() => window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data));
window.ruckus = { hostGame, joinGame, launch, netTick, get net() { return { net, host, roster, code, mePid, size: JSON.stringify(myData()).length }; }, get s() { return { mode, level, score, players, blds, foes, items, shots, T, info: renderer.info.render, camX }; }, K, spawn, update, breakCell, begin, startLevel, damage };
