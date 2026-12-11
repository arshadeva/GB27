# GB27 – Game Bola

Game sepak bola 3D ringan untuk HP Android (mode miring/landscape). Bisa dimainkan offline, tanpa login.

## Fitur
- **Kick Off**: main langsung, pilih klub kedua tim, atau tonton AI vs AI.
- **5 tingkat kesulitan**: Easy, Regular, Profesional, Top Player, Expert.
- **Karier Pemain**: buat pemain sendiri (negara, nama, posisi, kaki dominan, tinggi, berat, rambut, wajah, jenggot, sepatu, selebrasi). Mulai dari usia 17 di klub terkecil liga pilihan. Ada latihan, status inti atau cadangan, jeda pertengahan musim, dan tawaran klub sesuai performa. Kamu juga boleh bertahan.
- **Kota open world** (khusus Karier Pemain): jalan kaki atau naik mobil ke warung, resto, gym, barbershop, toko fashion & sepatu, dealer mobil, bioskop, apartemen, lapangan latihan, dan stadion.
- **Karier Manajer**: susunan pemain & formasi, latihan, transfer beli/jual, keuangan, dewan direksi.
- **Karier Pelatih**: mulai dari klub terkecil, raih tawaran dari klub lebih besar, bisa dipecat.
- **7 liga, 126 klub** (Inggris, Italia, Jerman, Spanyol, Indonesia, Denmark, Turki). Nama klub dan pemain diplesetkan, logo buatan sendiri.
- **Berita**, klasemen, top skor, jadwal.
- **3 slot simpanan**: simpan, muat, hapus, data baru.

## Unduh APK
Setiap push otomatis membangun APK lewat GitHub Actions. Unduh file `GB27-v1.0.x.apk` di halaman **Releases**.
Saat memasang di HP, izinkan "instal dari sumber tidak dikenal".

## Struktur
- `web/`: kode game (Three.js), dibundel dengan esbuild ke `android/app/src/main/assets/www/`.
- `android/`: pembungkus WebView Android (Java, tanpa library tambahan).
- `.github/workflows/build-apk.yml`: build APK & rilis otomatis.

## Build manual
```bash
cd web && npm ci && npm run build
cd ../android && gradle assembleRelease
```
