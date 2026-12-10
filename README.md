# RuangNada

Demo musik dengan pemutar berurutan, unggah lagu, favorit, akun, komunitas, sampah, pengaturan wallpaper, dan kontrol admin demo.

## Menjalankan

Jalankan server statis di folder ini, misalnya:

```sh
python3 -m http.server 4173
```

Buka `http://localhost:4173`.

## Catatan prototype

Data akun, koleksi, dan daftar lagu disimpan di browser; file audio dan wallpaper disimpan di IndexedDB pada perangkat yang sama. Contoh lagu memakai URL audio demo eksternal. Admin demo tidak memakai kunci dan hanya mengubah data lokal browser.

Ini bukan layanan produksi: akun dan data tidak dibagikan antar-pengunjung, dan browser dapat menghapus data lokal. Jangan pakai kata sandi asli. Untuk penggunaan bersama, pindahkan autentikasi, unggahan, kontrol admin, dan penyimpanan media ke backend dengan validasi dan otorisasi server.
