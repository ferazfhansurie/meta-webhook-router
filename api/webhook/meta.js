/**
 * Meta WhatsApp Cloud API webhook router.
 *
 * Single entrypoint for Adletic's shared Meta App. Routes events to the
 * right downstream based on phone_number_id.
 *
 * Routes are loaded from the ROUTES env var (JSON map of phone_number_id → URL).
 * DEFAULT_ROUTE catches everything not in the map.
 *
 * Env vars (set in Vercel project settings):
 *   VERIFY_TOKEN   — handshake token Meta uses on initial GET
 *   ROUTES         — JSON, e.g. {"1086040144597126":"https://aios-pang.jutateknologi.com/api/webhook/meta"}
 *   DEFAULT_ROUTE  — fallback URL (e.g. https://bisnesgpt.jutateknologi.com/api/webhook/meta)
 */

const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'meta-router-verify';

let ROUTES = {};
try { ROUTES = JSON.parse(process.env.ROUTES || '{}'); } catch (_) { ROUTES = {}; }

const DEFAULT_ROUTE = process.env.DEFAULT_ROUTE || '';

function pickPhoneNumberId(body) {
  try {
    for (const entry of body?.entry || []) {
      for (const change of entry?.changes || []) {
        const id = change?.value?.metadata?.phone_number_id;
        if (id) return id;
      }
    }
  } catch (_) {}
  return null;
}

export default async function handler(req, res) {
  // ── GET: Meta verification handshake ─────────────────────────────────────
  if (req.method === 'GET') {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
      console.log('[router] Verify handshake OK');
      return res.status(200).send(challenge);
    }
    console.warn(`[router] Verify failed — mode=${mode} token=${token ? 'set' : 'missing'}`);
    return res.status(403).end();
  }

  // ── POST: forward webhook ────────────────────────────────────────────────
  if (req.method !== 'POST') {
    return res.status(405).end();
  }

  const phoneNumberId = pickPhoneNumberId(req.body);
  const target = (phoneNumberId && ROUTES[phoneNumberId]) || DEFAULT_ROUTE;

  if (!target) {
    console.warn(`[router] No route for phone_number_id=${phoneNumberId} and no DEFAULT_ROUTE`);
    return res.status(200).end();
  }

  // Preserve signature so the downstream can still verify against the app secret.
  const sig = req.headers['x-hub-signature-256'];
  const sig1 = req.headers['x-hub-signature'];

  try {
    const r = await fetch(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sig ? { 'X-Hub-Signature-256': sig } : {}),
        ...(sig1 ? { 'X-Hub-Signature': sig1 } : {}),
      },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(4500),
    });
    console.log(`[router] phone_number_id=${phoneNumberId} → ${target} → ${r.status}`);
  } catch (e) {
    console.error(`[router] Forward to ${target} failed:`, e.message);
  }

  // Always 200 to Meta — even if downstream is unreachable — so Meta doesn't retry-storm us.
  return res.status(200).end();
}
