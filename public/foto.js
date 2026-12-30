/* Isi logsheet dari foto alat ukur: foto -> baca -> operator periksa -> masuk formulir. Foto hanya diolah di perangkat ini. */
(function () {
'use strict';
const { $, C, DB, S, D, store, esc, teks, jam, tgl, wrNm, nilai, simpanDraf, pageIsi } = window.ND;
const FT = window.FT = { k: null, im: null, q: null, r: null, v: {}, msg: '', kerja: 0, n: 0 };
const FTN = { kw: ['Beban', 'kW'], tg: ['Tegangan', 'V'], ar: ['Arus', 'A'], hz: ['Frekuensi', 'Hz'], pf: ['Cos φ', ''], sk: ['Stand kWh', 'kWh'] }, FTB = .6;
document.head.insertAdjacentHTML('beforeend', `<style>
.mr .nm small:has(+.ftb){display:block}.ftb{min-height:40px;margin-top:6px;padding:0 12px;display:inline-flex;align-items:center;gap:7px;font-size:14px}.ftb svg{width:18px;height:18px}.mr input.dft{border-color:#1f9c97;box-shadow:0 0 0 1px #1f9c97}
#ft{position:fixed;inset:0;z-index:1200;background:rgba(6,32,36,.62);display:grid;place-items:center;padding:16px}#ft[hidden]{display:none}
#ft .ktk{background:#fff;color:var(--fg);border-radius:18px;width:min(1080px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column}#ft header{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:16px 20px 10px;position:sticky;top:0;background:#fff;z-index:3}#ft h3{margin:0;font-size:19px}#ft header small{display:block;color:var(--redup);font-size:14px;font-weight:400;margin-top:2px}
#ft .isi2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;padding:6px 20px 18px}#ft .awal{padding:10px 20px 24px;display:grid;gap:14px;justify-items:start}#ft .awal .btn{min-height:52px;font-size:16px}
#ft-c{width:100%;display:block;border-radius:12px;touch-action:none;background:#10262a}#ft-l{width:100%;border-radius:12px;display:block;border:1px solid var(--garis);max-height:270px;object-fit:contain;background:#eef2f2}
#ft .br{display:grid;grid-template-columns:minmax(96px,1fr) minmax(130px,1.4fr) 34px;gap:4px 10px;align-items:center;padding:10px 0;border-top:1px solid var(--garis)}#ft .br:first-child{border-top:0}#ft .br input{min-height:48px;font-size:20px;font-weight:700;text-align:right;width:100%;border:1px solid #c5d3d2;border-radius:10px;padding:0 10px;color:var(--fg);background:#fff}#ft .br input.ragu{border-color:#e39a2f;background:#fff8ea}#ft .br input.x{border-color:var(--bara);background:#fff1ee}#ft .br p{grid-column:1/-1;margin:0;font-size:14px;color:var(--redup)}#ft .br p.w{color:var(--warn);font-weight:600}#ft .br p.m{color:var(--bad);font-weight:600}
#ft footer{position:sticky;bottom:0;background:#fff;border-top:1px solid var(--garis);padding:12px 20px;display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;z-index:3}#ft footer .btn{min-height:48px;justify-content:center;text-align:center}#ft .cat{background:var(--warnb);color:#5c3200;border-radius:10px;padding:10px 14px;margin:0 0 10px;font-size:14px}
@media(min-width:1361px){.ftb{min-height:34px;padding:0 10px;font-size:13px}.ftb span{display:none}}
@media(max-width:760px){#ft{padding:0;place-items:stretch}#ft .ktk{border-radius:0;min-height:100%}#ft .isi2{grid-template-columns:minmax(0,1fr);padding:4px 16px 16px;gap:18px}#ft .isi2>:nth-child(2){order:-1}#ft-l{max-height:230px}#ft header{padding:14px 16px 8px}#ft footer{padding:10px 16px}#ft footer .btn{flex:1 1 45%}#ft-c{max-height:none}}
</style>`);
document.body.insertAdjacentHTML('beforeend', `<div id="ft" role="dialog" aria-modal="true" aria-labelledby="ft-t" hidden><div class="ktk" id="ft-k"></div></div><input type="file" id="ft-kam" accept="image/*" capture="environment" hidden><input type="file" id="ft-gal" accept="image/*" hidden>`);
const ftServer = () => !!window.API_URL, ftTipe = () => ({ ...OCR.TIPE, ...OCR.TITIK }), ftIngat = (k, t) => { const o = store.get('alat', {}); if (t === undefined) return o[k] || ''; if (t) o[k] = t; else delete o[k]; store.set('alat', o); };
function ftBuka(k) { if (!ND.F || ND.F.kunci || DB.byK[k]?.l != S.il) return; Object.assign(FT, { k, im: null, q: null, r: null, v: {}, msg: '', n: 0, tipe: ftIngat(k) }); $('ft').hidden = false; document.body.style.overflow = 'hidden'; ftGambar(); $('ft-k').querySelector('button')?.focus(); }
function ftTutup() { $('ft').hidden = true; document.body.style.overflow = ''; FT.im = FT.r = null; }
const ftPilih = () => `<label class="sm">Jenis alat ukur<br><select class="sel" id="ft-j"><option value="">Kenali otomatis</option>${Object.entries(ftTipe()).map(([i, t]) => `<option value="${i}" ${i == FT.tipe ? 'selected' : ''}>${esc(t.n)}</option>`).join('')}</select></label>`;
function ftCek() { // jalankan pemeriksaan logsheet untuk nilai hasil foto
  const m = DB.byK[FT.k], v = nilai(FT.k), o = {}; for (const p in FT.v) { const x = C.toNum(FT.v[p].isi); if (x != null && !isNaN(x)) v[p] = x; } if (v.kw > 0 && v.st == 'ST') v.st = 'OP'; const c = C.cek(m, v, ND.F.r[FT.k].lalu, S.ih); for (const [p, t] of c.cek) if (FT.v[p] && !/kosong$/.test(t)) o[p] = [t, 'w']; for (const [p, t] of c.blok) if (FT.v[p]) o[p] = [t, 'm']; return o;
}
const ftPs = (x, c) => `${x.yk < FTB && !x.ubah ? `<p class="w">Kurang jelas, terbaca ${esc(teks(x.awal))}. Ketik angka sesuai foto.</p>` : ''}${c ? `<p class="${c[1]}">${esc(c[0])}</p>` : ''}${x.ket ? `<p>${esc(x.ket)}</p>` : ''}`;
// perbarui pesan tanpa menggambar ulang, supaya ketukan tombol tidak hilang
function ftPesan() { const ck = ftCek(); for (const el of $('ft-k').querySelectorAll('[data-ftp]')) { const p = el.dataset.ftp, x = FT.v[p], c = ck[p]; if (!x) continue; el.innerHTML = ftPs(x, c); $('ft-' + p).className = c?.[1] == 'm' ? 'x' : x.yk < FTB && !x.ubah ? 'ragu' : ''; } }
function ftGambar() {
  const m = DB.byK[FT.k], kp = `<header><h3 id="ft-t">Foto alat ukur ${esc(wrNm(m))}<small>${esc(DB.lokasi[m.l].n)} pukul ${jam(S.ih)}, ${tgl(S.it)}</small></h3><button class="btn" data-ft="tutup">Tutup</button></header>`, el = $('ft-k');
  if (!FT.im) { el.innerHTML = kp + `<div class="awal">${FT.kerja ? '<p>Membuka foto…</p>' : `<p style="margin:0">Arahkan kamera lurus ke layar alat, usahakan layar memenuhi foto dan tidak terkena pantulan lampu.</p>${ftPilih()}<div class="row"><button class="btn pri" data-ft="kam">Buka kamera</button><button class="btn" data-ft="gal">Pilih dari galeri</button></div><p class="sm mut" style="margin:0">Foto hanya dibaca di perangkat ini dan tidak disimpan.</p>`}${FT.msg ? `<p class="cat">${esc(FT.msg)}</p>` : ''}</div>`; return; }
  const r = FT.r, ck = ftCek(), ada = Object.keys(FTN).filter(p => FT.v[p]);
  el.innerHTML = kp + `<div class="isi2"><div><canvas id="ft-c"></canvas><p class="sm mut" style="margin:8px 0 10px">${ftLed() ? 'Angka merah dicari otomatis di seluruh foto.' : 'Bila kotak tidak pas, geser empat titik ke sudut layar alat.'}</p>${ftPilih()}</div><div>${FT.kerja ? '<p><b>Membaca angka…</b></p>' : ''}
  ${!FT.kerja && r?.layar ? `<img id="ft-l" alt="Layar alat yang dibaca" src="${r.layar}">` : ''}${!FT.kerja && r ? `<p class="sm mut" style="margin:8px 0">${esc(r.tipe || '')}${r.hal ? ', halaman ' + esc(r.hal) : ''}</p>` : ''}${!FT.kerja && (FT.msg || r?.cat) ? `<p class="cat">${esc(FT.msg || r.cat)}</p>` : ''}
  <div id="ft-v">${FT.kerja ? '' : ada.map(p => { const x = FT.v[p], [n, u] = FTN[p], g = x.yk < FTB, c = ck[p]; return `<div class="br"><label for="ft-${p}"><b>${n}</b>${u ? ` (${u})` : ''}</label><input id="ft-${p}" data-ftv="${p}" inputmode="decimal" autocomplete="off" class="${c?.[1] == 'm' ? 'x' : g && !x.ubah ? 'ragu' : ''}" value="${esc(x.isi)}"><button class="btn" data-ftx="${p}" aria-label="Buang ${n}" style="padding:0;min-width:34px;justify-content:center;text-align:center;font-size:18px">×</button><div data-ftp="${p}" style="grid-column:1/-1;display:grid;gap:2px">${ftPs(x, c)}</div></div>`; }).join('') || (r ? '<p>Belum ada angka yang bisa diambil dari foto ini.</p>' : '')}</div></div></div>
  <footer><button class="btn" data-ft="kam">${ada.length ? 'Foto halaman lain' : 'Foto ulang'}</button><button class="btn" data-ft="gal">Pilih dari galeri</button><button class="btn pri" data-ft="pakai" ${ada.some(p => String(FT.v[p].isi).trim()) && !FT.kerja ? '' : 'disabled'}>Sudah benar, isi ke formulir</button></footer>`;
  ftKanvas();
}
const ftLed = () => (FT.r?.id && OCR.TIPE[FT.r.id]?.led) || OCR.TIPE[FT.tipe]?.led;
function ftKanvas() {
  const c = $('ft-c'); if (!c || !FT.im) return; const W = Math.min(900, FT.im.w), k = W / FT.im.w; c.width = W; c.height = Math.round(FT.im.h * k); const g = c.getContext('2d'); g.drawImage(FT.kv, 0, 0, c.width, c.height); FT.sk = k; g.lineWidth = 3; g.strokeStyle = '#19d3c5';
  if (ftLed()) { for (const b of FT.r?.kotak || []) g.strokeRect(b[0] * k - 5, b[1] * k - 5, (b[2] - b[0]) * k + 10, (b[3] - b[1]) * k + 10); return; } if (!FT.q) return;
  g.beginPath(); FT.q.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] * k, p[1] * k)); g.closePath(); g.stroke(); const r = c.width / (c.clientWidth || c.width) * 11; for (const p of FT.q) { g.beginPath(); g.arc(p[0] * k, p[1] * k, r, 0, 7); g.fillStyle = 'rgba(25,211,197,.35)'; g.fill(); g.stroke(); }
}
let ftTes = null; // Tesseract hanya dimuat untuk alat berlayar titik
async function ftTess() { if (ftTes) return ftTes; const b = new URL('vendor/tess/', location.href).href; await new Promise((ya, tdk) => { const s = document.createElement('script'); s.src = b + 'tesseract.min.js'; s.onload = ya; s.onerror = () => tdk(new Error('Pustaka baca tulisan gagal dimuat, periksa sinyal')); document.head.append(s); });
  const w = await Tesseract.createWorker('eng', 1, { workerPath: b + 'worker.min.js', corePath: b + 'tesseract-core-simd-lstm.wasm.js', langPath: b.slice(0, -1), workerBlobURL: false });
  let antre = Promise.resolve(); const satu = async (P, h) => { await w.setParameters({ tessedit_char_whitelist: h, tessedit_pageseg_mode: '7' }); const c = document.createElement('canvas'); c.width = P.w; c.height = P.h; c.getContext('2d').putImageData(new ImageData(P.d, P.w, P.h), 0, 0); const r = await w.recognize(c, {}, { text: true, blocks: true }), sb = []; for (const x of r.data.blocks || []) for (const p of x.paragraphs) for (const l of p.lines) for (const z of l.words) for (const s of z.symbols) if (s.text != '.') sb.push({ t: s.text, x: (s.bbox.x0 + s.bbox.x1) / 2 }); return { teks: r.data.text.trim(), yakin: r.data.confidence / 100, simbol: sb }; };
  return ftTes = (P, h) => { const r = antre.then(() => satu(P, h)); antre = r.catch(() => { }); return r; }; // satu per satu, supaya pengaturan huruf tidak tertukar
}
async function ftOto(q) { // kenali jenis alat sendiri
  let r = OCR.baca(FT.im, { q }); if (ftServer() && !q && !(r?.nilai.length && r.mutu > .9)) { const ts = await ftTess().catch(() => null); if (ts) for (const i in OCR.TITIK) { const x = await OCR.bacaTeks(FT.im, i, null, ts); if (x?.nilai[0]?.yk >= FTB) return x; } } return r;
}
async function ftBaca(q) {
  FT.kerja = 1; FT.msg = ''; const no = ++FT.n; ftGambar(); await new Promise(r => setTimeout(r, 30)); let r = null;
  try {
    let t = FT.tipe; if (OCR.TITIK[t]) { if (!ftServer()) FT.msg = 'Alat jenis ini hanya bisa dibaca otomatis di aplikasi Vercel. Di sini angkanya diketik langsung di formulir.'; else r = await OCR.bacaTeks(FT.im, t, q, await ftTess()); } else if (t) r = OCR.baca(FT.im, { tipe: t, q });
    if (t && !r?.nilai.length && !q) { t = ''; const m = r, g = FT.msg; FT.msg = ''; r = await ftOto(); if (!r?.nilai.length) { r = m; FT.msg = g; } } else if (!t) r = await ftOto(q);
  } catch (e) { FT.msg = e.message; }
  if (no != FT.n || !FT.im) return; FT.kerja = 0; FT.r = r;
  if (!r) { FT.msg ||= 'Layar alat tidak ditemukan. Pastikan layar menyala, atau geser empat titik ke sudut layar.'; FT.q = q || [[.2, .25], [.8, .25], [.8, .7], [.2, .7]].map(([x, y]) => [x * FT.im.w, y * FT.im.h]); }
  else { if (r.q) FT.q = r.q; if (r.nilai.length && r.id) ftIngat(FT.k, r.id); for (const x of r.nilai) { const l = FT.v[x.p]; if (l && l.no != FT.foto && l.yk > x.yk) continue; FT.v[x.p] = { awal: x.v, yk: x.yk, isi: x.yk >= FTB ? teks(x.v) : '', ket: x.ket, no: FT.foto }; } for (const p in FT.v) if (FT.v[p].no == FT.foto && !r.nilai.some(x => x.p == p)) delete FT.v[p]; r.layar = ftLayar(r); }
  ftGambar();
}
function ftLayar(r) { // potongan layar untuk dibandingkan operator
  const c = document.createElement('canvas'), g = c.getContext('2d'); if (r.kotak?.length) { const b = r.kotak, h = b[0][3] - b[0][1], x = Math.max(0, Math.min(...b.map(z => z[0])) - h), y = Math.max(0, Math.min(...b.map(z => z[1])) - h * .5), X = Math.min(FT.im.w, Math.max(...b.map(z => z[2])) + h), Y = Math.min(FT.im.h, Math.max(...b.map(z => z[3])) + h * .5); c.width = 600; c.height = Math.round(600 * (Y - y) / (X - x)); g.drawImage(FT.kv, x, y, X - x, Y - y, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .85); }
  if (!FT.q) return ''; const T = ftTipe()[r.id], W = 640, H = Math.round(W * T.H / T.W), L = OCR.luruskan(FT.im, FT.q, W, H); c.width = W; c.height = H; g.putImageData(new ImageData(L.d, W, H), 0, 0); return c.toDataURL('image/jpeg', .85);
}
async function ftMuat(f) {
  if (!f) return; FT.im = FT.r = FT.q = null; FT.kerja = 1; FT.msg = ''; ftGambar();
  try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); FT.kv = c; FT.im = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }; FT.foto = Date.now(); } catch { FT.kerja = 0; FT.msg = 'Foto tidak bisa dibuka. Coba foto ulang.'; return ftGambar(); }
  ftBaca();
}
function ftPakai() {
  const r = ND.F?.r[FT.k]; if (!r) return ftTutup(); const f = r.foto ||= {}; for (const p in FT.v) { const x = FT.v[p], v = C.toNum(x.isi); if (v == null || isNaN(v)) continue; r[p] = teks(v); f[p] = [x.awal, +x.yk.toFixed(2)]; } if (C.toNum(r.kw) > 0 && r.st == 'ST') r.st = 'OP'; r.sentuh = ND.F.ubah = true; const k = FT.k; ftTutup(); simpanDraf(); pageIsi(); const el = document.querySelector(`[data-mr="${CSS.escape(k)}"]`); el?.scrollIntoView({ block: 'center' }); el?.querySelector('[data-foto]')?.focus({ preventScroll: true });
}
for (const i of ['ft-kam', 'ft-gal']) $(i).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; ftMuat(f); });
document.addEventListener('click', e => { let t; if (t = e.target.closest('[data-foto]')) return ftBuka(t.dataset.foto); if (t = e.target.closest('[data-ftx]')) { delete FT.v[t.dataset.ftx]; return ftGambar(); } if (!(t = e.target.closest('[data-ft]'))) return; ({ tutup: ftTutup, kam: () => $('ft-kam').click(), gal: () => $('ft-gal').click(), pakai: ftPakai })[t.dataset.ft]?.(); });
$('ft').addEventListener('keydown', e => { if (e.key == 'Escape') ftTutup(); if (e.key == 'Tab') { const a = [...$('ft-k').querySelectorAll('button:not(:disabled),input,select')]; if (!a.length) return; if (e.shiftKey && document.activeElement == a[0]) { a.at(-1).focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement == a.at(-1)) { a[0].focus(); e.preventDefault(); } } });
$('ft').addEventListener('change', e => { if (e.target.id == 'ft-j') { FT.tipe = e.target.value; ftIngat(FT.k, FT.tipe); if (FT.im) ftBaca(); } else if (e.target.dataset.ftv) ftPesan(); });
$('ft').addEventListener('input', e => { const p = e.target.dataset.ftv; if (!p) return; FT.v[p].isi = e.target.value; FT.v[p].ubah = 1; const b = $('ft-k').querySelector('[data-ft=pakai]'); if (b) b.disabled = !Object.values(FT.v).some(x => String(x.isi).trim()); });
let ftG = null; const ftPt = e => { const c = $('ft-c'), b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width / FT.sk, (e.clientY - b.top) * c.height / b.height / FT.sk, c.width / b.width / FT.sk]; };
$('ft').addEventListener('pointerdown', e => { if (e.target.id != 'ft-c' || !FT.q || FT.kerja || ftLed()) return; const [x, y, s] = ftPt(e), d = FT.q.map(p => Math.hypot(p[0] - x, p[1] - y)), i = d.indexOf(Math.min(...d)); if (d[i] > 60 * s) return; ftG = i; FT.q = FT.q.map(p => [...p]); e.target.setPointerCapture(e.pointerId); e.preventDefault(); });
$('ft').addEventListener('pointermove', e => { if (ftG == null) return; const [x, y] = ftPt(e); FT.q[ftG] = [Math.max(0, Math.min(FT.im.w, x)), Math.max(0, Math.min(FT.im.h, y))]; ftKanvas(); });
$('ft').addEventListener('pointerup', () => { if (ftG == null) return; ftG = null; ftBaca(FT.q); });
})();
