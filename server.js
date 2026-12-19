'use strict';
// Hotline UMKM — Twilio Voice AI hackathon scaffold.
// Zero dependencies. Run: node server.js  (PORT env, default 3000)
// Twilio webhook: POST /voice  (form-encoded, SpeechResult)
// Local demo:     GET  /            dashboard
//                 POST /api/simulate {text, session} -> {reply, stage, cart}
const http = require('http');
const fs = require('fs');
const path = require('path');
const { menu, parsePesanan, parsePertanyaan, SELESAI, YA, TIDAK, rupiah, total, ringkasan } = require('./lib');

const ORDERS_FILE = path.join(__dirname, 'data', 'orders.json');
let orders = [];
try { orders = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8')); } catch { orders = []; }
const sessions = new Map(); // CallSid/session -> {stage, cart, nama}

function simpanOrder(order) {
  orders.unshift(order);
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
}

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// One conversation turn. Returns {reply, stage, done}
function turn(session, teks) {
  const s = sessions.get(session) || { stage: 'order', cart: [] };
  sessions.set(session, s);
  const t = String(teks || '').trim();

  if (s.stage === 'confirm') {
    if (YA.test(t.toLowerCase()) && !TIDAK.test(t.toLowerCase())) {
      s.stage = 'name';
      return { reply: 'Baik, pesanan dicatat. Atas nama siapa pesanannya?', stage: s.stage };
    }
    s.stage = 'order'; s.cart = [];
    return { reply: 'Baik, kita ulangi. Mau pesan apa?', stage: s.stage };
  }
  if (s.stage === 'name') {
    s.nama = t.replace(/^(nama saya|atas nama|saya)\s+/i, '').trim() || 'Pelanggan';
    const order = {
      id: 'ORD-' + Date.now().toString(36).toUpperCase(),
      nama: s.nama, items: s.cart, total: total(s.cart),
      status: 'baru', waktu: new Date().toISOString(),
    };
    simpanOrder(order);
    sessions.delete(session);
    return {
      reply: `Terima kasih, ${s.nama}. Pesanan ${order.id} senilai ${rupiah(order.total)} sudah masuk ke ${menu.toko}. Silakan ambil di toko, bayar saat ambil. Sampai jumpa!`,
      stage: 'done', done: true, order,
    };
  }
  // stage: order
  const tanya = parsePertanyaan(t);
  const items = parsePesanan(t);
  if (tanya && !/\b(pesan|beli|mau|ambil)\b/i.test(t)) {
    const i = tanya.item;
    return {
      reply: tanya.tanyaStok
        ? `${i.nama} stoknya masih ${i.stok} ${i.satuan}, harganya ${rupiah(i.harga)} per ${i.satuan}. Mau sekalian pesan?`
        : `Harga ${i.nama} ${rupiah(i.harga)} per ${i.satuan}, stok masih ${i.stok}. Mau pesan berapa?`,
      stage: s.stage,
    };
  }
  for (const it of items) {
    const ada = s.cart.find(c => c.id === it.id);
    if (ada) ada.qty += it.qty; else s.cart.push(it);
  }
  if (SELESAI.test(t.toLowerCase()) && s.cart.length) {
    s.stage = 'confirm';
    return { reply: `Pesanan Anda: ${ringkasan(s.cart)}. Totalnya ${rupiah(total(s.cart))}. Sudah betul?`, stage: s.stage };
  }
  if (items.length) {
    return {
      reply: `Dicatat: ${ringkasan(items)}. Keranjang sementara ${rupiah(total(s.cart))}. Ada tambahan? Kalau sudah, bilang "sudah".`,
      stage: s.stage,
    };
  }
  if (s.cart.length && SELESAI.test(t.toLowerCase())) { /* handled above */ }
  return {
    reply: s.cart.length
      ? 'Maaf, saya belum menangkap barangnya. Sebutkan barang dan jumlahnya, misalnya "dua botol minyak goreng". Atau bilang "sudah" untuk selesai.'
      : `Halo, selamat datang di ${menu.toko}. Mau pesan apa hari ini? Sebutkan barang dan jumlahnya, misalnya "satu karung beras dan dua botol minyak goreng".`,
    stage: s.stage,
  };
}

function twiml(reply, done) {
  const hints = menu.items.flatMap(i => i.aliases).join(',');
  if (done) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="id-ID">${esc(reply)}</Say><Hangup/></Response>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="speech" language="id-ID" speechTimeout="auto" action="/voice" method="POST" hints="${esc(hints)}">` +
    `<Say language="id-ID">${esc(reply)}</Say></Gather>` +
    `<Say language="id-ID">Maaf, tidak terdengar. Silakan telepon lagi. Terima kasih.</Say></Response>`;
}

function body(req) {
  return new Promise(resolve => {
    let d = '';
    req.on('data', c => { d += c; });
    req.on('end', () => resolve(d));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'POST' && url.pathname === '/voice') {
      const params = new URLSearchParams(await body(req));
      const sid = params.get('CallSid') || 'local';
      const speech = params.get('SpeechResult') || '';
      const r = speech ? turn(sid, speech) : turn(sid, '');
      res.writeHead(200, { 'Content-Type': 'text/xml' });
      return res.end(twiml(r.reply, r.done));
    }
    if (req.method === 'POST' && url.pathname === '/api/simulate') {
      const { text, session } = JSON.parse(await body(req) || '{}');
      const r = turn(session || 'sim', text || '');
      const s = sessions.get(session || 'sim');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ...r, cart: s ? s.cart : [] }));
    }
    if (url.pathname === '/api/orders') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(orders));
    }
    if (url.pathname === '/api/menu') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(menu));
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
    }
    res.writeHead(404); res.end('not found');
  } catch (e) {
    res.writeHead(500); res.end(String(e.message));
  }
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  server.listen(port, () => console.log(`Hotline UMKM jalan di http://localhost:${port}`));
}
module.exports = { server, turn };
