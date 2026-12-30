// Logika neraca daya, data dummy, pembaca Excel dan pembuat format baku.
// Dipakai oleh halaman (app.js) dan bisa dijalankan di Node.
(function (root) {
let DATA = root.DATA || (typeof require != 'undefined' ? require('./data.js') : null);
const ULPL = { MAUMERE: 'ULPL Maumere', ENDE: 'ULPL Ende', MATALOKO: 'ULPL Mataloko' };
const STATUS = { OP: 'Beroperasi', ST: 'Standby', PM: 'Pemeliharaan', RSG: 'Rusak sementara / gangguan', RP: 'Rusak permanen', PR: 'Proses relokasi' };
const PARAM = {
  ta: { n: 'Temp. air', u: '°C', d: 0 }, to: { n: 'Temp. oli', u: '°C', d: 0 }, po: { n: 'Tek. oli', u: 'bar', d: 1 },
  tt: { n: 'Temp. turbo', u: '°C', d: 0 }, vb: { n: 'Teg. baterai', u: 'V', d: 1 }
};
// [bahaya bawah, waspada bawah, waspada atas, bahaya atas]; acuan awal, bisa diubah per merk
const STD0 = { UMUM: { ta: [40, 60, 90, 98], to: [40, 60, 105, 115], po: [2, 3, 7, 8], tt: [null, null, 520, 580], vb: [22, 24, 29.5, 31] }, hop: [3, 7] };
const HRS = [...Array(24).keys()];
const pad = n => String(n).padStart(2, '0');

/* ---------- tanggal ---------- */
const D = {
  num: s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5,
  str: n => { const d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); },
  add: (s, k) => D.str(D.num(s) + k),
  // waktu Flores (WITA, UTC+8), tidak bergantung jam perangkat berada di zona mana
  now: () => { const d = new Date((D.uji ?? Date.now()) + 288e5); return { date: d.toISOString().slice(0, 10), h: d.getUTCHours(), m: d.getUTCMinutes() }; },
  today: () => D.now().date
};

/* ---------- master ---------- */
const DB = { dasar: [], sewa: {}, mesin: [], lokasi: {}, sistem: {}, byK: {}, sysM: {}, lokM: {}, asal: [], asalSewa: {}, unit: {}, py: {}, kp: {}, pyK: {} };
// Mesin sewa di laporan pengusahaan tercatat satu baris per kontrak; di sini dipecah menjadi unit mesin.
function unitSewa(m, cfg) {
  const u = cfg?.length ? cfg : Array.from({ length: m.nu || 1 }, () => ({ dt: m.dt / m.nu, dmn: m.dmn / m.nu, dmp: m.dmp / m.nu })), n = u.length, r = v => Math.round(v * 10) / 10, bagi = (f, i) => cfg?.length ? r(u[i][f] ?? u[i].dt) : i < n - 1 ? r(m[f] / n) : r(m[f] - r(m[f] / n) * (n - 1));
  return u.map((x, i) => ({ ...m, k: m.k + '-' + pad(i + 1), n: x.n || m.n.replace(/ #\d+/, '') + ' UNIT ' + pad(i + 1), dt: bagi('dt', i), dmn: bagi('dmn', i), dmp: bagi('dmp', i), mk: x.mk ?? m.mk, ty: x.ty ?? m.ty, th: x.th ?? m.th, sn: x.sn || '', nu: 1, blk: m.k, kwh: Math.round((m.kwh || 0) / n), bbm: (m.bbm || 0) / n }));
}
// Daftar mesin = daftar awal + perubahan dari ULPL (menu Data unit): { m: mesin, fk: faktor kali, sw: unit sewa, py: penyulang, kp: keypoint }
function setMaster(list, sewa, unit) {
  if (sewa) DB.asalSewa = sewa; if (list) DB.asal = list; if (unit) DB.unit = unit;
  const um = {}, fk = {}; DB.sewa = { ...DB.asalSewa }; for (const x of Object.values(DB.unit)) { Object.assign(um, x?.m); Object.assign(fk, x?.fk); Object.assign(DB.sewa, Object.fromEntries(Object.entries(x?.sw || {}).filter(e => e[1]))); }
  const ada = new Set(DB.asal.map(m => m.k)); DB.dasar = [...DB.asal, ...Object.entries(um).filter(([k, v]) => v?.baru && !ada.has(k)).map(([k]) => ({ k }))].filter(m => !um[m.k]?.hapus).map(m => um[m.k] ? { ...m, ...um[m.k] } : m); list = DB.dasar.flatMap(m => m.o == 'SEWA' ? unitSewa(m, DB.sewa[m.k]) : [m]).map(m => ({ ...m, fk: fk[m.k] ?? m.fk ?? 1 }));
  DB.mesin = list; DB.byK = {}; DB.sysM = {}; DB.lokM = {}; DB.lokasi = {}; DB.sistem = {};
  const L0 = Object.fromEntries(DATA.lokasi.map(x => [x.id, x])), S0 = Object.fromEntries(DATA.sistem.map(x => [x.id, x]));
  for (const m of list) {
    DB.byK[m.k] = m; (DB.sysM[m.s] ??= []).push(m); (DB.lokM[m.l] ??= []).push(m);
    const l = DB.lokasi[m.l] ??= { cap: 0, stok: 0, ...L0[m.l], id: m.l, n: m.l.replace(/-/g, ' '), s: m.s, u: m.u, j: m.j };
    if (m.ll) l.ll = m.ll;
    const s = DB.sistem[m.s] ??= { ...S0[m.s], id: m.s, n: m.sn2 || S0[m.s]?.n || m.s, u: m.u, pltd: false };
    if (m.j == 'PLTD') s.pltd = true;
  }
  DB.py = {}; DB.kp = {}; DB.pyK = {}; for (const x of Object.values(DB.unit)) for (const t of ['py', 'kp']) for (const l in x?.[t] || {}) { if (!DB.lokasi[l]) continue; const a = Object.entries(x[t][l] || {}).filter(e => e[1]).map(([id, v]) => ({ id, l, ...v })).sort((p, q) => (p.ur || 0) - (q.ur || 0) || p.n.localeCompare(q.n)); if (t == 'py') a.forEach(v => { DB.pyK[v.id] = v; }); DB[t][l] = a.filter(v => !v.hapus); }
  cache.clear();
}

/* ---------- data dummy (deterministik, dasar: energi & BBM Juni 2026) ---------- */
const cache = new Map();
const memo = (k, f) => { if (cache.has(k)) return cache.get(k); if (cache.size > 40000) cache.clear(); const v = f(); cache.set(k, v); return v; };
function rnd(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
const SHAPE = [.55, .52, .5, .49, .5, .55, .56, .52, .5, .52, .54, .56, .57, .56, .55, .55, .58, .68, .93, 1, .96, .86, .73, .62];
const SUN = [0, 0, 0, 0, 0, 0, .05, .22, .45, .68, .85, .96, 1, .95, .82, .62, .38, .13, 0, 0, 0, 0, 0, 0];
const meanShape = SHAPE.reduce((a, b) => a + b) / 24;
const kwhOf = ms => ms.reduce((a, m) => a + (m.kwh ?? m.dmp * 250), 0);
function dummyCuaca(u, date) { // suhu rata-rata, suhu maks, hujan
  return memo('W' + u + date, () => {
    const n = D.num(date), m = (+date.slice(5, 7) - 1) + +date.slice(8) / 30, z = [0, 1, 2, 3].reduce((t, i) => t + rnd('w' + u + D.str(n - i)) - .5, 0);
    const t = { MAUMERE: 27.4, ENDE: 27.1, MATALOKO: 26.8 }[u] + 1.3 * Math.cos((m - 10.3) / 12 * 2 * Math.PI) + z * 1.5, wet = m < 3.8 || m > 11, h = rnd('r' + u + date);
    return [Math.round(t * 10) / 10, Math.round((t + 3.8 + z * .5) * 10) / 10, h < (wet ? .5 : .08) ? Math.round(rnd('q' + u + date) * 380) / 10 : 0];
  });
}
function dummyLoad(sid, date) { // beban 24 jam per sistem
  return memo('L' + sid + date, () => {
    const ms = DB.sysM[sid] || [], n = D.num(date), months = (n - D.num('2026-06-15')) / 30.4;
    const peak = kwhOf(ms) / 720 / meanShape, cap = ms.reduce((a, m) => a + (m.j == 'PLTD' ? m.dmp : DB.sistem[sid].pltd ? 0 : m.dmp), 0);
    const c = dummyCuaca(DB.sistem[sid].u, date), f = (1 + .0045 * months) * (1 + .021 * (c[0] - 27.3) - .0006 * Math.min(c[2], 30)) * ([1.02, 1, .99, 1, 1, .98, .97][(n + 4) % 7]) * (.98 + .04 * rnd(sid + date));
    return SHAPE.map((s, h) => Math.round(Math.min(peak * f * s * (.98 + .04 * rnd(sid + date + h)), cap * .96) * 10) / 10);
  });
}
function dummySys(sid, date) {
  return memo('S' + sid + date, () => {
    const ms = DB.sysM[sid], L = dummyLoad(sid, date), hyb = DB.sistem[sid].pltd, out = {}, wk = Math.floor((D.num(date) + 1) / 4);
    const peak = Math.max(...L); let sisa = ms.filter(m => m.j == 'PLTD').reduce((a, m) => a + m.dmp, 0);
    const stat = {};
    for (const m of ms) {
      const g = gmDi(m.k, date); let s = g ? g.jenis : m.st;
      if (!g && !ST.gm.size && s != 'RSG' && s != 'RP' && m.o == 'PLN' && m.j == 'PLTD') { s = 'ST'; const r = rnd(m.k + wk); if (r < .07 && sisa - m.dmp > peak * 1.15) { s = r < .035 ? 'PM' : 'RSG'; sisa -= m.dmp; } }
      stat[m.k] = s;
      const e = () => Array(24).fill(null);
      out[m.k] = { st: e(), dmp: e(), kw: e(), ta: e(), to: e(), po: e(), tt: e(), vb: e(), sk: e(), tg: e(), ar: e(), hz: e(), ...(m.j == 'PLTS' ? { soc: e(), ir: e(), tb: e(), cd: e(), cw: e() } : { pf: e() }) };
    }
    const order = ms.filter(m => m.j == 'PLTD' && !/RSG|PM|RP|PR/.test(stat[m.k])).sort((a, b) => (b.o == 'SEWA') - (a.o == 'SEWA') || (b.jop - a.jop) || b.dmp - a.dmp);
    const pv = ms.filter(m => m.j == 'PLTS'), w = .6 + .7 * rnd('sun' + sid + date);
    for (const h of HRS) {
      let need = L[h]; const run = {};
      for (const m of pv) {
        const k = hyb ? Math.min(m.kwh / 30 / 7.1 * SUN[h] * w, need * .6, m.dmp) : Math.min(need / pv.length, m.dmp);
        run[m.k] = Math.round(k * 10) / 10;
      }
      for (const m of pv) need -= run[m.k];
      let cap = 0; const on = [];
      for (const m of order) { if (need <= 0.05 || (cap * .85 >= need)) break; on.push(m); cap += m.dmp; }
      let left = Math.round(need * 10) / 10;
      on.forEach((m, i) => { const v = i == on.length - 1 ? left : Math.round(need * m.dmp / cap * 10) / 10; run[m.k] = Math.min(m.dmp, Math.round(v * 10) / 10); left -= v; });
      for (const m of ms) {
        const r = out[m.k], off = /RSG|PM|RP|PR/.test(stat[m.k]), kw = run[m.k] || 0;
        r.st[h] = off ? stat[m.k] : m.j == 'PLTS' ? (kw > 0 || !SUN[h] ? 'OP' : 'ST') : kw > 0 ? 'OP' : 'ST';
        r.dmp[h] = off ? 0 : m.dmp; r.kw[h] = off ? 0 : kw;
        if (m.j == 'PLTS') { r.soc[h] = Math.round(62 + 34 * Math.sin((h - 12) / 24 * 2 * Math.PI) * (.75 + .25 * w) - 6 * rnd(m.k));
          if (!off) { r.tg[h] = Math.round(398 + 6 * (rnd('g' + sid + date + h) - .5)); r.tb[h] = r1(27 + 6 * SUN[h] + 2 * rnd('tb' + sid + date + h)); r.ar[h] = r1(kw * 1000 / (1.732 * 400 * .95)); r.ir[h] = Math.round(SUN[h] * Math.min(1, w) * (880 + 80 * rnd(sid + date + h))); r.hz[h] = +(50 + (rnd('f' + sid + date + h) - .5) * .3).toFixed(2); r.cd[h] = h > 5 && h < 16 ? 'CHARGING' : 'DISCHARGING'; r.cw[h] = w > 1 ? 'CERAH' : w > .8 ? 'BERAWAN' : w > .68 ? 'MENDUNG' : 'HUJAN'; } continue; }
        if (off) continue;
        const b = rnd('b' + m.k) - .5, sick = rnd('x' + m.k) < .13 ? .4 + .6 * rnd(m.k + wk) : 0, z = t => rnd(m.k + date + h + t) - .5, q = kw / m.dmp;
        r.vb[h] = +((r.st[h] == 'OP' ? 27.4 : 25.3) + b * .9 + z('v') * .3 - (rnd('vb' + m.k) < .06 ? 2 : 0)).toFixed(1);
        if (r.st[h] != 'OP') continue;
        r.tg[h] = Math.round(398 + z('g') * 6); r.pf[h] = +(.86 + z('c') * .06).toFixed(2); r.hz[h] = +(50 + z('f') * .3).toFixed(2); r.ar[h] = Math.round(kw * 1000 / (Math.sqrt(3) * r.tg[h] * r.pf[h]));
        r.ta[h] = Math.round(72 + 11 * q + b * 7 + z('a') * 3 + sick * 13);
        r.to[h] = Math.round(82 + 13 * q + b * 8 + z('o') * 3 + sick * 12);
        r.po[h] = +(5.2 - .9 * q + b * .8 + z('p') * .2 - sick * 1.9).toFixed(1);
        r.tt[h] = Math.round(325 + 165 * q + b * 45 + z('t') * 14 + sick * 75);
      }
    }
    for (const m of ms) { let t = Math.floor((D.num(date) - 20000) * m.dmp * 24); out[m.k].kw.forEach((v, h) => { t += v || 0; out[m.k].sk[h] = Math.round(t); }); }
    return out;
  });
}
const lokKwh = (l, date) => DB.lokM[l].filter(m => m.j == 'PLTD').reduce((a, m) => a + dummySys(m.s, date)[m.k].kw.reduce((x, y) => x + y, 0), 0);
function sfcOf(l) { const ms = DB.lokM[l].filter(m => m.j == 'PLTD'), k = kwhOf(ms), b = ms.reduce((a, m) => a + (m.bbm || 0), 0); return k > 500 && b ? Math.min(.36, Math.max(.24, b / k)) : .28; }
const dummyUse = (l, date) => memo('U' + l + date, () => Math.round(lokKwh(l, date) * sfcOf(l)));
function dummyBbm(l, date) {
  return memo('B' + l + date, () => {
    const ms = DB.lokM[l].filter(m => m.j == 'PLTD'), avg = ms.reduce((a, m) => a + (m.bbm || 0), 0) / 30, n = D.num(date);
    if (avg < 5) return { a: Math.round(DB.lokasi[l].stok || 5000), t: 0, p: dummyUse(l, date) > 0 ? 0 : 0 };
    let P = 6 + Math.floor(rnd('P' + l) * 6); const buf = 4 + Math.floor(rnd('F' + l) * 9);
    const ref = Math.max(...['2026-06-10', '2026-10-05', '2026-12-10'].map(d => dummyUse(l, d)), avg); let S0 = Math.round(ref * 1.12 * (P + buf) / 100) * 100; const cap = (DB.lokasi[l].cap || 0) * .95; if (cap > ref * 5 && S0 > cap) { S0 = Math.round(cap); P = Math.max(2, Math.min(P, Math.floor(S0 / ref / 1.12 - 2))); }
    const ph = Math.floor(rnd('H' + l) * P), k = (n + ph) % P, c0 = n - k, use = (a, b) => { let t = 0; for (let i = a; i < b; i++) t += dummyUse(l, D.str(i)); return t; };
    const p = dummyUse(l, date);
    if (k) return { a: S0 - use(c0, n), t: 0, p };
    const a = Math.max(0, S0 - use(c0 - P, c0)); return { a, t: S0 - a, p };
  });
}

/* ---------- pengambilan data: database dulu, lalu dummy bila diizinkan ---------- */
const INP0 = { ta: [20, 120], to: [20, 150], po: [0.5, 12], tt: [50, 750], vb: [10, 60], soc: [0, 100], tg: [100, 1000], ar: [0, 5000], ir: [0, 1400], hz: [45, 55], pf: [0.3, 1], tb: [5, 80], pr: [0, 1500], pv: [0.2, 24] };
const ST = { logs: new Map(), daily: new Map(), isi: new Map(), gm: new Map(), gp: new Map(), demo: true, std: STD0, inp: INP0 }; // kunci: tanggal_ULPL
// isian tiap jenis mesin. PLTS memakai parameter sendiri, bukan parameter mesin diesel
// besaran listrik PLTD, dibaca dari power meter mesin
const EL = { tg: { n: 'Tegangan', u: 'V', d: 0 }, ar: { n: 'Arus', u: 'A', d: 0 }, hz: { n: 'Frekuensi', u: 'Hz', d: 2 }, pf: { n: 'Cos φ', u: '', d: 2 } };
const PV = { tg: EL.tg, ar: EL.ar, hz: EL.hz, soc: { n: 'SOC baterai', u: '%' }, ir: { n: 'Irradiance', u: 'W/m²' }, tb: { n: 'Temp. baterai', u: '°C' } };
const PIL = { cd: { n: 'Status baterai', o: { CHARGING: 'Charging', DISCHARGING: 'Discharging', STANDBY: 'Standby' } }, cw: { n: 'Cuaca', o: { CERAH: 'Cerah', BERAWAN: 'Berawan', MENDUNG: 'Mendung', HUJAN: 'Hujan' } } };
const ISID = ['dmp', 'kw', 'tg', 'ar', 'hz', 'pf', 'ta', 'to', 'po', 'tt', 'vb', 'sk', 'fk'], ISIP = ['dmp', 'kw', 'tg', 'ar', 'hz', 'soc', 'ir', 'tb', 'cd', 'cw', 'sk', 'fk'], isiDari = m => m.j == 'PLTS' ? ISIP : ISID;
const sah = (f, z) => f == 'st' ? !!STATUS[z] : PIL[f] ? !!PIL[f].o[z] : typeof z == 'number' && z >= 0;
const FY = { r: { n: 'Arus R', u: 'A' }, s: { n: 'Arus S', u: 'A' }, t: { n: 'Arus T', u: 'A' }, v: { n: 'Tegangan', u: 'kV' }, kw: { n: 'Beban', u: 'kW' } };
const loksis = s => Object.values(DB.lokasi).filter(l => l.s == s);
const day = (date, u) => ST.daily.get(date + '_' + u);
const src = (date, sid) => { const d = day(date, DB.sistem[sid].u); return d?.lk && loksis(sid).some(l => d.lk[l.id]?.some(v => v != null)) ? 'db' : ST.demo && !DB.sysM[sid].every(m => m.baru) ? 'dummy' : 'kosong'; };
function rec(k, date) { const m = DB.byK[k], s = src(date, m.s); if (s == 'db') return ST.logs.get(date + '_' + m.u)?.m?.[k] || null; return s == 'dummy' ? dummySys(m.s, date)[k] : null; }
function sysLoad(sid, date) { const s = src(date, sid); if (s == 'dummy') return dummyLoad(sid, date); const o = Array(24).fill(null); if (s == 'db') { const d = day(date, DB.sistem[sid].u); for (const l of loksis(sid)) d.lk[l.id]?.forEach((v, h) => { if (v != null) o[h] = Math.round(((o[h] || 0) + v) * 10) / 10; }); } return o; }
// tanggal terakhir yang stok BBM-nya sungguhan; lokasi yang sudah punya data asli tidak lagi memakai angka dummy
function bbmLalu(l, date, n) { const u = DB.lokasi[l].u; for (let i = 1, d = date; i <= n; i++) { d = D.add(d, -1); if (day(d, u)?.bbm?.[l]) return d; } return null; }
function bbm(l, date, asli) { const d = day(date, DB.lokasi[l].u)?.bbm?.[l]; if (d) return { ...d, src: 'db' }; return ST.demo && !asli && !bbmLalu(l, date, 31) && !DB.lokM[l].every(m => m.baru) ? { ...dummyBbm(l, date), src: 'dummy' } : null; }
const lokPltd = () => Object.values(DB.lokasi).filter(l => DB.lokM[l.id].some(m => m.j == 'PLTD'));
function hop(l, date) {
  const t = bbm(l, date), use = []; if (!t) { const d = bbmLalu(l, date, 3); if (d) { const x = hop(l, d); return { akhir: x.akhir, avg: x.avg, hop: x.hop, ada: true, dari: d, src: 'db' }; } }
  for (let i = 0; i < 7; i++) { const x = bbm(l, D.add(date, -i), t?.src == 'db'); if (x && x.p != null) use.push(x.p); }
  const avg = use.length ? use.reduce((a, b) => a + b) / use.length : null, ak = t && t.a != null ? t.a + (t.t || 0) - (t.p || 0) : null;
  return { ...t, akhir: ak, avg, hop: ak != null && avg > 0 ? ak / avg : null, ada: !!t };
}

/* ---------- neraca per sistem ---------- */
const OFF = /^(RSG|PM|RP|PR)$/;
function sysAt(sid, date, h) {
  const r = { id: sid, dt: 0, dmn: 0, dmp: 0, pln: 0, sewa: 0, plts: 0, load: null, max: 0, maxN: '', lapor: 0, n: 0, pltd: DB.sistem[sid].pltd };
  for (const m of DB.sysM[sid]) {
    r.dt += m.dt; r.dmn += m.dmn; r.n++;
    const x = rec(m.k, date), st = x?.st?.[h] ?? null, kw = x?.kw?.[h] ?? null;
    if (st == null && kw == null) continue;
    r.lapor++;
    const a = OFF.test(st) ? 0 : x.dmp?.[h] ?? m.dmp;
    r.dmp += a; if (m.j == 'PLTS') r.plts += a; else if (m.o == 'SEWA') r.sewa += a; else r.pln += a;
    if (kw != null) r.load = (r.load || 0) + kw;
    if (m.j == 'PLTD' && a / (m.nu || 1) > r.max) { r.max = a / (m.nu || 1); r.maxN = m.n; }
  }
  const base = r.pltd ? r.pln + r.sewa : r.plts;
  r.cad = r.load == null ? null : base - r.load;
  if (r.load == null) r.k = null; else if (r.cad < 0) r.k = -1; else r.k = r.pltd ? (r.max ? Math.floor(r.cad / r.max + 1e-9) : 0) : 99;
  r.lbl = r.k == null ? 'Belum lapor' : r.k < 0 ? 'Defisit' : r.pltd ? r.k ? 'N-' + r.k : 'Siaga' : 'Normal';
  r.lv = r.k == null ? 'na' : r.k < 0 ? 'def' : r.k == 0 ? 'bad' : r.k == 1 ? 'warn' : 'ok';
  return r;
}
const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
function agg(ids, date, h) {
  const s = ids.map(i => sysAt(i, date, h)), o = { s };
  for (const f of ['dt', 'dmn', 'dmp', 'pln', 'sewa', 'plts', 'lapor', 'n']) o[f] = sum(s, x => x[f]);
  o.load = s.some(x => x.load != null) ? sum(s, x => x.load) : null;
  o.cad = s.some(x => x.pltd && x.cad != null) ? sum(s, x => x.pltd ? x.cad : 0) : null;
  return o;
}

// neraca satu hari: puncak siang = tertinggi 07.00-16.00, puncak malam = 19.00. Status dihitung pada puncak yang lebih tinggi.
function harian(is, date) {
  const L = is.map(s => sysLoad(s, date)), t = h => L.some(l => l[h] != null) ? sum(L, l => l[h]) : null; let hs = null; for (let h = 7; h < 17; h++) if (t(h) != null && (hs == null || t(h) > t(hs))) hs = h;
  const siang = hs == null ? null : t(hs), malam = t(19); let h = siang != null && siang > (malam ?? -1) ? hs : malam != null ? 19 : null; if (h == null) for (let i = 0; i < 24; i++) if (t(i) != null && (h == null || t(i) > t(h))) h = i;
  const x = agg(is, date, h ?? 19), base = x.s.some(y => y.pltd) ? sum(x.s.filter(y => y.pltd), y => y.pln + y.sewa) : x.plts, bb = x.s.some(y => y.pltd) ? sum(x.s.filter(y => y.pltd), y => y.load) : x.load, cad = x.load == null ? null : base - bb;
  return { ...x, h, hs, siang, malam, puncak: x.load, cad, rm: cad == null || !bb ? null : cad / bb * 100, max: Math.max(0, ...x.s.map(y => y.max)), maxN: x.s.reduce((a, y) => y.max > (a?.max || 0) ? y : a, null)?.maxN || '', lbl: x.s.length == 1 ? x.s[0].lbl : '', lv: x.s.length == 1 ? x.s[0].lv : '' };
}
// produksi kWh satu mesin dalam satu hari: selisih stand dikali faktor kali. Selisih negatif berarti meter diganti dan tidak dihitung.
function prod(k, date) {
  const x = rec(k, date), m = DB.byK[k]; if (!x || !m) return null; const L = ST.logs.get(date + '_' + m.u)?.m?.[k]; if (src(date, m.s) != 'db') return { kwh: sum(x.kw, v => v), awal: x.sk[0] == null ? null : x.sk[0] - (x.kw[0] || 0), akhir: x.sk[23], fk: m.fk, dummy: 1 };
  return prodStand(k, date, L ? rekapStand({ [k]: L }).sk[k] : undefined);
}
// z = [stand pertama, stand terakhir, kWh di dalam hari, faktor kali]. hari > 1 berarti stand sempat kosong, jadi produksinya gabungan beberapa hari
function prodStand(k, date, z = day(date, DB.byK[k]?.u)?.sk?.[k]) { if (!z) return null; const y = standLalu(k, date); return { kwh: z[2] + (y && z[0] >= y.sk ? (z[0] - y.sk) * z[3] : 0), awal: y ? y.sk : z[0], akhir: z[1], fk: z[3], n: 1, hari: y?.hari || 1, tanpaAwal: !y }; }
// produksi satu bulan per hari: s = dari stand, b = dari beban per jam (dipakai hanya bila stand belum diisi)
function prodBulan(k, ym) {
  const u = DB.byK[k].u, H = []; let kwh = 0, beban = 0, ns = 0, akhir = null; for (let d = ym + '-01'; d <= akhirBulan(ym); d = D.add(d, 1)) { const s = prodStand(k, d), b = day(d, u)?.kh?.[k] ?? null; if (s) { kwh += s.kwh; ns++; akhir = s.akhir; } if (b != null) beban += b; H.push({ d, s, b }); }
  return { H, kwh, beban, ns, akhir, awal: standAwal(k, ym) };
}

/* ---------- kondisi mesin ---------- */
const lim = (mk, p) => ST.std[mk]?.[p] || ST.std.UMUM[p];
function evalP(m, p, v, st) {
  if (v == null) return 0; const [a, b, c, d] = lim(m.mk, p), low = p == 'vb' || p == 'po' || st == 'OP';
  if ((d != null && v >= d) || (low && a != null && v <= a)) return 2;
  if ((c != null && v >= c) || (low && b != null && v < b)) return 1; return 0;
}
function cond(m, date, h) {
  const x = rec(m.k, date), st = x?.st?.[h] ?? null, r = { st, kw: x?.kw?.[h] ?? null, lv: 0, bad: [] };
  for (const p in PARAM) { const v = x?.[p]?.[h] ?? null; r[p] = v; r['_' + p] = evalP(m, p, v, st); if (r['_' + p]) r.bad.push(p); r.lv = Math.max(r.lv, r['_' + p]); }
  r.lbl = st == null ? 'Belum lapor' : OFF.test(st) ? STATUS[st] : ['Baik', 'Waspada', 'Bahaya'][r.lv];
  r.cls = st == null ? 'na' : OFF.test(st) ? 'off' : ['ok', 'warn', 'bad'][r.lv];
  return r;
}

/* ---------- format baku Excel ---------- */
const COL = [['TANGGAL', 12], ['JAM', 7], ['KODE MESIN', 17], ['SISTEM', 20], ['LOKASI', 20], ['MESIN', 46], ['STATUS', 9], ['DAYA MAMPU PASOK (kW)', 13], ['BEBAN (kW)', 11], ['TEMP AIR (°C)', 10], ['TEMP OLI (°C)', 10], ['TEK OLI (bar)', 10], ['TEMP TURBO (°C)', 11], ['TEG BATERAI (V)', 11], ['STAND KWH METER', 14], ['FAKTOR KALI KWH METER', 11], ['ARUS (A)', 10], ['SOC BATERAI PLTS (%)', 12], ['IRRADIANCE (W/m²)', 12], ['FREKUENSI (Hz)', 11], ['CHARGING / DISCHARGING', 15], ['CUACA', 12], ['TEGANGAN (V)', 11], ['COS PHI', 9], ['TEMP BATERAI PLTS (°C)', 12], ['KETERANGAN', 28]];
const KEY = [null, null, null, null, null, null, 'st', 'dmp', 'kw', 'ta', 'to', 'po', 'tt', 'vb', 'sk', 'fk', 'ar', 'soc', 'ir', 'hz', 'cd', 'cw', 'tg', 'pf', 'tb'];
const PCOL = [['TANGGAL', 12], ['JAM', 7], ['KODE PENYULANG', 18], ['LOKASI', 22], ['PENYULANG', 30], ['ARUS R (A)', 11], ['ARUS S (A)', 11], ['ARUS T (A)', 11], ['TEGANGAN (kV)', 12], ['BEBAN (kW)', 12], ['KETERANGAN', 28]];
const MCOL = [['KODE MESIN', 'k'], ['MESIN', 'n'], ['ULPL', 'u'], ['SISTEM', 's'], ['LOKASI', 'l'], ['JENIS', 'j'], ['KEPEMILIKAN', 'o'], ['MERK', 'mk'], ['TYPE', 'ty'], ['SERI', 'sn'], ['TAHUN OPERASI', 'th'], ['KODE SENTRAL', 'ks'], ['SENTRAL', 'sen'], ['DAYA TERPASANG (kW)', 'dt'], ['DAYA MAMPU NETTO (kW)', 'dmn'], ['DAYA MAMPU PASOK (kW)', 'dmp'], ['JUMLAH UNIT', 'nu'], ['KONDISI', 'st'], ['LATITUDE', 'lat'], ['LONGITUDE', 'lng'], ['JAM OPERASI JUNI 2026', 'jop'], ['PRODUKSI JUNI 2026 (kWh)', 'kwh'], ['BBM JUNI 2026 (L)', 'bbm'], ['FAKTOR KALI KWH METER', 'fk']];
const thin = { style: 'thin', color: { argb: 'FFD5DEEA' } }, BOX = { top: thin, left: thin, bottom: thin, right: thin };
const fill = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + c } });
function head(ws, row, cols, mandatory) {
  cols.forEach(([t, w], i) => { const c = ws.getCell(row, i + 1); c.value = t; c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fill(mandatory && mandatory(i) ? '0B63B0' : '0B2F5E'); c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; c.border = BOX; if (w) ws.getColumn(i + 1).width = w; });
  ws.getRow(row).height = 42;
}
function title(ws, t, s) { ws.getCell('A1').value = t; ws.getCell('A1').font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF0B2F5E' } }; ws.getCell('A2').value = s; ws.getCell('A2').font = { name: 'Arial', size: 10, color: { argb: 'FF5B6B80' } }; }
function dateCell(ws, date) {
  ws.getCell('A3').value = 'TANGGAL LOGSHEET'; ws.getCell('A3').font = { name: 'Arial', size: 10, bold: true };
  const c = ws.getCell('C3'); c.value = new Date(date + 'T00:00:00Z'); c.numFmt = 'dd/mm/yyyy'; c.fill = fill('FFF4C2'); c.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF0000FF' } }; c.border = BOX; c.alignment = { horizontal: 'center' };
  ws.getCell('D3').value = '← ubah di sini, kolom TANGGAL ikut berubah'; ws.getCell('D3').font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF5B6B80' } };
}
function buildTemplate(wb, { date, ulpls = Object.keys(ULPL), isi = false }) {
  const F = { name: 'Arial', size: 10 }, G = { name: 'Arial', size: 10, color: { argb: 'FF5B6B80' } }, I = { name: 'Arial', size: 10, color: { argb: 'FF0000FF' } }, dv = new Date(date + 'T00:00:00Z');
  const p = wb.addWorksheet('PETUNJUK'); p.getColumn(1).width = 26; p.getColumn(2).width = 92;
  title(p, 'Format baku logsheet mesin – UPK Flores', 'Satu file untuk 3 ULPL, hanya sistem isolated. ' + (isi ? 'Angka di file ini adalah CONTOH (dummy).' : ''));
  [['Cara pakai', '1) Ubah tanggal di sel C3 pada sheet LOG dan BBM. 2) Isi kolom biru muda per mesin per jam. 3) Impor file ini di menu Impor Data.'],
  ['Satu file, satu hari', 'Simpan file baru untuk setiap tanggal. Bila ingin menggabung beberapa hari dalam satu sheet, tempel tanggal sebagai nilai di kolom TANGGAL.'],
  ['Kunci data', 'TANGGAL + JAM + KODE MESIN. Jangan mengubah KODE MESIN dan judul kolom. Nama sheet dan urutan baris boleh berubah.'],
  ['JAM', '00 sampai 23. Baris 19 (beban puncak malam) diberi warna kuning.'],
  ['STATUS', Object.entries(STATUS).map(([a, b]) => a + ' = ' + b.toLowerCase()).join('; ') + '. Mesin PM, RSG, RP dan PR dihitung daya mampunya 0.'],
  ['DAYA MAMPU PASOK', 'Sudah terisi dari database mesin. Ubah hanya bila mesin sedang derating.'],
  ['Parameter mesin', 'Tegangan, arus, frekuensi, cos phi, temp air, temp oli, tekanan oli, temp turbo dan tegangan baterai untuk semua PLTD. Untuk mesin sewa, parameter boleh dikosongkan bila tidak tersedia. '],
  ['Parameter PLTS', 'Stand kWh, faktor kali, arus, SOC baterai, irradiance, frekuensi, tegangan, temp baterai, charging / discharging / standby, dan cuaca (cerah, berawan, mendung, hujan). Kolom abu-abu tidak perlu diisi.'],
  ['FAKTOR KALI KWH METER', 'Rasio CT × PT pada kWh meter. Produksi = selisih stand × faktor kali. Isi 1 bila stand sudah langsung kWh. Sudah terisi dari menu Data unit.'],
  ['Sheet PENYULANG', 'Arus R, S, T, tegangan dan beban tiap penyulang per jam. Nama penyulang diatur ULPL di menu Data unit, jadi sheet ini hanya muncul bila sudah ada penyulang.'],
  ['Batas isi', 'Beban di atas daya mampu dan angka parameter di luar batas input tidak akan disimpan. Stand kWh meter tidak boleh lebih kecil dari jam sebelumnya.'],
  ['Baris kosong', 'Boleh dikosongkan, tidak akan menimpa data yang sudah ada. File jam 00–12 dan jam 13–23 boleh diimpor terpisah.'],
  ['Sheet BBM', 'Satu baris per lokasi tangki per hari. STOK AKHIR dihitung otomatis. HOP dihitung aplikasi: stok akhir ÷ rata-rata pemakaian 7 hari.'],
  ['MASTER_MESIN', 'Diambil dari form Pengusahaan UPK Flores Juni 2026. Untuk menambah atau memindah mesin, ubah di sini lalu impor. Mesin sewa satu baris per kontrak, JUMLAH UNIT menentukan banyaknya mesin. Daya tiap unit diatur di menu Pengaturan.'],
  ['STANDAR_PARAMETER', 'Batas waspada dan bahaya. Angka awal adalah acuan umum mesin diesel, bukan dari manual book. Tambah baris per MERK untuk batas khusus.']
  ].forEach((r, i) => { const x = p.getRow(i + 4); x.values = r; x.getCell(1).font = { ...F, bold: true }; x.getCell(2).font = F; x.getCell(2).alignment = { wrapText: true, vertical: 'top' }; x.getCell(1).alignment = { vertical: 'top' }; x.height = r[1].length > 95 ? 30 : 17; });

  for (const u of ulpls) {
    const ws = wb.addWorksheet('LOG_' + u, { views: [{ state: 'frozen', xSplit: 6, ySplit: 5 }] });
    title(ws, 'Logsheet per jam – ' + ULPL[u], isi ? 'CONTOH ISI: data dummy' : 'Isi kolom G sampai Y. Kolom B sampai F jangan diubah.'); dateCell(ws, date); head(ws, 5, COL, i => i > 5);
    let r = 6;
    for (const m of DB.mesin.filter(m => m.u == u)) {
      const x = isi ? dummySys(m.s, date)[m.k] : null;
      for (const h of HRS) {
        const row = ws.getRow(r), pv = m.j == 'PLTS';
        row.values = [{ formula: '$C$3', result: dv }, h, m.k, DB.sistem[m.s].n, DB.lokasi[m.l].n, m.n, x ? x.st[h] : null, x ? x.dmp[h] : m.dmp, ...KEY.slice(8).map(k => k == 'fk' ? m.fk : x?.[k]?.[h] ?? null), null];
        for (let c = 1; c <= COL.length; c++) {
          const cl = row.getCell(c), dead = pv ? (c >= 10 && c <= 14) || c == 24 : [18, 19, 21, 22, 25].includes(c);
          cl.font = c > 6 ? I : G; cl.border = h ? BOX : { ...BOX, top: { style: 'medium', color: { argb: 'FF0B63B0' } } };
          cl.fill = fill(dead ? 'E9EDF2' : c > 6 ? (h == 19 ? 'FFF4C2' : 'F1F7FF') : h == 19 ? 'FFF9E0' : 'FFFFFF');
          if (c == 1) cl.numFmt = 'dd/mm/yyyy'; if (c == 2) cl.numFmt = '00'; if (c == 3) cl.numFmt = '@'; if (c == 8 || c == 9 || c == 15 || c == 17) cl.numFmt = '#,##0.0'; if (c == 12 || c == 14) cl.numFmt = '0.0'; if (c == 20 || c == 24) cl.numFmt = '0.00';
          if (c < 3 || c == 7 || c == 21 || c == 22) cl.alignment = { horizontal: 'center' };
        }
        r++;
      }
    }
    const end = r - 1;
    ws.dataValidations.add('G6:G' + end, { type: 'list', allowBlank: true, formulae: ['"' + Object.keys(STATUS).join(',') + '"'], showErrorMessage: true, errorTitle: 'Status', error: 'Pilih OP, ST, PM, RSG, RP atau PR' });
    [['H', 0, 20000], ['I', 0, 20000], ['J', 0, 150], ['K', 0, 180], ['L', 0, 15], ['M', 0, 900], ['N', 0, 60], ['O', 0, 9999999999], ['P', 0.001, 100000], ['Q', 0, 5000], ['R', 0, 100], ['S', 0, 1400], ['T', 45, 55], ['W', 0, 1000], ['X', 0, 1], ['Y', 0, 80]].forEach(([c, a, b]) => ws.dataValidations.add(`${c}6:${c}${end}`, { type: 'decimal', operator: 'between', allowBlank: true, formulae: [a, b], showErrorMessage: true, errorTitle: 'Angka di luar rentang', error: `Isi angka ${a} sampai ${b}` }));
    [['U', 'cd'], ['V', 'cw']].forEach(([c, p]) => ws.dataValidations.add(`${c}6:${c}${end}`, { type: 'list', allowBlank: true, formulae: ['"' + Object.keys(PIL[p].o).join(',') + '"'], showErrorMessage: true, errorTitle: PIL[p].n, error: 'Pilih ' + Object.keys(PIL[p].o).join(', ') }));
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: end, column: COL.length } };
  }
  const PY = Object.values(DB.py).flat().filter(p => ulpls.includes(DB.lokasi[p.l].u)); if (PY.length) {
    const ws = wb.addWorksheet('PENYULANG', { views: [{ state: 'frozen', xSplit: 5, ySplit: 5 }] }); title(ws, 'Beban penyulang per jam', 'Isi kolom F sampai J. Kolom B sampai E jangan diubah.'); dateCell(ws, date); head(ws, 5, PCOL, i => i > 4); let r = 6;
    for (const p of PY) for (const h of HRS) { const row = ws.getRow(r++); row.values = [{ formula: '$C$3', result: dv }, h, p.id, DB.lokasi[p.l].n, p.n]; for (let c = 1; c <= PCOL.length; c++) { const cl = row.getCell(c); cl.border = BOX; cl.font = c > 5 ? I : G; if (c > 5) cl.fill = fill(h == 19 ? 'FFF4C2' : 'F1F7FF'); if (c == 1) cl.numFmt = 'dd/mm/yyyy'; if (c == 2) cl.numFmt = '00'; if (c > 5 && c < 11) cl.numFmt = '#,##0.0'; } }
  }
  const b = wb.addWorksheet('BBM', { views: [{ state: 'frozen', ySplit: 5, xSplit: 3 }] });
  title(b, 'Stok BBM harian per lokasi (liter)', isi ? 'CONTOH ISI: data dummy' : 'Isi stok awal, penerimaan dan pemakaian.'); dateCell(b, date);
  head(b, 5, [['TANGGAL', 12], ['ULPL', 12], ['KODE LOKASI', 20], ['LOKASI', 22], ['STOK AWAL (L)', 14], ['PENERIMAAN (L)', 14], ['PEMAKAIAN (L)', 14], ['STOK AKHIR (L)', 14], ['KETERANGAN', 28]], i => i > 3 && i != 7);
  let r = 6;
  for (const l of lokPltd().filter(l => ulpls.includes(l.u))) {
    const x = isi ? dummyBbm(l.id, date) : null, row = b.getRow(r);
    row.values = [{ formula: '$C$3', result: dv }, l.u, l.id, l.n, x ? x.a : null, x ? x.t : null, x ? x.p : null, { formula: `IF(COUNT(E${r}:G${r})=0,"",E${r}+F${r}-G${r})`, result: x ? x.a + x.t - x.p : '' }, null];
    for (let c = 1; c < 10; c++) { const cl = row.getCell(c); cl.border = BOX; cl.font = c > 4 && c != 8 ? I : F; if (c > 4 && c != 8) cl.fill = fill('F1F7FF'); cl.numFmt = c == 1 ? 'dd/mm/yyyy' : c > 4 && c < 9 ? '#,##0' : 'General'; } r++;
  }
  const w = wb.addWorksheet('MASTER_MESIN', { views: [{ state: 'frozen', ySplit: 5, xSplit: 2 }] });
  title(w, 'Database mesin – sistem isolated UPK Flores', 'Sumber: form Pengusahaan Juni 2026. Impor sheet ini hanya bila daftar mesin berubah.');
  head(w, 5, MCOL.map(([t, k]) => [t, k == 'n' ? 50 : k == 'sen' ? 38 : k == 'k' || k == 'ty' || k == 'sn' || k == 'l' || k == 's' ? 20 : 13]));
  DB.dasar.forEach((m, i) => { const ll = DB.lokasi[m.l].ll || []; const row = w.getRow(6 + i); row.values = MCOL.map(([, k]) => k == 'lat' ? ll[0] : k == 'lng' ? ll[1] : m[k] ?? null); row.eachCell({ includeEmpty: true }, (c, n) => { c.font = F; c.border = BOX; if (n >= 14 && n <= 16 || n > 20 && n < 24) c.numFmt = '#,##0.0'; }); if (m.o == 'SEWA') row.getCell(17).fill = fill('FFF4C2'); });
  w.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + DB.dasar.length, column: MCOL.length } };
  const s = wb.addWorksheet('STANDAR_PARAMETER'); title(s, 'Standar parameter mesin', 'MERK = UMUM berlaku untuk semua mesin yang tidak punya baris khusus.');
  head(s, 5, [['MERK', 16], ['PARAMETER', 18], ['SATUAN', 10], ['BAHAYA BAWAH', 12], ['WASPADA BAWAH', 12], ['WASPADA ATAS', 12], ['BAHAYA ATAS', 12]], i => i > 2);
  r = 6; for (const mk in ST.std) if (mk != 'hop') for (const k in PARAM) if (ST.std[mk][k]) { const row = s.getRow(r++); row.values = [mk, PARAM[k].n, PARAM[k].u, ...ST.std[mk][k]]; for (let c = 1; c < 8; c++) { row.getCell(c).font = c > 3 ? I : F; row.getCell(c).border = BOX; } }
  return wb;
}

/* ---------- pembaca Excel ---------- */
const norm = s => String(s ?? '').toUpperCase().replace(/\(.*?\)/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
function toNum(v) {
  if (v == null || v === '') return null; if (typeof v == 'number') return isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/\s/g, ''); if (!s || s == '-') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^-?\d*\.?\d+$/.test(s) ? +s : NaN;
}
function toDate(v) {
  if (typeof v == 'number' && v > 40000 && v < 80000) return D.str(Math.floor(v) - 25569);
  const s = String(v ?? '').trim(); let m;
  const ok = (y, a, b) => { const t = `${y}-${pad(+a)}-${pad(+b)}`; return +a >= 1 && +a <= 12 && D.str(D.num(t)) == t ? t : null; };
  if (m = s.match(/^(\d{4})-(\d\d?)-(\d\d?)/)) return ok(m[1], m[2], m[3]);
  if (m = s.match(/^(\d\d?)[\/\-.](\d\d?)[\/\-.](\d{4})/)) return ok(m[3], m[2], m[1]); return null;
}
function toHour(v) {
  if (typeof v == 'number') { const h = v > 0 && v < 1 ? Math.round(v * 24) : v; return Number.isInteger(h) && h >= 0 && h < 24 ? h : null; }
  const m = String(v ?? '').trim().match(/^(\d\d?)([:.]00)?(:00)?$/); return m && +m[1] < 24 ? +m[1] : null;
}
const RANGE = { dmp: [0, 20000], kw: [0, 20000], sk: [0, 9999999999], fk: [0.001, 100000] }, range = p => RANGE[p] || ST.inp[p] || INP0[p];
const blank = m => Object.fromEntries(['st', ...isiDari(m)].map(f => [f, Array(24).fill(null)]));
function parse(XLSX, wb) {
  const out = { logs: {}, bbm: {}, py: {}, np: 0, hist: {}, cuaca: {}, nh: 0, nw: 0, master: null, std: null, err: [], n: 0, nb: 0, sheets: [] };
  const E = (sh, r, t) => out.err.push({ sh, r, t });
  for (const sh of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sh], { header: 1, raw: true, defval: null, blankrows: true });
    const hi = rows.slice(0, 25).findIndex(r => { const s = r.map(norm); return s.includes('KODE MESIN') || s.includes('KODE PENYULANG') || s.includes('KODE LOKASI') || (s.includes('PARAMETER') && s.includes('MERK')) || (s.includes('TANGGAL') && (s.includes('SUHU RATA RATA') || r.some(x => DB.sistem[String(x).trim()]))); });
    if (hi < 0) continue;
    const H = rows[hi].map(norm), at = (...n) => H.findIndex(x => n.includes(x)), first = hi + 1 + ((wb.Sheets[sh]['!ref'] && XLSX.utils.decode_range(wb.Sheets[sh]['!ref']).s.r) || 0);
    const body = rows.slice(hi + 1), rn = i => first + i + 1;
    if (at('KODE MESIN') >= 0 && at('JAM') >= 0) {
      const c = { d: at('TANGGAL'), h: at('JAM'), k: at('KODE MESIN'), st: at('STATUS'), dmp: at('DAYA MAMPU PASOK'), kw: at('BEBAN'), ta: at('TEMP AIR'), to: at('TEMP OLI'), po: at('TEK OLI', 'TEKANAN OLI'), tt: at('TEMP TURBO'), vb: at('TEG BATERAI', 'TEGANGAN BATERAI'), soc: at('SOC BATERAI PLTS', 'SOC BATERAI'), sk: at('STAND KWH METER', 'STAND KWH'), fk: at('FAKTOR KALI KWH METER', 'FAKTOR KALI'), ar: at('ARUS PLTS', 'ARUS'), ir: at('IRRADIANCE'), hz: at('FREKUENSI'), cd: at('CHARGING DISCHARGING', 'STATUS BATERAI'), cw: at('CUACA'), tg: at('TEGANGAN'), pf: at('COS PHI', 'COS Φ', 'COSPHI', 'PF'), tb: at('TEMP BATERAI PLTS', 'TEMP BATERAI') };
      const miss = ['d', 'st', 'kw'].filter(k => c[k] < 0); if (miss.length) { E(sh, hi + 1, 'Judul kolom TANGGAL, STATUS atau BEBAN tidak ditemukan'); continue; }
      out.sheets.push(sh); const seen = new Set();
      body.forEach((r, i) => {
        const g = k => c[k] >= 0 ? r[c[k]] : null;
        if (['st', 'kw', 'ta', 'to', 'po', 'tt', 'vb', 'soc', 'sk', 'ar', 'ir', 'hz', 'cd', 'cw', 'tg', 'pf', 'tb'].every(k => g(k) == null || String(g(k)).trim() === '')) return;
        const k = String(g('k') ?? '').trim(), m = DB.byK[k], d = toDate(g('d')), h = toHour(g('h'));
        if (!m) return E(sh, rn(i), DB.dasar.some(x => x.k == k) ? 'Mesin sewa sekarang diisi per unit, pakai kode ' + k + '-01 dan seterusnya' : 'Kode mesin "' + k + '" tidak ada di database'); if (!d) return E(sh, rn(i), 'Tanggal tidak terbaca: ' + (g('d') ?? 'kosong')); if (h == null) return E(sh, rn(i), 'Jam harus 0–23: ' + (g('h') ?? 'kosong'));
        const key = d + h + '|' + k; if (seen.has(key)) E(sh, rn(i), 'Baris ganda untuk ' + m.n + ' jam ' + pad(h) + ', dipakai baris terakhir'); seen.add(key);
        const v = {}; let st = String(g('st') ?? '').trim().toUpperCase(); if (st && !STATUS[st]) { E(sh, rn(i), 'Status "' + st + '" tidak dikenal, dikosongkan'); st = ''; }
        for (const p of isiDari(m)) { if (PIL[p]) { const t = String(g(p) ?? '').trim().toUpperCase(); if (t && PIL[p].o[t]) v[p] = t; else if (t) E(sh, rn(i), `${PIL[p].n} "${t}" tidak dikenal, dikosongkan`); continue; } const x = toNum(g(p)); if (x == null) continue; const R = range(p); if (isNaN(x) || x < R[0] || x > R[1]) { E(sh, rn(i), `${H[c[p]]} "${g(p)}" tidak wajar, dikosongkan`); continue; } v[p] = x; }
        if (v.sk == null) delete v.fk; if (!st && v.kw != null) st = v.kw > 0 ? 'OP' : 'ST';
        if (v.kw == null && st && st != 'OP') v.kw = 0;
        const mx = Math.min(v.dmp ?? m.dmp, m.dmn || m.dt); if (v.kw > mx) return E(sh, rn(i), `Beban ${v.kw} kW melebihi daya mampu ${m.n} (${mx} kW), baris tidak disimpan`);
        const o = (out.logs[d + '_' + m.u] ??= {})[k] ??= blank(m); if (st) o.st[h] = st; for (const p in v) o[p][h] = v[p]; out.n++;
      });
    } else if (at('KODE PENYULANG') >= 0) {
      const c = { d: at('TANGGAL'), h: at('JAM'), k: at('KODE PENYULANG'), r: at('ARUS R'), s: at('ARUS S'), t: at('ARUS T'), v: at('TEGANGAN'), kw: at('BEBAN') }; out.sheets.push(sh);
      body.forEach((r, i) => {
        const v = {}; let any = 0; for (const p in FY) { const x = toNum(r[c[p]]); if (x == null) continue; any = 1; v[p] = x; } if (!any) return; const P = DB.pyK[String(r[c.k] ?? '').trim()], d = toDate(r[c.d]), h = toHour(r[c.h]); if (!P || P.hapus) return E(sh, rn(i), 'Kode penyulang "' + r[c.k] + '" tidak ada di Data unit'); if (!d || h == null) return E(sh, rn(i), 'Tanggal atau jam tidak terbaca');
        const e = cekPy(v).blok; if (e.length) return E(sh, rn(i), `${P.n}: ${e[0][1]}, baris tidak disimpan`); const o = (out.py[d + '_' + DB.lokasi[P.l].u] ??= {})[P.id] ??= blankPy(); for (const p in v) o[p][h] = v[p]; out.np++;
      });
    } else if (at('KODE LOKASI') >= 0 && at('PEMAKAIAN') >= 0) {
      const c = { d: at('TANGGAL'), l: at('KODE LOKASI'), a: at('STOK AWAL'), t: at('PENERIMAAN'), p: at('PEMAKAIAN') }; out.sheets.push(sh);
      body.forEach((r, i) => {
        const v = {}; let any = 0; for (const p of ['a', 't', 'p']) { const x = toNum(r[c[p]]); if (x == null) continue; if (isNaN(x) || x < 0) { E(sh, rn(i), 'Angka BBM tidak terbaca: ' + r[c[p]]); continue; } v[p] = x; any = 1; } if (!any) return;
        const l = DB.lokasi[String(r[c.l] ?? '').trim()], d = toDate(r[c.d]); if (!l) return E(sh, rn(i), 'Kode lokasi "' + r[c.l] + '" tidak ada'); if (!d) return E(sh, rn(i), 'Tanggal tidak terbaca');
        if (v.a != null && v.a + (v.t || 0) - (v.p || 0) < 0) E(sh, rn(i), 'Stok akhir ' + l.n + ' negatif, periksa kembali');
        (out.bbm[d + '_' + l.u] ??= {})[l.id] = v; out.nb++;
      });
    } else if (at('KODE MESIN') >= 0 && at('DAYA TERPASANG') >= 0) {
      const ix = MCOL.map(([t, k]) => [k, at(norm(t))]), list = [];
      body.forEach((r, i) => {
        const m = {}; for (const [k, j] of ix) m[k] = j < 0 ? null : r[j]; if (m.k == null) return; m.k = String(m.k).trim(); for (const k of ['ty', 'sn', 'th', 'ks', 'sen', 'mk', 'n', 'st', 'j', 'o']) m[k] = m[k] == null ? '' : String(m[k]).trim();
        for (const k of ['dt', 'dmn', 'dmp', 'jop', 'kwh', 'bbm', 'nu', 'lat', 'lng', 'fk']) m[k] = toNum(typeof m[k] == 'string' && /lat|lng/.test(k) ? parseFloat(m[k]) : m[k]) || 0;
        m.u = String(m.u ?? '').toUpperCase().replace('ULPL', '').trim(); m.mk = m.mk.toUpperCase(); for (const k of ['s', 'l']) m[k] = String(m[k] ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-'); m.nu = m.nu || 1; { const o = DB.dasar.find(x => x.k == m.k); m.fk = m.fk || DB.byK[m.k]?.fk || 1; const sn2 = o?.sn2 || (DB.sistem[m.s]?.n != m.s && DB.sistem[m.s]?.n); if (sn2) m.sn2 = sn2; } if (m.lat && m.lng) m.ll = [m.lat, m.lng]; delete m.lat; delete m.lng;
        if (!ULPL[m.u] || !m.s || !m.l || !/^PLT[DS]$/.test(m.j) || !m.n) return E(sh, rn(i), 'Data mesin ' + m.k + ' belum lengkap (ULPL, sistem, lokasi, jenis PLTD/PLTS)'); list.push(m);
      });
      const a = JSON.stringify(list.map(m => [m.k, m.n, m.u, m.s, m.l, m.j, m.o, m.mk, m.dt, m.dmn, m.dmp, m.nu, m.st, m.fk])), b = JSON.stringify(DB.dasar.map(m => [m.k, m.n, m.u, m.s, m.l, m.j, m.o, m.mk, m.dt, m.dmn, m.dmp, m.nu, m.st, m.o == 'SEWA' ? m.fk || 1 : DB.byK[m.k]?.fk ?? 1]));
      if (new Set(list.map(m => m.k)).size < list.length) E(sh, hi + 1, 'Ada kode mesin ganda, MASTER_MESIN tidak dipakai'); else if (list.length && a != b) { out.master = list; out.sheets.push(sh); }
    } else if (at('SUHU RATA RATA') >= 0) {
      const c = [at('SUHU RATA RATA'), at('SUHU MAKS'), at('CURAH HUJAN')], cu = at('ULPL'); out.sheets.push(sh);
      body.forEach((r, i) => { const v = c.map(j => j < 0 ? null : toNum(r[j])); if (v[0] == null) return; const d = toDate(r[at('TANGGAL')]), u = String(r[cu] ?? '').toUpperCase().replace('ULPL', '').trim(); if (!d || !ULPL[u]) return E(sh, rn(i), 'Tanggal atau ULPL tidak terbaca'); if (isNaN(v[0]) || v[0] < 10 || v[0] > 40 || isNaN(v[2] ?? 0) || v[2] < 0 || v[2] > 600) return E(sh, rn(i), 'Suhu atau hujan tidak wajar, baris dilewati'); (out.cuaca[u] ??= {})[d] = [v[0], isNaN(v[1]) ? null : v[1], v[2] ?? 0]; out.nw++; });
    } else if (at('TANGGAL') >= 0 && at('PARAMETER') < 0) {
      const cs = rows[hi].map((x, j) => [String(x ?? '').trim(), j]).filter(x => DB.sistem[x[0]]); out.sheets.push(sh);
      body.forEach((r, i) => { if (!cs.some(([, j]) => r[j] != null && r[j] !== '')) return; const d = toDate(r[at('TANGGAL')]); if (!d) return E(sh, rn(i), 'Tanggal tidak terbaca'); for (const [s, j] of cs) { const v = toNum(r[j]); if (v == null) continue; if (isNaN(v) || v <= 0 || v > 50000) { E(sh, rn(i), `Beban ${s} tidak terbaca: ${r[j]}`); continue; } (out.hist[s] ??= {})[d] = v; out.nh++; } });
    } else if (at('PARAMETER') >= 0) {
      const std = { hop: ST.std.hop }; body.forEach((r, i) => {
        const mk = String(r[at('MERK')] ?? '').trim().toUpperCase(), p = Object.keys(PARAM).find(p => norm(PARAM[p].n) == norm(r[at('PARAMETER')])); if (!mk || !p) return;
        const v = ['BAHAYA BAWAH', 'WASPADA BAWAH', 'WASPADA ATAS', 'BAHAYA ATAS'].map(t => toNum(r[at(t)])); if (v.some(x => x != null && isNaN(x))) return E(sh, rn(i), 'Batas standar tidak terbaca'); (std[mk] ??= {})[p] = v;
      });
      std.UMUM = { ...STD0.UMUM, ...std.UMUM }; const f = s => JSON.stringify(Object.keys(s).sort().map(k => [k, k == 'hop' ? s[k] : Object.keys(PARAM).map(p => s[k][p] || 0)])); if (f(std) != f(ST.std)) { out.std = std; out.sheets.push(sh); }
    }
  }
  return out;
}
// gabung tanpa menimpa sel yang kosong
function merge(old, neu) { const o = JSON.parse(JSON.stringify(old || {})); for (const k in neu) { const t = o[k] ??= DB.pyK[k] ? blankPy() : blank(DB.byK[k] || {}); for (const f in neu[k]) neu[k][f].forEach((v, h) => { if (v != null) (t[f] ??= Array(24).fill(null))[h] = v; }); } return o; }
const blankPy = () => Object.fromEntries(Object.keys(FY).map(f => [f, Array(24).fill(null)]));
const r1 = v => Math.round(v * 10) / 10;
function ringkas(m, f = 'l') { const s = {}; for (const k in m) { const x = DB.byK[k]; if (!x || !m[k]?.kw) continue; const t = s[x[f]] ??= Array(24).fill(null); m[k].kw.forEach((v, h) => { if (v != null) t[h] = r1((t[h] || 0) + v); }); } return s; }
// gabung bertingkat, sama dengan cara update() di database: objek digabung, sisanya diganti
function gabung(a, b) { for (const k in b) { const v = b[k]; if (v && typeof v == 'object' && !Array.isArray(v)) a[k] = gabung(a[k] && typeof a[k] == 'object' && !Array.isArray(a[k]) ? a[k] : {}, v); else a[k] = v; } return a; }

/* ---------- stand kWh harian dan stand awal bulan ---------- */
// daily.sk[kode] = [stand pertama, stand terakhir, kWh di dalam hari itu, faktor kali]; daily.kh[kode] = kWh menurut beban per jam
function rekapStand(ms) {
  const sk = {}, kh = {}; for (const k in ms) { const m = DB.byK[k], t = ms[k]; if (!m || !t) continue; const v = (t.kw || []).filter(x => x != null); kh[k] = v.length ? r1(sum(v, x => x)) : null; let a = null, f = null, d = 0, fk = m.fk ?? 1; (t.sk || []).forEach((x, h) => { if (x == null) return; fk = t.fk?.[h] ?? fk; if (a == null) f = x; else if (x >= a) d += (x - a) * fk; a = x; }); sk[k] = f == null ? null : [f, a, r1(d), fk]; } return { sk, kh };
}
const akhirBulan = ym => D.add(D.str(D.num(ym + '-28') + 7).slice(0, 7) + '-01', -1), saIsi = (k, ym) => DB.unit[DB.byK[k]?.u]?.sa?.[ym]?.[k];
// stand terakhir sebelum tanggal itu. Awal bulan memakai angka yang diisi ULPL; bila kosong, otomatis dari stand akhir bulan lalu
function standLalu(k, date) {
  const u = DB.byK[k]?.u; for (let i = 1, d = date; i <= 75; i++) { if (d.slice(8) == '01') { const v = saIsi(k, d.slice(0, 7)); if (v != null) return { sk: v, hari: i - 1, isi: 1, dari: d }; } d = D.add(d, -1); const z = day(d, u)?.sk?.[k]; if (z) return { sk: z[1], hari: i, dari: d }; } return null;
}
const standAwal = (k, ym) => standLalu(k, ym + '-01');
/* ---------- pembaca logsheet "BH Size M" (sheet INPUT) ---------- */
const hsh = s => { let a = 2166136261, b = 5381; for (const c of s) { a = Math.imul(a ^ c.charCodeAt(0), 16777619); b = Math.imul(b, 33) ^ c.charCodeAt(0); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const polos = s => String(s ?? '').toUpperCase().replace(/^\s*(PENYULANG|P\.)\s*/, 'P').replace(/[^A-Z0-9]/g, ''), s4 = s => String(s ?? '').replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
function angka(v) { if (typeof v == 'number') return isFinite(v) ? v : null; const m = String(v ?? '').match(/\d+(?:[.,]+\d+)?/); return m ? +m[0].replace(/[.,]+/, '.') : null; }
function jamBH(v) { if (typeof v == 'number') return v >= 0 && v < 1 ? Math.round(v * 24) % 24 : null; const m = String(v ?? '').match(/^\s*(\d{1,2})[;:.](\d{2})/); return m && +m[1] < 24 ? +m[1] : null; }
function waktuBH(v) { let h, m; if (typeof v == 'number' && v < 1 && v >= 0) { const t = Math.round(v * 1440) % 1440; h = Math.floor(t / 60); m = t % 60; } else { const s = typeof v == 'number' ? String(v) : String(v ?? '').trim(), x = s.match(/^(\d{1,2})[;:.,](\d{1,2})/); if (!x) return null; h = +x[1]; m = x[2].length == 1 ? (+(x[2] + '0') < 60 ? +(x[2] + '0') : +x[2]) : +x[2]; } return h < 24 && m < 60 ? pad(h) + ':' + pad(m) : null; }
function bacaBH(XLSX, wb, us) {
  const S = n => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: true, range: 'A1:CZ' + (XLSX.utils.decode_range(wb.Sheets[n]['!ref']).e.r + 1) }) : null, T = S('INPUT'); if (!T || !T.slice(0, 12).some(r => r.some(x => /PT\s+\w+ \(#\d+\)|\([A-Z0-9]{4}\)/.test(x)) && r.includes('TEG.'))) return null;
  const hd = T.findIndex(r => r.includes('TEG.') && r.includes('R')), grp = T.slice(0, hd).findLast?.(r => r.some(x => /^P\. /.test(x))) || T[hd - 1], cat = [], out = { bh: 1, logs: {}, py: {}, bbm: {}, gp: [], gm: [], unit: [], cat, hari: 0, n: 0, np: 0, baru: [] }, C0 = T[hd];
  const semua = DB.mesin.filter(m => boleh(us, m.s)), init = b => { const n = DB.dasar.find(x => x.k == b)?.n || ''; return (n.match(/\(([^()]*)\)\s*$/)?.[1] || n).replace(/^PT\.?\s*/, '').split(/\s+/).map(x => x[0]).join(''); };
  const cari = t => { let x; if (x = t.match(/PT\s+(\w+)\s*\(#(\d+)\)/)) return semua.find(m => m.blk && init(m.blk) == x[1].toUpperCase() && +m.k.split('-').pop() == +x[2]); if (x = t.match(/^(?:PLN\s+)?(.*?)\s*\(([A-Z0-9]{4})\)/i)) { const g = semua.filter(m => !m.blk && s4(m.sn) == x[2].toUpperCase()); return g.find(m => x[1].toUpperCase().startsWith(m.mk.split(' ')[0])) || (g.length == 1 ? g[0] : null); } };
  const kol = [], tak = []; C0.forEach((t, c) => { if (typeof t != 'string' || !/\(#?\w+\)/.test(t)) return; const m = cari(t); m ? kol.push([c, m.k, m]) : tak.push([c, t]); });
  const hit = {}; kol.forEach(([, , m]) => { hit[m.l] = (hit[m.l] || 0) + 1; }); const lok = Object.entries(hit).sort((a, b) => b[1] - a[1])[0]?.[0]; if (!lok) return { bh: 1, err: 'Nama mesin di sheet INPUT tidak cocok dengan mesin unit Anda di Data unit' }; const L = DB.lokasi[lok];
  // data nama dan daya terpasang
  const NR = S('NameRef') || [], ND = S('NERACA DAYA') || [], ref = t => { const r = NR.find(x => x[5] == t || x[6] == t); return { dt: angka(r?.[7]), sn: r?.[4], mk: r?.[2], ty: r?.[3] }; }, dtN = t => angka(ND.find(r => r[0] == t)?.[7]);
  const um = [], sw = {}, pindah = []; for (const [c, t] of tak) { const r = ref(t), mk = String(r.mk || t.replace(/\s*\(.*/, '')).toUpperCase(), sn = String(r.sn ?? t.match(/\((\w+)\)/)?.[1] ?? '').replace(/\.0$/, ''), k = ('BH-' + lok.replace(/^PLT[DS]-/, '').slice(0, 3) + '-' + t.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')).slice(0, 30); out.baru.push(`${L.n} ${t}`); um.push({ k, n: `${L.n} ${t}`, mk, ty: r.ty || '', sn, th: '', dt: r.dt || dtN(t) || 0, o: 'PLN', c }); kol.push([c, k, { k, l: lok, baru: 1, dt: r.dt }]); }
  // penyulang
  const fy = [], pB = [...(DB.py[lok] || [])].map(p => ({ id: p.id, n: p.n })); let nm = null; C0.forEach((t, c) => { if (typeof grp[c] == 'string' && /^P\. /.test(grp[c])) nm = grp[c].trim(); const f = { R: 'r', S: 's', T: 't', 'TEG.': 'v' }[t]; if (!f || !nm) return; let p = pB.find(x => polos(x.n) == polos(nm)); if (!p) pB.push(p = { id: 'bh' + hsh(lok + nm).slice(0, 18), n: nm }); let g = fy.find(x => x.id == p.id); if (!g) fy.push(g = { id: p.id, c: {} }); g.c[f] ??= c; });
  const cCos = C0.findIndex((t, c) => T.slice(0, hd + 1).some(r => /COS/.test(r[c] ?? ''))), cM = T.slice(hd).findIndex ? (() => { for (const r of T.slice(hd)) { const c = r.findIndex(x => /^DAYA MAMPU/.test(x)); if (c >= 0) return c; } })() : 12;
  const hr = {}, dm = {}; let d = null; for (const r of T.slice(hd + 1)) { const a = r[cM - 1], m = r[cM]; if (typeof a == 'number' && a > 40000) d = D.str(Math.round(a) - 25569); if (!d || m == null) continue; if (/^DAYA MAMPU (SIANG|MALAM)/.test(m)) { (dm[d] ??= {})[/SIANG/.test(m) ? 's' : 'm'] = r; continue; } const h = jamBH(m); if (h != null) ((hr[d] ??= {})[h]) ??= r; }
  const now = D.now(), dmp = (c, d, h) => { const z = h < 7 ? dm[D.add(d, -1)]?.m : dm[d]?.[h < 17 ? 's' : 'm'], y = z ?? dm[d]?.s ?? dm[d]?.m, v = y?.[c]; return typeof v == 'number' ? v : /GG/i.test(v ?? '') ? 'GG' : v == null ? null : String(v).trim() == '-' ? 'GG' : angka(v); }, GG = {}; let akhir = null, lebih = 0, bersih = 0;
  for (const d of Object.keys(hr).sort()) for (let h = 0; h < 24; h++) { const r = hr[d][h]; if (!r || d > now.date || (d == now.date && h > now.h)) continue; if (!kol.some(([c]) => typeof r[c] == 'number')) continue; const id = d + '_' + L.u, lg = out.logs[id] ??= {}; akhir = d; out.n++;
    for (const [c, k, m] of kol) { const v = typeof r[c] == 'number' ? r[c] : angka(r[c]), x = dmp(c, d, h), t = lg[k] ??= blank({ j: 'PLTD' }), op = v > 0; let a = x; if (a == 'GG' || a == null) { const y = dm[d]?.s?.[c], z = dm[d]?.m?.[c]; a = op ? (typeof y == 'number' && y) || (typeof z == 'number' && z) || v : 0; } t.st[h] = op ? 'OP' : x == 'GG' ? 'RSG' : 'ST'; t.dmp[h] = a; t.kw[h] = v || 0; if (v > a) lebih++; if (x == 'GG') (GG[d] ??= new Set()).add(k); }
    const cs = angka(r[cCos]) || .95; for (const f of fy) { const o = {}; for (const p in f.c) { const q = r[f.c[p]]; o[p] = angka(q); if (typeof q == 'string' && o[p] != null) bersih++; } if (o.r == null && o.s == null && o.t == null) continue; const t = (out.py[id] ??= {})[f.id] ??= blankPy(); for (const p of ['r', 's', 't', 'v']) if (o[p] != null) t[p][h] = o[p]; if (o.v) t.kw[h] = r1(Math.max(o.r || 0, o.s || 0, o.t || 0) * o.v * Math.sqrt(3) * cs); out.np++; } }
  if (!akhir) return { bh: 1, err: 'Belum ada angka beban di sheet INPUT' }; out.akhir = akhir; out.awal = Object.keys(out.logs).sort()[0].slice(0, 10);
  // daya mampu terbaru untuk Data unit
  const tr = c => { for (const e of Object.keys(dm).filter(x => x <= akhir).sort().reverse()) for (const q of ['m', 's']) if (typeof dm[e][q]?.[c] == 'number' && dm[e][q][c] > 0) return dm[e][q][c]; return null; };
  const trM = c => Math.max(0, ...Object.values(dm).flatMap(x => [x.s?.[c], x.m?.[c]]).filter(v => typeof v == 'number')), trS = b => { const g = {}; for (const [c, , m] of kol) if (m.blk == b && tr(c)) g[tr(c)] = (g[tr(c)] || 0) + 1; return +(Object.entries(g).sort((a, b) => b[1] - a[1])[0]?.[0] || 0); };
  for (const [c, k, m] of kol) { const v = tr(c); if (m.baru) { const y = um.find(q => q.k == k); y.dmp = y.dmn = v || 0; y.dt = Math.max(y.dt || 0, v || 0) || 1; delete y.c; } else if (m.blk) { const a = sw[m.blk] ??= DB.mesin.filter(q => q.blk == m.blk).map(q => ({ n: q.n, dt: q.dt, dmn: q.dmn, dmp: q.dmp, mk: q.mk, ty: q.ty, sn: q.sn, th: q.th })), q = a[+k.split('-').pop() - 1], mx = trM(c), sd = !v && q.dmn > 0 ? trS(m.blk) : 0; if (v || sd) { q.dmp = v || sd; q.dmn = Math.max(q.dmn, mx, sd); if (q.dt < q.dmn || dtN(C0[c]) > q.dt) q.dt = Math.max(dtN(C0[c]) || 0, q.dmn); } } else { const y = { k, n: m.n, mk: m.mk, ty: m.ty, sn: m.sn, th: m.th, dt: Math.max(m.dt, v || 0), dmn: Math.max(m.dmn, v || 0), dmp: v ?? m.dmp }; if (m.l != lok) { y.l = lok; pindah.push(m); (out.pindah ??= []).push(m.n); const g = out.unit.find(z => z.lok == m.l); g ? g.m.push(y) : out.unit.push({ lok: m.l, m: [y] }); } else um.push(y); } }
  const kp = [...(DB.kp[lok] || [])].map(p => ({ id: p.id, n: p.n, py: p.py })); for (const r of NR) { const n = String(r[10] ?? '').trim(); if (/^(LBS|REC|FCO|CO|RMU)\b/i.test(n) && !kp.some(p => polos(p.n) == polos(n))) kp.push({ id: 'bh' + hsh(lok + 'k' + n).slice(0, 18), n, py: '' }); }
  out.unit.push({ lok, m: um, sw, py: pB, kp }); out.lok = lok; out.fy = pB.map(p => p.n); out.nkp = kp.length;
  // lokasi kedua di sistem yang sama (misal Omesuri)
  for (const n of wb.SheetNames.filter(x => /^INPUT \w/.test(x))) { const Q = S(n), h2 = Q.findIndex(r => r.filter(x => typeof x == 'string' && /\([A-Z0-9]{4}\)$/.test(x) && !/^PLN/.test(x)).length > 1); if (h2 < 0) continue; const K2 = []; Q[h2].forEach((t, c) => { if (typeof t == 'string' && /\([A-Z0-9]{4}\)$/.test(t)) { const m = cari(t); if (m && !kol.some(q => q[1] == m.k)) K2.push([c, m]); } }); const l2 = K2[0]?.[1].l; if (!l2 || l2 == lok) continue; const c2 = (() => { for (const r of Q.slice(h2)) { const c = r.findIndex(x => /^DAYA MAMPU/.test(x)); if (c >= 0) return c; } })(), hr2 = {}, dm2 = {}; let e = null; for (const r of Q.slice(h2 + 1)) { const a = r[c2 - 1], m = r[c2]; if (typeof a == 'number' && a > 40000) e = D.str(Math.round(a) - 25569); if (!e || m == null) continue; if (/^DAYA MAMPU/.test(m)) { (dm2[e] ??= {})[/SIANG/.test(m) ? 's' : 'm'] = r; continue; } const h = jamBH(m); if (h != null) ((hr2[e] ??= {})[h]) ??= r; }
    for (const id in out.logs) { const d = id.slice(0, 10); for (let h = 0; h < 24; h++) { if (out.logs[id][kol[0][1]]?.st[h] == null) continue; for (const [c, m] of K2) { const v = angka(hr2[d]?.[h]?.[c]), q = (dm2[d]?.[h < 17 ? 's' : 'm'])?.[c], t = out.logs[id][m.k] ??= blank({ j: 'PLTD' }), g = typeof q != 'number' && q != null; t.st[h] = v > 0 ? 'OP' : g ? 'RSG' : 'ST'; t.dmp[h] = typeof q == 'number' ? Math.max(q, v || 0) : v || 0; t.kw[h] = v || 0; } } }
    out.lok2 = l2; }
  // BBM per lokasi: saldo awal dikurangi stok mati, seperti saldo di file
  const B = S('STOK BBM') || []; { const bar = B.findIndex(r => r.filter(x => typeof x == 'number' && x > 40000).length > 20), tg = B[bar] || []; for (const l of [lok, out.lok2].filter(Boolean)) { const nl = DB.lokasi[l].n, ip = B.findIndex(r => /^Pemakaian/i.test(r[0] ?? '') && r[1] == nl), it = B.findIndex(r => /^Penerimaan/i.test(r[0] ?? '') && r[1] == nl); if (bar < 0 || ip < 0 || it < 0) continue; let sa = null, mati = 0; if (l == lok) { const i = B.findIndex(r => /^Saldo awal/i.test(r[1] ?? '')); sa = angka(B[i + 1]?.[1]); } else { const i = B.findLastIndex(r => /^Saldo awal/i.test(r[1] ?? '')); sa = angka(B[i + 1]?.[1]); } for (let i = Math.max(ip, it); i < Math.max(ip, it) + 5; i++) { const c = (B[i] || []).findIndex(x => /^Stok Mati/i.test(x)); if (c >= 0) { mati = angka(B[i][c + 1]) || 0; break; } } if (sa == null) continue; let a = sa - mati; tg.forEach((x, c) => { if (typeof x != 'number' || x < 40000) return; const d = D.str(Math.round(x) - 25569), p = typeof B[ip][c] == 'number' ? B[ip][c] : null, t = angka(B[it][c]) || 0; if (d > akhir || a == null) return; if (p == null) { a = null; return; } (out.bbm[d + '_' + L.u] ??= {})[l] = { a, t, p }; a = a + t - p; }); } }
  // gangguan jaringan
  const R2 = T.slice(0, hd + 1), cG = R2.flatMap(r => r.map((x, c) => /^Nama Peny/i.test(x ?? '') ? c : -1)).find(c => c >= 0), cE = R2.flatMap(r => r.map((x, c) => /^Nama Mesin/i.test(x ?? '') ? c : -1)).find(c => c >= 0), ada = new Set(); d = null; const gmL = {}; let lewat = 0;
  for (const r of T.slice(hd + 1)) { const a = r[cM - 1]; if (typeof a == 'number' && a > 40000) d = D.str(Math.round(a) - 25569); if (!d || d > akhir) continue;
    if (cG > 0 && typeof r[cG] == 'string' && r[cG].trim() && r[cG] != 'FREE') { const n = r[cG].trim(), b = waktuBH(r[cG + 2]), ts = [r[cG + 3], r[cG + 4]].map(x => String(x ?? '').trim()), txt = ts.join(' ').toUpperCase(), z = waktuBH(r[cG + 5]); if (!b) { cat.push(`${tglP(d)} ${n}: waktu open tidak terbaca, dilewati`); lewat++; continue; } const oc = /\bO\s?C\b/.test(txt), gf = /G\/?F/.test(txt), ind = oc && gf ? IND[2] : oc ? IND[0] : gf ? IND[1] : IND[3], ar = (ts[1].match(/\d+(?:[.,]\d+)?/g) || []).map(x => +x.replace(',', '.')), arus = ind == IND[3] && !ar.length ? null : ar.length ? Math.max(...ar) : null, pd = angka(r[cG + 1]), key = n + b + ar.join('/'), buka = d + 'T' + b; let tutup = z ? (z < b ? D.add(d, 1) : d) + 'T' + z : null;
      const kb = [...ada].find(k => k.key == key && Math.abs(D.num(k.d) - D.num(d)) <= 3); if (kb) { if (!kb.o.tutup && tutup) { const i = out.gp.indexOf(kb.o); out.gp.splice(i, 1); cat.push(`${tglP(kb.d)} ${n} open ${b}: tercatat dua kali, dipakai yang tanggal ${tglP(d)}`); } else { cat.push(`${tglP(d)} ${n} open ${b}: tercatat dua kali, dipakai satu`); continue; } }
      const ufr = /UFR|TRIP/.test(txt), o = { id: 'gbh' + hsh(d + n + b).slice(0, 16), s: L.s, nama: n, arus, ind: arus == null && ind != IND[3] ? IND[3] : ind, sebab: ufr ? txt.replace(/\s+/g, ' ').trim().replace(/^UFR$/, 'UFR bekerja') : /REC |LBS /i.test(ts[0]) ? ts[0] : 'Tidak dicatat di logsheet', ket: [ts[1] && ar.length ? 'Arus ' + ts[1].replace(/\s+/g, ' ') : '', pd ? `Beban padam ${pd} kW` : ''].filter(Boolean).join('. '), buka, tutup }; out.gp.push(o); ada.add({ key, d, o }); }
    if (cE > 0 && typeof r[cE] == 'string' && r[cE].trim()) { const c = kol.find(([c]) => String(C0[c]).trim() == r[cE].replace(/^(PLN|SEWA)\s+/, '').trim()); if (!c || !GG[d]?.has(c[1]) || /derating/i.test(r[cE + 3] ?? '')) continue; const tk = r[cE + 2], mulai = typeof tk == 'number' && tk > 40000 ? D.str(Math.round(tk) - 25569) : null, ket = String(r[cE + 3] ?? '').trim().replace(/Gannguan/g, 'Gangguan') || 'Gangguan', key = c[1] + (mulai || '') + ket; (gmL[key] ??= { k: c[1], mulai: mulai || d, ket, z: d }).z = d; } }
  const per = {}; for (const g of Object.values(gmL).sort((a, b) => a.z.localeCompare(b.z))) { const o = { id: 'gbh' + hsh(g.k + g.mulai + g.ket).slice(0, 16), k: g.k, jenis: 'RSG', mulai: g.mulai > g.z ? g.z : g.mulai, ket: g.ket, selesai: g.z < akhir && !(GG[akhir]?.has(g.k) && D.num(akhir) - D.num(g.z) < 2) ? D.add(g.z, 1) : null }; (per[g.k] ??= []).push(o); out.gm.push(o); }
  if (lebih) cat.push(`${lebih} catatan beban di atas daya mampu mesin. Angkanya disimpan apa adanya`); if (bersih) cat.push(`${bersih} angka penyulang berisi koma ganda atau salah ketik, sudah dirapikan`); out.hari = Object.keys(out.logs).length; return out;
}
const tglP = d => +d.slice(8) + '/' + +d.slice(5, 7);
/* ---------- akses ---------- */
const ROLE = { operator: 'Operator', ulpl: 'ULPL', upk: 'UPK Flores' };
const boleh = (us, sid) => !!us && !!DB.sistem[sid] && (us.role == 'upk' || (us.role == 'ulpl' ? DB.sistem[sid].u == us.u : us.role == 'operator' && (us.sis || []).includes(sid)));
class Galat extends Error { constructor(code, m, x) { super(m); this.code = code; Object.assign(this, x); } }

/* ---------- pemeriksaan isian satu mesin pada satu jam ---------- */
// lalu = {h, dari, ...nilai jam terisi sebelumnya}. Hasil: blok (tidak bisa disimpan) dan cek (perlu dipastikan operator).
function cek(m, v, lalu, jam) {
  const blok = [], cekL = [], B = (p, t) => blok.push([p, t]), K = (p, t) => cekL.push([p, t]), op = v.st == 'OP', pv = m.j == 'PLTS', n = x => String(r1(x)).replace('.', ',');
  if (!STATUS[v.st]) B('st', 'Pilih status mesin');
  const batas = m.dmn || m.dt, dm = v.dmp ?? m.dmp;
  if (v.dmp != null && (isNaN(v.dmp) || v.dmp < 0 || v.dmp > batas)) B('dmp', `Daya mampu harus 0 sampai ${n(batas)} kW (daya mampu netto)`);
  if (v.kw != null && isNaN(v.kw)) B('kw', 'Beban bukan angka');
  else if (v.kw < 0) B('kw', 'Beban tidak boleh negatif');
  else if (v.kw > dm) B('kw', `Beban ${n(v.kw)} kW melebihi daya mampu ${n(dm)} kW`);
  else if (op && v.kw == null) B('kw', 'Beban belum diisi');
  else if (op && !pv && v.kw == 0) B('kw', 'Status beroperasi tetapi beban 0');
  else if (!op && v.kw > 0) B('kw', `Status ${STATUS[v.st]?.toLowerCase()} tetapi beban terisi`);
  const DP = pv ? PV : { ...EL, ...PARAM }, n0 = n; for (const p of Object.keys(DP)) {
    const n = DP[p].d == 2 ? x => String(+(+x).toFixed(2)).replace('.', ',') : n0, x = v[p], [a, b] = range(p), { n: nm, u } = DP[p], su = u && ' ' + u;
    if (x == null) { if (op && m.o != 'SEWA') K(p, nm + ' kosong'); continue; }
    if (isNaN(x)) { B(p, nm + ' bukan angka'); continue; }
    if ((p == 'hz' || p == 'tg' || p == 'pf') && !op && x == 0) continue;
    if (x < a && !(p == 'po' && !op) && !((p == 'ta' || p == 'to' || p == 'tt') && !op) || x > b) { B(p, `${nm} ${n(x)}${su} di luar batas ${n(a)} sampai ${n(b)}${su}`); continue; }
    if (PARAM[p] && !pv && evalP(m, p, x, v.st) == 2) K(p, `${nm} ${n(x)} ${u} masuk kategori bahaya`);
    const J = { ta: 15, to: 15, po: 1.5, tt: 120, vb: 3, soc: 35, hz: 1, tg: 40, pf: .2, tb: 10 }[p];
    if (lalu && op && lalu.st == 'OP' && lalu[p] != null && lalu.dari <= 2 && Math.abs(x - lalu[p]) > J) K(p, `${nm} berubah ${n(lalu[p])} → ${n(x)}${su} dari jam sebelumnya`);
  }
  if (pv) {
    for (const p in PIL) if (v[p] && !PIL[p].o[v[p]]) B(p, PIL[p].n + ' tidak dikenal'); else if (op && !v[p]) K(p, PIL[p].n + ' kosong');
    if (op && jam != null && v.ir > 50 && (jam < 5 || jam > 18)) K('ir', `Irradiance ${n(v.ir)} W/m² pada malam hari`);
    if (op && jam >= 9 && jam <= 15 && v.ir === 0) K('ir', 'Irradiance 0 W/m² pada siang hari');
    if (op && v.kw > 0 && v.ar === 0) K('ar', 'Beban terisi tetapi arus 0 A');
    if (op && lalu?.dari == 1 && lalu.soc != null && v.soc != null && lalu.cd == v.cd) { if (v.cd == 'CHARGING' && v.soc < lalu.soc - 2) K('cd', `Status charging tetapi SOC turun ${n(lalu.soc)} → ${n(v.soc)} %`); if (v.cd == 'DISCHARGING' && v.soc > lalu.soc + 2) K('cd', `Status discharging tetapi SOC naik ${n(lalu.soc)} → ${n(v.soc)} %`); }
  }
  if (op && !pv && v.kw > 0 && v.tg > 0 && v.ar > 0 && v.pf > 0) { const s = Math.sqrt(3) * v.tg * v.ar * v.pf / 1000; if (Math.abs(v.kw - s) > Math.max(10, v.kw * .15)) K('kw', `Beban ${n(v.kw)} kW tidak sejalan dengan tegangan × arus × cos φ (${n(s)} kW)`); }
  if (op && !pv && v.kw > 0 && v.ar === 0) K('ar', 'Beban terisi tetapi arus 0 A');
  if (op && v.tt != null && v.ta != null && v.tt <= v.ta) B('tt', 'Temp. turbo lebih rendah dari temp. air, kemungkinan tertukar');
  if (op && lalu?.st == 'OP' && lalu.dari <= 2 && v.kw != null && lalu.kw != null && Math.abs(v.kw - lalu.kw) > dm * .5) K('kw', `Beban berubah ${n(lalu.kw)} → ${n(v.kw)} kW dari jam sebelumnya`);
  const fk = v.fk ?? m.fk ?? 1; if (v.fk != null && (isNaN(v.fk) || v.fk <= 0 || v.fk > 100000)) B('fk', 'Faktor kali harus angka lebih dari 0'); else if (v.fk != null && v.fk != (m.fk ?? 1) && jam != null) K('fk', `Faktor kali diubah ${n(m.fk ?? 1)} → ${n(v.fk)}`);
  if (v.sk != null) {
    if (isNaN(v.sk) || v.sk < 0) B('sk', 'Stand kWh bukan angka yang benar');
    else if (lalu?.sk != null) {
      const ds = v.sk - lalu.sk, d = ds * fk, maks = batas * lalu.skdari * 1.05 + Math.max(1, fk);
      if (ds < 0) (v.gm ? K : B)('sk', v.gm ? 'Stand lebih kecil karena meter diganti' : `Stand ${n(v.sk)} lebih kecil dari catatan terakhir ${n(lalu.sk)}. Centang Ganti meter bila kWh meter baru`);
      else if (d > maks) B('sk', `Produksi dari stand ${n(d)} kWh dalam ${lalu.skdari} jam, paling banyak ${n(maks)} kWh${fk != 1 ? `. Faktor kali ${n(fk)}` : ''}`);
      else if (lalu.skdari == 1 && v.kw != null && lalu.kw != null && (d > Math.max(v.kw, lalu.kw) + Math.max(20, fk, .2 * dm) || d < Math.min(v.kw, lalu.kw) - Math.max(20, fk, .2 * dm))) K('sk', `Produksi dari stand ${n(d)} kWh tidak sejalan dengan beban. Periksa stand atau faktor kali`);
    } else if (op && m.o != 'SEWA') { /* pembacaan pertama */ }
  } else if (op) K('sk', 'Stand kWh meter kosong');
  return { blok, cek: cekL };
}
// satu penyulang pada satu jam
function cekPy(v, lalu) {
  const blok = [], cek = [], n = x => String(r1(x)).replace('.', ','), A = ['r', 's', 't'].map(p => v[p]);
  for (const p in FY) { const x = v[p]; if (x == null) { cek.push([p, FY[p].n + ' kosong']); continue; } if (isNaN(x)) { blok.push([p, FY[p].n + ' bukan angka']); continue; } const [a, b] = p == 'kw' ? [0, 30000] : p == 'v' ? range('pv') : range('pr'); if ((x < a && !(p == 'v' && x == 0)) || x > b) blok.push([p, `${FY[p].n} ${n(x)} ${FY[p].u} di luar batas ${n(a)} sampai ${n(b)} ${FY[p].u}`]); }
  if (blok.length || A.some(x => x == null)) return { blok, cek }; const rt = (A[0] + A[1] + A[2]) / 3, mx = Math.max(...A);
  if (rt >= 5 && (mx - Math.min(...A)) / rt > .5) cek.push(['r', `Arus R, S, T tidak seimbang (${A.map(n).join(', ')} A)`]);
  if (v.v != null && v.kw != null) { const s = 1.732 * v.v * rt; if (v.kw > s * 1.1 + 5) cek.push(['kw', `Beban ${n(v.kw)} kW lebih besar dari hitungan arus dan tegangan (${n(s)} kVA)`]); else if (v.kw < s * .4 - 5) cek.push(['kw', `Beban ${n(v.kw)} kW jauh di bawah hitungan arus dan tegangan (${n(s)} kVA)`]); }
  if (lalu?.dari == 1 && lalu.kw > 50 && v.kw != null && Math.abs(v.kw - lalu.kw) > lalu.kw * .7) cek.push(['kw', `Beban berubah ${n(lalu.kw)} → ${n(v.kw)} kW dari jam sebelumnya`]); return { blok, cek };
}
function sebelumPy(id, date, h, ld) { for (let i = 1; i <= 24; i++) { const t = D.num(date) * 24 + h - i, x = ld(D.str(Math.floor(t / 24)))?.p?.[id], j = t % 24; if (x && Object.keys(FY).some(f => x[f]?.[j] != null)) return { dari: i, ...Object.fromEntries(Object.keys(FY).map(f => [f, x[f]?.[j] ?? null])) }; } return null; }
// nilai terakhir sebuah mesin sebelum tanggal+jam; ld(date) memberi dokumen logs hari itu
function sebelum(k, date, h, ld) {
  let r = null;
  for (let i = 1; i <= 48; i++) {
    const t = D.num(date) * 24 + h - i, x = ld(D.str(Math.floor(t / 24)))?.m?.[k], j = ((t % 24) + 24) % 24; if (!x) continue;
    if (!r && x.st?.[j]) { r = { h: j, dari: i }; for (const f of ['st', 'dmp', 'kw', 'ta', 'to', 'po', 'tt', 'vb', 'soc', 'ar', 'ir', 'hz', 'tg', 'pf', 'tb', 'cd', 'cw', 'fk']) r[f] = x[f]?.[j] ?? null; }
    if (x.sk?.[j] != null) { r ??= { dari: 99 }; r.sk = x.sk[j]; r.skdari = i; break; }
  }
  const sa = saIsi(k, date.slice(0, 7)), jr = Math.max(1, (+date.slice(8) - 1) * 24 + h); if (sa != null && (r?.sk == null || r.skdari > jr)) { r ??= { dari: 99 }; r.sk = sa; r.skdari = jr; }
  return r;
}
// nilai stand sesudahnya, supaya perbaikan jam lama tidak melompati jam berikutnya
function sesudah(k, date, h, ld) { for (let i = 1; i <= 24; i++) { const t = D.num(date) * 24 + h + i, x = ld(D.str(Math.floor(t / 24)))?.m?.[k], j = t % 24; if (x?.sk?.[j] != null) return x.sk[j]; } return null; }

/* ---------- gangguan ---------- */
// Satu catatan gangguan mesin berlaku terus dari tanggal mulai sampai ditandai selesai, jadi tidak perlu disalin tiap hari.
const JG = { RSG: STATUS.RSG, PM: STATUS.PM, RP: STATUS.RP, PR: STATUS.PR }, IND = ['OC', 'GF', 'OC dan GF', 'Tidak ada indikasi'];
const aktifDi = (g, date) => !g.hapus && g.mulai <= date && (!g.selesai || g.selesai > date);
function gmDi(k, date) { for (const g of ST.gm.values()) if (g.k == k && aktifDi(g, date)) return g; return null; }
const catDi = (g, date) => { const t = Object.keys(g.cat || {}).filter(d => d <= date && g.cat[d]).sort().at(-1); return t ? { d: t, t: g.cat[t] } : null; };
const menit = (a, b) => a && b ? Math.round((Date.parse(b + ':00Z') - Date.parse(a + ':00Z')) / 6e4) : null;
const IDG = /^g[a-z0-9]{6,20}$/, TGL = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && D.str(D.num(d)) == d, WKT = w => /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(w || '') && TGL(w.slice(0, 10)) && +w.slice(11, 13) < 24 && +w.slice(14) < 60, tx = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const kini = () => { const n = D.now(); return `${n.date}T${pad(n.h)}:${pad(n.m)}`; }, isiG = (m, c = 'isi') => { throw new Galat(c, m); };
async function simpanGm(db, us, v, semua) {
  if (!IDG.test(v.id)) isiG('Kode catatan tidak benar'); const o = await db.get('gm/' + v.id), k = o?.k || v.k, m = DB.byK[k] || (o ? { s: o.s, l: o.l } : null); if (!m) isiG('Pilih mesinnya'); if (!boleh(us, m.s)) isiG('Mesin ini di luar akses Anda', 'akses'); if (o?.hapus) isiG('Catatan ini sudah dihapus');
  const mulai = v.mulai ?? o?.mulai, selesai = v.selesai === undefined ? o?.selesai || null : v.selesai || null, jenis = v.jenis ?? o?.jenis, ket = tx(v.ket ?? o?.ket, 300), h = D.today();
  if (!JG[jenis]) isiG('Pilih jenis gangguan'); if (!TGL(mulai) || mulai > h) isiG('Tanggal mulai tidak benar atau belum tiba'); if (ket.length < 3) isiG('Tulis kerusakan atau pekerjaannya'); if (selesai && (!TGL(selesai) || selesai < mulai || selesai > h)) isiG('Tanggal selesai harus antara tanggal mulai dan hari ini');
  for (const g of semua) if (g.id != v.id && !g.hapus && g.k == k && (g.selesai || '9999') > mulai && (selesai || '9999') > g.mulai) isiG(`${DB.byK[k]?.n || k} sudah punya catatan gangguan sejak ${g.mulai.split('-').reverse().join('/')}. Perbarui catatan itu, tidak perlu menambah baru`, 'ganda');
  const at = Date.now(), nm = us.nama || us.id, p = { id: v.id, k, s: m.s, l: m.l, jenis, mulai, selesai, ket, at, eb: nm }; if (!o) { p.by = nm; p.dibuat = at; } if (v.cat && TGL(v.cat.d) && v.cat.d <= h) p.cat = { [v.cat.d]: tx(v.cat.t, 300) || null };
  await db.gabung('gm/' + v.id, p, {});
}
async function simpanGp(db, us, v) {
  if (!IDG.test(v.id)) isiG('Kode catatan tidak benar'); const o = await db.get('gp/' + v.id); if (!DB.sistem[v.s]) isiG('Pilih sistemnya'); if (!boleh(us, v.s) || (o && !boleh(us, o.s))) isiG('Sistem ini di luar akses Anda', 'akses'); if (o?.hapus) isiG('Catatan ini sudah dihapus');
  const nama = tx(v.nama, 60), sebab = tx(v.sebab, 200), ket = tx(v.ket, 200), a = v.arus ?? null; if (nama.length < 2) isiG('Isi nama penyulang atau keypoint'); if (!IND.includes(v.ind)) isiG('Pilih indikasi OC atau GF'); if (a != null && (typeof a != 'number' || isNaN(a) || a < 0 || a > 30000)) isiG('Arus gangguan harus angka 0 sampai 30.000 A'); if (a == null && v.ind != IND[3]) isiG('Isi arus gangguan dalam ampere'); if (!sebab) isiG('Isi penyebab. Tulis "belum diketahui" bila masih dicari');
  if (!WKT(v.buka)) isiG('Isi waktu open'); if (v.buka > kini()) isiG('Waktu open belum tiba'); if (v.tutup) { if (!WKT(v.tutup)) isiG('Waktu close tidak benar'); if (v.tutup < v.buka) isiG('Waktu close lebih awal dari waktu open'); if (v.tutup > kini()) isiG('Waktu close belum tiba'); }
  const at = Date.now(), nm = us.nama || us.id; await db.gabung('gp/' + v.id, { id: v.id, date: v.buka.slice(0, 10), s: v.s, nama, arus: a, ind: v.ind, sebab, ket, buka: v.buka, tutup: v.tutup || null, at, eb: nm, ...(o ? {} : { by: nm, dibuat: at }) }, {});
}
async function hapusG(db, us, c, id) {
  if (!/^g[mp]$/.test(c) || !IDG.test(id)) isiG('Catatan tidak ditemukan'); const o = await db.get(c + '/' + id); if (!o) return; if (!boleh(us, o.s)) isiG('Di luar akses Anda', 'akses');
  if (us.role == 'operator' && !(o.by == (us.nama || us.id) && Date.now() - o.dibuat < 864e5)) isiG('Operator hanya bisa menghapus catatan sendiri dalam 24 jam. Gunakan Selesai, atau minta ULPL menghapusnya', 'akses'); await db.gabung(c + '/' + id, { hapus: 1, at: Date.now(), eb: us.nama || us.id }, {});
}

async function imporGg(db, us, gp, gm) { const at = Date.now(), nm = us.nama || us.id; let n = 0; for (const [c, A] of [['gp', gp], ['gm', gm]]) for (const v of A || []) { if (!IDG.test(v.id)) throw new Galat('isi', 'Kode catatan tidak benar'); const s = c == 'gp' ? v.s : DB.byK[v.k]?.s; if (us.role == 'operator' || !boleh(us, s)) throw new Galat('akses', 'Di luar akses Anda'); const o = await db.get(c + '/' + v.id); if (o) continue; if (c == 'gp') await simpanGp(db, us, v); else { if (!TGL(v.mulai) || !JG[v.jenis] || !String(v.ket).trim()) throw new Galat('isi', 'Catatan gangguan tidak lengkap'); await db.gabung('gm/' + v.id, { id: v.id, k: v.k, s, l: DB.byK[v.k].l, jenis: v.jenis, mulai: v.mulai, selesai: v.selesai || null, ket: String(v.ket).slice(0, 300), at, eb: nm, by: nm, dibuat: at }, {}); } n++; } return n; }


/* ---------- operasi tulis; dipakai browser (database artifact) dan server ---------- */
// db = { get(path), gabung(path, patch, dasar) }, us = pengguna
async function lapor(db, us, { date, h, lok, rows, py, dasar, timpa, yakin }) {
  const l = DB.lokasi[lok]; if (!l || !boleh(us, l.s)) throw new Galat('akses', 'Anda tidak punya akses ke lokasi ini');
  const now = D.now(); if (!/^\d{4}-\d\d-\d\d$/.test(date) || D.str(D.num(date)) != date || !(Number.isInteger(h) && h >= 0 && h < 24)) throw new Galat('isi', 'Tanggal atau jam tidak benar');
  if (date > now.date || (date == now.date && h > now.h + (now.m >= 50 ? 1 : 0))) throw new Galat('isi', `Jam ${pad(h)}.00 belum tiba`);
  const id = date + '_' + l.u, G = { [D.add(date, -2)]: null, [D.add(date, -1)]: null, [date]: null, [D.add(date, 1)]: null };
  await Promise.all(Object.keys(G).map(async d => { G[d] = await db.get('logs/' + d + '_' + l.u); })); const dy = await db.get('isi/' + id);
  const ada = dy?.isi?.[lok]?.[h]; if (ada && (ada.ea || ada.at) !== dasar && !timpa) throw new Galat('ganda', `Data ${l.n} jam ${pad(h)}.00 sudah diisi oleh ${ada.eb || ada.by}`, { isi: ada });
  const ms = DB.lokM[lok], er = [], pm = {}, lokNow = {};
  for (const m of ms) {
    const v = rows[m.k]; if (!v) { er.push([m.k, 'st', m.n + ' belum diisi']); continue; }
    const c = cek(m, v, sebelum(m.k, date, h, d => G[d]), h), nx = v.sk != null ? sesudah(m.k, date, h, d => G[d]) : null; if (nx != null && v.sk > nx && !v.gm) c.blok.push(['sk', `Stand lebih besar dari jam sesudahnya (${nx})`]);
    c.blok.forEach(([p, t]) => er.push([m.k, p, t])); if (!yakin && c.cek.length) c.cek.forEach(([p, t]) => er.push([m.k, p, t, 1]));
    const t = G[date]?.m?.[m.k], o = {}; for (const f of ['st', ...isiDari(m)]) { o[f] = (t?.[f] || Array(24).fill(null)).slice(); o[f][h] = v[f] ?? null; } if (!/^(RSG|PM|RP|PR)$/.test(v.st)) o.dmp[h] = v.dmp ?? m.dmp; else { o.dmp[h] = 0; o.kw[h] = 0; } if (v.st == 'ST') o.kw[h] = 0; pm[m.k] = o; lokNow[m.k] = o;
  }
  const pp = {}, fk = {}; if (!ada) for (const m of ms) if (rows[m.k]?.fk > 0 && rows[m.k].fk != m.fk) fk[m.k] = rows[m.k].fk;
  for (const p of DB.py[lok] || []) { const v = py?.[p.id]; if (!v || Object.keys(FY).every(f => v[f] == null)) { if (!yakin) er.push([p.id, 'kw', 'Data penyulang kosong', 1]); if (!ada) continue; } const c = cekPy(v || {}, sebelumPy(p.id, date, h, d => G[d])); if (v) { c.blok.forEach(([f, t]) => er.push([p.id, f, t])); if (!yakin) c.cek.forEach(([f, t]) => er.push([p.id, f, t, 1])); } const t = G[date]?.p?.[p.id], o = {}; for (const f in FY) { o[f] = (t?.[f] || Array(24).fill(null)).slice(); o[f][h] = v?.[f] ?? null; } pp[p.id] = o; }
  if (er.some(e => !e[3])) throw new Galat('salah', 'Ada isian yang harus diperbaiki', { er }); if (er.length) throw new Galat('cek', 'Ada isian yang perlu dipastikan', { er });
  const at = Date.now(), nm = us.nama || us.id, tanda = ada ? { ...ada, eb: nm, ea: at, n: (ada.n || 1) + 1 } : { by: nm, at, n: 1 };
  // jejak nilai dari foto: { kode mesin: { parameter: [nilai awal OCR, nilai akhir yang disetujui operator, tingkat yakin] } }
  const ft = {}; for (const m of ms) { const f = rows[m.k]?.foto; if (!f || typeof f != 'object') continue; for (const p of isiDari(m)) { const x = f[p]; if (Array.isArray(x) && Number.isFinite(x[0]) && rows[m.k][p] != null) (ft[m.k] ??= {})[p] = [x[0], rows[m.k][p], Number.isFinite(x[1]) ? x[1] : null]; } } if (Object.keys(ft).length) tanda.foto = { ...tanda.foto, ...ft };
  await db.gabung('logs/' + id, { at, m: pm, ...(Object.keys(pp).length ? { p: pp } : {}) }, { date, ulpl: l.u }); const lk = ringkas(lokNow)[lok]; if (Object.keys(fk).length) await db.gabung('unit/' + l.u, { at, fk }, {});
  await db.gabung('isi/' + id, { at, isi: { [lok]: { [h]: tanda } } }, { date, ulpl: l.u }); await db.gabung('daily/' + id, { at, lk: { [lok]: lk }, ...rekapStand(pm) }, { date, ulpl: l.u }); return { at, tanda };
}
async function laporBbm(db, us, { date, lok, v }) {
  const l = DB.lokasi[lok]; if (!l || !boleh(us, l.s)) throw new Galat('akses', 'Anda tidak punya akses ke lokasi ini'); if (date > D.today()) throw new Galat('isi', 'Tanggal belum tiba');
  const x = {}; for (const p of ['a', 't', 'p']) { const n = v[p]; if (n == null && p == 't') { x.t = 0; continue; } if (n == null || isNaN(n) || n < 0) throw new Galat('isi', { a: 'Stok awal', t: 'Penerimaan', p: 'Pemakaian' }[p] + ' harus diisi angka 0 atau lebih'); x[p] = n; }
  if (x.a + x.t - x.p < 0) throw new Galat('isi', 'Pemakaian melebihi stok yang ada'); if (l.cap && x.a + x.t - x.p > l.cap * 1.02) throw new Galat('isi', `Stok akhir melebihi kapasitas tangki (${l.cap} liter)`);
  const at = Date.now(); await db.gabung('daily/' + date + '_' + l.u, { at, bbm: { [lok]: { ...x, by: us.nama || us.id, at } } }, { date, ulpl: l.u });
}
// simpan hasil baca Excel untuk satu tanggal dan ULPL
async function impor(db, us, id, logs, bb, py) {
  if (us.role == 'operator') throw new Galat('akses', 'Operator mengisi lewat menu Isi logsheet'); const [date, u] = id.split('_'); if (us.role == 'ulpl' && us.u != u) throw new Galat('akses', 'Bukan ULPL Anda');
  for (const k in logs || {}) if (DB.byK[k]?.u != u) throw new Galat('akses', 'Kode mesin ' + k + ' bukan milik ' + ULPL[u]); for (const k in bb || {}) if (DB.lokasi[k]?.u != u) throw new Galat('akses', 'Lokasi ' + k + ' bukan milik ' + ULPL[u]);
  for (const k in py || {}) if (DB.lokasi[DB.pyK[k]?.l]?.u != u) throw new Galat('akses', 'Penyulang ' + k + ' bukan milik ' + ULPL[u]);
  const at = Date.now(), p = { at };
  if (py && Object.keys(py).length) { const o = await db.get('logs/' + id), m = merge(o?.p, py), pp = {}; for (const k in py) pp[k] = m[k]; await db.gabung('logs/' + id, { at, p: pp }, { date, ulpl: u }); }
  if (logs) { const o = await db.get('logs/' + id), dy = await db.get('isi/' + id), m = merge(o?.m, logs), pm = {}; for (const k in logs) pm[k] = m[k]; await db.gabung('logs/' + id, { at, m: pm }, { date, ulpl: u }); const all = ringkas(m); p.lk = {}; Object.assign(p, rekapStand(pm)); const isi = {}; for (const k in logs) { const l = DB.byK[k].l; p.lk[l] = all[l]; logs[k].st.forEach((s, h) => { if (s) { const a = dy?.isi?.[l]?.[h]; (isi[l] ??= {})[h] = a ? { ...a, eb: us.nama || us.id, ea: at, n: (a.n || 1) + 1 } : { by: us.nama || us.id, at, n: 1, xls: 1 }; } }); } await db.gabung('isi/' + id, { at, isi }, { date, ulpl: u }); }
  if (bb) p.bbm = bb; await db.gabung('daily/' + id, p, { date, ulpl: u }); return at;
}
// hapus satu jam di satu lokasi, atau seluruh hari satu ULPL (lok kosong)
async function hapus(db, us, { date, u, lok, h }) {
  if (us.role == 'operator') throw new Galat('akses', 'Hanya ULPL dan UPK yang bisa menghapus'); if (lok) u = DB.lokasi[lok]?.u; if (!ULPL[u] || (us.role == 'ulpl' && us.u != u)) throw new Galat('akses', 'Bukan ULPL Anda');
  const id = date + '_' + u, at = Date.now(); if (!lok) { await db.hapus('logs/' + id); await db.hapus('isi/' + id); await db.hapus('daily/' + id); return; }
  const o = await db.get('logs/' + id), pm = {}; for (const m of DB.lokM[lok]) { const t = o?.m?.[m.k]; if (!t) continue; pm[m.k] = {}; for (const f in t) { pm[m.k][f] = t[f].slice(); pm[m.k][f][h] = null; } }
  const pp = {}; for (const k in o?.p || {}) if (DB.pyK[k]?.l == lok) { pp[k] = {}; for (const f in o.p[k]) { pp[k][f] = o.p[k][f].slice(); pp[k][f][h] = null; } }
  await db.gabung('logs/' + id, { at, m: pm, p: pp }, { date, ulpl: u }); await db.gabung('daily/' + id, { at, lk: { [lok]: ringkas(pm)[lok] || Array(24).fill(null) } , ...rekapStand(pm) }, { date, ulpl: u }); await db.gabung('isi/' + id, { at, isi: { [lok]: { [h]: null } } }, { date, ulpl: u });
}

/* ---------- database unit, diisi ULPL sebelum aplikasi dipakai ---------- */
// x = { lok, baru?, m: [mesin PLN/PLTS atau kontrak sewa], del: [kode], sw: { kontrak: [unit] }, fk: { kode: angka }, py: [{id,n,hapus}], kp: [{id,n,py,hapus}] }
async function simpanUnit(db, us, x) {
  const S = (t, k = 'isi') => { throw new Galat(k, t); }, tx = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n), slug = t => tx(t, 40).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, ''), num = v => typeof v == 'number' && isFinite(v) && v >= 0;
  if (us.role != 'upk' && us.role != 'ulpl') S('Hanya ULPL dan UPK yang bisa mengatur data unit', 'akses'); let l = DB.lokasi[x.lok], u = l?.u, L = l && { l: l.id, s: l.s, j: l.j, u };
  if (x.baru) { const b = x.baru; u = b.u; if (!ULPL[u]) S('Pilih ULPL'); if (!/^PLT[DS]$/.test(b.j)) S('Pilih jenis PLTD atau PLTS'); const n = slug(String(b.n || '').replace(/^PLT[DS]\s+/i, '')); if (n.length < 2) S('Isi nama lokasi'); const sid = b.s || slug(b.sn); if (!sid) S('Pilih sistem atau isi nama sistem baru'); if (b.s ? DB.sistem[b.s]?.u != u : DB.sistem[sid]) S(b.s ? 'Sistem ini bukan milik ULPL tersebut' : 'Nama sistem sudah ada, pilih dari daftar'); L = { l: b.j + '-' + n, s: sid, j: b.j, u, ...(b.s ? {} : { sn2: tx(b.sn, 40) }) }; if (DB.lokasi[L.l]) S('Lokasi ' + DB.lokasi[L.l].n + ' sudah ada'); if (b.lat != null || b.lng != null) { if (!(b.lat >= -11.5 && b.lat <= -7.5 && b.lng >= 118.5 && b.lng <= 125.5)) S('Koordinat harus di wilayah Flores, contoh -8,37 dan 123,55'); L.ll = [b.lat, b.lng]; } if (!x.m?.length) S('Tambahkan minimal satu mesin'); }
  if (!L) S('Lokasi tidak ditemukan'); if (us.role == 'ulpl' && us.u != u) S('Bukan ULPL Anda', 'akses');
  const at = Date.now(), p = { at, eb: us.nama || us.id }, punya = new Map(DB.dasar.filter(m => m.l == L.l).map(m => [m.k, m])), semua = new Set([...DB.dasar.map(m => m.k), ...Object.keys(DB.byK)]), nama = new Set();
  for (const v of x.m || []) {
    const o = punya.get(v.k), n = tx(v.n, 90), k = tx(v.k, 30); if (!/^[A-Za-z0-9.\-]{3,30}$/.test(k)) S(`Kode mesin ${n || k} harus 3 sampai 30 huruf atau angka tanpa spasi`); if (!o && semua.has(k)) S('Kode mesin ' + k + ' sudah dipakai'); if (!n) S('Ada mesin tanpa nama'); if (nama.has(n.toUpperCase())) S('Nama mesin ganda: ' + n); nama.add(n.toUpperCase());
    const sewa = (o?.o || v.o) == 'SEWA'; if (![v.dt, v.dmn, v.dmp].every(num) || !(v.dt > 0)) S(n + ': daya terpasang, mampu netto dan mampu pasok harus angka'); if (v.dmn > v.dt + .05 || v.dmp > v.dmn + .05) S(n + ': mampu pasok tidak boleh melebihi mampu netto, dan mampu netto tidak boleh melebihi terpasang');
    const nu = sewa ? Math.round(v.nu || o?.nu || 1) : 1; if (nu < 1 || nu > 60) S(n + ': jumlah unit 1 sampai 60'); const w = { n, mk: tx(v.mk, 30).toUpperCase(), ty: tx(v.ty, 40), sn: tx(v.sn, 40), th: tx(v.th, 4), dt: v.dt, dmn: v.dmn, dmp: v.dmp };
    if (o) { if (v.l && v.l != o.l) { const t = DB.lokasi[v.l]; if (!t || t.s != o.s || t.j != o.j) S(n + ': hanya bisa pindah ke lokasi lain di sistem yang sama'); ((p.m ??= {})[k] ??= {}).l = v.l; } for (const f in w) if (String(o[f] ?? '') !== String(w[f] ?? '')) (((p.m ??= {})[k]) ??= {})[f] = w[f]; } else { (p.m ??= {})[k] = { ...w, ...L, o: sewa ? 'SEWA' : 'PLN', ks: '', sen: '', st: 'ST', jop: 0, kwh: 0, bbm: 0, nu, baru: 1, hapus: 0 }; semua.add(k); }
  }
  for (const k of x.del || []) { if (!punya.has(k)) S('Mesin ' + k + ' tidak ada di lokasi ini'); (p.m ??= {})[k] = { hapus: 1 }; punya.delete(k); } if (!x.baru && x.del?.length && !punya.size && !(x.m || []).some(v => p.m?.[v.k]?.baru)) S('Minimal satu mesin harus tersisa di lokasi ini');
  for (const k in x.sw || {}) { const m = DB.dasar.find(y => y.k == k) || p.m?.[k], a = x.sw[k]; if (!m || m.l != L.l || m.o != 'SEWA') S('Kontrak sewa tidak ditemukan'); if (!Array.isArray(a) || a.length < 1 || a.length > 60) S('Jumlah mesin sewa 1 sampai 60'); (p.sw ??= {})[k] = a.map((v, i) => { const n = tx(v.n, 90); if (!n || ![v.dt, v.dmn, v.dmp].every(num) || v.dmp > v.dmn + .05 || v.dmn > v.dt + .05) S(`Mesin sewa ${i + 1}: periksa nama dan urutan daya (pasok ≤ netto ≤ terpasang)`); return { n, dt: v.dt, dmn: v.dmn, dmp: v.dmp, mk: tx(v.mk, 30).toUpperCase(), ty: tx(v.ty, 40), sn: tx(v.sn, 40), th: tx(v.th, 4) }; }); }
  for (const k in x.fk || {}) { if (!(x.fk[k] > 0 && x.fk[k] <= 100000)) S('Faktor kali harus angka lebih dari 0'); const dasar = k.replace(/-\d+$/, ''); if (!(DB.byK[k]?.l == L.l || p.m?.[k] || p.sw?.[dasar] || DB.dasar.find(m => m.k == dasar)?.l == L.l)) S('Mesin ' + k + ' tidak ada di lokasi ini'); (p.fk ??= {})[k] = x.fk[k]; }
  for (const t of ['py', 'kp']) if (x[t]) { const o = {}, a = new Set(); x[t].forEach((v, i) => { if (!/^[a-z0-9]{6,24}$/.test(v.id)) S('Kode catatan tidak benar'); const lama = Object.values(DB[t]).flat().find(y => y.id == v.id); if (lama && lama.l != L.l) S('Catatan milik lokasi lain'); const n = tx(v.n, 60), N = n.toUpperCase(); if (v.hapus) { o[v.id] = { n: n || '-', hapus: 1, ur: i }; return; } if (n.length < 2) S(t == 'py' ? 'Ada penyulang tanpa nama' : 'Ada keypoint tanpa nama'); if (a.has(N)) S('Nama ganda: ' + n); a.add(N); o[v.id] = { n, ur: i, hapus: 0, ...(t == 'kp' ? { py: tx(v.py, 24) } : {}) }; }); p[t] = { [L.l]: o }; }
  if (x.sa) { const { ym, v } = x.sa; if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(ym) || ym > D.today().slice(0, 7)) S('Bulan stand awal tidak benar'); const o = {}; for (const k in v) { if (DB.byK[k]?.l != L.l) S('Mesin ' + k + ' tidak ada di lokasi ini'); if (v[k] != null && !(num(v[k]) && v[k] < 1e10)) S(DB.byK[k].n + ': stand awal harus angka 0 atau lebih'); o[k] = v[k] ?? null; } p.sa = { [ym]: o }; }
  await db.gabung('unit/' + u, p, {}); return { u, lok: L.l };
}
// MASTER_MESIN baru dari UPK menggantikan perubahan mesin; penyulang dan keypoint tetap
async function masterBaru(db) { for (const u in ULPL) { const o = await db.get('unit/' + u); if (o?.m || o?.sw || o?.fk) { const { m, sw, fk, ...x } = o; await db.hapus('unit/' + u); await db.gabung('unit/' + u, { ...x, at: Date.now(), fk: Object.fromEntries(Object.entries(fk || {}).filter(([k]) => /-\d+$/.test(k))) }, {}); } } }

if (DATA) setMaster(DATA.mesin, DATA.sewa || {});
const API = { rekapStand, prodStand, prodBulan, standLalu, standAwal, saIsi, akhirBulan, bacaBH, imporGg, FY, cekPy, sebelumPy, blankPy, harian, prod, simpanUnit, masterBaru, EL, PV, PIL, isiDari, sah, JG, IND, aktifDi, gmDi, catDi, menit, simpanGm, simpanGp, hapusG, mulai(d) { DATA = API.DATA = d; setMaster(d.mesin, d.sewa || {}, {}); }, INP0, ROLE, Galat, boleh, cek, sebelum, lapor, laporBbm, impor, hapus, gabung, unitSewa, toNum, loksis, day, range, dummyCuaca, dummyLoad, DATA, ULPL, STATUS, PARAM, STD0, HRS, D, DB, ST, OFF, setMaster, src, rec, sysLoad, bbm, hop, lokPltd, sysAt, agg, sum, lim, evalP, cond, buildTemplate, parse, merge, ringkas, cache, pad };
if (typeof module != 'undefined' && module.exports) module.exports = API; else root.C = API;
})(typeof window != 'undefined' ? window : globalThis);
