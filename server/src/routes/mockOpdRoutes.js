const express = require('express');

const router = express.Router();

const SAMPLE_TICKETS = {
  'LP-2026-001': {
    kode: 'LP-2026-001',
    judul: 'Perbaikan Lampu Penerangan Jalan Umum (PJU) Jl. Kaliurang KM 9',
    status: 'Sedang Ditangani Tim Lapangan',
    instansi: 'Dinas Perhubungan Kabupaten Sleman',
  },
  'LP-2026-002': {
    kode: 'LP-2026-002',
    judul: 'Permohonan Perbaikan Jalan Berlubang Wilayah Kapanewon Mlati',
    status: 'Terverifikasi — Menunggu Jadwal Penambalan',
    instansi: 'Dinas Pekerjaan Umum, Perumahan dan Kawasan Permukiman (DPUPKP)',
  },
  'LP-2026-003': {
    kode: 'LP-2026-003',
    judul: 'Gangguan Akses WiFi Publik Kalurahan Tridadi',
    status: 'Selesai Ditindaklanjuti',
    instansi: 'Dinas Komunikasi dan Informatika (Diskominfo) Kab. Sleman',
  },
};

// 1. Simulasi API Cek Status Tiket Lapor Sleman (hanya LP-2026-001, 002, 003)
router.get('/lapor-status', (req, res) => {
  const rawKode = String(req.query.kode || '').trim().toUpperCase();
  const match = rawKode.match(/[A-Z]{2,5}-\d{2,4}(?:-\d{1,6})?/);
  const kode = match ? match[0] : rawKode;

  if (kode && Object.prototype.hasOwnProperty.call(SAMPLE_TICKETS, kode)) {
    return res.json(SAMPLE_TICKETS[kode]);
  }

  return res.status(404).json({
    found: false,
    kode: kode || '',
    status: 'tidak ditemukan',
    error: 'Nomor tiket tidak ditemukan.',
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
