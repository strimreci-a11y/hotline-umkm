'use strict';
// Local end-to-end test: simulated phone conversation + TwiML webhook shape.
const { server } = require('../server');
server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const say = async text => {
    const r = await fetch(base + '/api/simulate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, session: 'test' }),
    });
    const j = await r.json();
    console.log('🧑', text, '\n🤖', j.reply, '\n');
    return j;
  };
  let fail = 0;
  const cek = (nama, ok) => { console.log((ok ? 'PASS' : 'FAIL'), nama); if (!ok) fail++; };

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

  const tw = await (await fetch(base + '/voice', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ CallSid: 'CAtest', SpeechResult: 'mau satu kilo gula' }),
  })).text();
  cek('TwiML Gather id-ID', tw.includes('<Gather') && tw.includes('language="id-ID"') && tw.includes('Gula pasir'));

  const orders = await (await fetch(base + '/api/orders')).json();
  cek('dashboard API orders', orders.length >= 1 && orders[0].total === 120500);
  const home = await (await fetch(base + '/')).text();
  cek('dashboard HTML', home.includes('Dashboard Pesanan'));

  console.log(fail ? `\n${fail} FAIL` : '\nSEMUA PASS');
  server.close();
  process.exit(fail ? 1 : 0);
});
