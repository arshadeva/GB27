# DokuLite

Aplikasi Android ringan untuk **membuka dan membaca** dokumen tanpa internet.

| Jenis | Format |
| --- | --- |
| PDF | `.pdf` (termasuk yang pakai kata sandi) |
| Word | `.docx`, `.doc` (Word 97–2003), `.rtf`, `.odt` |
| Excel | `.xlsx`, `.xlsm`, `.xls`, `.xlsb`, `.ods`, `.csv`, `.tsv` |
| PowerPoint | `.pptx`, `.ppt` (97–2003), `.odp` |
| E-book | `.epub` |
| Teks | `.txt`, `.md`, `.json`, `.xml`, `.log`, kode sumber |
| Web/surat | `.html`, `.mht`, `.eml`, `.msg` |
| Gambar | `.jpg`, `.png`, `.gif`, `.webp`, `.bmp`, `.svg`, `.tif` |
| Arsip | `.zip` (isi bisa langsung dibuka) |

Fitur: pilih file, "Buka dengan" dari WhatsApp/Telegram/pengelola file, daftar file terbaru,
pemindaian semua dokumen di HP, cari teks, zoom/cubit, mode malam, daftar isi, bagikan.

## Struktur

- `web/`: pembaca dokumen (JavaScript, dibundel dengan esbuild), berjalan di WebView.
- `android/`: pembungkus Android (Java, tanpa AndroidX) yang memuat `web/dist` dari aset APK.
- `.github/workflows/build-docviewer.yml`: build APK otomatis dan rilis `doc-v1.0.N`.

## Build lokal

```sh
cd web && npm ci && npm run build     # juga menyalin hasil ke android/app/src/main/assets/www
cd ../android && gradle assembleRelease
```

Kunci penandatangan (`android/app/dokulite.keystore`, kata sandi `android`) sengaja disimpan di repo
supaya setiap versi baru bisa dipasang menimpa versi lama. Ganti kunci ini sebelum rilis ke Play Store.

## Batasan

Tampilan dibuat semirip mungkin dengan aslinya, tetapi tidak identik 100% dengan Microsoft Office:
file Office yang dikunci kata sandi, gambar vektor EMF/WMF tanpa versi bitmap, grafik/gambar di
lembar Excel, tata letak yang sangat rumit, gambar HEIC, dan TIFF terkompresi JPEG belum didukung.
