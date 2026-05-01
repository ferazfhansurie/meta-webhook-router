# meta-webhook-router

Tiny Vercel function that sits in front of Adletic's shared Meta WhatsApp Cloud API App.
Receives every webhook Meta sends and forwards it to the right downstream based on `phone_number_id`.

## Why

One Meta App → many WABAs (CnB, FHE, future clients). Each company runs its own bot. Meta lets you set exactly one webhook URL per App. This function is that URL — it routes per-tenant.

## Routing

Set in Vercel project env:

- `VERIFY_TOKEN` — handshake token (Meta uses this once at setup)
- `ROUTES` — JSON map: `{"1086040144597126":"https://aios-pang.jutateknologi.com/api/webhook/meta"}`
- `DEFAULT_ROUTE` — fallback for any phone_number_id not in `ROUTES`

To onboard a new client: add their `phone_number_id` → URL pair to `ROUTES`, redeploy.

## Add a route

```bash
vercel env pull .env.local
# edit .env.local, add the new pair to ROUTES
vercel env rm ROUTES production
vercel env add ROUTES production < <(jq -c . .env.local | grep ROUTES)
vercel --prod
```

## Notes

- Always returns 200 to Meta, even on downstream failure, to avoid retry storms.
- Forwards `X-Hub-Signature-256` so downstreams can still verify the body against the app secret.
- Forward timeout: 4.5s (under Meta's 5s window).
