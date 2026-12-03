// =====================================================================
//  KOŁOWROT – funkcja "powiadomienia" (Supabase Edge Function)
//  Wklej CAŁY ten plik w Supabase → Edge Functions → Deploy a new
//  function → Via Editor. Nazwa funkcji: powiadomienia
//  Nic tu nie trzeba zmieniać.
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';

const APP_NAME = 'Kołowrot';
// Nowe klucze „secret” (od 2025), a gdy ich brak – stary klucz service_role
function serverKey() {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    if (keys.default) return keys.default;
  } catch { /* brak nowych kluczy */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}
const db = createClient(
  Deno.env.get('SUPABASE_URL'),
  serverKey(),
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const cfg = await getConfig();

    if (body.action === 'public-key') return json({ publicKey: cfg.public_key });

    if (body.action === 'daily') {
      if (req.headers.get('x-cron-secret') !== cfg.cron_secret) return json({ error: 'forbidden' }, 403);
      return json(await daily(cfg));
    }

    // Akcje wywoływane przez zalogowanych domowników
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: userData } = await db.auth.getUser(token);
    const userId = userData?.user?.id;
    if (!userId) return json({ error: 'unauthorized' }, 401);
    const people = await loadPeople();
    const me = people.find((p) => p.id === userId);
    if (!me) return json({ error: 'not a member' }, 403);

    if (body.action === 'test') {
      const sent = await sendTo(cfg, [me.id], { title: APP_NAME, body: 'Powiadomienia działają 🎉', url: './#/dzis' });
      return json({ sent });
    }

    if (me.role !== 'adult') return json({ error: 'forbidden' }, 403);
    const otherAdults = people.filter((p) => p.role === 'adult' && p.id !== me.id).map((p) => p.id);

    if (body.action === 'message') {
      const { data: m } = await db.from('messages').select('*').eq('id', body.id).single();
      if (!m || m.author_id !== me.id) return json({ error: 'not found' }, 404);
      const icon = { chat: '💬', praise: '👍', behavior: '⚠️', handover: '🔄', important: '📌' }[m.kind] || '💬';
      const text = m.kind === 'handover' ? 'zostawił(a) notatkę z przekazania' : shorten(m.body, 140);
      const sent = await sendTo(cfg, otherAdults, {
        title: `${icon} ${me.name}`, body: text, url: './#/czat', tag: 'czat',
      });
      return json({ sent });
    }

    if (body.action === 'swap-request') {
      const { data: s } = await db.from('care_shifts').select('*').eq('id', body.id).single();
      if (!s || !s.swap_requested) return json({ error: 'not found' }, 404);
      const sent = await sendTo(cfg, otherAdults, {
        title: `🔁 ${me.name} prosi o zastępstwo`,
        body: `${dayLabel(s.day)}${timeRange(s)}${s.swap_note ? ' – ' + s.swap_note : ''}. Możesz przejąć?`,
        url: './#/dzis', tag: 'swap-' + s.id,
      });
      return json({ sent });
    }

    if (body.action === 'swap-taken') {
      const { data: s } = await db.from('care_shifts').select('*').eq('id', body.id).single();
      if (!s || s.caregiver_id !== me.id || !body.previous) return json({ error: 'not found' }, 404);
      const sent = await sendTo(cfg, [body.previous].filter((id) => otherAdults.includes(id)), {
        title: `✅ ${me.name} przejmuje dyżur`, body: `${dayLabel(s.day)}${timeRange(s)}`, url: './#/kalendarz',
      });
      return json({ sent });
    }

    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String(e?.message || e) }, 500);
  }
});

// ---------------------------------------------------------------------
// Codzienne przypomnienia (wywoływane przez harmonogram, ok. 18:00)
// ---------------------------------------------------------------------
async function daily(cfg) {
  const tomorrow = plDate(1);
  const dayAfter = plDate(2);
  const people = await loadPeople();
  const adults = people.filter((p) => p.role === 'adult');
  const children = people.filter((p) => p.role === 'child');
  const lines = new Map(people.map((p) => [p.id, []]));
  const add = (ids, line) => ids.forEach((id) => lines.get(id)?.push(line));
  const name = (id) => people.find((p) => p.id === id)?.name || '?';

  const { data: shifts } = await db.from('care_shifts').select('*').eq('day', tomorrow).order('start_time');
  for (const s of shifts || []) {
    if (s.caregiver_id) add([s.caregiver_id], `🧡 Jutro masz dyżur${timeRange(s)}`);
    add(children.map((c) => c.id), `🧡 Jutro opiekuje się Tobą: ${name(s.caregiver_id)}${timeRange(s)}`);
  }
  const uncovered = (shifts || []).filter((s) => !s.caregiver_id || s.swap_requested);
  if (uncovered.length) add(adults.map((a) => a.id), `❗ Jutro dyżur bez zastępstwa – sprawdź kalendarz`);

  const { data: tasks } = await db.from('tasks').select('*').eq('done', false).in('due_date', [tomorrow, dayAfter]);
  const everyone = people.map((p) => p.id);
  for (const t of tasks || []) {
    const when = t.due_date === tomorrow ? 'jutro' : 'pojutrze';
    if (t.kind === 'test') add(everyone, `📝 Sprawdzian ${when}: ${[t.subject, t.title].filter(Boolean).join(' – ')}`);
  }
  const hw = (tasks || []).filter((t) => t.kind !== 'test' && t.due_date === tomorrow);
  if (hw.length) {
    add(everyone, `📘 Na jutro do zrobienia: ${hw.map((t) => t.subject || t.title).join(', ')}`);
  }

  const { data: events } = await db.from('events').select('*').eq('day', tomorrow).order('start_time');
  for (const ev of events || []) {
    const line = `📅 Jutro${ev.start_time ? ' ' + ev.start_time.slice(0, 5) : ''}: ${ev.title}`;
    add(adults.map((a) => a.id), line);
    if (ev.for_child) add(children.map((c) => c.id), line);
  }

  let sent = 0;
  for (const [id, ls] of lines) {
    if (!ls.length) continue;
    sent += await sendTo(cfg, [id], {
      title: `${APP_NAME} – jutro (${dayLabel(tomorrow)})`, body: ls.join('\n'), url: './#/dzis', tag: 'daily',
    });
  }
  return { sent, tomorrow };
}

// ---------------------------------------------------------------------
// Pomocnicze
// ---------------------------------------------------------------------
async function loadPeople() {
  const { data } = await db.from('profiles').select('id, name, role');
  return data || [];
}

async function getConfig() {
  let { data: cfg } = await db.from('push_config').select('*').eq('id', 1).single();
  if (!cfg) throw new Error('Brak tabeli push_config – uruchom 01_baza.sql');
  if (!cfg.public_key) {
    const keys = await generateVapidKeys();
    await db.from('push_config').update({ public_key: keys.publicKey, private_jwk: keys.privateJwk })
      .eq('id', 1).is('public_key', null);
    ({ data: cfg } = await db.from('push_config').select('*').eq('id', 1).single());
  }
  return cfg;
}

async function sendTo(cfg, userIds, payload) {
  if (!userIds.length) return 0;
  const { data: subs } = await db.from('push_subscriptions').select('*').in('user_id', userIds);
  let ok = 0;
  for (const sub of subs || []) {
    try {
      const res = await sendWebPush(sub, JSON.stringify(payload), cfg);
      if (res.status === 404 || res.status === 410) {
        await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      } else if (res.ok) ok++;
      else console.warn('push failed', res.status, await res.text());
    } catch (e) {
      console.warn('push error', e);
    }
  }
  return ok;
}

function plDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd} ${d}.${String(m).padStart(2, '0')}`;
}
function timeRange(s) {
  if (!s.start_time) return '';
  return ` ${s.start_time.slice(0, 5)}${s.end_time ? '–' + s.end_time.slice(0, 5) : ''}`;
}
function shorten(text, n) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  return text.length > n ? text.slice(0, n - 1) + '…' : text;
}

// --- WEB PUSH START (szyfrowanie wg RFC 8291 / VAPID RFC 8292) ---
const enc = new TextEncoder();
function b64u(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

async function generateVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKey, privateJwk };
}

async function vapidAuthHeader(endpoint, cfg) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({
    aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:powiadomienia@example.com',
  })));
  const jwk = { ...cfg.private_jwk };
  delete jwk.key_ops;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${cfg.public_key}`;
}

async function encryptPayload(sub, payloadText) {
  const uaPublic = unb64u(sub.p256dh);
  const authSecret = unb64u(sub.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));

  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const plaintext = concat(enc.encode(payloadText), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext));

  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

async function sendWebPush(sub, payloadText, cfg) {
  const body = await encryptPayload(sub, payloadText);
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthHeader(sub.endpoint, cfg),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body,
  });
}
// --- WEB PUSH END ---
