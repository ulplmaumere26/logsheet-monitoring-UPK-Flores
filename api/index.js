// Satu alamat untuk semua permintaan: POST /api {a: 'nama aksi', ...}. Hak akses diperiksa di sini, bukan di browser.
const { Pool } = require('pg'), crypto = require('crypto'), C = require('../lib/core.js'), DATA = require('../lib/data.js');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || '') ? false : { rejectUnauthorized: true }, max: 3 });
const SESI_JAM = 24 * 14, GAGAL = 5, KUNCI_MENIT = 10, hashT = t => crypto.createHash('sha256').update(t).digest('hex');
const sandi = (p, s = crypto.randomBytes(16).toString('hex')) => s + ':' + crypto.scryptSync(p, s, 64).toString('hex');
const cocok = (p, h) => { const [s, x] = h.split(':'), a = Buffer.from(x, 'hex'), b = crypto.scryptSync(p, s, 64); return a.length == b.length && crypto.timingSafeEqual(a, b); };
const Tolak = (st, m, code = 'akses') => Object.assign(new Error(m), { st, code });
let siap;
const siapkan = () => siap ??= (async () => {
  await pool.query(`create table if not exists dok (path text primary key, tgl date, data jsonb not null, ubah bigint not null);
    create index if not exists dok_ubah on dok (ubah); create index if not exists dok_tgl on dok (tgl);
    create table if not exists pengguna (id text primary key, nama text not null, role text not null check (role in ('operator','ulpl','upk')), u text, sis jsonb not null default '[]', aktif boolean not null default true, sandi text not null, gagal int not null default 0, kunci bigint not null default 0);
    create table if not exists sesi (token text primary key, id text not null references pengguna(id) on delete cascade, habis bigint not null);
    create table if not exists riwayat (no bigserial primary key, waktu timestamptz not null default now(), id text not null, aksi text not null, isi jsonb)`);
  if (process.env.ADMIN_PASSWORD?.length >= 8) await pool.query(`insert into pengguna (id, nama, role, sandi) select 'admin', 'Admin UPK Flores', 'upk', $1 where not exists (select 1 from pengguna)`, [sandi(process.env.ADMIN_PASSWORD)]);
})().catch(e => { siap = null; throw e; });

const ambil = async (q, path) => (await q.query('select data from dok where path = $1', [path])).rows[0]?.data || null;
const tulis = (q, path, v) => q.query('insert into dok (path, tgl, data, ubah) values ($1, $2, $3, $4) on conflict (path) do update set data = excluded.data, ubah = excluded.ubah', [path, v.date || null, JSON.stringify(v), Date.now()]);
async function transaksi(kunci, f) { // satu penulis per tanggal dan ULPL, supaya dua operator tidak saling menimpa
  const q = await pool.connect(); try {
    await q.query('begin'); await q.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [kunci]);
    const db = { get: p => ambil(q, p), hapus: p => q.query('delete from dok where path = $1', [p]), gabung: async (p, patch, dasar) => { if (p.startsWith('unit/')) await q.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [p.replace('/', '')]); return tulis(q, p, C.gabung(await ambil(q, p) || JSON.parse(JSON.stringify(dasar || {})), JSON.parse(JSON.stringify(patch)))); } };
    const r = await f(db, q); await q.query('commit'); return r;
  } catch (e) { await q.query('rollback').catch(() => { }); throw e; } finally { q.release(); }
}
const conf = async () => { const o = { unit: {} }; for (const r of (await pool.query(`select path, data from dok where path like 'config/%' or path like 'unit/%'`)).rows) if (r.path[0] == 'u') o.unit[r.path.slice(5)] = r.data; else o[r.path.slice(7)] = r.data; return o; };
function pasang(c) { C.setMaster(c.master?.list || DATA.mesin, c.sewa?.cfg || DATA.sewa || {}, c.unit); C.ST.std = c.std || C.STD0; C.ST.inp = { ...C.INP0, ...c.inp }; }
// hanya bagian yang boleh dilihat pengguna
function saring(us, path, v) {
  if (!v || us.role == 'upk') return v; const [c, id] = path.split('/'), okL = l => C.DB.lokasi[l] && C.boleh(us, C.DB.lokasi[l].s), f = (o, ok) => o && Object.fromEntries(Object.entries(o).filter(([k]) => ok(k)));
  if (c == 'logs') return { ...v, m: f(v.m, k => C.DB.byK[k] && C.boleh(us, C.DB.byK[k].s)), p: f(v.p, k => C.DB.pyK[k] && okL(C.DB.pyK[k].l)) };
  if (c == 'unit') { if (id != us.u) return null; const okM = k => { const d = C.DB.dasar.find(m => m.k == k || m.k == k.replace(/-\d+$/, '')); return d ? C.boleh(us, d.s) : !!v.m?.[k]?.hapus; }; return { at: v.at, m: f(v.m, okM), fk: f(v.fk, okM), sw: f(v.sw, okM), py: f(v.py, okL), kp: f(v.kp, okL), sa: v.sa && Object.fromEntries(Object.entries(v.sa).map(([b, o]) => [b, f(o, okM)])) }; } if (c == 'daily') { const okB = k => C.DB.byK[k] && C.boleh(us, C.DB.byK[k].s); return { ...v, lk: f(v.lk, okL), bbm: f(v.bbm, okL), sk: f(v.sk, okB), kh: f(v.kh, okB) }; } if (c == 'isi') return { ...v, isi: f(v.isi, okL) };
  if (c == 'gm' || c == 'gp') return C.boleh(us, v.s) ? v : null;
  if (c == 'hist') return C.boleh(us, id.slice(0, id.lastIndexOf('_'))) ? v : null; if (c == 'cuaca') return id.startsWith(us.u + '_') ? v : null; return null;
}
const milik = (us, path) => us.role == 'upk' || path.endsWith('_' + us.u);
function awal(us, c) { // daftar mesin dan peta, sudah dibatasi
  const m = C.DB.dasar.filter(x => C.boleh(us, x.s)), s = new Set(m.map(x => x.s)), k = new Set(m.map(x => x.k)), cf = { std: C.ST.std, inp: C.ST.inp, proy: c.proy || { g: {}, tambah: [] } };
  if (us.role != 'upk') cf.proy = { g: Object.fromEntries(Object.entries(cf.proy.g || {}).filter(([x]) => s.has(x))), tambah: (cf.proy.tambah || []).filter(x => s.has(x.s)) };
  const unit = Object.entries(c.unit).map(([u, v]) => [u, saring(us, 'unit/' + u, v)]).filter(x => x[1]);
  return { us, conf: cf, unit, data: { mesin: m, sewa: Object.fromEntries(Object.entries(C.DB.sewa).filter(([x]) => k.has(x))), lokasi: DATA.lokasi.filter(l => s.has(l.s)), sistem: DATA.sistem.filter(x => s.has(x.id)), geo: DATA.geo } };
}
const TG = /^\d{4}-\d\d-\d\d$/, ID = /^\d{4}-\d\d-\d\d_(MAUMERE|ENDE|MATALOKO)$/, minta = (ok, m = 'Permintaan tidak lengkap') => { if (!ok) throw Tolak(400, m, 'isi'); }, hanya = (us, ...r) => { if (!r.includes(us.role)) throw Tolak(403, 'Role Anda tidak punya akses untuk tindakan ini'); };
const catat = (q, us, a, x) => q.query('insert into riwayat (id, aksi, isi) values ($1, $2, $3)', [us.id, a, JSON.stringify(x)]);
const AKSI = {
  saya: (us, b, c) => awal(us, c),
  async sync(us, { sejak }) { const s = Math.max(0, +sejak || 0), kini = Date.now() - 2000, o = { daily: [], isi: [], gm: [], gp: [], unit: [], kini }; const { rows } = await pool.query(`select path, data from dok where ubah >= $1 and ((path like 'daily/%' and tgl >= current_date - 330) or (path like 'isi/%' and tgl >= current_date - 16) or path like 'gm/%' or path like 'unit/%' or (path like 'gp/%' and tgl >= current_date - 330))`, [s]); for (const r of rows) { const [k, id] = r.path.split('/'); if (k[0] != 'g' && k != 'unit' && !milik(us, r.path)) continue; const v = saring(us, r.path, r.data); if (v) o[k].push([id, v]); } return o; },
  async get(us, { path }) { minta(/^(logs|daily|isi)\/\d{4}-\d\d-\d\d_[A-Z]+$/.test(path)); return { v: milik(us, path) ? saring(us, path, await ambil(pool, path)) : null }; },
  async daily(us, { dari, ke }) { minta(TG.test(dari) && TG.test(ke)); const { rows } = await pool.query(`select path, data from dok where path like 'daily/%' and tgl >= $1 and tgl < $2 limit 4000`, [dari, ke]); return { L: rows.filter(r => milik(us, r.path)).map(r => [r.path.slice(6), saring(us, r.path, r.data)]) }; },
  async baca(us) { hanya(us, 'ulpl', 'upk'); const o = { hist: [], cuaca: [] }; for (const r of (await pool.query(`select path, data from dok where path like 'hist/%' or path like 'cuaca/%'`)).rows) { const v = saring(us, r.path, r.data), [k, id] = r.path.split('/'); if (v) o[k].push([id, v]); } return o; },
  async lapor(us, { x }) { minta(x && TG.test(x.date) && x.rows && typeof x.rows == 'object'); const u = C.DB.lokasi[x.lok]?.u; return transaksi(x.date + u, async (db, q) => { const r = await C.lapor(db, us, x); await catat(q, us, r.tanda.n > 1 ? 'perbaiki' : 'isi', { date: x.date, h: x.h, lok: x.lok, rows: x.rows }); return r; }); },
  async bbm(us, { x }) { minta(x && TG.test(x.date) && x.v); await transaksi(x.date + C.DB.lokasi[x.lok]?.u, async (db, q) => { await C.laporBbm(db, us, x); await catat(q, us, 'bbm', x); }); return {}; },
  async gm(us, { v }) { minta(v && typeof v == 'object'); await transaksi('gm', async (db, q) => { const L = (await q.query(`select data from dok where path like 'gm/%' and data->>'k' = $1`, [String(v.k)])).rows.map(r => r.data); await C.simpanGm(db, us, v, L); await catat(q, us, 'gangguan mesin', v); }); return {}; },
  async gp(us, { v }) { minta(v && typeof v == 'object'); await transaksi('gp', async (db, q) => { await C.simpanGp(db, us, v); await catat(q, us, 'gangguan penyulang', v); }); return {}; },
  async ggHapus(us, { c, id }) { await transaksi(String(c), async (db, q) => { await C.hapusG(db, us, c, String(id)); await catat(q, us, 'hapus gangguan', { c, id }); }); return {}; },
  async gpLama(us, { dari }) { minta(TG.test(dari)); return { L: (await pool.query(`select path, data from dok where path like 'gp/%' and tgl >= $1 limit 5000`, [dari])).rows.filter(r => C.boleh(us, r.data.s)).map(r => [r.path.slice(3), r.data]) }; },
  async unit(us, { x }) { hanya(us, 'ulpl', 'upk'); minta(x && typeof x == 'object'); const u = x.baru?.u || C.DB.lokasi[x.lok]?.u; minta(C.ULPL[u], 'Lokasi tidak ditemukan'); return transaksi('unit' + u, async (db, q) => { const r = await C.simpanUnit(db, us, x); await catat(q, us, 'data unit', x); return { ...r, v: await ambil(q, 'unit/' + u) }; }); },
  async imporGg(us, { gp, gm }) { hanya(us, 'ulpl', 'upk'); minta([gp, gm].every(a => Array.isArray(a) && a.length <= 1000)); return transaksi('gangguan', async (db, q) => { const n = await C.imporGg(db, us, gp, gm); await catat(q, us, 'impor gangguan', { n }); return { n }; }); },
  async impor(us, { id, l, b, p }) { hanya(us, 'ulpl', 'upk'); minta(ID.test(id)); for (const k in l || {}) { const m = C.DB.byK[k], v = l[k]; minta(m, 'Kode mesin tidak dikenal: ' + k); for (const f in v) { minta(Array.isArray(v[f]) && v[f].length == 24 && ['st', ...C.isiDari(m)].includes(f)); minta(v[f].every(z => z == null || C.sah(f, z))); } minta((v.kw || []).every((z, h) => z == null || z <= Math.max(m.dt, m.dmn) * 1.1 + .01), 'Beban melebihi daya terpasang ' + m.n); } for (const k in p || {}) { minta(C.DB.pyK[k], 'Penyulang tidak dikenal: ' + k); for (const f in p[k]) { minta(C.FY[f] && Array.isArray(p[k][f]) && p[k][f].length == 24); } for (let h = 0; h < 24; h++) { const v = Object.fromEntries(Object.keys(C.FY).filter(f => p[k][f]?.[h] != null).map(f => [f, p[k][f][h]])); minta(Object.values(v).every(z => typeof z == 'number') && !C.cekPy(v).blok.length, 'Data penyulang di luar batas'); } } for (const k in b || {}) minta(Object.values(b[k]).every(z => typeof z == 'number' && z >= 0)); await transaksi(id.replace('_', ''), async (db, q) => { await C.impor(db, us, id, l, b, p); await catat(q, us, 'impor', { id, mesin: Object.keys(l || {}).length }); }); return {}; },
  async hapus(us, { x }) { hanya(us, 'ulpl', 'upk'); minta(x && TG.test(x.date) && (!x.lok || (Number.isInteger(x.h) && x.h >= 0 && x.h < 24))); const u = x.lok ? C.DB.lokasi[x.lok]?.u : x.u; await transaksi(x.date + u, async (db, q) => { await C.hapus(db, us, x); await catat(q, us, 'hapus', x); }); return {}; },
  async conf(us, { id, v }) { hanya(us, 'upk'); minta(['master', 'std', 'inp', 'sewa', 'proy'].includes(id) && v && typeof v == 'object'); await transaksi('unit', async (db, q) => { for (const u in C.ULPL) if (id == 'master') await q.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', ['unit' + u]); await tulis(q, 'config/' + id, v); if (id == 'master') await C.masterBaru(db); await catat(q, us, 'pengaturan', { id }); }); return {}; },
  async riwayat(us, { x }) { hanya(us, 'ulpl', 'upk'); const g = {}; for (const s in x?.hist || {}) { minta(C.boleh(us, s), 'Sistem di luar akses Anda'); for (const d in x.hist[s]) { minta(TG.test(d) && x.hist[s][d] > 0); ((g[`hist/${s}_${d.slice(0, 4)}`] ??= { d: {} }).d)[d.slice(5)] = +x.hist[s][d]; } } for (const u in x?.cuaca || {}) { minta(C.ULPL[u] && (us.role == 'upk' || us.u == u), 'ULPL di luar akses Anda'); for (const d in x.cuaca[u]) { minta(TG.test(d) && Array.isArray(x.cuaca[u][d])); ((g[`cuaca/${u}_${d.slice(0, 4)}`] ??= { d: {} }).d)[d.slice(5)] = x.cuaca[u][d].slice(0, 3); } } await transaksi('riwayat', async db => { for (const p in g) await db.gabung(p, g[p], { d: {} }); }); return {}; },
  async users(us) { hanya(us, 'upk'); return { L: (await pool.query('select id, nama, role, u, sis, aktif from pengguna order by nama')).rows }; },
  async userSimpan(us, { v, sandi: p }) {
    hanya(us, 'upk'); minta(v && /^[a-z0-9._-]{3,30}$/.test(v.id), 'Nama user tidak benar'); minta(String(v.nama || '').trim(), 'Nama belum diisi'); minta(C.ROLE[v.role], 'Role tidak dikenal'); minta(v.role == 'upk' || C.ULPL[v.u], 'ULPL belum dipilih'); const sis = v.role == 'operator' ? (v.sis || []).filter(s => C.DB.sistem[s]?.u == v.u) : []; minta(v.role != 'operator' || sis.length, 'Pilih sistem untuk operator'); minta(!p || (p.length >= 8 && p.length <= 200), 'Kata sandi minimal 8 huruf');
    if (v.id == us.id) minta(v.role == 'upk' && v.aktif !== false, 'Anda tidak bisa menurunkan akses akun sendiri'); const ada = (await pool.query('select 1 from pengguna where id = $1', [v.id])).rowCount; minta(ada || p, 'Kata sandi belum diisi');
    const a = [v.id, String(v.nama).trim().slice(0, 60), v.role, v.role == 'upk' ? null : v.u, JSON.stringify(sis), v.aktif !== false];
    if (ada) { await pool.query('update pengguna set nama = $2, role = $3, u = $4, sis = $5, aktif = $6 where id = $1', a); if (p) await pool.query('update pengguna set sandi = $2, gagal = 0, kunci = 0 where id = $1', [v.id, sandi(p)]); if (p || v.aktif === false) await pool.query('delete from sesi where id = $1 and id <> $2', [v.id, us.id]); }
    else await pool.query('insert into pengguna (id, nama, role, u, sis, aktif, sandi) values ($1, $2, $3, $4, $5, $6, $7)', [...a, sandi(p)]); await catat(pool, us, 'user', { id: v.id, role: v.role }); return {};
  },
  async userHapus(us, { id }) { hanya(us, 'upk'); minta(id != us.id, 'Anda tidak bisa menghapus akun sendiri'); await pool.query('delete from pengguna where id = $1', [id]); await catat(pool, us, 'user hapus', { id }); return {}; },
  async cuaca(us) { // data harian dari Open-Meteo. Layanan gratisnya khusus nonkomersial, jadi harus diaktifkan dengan sadar.
    hanya(us, 'ulpl', 'upk'); const key = process.env.OPENMETEO_APIKEY; minta(key || process.env.OPENMETEO_GRATIS == '1', 'Cuaca otomatis belum diaktifkan. Lihat PANDUAN bagian Cuaca, atau unggah data BMKG lewat Excel.');
    const T = { MAUMERE: [-8.62, 122.21], ENDE: [-8.85, 121.65], MATALOKO: [-8.79, 121.08] }, t = C.D.today(), g = {}; let n = 0;
    for (const u of us.role == 'upk' ? Object.keys(T) : [us.u]) { const p = new URLSearchParams({ latitude: T[u][0], longitude: T[u][1], start_date: C.D.add(t, -1095), end_date: C.D.add(t, -6), daily: 'temperature_2m_mean,temperature_2m_max,precipitation_sum', timezone: 'Asia/Makassar', ...(key ? { apikey: key } : {}) }), r = await fetch(`https://${key ? 'customer-archive' : 'archive'}-api.open-meteo.com/v1/archive?${p}`); if (!r.ok) throw Tolak(502, 'Layanan cuaca tidak menjawab (' + r.status + ')', 'cuaca'); const { daily: d } = await r.json(); d.time.forEach((x, i) => { if (d.temperature_2m_mean[i] == null) return; ((g[`cuaca/${u}_${x.slice(0, 4)}`] ??= { d: {} }).d)[x.slice(5)] = [d.temperature_2m_mean[i], d.temperature_2m_max[i], d.precipitation_sum[i] || 0]; n++; }); }
    await transaksi('riwayat', async db => { for (const p in g) await db.gabung(p, g[p], { d: {} }); }); return { m: `Cuaca ${n} hari tersimpan (Open-Meteo, CC BY 4.0).` };
  }
};
async function masuk(b, res) {
  const id = String(b.id || '').toLowerCase().slice(0, 30), p = String(b.sandi || '').slice(0, 200), r = (await pool.query('select * from pengguna where id = $1', [id])).rows[0], salah = () => Tolak(403, 'Nama user atau kata sandi salah', 'masuk');
  if (!r) { cocok(p, sandi('x')); throw salah(); } if (+r.kunci > Date.now()) throw Tolak(429, `Terlalu banyak percobaan. Coba lagi ${Math.ceil((r.kunci - Date.now()) / 60000)} menit lagi.`, 'masuk');
  if (!cocok(p, r.sandi)) { await pool.query('update pengguna set gagal = case when gagal + 1 >= $2 then 0 else gagal + 1 end, kunci = case when gagal + 1 >= $2 then $3 else kunci end where id = $1', [id, GAGAL, Date.now() + KUNCI_MENIT * 60000]); throw salah(); }
  if (!r.aktif) throw Tolak(403, 'Akun ini dinonaktifkan. Hubungi UPK.', 'masuk'); const t = crypto.randomBytes(32).toString('hex'); await pool.query('update pengguna set gagal = 0, kunci = 0 where id = $1', [id]); await pool.query('delete from sesi where habis < $1', [Date.now()]); await pool.query('insert into sesi values ($1, $2, $3)', [hashT(t), id, Date.now() + SESI_JAM * 36e5]); kuki(res, t, SESI_JAM * 3600); return r;
}
const kuki = (res, t, umur) => res.setHeader('Set-Cookie', `nd=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${umur}${process.env.LOKAL ? '' : '; Secure'}`);
const rapi = r => ({ id: r.id, nama: r.nama, role: r.role, u: r.u || undefined, sis: r.sis });
// setMaster memakai keadaan bersama, jadi permintaan di satu proses dikerjakan bergiliran
let antre = Promise.resolve();
module.exports = (req, res) => (antre = antre.then(() => kerja(req, res), () => kerja(req, res)));
async function kerja(req, res) {
  const kirim = (st, o) => { res.statusCode = st; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(o)); };
  try {
    if (req.method != 'POST' || !/^application\/json/.test(req.headers['content-type'] || '')) return kirim(405, { m: 'Gunakan POST JSON' }); await siapkan();
    const b = req.body && typeof req.body == 'object' ? req.body : JSON.parse(req.body || '{}'), tk = /(?:^|;\s*)nd=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1]; let r;
    if (b.a == 'masuk') r = await masuk(b, res); else if (tk) r = (await pool.query('select p.* from sesi s join pengguna p on p.id = s.id where s.token = $1 and s.habis > $2 and p.aktif', [hashT(tk), Date.now()])).rows[0];
    if (b.a == 'keluar') { if (tk) await pool.query('delete from sesi where token = $1', [hashT(tk)]); kuki(res, '', 0); return kirim(200, {}); }
    if (!r) return kirim(401, { m: 'Silakan masuk', code: 'masuk' }); const us = rapi(r), c = await conf(); pasang(c); if (b.a == 'masuk') return kirim(200, awal(us, c));
    if (!Object.hasOwn(AKSI, b.a)) return kirim(400, { m: 'Aksi tidak dikenal' }); kirim(200, await AKSI[b.a](us, b, c) || {});
  } catch (e) {
    if (e instanceof C.Galat) { const { code, message, ...x } = e; return kirim(code == 'akses' ? 403 : code == 'ganda' ? 409 : 422, { m: message, code, x: { er: e.er, isi: e.isi } }); }
    if (e.st) return kirim(e.st, { m: e.message, code: e.code }); console.error(e); kirim(500, { m: /ECONN|DATABASE|connect/i.test(e.message) ? 'Database tidak bisa dihubungi' : 'Server bermasalah', code: 'server' });
  }
}
