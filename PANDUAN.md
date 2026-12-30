# Panduan memasang Neraca Daya UPK Flores

Versi ini punya login sendiri. Hak akses Operator, ULPL dan UPK diperiksa di server, jadi operator tidak bisa mengambil data sistem lain walaupun lewat jalan belakang.

## 1. Database di Neon
1. Buka neon.tech, buat project baru, pilih region Singapore.
2. Tekan **Connect**, pilih **Pooled connection**, lalu salin connection string (`postgresql://...`).
   Tabel dibuat otomatis saat aplikasi pertama kali dibuka.

## 2. Kode di GitHub
1. Buat repository baru dengan pilihan **Private**.
2. Unggah seluruh isi folder ini (bukan file zip-nya): `api`, `lib`, `public`, `package.json`, `vercel.json`, dan lainnya.

## 3. Jalankan di Vercel
1. **Add New > Project**, pilih repository tadi. Framework Preset: **Other**.
2. Isi **Environment Variables**:

| Nama | Isi |
|---|---|
| `DATABASE_URL` | connection string dari Neon |
| `ADMIN_PASSWORD` | kata sandi admin pertama, minimal 8 huruf |

3. Tekan **Deploy**, lalu buka alamat yang diberikan.
4. Masuk dengan nama user `admin` dan kata sandi tadi.

## 4. Setelah masuk pertama kali
1. **Pengaturan > Mesin sewa**: isi daya tiap mesin sewa yang sebenarnya. Angka ini membatasi beban yang bisa diisi operator.
2. **Pengaturan > Batas input** dan **Standar parameter**: sesuaikan dengan manual mesin.
3. **User > Tambah user**: buat akun ULPL dan operator. Beri setiap orang akun sendiri, supaya tercatat siapa yang mengisi.
4. Minta operator menekan **Aktifkan pengingat bersuara** di menu Isi logsheet dan mengizinkan notifikasi browser.

## 5. Persiapan sebelum launching (dikerjakan tiap ULPL)

1. UPK membuat user untuk ketiga ULPL di menu **User**.
2. Tiap ULPL masuk dan membuka menu **Data unit**. Tabel di atas menunjukkan lokasi mana yang belum lengkap.
3. Untuk tiap PLTD dan PLTS, tekan **Atur**, lalu periksa mesin, mesin sewa dan daya mampunya, isi **faktor kali kWh meter**, nama **penyulang** dan **keypoint**, lalu simpan.
4. PLTD atau PLTS yang belum ada di daftar bisa dibuat dengan **Tambah lokasi**.
5. Setelah semua lokasi lengkap, matikan data dummy di menu Impor data dan buat user operator.

ULPL hanya bisa mengubah unitnya sendiri. Impor sheet MASTER_MESIN oleh UPK mengganti daftar mesin, sedangkan penyulang dan keypoint tetap.

## Yang perlu diketahui
- **Pengingat** berbunyi 10 menit sebelum jam lapor, tepat pada jamnya, lalu pada menit ke-15 dan ke-30 bila belum diisi. Halaman harus tetap terbuka di HP atau komputer jaga. Bila halaman ditutup, pengingat tidak berbunyi.
- **Kata sandi salah 5 kali** mengunci akun 10 menit. Admin bisa membukanya dengan mengisi kata sandi baru di menu User.
- **Jejak perubahan** (isi, perbaiki, hapus, impor, pengaturan) tersimpan di tabel `riwayat` di Neon, lengkap dengan isian aslinya.
- **Gangguan mesin** cukup dicatat sekali. Catatan terbawa ke hari berikutnya sampai ditandai selesai.
- **Memperbarui dari versi sebelumnya**: ganti semua file di GitHub dengan isi folder ini. Data di Neon tidak perlu diubah.
- **Data dummy** mati di versi ini. Bisa dinyalakan di Impor data untuk latihan.

## Isi logsheet dari foto alat ukur
- Di **Isi logsheet**, tekan **Foto** pada mesin, foto layar alat, periksa angkanya, lalu tekan **Sudah benar, isi ke formulir**. Data baru tersimpan setelah **Simpan semua mesin**.
- Foto dibaca di HP operator dan tidak dikirim atau disimpan di server. Yang tersimpan hanya nilai awal hasil baca dan nilai akhir yang disetujui operator.
- Alat yang dikenali: Acuvim-L, Acuvim II, Socomec Diris A40, ION6200, PM1200, PM5350, Cummins PowerCommand, Deep Sea. Tiga yang terakhir mengunduh pustaka sekitar 7 MB saat pertama dipakai.
- Meter kWh berputar (analog) dan jarum belum bisa dibaca otomatis.

## Cuaca untuk proyeksi
- Cara utama: data harian stasiun BMKG, dimasukkan lewat **Proyeksi > Unduh format riwayat dan cuaca**.
- Cara otomatis: tombol **Ambil cuaca otomatis** memakai Open-Meteo. API gratisnya hanya untuk pemakaian nonkomersial. Untuk pemakaian perusahaan, berlangganan lalu isi `OPENMETEO_APIKEY`. Bila Anda sudah memastikan pemakaiannya tergolong nonkomersial, isi `OPENMETEO_GRATIS` dengan `1`.

## Mencoba di komputer sendiri
Butuh Node.js 20 ke atas: `npm install`, isi `DATABASE_URL` dan `ADMIN_PASSWORD` sebagai environment variable, lalu `npm run lokal` dan buka http://localhost:3000.
