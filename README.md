# GB27 – Game Bola

Game sepak bola 3D ringan untuk HP Android (mode miring/landscape). Bisa dimainkan offline, tanpa login.

## Fitur
- **Kick Off**: main langsung, pilih klub kedua tim, atau tonton AI vs AI.
- **5 tingkat kesulitan**: Easy, Regular, Profesional, Top Player, Expert.
- **Karier Pemain**: buat pemain sendiri (negara, nama, posisi, kaki dominan, tinggi, berat, rambut, wajah, jenggot, sepatu, selebrasi). Mulai dari usia 17 di klub terkecil liga pilihan. Ada latihan, status inti atau cadangan, jeda pertengahan musim, dan tawaran klub sesuai performa. Kamu juga boleh bertahan.
- **Kota open world** (khusus Karier Pemain): jalan kaki atau naik mobil ke warung, resto, gym, barbershop, toko fashion & sepatu, dealer mobil, bioskop, apartemen, lapangan latihan, dan stadion.
- **Karier Manajer**: susunan pemain & formasi, latihan, transfer beli/jual, keuangan, dewan direksi.
- **Karier Pelatih**: mulai dari klub terkecil, raih tawaran dari klub lebih besar, bisa dipecat.
- **Kamera POV pemain** (Karier Pemain): lihat laga dari mata pemainmu. Joystick mengikuti arah pandang, ada panah penunjuk bola saat bola di luar layar. Kamera bisa diganti (POV / Siaran / Dekat) kapan saja.
- **POV Pelatih – Pinggir Lapangan** (Karier Pelatih & Manajer): berdiri di area teknik, mondar-mandir pakai joystick, geser layar untuk menoleh, zoom, ikuti bola otomatis, percepat ×2/×4. Gestur tangan SERANG, BERTAHAN, TEKAN, TENANG, MELEBAR, SEMANGAT mengubah cara main tim. Bisa ganti pemain (maks. 5) dan ganti formasi, mentalitas, pressing, lebar serangan, dan tempo di tengah laga.
- **Grafik**: pemain dengan wajah (mata, alis, hidung, telinga, bibir), kerah, nomor punggung, cahaya tepi. Stadion bertribun dua tingkat dengan atap, lampu sorot, papan LED berjalan, pita nama klub, bangku cadangan berisi pemain, pelatih kedua tim, wasit dan dua hakim garis, bendera sudut, dan bayangan empat arah saat laga malam.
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
