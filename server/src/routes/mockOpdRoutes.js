const express = require('express');

const router = express.Router();

const SAMPLE_TICKETS = {
  'LP-2026-001': {
    kode: 'LP-2026-001',
    judul: 'Perbaikan Lampu Penerangan Jalan Umum (PJU) Jl. Kaliurang KM 9',
    opd: 'Dinas Perhubungan Kabupaten Sleman',
    status: 'Sedang Ditangani Tim Lapangan',
    updated_at: 'Hari ini, 10:15 WIB',
    catatan: 'Teknisi PJU sudah menerima surat tugas dan dijadwalkan perbaikan sore ini.',
  },
  'LP-2026-002': {
    kode: 'LP-2026-002',
    judul: 'Permohonan Perbaikan Jalan Berlubang Wilayah Kapanewon Mlati',
    opd: 'Dinas Pekerjaan Umum, Perumahan dan Kawasan Permukiman (DPUPKP)',
    status: 'Terverifikasi — Menunggu Jadwal Penambalan',
    updated_at: 'Kemarin, 14:40 WIB',
    catatan: 'Lokasi telah disurvei dan masuk daftar pemeliharaan rutin minggu ini.',
  },
  'LP-2026-003': {
    kode: 'LP-2026-003',
    judul: 'Gangguan Akses WiFi Publik Kalurahan Tridadi',
    opd: 'Dinas Komunikasi dan Informatika (Diskominfo) Kab. Sleman',
    status: 'Selesai Ditindaklanjuti',
    updated_at: '2 hari lalu, 11:20 WIB',
    catatan: 'Perangkat access point telah di-restart dan jaringan kembali normal.',
  },
};

// 1. Simulasi API Cek Status Tiket Lapor Sleman
router.get('/lapor-status', (req, res) => {
  const rawKode = String(req.query.kode || '').trim().toUpperCase();
  const match = rawKode.match(/LP-\d{4}-\d{3}/);
  const kode = match ? match[0] : rawKode;

  if (kode && SAMPLE_TICKETS[kode]) {
    return res.json(SAMPLE_TICKETS[kode]);
  }

  if (kode && /^LP-/.test(kode)) {
    return res.json({
      kode,
      judul: 'Laporan Pengaduan Masyarakat Kabupaten Sleman',
      opd: 'Diskominfo Kabupaten Sleman (Koordinator Lapor Sleman)',
      status: 'Dalam Antrean Verifikasi Admin',
      updated_at: 'Baru saja',
      catatan: 'Laporan telah diterima sistem dan akan diteruskan ke OPD terkait maksimal 1x24 jam kerja.',
    });
  }

  return res.json({
    kode: 'Contoh: LP-2026-001 / LP-2026-002 / LP-2026-003',
    judul: 'Silakan sertakan nomor tiket laporan Anda',
    opd: 'Portal Lapor Sleman (lapor.slemankab.go.id)',
    status: 'Menunggu Nomor Tiket',
    updated_at: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
    catatan: 'Coba ketik: "Cek status laporan LP-2026-001" untuk melihat contoh pelacakan langsung.',
  });
});

// 2. Simulasi API Antrean Live Dukcapil Sleman
router.get('/antrean-dukcapil', (req, res) => {
  const today = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return res.json({
    tanggal: today,
    loket_ktp: 'A-042',
    estimasi_ktp: '± 15 menit',
    loket_kk: 'B-028',
    estimasi_kk: '± 10 menit',
    loket_akta: 'C-019 (Lancar)',
    status_layanan: 'Buka — Pelayanan Normal (Gratis Tanpa Pungutan)',
  });
});

// 3. Simulasi API Kondisi & Cuaca Destinasi Wisata Sleman
router.get('/cuaca-wisata', (req, res) => {
  return res.json({
    updated_at: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
    kaliurang: 'Sejuk 22°C, Cerah Berawan — Lava Tour Merapi buka normal',
    prambanan: 'Cerah 29°C — Kunjungan normal, buka hingga 17.00 WIB',
    breksi: 'Cerah Berawan — Ramai lancar menjelang sore/sunset',
    rekomendasi: 'Waktu terbaik berkunjung ke Kaliurang pagi hari dan Tebing Breksi pukul 16.00–18.30 WIB.',
  });
});

module.exports = router;
