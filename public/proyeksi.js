// Proyeksi beban puncak malam: regresi linier berganda pada ln(beban), uji mundur, lalu simulasi cuaca.
// Tanpa DOM, bisa dijalankan di Node.
(function (root) {
const HR = 864e5, num = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / HR, str = n => new Date(n * HR).toISOString().slice(0, 10);
const paskah = y => { const a = y % 19, b = y / 100 | 0, c = y % 100, d = b / 4 | 0, e = b % 4, f = (b + 8) / 25 | 0, g = (b - f + 1) / 3 | 0, h = (19 * a + b - d - g + 15) % 30, i = c / 4 | 0, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451 | 0, mo = (h + l - 7 * m + 114) / 31 | 0; return Date.UTC(y, mo - 1, (h + l - 7 * m + 114) % 31 + 1) / HR; };
const pk = {}; // hari besar yang tanggalnya bisa dihitung: Natal, Tahun Baru, Trihari Suci dan Paskah
const besar = n => { const s = str(n), y = +s.slice(0, 4), md = s.slice(5), p = pk[y] ??= paskah(y); return /^(12-24|12-25|12-26|12-31|01-01)$/.test(md) || (n >= p - 3 && n <= p); };
const hari = n => (n + 4) % 7; // 0 = Minggu
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, q = (a, p) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, l = Math.floor(i); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (i - l); };
function inv(A) { const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i == j))]); for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; if (Math.abs(M[p][i]) < 1e-12) return null; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; for (let j = 0; j < 2 * n; j++) M[i][j] /= d; for (let r = 0; r < n; r++) if (r != i) { const f = M[r][i]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[i][j]; } } return M.map(r => r.slice(n)); }
function ols(X, y) {
  const n = X.length, k = X[0].length, A = Array.from({ length: k }, () => Array(k).fill(0)), c = Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { c[a] += X[i][a] * y[i]; for (let b = 0; b < k; b++) A[a][b] += X[i][a] * X[i][b]; }
  const V = inv(A); if (!V || n <= k + 5) return null; const b = V.map(r => r.reduce((t, v, j) => t + v * c[j], 0)), e = y.map((v, i) => v - X[i].reduce((t, x, j) => t + x * b[j], 0));
  // galat baku Newey-West (7 hari) karena beban harian saling berkorelasi
  const S = Array.from({ length: k }, () => Array(k).fill(0)), Lg = 7; for (let l = 0; l <= Lg; l++) { const w = l ? 1 - l / (Lg + 1) : .5; for (let i = l; i < n; i++) for (let a = 0; a < k; a++) for (let d = 0; d < k; d++) S[a][d] += w * e[i] * e[i - l] * (X[i][a] * X[i - l][d] + X[i - l][a] * X[i][d]); }
  const mul = (P, Q) => P.map(r => Q[0].map((_, j) => r.reduce((t, v, m) => t + v * Q[m][j], 0))), C = mul(mul(V, S), V), my = mean(y), sse = e.reduce((t, v) => t + v * v, 0), sst = y.reduce((t, v) => t + (v - my) ** 2, 0);
  return { b, e, se: C.map((r, i) => Math.sqrt(Math.max(0, r[i]) * n / (n - k))), r2: 1 - sse / sst * (n - 1) / (n - k), sd: Math.sqrt(sse / (n - k)) };
}
const FT = {
  konst: { n: 'Dasar', f: () => 1 }, t: { n: 'Pertumbuhan per tahun', f: (d, o) => (d.n - o.n0) / 365.25 },
  suhu: { n: 'Suhu rata-rata, per 1 °C', f: d => d.w[0] - 27 }, hujan: { n: 'Hujan, per 10 mm', f: d => Math.min(d.w[2], 50) / 10 },
  sabtu: { n: 'Hari Sabtu', f: d => +(hari(d.n) == 6) }, minggu: { n: 'Hari Minggu', f: d => +(hari(d.n) == 0) }, besar: { n: 'Natal, Tahun Baru, Paskah', f: d => +besar(d.n) },
  s1: { n: 'Musim (sin)', f: d => Math.sin(d.n / 365.25 * 2 * Math.PI) }, c1: { n: 'Musim (cos)', f: d => Math.cos(d.n / 365.25 * 2 * Math.PI) }
};
// g = pertumbuhan yang dipaksakan (ln per tahun) bila data belum cukup atau pengguna mengisi sendiri
function latih(D, vs, g) { const o = { n0: D[0].n }, off = d => g == null ? 0 : g * (d.n - o.n0) / 365.25, m = ols(D.map(d => vs.map(v => FT[v].f(d, o))), D.map(d => Math.log(d.p) - off(d))); if (!m) return null; return { ...m, vs, o, g, ln: d => vs.reduce((t, v, i) => t + m.b[i] * FT[v].f(d, o), 0) + off(d) }; }
const mape = (a, f) => mean(a.map((x, i) => Math.abs(x - f[i]) / x)) * 100;

/* data: [{date, p, w:[suhu, maks, hujan]|null}] urut tanggal */
function model(data, opt = {}) {
  let D = data.filter(d => d.p > 0).map(d => ({ ...d, n: num(d.date) })); const cat = [];
  if (D.length < 60) return { galat: `Baru ada ${D.length} hari data. Model perlu minimal 60 hari, idealnya 12 bulan atau lebih.` };
  // buang pencilan: menyimpang > 35% dari median 15 hari sekitar (biasanya padam atau salah catat)
  const med = D.map((d, i) => q(D.slice(Math.max(0, i - 7), i + 8).map(x => x.p), .5)), n0 = D.length; D = D.filter((d, i) => Math.abs(d.p / med[i] - 1) < .35); const buang = n0 - D.length;
  const rentang = D.at(-1).n - D[0].n + 1, adaW = D.filter(d => d.w).length / D.length; let cuaca = adaW >= .8; if (cuaca) D = D.filter(d => d.w); else cat.push(adaW ? `Data cuaca baru tersedia untuk ${Math.round(adaW * 100)}% hari, jadi cuaca belum dipakai.` : 'Belum ada data cuaca, jadi pengaruh cuaca belum dihitung.');
  if (D.length < 60) return { galat: 'Hari yang punya data beban dan cuaca sekaligus kurang dari 60.' };
  let g = null, asal = 'data'; if (opt.g != null) { g = Math.log(1 + opt.g / 100); asal = 'manual'; } else if (rentang < 365) { g = 0; asal = 'nol'; cat.push(`Riwayat baru ${rentang} hari. Kurang dari 1 tahun, pertumbuhan tidak bisa dipisahkan dari musim, jadi dianggap 0%. Isi pertumbuhan manual dari data penjualan atau RUPTL.`); }
  const base = ['konst', ...(g == null ? ['t'] : []), 'sabtu', 'minggu', ...(D.some(d => besar(d.n)) ? ['besar'] : [])], pakai = [...base, ...(cuaca ? ['suhu', 'hujan'] : []), ...(rentang >= 540 ? ['s1', 'c1'] : [])];
  let vs = pakai.slice(), m; const keluar = [];
  for (;;) { m = latih(D, vs, g); if (!m) return { galat: 'Data tidak cukup bervariasi untuk membuat model.' }; let w = null, lo = 1.96; vs.forEach((v, i) => { if (v == 'konst' || v == 't') return; let t = Math.abs(m.b[i] / m.se[i]); if (v == 'suhu' && m.b[i] < 0) t = 0; if (v == 's1' || v == 'c1') { const j = vs.indexOf(v == 's1' ? 'c1' : 's1'); t = Math.max(t, Math.abs(m.b[j] / m.se[j])); } if (t < lo) { lo = t; w = v; } }); if (!w) break; const out = w == 's1' || w == 'c1' ? ['s1', 'c1'] : [w]; keluar.push(...out); vs = vs.filter(v => !out.includes(v)); }
  // uji mundur: 3 kali, tiap kali 30 hari terakhir disembunyikan lalu ditebak
  const uji = [], H = 30; for (let k = 3; k >= 1; k--) { const cut = D.at(-1).n - k * H, tr = D.filter(d => d.n <= cut), te = D.filter(d => d.n > cut && d.n <= cut + H); if (tr.length < 45 || te.length < 15) continue; const o0 = { n0: tr[0].n }, x = latih(tr, vs.filter(v => v == 'konst' || new Set(tr.map(d => FT[v].f(d, o0))).size > 1), g); if (!x) continue; const last = {}; tr.slice(-14).forEach(d => last[hari(d.n)] = d.p); uji.push({ dari: str(cut + 1), sampai: str(cut + H), a: te.map(d => d.p), f: te.map(d => Math.exp(x.ln(d))), b: te.map(d => last[hari(d.n)] ?? tr.at(-1).p), d: te.map(d => d.date) }); }
  const A = uji.flatMap(u => u.a), em = A.length ? mape(A, uji.flatMap(u => u.f)) : null, eb = A.length ? mape(A, uji.flatMap(u => u.b)) : null, bias = A.length ? mean(uji.flatMap(u => u.f.map((f, i) => f / u.a[i] - 1))) * 100 : null;
  const pc = v => (Math.exp(v) - 1) * 100;
  return { m, D, vs, g, asal, cat, buang, rentang, cuaca: cuaca && (vs.includes('suhu') || vs.includes('hujan')), adaCuaca: cuaca, keluar: keluar.filter(v => v != 'c1').map(v => v == 's1' ? 'Pola musim' : FT[v].n), uji, mape: em, mapeNaif: eb, bias, tumbuh: g == null ? pc(m.b[vs.indexOf('t')]) : pc(g), koef: vs.filter(v => v != 'konst').map(v => { const i = vs.indexOf(v); return { v, n: FT[v].n, pct: pc(m.b[i]), t: m.b[i] / m.se[i], lo: pc(m.b[i] - 1.96 * m.se[i]), hi: pc(m.b[i] + 1.96 * m.se[i]) }; }) };
}
/* Simulasi: cuaca tahun-tahun lalu dipasang ke bulan yang sama (blok 7 hari), ditambah galat model dan ketidakpastian pertumbuhan. */
function proyeksi(M, { bulan = 12, tambah = [], n = 400, wx = {} }) {
  let s = 20261229; const R = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, Z = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const { m, D } = M, last = D.at(-1), pool = Array.from({ length: 12 }, () => []); D.forEach((d, i) => { if (d.w) pool[+d.date.slice(5, 7) - 1].push(i); }); const semua = D.map((_, i) => i);
  const it = m.vs.indexOf('t'), sg = it >= 0 ? m.se[it] : 0, y0 = +last.date.slice(0, 4), m0 = +last.date.slice(5, 7) - 1, E = m.e, out = [];
  // penyesuaian tingkat ke 28 hari terakhir supaya proyeksi menyambung dengan kondisi sekarang
  const lev = mean(E.slice(-28)) * .5;
  for (let i = 1; i <= bulan; i++) {
    const y = y0 + Math.floor((m0 + i) / 12), mo = (m0 + i) % 12, a = Date.UTC(y, mo, 1) / HR, b = Date.UTC(y, mo + 1, 1) / HR, P = pool[mo].length >= 14 ? pool[mo] : semua, add = tambah.filter(x => x.bulan <= `${y}-${String(mo + 1).padStart(2, '0')}`).reduce((t, x) => t + x.kw, 0), pk = [], rt = [];
    for (let k = 0; k < n; k++) { const zg = Z() * sg; let mx = 0, tt = 0, j = 0, je = 0; for (let d = a; d < b; d++) { if ((d - a) % 7 == 0) { j = Math.floor(R() * P.length); je = Math.floor(R() * E.length); } const w = wx[str(d)] || D[P[(j + (d - a) % 7) % P.length]].w || [27, 31, 0], x = { n: d, w }, v = Math.exp(m.ln(x) + lev + E[(je + (d - a) % 7) % E.length] + zg * (d - last.n) / 365.25) + add; if (v > mx) mx = v; tt += v; } pk.push(mx); rt.push(tt / (b - a)); }
    out.push({ bln: `${y}-${String(mo + 1).padStart(2, '0')}`, p50: q(pk, .5), p10: q(pk, .1), p90: q(pk, .9), rata: q(rt, .5), add });
  }
  return out;
}
const API = { model, proyeksi, besar, FT, num, str, q, mean };
if (typeof module != 'undefined' && module.exports) module.exports = API; else root.PR = API;
})(typeof window != 'undefined' ? window : globalThis);
