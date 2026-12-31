// The town: textures, buildings that break cell by cell, street and countryside.
import * as THREE from 'three';
import { merge, mesh, paint, box, cyl, ball, tube, part, rnd, pick, clamp, lerp, vehicleGeo } from './models.js';

export const CW = 2.5, CH = 2.8, DEEP = 6;
const HID = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------- textures ----------
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, srgb = true, rep = 1) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const grain = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(rnd(w), rnd(h), rnd(1, 4), rnd(1, 4)); } };
const SKINS = {
  brick: [(g, w, h, b) => { g.fillStyle = b ? '#333' : '#b9ada0'; g.fillRect(0, 0, w, h); const R = 16, H = h / R, W = w / 8; for (let r = 0; r < R; r++) for (let i = -1; i < 9; i++) { const x = (i + (r % 2) * .5) * W; const v = 215 + ((r * 7 + ((i + 8) % 8) * 13) % 9) * 5; g.fillStyle = b ? '#ccc' : `rgb(${v},${v},${v})`; g.fillRect(x + 2, r * H + 2, W - 4, H - 4); } }, 1 / 2.4],
  wood: [(g, w, h, b) => { const R = 8, H = h / R; for (let r = 0; r < R; r++) { const l = g.createLinearGradient(0, r * H, 0, r * H + H); l.addColorStop(0, b ? '#222' : '#a8a8a8'); l.addColorStop(.14, b ? '#777' : '#f0f0f0'); l.addColorStop(1, b ? '#fff' : '#ffffff'); g.fillStyle = l; g.fillRect(0, r * H, w, H); } }, 1 / 2.2],
  stucco: [(g, w, h, b) => { g.fillStyle = b ? '#888' : '#f4f4f4'; g.fillRect(0, 0, w, h); grain(g, w, h, 5000, b ? .5 : .09); }, 1 / 3],
  stone: [(g, w, h, b) => { g.fillStyle = b ? '#222' : '#a09a92'; g.fillRect(0, 0, w, h); const R = 5, H = h / R; for (let r = 0; r < R; r++) { let x = (r % 2) * -w / 6; for (let i = 0; i < 4; i++) { const W = w / 3, v = 222 + (r * 11 + (i % 3) * 17) % 30; g.fillStyle = b ? '#ddd' : `rgb(${v},${v},${v - 6})`; g.fillRect(x + 3, r * H + 3, W - 6, H - 6); x += W; } } }, 1 / 3]
};
const cache = {};
function skinMat(kind) {
  if (cache[kind]) return cache[kind];
  const [f, rep] = SKINS[kind];
  const c = canvas(512, 512, (g, w, h) => { f(g, w, h, 0); grain(g, w, h, 3500, .07); }), b = canvas(512, 512, (g, w, h) => f(g, w, h, 1));
  return cache[kind] = new THREE.MeshStandardMaterial({ map: tex(c, true, rep), bumpMap: tex(b, false, rep), bumpScale: 2.2, roughness: .88 });
}
const trimMat = paint({ roughness: .6 });
const roomMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const glassMat = new THREE.MeshStandardMaterial({ color: '#8fb4c6', roughness: .06, metalness: .85, transparent: true, opacity: .5, envMapIntensity: 1.6 });
const crackMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, map: tex(canvas(256, 256, g => {
  g.translate(128, 128); g.strokeStyle = 'rgba(25,14,8,.85)'; g.lineCap = 'round';
  for (let i = 0; i < 11; i++) { let a = i / 11 * 6.28 + rnd(.4), x = Math.cos(a) * 30, y = Math.sin(a) * 30; for (let k = 0; k < 6; k++) { g.lineWidth = 5 - k * .75; g.beginPath(); g.moveTo(x, y); a += rnd(-.55, .55); x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y); g.stroke(); } }
})) });

// ---------- shared cell geometry ----------
function panel(w, h, hole, d = .3) {
  const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(p => new THREE.Vector2(...p)));
  s.holes.push(new THREE.Path(hole.map(p => new THREE.Vector2(...p))));
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d); return g;
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
const ragged = () => { const p = [], n = 17; for (let i = 0; i < n; i++) { const a = -i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = 1 / Math.max(Math.abs(c), Math.abs(s)), r = Math.min(q, 1.18) * (i % 2 ? rnd(.86, .97) : rnd(.7, .84)); p.push([c * r * CW / 2, CH / 2 + s * r * CH / 2]); } return p; };
const G = {};
function geos() {
  if (G.wall) return G;
  G.wall = panel(CW, CH, rect(-.62, .75, .62, 2.3)); G.shop = panel(CW, CH, rect(-1.0, .35, 1.0, 2.2));
  G.holes = [0, 1, 2].map(() => panel(CW, CH, ragged()));
  const frame = (x, y0, y1, bar) => merge([[box(x * 2 + .3, .16, .3, .04), '#fff', [0, y1 + .06, .03]], [box(x * 2 + .42, .16, .46, .05), '#fff', [0, y0 - .06, .1]], [box(.13, y1 - y0, .22, .03), '#fff', [-x - .02, (y0 + y1) / 2, .02]], [box(.13, y1 - y0, .22, .03), '#fff', [x + .02, (y0 + y1) / 2, .02]], ...(bar ? [[box(x * 2, .08, .1, .02), '#fff', [0, (y0 + y1) / 2, -.1]], [box(.06, y1 - y0, .08, .02), '#fff', [0, (y0 + y1) / 2, -.12]]] : [])]);
  G.frame = frame(.62, .75, 2.3, true); G.sframe = frame(1.0, .35, 2.2, false);
  G.glass = new THREE.PlaneGeometry(1.24, 1.55).translate(0, 1.52, -.16); G.sglass = new THREE.PlaneGeometry(2, 1.85).translate(0, 1.27, -.16);
  G.crack = new THREE.PlaneGeometry(CW * 1.05, CH * 1.05).translate(0, CH / 2, .012);
  const shell = [[box(CW, .1, 2.4, .02), '#6b4a2e', [0, .05, -1.45]], [box(CW, .1, 2.4, .02), '#8a857c', [0, CH - .05, -1.45]], [box(CW, CH, .1, .02), '#cfc4ae', [0, CH / 2, -2.6]], [box(.08, CH, 2.4, .02), '#a3987f', [-CW / 2 + .04, CH / 2, -1.45]], [box(.08, CH, 2.4, .02), '#a3987f', [CW / 2 - .04, CH / 2, -1.45]], [box(CW, .22, .06, .02), '#7d5c3c', [0, .2, -2.53]]];
  G.rooms = [
    [[box(1.7, .4, .9, .12), '#9c3b34', [0, .35, -2.0]], [box(1.7, .6, .28, .1), '#b5483f', [0, .75, -2.35]], [box(.28, .55, .9, .1), '#b5483f', [-.78, .5, -2]], [box(.28, .55, .9, .1), '#b5483f', [.78, .5, -2]], [box(.8, .55, .05, .02), '#e8c25a', [0, 1.75, -2.52]], [box(.66, .42, .06, .02), '#5d87a0', [0, 1.75, -2.51]]],
    [[box(1.5, .08, .7, .03), '#7a4d28', [-.1, .95, -1.9]], [box(.1, .85, .6, .02), '#5f3b1e', [-.78, .5, -1.9]], [box(.1, .85, .6, .02), '#5f3b1e', [.58, .5, -1.9]], [box(.6, .42, .06, .03), '#252b30', [-.1, 1.28, -2.05]], [box(.5, .32, .07, .02), '#79c7e0', [-.1, 1.28, -2.03]], [cyl(.14, .26, .26, 18), '#f3dfa0', [.9, 1.75, -2.1]], [cyl(.03, .03, 1.5), '#444', [.9, .85, -2.1]]],
    [[box(1.6, 2.1, .4, .04), '#6b4526', [0, 1.1, -2.3]], ...[0, 1, 2].flatMap(r => [0, 1, 2, 3, 4, 5].map(i => [box(.18, rnd(.35, .5), .22, .02), pick(['#a33a2c', '#3d6b8c', '#d9a63f', '#4f7a4a', '#e4dcc6']), [-.6 + i * .24, .55 + r * .65, -2.08]]))]
  ].map(f => { const g = merge([...shell, ...f]), p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color; for (let i = 0; i < p.count; i++) { const v = .34 + .4 * clamp((p.getZ(i) + 2.7) / 2.4, 0, 1) + .2 * p.getY(i) / CH + n.getY(i) * .1 - Math.abs(n.getX(i)) * .08; c.setXYZ(i, c.getX(i) * v, c.getY(i) * v, c.getZ(i) * v); } return g; });
  return G;
}

const TYPES = [
  { n: 'DINER', skin: 'stucco', c: '#e9d9bd', t: '#c8372d', a: '#c8372d', cols: 4, f: [2, 4], prop: 'coffee' },
  { n: 'FIRST STATE BANK', skin: 'stone', c: '#d8cdb6', t: '#f1ead9', a: '#33503f', cols: 4, f: [3, 5], prop: 'flag' },
  { n: 'PRAIRIE HOTEL', skin: 'brick', c: '#a8492f', t: '#efe2c8', a: '#26524a', cols: 4, f: [4, 7], prop: 'tank' },
  { n: 'HARDWARE', skin: 'brick', c: '#c27a4a', t: '#2f4a5c', a: '#d9a02e', cols: 3, f: [3, 4], prop: 'hammer' },
  { n: 'BIJOU', skin: 'stucco', c: '#4d8f8a', t: '#f4d9a0', a: '#b23a48', cols: 4, f: [3, 5], prop: 'none' },
  { n: 'FEED & SEED', skin: 'wood', c: '#b5342a', t: '#fbf5e6', a: '#e6b33c', cols: 3, f: [3, 5], prop: 'vane' },
  { n: 'APARTMENTS', skin: 'brick', c: '#8c5a4a', t: '#d9cbb2', a: '#5c7a4f', cols: 3, f: [5, 7], prop: 'tank' },
  { n: 'BARBER', skin: 'wood', c: '#9fc0c4', t: '#ffffff', a: '#b8322c', cols: 3, f: [2, 4], prop: 'ac' },
  { n: 'GAZETTE', skin: 'brick', c: '#7d4a3a', t: '#e4d2ac', a: '#1f3a4d', cols: 3, f: [4, 6], prop: 'dish' },
  { n: 'STAR LANES', skin: 'stucco', c: '#e8b9a0', t: '#fff6e6', a: '#7a2f5c', cols: 4, f: [2, 4], prop: 'pin' },
  { n: 'PIZZA', skin: 'brick', c: '#b8573a', t: '#f6e6c4', a: '#2f6b46', cols: 3, f: [3, 5], prop: 'slice' },
  { n: 'KRUX RADIO', skin: 'stone', c: '#c7c2bd', t: '#3d4a5c', a: '#c8372d', cols: 3, f: [4, 6], prop: 'mast' },
  { n: 'MUSEUM', skin: 'brick', c: '#b0563c', t: '#f4ead2', a: '#33503f', cols: 5, f: [2, 4], prop: 'bell' },
  { n: 'LAUNDROMAT', skin: 'stucco', c: '#bcd6d8', t: '#ffffff', a: '#2f6f9a', cols: 3, f: [2, 4], prop: 'ac' }
];
function signTex(text, bg, fg) {
  return tex(canvas(1024, 192, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 128; do g.font = `${s -= 4}px "Alfa Slab One", Rockwell, serif`; while (g.measureText(text).width > w - 90); g.fillText(text, w / 2, h / 2 + 8); }));
}

export class Building {
  constructor(type, x, floors, town) { const night = town.night;
    geos(); this.type = type; this.cols = type.cols; this.rows = floors; this.w = type.cols * CW; this.h = floors * CH; this.x = x; this.x0 = x - this.w / 2; this.x1 = x + this.w / 2; this.top = this.h + .25;
    this.color = type.c; this.dead = false; this.fall = 0; this.rumble = 0;
    const g = this.group = new THREE.Group(); g.position.x = x;
    const n = this.cols * this.rows, wm = skinMat(type.skin), M = (geo, mat, cast) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
    this.im = { wall: M(G.wall, wm, true), shop: M(G.shop, wm, true), frame: M(G.frame, trimMat), sframe: M(G.sframe, trimMat), glass: M(G.glass, glassMat), sglass: M(G.sglass, glassMat), crack: M(G.crack, crackMat), holes: G.holes.map(h => M(h, wm, true)), rooms: G.rooms.map(r => M(r, roomMat)) };
    this.im.crack.renderOrder = 2;
    const wc = new THREE.Color(type.c), tc = new THREE.Color(type.t), rc = new THREE.Color();
    this.cells = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const i = r * this.cols + c, m = new THREE.Matrix4().makeTranslation(this.lx(c), r * CH, 0), cell = { i, r, c, hp: 2, m, room: Math.floor(rnd(3)), hole: Math.floor(rnd(3)), item: null };
      this.cells.push(cell);
      for (const k of ['wall', 'shop', 'frame', 'sframe', 'glass', 'sglass', 'crack']) this.im[k].setMatrixAt(i, HID);
      this.im.holes.forEach(h => h.setMatrixAt(i, HID));
      const sh = r === 0; this.im[sh ? 'shop' : 'wall'].setMatrixAt(i, m); this.im[sh ? 'sframe' : 'frame'].setMatrixAt(i, m); this.im[sh ? 'sglass' : 'glass'].setMatrixAt(i, m);
      this.im.rooms.forEach((q, k) => { q.setMatrixAt(i, k === cell.room ? m : HID); rc.setHSL(rnd(.05, .16) + (Math.random() < .3 ? .4 : 0), .35, night ? (Math.random() < .65 ? .82 : .16) : .62).multiplyScalar(night ? 1.7 : 1.15); q.setColorAt(i, rc); });
      for (const q of [this.im.wall, this.im.shop, ...this.im.holes]) q.setColorAt(i, wc);
      for (const q of [this.im.frame, this.im.sframe]) q.setColorAt(i, tc);
    }
    // body: sides, back, roof
    const side = new THREE.PlaneGeometry(DEEP - .3, this.h), suv = side.attributes.uv; for (let i = 0; i < suv.count; i++) suv.setXY(i, suv.getX(i) * DEEP, suv.getY(i) * this.h);
    const sm = wm.clone(); sm.color.set(type.c);
    for (const s of [-1, 1]) { const m = new THREE.Mesh(side, sm); m.rotation.y = s * Math.PI / 2; m.position.set(s * (this.w / 2 + .04), this.h / 2, -DEEP / 2 - .15); m.castShadow = m.receiveShadow = true; g.add(m); }
    const T = type.t, A = type.a, W = this.w, H = this.h, d = [];
    d.push([box(W, .25, DEEP, .03), '#6e6a66', [0, H + .1, -DEEP / 2]], [box(W, H, .1, .02), '#4c4742', [0, H / 2, -DEEP]]);
    d.push([box(W + .5, .38, .6, .08), T, [0, H + .05, .08]], [box(W + .3, .5, .4, .06), type.c, [0, H + .42, .02]], [box(W + .62, .2, .72, .06), T, [0, H + .72, .1]]);
    for (const s of [-1, 1]) d.push([box(.3, .55, DEEP, .05), type.c, [s * (W / 2 - .1), H + .4, -DEEP / 2]]);
    for (let i = 0; i <= W / .55; i++) d.push([box(.2, .26, .3, .04), T, [-W / 2 + .1 + i * (W - .2) / Math.floor(W / .55), H - .24, .1]]);
    d.push([box(W + .15, .24, .26, .05), T, [0, CH, .08]]); for (let r = 2; r < this.rows; r++) d.push([box(W + .06, .1, .12, .03), T, [0, r * CH, .04]]);
    // striped awning, sagging toward the street
    const ns = Math.round(W / .62); for (let i = 0; i < ns; i++) { const q = W / ns, X = -W / 2 + (i + .5) * q, k = i % 2 ? '#fbf6ea' : A; d.push([box(q * 1.01, .06, 1.15, .02), k, [X, CH - .42, .58], [.5, 0, 0]], [cyl(q / 2, q / 2, .05, 16), k, [X, CH - .72, 1.09], [Math.PI / 2, 0, 0], [1, 1, .55]]); }
    if (town.snow) d.push([box(W + .5, .3, .7, .14), '#f7fbff', [0, H + .92, .1]], [box(W - .3, .3, DEEP - .5, .14), '#f7fbff', [0, H + .3, -DEEP / 2]]);
    const P = { pin: () => d.push([new THREE.LatheGeometry([[0, 0], [.42, 0], [.62, .7], [.6, 1.1], [.28, 1.9], [.26, 2.2], [.4, 2.6], [.3, 2.95], [0, 3.05]].map(p => new THREE.Vector2(...p)), 28), '#fdfaf2', [0, H + .9, -2.4]], [new THREE.TorusGeometry(.31, .06, 10, 28), '#c8261f', [0, H + 2.75, -2.4], [Math.PI / 2, 0, 0]]),
      slice: () => d.push([new THREE.CylinderGeometry(1.7, 1.7, .3, 24, 1, false, -.4, .8), '#f2c14e', [0, H + 1.2, -2], [Math.PI / 2, 0, 0]], [new THREE.TorusGeometry(1.7, .2, 10, 16, .8), '#b9763a', [0, H + 1.2, -2], [0, 0, -Math.PI / 2 - .4]], ...[[0, -1.2], [-.25, -.75], [.3, -.9]].map(p => [cyl(.17, .17, .1, 16), '#b3261d', [p[0], H + 1.2 + p[1], -1.82], [Math.PI / 2, 0, 0]])),
      mast: () => { for (let k = 0; k < 7; k++) d.push([box(.9 - k * .1, .06, .06, .02), k % 2 ? '#fff' : '#d1301f', [W * .2, H + .6 + k * .75, -3]]); for (const q of [-1, 1]) d.push([cyl(.04, .05, 5.4, 8), '#d1301f', [W * .2 + q * .28, H + 2.9, -3], [0, 0, q * .055]]); d.push([ball(.16), '#ff4a30', [W * .2, H + 5.7, -3]]); },
      bell: () => { for (const q of [-.8, .8]) d.push([box(.2, 1.8, 1.4, .04), T, [q, H + 1.2, -2.8]]); d.push([new THREE.ConeGeometry(1.5, 1.2, 4), A, [0, H + 2.7, -2.8], [0, Math.PI / 4, 0]], [cyl(.18, .5, .7, 24), '#d9a02e', [0, H + 1.4, -2.8]]); },
      tank: () => { for (const a of [-.7, .7]) for (const b of [-.7, .7]) d.push([cyl(.07, .07, 1.7), '#5a4a3a', [W * .2 + a, H + 1.0, -3 + b]]); d.push([cyl(1.1, 1.15, 1.8, 28), '#9a6b42', [W * .2, H + 2.6, -3]], [new THREE.ConeGeometry(1.3, .8, 28), '#5f6a6e', [W * .2, H + 3.9, -3]], ...[2.0, 2.6, 3.2].map(y => [new THREE.TorusGeometry(1.13, .04, 8, 28), '#3b3b3d', [W * .2, H + y, -3], [Math.PI / 2, 0, 0]])); },
      coffee: () => d.push([cyl(.9, .7, 1.4, 32), '#fdfaf2', [W * .24, H + 1.0, -2.4]], [cyl(.82, .82, .06, 32), '#4a2a16', [W * .24, H + 1.72, -2.4]], [new THREE.TorusGeometry(.42, .11, 12, 28), '#fdfaf2', [W * .24 + 1, H + 1.1, -2.4]], [cyl(1.4, 1.2, .14, 32), '#c8372d', [W * .24, H + .3, -2.4]]),
      flag: () => d.push([cyl(.05, .07, 3.6), '#c9ccce', [0, H + 2, -2]], [ball(.12), '#e0a21a', [0, H + 3.85, -2]], [box(1.7, .5, .05, .02), '#26524a', [.88, H + 3.45, -2]], [box(1.7, .5, .05, .02), '#f0b429', [.88, H + 2.95, -2]]),
      hammer: () => d.push([cyl(.14, .17, 3), '#b07a3e', [0, H + 1.8, -2], [0, 0, .5]], [box(1.7, .6, .6, .12), '#5f6a6e', [-.75, H + 3.15, -2], [0, 0, .5]]),
      vane: () => d.push([cyl(.04, .05, 1.6), '#33383c', [0, H + 1.1, -2]], [box(1.6, .07, .07, .02), '#33383c', [0, H + 1.8, -2]], [new THREE.ConeGeometry(.16, .4, 12), '#33383c', [.9, H + 1.8, -2], [0, 0, -Math.PI / 2]], [ball(.28), '#33383c', [0, H + 2.15, -2], [0, 0, 0], [1.3, .9, .3]]),
      ac: () => d.push([box(1.5, .9, 1.3, .06), '#aeb4b7', [W * .2, H + .7, -3]], [cyl(.45, .45, .1, 24), '#33383c', [W * .2, H + 1.18, -3]]),
      dish: () => d.push([new THREE.SphereGeometry(1, 24, 10, 0, 7, 0, 1), '#e6e8ea', [0, H + 1.7, -2.6], [2.2, 0, .5]], [cyl(.06, .08, 1.4), '#777', [0, H + .9, -2.6]]) };
    P[type.prop]?.();
    g.add(mesh(d, trimMat));
    const sw = Math.min(W * .86, 8), sg = new THREE.Mesh(new THREE.BoxGeometry(sw, sw * .1875 * .85, .18), [0, 1, 2, 3, 4, 5].map(i => i === 4 ? new THREE.MeshStandardMaterial({ map: signTex(type.n, A, i ? '#fff4d6' : ''), roughness: .5, emissive: '#ffffff', emissiveIntensity: night ? .55 : 0 }) : trimMatPlain));
    if (night) sg.material[4].emissiveMap = sg.material[4].map;
    sg.position.set(0, H + 1.45, -.1); sg.castShadow = true; g.add(sg);
    this.items = new THREE.Group(); g.add(this.items);
  }
  lx(c) { return -this.w / 2 + (c + .5) * CW; }
  cellPos(c, out) { return out.set(this.x + this.lx(c.c), c.r * CH + CH / 2, .2); }
  touch(...ks) { for (const k of ks) k.instanceMatrix.needsUpdate = true; }
  hit(cell, power) {
    if (cell.hp <= 0 || this.dead) return 0;
    const sh = cell.r === 0, I = this.im; cell.hp -= power;
    I[sh ? 'sglass' : 'glass'].setMatrixAt(cell.i, HID); this.touch(I[sh ? 'sglass' : 'glass']);
    if (cell.hp > 0) { I.crack.setMatrixAt(cell.i, cell.m); this.touch(I.crack); return 1; }
    for (const k of [sh ? 'shop' : 'wall', sh ? 'sframe' : 'frame', 'crack']) { I[k].setMatrixAt(cell.i, HID); this.touch(I[k]); }
    I.holes[cell.hole].setMatrixAt(cell.i, cell.m); this.touch(I.holes[cell.hole]); return 2;
  }
  get broken() { return this.cells.filter(c => c.hp <= 0).length / this.cells.length; }
  shouldFall() { const g = this.cells.filter(c => c.r === 0 && c.hp <= 0).length; return this.broken >= .52 || (g === this.cols && this.broken >= .34); }
  dispose() { this.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); this.group.removeFromParent(); }
}
const trimMatPlain = new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: .7 });

export function rubble(b) {
  const p = [], cs = [b.type.c, b.type.t, '#8a857c', '#6b4a2e', b.type.c];
  for (let i = 0; i < 80; i++) { const u = rnd(-1, 1), h = (1 - Math.abs(u)) * 1.5; p.push([box(rnd(.4, 1.7), rnd(.25, .8), rnd(.4, 1.5), .05), pick(cs), [u * b.w * .52, rnd(0, h), rnd(-DEEP + .5, -.4)], [rnd(3), rnd(3), rnd(3)]]); }
  for (let i = 0; i < 5; i++) p.push([cyl(.06, .06, rnd(1.5, 3)), '#3b3b3d', [rnd(-.4, .4) * b.w, rnd(.8, 1.6), rnd(-4, -1)], [rnd(-.8, .8), 0, rnd(-.8, .8)]]);
  const m = mesh(p, paint({ roughness: .9 })); m.position.x = b.x; return m;
}

// ---------- the towns ----------
export const TOWNS = [
  { n: 'Dusty Corners', sky: ['#2f86d6', '#bfe3f2'], sun: '#fff0d2', si: 3.4, az: [-.5, .95, .75], amb: 1.0, field: '#d9ab45', fog: '#cfe4ea' },
  { n: 'Two Silos', sky: ['#4a4a8f', '#ff9c5a'], sun: '#ffb066', si: 3.3, az: [-.95, .42, .6], amb: .85, field: '#d98b3a', fog: '#f0a878' },
  { n: 'Cattail Junction', sky: ['#060b20', '#2b3f73'], sun: '#a9c3ff', si: 1.7, az: [.5, .9, .7], amb: 1.0, field: '#4b5470', fog: '#22315a', night: true },
  { n: 'Flatwater', sky: ['#3f5a5a', '#c3cda0'], sun: '#f2f0c8', si: 2.1, az: [.3, 1, .6], amb: 1.05, field: '#9aa04a', fog: '#b4bd98' },
  { n: 'Big Nothing', sky: ['#5b7fc4', '#ffd0c0'], sun: '#ffe0c0', si: 3.0, az: [.85, .6, .7], amb: .95, field: '#e0b765', fog: '#f0cfc0', mark: 'twine' },
  { n: 'Blizzard Gulch', sky: ['#8fa9bd', '#e6eef3'], sun: '#fff8ee', si: 2.0, az: [-.4, .8, .8], amb: 1.15, field: '#e9f0f5', fog: '#dfe8ee', grass: '#dfe9ef', leaves: ['#e8f1f5', '#5f7d68', '#f2f8fb'], road: '#8d949b', snow: true, wx: 'snow', bare: true },
  { n: 'Tumbleweed Pass', sky: ['#4d7fb0', '#f3c48a'], sun: '#ffd9a0', si: 3.4, az: [.7, .7, .7], amb: .95, field: '#c9713f', fog: '#e8b183', grass: '#b9683c', leaves: ['#7c8a4a', '#8d934f', '#6e7a45'], wx: 'sand', mark: 'mesa', bare: true },
  { n: 'Carnival Junction', sky: ['#120a2c', '#7a2f63'], sun: '#ffc0d8', si: 1.8, az: [-.5, .8, .8], amb: 1.05, field: '#5a4356', fog: '#4f2850', night: true, mark: 'wheel' },
  { n: 'Lake Nowhere', sky: ['#2a7fc9', '#cdeef5'], sun: '#fff4dc', si: 3.3, az: [.45, .9, .75], amb: 1.05, field: '#7fa05a', fog: '#cfe9ee', grass: '#6f9a48', mark: 'lake', bare: true },
  { n: 'Thunder Creek', sky: ['#2b333d', '#7d8a8c'], sun: '#d6e4ee', si: 1.5, az: [.2, 1, .6], amb: 1.15, field: '#7d8145', fog: '#717d80', grass: '#5a6b3c', road: '#3f4145', wx: 'rain', wet: true },
  { n: 'Maple Hollow', sky: ['#4b86c2', '#f6dcb4'], sun: '#ffe2b0', si: 3.2, az: [-.7, .7, .7], amb: .95, field: '#c98f3c', fog: '#edd3ac', grass: '#9a8a3f', leaves: ['#d9541e', '#e88a1f', '#c23a1c', '#f0b02c'], wx: 'leaf', mark: 'twine' },
  { n: 'Last Exit', sky: ['#1c1440', '#ff5f6d'], sun: '#ff9a7a', si: 2.9, az: [.95, .4, .6], amb: .95, field: '#a05a4a', fog: '#c45a66', grass: '#6b5a3f', mark: 'mesa' }
];
export const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, s: { value: new THREE.Vector3(0, 1, 0) }, sc: { value: new THREE.Color() }, n: { value: 0 }, t: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 a,b,s,sc; uniform float n,t;
  float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5); }
  float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
  float fbm(vec2 p){ float v=0.,w=.5; for(int i=0;i<5;i++){ v+=w*ns(p); p=p*2.03+7.; w*=.5; } return v; }
  void main(){ vec3 r=normalize(d); float y=max(r.y,0.); vec3 c=mix(b,a,pow(smoothstep(0.,.55,y),.7));
    float g=max(dot(r,normalize(s)),0.); c+=sc*(pow(g,350.)*2.+pow(g,8.)*.18);
    vec2 q=r.xz/(r.y+.16)*1.25+t*.012; float f=fbm(q+vec2(3.,9.)); float m=smoothstep(.47,.75,f)*smoothstep(.015,.16,r.y);
    vec3 cl=mix(mix(b,vec3(1.),.72),mix(a,b,.55),smoothstep(.55,.95,fbm(q+.18))); if(n>.5) cl=mix(a,b,.6);
    c=mix(c,cl,m*.88);
    if(n>.5){ vec2 u=r.xy*150.,p=floor(u); float st=step(.985,h(p))*smoothstep(.22,.05,length(fract(u)-.5)); c+=st*(1.-m)*vec3(.9,.95,1.)*smoothstep(.05,.3,r.y); }
    gl_FragColor=vec4(c,1.); 
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }` });

export function scenery(town, L) {
  const g = new THREE.Group(), half = L / 2 + 60, dim = town.night ? .75 : 1;
  const flat = (w, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m; };
  const std = (c, rx, rz, rough = .95) => { const t = tex(c); t.repeat.set(rx, rz); return new THREE.MeshStandardMaterial({ map: t, roughness: rough }); };
  // ground, wheat, road
  flat(700, 500, 0, -.12, -230, std(canvas(256, 256, (c, w, h) => { c.fillStyle = town.field; c.fillRect(0, 0, w, h); grain(c, w, h, 5000, .16); }), 90, 60));
  flat(half * 2, 10, 0, -.02, -8, std(canvas(256, 256, (c, w, h) => { c.fillStyle = town.grass || '#8b8f55'; c.fillRect(0, 0, w, h); grain(c, w, h, 6000, .2); }), half / 3, 2));
  const road = canvas(1024, 512, (c, w, h) => { c.fillStyle = town.road || '#55565a'; c.fillRect(0, 0, w, h); grain(c, w, h, 16000, .13); c.strokeStyle = 'rgba(20,20,22,.55)'; c.lineWidth = 2.5; for (let i = 0; i < 7; i++) { let x = rnd(w), y = rnd(h); c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 9; k++) c.lineTo(x += rnd(-45, 45), y += rnd(-28, 28)); c.stroke(); } c.fillStyle = '#e8bb3a'; for (const x of [90, 602]) c.fillRect(x, h / 2 - 7, 260, 14); c.fillStyle = 'rgba(245,243,235,.8)'; c.fillRect(0, 26, w, 9); c.fillRect(0, h - 35, w, 9); });
  flat(half * 2, 10.4, 0, 0, 9.2, std(road, half * 2 / 20, 1, town.wet ? .22 : .9));
  const walk = canvas(512, 512, (c, w, h) => { c.fillStyle = '#c4bdb0'; c.fillRect(0, 0, w, h); grain(c, w, h, 7000, .1); c.strokeStyle = 'rgba(80,70,60,.5)'; c.lineWidth = 4; for (let i = 0; i <= 4; i++) { c.strokeRect(i * 128, -5, 128, 261); c.strokeRect(i * 128, 256, 128, 270); } });
  for (const [z, d] of [[2, 4], [16.4, 4]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(half * 2, .16, d), std(walk, half / 4, 1)); m.position.set(0, .02, z); m.receiveShadow = true; g.add(m); }
  flat(half * 2, 40, 0, -.03, 38, std(canvas(256, 256, (c, w, h) => { c.fillStyle = town.grass || '#71823f'; c.fillRect(0, 0, w, h); grain(c, w, h, 6000, .2); }), half / 3, 8));
  // wheat stalks
  const bl = merge([[new THREE.PlaneGeometry(.07, 1.1), '#fff', [0, .55, 0]], [new THREE.PlaneGeometry(.07, 1.1), '#fff', [0, .55, 0], [0, 1.57, 0]], [ball(.09, 6), '#ffe6a0', [0, 1.15, 0], [0, 0, 0], [.8, 2.2, .8]]]);
  const nW = matchMedia('(pointer:coarse)').matches ? 2200 : 4600, wh = new THREE.InstancedMesh(bl, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: 2 }), nW), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  for (let i = 0; i < nW; i++) { const s = rnd(.8, 1.35); m4.compose(new THREE.Vector3(rnd(-half, half), -.1, -13 - Math.pow(Math.random(), 1.6) * 26), q.setFromEuler(e.set(rnd(-.12, .12), rnd(6), rnd(-.12, .12))), new THREE.Vector3(s, s, s)); wh.setMatrixAt(i, m4); wh.setColorAt(i, col.set(town.field).multiplyScalar(rnd(.8, 1.25))); }
  if (!town.bare) g.add(wh);
  // distance: elevators, farmhouses, wind turbines, rolling ground
  const far = [];
  for (let i = 0; i < 6; i++) { const x = lerp(-half * 1.3, half * 1.3, (i + rnd(.8)) / 6), z = rnd(-120, -70); if (i % 3 === 0) { for (let k = 0; k < 5; k++) far.push([cyl(3, 3, 19, 24), '#eee8da', [x + k * 5.6, 9.5, z]]); far.push([box(27, 5, 5, .2), '#e4dccb', [x + 11, 21, z]], [box(6, 11, 6, .2), '#eee8da', [x - 3, 22, z]]); } else far.push([box(9, 5, 7, .1), i % 2 ? '#a93a2c' : '#f0ebdd', [x, 2.5, z + 25]], [new THREE.CylinderGeometry(4.8, 4.8, 9.6, 3, 1, false, Math.PI / 2), '#5a4e48', [x, 6.4, z + 25], [0, 0, Math.PI / 2], [.6, 1, 1]]); }
  // town water tower
  const wx = -L * .28; for (const a of [-1, 1]) for (const b of [-1, 1]) far.push([cyl(.22, .3, 21), '#b9c2c4', [wx + a * 2.7, 10, -34 + b * 2.7], [b * .05, 0, -a * .05]]);
  far.push([ball(5, 32), '#dfe8e6', [wx, 23, -34], [0, 0, 0], [1, .82, 1]], [cyl(5.05, 5.05, 1, 40), '#c8372d', [wx, 23, -34]], [cyl(.5, .5, 20), '#b9c2c4', [wx, 10, -34]], [new THREE.TorusGeometry(5.2, .12, 8, 40), '#b9c2c4', [wx, 20.5, -34], [Math.PI / 2, 0, 0]]);
  for (let i = 0; i < 9; i++) far.push([ball(1, 28), town.field, [rnd(-half * 1.6, half * 1.6), -4, rnd(-190, -130)], [0, 0, 0], [rnd(50, 90), rnd(8, 15), 24]]);
  const fm = mesh(far, paint({ roughness: .85 })); fm.castShadow = false; g.add(fm);
  g.userData.turbines = [];
  for (let i = 0; i < 5; i++) { const t = new THREE.Group(); t.position.set(lerp(-half * 1.2, half * 1.2, (i + .5) / 5) + rnd(-8, 8), 0, -105 + rnd(-15, 15)); t.add(mesh([[cyl(.35, .8, 32), '#f4f6f6', [0, 16, 0]]], paint())); const b = mesh([0, 1, 2].map(k => [box(.9, 13, .25, .1), '#f4f6f6', [-Math.sin(k * 2.094) * 6.5, Math.cos(k * 2.094) * 6.5, 0], [0, 0, k * 2.094]]), paint()); b.position.set(0, 32, 1); t.add(b); g.userData.turbines.push(b); g.add(t); }
  const spin = o => { g.userData.turbines.push(o); return o; }, mk = town.mark;
  if (mk === 'twine') { const p = [[ball(6, 40), '#c9a15a', [L * .2, 5.6, -30]]]; for (let i = 0; i < 26; i++) p.push([new THREE.TorusGeometry(6.02, .13, 6, 60), pick(['#e0bd78', '#b98d47', '#d3ab62']), [L * .2, 5.6, -30], [rnd(3), rnd(3), 0]]); p.push([cyl(7, 7.4, .6, 40), '#8a857c', [L * .2, .2, -30]], [box(9, 1.6, .3, .06), '#26524a', [L * .2, 1.6, -22.5]], [box(8.6, 1.2, .34, .06), '#f4ead2', [L * .2, 1.6, -22.5]]); g.add(mesh(p, paint({ roughness: .95 }))); }
  if (mk === 'mesa') { const p = []; for (let i = 0; i < 8; i++) { const x = lerp(-half * 1.2, half * 1.2, (i + rnd(.8)) / 8), z = rnd(-150, -75), r = rnd(9, 20), h = rnd(14, 34); let y = 0; const q = 6; for (let k = 0; k < q; k++) { const hh = h / q; p.push([cyl(r * (1 - k * .05), r * (1.08 - k * .05), hh, 18), ['#b5532f', '#cf7644', '#9c4327', '#dd8f58'][k % 4], [x, y + hh / 2, z], [0, k * .3, 0], [1.5, 1, .8]]); y += hh; } } for (let i = 0; i < 16; i++) { const x = rnd(-half, half), z = rnd(-26, -13), s = rnd(1, 1.7); p.push([new THREE.CapsuleGeometry(.3 * s, 2.6 * s, 8, 16), '#5f7d46', [x, 1.4 * s, z]], ...[-1, 1].map(k => [tube([[x, 1.3 * s, z], [x + k * .9 * s, 1.4 * s, z], [x + k * .95 * s, (2.2 + k * .3) * s, z]], .2 * s, 14), '#5f7d46'])); } const m = mesh(p, paint({ roughness: .95 })); m.castShadow = false; g.add(m); }
  if (mk === 'wheel') { const w = new THREE.Group(); w.position.set(L * .12, 17, -32); const p = [], lt = []; for (const z of [-1.2, 1.2]) p.push([new THREE.TorusGeometry(14, .22, 10, 72), '#e6e8ea', [0, 0, z]], [new THREE.TorusGeometry(9, .12, 8, 60), '#e6e8ea', [0, 0, z]]); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); p.push([box(28, .14, .14, .03), '#c9ccce', [0, 0, i % 2 ? 1.2 : -1.2], [0, 0, a / 2 * 2]], [ball(1.25, 24), ['#e33a26', '#ffc53a', '#3fa7c8', '#7ac74f'][i % 4], [c * 14, s * 14, 0], [0, 0, 0], [1, 1, .9]]); for (let k = 0; k < 6; k++) { const b = a + k * .087, q = k % 2 ? 14 : 9; lt.push([ball(.26, 10), ['#ffe9a0', '#ff9ac2', '#9fe8ff'][(i + k) % 3], [Math.cos(b) * q, Math.sin(b) * q, 1.55]]); } } w.add(mesh(p, paint({ roughness: .35 }))); const lm = mesh(lt, new THREE.MeshBasicMaterial({ vertexColors: true })); lm.castShadow = false; w.add(lm); g.add(spin(w));
    const t = []; for (const k of [-1, 1]) t.push([cyl(.35, .5, 19), '#d9dcde', [L * .12 + k * 4.5, 8.5, -34.2], [0, 0, k * .26]]); for (let i = 0; i < 4; i++) { const x = L * .12 - 34 + i * 9 + (i > 1 ? 40 : 0); for (let k = 0; k < 12; k++) t.push([new THREE.ConeGeometry(4, 4, 4, 1, true, k * Math.PI / 6, Math.PI / 6), k % 2 ? '#fff4d9' : ['#c8261f', '#2f6f9a'][i % 2], [x, 7, -24]], [new THREE.CylinderGeometry(3.6, 3.6, 5, 4, 1, true, k * Math.PI / 6, Math.PI / 6), k % 2 ? '#fff4d9' : ['#c8261f', '#2f6f9a'][i % 2], [x, 2.5, -24]]); } g.add(mesh(t, paint({ roughness: .7, side: 2 }))); }
  if (mk === 'lake') { const c = canvas(512, 512, (q, w, h) => { q.fillStyle = '#808080'; q.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { q.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},.12)`; q.beginPath(); q.ellipse(rnd(w), rnd(h), rnd(10, 50), rnd(2, 6), 0, 0, 7); q.fill(); } }), bt = tex(c, false); bt.repeat.set(40, 24); flat(half * 3.2, 92, 0, -.04, -62, new THREE.MeshStandardMaterial({ color: '#2f86ab', roughness: .12, metalness: .35, bumpMap: bt, bumpScale: 5 })); for (let i = 0; i < 6; i++) { const s = new THREE.Group(); s.position.set(lerp(-half, half, (i + .5) / 6), 0, rnd(-60, -28)); const sl = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(3.2, 0), new THREE.Vector2(0, 7)]); s.add(mesh([[ball(1, 24), ['#c8261f', '#fdfaf2', '#26524a'][i % 3], [0, .2, 0], [0, 0, 0], [3.4, .8, 1.1]], [cyl(.09, .1, 8), '#8a5a30', [0, 4.5, 0]], [new THREE.ShapeGeometry(sl), '#fffaf0', [.2, 1.2, 0]], [new THREE.ShapeGeometry(sl), ['#ffc53a', '#e33a26', '#fffaf0'][i % 3], [-.2, 1.2, .02], [0, Math.PI, 0], [.7, .85, 1]]], paint({ roughness: .6, side: 2 }))); g.add(s); (g.userData.bob ||= []).push(s); } }
  // trees with layered leaf clumps
  const trunk = [], leaf = [], lc = town.leaves || (town.night ? ['#33502f', '#2a4530'] : ['#5f8c35', '#4d7a30', '#7aa241']);
  const tree = (x, z, s) => { trunk.push([cyl(.16 * s, .3 * s, 2.4 * s, 12), '#6a4a30', [x, 1.2 * s, z]], [cyl(.08 * s, .14 * s, 1.6 * s, 8), '#6a4a30', [x + .4 * s, 2.6 * s, z], [0, 0, -.6]]); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = (i % 3) * .42 + .2, G2 = new THREE.SphereGeometry(1, 26, 18), p = G2.attributes.position, v = new THREE.Vector3(); for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const f = 1 + .13 * Math.sin(v.x * 9 + i) * Math.sin(v.y * 8) * Math.sin(v.z * 9 + 1) + .05 * Math.sin(v.x * 23) * Math.sin(v.y * 21 + i) * Math.sin(v.z * 25); p.setXYZ(k, v.x * f, v.y * f, v.z * f); } G2.computeVertexNormals(); const h = part(G2, pick(lc), [x + Math.cos(a) * r * s, (3.0 + (i * .19)) * s, z + Math.sin(a) * r * s], [a, a, 0], [s * 1.05, s * .85, s * 1.05]), c = h.attributes.color, y = h.attributes.position; for (let k = 0; k < c.count; k++) { const f = clamp((y.getY(k) / s - 2.2) / 3, .0, 1) * .75 + .5; c.setXYZ(k, c.getX(k) * f, c.getY(k) * f, c.getZ(k) * f); } leaf.push(h); } };
  for (let x = -half + 6; x < half; x += rnd(13, 22)) tree(x, rnd(-11.5, -9.5), rnd(1.1, 1.7));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) tree(s * (L / 2 + 6 + i * 9), rnd(-4, -1), rnd(1.2, 1.6));
  g.add(mesh(trunk, paint({ roughness: .95 })), mesh(leaf, paint({ roughness: .95 })));
  // street furniture
  const f = [], glow = [];
  for (let x = -half + 9; x < half; x += 15) {
    f.push([cyl(.08, .13, 5.2, 14), '#2b4038', [x, 2.6, 3.7]], [cyl(.24, .3, .4, 16), '#2b4038', [x, .25, 3.7]], [tube([[x, 5.1, 3.7], [x, 5.7, 3.9], [x, 5.6, 4.6]], .06, 12), '#2b4038'], [cyl(.12, .36, .3, 20), '#2b4038', [x, 5.5, 4.65]]); glow.push([x, 5.3, 4.65]);
    f.push([cyl(.2, .22, .75, 18), '#d1301f', [x + 5, .45, 3.5]], [ball(.21), '#d1301f', [x + 5, .85, 3.5]], [cyl(.09, .09, .6, 12), '#e9b92f', [x + 5, .55, 3.5], [0, 0, 1.57]]);
    f.push([box(1.8, .1, .5, .04), '#8a5a30', [x + 9, .55, 3.3]], [box(1.8, .5, .08, .03), '#8a5a30', [x + 9, .92, 3.05], [-.15, 0, 0]], [box(.1, .5, .5, .03), '#33383c', [x + 8.3, .3, 3.3]], [box(.1, .5, .5, .03), '#33383c', [x + 9.7, .3, 3.3]]);
  }
  for (let x = -half; x < half; x += 24) { f.push([cyl(.16, .22, 11, 12), '#6a4a30', [x, 5.5, -11.8]], [box(3, .2, .2, .04), '#6a4a30', [x, 10, -11.8]]); for (const k of [-1.2, 0, 1.2]) f.push([tube([[x + k, 10.2, -11.8], [x + 12 + k, 8.9, -11.8], [x + 24 + k, 10.2, -11.8]], .03, 16), '#2b2b2d']); }
  g.add(mesh(f, paint({ roughness: .5, metalness: .1 })));
  const gb = mesh(glow.map(p => [ball(.2, 14), '#ffffff', p]), new THREE.MeshBasicMaterial({ color: town.night ? '#fff0b8' : '#efe9d8' })); gb.castShadow = false; g.add(gb);
  if (town.night) for (const p of glow) { const t = new THREE.Mesh(new THREE.CircleGeometry(3.4, 32), poolMat); t.rotation.x = -Math.PI / 2; t.position.set(p[0], .12, 5); g.add(t); }
  void dim; return g;
}
const poolMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffcf7a', opacity: .5, map: tex(canvas(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); })) });

export function plan(level, seed) {
  // same seed, same street, so every player online sees the same town
  let a = seed >>> 0; const rr = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, rnd = (x, y) => x + rr() * (y - x);
  const n = Math.min(4 + Math.floor(level / 2), 7), pool = TYPES.map(t => [rr(), t]).sort((p, q) => p[0] - q[0]).map(p => p[1]), out = []; let x = 0;
  for (let i = 0; i < n; i++) { const t = pool[i % pool.length], f = clamp(Math.round(rnd(t.f[0], t.f[1]) + level * .15 - (level === 0 ? .7 : 0)), 2, 7), w = t.cols * CW; out.push({ t, f, x: x + w / 2 }); x += w + rnd(4.4, 5.8); }
  const L = x - 5; out.forEach(b => b.x -= L / 2); return { L, list: out };
}
export { vehicleGeo };

// ---------- weather: a box of drops that travels with the camera ----------
export function weather(kind) {
  const K = { snow: [1100, '#ffffff', [1.5, -4, 0], .3], sand: [600, '#eab98a', [16, -1, 0], .22], leaf: [140, '#e8812a', [4, -2.4, 0], .62], rain: [1500, '#c6dbe8', [-5, -44, 0], 0] }[kind]; if (!K) return null;
  const [n, c, v, s] = K, rain = kind === 'rain', m = rain ? 2 : 1, P = new Float32Array(n * m * 3), E = new Float32Array(n * m), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { const a = [rnd(0, 90), rnd(0, 46), rnd(0, 34)]; for (let k = 0; k < m; k++) { P.set(a, (i * m + k) * 3); E[i * m + k] = rain ? k : Math.random(); } }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('e', new THREE.BufferAttribute(E, 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, x: { value: 0 }, c: { value: new THREE.Color(c) }, v: { value: new THREE.Vector3(...v) }, s: { value: s }, h: { value: 700 } },
    vertexShader: `attribute float e; uniform float t,x,s,h; uniform vec3 v; varying float k; void main(){ vec3 b=vec3(90.,46.,34.); vec3 p=position+v*t; ${rain ? '' : 'p.x+=sin(t*1.3+e*40.)*1.2; p.z+=cos(t+e*30.)*.8;'} p.x-=x; p=mod(p,b); p.x+=x-45.; p.y-=1.; p.z-=10.; ${rain ? 'p-=v*e*.03;' : ''} k=e; vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=s*(.6+e*.8)*h*1.5/-m.z; }`,
    fragmentShader: `uniform vec3 c; varying float k; void main(){ ${rain ? 'gl_FragColor=vec4(c,.34*(1.-k*.6));' : kind === 'leaf' ? 'vec2 q=gl_PointCoord-.5; float d=length(q*vec2(1.,1.9)); if(d>.45) discard; gl_FragColor=vec4(mix(c,vec3(.75,.12,.03),k),1.);' : 'float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.1,d)*.85; if(a<.02) discard; gl_FragColor=vec4(c,a);'}
    #include <colorspace_fragment>
    }` });
  const o = rain ? new THREE.LineSegments(g, mat) : new THREE.Points(g, mat); o.frustumCulled = false; o.renderOrder = 6; return o;
}
