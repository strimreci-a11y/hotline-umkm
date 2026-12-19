// Local test of the Worker handler without wrangler: node test/worker-test.mjs
// Menu JSON import needs --experimental-json-modules on older Node; Node >=22 handles it.
import worker from '../src/index.js';

const kvData = new Map();
const env = {
  ORDERS: {
    async get(k, type) { const v = kvData.get(k); return v == null ? null : (type === 'json' ? JSON.parse(v) : v); },
    async put(k, v) { kvData.set(k, v); },
    async delete(k) { kvData.delete(k); },
  },
};
const call = (path, opts = {}) => worker.fetch(new Request('http://localhost' + path, opts), env);
const say = async text => {
  const r = await call('/api/simulate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, session: 'test' }),
  });
  const j = await r.json();
  console.log('🧑', text, '\n🤖', j.reply, '\n');
  return j;
};
let fail = 0;
const cek = (nama, ok) => { console.log(ok ? 'PASS' : 'FAIL', nama); if (!ok) fail++; };

await say('');
let r = await say('harga minyak goreng berapa');
cek('tanya harga', /17\.500/.test(r.reply));
r = await say('saya mau dua botol minyak goreng dan satu karung beras');
cek('catat 2 item', r.cart.length === 2);
r = await say('tambah mie instan 5 bungkus');
cek('tambah item', r.cart.length === 3);
r = await say('sudah, itu saja');
cek('konfirmasi total 120.500', /120\.500/.test(r.reply) && r.stage === 'confirm');
r = await say('iya betul');
cek('minta nama', r.stage === 'name');
r = await say('nama saya Budi');
cek('order tersimpan', r.done && r.order.total === 120500 && r.order.nama === 'Budi');

const tw = await (await call('/voice', {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ CallSid: 'CAtest', SpeechResult: 'mau satu kilo gula' }),
})).text();
cek('TwiML Gather id-ID', tw.includes('<Gather') && tw.includes('language="id-ID"') && tw.includes('Gula pasir'));

const orders = await (await call('/api/orders')).json();
cek('API orders dari KV', orders.length >= 1 && orders[0].total === 120500);
const home = await (await call('/')).text();
cek('dashboard HTML', home.includes('Dashboard Pesanan'));
const health = await (await call('/health')).json();
cek('health + KV', health.ok && health.kv === true);

console.log(fail ? `\n${fail} FAIL` : '\nSEMUA PASS');
process.exit(fail ? 1 : 0);
