// Sculpted characters, vehicles and props. Everything here is original geometry made in code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- merge coloured parts into one mesh ----------
export const box = (w, h, d, r = .06) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
export const cyl = (a, b, h, s = 24, open = false) => new THREE.CylinderGeometry(a, b, h, s, 1, open);
export const ball = (r, s = 20) => new THREE.SphereGeometry(r, s, Math.round(s * .7));
export const tube = (pts, r, s = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), s, r, 10);

export function part(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  g.applyMatrix4(new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scl)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.morphAttributes = {};
  return g;
}
export const merge = parts => mergeGeometries(parts.map(p => Array.isArray(p) ? part(...p) : p), false);
export const paint = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .05, ...o });
export function mesh(parts, mat) {
  const m = new THREE.Mesh(merge(parts), mat); m.castShadow = m.receiveShadow = true; return m;
}

// ---------- organic sculpting: blend soft shapes, then skin them (surface nets) ----------
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function field(prims, k) {
  return (x, y, z) => {
    let d = 9;
    for (const p of prims) {
      let e;
      if (p.r.length) {
        const [cx, cy, cz] = p.c, [a, b, c] = p.r, X = x - cx, Y = y - cy, Z = z - cz;
        const k0 = Math.hypot(X / a, Y / b, Z / c), k1 = Math.hypot(X / a / a, Y / b / b, Z / c / c);
        e = k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
      } else {
        const [ax, ay, az] = p.a, bx = p.b[0] - ax, by = p.b[1] - ay, bz = p.b[2] - az;
        const X = x - ax, Y = y - ay, Z = z - az, t = clamp((X * bx + Y * by + Z * bz) / (bx * bx + by * by + bz * bz), 0, 1);
        e = Math.hypot(X - bx * t, Y - by * t, Z - bz * t) - lerp(p.r, p.r2 ?? p.r, t);
      }
      d = smin(d, e, p.k ?? k);
    }
    return d;
  };
}
export const E = (c, r, k) => ({ c, r, k });
export const C = (a, b, r, r2, k) => ({ a, b, r, r2, k });

// col(x,y,z,nz) -> [hex, furLength 0..1]
export function sculpt(prims, k, step, col) {
  const f = field(prims, k), lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of prims) for (let i = 0; i < 3; i++) {
    const cs = p.r.length ? [[p.c[i], p.r[i]]] : [[p.a[i], p.r], [p.b[i], p.r2 ?? p.r]];
    for (const [c, r] of cs) { lo[i] = Math.min(lo[i], c - r - .15); hi[i] = Math.max(hi[i], c + r + .15); }
  }
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / step) + 1), [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz), id = (i, j, l) => i + nx * (j + ny * l);
  for (let l = 0; l < nz; l++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    val[id(i, j, l)] = f(lo[0] + i * step, lo[1] + j * step, lo[2] + l * step);
  const vid = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
  const EDG = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) EDG.push([a, a | b]);
  for (let l = 0; l < nz - 1; l++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; const v = [];
    for (let c = 0; c < 8; c++) { v[c] = val[id(i + (c & 1), j + (c >> 1 & 1), l + (c >> 2))]; if (v[c] < 0) m |= 1 << c; }
    if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, q = 0;
    for (const [a, b] of EDG) if ((v[a] < 0) !== (v[b] < 0)) {
      const t = v[a] / (v[a] - v[b]); q++;
      x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t);
    }
    vid[id(i, j, l)] = P.length / 3;
    P.push(lo[0] + (i + x / q) * step, lo[1] + (j + y / q) * step, lo[2] + (l + z / q) * step);
  }
  const quad = (a, b, c, d, flip) => { if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[id(i, j, l)] < 0;
    if (s !== val[id(i + 1, j, l)] < 0) quad(vid[id(i, j - 1, l - 1)], vid[id(i, j, l - 1)], vid[id(i, j, l)], vid[id(i, j - 1, l)], !s);
    if (s !== val[id(i, j + 1, l)] < 0) quad(vid[id(i - 1, j, l - 1)], vid[id(i - 1, j, l)], vid[id(i, j, l)], vid[id(i, j, l - 1)], !s);
    if (s !== val[id(i, j, l + 1)] < 0) quad(vid[id(i - 1, j - 1, l)], vid[id(i, j - 1, l)], vid[id(i, j, l)], vid[id(i - 1, j, l)], !s);
  }
  const N = [], K = [], F = [], c = new THREE.Color(), h = .02;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    const g = V(f(x + h, y, z) - f(x - h, y, z), f(x, y + h, z) - f(x, y - h, z), f(x, y, z + h) - f(x, y, z - h)).normalize();
    N.push(g.x, g.y, g.z);
    const [hex, fl] = col(x, y, z, g.z); c.set(hex); K.push(c.r, c.g, c.b); F.push(fl);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  G.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  G.setAttribute('fl', new THREE.Float32BufferAttribute(F, 1));
  G.setIndex(I); return G;
}

const SHELLS = matchMedia('(pointer:coarse)').matches ? 7 : 12;
function furMaterial(len) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float fl; varying float vS; varying vec3 vP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vS = float(gl_InstanceID + 1) / ${SHELLS}.0; vP = position;
      transformed += objectNormal * vS * fl * ${len.toFixed(3)};
      transformed.y -= vS * vS * fl * ${(len * .55).toFixed(3)};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vS; varying vec3 vP;
      float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 q = vP * 21.0; float r = h31(floor(q) + 40.0); float d = length(fract(q) - .5);
      if (vS > .35 + r * .65 || d > .78 * (1.0 - vS * .72)) discard;
      diffuseColor.rgb *= mix(.62, 1.18, vS) * (.9 + .2 * r);`);
  };
  return m;
}

// ---------- rig ----------
function rig(d) {
  const root = new THREE.Group(), tilt = new THREE.Group(), body = new THREE.Group(); root.add(tilt); tilt.add(body);
  const J = (par, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; };
  const r = { root, tilt, body, mats: [], furs: [] };
  body.position.y = d.hip; r.hip = d.hip;
  r.head = J(body, 0, d.neck, d.neckZ || 0);
  r.arms = [-1, 1].map(s => J(body, s * d.shX, d.shY, 0));
  r.elbows = r.arms.map(a => J(a, 0, -d.up, 0));
  r.legs = [-1, 1].map(s => J(tilt, s * d.hipX, d.hip, 0));
  return r;
}
function skin(r, joint, geo, base, fur, flipX) {
  if (flipX) { geo = geo.clone(); geo.scale(-1, 1, 1); const i = geo.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } }
  const m = new THREE.Mesh(geo, base); m.castShadow = m.receiveShadow = true; joint.add(m);
  const s = new THREE.InstancedMesh(geo, fur, SHELLS), I = new THREE.Matrix4();
  for (let i = 0; i < SHELLS; i++) s.setMatrixAt(i, I);
  s.frustumCulled = false; s.receiveShadow = true; joint.add(s); r.furs.push(s);
}
function eyes(r, x, y, z, s, iris) {
  r.lids = []; r.eyeballs = [];
  for (const k of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(k * x, y, z); e.rotation.y = k * .28; r.head.add(e);
    e.add(new THREE.Mesh(merge([[ball(s, 24), '#fffdf4'], [ball(s * .62, 20), iris, [0, 0, s * .5]], [ball(s * .4, 16), '#0b0908', [0, 0, s * .75]], [ball(s * .13, 10), '#ffffff', [s * .17, s * .2, s * 1.08]]]), paint({ roughness: .08 })));
    const lid = new THREE.Mesh(new THREE.SphereGeometry(s * 1.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: r.lidColor, roughness: .9, side: 2 }));
    lid.rotation.x = -.25; e.add(lid); r.lids.push(lid);
  }
}

function jackalope() {
  const r = rig({ hip: 1.35, neck: 2.05, shX: .92, shY: 1.62, up: .85, hipX: .55 });
  const base = paint({ roughness: .45 }), fur = furMaterial(.17); r.mats.push(base, fur); r.lidColor = '#7a5232';
  const A = '#a9784a', L = '#f3e3c4', D = '#6b4527';
  skin(r, r.body, sculpt([E([0, .35, .05], [.98, .85, .85]), E([0, 1.25, 0], [.95, .8, .7]), E([0, 1.85, .02], [.5, .4, .45]), E([0, .15, -.95], [.38, .38, .36])], .45, .1,
    (x, y, z) => z < -.72 ? ['#fff6e6', 1.6] : [z > .35 && Math.abs(x) < .62 - Math.abs(y - .75) * .22 ? L : A, y > 1.5 ? .15 : 1]), base, fur);
  skin(r, r.head, sculpt([E([0, .55, 0], [.72, .66, .68]), E([0, .32, .52], [.42, .34, .42]), E([-.3, .26, .4], [.34, .3, .34]), E([.3, .26, .4], [.34, .3, .34]),
    C([-.36, 1.0, -.1], [-.62, 1.75, -.2], .15, .27, .12), C([-.62, 1.75, -.2], [-.8, 2.5, -.25], .27, .08, .1), C([.36, 1.0, -.1], [.62, 1.75, -.2], .15, .27, .12), C([.62, 1.75, -.2], [.8, 2.5, -.25], .27, .08, .1)], .22, .075,
    (x, y, z, nz) => y > 1.15 ? (nz > .72 ? ['#e79a92', .1] : y > 2.25 ? [D, .7] : [A, .6]) : z > .5 && y < .5 ? [L, .45] : [A, y > .9 ? .8 : .7]), base, fur);
  eyes(r, .34, .72, .5, .2, '#e0861f');
  const horn = [];
  for (const s of [-1, 1]) horn.push([tube([[s * .16, 1.0, .12], [s * .3, 1.5, .1], [s * .85, 1.75, .15], [s * 1.2, 2.25, .3]], .075), '#e9d3a4'], [tube([[s * .5, 1.63, .1], [s * .5, 2.0, .3], [s * .42, 2.3, .4]], .055, 12), '#f4e6c4'], [tube([[s * .92, 1.8, .16], [s * .95, 2.2, .3], [s * .86, 2.55, .4]], .055, 12), '#f4e6c4'],
    [ball(.058), '#fff4d8', [s * .42, 2.3, .4]], [ball(.058), '#fff4d8', [s * .86, 2.55, .4]], [ball(.078), '#fff4d8', [s * 1.2, 2.25, .3]], [cyl(.11, .14, .14), '#b98f5a', [s * .17, 1.05, .12]]);
  r.head.add(mesh([...horn, [ball(.13), '#3a1f1a', [0, .47, .92], [0, 0, 0], [1.2, .8, .8]], [box(.15, .27, .07, .03), '#fffbe9', [-.082, .03, .82]], [box(.15, .27, .07, .03), '#fffbe9', [.082, .03, .82]]], paint({ roughness: .35 })));
  // bandana
  r.body.add(mesh([[new THREE.TorusGeometry(.56, .15, 14, 32), '#c8261f', [0, 1.78, .03], [Math.PI / 2, 0, 0], [1, 1, 1.1]], [new THREE.ConeGeometry(.5, .75, 3, 1), '#c8261f', [0, 1.32, .72], [Math.PI + .25, 0, 0], [1, 1, .28]]], paint({ roughness: .85 })));
  const up = sculpt([E([0, 0, 0], [.36, .38, .36]), C([0, 0, 0], [0, -.85, 0], .3, .26)], .2, .085, () => [A, .9]);
  const fo = sculpt([C([0, 0, 0], [0, -.75, .04], .26, .3), E([0, -1.0, .06], [.4, .36, .38]), E([-.2, -1.25, .16], [.16, .2, .17]), E([0.02, -1.3, .18], [.16, .2, .17]), E([.23, -1.23, .16], [.16, .2, .17]), E([-.36, -.95, .16], [.15, .2, .16])], .12, .075, (x, y) => [y < -.8 ? D : A, y < -1 ? .3 : .85]);
  const lg = sculpt([E([0, -.2, .02], [.52, .58, .58]), C([0, -.3, 0], [0, -1.05, -.08], .34, .26), E([0, -1.18, .38], [.34, .2, .82]), E([-.16, -1.2, 1.05], [.17, .16, .2]), E([.16, -1.2, 1.05], [.17, .16, .2])], .2, .085, (x, y) => [y < -1.05 ? L : A, y < -1 ? .35 : .9]);
  for (const i of [0, 1]) { skin(r, r.arms[i], up, base, fur, i); skin(r, r.elbows[i], fo, base, fur, i); skin(r, r.legs[i], lg, base, fur, i); }
  return r;
}

function prairieDog() {
  const r = rig({ hip: 1.05, neck: 2.15, shX: 1.02, shY: 1.62, up: .72, hipX: .62 });
  const base = paint({ roughness: .45 }), fur = furMaterial(.13); r.mats.push(base, fur); r.lidColor = '#a8793a';
  const A = '#d9a352', L = '#fbe9c0', D = '#4a2f1d';
  skin(r, r.body, sculpt([E([0, .45, .05], [1.22, 1.02, 1.05]), E([0, 1.35, 0], [1.02, .85, .8]), E([0, 2.0, 0], [.7, .5, .6]), C([0, -.1, -.95], [0, -.35, -1.9], .3, .2)], .5, .1,
    (x, y, z) => z < -1.6 ? [D, 1.3] : [z > .35 && Math.abs(x) < .75 - Math.abs(y - .7) * .2 ? L : A, 1]), base, fur);
  skin(r, r.head, sculpt([E([0, .5, 0], [.84, .68, .74]), E([-.42, .24, .32], [.42, .36, .4]), E([.42, .24, .32], [.42, .36, .4]), E([0, .32, .6], [.36, .28, .34]), E([-.7, .85, -.1], [.2, .2, .12]), E([.7, .85, -.1], [.2, .2, .12])], .22, .075,
    (x, y, z) => z > .55 && y < .5 ? [L, .4] : Math.abs(x) > .45 && y > .45 && y < .7 && z > .1 ? ['#9a6428', .7] : [A, .75]), base, fur);
  eyes(r, .36, .62, .56, .19, '#6b3a16');
  r.head.add(mesh([[new THREE.SphereGeometry(.84, 28, 12, 0, 7, 0, Math.PI / 2), '#f2b90f', [0, .84, -.04], [-.1, 0, 0], [1, .82, .98]], [cyl(.98, 1.0, .07, 32), '#f2b90f', [0, .86, .05], [-.1, 0, 0]], [box(.16, .16, 1.55, .07), '#ffd84a', [0, 1.46, -.05], [-.1, 0, 0]],
    [cyl(.2, .24, .2, 20), '#3b3b40', [0, 1.18, .82], [Math.PI / 2 - .15, 0, 0]], [ball(.17), '#fff6c9', [0, 1.19, .92], [0, 0, 0], [1, 1, .4]],
    [ball(.12), '#2b1510', [0, .44, .93], [0, 0, 0], [1.2, .8, .8]], [box(.16, .3, .07, .03), '#fffbe9', [-.087, .0, .82]], [box(.16, .3, .07, .03), '#fffbe9', [.087, .0, .82]]], paint({ roughness: .28 })));
  const up = sculpt([E([0, 0, 0], [.36, .36, .36]), C([0, 0, 0], [0, -.7, 0], .3, .28)], .2, .085, () => [A, .9]);
  const claw = [-.22, 0, .22].map(x => C([x, -1.0, .15], [x * 1.25, -1.36, .24], .1, .035, .06));
  const fo = sculpt([C([0, 0, 0], [0, -.62, .03], .28, .32), E([0, -.86, .06], [.42, .34, .38]), ...claw], .12, .07, (x, y) => y < -1.1 ? ['#2a2320', 0] : [y < -.7 ? '#b67f38' : A, y < -.8 ? .3 : .85]);
  const lg = sculpt([E([0, -.1, .05], [.58, .55, .62]), C([0, -.2, 0], [0, -.8, 0], .4, .32), E([0, -.88, .32], [.38, .2, .62])], .2, .085, (x, y) => [y < -.75 ? L : A, y < -.7 ? .35 : .9]);
  for (const i of [0, 1]) { skin(r, r.arms[i], up, base, fur, i); skin(r, r.elbows[i], fo, base, fur, i); skin(r, r.legs[i], lg, base, fur, i); }
  return r;
}

function silo() {
  const r = rig({ hip: 1.45, neck: 2.35, shX: 1.22, shY: 1.75, up: .95, hipX: .62 });
  const met = paint({ roughness: .36, metalness: .55 }), pt = paint({ roughness: .4, metalness: .15 }); r.mats.push(met, pt);
  const pts = [[.25, -.55], [.75, -.2], [1.12, .1]]; for (let i = 0; i <= 60; i++) pts.push([1.16 + Math.sin(i / 60 * Math.PI * 28) * .035, .12 + i * .037]);
  const S = '#c9d0d4', R = '#b8371f';
  r.body.add(mesh([[new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 48), S], [new THREE.TorusGeometry(1.18, .07, 10, 48), '#8f989e', [0, .14, 0], [Math.PI / 2, 0, 0]], [new THREE.TorusGeometry(1.18, .07, 10, 48), '#8f989e', [0, 1.35, 0], [Math.PI / 2, 0, 0]]], met));
  // ladder and painted stripe panels
  const lad = [[box(.06, 2.2, .06), '#5c6469', [-.2, 1.2, -1.25]], [box(.06, 2.2, .06), '#5c6469', [.2, 1.2, -1.25]]]; for (let i = 0; i < 9; i++) lad.push([box(.42, .05, .05), '#5c6469', [0, .25 + i * .24, -1.25]]);
  const wheat = []; for (let i = 0; i < 5; i++) for (const s of [-1, 1]) wheat.push([ball(.09), '#f0b429', [s * .11, .55 + i * .15, 1.2], [0, 0, -s * .6], [.7, 1.5, .5]]);
  r.body.add(mesh([...lad, [cyl(.52, .52, .1, 36), R, [0, .8, 1.13], [Math.PI / 2, 0, 0]], [box(.05, .8, .05), '#f0b429', [0, .75, 1.19]], ...wheat], pt));
  // head: conical roof cap with lamps for eyes and a hatch for a mouth
  r.head.add(mesh([[cyl(.3, 1.42, .85, 48), R, [0, .82, 0]], [cyl(1.42, 1.42, .1, 48), '#8e2816', [0, .36, 0]], [cyl(.32, .32, .3, 24), S, [0, 1.35, 0]], [new THREE.ConeGeometry(.46, .3, 24), R, [0, 1.63, 0]], [cyl(1.13, 1.13, .5, 48), S, [0, .1, 0]]], pt));
  r.lidColor = '#8e2816'; eyes(r, .42, .22, 1.06, .27, '#ffb300');
  const teeth = []; for (let i = 0; i < 5; i++) teeth.push([box(.17, .17, .1, .03), '#f3efe2', [-.4 + i * .2, -.27, 1.2]]);
  r.head.add(mesh([[box(1.2, .42, .16, .08), '#40464a', [0, -.35, 1.13]], ...teeth], pt));
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, rings = n => Array.from({ length: n }, (_, k) => [new THREE.TorusGeometry(.25, .07, 10, 24), k % 2 ? '#6b7378' : '#90999e', [0, -.1 - k * .13, 0], [Math.PI / 2, 0, 0]]);
    r.arms[i].add(mesh([[ball(.4), R], ...rings(7)], met));
    r.elbows[i].add(mesh([[ball(.32), R], ...rings(6), [cyl(.34, .46, .36, 24), '#e0a21a', [0, -.95, 0]], ...[-1, 0, 1].map(k => [box(.2, .5, .16, .06), '#6b7378', [k * .27, -1.3, .1], [.25, 0, k * .2]])], met));
    r.legs[i].add(mesh([[ball(.34), R], [cyl(.16, .16, 1.1), '#7b858a', [-.17, -.6, 0], [0, 0, -.08]], [cyl(.16, .16, 1.1), '#7b858a', [.17, -.6, 0], [0, 0, .08]], [box(.62, .1, .12), '#5c6469', [0, -.65, 0]], [box(.92, .32, 1.3, .12), R, [0, -1.28, .2]], [box(.98, .12, 1.36, .05), '#40464a', [0, -1.38, .2]]], pt));
    void s;
  }
  return r;
}

export const MONSTERS = [
  { id: 'thump', name: 'Thump', what: 'The giant jackalope', blurb: 'Fast, big jumper. Special: antler charge.', make: jackalope, speed: 11.5, climb: 8.2, jump: 21, power: 1, rate: .24, armor: 1, height: 5.2, icon: '#a9784a' },
  { id: 'pudge', name: 'Pudge', what: 'The colossal prairie dog', blurb: 'All-rounder. Special: digs out the foundations.', make: prairieDog, speed: 9.5, climb: 9.2, jump: 18.5, power: 1, rate: .22, armor: .85, height: 4.9, icon: '#d9a352' },
  { id: 'silas', name: 'Silas', what: 'The walking grain silo', blurb: 'Slow, tough, hits double. Special: grain blast.', make: silo, speed: 7.8, climb: 6.2, jump: 16.5, power: 2, rate: .34, armor: .6, height: 5.4, icon: '#b8371f' }
];

// ---------- animation: blends a few poses by hand ----------
export function animate(r, s, dt) {
  const k = (o, p, v, q = 14) => { o[p] = damp(o[p], v, q, dt); };
  const w = Math.sin(s.phase), T = s.time;
  let bodyY = 0, bodyX = 0, bodyZ = 0, twist = 0, head = 0, headY = 0;
  let a = [[.05, -.16], [.05, .16]], e = [-.35, -.35], l = [0, 0];
  if (s.state === 'climb') {
    a = [[-2.5 - w * .38, -.18], [-2.5 + w * .38, .18]]; e = [-.45 + w * .3, -.45 - w * .3]; l = [-.45 + w * .45, -.45 - w * .45]; bodyZ = w * .06; head = -.35; headY = s.look * .7;
  } else if (s.state === 'air') {
    a = [[-1.9, -.7], [-1.9, .7]]; e = [-.7, -.7]; l = s.vy > 0 ? [.55, .2] : [-.5, -.2]; bodyX = .1;
  } else if (s.state === 'ko') {
    a = [[-1.2, -.5], [-1.2, .5]]; l = [-.3, -.1]; head = .3;
  } else if (s.moving) {
    a = [[w * .85, -.2], [-w * .85, .2]]; e = [-.8, -.8]; l = [-w * .8, w * .8]; bodyY = Math.abs(Math.cos(s.phase)) * .16; bodyX = .14; bodyZ = w * .05;
  } else { bodyY = Math.sin(T * 2.4) * .035; a = [[.05, -.2 - Math.sin(T * 2.4) * .04], [.05, .2 + Math.sin(T * 2.4) * .04]]; headY = Math.sin(T * .7) * .3; }
  if (s.roar > 0) { a = [[-2.4, -.75], [-2.4, .75]]; e = [-.6, -.6]; head = -.5; bodyX = -.12; }
  if (s.punch > 0) {
    const i = s.fist, p = Math.sin(Math.min(1, (1 - s.punch) * 1.5) * Math.PI), sg = i ? 1 : -1;
    if (s.pdy > .5) { a[i] = [-3.0, 0]; e[i] = -.7 + p * .7; bodyY += p * .25; }
    else if (s.pdy < -.5) { a[i] = [-.5 - p * .5, sg * .1]; e[i] = -1.6 + p * 1.6; bodyX += p * .35; }
    else if (s.state === 'climb' && s.pdx) { a[i] = [-.3, sg * 1.75]; e[i] = -1.4 + p * 1.4; bodyZ += -sg * p * .16; }
    else { a[i] = [-1.65, sg * -.12]; e[i] = -1.8 + p * 1.8; twist = -sg * p * .55; bodyX += p * .14; }
  }
  if (s.hold > 0) { const i = s.fist, u = s.hold > .3 ? 0 : 1; a[i] = [-1.5 - u * .75, (i ? 1 : -1) * (.25 - u * .55)]; e[i] = -.5 - u * 1.35; head = -.25; twist = 0; }
  if (s.charge > 0) { bodyX = .75; head = .3; a = [[.9, -.3], [.9, .3]]; }
  if (s.hurt > 0) { head = -.4; bodyX = -.2; }
  k(r.body.position, 'y', r.hip + bodyY, 18); k(r.body.rotation, 'x', bodyX); k(r.body.rotation, 'z', bodyZ); k(r.body.rotation, 'y', twist, 26);
  k(r.head.rotation, 'x', head - bodyX * .6); k(r.head.rotation, 'y', headY - twist * .7);
  for (const i of [0, 1]) {
    k(r.arms[i].rotation, 'x', a[i][0], 26); k(r.arms[i].rotation, 'z', a[i][1], 26); k(r.elbows[i].rotation, 'x', e[i], 30); k(r.legs[i].rotation, 'x', l[i], 20);
    r.lids[i].rotation.x = damp(r.lids[i].rotation.x, s.state === 'ko' ? .9 : (T * .31 % 1) > .965 ? 1 : s.punch > 0 || s.charge > 0 ? .28 : -.25, 30, dt);
  }
}

// ---------- vehicles (all face +x) ----------
const TYRE = '#1b1b1d';
const wheel = (x, y, z, r, w = .35) => [[cyl(r, r, w, 28), TYRE, [x, y, z], [Math.PI / 2, 0, 0]], [cyl(r * .55, r * .55, w + .05, 20), '#d6d9db', [x, y, z], [Math.PI / 2, 0, 0]], [cyl(r * .16, r * .16, w + .1, 12), '#777', [x, y, z], [Math.PI / 2, 0, 0]]];
const axle = (x, y, z, r, w) => [...wheel(x, y, z, r, w), ...wheel(x, y, -z, r, w)];
const GL = '#26343d';
export const vehicleGeo = {
  fire: () => merge([[box(3.6, 1.25, 1.7, .12), '#c81e1a', [-.75, 1.15, 0]], [box(1.5, 1.6, 1.75, .22), '#d42620', [1.65, 1.3, 0]], [box(.1, .65, 1.4, .05), GL, [2.38, 1.7, 0]], [box(.8, .6, 1.8, .06), GL, [1.75, 1.72, 0]],
    [box(5.1, .16, 1.8, .05), '#f4f1ea', [-.05, .78, 0]], [box(5.2, .25, 1.6, .08), '#c9ccce', [0, .42, 0]], [box(.5, .2, 1.3, .08), '#ff3b30', [1.7, 2.2, 0]], [box(.5, .22, .5, .08), '#4ab4ff', [1.7, 2.21, 0]],
    ...[-.3, .3].map(z => [box(3.7, .1, .1, .03), '#e6e8ea', [-.7, 2.05, z]]), ...Array.from({ length: 9 }, (_, i) => [box(.08, .08, .6, .03), '#e6e8ea', [-2.4 + i * .42, 2.05, 0]]), [cyl(.13, .2, .5), '#e0a21a', [.2, 2.1, 0]], [cyl(.09, .13, 1), '#e0a21a', [.6, 2.5, 0], [0, 0, -1]],
    ...[-1.7, -.7].map(x => [box(.8, .7, .06, .03), '#a9aeb2', [x, 1.25, .86]]), [ball(.14), '#fff3c4', [2.42, .95, .6]], [ball(.14), '#fff3c4', [2.42, .95, -.6]], ...axle(1.5, .5, .8, .5), ...axle(-1.5, .5, .8, .5)]),
  tractor: () => merge([[box(1.7, .8, .8, .15), '#e8641b', [.7, 1.25, 0]], [box(.12, .6, .6, .04), '#2b2b2d', [1.56, 1.25, 0]], [box(1.1, .5, 1, .1), '#e8641b', [-.6, 1.05, 0]], [box(1.1, 1.05, 1.1, .1), GL, [-.55, 1.95, 0]], [box(1.35, .14, 1.35, .06), '#f4f1ea', [-.55, 2.55, 0]], [cyl(.06, .06, .9), '#333', [.9, 2.0, .2]],
    ...axle(-.7, .85, .85, .85, .45), ...axle(1.1, .48, .65, .48, .3), [box(1.2, .14, 1.2, .05), '#7a5a36', [-2.0, .75, 0]], [cyl(.55, .55, 1.1, 28), '#e3b84a', [-2.0, 1.35, 0], [Math.PI / 2, 0, 0]], ...axle(-2.0, .4, .7, .4, .22)]),
  pickup: (c = '#3f7fa8') => merge([[box(4, .7, 1.7, .2), c, [0, .9, 0]], [box(1.5, .75, 1.5, .25), GL, [.2, 1.5, 0]], [box(1.35, .12, 1.4, .05), c, [.2, 1.9, 0]], [box(1.5, .1, 1.3, .03), '#2b2b2d', [-1.15, 1.28, 0]], [box(.12, .22, 1.7, .05), '#d9dcde', [2.0, .7, 0]], [box(.12, .22, 1.7, .05), '#d9dcde', [-2.0, .7, 0]], [ball(.15), '#fff3c4', [1.95, 1, .6]], [ball(.15), '#fff3c4', [1.95, 1, -.6]], ...axle(1.25, .45, .75, .45, .3), ...axle(-1.2, .45, .75, .45, .3)]),
  copter: () => merge([[ball(1, 28), '#2f5d8a', [.3, 0, 0], [0, 0, 0], [1.35, 1, .95]], [ball(.93, 28), '#17232c', [.78, .12, 0], [0, 0, 0], [1.05, .85, .92]], [cyl(.16, .4, 2.6), '#2f5d8a', [-1.9, .2, 0], [0, 0, Math.PI / 2]], [box(.7, 1, .1, .05), '#f2b90f', [-3.1, .6, 0]], [cyl(.12, .16, .6), '#444', [.1, 1.15, 0]], ...[-.65, .65].flatMap(z => [[cyl(.06, .06, 2.4), '#444', [.2, -1.3, z], [0, 0, Math.PI / 2]], [cyl(.05, .05, .6), '#444', [.8, -1.0, z]], [cyl(.05, .05, .6), '#444', [-.4, -1.0, z]]])]),
  plane: () => merge([[cyl(.55, .22, 4.2, 24), '#f2b90f', [-.3, 0, 0], [0, 0, -Math.PI / 2]], [ball(.55), '#c81e1a', [1.8, 0, 0], [0, 0, 0], [.8, 1, 1]], [box(1.2, .1, 6.4, .05), '#f2b90f', [.6, 1.1, 0]], [box(1.2, .1, 6.4, .05), '#f2b90f', [.4, -.35, 0]], ...[-2.4, -.7, .7, 2.4].map(z => [cyl(.04, .04, 1.5), '#444', [.55, .38, z], [0, 0, .1]]), [box(.8, 1, .1, .04), '#c81e1a', [-2.2, .6, 0]], [box(.8, .08, 2, .04), '#f2b90f', [-2.2, .1, 0]], [ball(.28), '#5a3a22', [-.1, .7, 0]], ...axle(.9, -.95, .5, .28, .16)]),
  rotor: () => merge([[box(6, .05, .28, .02), '#33383c'], [box(.28, .05, 6, .02), '#33383c']]),
  prop: () => merge([[box(.06, 2.2, .2, .02), '#3a2a1a'], [ball(.14), '#d9dcde', [.05, 0, 0]]])
};

// ---------- food, hazards, people ----------
export const itemGeo = {
  pie: () => merge([[cyl(.6, .45, .22, 28), '#c9ccce'], [new THREE.SphereGeometry(.56, 28, 10, 0, 7, 0, Math.PI / 2), '#d98f3a', [0, .08, 0], [0, 0, 0], [1, .5, 1]], [new THREE.TorusGeometry(.55, .08, 10, 28), '#e8ab57', [0, .1, 0], [Math.PI / 2, 0, 0]], ...[0, 1, 2].map(i => [ball(.08), '#a3151f', [Math.cos(i * 2.1) * .2, .34, Math.sin(i * 2.1) * .2]])]),
  melon: () => merge([[ball(.55, 28), '#3f8f3a', [0, .1, 0], [0, 0, 0], [1.35, 1, 1]], ...[0, 1, 2, 3, 4].map(i => [new THREE.TorusGeometry(.555, .035, 8, 32), '#1f5a26', [0, .1, 0], [i * .63, Math.PI / 2, 0], [1, 1, 1.35]].map((v, k) => k === 4 ? [1, 1, 1] : v))]),
  corn: () => merge([[new THREE.CapsuleGeometry(.24, .8, 8, 20), '#ffd23c', [0, .2, 0], [0, 0, .5]], ...[-1, 1].map(s => [ball(.3), '#5fa83f', [.18 + s * .1, -.15, 0], [0, 0, .5 + s * .35], [.4, 1.5, .8]])]),
  corndog: () => merge([[new THREE.CapsuleGeometry(.24, .75, 8, 20), '#b8692a', [0, .25, 0], [0, 0, .4]], [cyl(.05, .05, .9), '#efd9ae', [.33, -.5, 0], [0, 0, .4]], [tube([[-.3, .8, .2], [.05, .6, .24], [-.15, .35, .25], [.15, .15, .24], [0, -.1, .22]], .05), '#ffd21f']]),
  wire: () => merge([[box(.9, 1.2, .3, .08), '#5a6166'], [box(.6, .5, .08, .04), '#ffd21f', [0, .1, .17]], [new THREE.ConeGeometry(.18, .32, 3), '#1b1b1d', [0, .08, .2], [Math.PI / 2, 0, 0], [1, .15, 1]], [tube([[0, -.5, .1], [.4, -.9, .4], [.1, -.7, .7], [.5, -.4, .8]], .06), '#222'], [ball(.12), '#9fe8ff', [.5, -.4, .8]]]),
  chili: () => merge([[cyl(.5, .4, .5, 28), '#33383c'], [cyl(.46, .46, .06, 28), '#a3220f', [0, .25, 0]], ...[0, 1, 2].map(i => [new THREE.ConeGeometry(.12, .6, 12), '#e5230f', [Math.cos(i * 2.1) * .2, .5, Math.sin(i * 2.1) * .2], [.3 * Math.sin(i * 2), 0, .3 * Math.cos(i * 2)]])])
};
export const personGeo = (shirt, hair) => merge([[new THREE.CapsuleGeometry(.17, .32, 6, 14), shirt, [0, .72, 0]], [ball(.17), '#e2ab83', [0, 1.18, 0]], [new THREE.SphereGeometry(.185, 16, 8, 0, 7, 0, 1.5), hair, [0, 1.2, -.02]], [new THREE.CapsuleGeometry(.075, .4, 4, 8), '#2f3f57', [-.09, .26, .1], [-.5, 0, 0]], [new THREE.CapsuleGeometry(.075, .4, 4, 8), '#2f3f57', [.09, .26, -.1], [.5, 0, 0]], [new THREE.CapsuleGeometry(.055, .4, 4, 8), '#e2ab83', [-.27, 1.12, 0], [0, 0, .5]], [new THREE.CapsuleGeometry(.055, .4, 4, 8), '#e2ab83', [.27, 1.12, 0], [0, 0, -.5]]]);
