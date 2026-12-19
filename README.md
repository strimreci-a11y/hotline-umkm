# Hotline UMKM — a phone number that takes orders for small Indonesian shops

**Twilio Voice AI Hackathon entry (work in progress).**

Indonesia has ~65 million micro/small businesses (UMKM). Many customers —
especially older ones — don't use apps or chatbots; they just call. But the
shop owner is busy serving people in person and misses calls, or scribbles
orders on paper and loses them.

**Hotline UMKM** turns one Twilio phone number into a friendly Indonesian
voice agent for a neighborhood grocery stall (*warung sembako*). A customer
calls and speaks naturally:

> "Saya mau dua botol minyak goreng dan satu karung beras."
> ("I'd like two bottles of cooking oil and one sack of rice.")

The agent understands Indonesian quantities and items, answers price/stock
questions, keeps a running cart, reads the total back for confirmation, asks
for the customer's name, and drops the order into a simple dashboard the
owner can open on any phone. No app install for the customer, no typing.

## What works today

- **Live demo:** https://hotline-umkm.beaded-tower.workers.dev (dashboard +
  simulator; the Twilio trial number's Voice webhook points at `/voice`).
  Dashboard test verified 19 Dec 2026: 2 bottles cooking oil + 1 sack rice
  = Rp103.000, order appears in the dashboard.

- Twilio Voice webhook (`POST /voice`) returning TwiML `<Gather input="speech"
  language="id-ID">` with menu hints for better recognition.
- Indonesian order parser: number words (*satu…sepuluh, selusin*), digits,
  item aliases (*telor→telur, elpiji→gas*), multi-item sentences.
- Price/stock Q&A, cart accumulation, spoken confirmation with total,
  name capture, order persistence (`data/orders.json`).
- Owner dashboard (`GET /`) with live orders, menu/stock, and a built-in
  chat simulator so judges can try the exact conversation logic without a
  phone call.
- Zero dependencies, Node ≥18. `npm test` runs a full simulated call.
- Cloudflare Worker version in `worker/` (free tier): same conversation
  logic, optional KV for persistent orders/sessions. See `worker/DEPLOY.md`.

## Run it

```bash
npm start          # http://localhost:3000  (dashboard + simulator)
npm test           # simulated end-to-end phone order
```

To connect a real Twilio number: point the number's Voice webhook to
`https://<your-host>/voice` (POST). No API keys are needed in this scaffold;
Twilio calls the webhook.

## Architecture & roadmap to submission

| Layer | Now (scaffold) | Submission target |
|---|---|---|
| Telephony | TwiML `<Gather>` speech (id-ID) | **ConversationRelay** WebSocket (id-ID supported) for natural turn-taking/barge-in, Gather as fallback |
| STT/TTS | Twilio built-in (Google) | ConversationRelay Google/ElevenLabs id-ID voice |
| Dialogue | Deterministic state machine + menu parser (fast, predictable, free) | Same core + LLM fallback for free-form requests, constrained to menu/tools |
| Data | JSON menu + orders file | Same, plus owner WhatsApp/SMS notification per order |
| Dashboard | Static page + JSON APIs | Hosted demo URL for judges |

Why deterministic-first: for order-taking, correctness (right items, right
total) beats chattiness, and it runs free on a Twilio trial. The LLM layer
only handles utterances the parser can't, and can never invent prices —
prices/stock always come from the menu data.

## Demo script

See `DEMO.md` for the <3-minute video script.

## Built by

Ariana (Indonesia) with Muse. Deadline: 26 Jan 2027.
