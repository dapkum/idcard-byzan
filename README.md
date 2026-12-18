# ID Card Byzan

Web app pembuat ID card Byzan (depan + belakang + mockup), dengan QR yang membuka halaman profil.

- `index.html` + `app.js`: pembuat kartu (hapus background otomatis, hitam-putih, auto-crop, mockup, simpan JPG)
- `profile.html`: halaman profil tujuan QR (`profile.html?u=<kode>`)
- `config.js`: alamat Supabase + kunci publik (anon). Data disimpan lewat fungsi database `idcard_save_profile` / `idcard_get_profile`
- `assets/`: desain master depan/belakang, `fonts/`: Montserrat

Hosting: GitHub Pages (Settings > Pages > Deploy from branch `main` / root).
