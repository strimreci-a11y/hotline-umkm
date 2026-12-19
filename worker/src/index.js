// Hotline UMKM — Cloudflare Worker version (free tier, no card).
// Routes: POST /voice (Twilio TwiML id-ID), GET / dashboard,
// POST /api/simulate, GET /api/orders, GET /api/menu, GET /health
// State: KV binding "ORDERS" if present, else in-memory (per isolate).
import menu from './menu.js';
import dashboardHtml from './dashboard.js';

const ANGKA = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11, selusin: 12, setengah: 0.5 };
const SELESAI = /\b(sudah|cukup|itu saja|itu aja|selesai|tidak ada lagi|nggak ada lagi|gak ada lagi)\b/;
const YA = /\b(ya|iya|betul|benar|oke|ok|setuju|lanjut)\b/;
const TIDAK = /\b(tidak|nggak|gak|batal|salah|ulang)\b/;

const normalisasi = t => String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const rupiah = n => 'Rp' + n.toLocaleString('id-ID');
const total = items => items.reduce((s, i) => s + i.harga * i.qty, 0);
const ringkasan = items => items.map(i => `${i.qty} ${i.satuan} ${i.nama}, ${rupiah(i.harga * i.qty)}`).join('; ');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parsePesanan(teks) {
  const t = ' ' + normalisasi(teks) + ' ';
  const hasil = [], terpakai = new Set();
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
  return { item: menu.items.find(i => i.id === items[0].id), tanyaStok: /\b(stok|ada|tersedia)\b/.test(t) };
}

// --- storage: KV if bound, else in-memory ---
const mem = { sessions: new Map(), orders: [] };
async function getSession(env, id) {
  if (env.ORDERS) { const v = await env.ORDERS.get('sess:' + id, 'json'); if (v) return v; }
  return mem.sessions.get(id) || { stage: 'order', cart: [] };
}
async function putSession(env, id, s) {
  mem.sessions.set(id, s);
  if (env.ORDERS) await env.ORDERS.put('sess:' + id, JSON.stringify(s), { expirationTtl: 3600 });
}
async function delSession(env, id) {
  mem.sessions.delete(id);
  if (env.ORDERS) await env.ORDERS.delete('sess:' + id);
}
async function listOrders(env) {
  if (env.ORDERS) return (await env.ORDERS.get('orders', 'json')) || [];
  return mem.orders;
}
async function simpanOrder(env, order) {
  const orders = await listOrders(env);
  orders.unshift(order);
  mem.orders = orders.slice(0, 100);
  if (env.ORDERS) await env.ORDERS.put('orders', JSON.stringify(mem.orders));
}

async function turn(env, session, teks) {
  const s = await getSession(env, session);
  const t = String(teks || '').trim();
  const simpan = async r => { await putSession(env, session, s); return r; };

  if (s.stage === 'confirm') {
    if (YA.test(t.toLowerCase()) && !TIDAK.test(t.toLowerCase())) {
      s.stage = 'name';
      return simpan({ reply: 'Baik, pesanan dicatat. Atas nama siapa pesanannya?', stage: s.stage });
    }
    s.stage = 'order'; s.cart = [];
    return simpan({ reply: 'Baik, kita ulangi. Mau pesan apa?', stage: s.stage });
  }
  if (s.stage === 'name') {
    const nama = t.replace(/^(nama saya|atas nama|saya)\s+/i, '').trim() || 'Pelanggan';
    const order = {
      id: 'ORD-' + Date.now().toString(36).toUpperCase(),
      nama, items: s.cart, total: total(s.cart),
      status: 'baru', waktu: new Date().toISOString(),
    };
    await simpanOrder(env, order);
    await delSession(env, session);
    return {
      reply: `Terima kasih, ${nama}. Pesanan ${order.id} senilai ${rupiah(order.total)} sudah masuk ke ${menu.toko}. Silakan ambil di toko, bayar saat ambil. Sampai jumpa!`,
      stage: 'done', done: true, order,
    };
  }
  const tanya = parsePertanyaan(t);
  const items = parsePesanan(t);
  if (tanya && !/\b(pesan|beli|mau|ambil)\b/i.test(t)) {
    const i = tanya.item;
    return simpan({
      reply: tanya.tanyaStok
        ? `${i.nama} stoknya masih ${i.stok} ${i.satuan}, harganya ${rupiah(i.harga)} per ${i.satuan}. Mau sekalian pesan?`
        : `Harga ${i.nama} ${rupiah(i.harga)} per ${i.satuan}, stok masih ${i.stok}. Mau pesan berapa?`,
      stage: s.stage,
    });
  }
  for (const it of items) {
    const ada = s.cart.find(c => c.id === it.id);
    if (ada) ada.qty += it.qty; else s.cart.push(it);
  }
  if (SELESAI.test(t.toLowerCase()) && s.cart.length) {
    s.stage = 'confirm';
    return simpan({ reply: `Pesanan Anda: ${ringkasan(s.cart)}. Totalnya ${rupiah(total(s.cart))}. Sudah betul?`, stage: s.stage });
  }
  if (items.length) {
    return simpan({
      reply: `Dicatat: ${ringkasan(items)}. Keranjang sementara ${rupiah(total(s.cart))}. Ada tambahan? Kalau sudah, bilang "sudah".`,
      stage: s.stage,
    });
  }
  return simpan({
    reply: s.cart.length
      ? 'Maaf, saya belum menangkap barangnya. Sebutkan barang dan jumlahnya, misalnya "dua botol minyak goreng". Atau bilang "sudah" untuk selesai.'
      : `Halo, selamat datang di ${menu.toko}. Mau pesan apa hari ini? Sebutkan barang dan jumlahnya, misalnya "satu karung beras dan dua botol minyak goreng".`,
    stage: s.stage,
  });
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

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (request.method === 'POST' && url.pathname === '/voice') {
        const form = await request.formData();
        const sid = form.get('CallSid') || 'local';
        const speech = form.get('SpeechResult') || '';
        const r = await turn(env, sid, speech);
        return new Response(twiml(r.reply, r.done), { headers: { 'Content-Type': 'text/xml' } });
      }
      if (request.method === 'POST' && url.pathname === '/api/simulate') {
        const { text, session } = await request.json().catch(() => ({}));
        const id = session || 'sim';
        const r = await turn(env, id, text || '');
        const s = await getSession(env, id);
        return json({ ...r, cart: r.done ? [] : s.cart });
      }
      if (url.pathname === '/api/orders') return json(await listOrders(env));
      if (url.pathname === '/api/menu') return json(menu);
      if (url.pathname === '/health') return json({ ok: true, toko: menu.toko, kv: !!env.ORDERS });
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(dashboardHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      return new Response('not found', { status: 404 });
    } catch (e) {
      return new Response(String(e.message), { status: 500 });
    }
  },
};
