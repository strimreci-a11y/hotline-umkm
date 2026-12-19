# Deploy Hotline UMKM to Cloudflare Workers (free tier, no card)

Status 19 Dec 2026: deployed and claimed to the owner's Cloudflare account.
Live at https://hotline-umkm.beaded-tower.workers.dev — `/health` returns ok,
dashboard simulator verified end to end (order total Rp103.000), and the
Twilio trial number's Voice webhook points to `/voice` (POST).

## Redeploy

```bash
cd worker
npx wrangler login        # once, in your own browser
npx wrangler deploy
curl https://hotline-umkm.<your-subdomain>.workers.dev/health
```

Optional KV so orders/sessions survive restarts (free tier is enough):
`npx wrangler kv namespace create ORDERS`, then uncomment the
`[[kv_namespaces]]` block in `wrangler.toml` and paste the id.

## Connect a Twilio number

In the Twilio console, open the number's Voice configuration and set
"A call comes in" to Webhook `https://<your-worker>/voice`, method POST.
No API keys are stored in this repo; Twilio calls the webhook.
