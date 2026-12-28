# SIDA — Sleman Intelligent Digital Assistant

Platform manajemen **AI Chatbot Multi-Agent Self-Hosted** berbasis *Retrieval-Augmented Generation (RAG)* untuk layanan informasi publik **Dinas Komunikasi dan Informatika (Diskominfo) Kabupaten Sleman**.

Dikembangkan sebagai proyek luaran magang berdasarkan kajian komparatif 5 kriteria utama:
1. **Self-Hosted** — berjalan penuh di server lokal menggunakan SQLite bawaan Node.js (`node:sqlite`), mendukung mode offline *Langsung dari Dokumen* serta *Ollama Lokal*, sekaligus opsi kombinasi gratis *Google Gemini* dan *Groq AI* dengan deteksi model aktif secara otomatis.
2. **Agentic Workflow** — dilengkapi **AI Router** lintas OPD (Super Agent → Specialized Agent), **API Data Live** (*API Connector* GET/POST dengan impor `cURL` & pengujian langsung), kontrol gaya bahasa (*System Prompt*), **Mode Fleksibel / Mode Ketat**, sitasi sumber, serta mekanisme *fallback* & eskalasi kontak resmi OPD.
3. **Multi-Agent & Knowledge Isolation** — satu dashboard dapat mengelola banyak chatbot OPD secara terpisah (*Portal Pemkab Sleman*, *Dukcapil Sleman*, *Pariwisata Sleman*, dll.) dengan isolasi dokumen ketat per `agent_id`, termasuk fitur **Duplikat Chatbot** untuk mempercepat pembuatan chatbot OPD baru.
4. **Embeddable** — dapat dipasang ke berbagai website Pemkab/OPD Sleman melalui 1 baris `<script>` floating widget (berbasis Shadow DOM, mendukung riwayat sementara per sesi & tombol mulai chat baru), `<iframe>`, maupun REST API publik dengan *Domain Whitelist* dan *Rate Limiting*.
5. **Production Ready** — dilengkapi autentikasi admin (termasuk **Ganti Kata Sandi Admin**), **Studio Setup 5 Langkah** (*Dasar*, *Pengetahuan*, *Pengaturan AI*, *Tampilan & Embed*, *Uji Coba Interaktif + Inspektor Jawaban*), **Percakapan & Evaluasi AI** dengan **Ekspor CSV**, serta **Pertanyaan Belum Terjawab** yang dapat diubah menjadi FAQ resmi dalam 1 klik.

---

## Cara Menjalankan di Lokal

1. **Instalasi dependensi (jika belum):**
   ```powershell
   npm run install:all
   ```

2. **Build frontend & jalankan server terpadu (Port 3001):**
   ```powershell
   npm run build
   npm start
   ```
   Atau jalankan mode pengembangan (Backend `3001` + Vite Frontend `5173`):
   ```powershell
   npm run dev
   ```

3. **Buka di browser:**
   - Dashboard Admin SIDA: `http://localhost:3001` (atau `http://localhost:5173` saat `npm run dev`)
   - Akun Demo Admin: `admin@slemankab.go.id` / `admin123` *(kata sandi dapat diganti dari menu profil kiri bawah)*
   - Simulasi Website OPD dengan Embed Widget Asli: `http://localhost:3001/demo-portal/portal-sleman`

---

## Cara Embed Chatbot SIDA ke Website OPD / Kominfo

Tempelkan 1 baris kode berikut sebelum tag penutup `</body>` pada halaman website OPD:

```html
<script src="http://localhost:3001/widget.js" data-agent="portal-sleman"></script>
```

Ganti `data-agent` dengan **ID Embed (slug)** chatbot OPD lain (misalnya `dukcapil-sleman` atau `pariwisata-sleman`).

---

## Variabel Lingkungan Opsional

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `PORT` | `3001` | Port server utama SIDA |
| `JWT_SECRET` | *(default lokal)* | Kunci penandatanganan token sesi admin |
| `SIDA_DB_PATH` | `server/data/sida.db` | Lokasi file database SQLite |
| `SIDA_PUBLIC_RATE_LIMIT` | `20` | Batas maksimal pesan per menit per pengunjung di widget publik |
