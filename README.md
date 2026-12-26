# Pembuat Soal

Aplikasi web gratis untuk guru membuat soal ujian dan mencetaknya rapi di
kertas, lengkap dengan kop sekolah. Berjalan sepenuhnya di browser:
**tanpa akun, tanpa backend, dan data tersimpan hanya di perangkat
masing-masing pengguna** (localStorage). Setiap pengunjung membuka
aplikasi dalam keadaan kosong.

## Fitur

- **5 tipe soal**: pilihan ganda, pilgan kompleks (beberapa jawaban benar
  atau benar/salah per pernyataan), menjodohkan, isian singkat, dan
  esai/uraian — lengkap dengan skor per soal.
- **Soal bergambar**: gambar di batang soal, pilihan jawaban, pernyataan,
  pasangan menjodohkan, dan stimulus/bacaan pengantar. Gambar otomatis
  dikompres sebelum disimpan.
- **Kop sekolah dua logo** (kiri & kanan): yayasan, nama sekolah, alamat,
  telepon, email, website, NPSN. Bisa menyimpan beberapa template kop
  dengan 3 gaya (klasik, modern, minimal).
- **Susun ujian**: judul, mata pelajaran, kelas, semester, tahun ajaran,
  hari/tanggal, alokasi waktu, petunjuk, kolom identitas siswa,
  pengelompokan per tipe soal, penomoran otomatis (menyambung/per bagian),
  total skor, dan pratinjau kertas A4/F4 langsung.
- **Bank soal**: label mata pelajaran/kelas/semester/topik, cari & filter,
  masukkan soal terpilih ke ujian, ekspor/impor JSON termasuk gambar.
- **Output**:
  - Cetak / simpan PDF ukuran A4 dan F4 lewat dialog cetak browser
    (lembar siswa tanpa kunci jawaban).
  - Ekspor Word `.docx` yang bisa diedit, termasuk kop dua logo dan
    gambar soal — tanpa library eksternal.
  - Kunci jawaban terpisah (cetak dan Word).
  - **Paket acak A–D**: urutan soal, pilihan jawaban, dan kolom kanan
    menjodohkan diacak; kunci tiap paket selalu sinkron karena mengacu
    ID jawaban, bukan huruf tampilan.
- **Responsif** di HP, tablet, dan laptop (sidebar di desktop, navigasi
  bawah di HP).
- **Privasi**: tidak ada data yang dikirim ke server. Cadangan bisa
  diekspor/diimpor sebagai file JSON dari menu Pengaturan.

## Deploy ke Vercel

Situs ini statis murni (tanpa build step), jadi deploy-nya sederhana:

1. Push folder ini ke repository GitHub.
2. Di [vercel.com](https://vercel.com), pilih **Add New → Project** lalu
   impor repository tersebut.
3. Framework Preset: **Other**. Build Command dan Output Directory
   dikosongkan saja (file `index.html` ada di root).
4. Klik **Deploy**. Selesai — aplikasi bisa langsung dibagikan.

Alternatif tanpa GitHub: jalankan `npx vercel` di folder ini, atau seret
folder ini ke dashboard Vercel.

Untuk mencoba lokal, cukup buka `index.html` di browser, atau jalankan
server statis apa pun, misalnya:

```bash
npx serve .
```

## Struktur file

```
index.html    Kerangka halaman
styles.css    Tampilan aplikasi + gaya kertas & cetak (print CSS)
app.js        Seluruh logika aplikasi (vanilla JavaScript)
vercel.json   Konfigurasi deploy Vercel
README.md     Dokumen ini
```

## Catatan penyimpanan

Data disimpan di `localStorage` browser (umumnya ±5 MB per situs).
Gambar dikompres otomatis (maks. 1200px) agar muat. Bila penyimpanan
penuh, aplikasi memberi peringatan; ekspor cadangan JSON dari menu
Pengaturan secara berkala, terutama sebelum membersihkan data browser
atau berganti perangkat.
