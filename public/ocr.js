/* Pembaca alat ukur dari foto. Semua hitungan berjalan di HP, foto tidak dikirim ke mana pun. */
(function (root) {
'use strict';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
// im = { w, h, d: Uint8ClampedArray RGBA }
function kecil(im, maks) {
  const k = Math.min(1, maks / Math.max(im.w, im.h)), w = Math.round(im.w * k), h = Math.round(im.h * k), o = new Uint8ClampedArray(w * h * 4), n = Math.max(1, Math.round(1 / k / 1.5)), s = im.d;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, c = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = Math.min(im.w - 1, ((x + (i + .5) / n) / k) | 0), Y = Math.min(im.h - 1, ((y + (j + .5) / n) / k) | 0), p = (Y * im.w + X) * 4; r += s[p]; g += s[p + 1]; b += s[p + 2]; c++; } const q = (y * w + x) * 4; o[q] = r / c; o[q + 1] = g / c; o[q + 2] = b / c; o[q + 3] = 255; }
  return { w, h, d: o, k };
}
const kanal = { lum: (r, g, b) => .3 * r + .59 * g + .11 * b, min: Math.min, biru: (r, g, b) => Math.max(0, b - r * .5), hijau: (r, g, b) => Math.max(0, g - (r + b) * .25), g: (r, g) => g, r: r => r, b: (r, g, b) => b, merah: (r, g, b) => Math.max(0, r - b) };
function peta(im, c) { const f = kanal[c], n = im.w * im.h, o = new Float32Array(n), d = im.d; for (let i = 0, p = 0; i < n; i++, p += 4) o[i] = f(d[p], d[p + 1], d[p + 2]); return { w: im.w, h: im.h, v: o }; }
function komponen(w, h, on) { // 4-tetangga
  const L = new Int32Array(w * h), out = [], st = []; let n = 0;
  for (let i = 0; i < w * h; i++) { if (!on[i] || L[i]) continue; n++; const c = { n, luas: 0, x0: w, y0: h, x1: 0, y1: 0, s0: 1e9, s1: -1e9, t0: 1e9, t1: -1e9, p: [0, 0, 0, 0] }; st.push(i); L[i] = n; while (st.length) { const q = st.pop(), x = q % w, y = (q / w) | 0; c.luas++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y; const a = x + y, b = x - y; if (a < c.s0) { c.s0 = a; c.p[0] = q; } if (b > c.t1) { c.t1 = b; c.p[1] = q; } if (a > c.s1) { c.s1 = a; c.p[2] = q; } if (b < c.t0) { c.t0 = b; c.p[3] = q; } if (x > 0 && on[q - 1] && !L[q - 1]) { L[q - 1] = n; st.push(q - 1); } if (x < w - 1 && on[q + 1] && !L[q + 1]) { L[q + 1] = n; st.push(q + 1); } if (y > 0 && on[q - w] && !L[q - w]) { L[q - w] = n; st.push(q - w); } if (y < h - 1 && on[q + w] && !L[q + w]) { L[q + w] = n; st.push(q + w); } } c.q = c.p.map(q => [q % w, (q / w) | 0]); c.set = L; out.push(c); }
  return { L, out };
}
// segi empat dari sisi-sisi yang dominan, tahan terhadap pantulan yang menempel di satu sudut
function sisi(k, w) {
  const set = k.set; if (!set) return null; const B = k.x1 - k.x0 + 1, T = k.y1 - k.y0 + 1; if (B < 20 || T < 20) return null; const ki = [], ka = [], at = [], ba = [], ada = (x, y) => set[y * w + x] == k.n;
  for (let y = k.y0; y <= k.y1; y++) { let a = -1, b = -1; for (let x = k.x0; x <= k.x1; x++) if (ada(x, y)) { if (a < 0) a = x; b = x; } if (a >= 0) { ki.push([y, a]); ka.push([y, b]); } } for (let x = k.x0; x <= k.x1; x++) { let a = -1, b = -1; for (let y = k.y0; y <= k.y1; y++) if (ada(x, y)) { if (a < 0) a = y; b = y; } if (a >= 0) { at.push([x, a]); ba.push([x, b]); } }
  const fit = P => { let bs = null; for (let i = 0; i < P.length; i += 3) for (let j = i + (P.length >> 2); j < P.length; j += 3) { const m = (P[j][1] - P[i][1]) / (P[j][0] - P[i][0]); if (Math.abs(m) > .25) continue; const c = P[i][1] - m * P[i][0]; let n = 0; for (const p of P) if (Math.abs(p[1] - m * p[0] - c) < 1.3) n++; if (!bs || n > bs.n) bs = { n, m, c }; } return bs && bs.n > P.length * .35 ? bs : null; }, L = fit(ki), K = fit(ka), A = fit(at), D = fit(ba); if (!L || !K || !A || !D) return null;
  const pt = (v, h) => { const y = (h.m * v.c + h.c) / (1 - h.m * v.m); return [v.m * y + v.c, y]; }; return [pt(L, A), pt(K, A), pt(K, D), pt(L, D)];
}
function erosi(on, w, h, r) { let a = on; for (let k = 0; k < r; k++) { const b = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; b[i] = a[i] & a[i - 1] & a[i + 1] & a[i - w] & a[i + w]; } a = b; } return a; }
const luasQ = q => Math.abs(q.reduce((a, p, i) => { const r = q[(i + 1) % 4]; return a + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2, jrk = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rasio = q => (jrk(q[0], q[1]) + jrk(q[3], q[2])) / (jrk(q[0], q[3]) + jrk(q[1], q[2]));
// cari bidang layar yang menyala: segi empat terang yang dikelilingi bingkai gelap
function cariLayar(im) {
  const s = kecil(im, 360), out = []; for (const c of ['lum', 'biru', 'hijau']) { const m = peta(s, c), urut = [...m.v].sort((a, b) => a - b), at = p => urut[(urut.length * p) | 0], ts = new Set(); for (let p = .3; p < .99; p += .045) ts.add(Math.round(at(p))); if (at(.98) < 50) continue;
    for (const t of ts) { if (t < 25) continue; const on = new Uint8Array(s.w * s.h); for (let i = 0; i < on.length; i++) on[i] = m.v[i] > t ? 1 : 0; for (const kikis of [0, 2]) for (const k of komponen(s.w, s.h, kikis ? erosi(on, s.w, s.h, kikis) : on).out) { if (kikis) k.q = k.q.map(([x, y], i) => [x + (i == 1 || i == 2 ? kikis : -kikis), y + (i > 1 ? kikis : -kikis)]); const A = k.luas / on.length; if (A < .035 || A > .8) continue; for (const q of [k.q, sisi(k, s.w)]) { if (!q) continue; const LQ = luasQ(q), r = rasio(q); if (r < .8 || r > 2.4) continue; const isi = k.luas / LQ; if (isi < .6 || isi > 1.06) continue; const a = jrk(q[0], q[1]) / jrk(q[3], q[2]), b = jrk(q[0], q[3]) / jrk(q[1], q[2]); if (a < .75 || a > 1.33 || b < .75 || b > 1.33) continue;
      // tepi: di dalam terang, di luar gelap
      let ok = 0, n = 0, bd = 0; const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4; for (let e = 0; e < 4; e++) for (let u = .08; u < .95; u += .06) { const g = q[e], z = q[(e + 1) % 4], x = g[0] + (z[0] - g[0]) * u, y = g[1] + (z[1] - g[1]) * u, L = Math.hypot(cx - x, cy - y), ux = (cx - x) / L, uy = (cy - y) / L, px = (o) => { const X = Math.round(x + ux * o), Y = Math.round(y + uy * o); return X < 0 || Y < 0 || X >= s.w || Y >= s.h ? null : m.v[Y * s.w + X]; }, d = px(3), l = px(-4); n++; if (l == null) continue; if (d > t && l <= t) ok++; bd += Math.max(0, d - l); }
      const nl = ok / n; if (nl < .7) continue; out.push({ q: q.map(p => [p[0] / s.k, p[1] / s.k]), nilai: nl + Math.min(.4, bd / n / 400) + Math.min(.15, A * .4) - Math.abs(1 - isi) * .2, c, t }); } } } }
  out.sort((a, b) => b.nilai - a.nilai); const u = []; for (const o of out) { if (u.length >= 4) break; if (!u.some(v => v.q.every((p, i) => jrk(p, o.q[i]) < Math.sqrt(luasQ(o.q)) * .07))) u.push(o); }
  return u.map(o => ({ ...o, q: halus(im, o.q, o.c) }));
}
// rapikan sisi segi empat pada gambar besar
function halus(im, q, c) {
  const m = kanal[c], P = (x, y) => { x = x | 0; y = y | 0; if (x < 0 || y < 0 || x >= im.w || y >= im.h) return 0; const p = (y * im.w + x) * 4; return m(im.d[p], im.d[p + 1], im.d[p + 2]); }, S = Math.sqrt(luasQ(q)), rg = S * .035, garis = [];
  for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4], L = jrk(a, b), dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, nx = -dy, ny = dx, pts = []; for (let u = .06; u < .95; u += .03) { const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, w = Math.max(2, S * .008); let bt = 0, bo = null; for (let o = -rg; o <= rg; o += Math.max(1, S * .002)) { let d = 0, l = 0; for (let k = 1; k <= 3; k++) { d += P(x + nx * (o + k * w / 3), y + ny * (o + k * w / 3)); l += P(x + nx * (o - k * w / 3), y + ny * (o - k * w / 3)); } const g = (d - l) / 3; if (g > bt) { bt = g; bo = o; } } if (bo != null && bt > 12) pts.push([u * L, bo, bt]); }
    if (pts.length < 8) { garis.push([a, b]); continue; } let bs = null; for (let i = 0; i < pts.length; i++) for (let j = i + 4; j < pts.length; j += 2) { const k = (pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]), t = pts[i][1] - k * pts[i][0]; if (Math.abs(k) > .1) continue; let n = 0; for (const p of pts) if (Math.abs(p[1] - k * p[0] - t) < S * .004 + 1) n++; if (!bs || n > bs.n) bs = { n, k, t }; } const G = u => { const o = bs.k * u + bs.t; return [a[0] + dx * u + nx * o, a[1] + dy * u + ny * o]; }; garis.push(bs ? [G(0), G(L)] : [a, b]); }
  const pot = ([a, b], [c, d]) => { const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1], D = x1 * y2 - y1 * x2, t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / D; return [a[0] + x1 * t, a[1] + y1 * t]; };
  const r = [pot(garis[3], garis[0]), pot(garis[0], garis[1]), pot(garis[1], garis[2]), pot(garis[2], garis[3])]; return r.every((p, i) => isFinite(p[0]) && jrk(p, q[i]) < S * .1) ? r : q;
}
function homografi(q, W, H) { // titik (0..W,0..H) -> foto
  const [a, b, c, d] = q, dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1], D = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / D, h = (dx1 * sy - sx * dy1) / D;
  const A = b[0] - a[0] + g * b[0], B = d[0] - a[0] + h * d[0], C = a[0], E = b[1] - a[1] + g * b[1], F = d[1] - a[1] + h * d[1], G = a[1]; return (x, y) => { const u = x / W, v = y / H, z = g * u + h * v + 1; return [(A * u + B * v + C) / z, (E * u + F * v + G) / z]; };
}
function luruskan(im, q, W, H, ss = 2) { const f = homografi(q, W, H), o = new Uint8ClampedArray(W * H * 4), n = clamp(Math.round(jrk(q[0], q[1]) / W * 1.2), 1, 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [X, Y] = f(x + (i + .5) / n, y + (j + .5) / n), xi = clamp(X - .5, 0, im.w - 1.001), yi = clamp(Y - .5, 0, im.h - 1.001), x0 = xi | 0, y0 = yi | 0, fx = xi - x0, fy = yi - y0, p = (y0 * im.w + x0) * 4, e = p + 4, s = p + im.w * 4, t = s + 4, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, d = im.d; r += d[p] * w0 + d[e] * w1 + d[s] * w2 + d[t] * w3; g += d[p + 1] * w0 + d[e + 1] * w1 + d[s + 1] * w2 + d[t + 1] * w3; b += d[p + 2] * w0 + d[e + 2] * w1 + d[s + 2] * w2 + d[t + 2] * w3; } const k = (y * W + x) * 4, z = n * n; o[k] = r / z; o[k + 1] = g / z; o[k + 2] = b / z; o[k + 3] = 255; } return { w: W, h: H, d: o }; }

/* ---------- angka tujuh ruas di posisi tetap ---------- */
//      a
//    f   b
//      g
//    e   c
//      d
const RUAS = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', ' ': '', P: 'abefg', F: 'aefg', E: 'aefgd' }, HRF = 'abcdefg';
const POLA = Object.fromEntries(Object.entries(RUAS).map(([k, v]) => [k, [...HRF].map(c => v.includes(c) ? 1 : 0)])), ANGKA = [...'0123456789 '];
// titik contoh tiap ruas, dalam satuan sel (0..1)
const TTK = (() => { const h = (y, a = .24, b = .76) => [0, .2, .4, .6, .8, 1].map(t => [a + (b - a) * t, y]), v = (x, a, b) => [0, .2, .4, .6, .8, 1].map(t => [x, a + (b - a) * t]); return { a: h(.045), g: h(.5, .28, .72), d: h(.955), f: v(.08, .14, .42), b: v(.92, .14, .42), e: v(.08, .58, .86), c: v(.92, .58, .86), lt: [[.5, .2], [.4, .27], [.6, .27], [.5, .34]], lb: [[.5, .66], [.4, .73], [.6, .73], [.5, .8]] }; })();
function sel(m, x0, y0, w, h, sl, tb) { // tb: ambil nilai paling gelap di sekitar titik
  const V = (u, v, r) => { const y = y0 + v * h, x = x0 + u * w + sl * (.5 - v); let b = 999; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(x + i), Y = Math.round(y + j); if (X >= 0 && Y >= 0 && X < m.w && Y < m.h) { const z = m.v[Y * m.w + X]; if (z < b) b = z; } } return b == 999 ? 255 : b; };
  const A = (L, r) => { let s = 0; for (const [u, v] of TTK[L]) s += V(u, v, r); return s / TTK[L].length; }, lt = A('lt', 0), lb = A('lb', 0), bg = { a: lt, b: lt, f: lt, d: lb, c: lb, e: lb, g: (lt + lb) / 2 }; return [...HRF].map(L => bg[L] - A(L, tb));
}
function bacaBaris(m, B, ref, o = {}) {
  const N = B.n, cari = (list) => { let best = null; for (const [dx, dy, k] of list) { let tot = 0; const S = []; for (let i = 0; i < N; i++) { const s = sel(m, B.x + dx + i * B.p * k, B.y + dy, B.w, B.h, B.s, B.tb ?? 1).map(v => clamp(v / ref, -.3, 1.3)); S.push(s); let q = 0; for (const c of ANGKA) { const P = POLA[c]; let z = 0; for (let j = 0; j < 7; j++) z += P[j] ? s[j] - .45 : .3 - Math.max(0, s[j]); if (z > q) q = z; } tot += q; } if (!best || tot > best.tot) best = { tot, S, dx, dy, k }; } return best; };
  const L = [], g = o.geser || [8, 7]; for (let dx = -g[0]; dx <= g[0]; dx += 2) for (let dy = -g[1]; dy <= g[1]; dy += 2) L.push([dx, dy, 1]); let b = cari(L); const L2 = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of [.985, 1, 1.015]) L2.push([b.dx + i, b.dy + j, k]); b = cari(L2);
  const sm = b.S.flat().filter(v => v > .35).sort((a, c) => c - a), kuat = sm.length ? sm[Math.floor(sm.length * .4)] : 0, out = [];
  for (let i = 0; i < N; i++) { const s = b.S[i].map(v => kuat ? v / Math.max(.45, kuat) : v), H = (o.huruf || ANGKA).map(c => { const P = POLA[c]; let e = 0; for (let j = 0; j < 7; j++) { const t = clamp(s[j], 0, 1); e += (P[j] ? 1 - t : t) ** 2; } return [e, c]; }).sort((a, c) => a[0] - c[0]); out.push({ c: H[0][1], e: H[0][0], jarak: H[1][0] - H[0][0], c2: H[1][1], s }); }
  // titik desimal di kanan bawah tiap sel
  const tk = []; if (B.t) for (let i = 0; i < N; i++) { const cx = B.x + b.dx + i * B.p * b.k + B.t[0], cy = B.y + b.dy + B.t[1], r = B.t[2], R = (x, y, r) => { let s = 0, n = 0; for (let j = -r; j <= r; j++) for (let i2 = -r; i2 <= r; i2++) { const X = Math.round(x + i2), Y = Math.round(y + j); if (X >= 0 && Y >= 0 && X < m.w && Y < m.h && i2 * i2 + j * j <= r * r + .5) { s += m.v[Y * m.w + X]; n++; } } return n ? s / n : 255; }; let z = 999; for (let i2 = -2; i2 <= 2; i2++) for (let j = -2; j <= 2; j++) z = Math.min(z, R(cx + i2, cy + j, Math.max(1, r - 1))); tk.push((R(cx, cy - B.h * .28, 2) - z) / ref / Math.max(.45, kuat)); }
  return { sel: out, tk, dx: b.dx, dy: b.dy, k: b.k, kuat };
}
const teksB = r => r.sel.map(z => z.c).join('');
function angkaB(r, koma) { // gabungkan angka dan titik menjadi nilai
  let t = '', yk = 1, mulai = false, i0 = r.sel.findIndex(z => z.c != ' '); if (i0 < 0) return null; let kt = -1; if (koma == null) { let bs = .42; r.tk.forEach((v, i) => { if (i >= i0 && i < r.sel.length - 1 && v > bs) { bs = v; kt = i; } }); } else kt = koma;
  r.sel.forEach((z, i) => { if (i < i0) return; if (z.c == ' ') { yk = 0; t += '?'; } else t += z.c; yk = Math.min(yk, clamp((z.jarak - .1) / .8, 0, 1) * clamp(1.5 - z.e * .8, 0, 1)); if (i == kt) t += '.'; });
  return { t, v: /\?/.test(t) ? null : +t, yk, titik: kt >= 0 };
}
const gelap = (m, x0, y0, x1, y1) => { let a = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a.push(m.v[y * m.w + x]); a.sort((p, q) => p - q); return { bg: a[(a.length * .8) | 0], d: a[(a.length * .08) | 0] }; };
const adaTulisan = (m, k, ref) => { const g = gelap(m, ...k); return (g.bg - g.d) / ref; };
function refLayar(m, B) { let bs = 0; for (const b of B) for (const dy of [-6, -3, 0, 3, 6]) { const s = []; for (let i = 0; i < b.n; i++) s.push(...sel(m, b.x + i * b.p, b.y + dy, b.w, b.h, b.s, b.tb ?? 1)); s.sort((p, q) => q - p); const v = s.slice(0, 6).reduce((p, q) => p + q, 0) / 6; if (v > bs) bs = v; } return Math.max(12, bs * .85); }

/* ---------- Accuenergy Acuvim-L dan Acuvim II ---------- */
const ACU = [35, 111, 188, 264].map(y => ({ x: 182, y, w: 40, h: 63, p: 59, n: 4, s: 5, t: [45, 59, 3] })), ACUB = { x: 106, y: 339, w: 26, h: 45, p: 38.7, n: 8, s: 4, t: [32, 41, 2] };
function bacaAcuvim(L) {
  const m = peta(L, 'min'), ref = refLayar(m, ACU.slice(0, 2)), R = ACU.map(b => bacaBaris(m, b, ref)), hr = [...'PF0E '], h1 = bacaBaris(m, ACU[0], ref, { huruf: hr }), h3 = bacaBaris(m, ACU[2], ref, { huruf: hr }), dy = med(R.slice(0, 2).map(r => r.dy)), dx = med(R.slice(0, 2).map(r => r.dx)), K = (x0, y0, x1, y1) => [x0 + dx, y0 + dy, x1 + dx, y1 + dy].map(Math.round), ada = (...k) => adaTulisan(m, K(...k), ref);
  const out = [], A = R.map(r => angkaB(r)), min = [35, 111, 188, 264].map(y => { const g = [y + 26, y + 38], a = ada(138, g[0], 160, g[1]); return a; }), eH = r => r.sel.reduce((a, z) => a + z.e, 0), t1 = teksB(h1), t3 = teksB(h3), P = (p, a, k = 1, c) => { if (a && a.v != null) out.push({ p, v: +(a.v * k).toFixed(4), yk: a.titik ? a.yk : a.yk * .5, asal: c }); };
  let hal = '';
  if (t3 == 'FPE0' || (t1 == 'PF  ' && (t3[0] == 'F' || t3[2] == 'E'))) { hal = 'PF dan frekuensi'; P('pf', A[1], 1, 1); P('hz', A[3], 1, 3); }
  else { const lab = sel(m, 57 + dx, 46 + dy, 27, 45, 3, 1).map(v => clamp(v / ref, 0, 1.2)), kw = ada(406, 56, 440, 74), MW = ada(406, 79, 444, 98), adaL = adaTulisan(m, K(54, 44, 88, 92), ref), tg = Math.max(...lab);
    if (tg > .35) { const u = v => lab['abcdefg'.indexOf(v)] / tg, tengah = adaTulisan(m, K(66, 56, 76, 66), ref); if (u('f') > .5 && u('e') > .5 && u('g') > .5 && u('a') > .5) { hal = 'Daya per fasa'; P('kw', A[3], MW > kw * 1.25 ? 1000 : 1, 3); if (min[3] > .5 && out.length) out.at(-1).v *= -1; } else if (u('f') < .4 && u('b') < .4) { hal = 'Arus'; const x = [0, 1, 2].map(i => A[i]); if (x.every(a => a?.v != null)) out.push({ p: 'ar', v: +(x.reduce((a, b) => a + b.v, 0) / 3).toFixed(2), yk: Math.min(...x.map(a => a.titik ? a.yk : a.yk * .5)), asal: 0, ket: 'Rata-rata tiga fasa' }); } else if (u('f') > .5 && u('b') > .5 && u('a') < .5) { hal = 'Tegangan'; const x = [0, 1, 2].map(i => A[i]); if (x.every(a => a?.v != null)) out.push({ p: 'tg', v: +(x.reduce((a, b) => a + b.v, 0) / 3).toFixed(1), yk: Math.min(...x.map(a => a.yk)) * .6, asal: 0, ket: 'Rata-rata tiga fasa' }); } }
    else if (A[0]?.v != null && Math.max(ada(410, 137, 468, 155), ada(410, 197, 455, 213)) > .3) { hal = 'Ringkasan daya'; const [a, b, c] = A; P('kw', a, MW > kw * 1.25 ? 1000 : 1, 0); if (out.length && b?.v != null && c?.v > 0) { const s = Math.hypot(a.v, b.v); if (Math.abs(s - c.v) < c.v * .012 + .02) out[0].yk = Math.max(out[0].yk, .97); else if (Math.abs(s - c.v) > c.v * .03) { out[0].yk *= .5; out[0].ket = 'kW, kvar dan kVA di layar tidak sejalan'; } } if (min[0] > .5 && out.length) out[0].v *= -1; } }
  const b = bacaBaris(m, ACUB, ref), kWh = ada(410, 340, 462, 357), kvarh = ada(410, 361, 468, 376), jam = ada(444, 385, 466, 405); const ab = angkaB(b); 
  // letak tulisan di kiri bawah menunjukkan jenis energi: Imp, Total, Net, Exp
  const LB = [['Imp', 340, 350], ['Total', 352, 361], ['Net', 363, 372], ['Exp', 377, 388]].map(([n, a, b]) => [n, ada(12, a, 48, b)]).sort((a, b) => b[1] - a[1]), jenis = LB[0][1] > .12 ? LB[0][0] : ''; let cat = '';
  if (ab?.v != null) { if (kWh > .4 && kWh > kvarh * 1.15) { if (jenis == 'Exp') cat = 'Layar menampilkan energi ekspor (Exp), bukan stand produksi. Tekan tombol E sampai muncul Imp atau Total.'; else out.push({ p: 'sk', v: ab.v, yk: ab.titik ? ab.yk : ab.yk * .5, asal: 4, ket: jenis ? 'Energi ' + jenis : '' }); } else if (kvarh > .4) cat = 'Baris bawah menampilkan kvarh, jadi stand kWh tidak diisi.'; }
  return { tipe: 'Acuvim', hal, cat, nilai: out, dbg: { A: A.map(a => a?.t), b: ab?.t, jenis, LB }, mutu: (hal ? .5 : 0) + out.reduce((a, o) => a + o.yk, 0) / Math.max(1, out.length) };
}

/* ---------- Socomec Diris A40 ---------- */
const SOC = [9, 95, 181, 265].map(y => ({ x: 141, y, w: 40, h: 74, p: 51.3, n: 4, s: 2, t: [48, 75, 3], tb: 2 })), SOCB = { x: 100, y: 355, w: 21, h: 43, p: 30.8, n: 8, s: 2, tb: 1 };
function bacaSocomec(L) {
  const m = peta(L, 'b'), rf = SOC.map(b => refLayar(m, [b])), ref = Math.max(...rf), R = SOC.map((b, i) => bacaBaris(m, b, Math.max(rf[i], ref * .2), { geser: [8, 8] })), A = R.map(r => angkaB(r)), dy = med(R.map(r => r.dy)), dx = med(R.map(r => r.dx)), out = [], ada = (x0, y0, x1, y1) => { const g = gelap(m, x0 + dx, y0 + dy, x1 + dx, y1 + dy); return (g.bg - g.d) / rf[3]; };
  const atas = ada(24, 97, 38, 108), kiri = ada(17, 104, 24, 128), kanan = ada(37, 104, 44, 128), tengahI = ada(27, 112, 34, 150), F = ada(54, 262, 78, 276), rata = (p, n, f) => { const x = A.slice(0, 3); if (x.every(a => a?.v != null)) out.push({ p, v: +(x.reduce((a, b) => a + b.v, 0) / 3).toFixed(n), yk: Math.min(...x.map(a => a.titik ? a.yk : a.yk * .5)) * f, asal: 0, ket: 'Rata-rata tiga fasa' }); }; let hal = '';
  if (F > .3) { hal = 'Tegangan dan frekuensi'; if (A[0]?.v > 90 && A[3]?.v > 40 && A[3].v < 60) { rata('tg', 1, 1); out.push({ p: 'hz', v: A[3].v, yk: A[3].yk, asal: 3 }); } }
  else if (A.every(a => a?.v != null) && Math.abs(A[0].v + A[1].v + A[2].v - A[3].v) < Math.max(.3, A[3].v * .004)) { hal = 'Daya per fasa'; out.push({ p: 'kw', v: A[3].v, yk: Math.max(.97, A[3].yk), asal: 3, ket: 'Cocok dengan jumlah tiga fasa' }); }
  const rb = refLayar(m, [SOCB]) , b = bacaBaris(m, SOCB, rb, { geser: [6, 5] }), ab = angkaB(b, -1); if (ab?.v != null) out.push({ p: 'sk', v: ab.v, yk: ab.yk, asal: 4 });
  return { tipe: 'Socomec Diris A40', hal, cat: hal ? '' : 'Halaman ini belum dikenali. Tekan V F atau P PF pada alat.', nilai: out, baris: A.map(a => a?.t), dbg: { A: A.map(a => a?.t), b: ab?.t, F, ref, rb }, mutu: (hal ? .5 : 0) + out.reduce((a, o) => a + o.yk, 0) / Math.max(1, out.length) };
}

/* ---------- angka LED merah: ION6200 dan PM1200 ---------- */
function cariLed(im) {
  const s = kecil(im, 900), d = s.d, w = s.w, h = s.h, n = w * h, mr = new Uint8Array(n); let hasil = null;
  for (let i = 0, p = 0; i < n; i++, p += 4) mr[i] = d[p] > 120 && d[p] - d[p + 2] > 55 && d[p] - d[p + 1] > 45 ? 1 : 0;
  // inti ruas: paling terang di dalam daerah merah
  const I = new Float32Array(n); for (let i = 0, p = 0; i < n; i++, p += 4) I[i] = .45 * d[p] + .45 * d[p + 1] + .1 * d[p + 2]; const dekat = new Uint8Array(n), r = 3; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mr[y * w + x]) for (let j = -r; j <= r; j += r) for (let k = -r; k <= r; k += r) { const X = x + k, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h) dekat[Y * w + X] = 1; }
  for (const t of [90, 110, 135, 160, 190]) for (const g of [3, 5, 7, 9]) { const on = new Uint8Array(n); for (let i = 0; i < n; i++) on[i] = dekat[i] && I[i] > t ? 1 : 0; const dl = new Uint8Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on[y * w + x]) { for (let j = -g; j <= g; j++) { const Y = y + j; if (Y >= 0 && Y < h) dl[Y * w + x] = 1; } for (let k = -2; k <= 2; k++) { const X = x + k; if (X >= 0 && X < w) dl[y * w + X] = 1; } }
    const K = komponen(w, h, dl).out.map(c => { let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (on[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, x1, y0, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 }; }).filter(c => c.h > h * .03 && c.h < h * .2 && c.w / c.h > .1 && c.w / c.h < .85);
    for (const a of K) { const G = K.filter(c => Math.abs(c.h - a.h) < a.h * .16); if (G.length < 2) continue; const br = []; for (const c of [...G].sort((p, q) => p.y0 - q.y0)) { const cy = (c.y0 + c.y1) / 2, b = br.find(b => Math.abs(b.cy - cy) < a.h * .4); b ? (b.k.push(c), b.cy = b.k.reduce((p, q) => p + (q.y0 + q.y1) / 2, 0) / b.k.length) : br.push({ cy, k: [c] }); }
      br.sort((p, q) => p.cy - q.cy); br.forEach(b => b.k.sort((p, q) => p.x0 - q.x0)); let tot = 0, min = 1; for (const b of br) { b.t = ''; for (const c of b.k) { const [z, y] = angkaLed(on, w, c); b.t += z; tot += y; min = Math.min(min, y); (b.y ??= []).push(y); } } const nilai = tot - .3 * br.length + (a.h / h) * 3; if (!hasil || nilai > hasil.nilai) hasil = { nilai, br, min, h: a.h, k: s.k, on, w, t, g }; } }
  return hasil;
}
function angkaLed(on, W, c) {
  if (c.w / c.h < .34) return ['1', .9]; const sl = c.h * .1, V = (u, v) => { let b = 0; const y = c.y0 + v * (c.h - 1), x = c.x0 + sl * (1 - v) * 1 + u * (c.w - 1 - sl); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) b += on[Math.round(y + j) * W + Math.round(x + i)] || 0; return b / 9; };
  const S = [...HRF].map(L => TTK[L].map(([u, v]) => Math.max(V(u, v), V(clamp(u + (u < .5 ? .05 : -.05), 0, 1), clamp(v + (v < .5 ? .03 : -.03), 0, 1)))).sort((a, b) => a - b).slice(1, 5).reduce((a, b) => a + b, 0) / 4), H = ANGKA.filter(z => z != ' ' && z != '1').map(z => [POLA[z].reduce((e, q, j) => e + (q ? 1 - S[j] : S[j]) ** 2, 0), z]).sort((a, b) => a[0] - b[0]); return [H[0][1], clamp((H[1][0] - H[0][0] - .1) / .7, 0, 1) * clamp(1.6 - H[0][0], 0, 1)];
}
function bacaLed(im, tipe) {
  const L = cariLed(im); if (!L) return null; const T = L.br.map(b => b.t), out = []; let hal = '', cat = ''; const YK = (b, n = 9) => clamp(Math.min(...b.y.slice(0, n)), 0, .95); let yk = 0;
  if (tipe == 'pm1200') { const Z = L.br.filter(b => b.k.length >= 4), a = Z.at(-2), z = Z.at(-1); if (Z.length >= 2 && Math.abs(a.k[0].x0 - z.k[0].x0) < L.h * .5 && z.cy - a.cy < L.h * 1.8) { hal = 'Energi t.Wh'; yk = Math.min(YK(a, 4), YK(z, 4)); out.push({ p: 'sk', v: +(+(a.t.slice(0, 4) + '.' + z.t.slice(0, 4)) * 1000).toFixed(1), yk, asal: 1, ket: 'Dibaca sebagai MWh, lalu dijadikan kWh' }); } else cat = 'Tampilkan halaman t.Wh pada alat, lalu foto lagi.'; }
  else { const kn = b => b.k.at(-1).x1, Z = L.br.filter(b => L.br.some(c => c != b && Math.abs(kn(c) - kn(b)) < L.h * .4 && Math.abs(c.cy - b.cy) < L.h * 2.4)), b = Z.slice(-2); if (Z.length == 2) { hal = 'Energi kWh'; yk = Math.min(YK(b[0]), YK(b[1])); out.push({ p: 'sk', v: +(b[0].t + b[1].t.padStart(3, '0')), yk, asal: 1, ket: 'Gabungan baris B dan C' }); } else if (L.br.length == 1 && T[0].length) { hal = 'Energi kWh'; yk = YK(L.br[0]) * .6; out.push({ p: 'sk', v: +T[0], yk, asal: 1 }); } else cat = 'Baca baris yang sesuai lalu ketik, atau tampilkan halaman kWh.'; }
  return { tipe: tipe == 'pm1200' ? 'Schneider PM1200' : 'ION6200', hal, cat, baris: T, nilai: out, kotak: L.br.map(b => [Math.min(...b.k.map(c => c.x0)) / L.k, Math.min(...b.k.map(c => c.y0)) / L.k, Math.max(...b.k.map(c => c.x1)) / L.k, Math.max(...b.k.map(c => c.y1)) / L.k]), mutu: (hal ? .5 : 0) + yk, dbg: { T, t: L.t, g: L.g } };
}

/* ---------- layar titik (PM5350, Cummins, Deep Sea) dan angka bebas, dibaca dengan Tesseract ---------- */
const TITIK = { pm5350: { n: 'Schneider PM5350', W: 960, H: 880, z: [.27, .15, .71, .36], u: [.72, .17, .99, .35] }, pcc: { n: 'Cummins PowerCommand', W: 1120, H: 860, z: [.19, .575, .45, .672] }, dse: { n: 'Deep Sea Electronics', W: 1040, H: 500, z: [.08, 0, .585, .245] } };
// potongan satu baris angka: abu-abu, kontras diratakan, huruf gelap di atas putih
function siapTeks(L, z, tinggi = 78) {
  const x0 = Math.round(z[0] * L.w), y0 = Math.round(z[1] * L.h), w = Math.round((z[2] - z[0]) * L.w), h = Math.round((z[3] - z[1]) * L.h), hj = kanal, R = k => { const v = []; for (let y = y0; y < y0 + h; y += 3) for (let x = x0; x < x0 + w; x += 3) { const p = (y * L.w + x) * 4; v.push(kanal[k](L.d[p], L.d[p + 1], L.d[p + 2])); } v.sort((a, b) => a - b); return v[(v.length * .97) | 0] - v[(v.length * .03) | 0]; };
  const kn = ['min', 'g', 'lum'].sort((a, b) => R(b) - R(a))[0], g = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = ((y + y0) * L.w + x + x0) * 4; g[y * w + x] = kanal[kn](L.d[p], L.d[p + 1], L.d[p + 2]); }
  const b = haluskan(g, w, h, Math.max(1, Math.round(h / 45))), bg = haluskan(b, w, h, Math.round(h / 1.6)), u = Float32Array.from(b, (v, i) => v - bg[i]), s = [...u].filter((_, i) => i % 5 == 0).sort((a, c) => a - c), md = s[s.length >> 1], lo = s[(s.length * .03) | 0], hi = s[(s.length * .97) | 0], balik = hi - md > (md - lo) * 1.25; for (let i = 0; i < u.length; i++) u[i] = balik ? clamp((hi - u[i]) / (hi - md + 1), 0, 1) : clamp((u[i] - lo) / (md - lo + 1), 0, 1);
  // buang sisa baris atas dan bawah
  const pr = []; for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) n += u[y * w + x] < .45; pr.push(n); } const mx = Math.max(...pr), amb = Math.max(2, mx * .06); let bs = [0, h], a = -1; const seg = []; for (let y = 0; y <= h; y++) { if (y < h && pr[y] > amb) { if (a < 0) a = y; } else if (a >= 0) { seg.push([a, y]); a = -1; } } if (seg.length) { bs = seg.map(q => [...q, q[1] - q[0]]).sort((p, q) => q[2] - p[2])[0]; } const pd = Math.round((bs[1] - bs[0]) * .22), Y0 = Math.max(0, bs[0] - pd), Y1 = Math.min(h, bs[1] + pd);
  const k = tinggi / (Y1 - Y0), W = Math.round(w * k) + 24, H = tinggi + 24, o = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < tinggi; y++) for (let x = 0; x < W - 24; x++) { const X = clamp(x / k, 0, w - 1.01), Y = clamp(Y0 + y / k, 0, h - 1.01), i = Y | 0, j = X | 0, fy = Y - i, fx = X - j, q = i * w + j, v = Y < bs[0] - 1 || Y > bs[1] + 1 ? 1 : (u[q] * (1 - fx) + u[q + 1] * fx) * (1 - fy) + (u[q + w] * (1 - fx) + u[q + w + 1] * fx) * fy, p = ((y + 12) * W + x + 12) * 4; o[p] = o[p + 1] = o[p + 2] = v * 255; }
  let i0 = -1, i1 = -1; for (let x = 12; x < W - 12; x++) { let n = 0; for (let y = 12; y < H - 12; y++) n += o[(y * W + x) * 4] < 130; if (n > tinggi * .14) { if (i0 < 0) i0 = x; i1 = x; } }
  return { w: W, h: H, d: o, tinta: [i0, i1], tinggi: tinggi * (bs[1] - bs[0]) / (Y1 - Y0) };
}
// semua goresan angka harus terbaca: bila ada tinta di luar huruf pertama atau terakhir, ada angka yang terlewat
const utuh = (P, r) => { const S = r.simbol || []; return S.length > 0 && P.tinta[1] - S.at(-1).x < P.tinggi * .62 && S[0].x - P.tinta[0] < P.tinggi * .62; };
function haluskan(g, w, h, r) { if (r < 1) return g; const a = new Float32Array(w * h), b = new Float32Array(w * h); for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += g[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { a[y * w + x] = s / (2 * r + 1); s += g[y * w + Math.min(w - 1, x + r + 1)] - g[y * w + Math.max(0, x - r)]; } } for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += a[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s / (2 * r + 1); s += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x]; } } return b; }
// titik desimal pada potongan: bintik kecil di garis bawah
function cariTitik(T) { const on = new Uint8Array(T.w * T.h); for (let i = 0; i < on.length; i++) on[i] = T.d[i * 4] < 120; const K = komponen(T.w, T.h, on).out.filter(c => c.luas > 12), H = Math.max(...K.map(c => c.y1 - c.y0)), bs = Math.max(...K.map(c => c.y1)); return K.filter(c => c.y1 - c.y0 < H * .24 && c.x1 - c.x0 < H * .24 && c.x1 - c.x0 > H * .05 && c.y1 > bs - H * .12).map(c => (c.x0 + c.x1) / 2); }
// tes(potongan, huruf) -> { teks, yakin 0..1, simbol: [{t,x}] }
async function bacaTeks(im, tipe, q, tes) { let r = null; for (const c of q ? [{ q }] : cariLayar(im).slice(0, 3)) { const x = await teksDi(im, tipe, c.q, tes); if (!r || x.mutu > r.mutu) r = x; if (x.hal) break; } return r; }
async function teksDi(im, tipe, q, tes) {
  const T = TITIK[tipe], C = [{ q }], L = luruskan(im, C[0].q, T.W, T.H), P = siapTeks(L, T.z), r = await tes(P, '0123456789.'), out = []; if (!utuh(P, r)) r.yakin *= .3; let t = r.teks.replace(/[^0-9.]/g, ''), yk = r.yakin, ket = '', hal = '', cat = '';
  if (tipe == 'pm5350') { let u = { teks: '' }; for (const [z, h, tg] of [[T.u, 'GMkWh', 78], [T.u, 'GMkWh', 48], [[T.u[0], T.u[1] - .02, T.u[2] - .03, T.u[3] - .03], 'GMkWh', 60], [T.u, '', 60]]) { u = await tes(siapTeks(L, z, tg), h); if (/[GMk]/i.test(u.teks)) break; } const s = /G/.test(u.teks) ? 1e6 : /M/.test(u.teks) ? 1e3 : /k/i.test(u.teks) ? 1 : 0; if (!/\./.test(t)) { const x = cariTitik(P), S = r.simbol || []; if (x.length == 1 && S.length == t.length) { const i = S.filter(z => z.x < x[0]).length; if (i > 0 && i < t.length) t = t.slice(0, i) + '.' + t.slice(i); } } if (t && s && /^\d+\.\d+$/.test(t)) { hal = 'Energi Del'; const d = t.split('.')[1].length; out.push({ p: 'sk', v: +(+t * s).toFixed(1), yk: yk * .9, asal: 0 }); if (s / 10 ** d > 1) cat = `Layar hanya teliti sampai ${(s / 10 ** d).toLocaleString('id-ID')} kWh, jadi produksi harian akan kasar.`; } }
  else if (tipe == 'pcc') { // empat baris: L1 + L2 + L3 harus sama dengan Total
    const B = []; for (let i = 0; i < 13; i++) { const y = .415 + i * .0265, W = siapTeks(L, [.19, y - .012, .45, y + .062]), x = await tes(W, '0123456789'); B.push([utuh(W, x) ? +x.teks.replace(/\D/g, '') : 0, x.yakin]); } let c = null; for (let i = 3; i < B.length; i++) for (let a = 0; a < i; a++) for (let b = a + 1; b < i; b++) for (let d = b + 1; d < i; d++) { const V = [a, b, d, i].map(z => B[z][0]); if (new Set(V.slice(0, 3)).size == 3 && V[3] > 99 && Math.abs(V[0] + V[1] + V[2] - V[3]) <= 3) c = V[3]; }
    if (c) { hal = 'Energi Total (+kWh)'; t = String(c); out.push({ p: 'sk', v: c, yk: .97, asal: 0, ket: 'Cocok dengan jumlah L1 + L2 + L3' }); } else cat = 'Baris L1, L2, L3 dan Total tidak cocok. Foto ulang tanpa pantulan, atau ketik nilainya.'; }
  else if (/^\d{3,}$/.test(t.replace(/\./g, ''))) { hal = 'Energi kWh'; out.push({ p: 'sk', v: +t.replace(/\./g, ''), yk: yk * .9, asal: 0 }); }
  return { tipe: T.n, id: tipe, q: C[0].q, hal, cat: cat || (hal ? '' : 'Halaman energi tidak terbaca. Tampilkan halaman kWh pada alat, atau geser sudut layar.'), nilai: out, baris: [t], mutu: hal ? .5 + yk : 0 };
}
const TIPE = { acuvim: { n: 'Acuvim-L / Acuvim II', W: 480, H: 420, f: bacaAcuvim }, socomec: { n: 'Socomec Diris A40', W: 480, H: 420, f: bacaSocomec }, ion: { n: 'ION6200 (angka merah)', led: 1 }, pm1200: { n: 'Schneider PM1200 (angka merah)', led: 1 } };
// baca foto. o.tipe: jenis alat bila sudah diketahui, o.q: sudut layar yang digeser operator
function baca(im, o = {}) {
  let bs = null; const C = o.q ? [{ q: o.q, nilai: 1.5 }] : null; let kand = null; for (const t of o.tipe ? [o.tipe] : ['acuvim', 'socomec', 'pm1200', 'ion']) { const T = TIPE[t]; if (!T) continue; if (T.led) { if (bs?.hal && bs.nilai.length && (bs.mutu > .9 || TIPE[bs.id].led)) continue; const r = bacaLed(im, t); if (r && (!bs || r.mutu > bs.mutu)) bs = { ...r, id: t, skor: r.mutu }; continue; } kand = C || kand || cariLayar(im); for (const c of kand) { const r = T.f(luruskan(im, c.q, T.W, T.H)), sk = r.mutu + r.nilai.length * .15 + c.nilai * .5; if (!bs || sk > bs.skor) bs = { ...r, id: t, q: c.q, skor: sk }; if (r.mutu > 1.35 && c.nilai > 1.35) break; } if (bs?.mutu > 1.2) break; }
  return bs;
}
const API = { TIPE, TITIK, bacaTeks, siapTeks, baca, bacaAcuvim, bacaSocomec, bacaLed, cariLed,  sel, bacaBaris, angkaB, kecil, peta, komponen, cariLayar, halus, luruskan, homografi, kanal, luasQ, rasio, jrk, med, clamp };
if (typeof module == 'object') module.exports = API; else root.OCR = API;
})(typeof window == 'undefined' ? global : window);
