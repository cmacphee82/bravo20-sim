// Bravo Simulator access gate. Runs on Vercel before any file is served (the simulator itself is a static app,
// so a check inside the page could be bypassed by downloading its files directly).
// A visitor needs: (1) the shared HRX sign-in (cookie set by hub.hrxops.com, shared across hrxops.com), and
// (2) the Bravo Simulator tool switched on for them in the HRX Hub. Both are checked against the HRX database.
import { next } from '@vercel/functions';

const SUPABASE_URL = 'https://lzyvzvongurgxcrgjoba.supabase.co';
// Publishable key: it only identifies the project and is safe to keep in code.
const SUPABASE_KEY = 'sb_publishable_DJH-ClD-5P78ghroMWCZKg_94XhR8Bo';
const COOKIE = 'sb-lzyvzvongurgxcrgjoba-auth-token';
const TOOL = 'bravo-simulator';
const HUB_LOGIN = 'https://hub.hrxops.com/login';
const HUB_HOME = 'https://hub.hrxops.com/';

export const config = { matcher: ['/((?!favicon\\.ico$).*)'] };

const decisions = new Map(); // token -> { ok, until } short memory so each file does not repeat the check
const REMEMBER_MS = 60_000;

function b64urlDecode(s) {
  const b = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(b);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function readSession(cookieHeader) {
  if (!cookieHeader) return null;
  const jar = {};
  for (const part of cookieHeader.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch { /* keep raw */ }
    jar[k] = v;
  }
  let raw = jar[COOKIE];
  if (raw == null) {
    const parts = [];
    for (let i = 0; jar[`${COOKIE}.${i}`] != null; i++) parts.push(jar[`${COOKIE}.${i}`]);
    if (parts.length) raw = parts.join('');
  }
  if (raw == null) return null;
  try {
    const json = raw.startsWith('base64-') ? b64urlDecode(raw.slice(7)) : raw;
    const s = JSON.parse(json);
    if (!s || typeof s.access_token !== 'string') return null;
    return { token: s.access_token, expiresAt: Number(s.expires_at) || 0 };
  } catch { return null; }
}

async function check(token) {
  const hit = decisions.get(token);
  if (hit && hit.until > Date.now()) return hit.ok;
  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` };
  let ok = 'invalid';
  try {
    const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers });
    if (u.ok) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/hub_i_have_tool`, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tool: TOOL }),
      });
      ok = r.ok && (await r.json()) === true ? 'ok' : 'noaccess';
    }
  } catch { return 'error'; } // do not remember a failed check
  decisions.set(token, { ok, until: Date.now() + REMEMBER_MS });
  if (decisions.size > 500) decisions.clear();
  return ok;
}

const isPage = (req) => req.headers.get('sec-fetch-dest') === 'document' || (req.headers.get('accept') || '').includes('text/html');

function signIn(req) {
  if (!isPage(req)) return new Response('Sign in required', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  return new Response(null, { status: 302, headers: { Location: `${HUB_LOGIN}?next=${encodeURIComponent(req.url)}`, 'Cache-Control': 'no-store' } });
}

const noAccessPage = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No access</title>
<body style="font-family:system-ui,sans-serif;background:#F7F9FA;color:#3C4652;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0">
<div style="background:#fff;border-radius:12px;padding:40px;max-width:380px;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.1)">
<h1 style="color:#0079c1;font-size:20px;margin:0 0 8px">No access to Bravo Simulator</h1>
<p style="font-size:14px;margin:0 0 20px">Your login works, but Bravo Simulator is not turned on for your account. Ask Corey to add you.</p>
<a href="${HUB_HOME}" style="color:#0079c1;font-weight:600">Back to the HRX hub</a></div></body>`;

export default async function middleware(req) {
  const s = readSession(req.headers.get('cookie'));
  if (!s || (s.expiresAt && s.expiresAt * 1000 < Date.now() + 5000)) return signIn(req); // expired: the hub refreshes it
  const result = await check(s.token);
  if (result === 'ok') return next();
  if (result === 'noaccess') {
    return new Response(isPage(req) ? noAccessPage : 'No access', { status: 403, headers: { 'Content-Type': isPage(req) ? 'text/html; charset=utf-8' : 'text/plain', 'Cache-Control': 'no-store' } });
  }
  if (result === 'error') return new Response('Could not check access. Try again.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return signIn(req);
}
