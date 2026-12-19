'use strict';
const menu = require('./data/menu.json');

const ANGKA = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11, selusin: 12, setengah: 0.5 };

function normalisasi(teks) {
  return String(teks || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Cari item menu yang disebut + jumlahnya ("dua botol minyak", "beras 2", "mie 5 bungkus")
function parsePesanan(teks) {
  const t = ' ' + normalisasi(teks) + ' ';
  const hasil = [];
  const terpakai = new Set();
  const items = [...menu.items].sort((a, b) =>
    Math.max(...b.aliases.map(x => x.length)) - Math.max(...a.aliases.map(x => x.length)));
  for (const item of items) {
    for (const alias of item.aliases) {
      const idx = t.indexOf(' ' + alias + ' ');
      if (idx === -1 || terpakai.has(item.id)) continue;
      const sebelum = t.slice(Math.max(0, idx - 30), idx).trim().split(' ');
      const sesudah = t.slice(idx + alias.length + 1, idx + alias.length + 25).trim().split(' ');
      let qty = null;
      for (const kata of [...sebelum.slice(-3).reverse(), ...sesudah.slice(0, 3)]) {
        if (/^\d+$/.test(kata)) { qty = parseInt(kata, 10); break; }
        if (ANGKA[kata] != null) { qty = ANGKA[kata]; break; }
      }
      hasil.push({ id: item.id, nama: item.nama, satuan: item.satuan, harga: item.harga, qty: qty || 1 });
      terpakai.add(item.id);
      break;
    }
  }
  return hasil;
}

function parsePertanyaan(teks) {
  const t = normalisasi(teks);
  if (!/\b(harga|stok|ada|berapa|tersedia)\b/.test(t)) return null;
  const items = parsePesanan(teks);
  if (!items.length) return null;
  const item = menu.items.find(i => i.id === items[0].id);
  return { item, tanyaStok: /\b(stok|ada|tersedia)\b/.test(t) };
}

const SELESAI = /\b(sudah|cukup|itu saja|itu aja|selesai|tidak ada lagi|nggak ada lagi|gak ada lagi)\b/;
const YA = /\b(ya|iya|betul|benar|oke|ok|setuju|lanjut)\b/;
const TIDAK = /\b(tidak|nggak|gak|batal|salah|ulang)\b/;

function rupiah(n) { return 'Rp' + n.toLocaleString('id-ID'); }
function total(items) { return items.reduce((s, i) => s + i.harga * i.qty, 0); }
function ringkasan(items) {
  return items.map(i => `${i.qty} ${i.satuan} ${i.nama}, ${rupiah(i.harga * i.qty)}`).join('; ');
}

module.exports = { menu, parsePesanan, parsePertanyaan, SELESAI, YA, TIDAK, rupiah, total, ringkasan, normalisasi };
