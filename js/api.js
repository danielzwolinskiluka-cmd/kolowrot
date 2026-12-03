// Warstwa danych: Supabase (prawdziwe dane) albo tryb pokazowy (localStorage).
import { CONFIG } from '../config.js';
import { today, addDays, weekday } from './ui.js';

// Tryb pokazowy: gdy brak konfiguracji albo adres zawiera ?demo (do testów – dane tylko w tej przeglądarce)
export const DEMO = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY || new URLSearchParams(location.search).has('demo');
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';

export async function createApi() {
  return DEMO ? demoApi() : supabaseApi();
}

function filterQuery(q, where = {}) {
  for (const [col, val] of where.eq || []) q = q.eq(col, val);
  if (where.gte) q = q.gte(...where.gte);
  if (where.lte) q = q.lte(...where.lte);
  if (where.notNull) q = q.not(where.notNull, 'is', null);
  return q;
}
function matches(row, where = {}) {
  return (where.eq || []).every(([col, val]) => row[col] === val)
    && (!where.gte || row[where.gte[0]] >= where.gte[1])
    && (!where.lte || row[where.lte[0]] <= where.lte[1])
    && (!where.notNull || row[where.notNull] != null);
}

// =====================================================================
//  Supabase
// =====================================================================
async function supabaseApi() {
  const { createClient } = await import(SUPABASE_JS);
  const sb = createClient(CONFIG.SUPABASE_URL.replace(/\/+$/, ''), CONFIG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kolowrot-auth' },
  });
  const ok = ({ data, error }) => {
    if (error) throw error;
    return data;
  };
  let userId = null;
  let userEmail = '';

  const api = {
    demo: false,
    email: () => userEmail,
    async session() {
      const { data } = await sb.auth.getSession();
      userId = data.session?.user?.id || null;
      userEmail = data.session?.user?.email || '';
      return userId;
    },
    async signIn(email, password) {
      const data = ok(await sb.auth.signInWithPassword({ email, password }));
      userId = data.user.id;
      userEmail = data.user.email || email;
    },
    async signUp(email, password) {
      const data = ok(await sb.auth.signUp({ email, password }));
      if (!data.session) {
        throw new Error('Email not confirmed');
      }
      userId = data.user.id;
      userEmail = data.user.email || email;
    },
    async signOut() {
      await sb.auth.signOut();
      userId = null;
    },
    async changePassword(password) {
      ok(await sb.auth.updateUser({ password }));
    },
    async myProfile() {
      const rows = ok(await sb.from('profiles').select('*').eq('id', userId));
      return rows[0] || null;
    },
    async join(code, name) {
      return ok(await sb.rpc('join_family', { p_code: code, p_name: name }));
    },
    async updateProfile(patch) {
      ok(await sb.from('profiles').update(patch).eq('id', userId));
    },
    async list(table, o = {}) {
      let q = sb.from(table).select('*');
      if (o.eq) q = q.eq(...o.eq);
      if (o.gte) q = q.gte(...o.gte);
      if (o.lte) q = q.lte(...o.lte);
      if (o.order) q = q.order(o.order, { ascending: !o.desc, nullsFirst: true });
      if (o.order2) q = q.order(o.order2, { ascending: true, nullsFirst: true });
      if (o.limit) q = q.limit(o.limit);
      return ok(await q);
    },
    async insert(table, rows) {
      return ok(await sb.from(table).insert(rows).select());
    },
    async update(table, id, patch) {
      const rows = ok(await sb.from(table).update(patch).eq(table === 'push_subscriptions' ? 'endpoint' : 'id', id).select());
      if (!rows.length) throw new Error('permission denied');
      return rows[0];
    },
    async remove(table, id) {
      ok(await sb.from(table).delete().eq('id', id));
    },
    /** where = { eq: [[kolumna, wartość], …], gte: [kolumna, wartość], lte: […], notNull: 'kolumna' } */
    async updateWhere(table, where, patch) {
      return ok(await filterQuery(sb.from(table).update(patch), where).select());
    },
    async removeWhere(table, where) {
      ok(await filterQuery(sb.from(table).delete(), where));
    },
    async childReport(taskId, value) {
      ok(await sb.rpc('child_report_task', { p_task: taskId, p_value: value }));
    },
    onChange(cb) {
      sb.channel('kolowrot')
        .on('postgres_changes', { event: '*', schema: 'public' }, (p) => cb(p.table))
        .subscribe();
    },
    async notify(action, extra = {}) {
      try {
        await sb.functions.invoke('powiadomienia', { body: { action, ...extra } });
      } catch (e) {
        console.warn('notify', e);
      }
    },
    async pushPublicKey() {
      const { data, error } = await sb.functions.invoke('powiadomienia', { body: { action: 'public-key' } });
      if (error || !data?.publicKey) throw new Error('Funkcja „powiadomienia” nie jest jeszcze wdrożona (instrukcja, krok 5).');
      return data.publicKey;
    },
    async testPush() {
      const { data, error } = await sb.functions.invoke('powiadomienia', { body: { action: 'test' } });
      if (error) throw error;
      return data.sent;
    },
    async savePushSub(endpoint, p256dh, auth) {
      ok(await sb.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth }));
    },
    async deletePushSub(endpoint) {
      ok(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint));
    },
  };
  return api;
}

// =====================================================================
//  Tryb pokazowy – dane tylko w tym przeglądarce
// =====================================================================
const DEMO_KEY = 'kolowrot-demo-v1';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

function seed() {
  const t = today();
  const P = {
    babcia: { id: 'p-babcia', name: 'Babcia', role: 'adult', color: '#e4572e' },
    tata: { id: 'p-tata', name: 'Tata', role: 'adult', color: '#2e86de' },
    wujek: { id: 'p-wujek', name: 'Wujek', role: 'adult', color: '#17a589' },
    dziecko: { id: 'p-dziecko', name: 'Kuba', role: 'child', color: '#8e44ad' },
  };
  const now = Date.now();
  const ts = (minAgo) => new Date(now - minAgo * 60000).toISOString();
  const shifts = [];
  const rota = [P.babcia, P.tata, P.wujek, P.tata, P.babcia, P.wujek, P.tata];
  for (let i = -3; i < 18; i++) {
    const d = addDays(t, i);
    const w = weekday(d);
    const who = rota[(i + 21) % 7];
    shifts.push({
      id: uid(), day: d, caregiver_id: who.id,
      start_time: w <= 5 ? '13:30' : '09:00', end_time: w <= 5 ? '20:00' : '19:00',
      note: null, swap_requested: i === 2, swap_note: i === 2 ? 'Mam wizytę u lekarza' : null,
    });
  }
  return {
    me: P.babcia.id,
    profiles: Object.values(P),
    care_shifts: shifts,
    tasks: [
      { id: uid(), kind: 'test', subject: 'Matematyka', title: 'Ułamki zwykłe', details: 'Str. 40–52 w podręczniku', due_date: addDays(t, 2), done: false, child_reported: false },
      { id: uid(), kind: 'homework', subject: 'Polski', title: 'Wypracowanie: Mój ulubiony bohater', details: 'Min. 10 zdań', due_date: addDays(t, 1), done: false, child_reported: true, child_reported_at: ts(30) },
      { id: uid(), kind: 'homework', subject: 'Angielski', title: 'Ćwiczenia 3 i 4, str. 21', details: null, due_date: addDays(t, 1), done: false, child_reported: false },
      { id: uid(), kind: 'other', subject: 'Plastyka', title: 'Przynieść bibułę i klej', details: null, due_date: addDays(t, 4), done: false, child_reported: false },
      { id: uid(), kind: 'homework', subject: 'Przyroda', title: 'Rysunek obiegu wody', details: null, due_date: addDays(t, -1), done: true, done_by: P.tata.id, done_at: ts(1500), child_reported: true },
    ],
    events: [
      { id: uid(), day: addDays(t, 3), start_time: '16:00', title: 'Dentysta – kontrola', kind: 'doctor', place: 'Przychodnia, ul. Lipowa 5', details: 'Zabrać książeczkę zdrowia', for_child: true },
      { id: uid(), day: addDays(t, 8), start_time: '17:30', title: 'Wywiadówka', kind: 'school', place: 'Sala 12', details: null, for_child: false },
    ],
    schedule_items: [
      { id: uid(), weekday: 1, start_time: '08:00', end_time: '13:25', title: 'Szkoła', place: null, bring: null },
      { id: uid(), weekday: 2, start_time: '08:00', end_time: '14:20', title: 'Szkoła', place: null, bring: 'Strój na WF' },
      { id: uid(), weekday: 2, start_time: '16:30', end_time: '17:30', title: 'Basen', place: 'Pływalnia Delfin', bring: 'Czepek, klapki, ręcznik' },
      { id: uid(), weekday: 3, start_time: '08:00', end_time: '13:25', title: 'Szkoła', place: null, bring: null },
      { id: uid(), weekday: 4, start_time: '08:55', end_time: '14:20', title: 'Szkoła', place: null, bring: 'Strój na WF' },
      { id: uid(), weekday: 4, start_time: '17:00', end_time: '18:00', title: 'Piłka nożna', place: 'Orlik przy szkole', bring: 'Korki, bidon' },
      { id: uid(), weekday: 5, start_time: '08:00', end_time: '12:30', title: 'Szkoła', place: null, bring: null },
    ],
    rules: [
      { id: uid(), title: 'Tablet / telefon: max 1 godzina dziennie', details: 'Dopiero po odrobieniu lekcji. W weekend 2 godziny.', for_child: true },
      { id: uid(), title: 'Spanie o 21:00 (w weekend 22:00)', details: null, for_child: true },
      { id: uid(), title: 'Słodycze tylko po obiedzie', details: null, for_child: true },
      { id: uid(), title: 'Konsekwencje: zabieramy tablet na następny dzień', details: 'Zawsze najpierw ostrzeżenie. Nie krzyczymy – ustalamy razem z dzieckiem.', for_child: false },
    ],
    info_items: [
      { id: uid(), category: 'allergy', title: 'Uczulenie na orzechy', details: 'Czytać skład! Leki przeciwalergiczne w szafce w kuchni.', phone: null, for_child: true },
      { id: uid(), category: 'meds', title: 'Witamina D', details: '1 kapsułka rano przy śniadaniu', phone: null, for_child: false },
      { id: uid(), category: 'contact', title: 'Wychowawczyni – p. Nowak', details: 'Kontakt przez dziennik albo SMS', phone: '600 100 200', for_child: false },
      { id: uid(), category: 'doctor', title: 'Pediatra – dr Kowalska', details: 'Przychodnia Zdrowie, rejestracja 8–18', phone: '22 123 45 67', for_child: false },
    ],
    shopping_items: [
      { id: uid(), title: 'Bibuła i klej na plastykę', done: false, added_by: P.tata.id, created_at: ts(200) },
      { id: uid(), title: 'Nowe kapcie do szkoły (rozmiar 34)', done: false, added_by: P.babcia.id, created_at: ts(900) },
    ],
    messages: [
      { id: uid(), author_id: P.wujek.id, kind: 'handover', body: 'Przekazanie', created_at: ts(1440 + 120),
        data: { mood: '🙂 Dobry', homework: 'Odrobione', meals: 'Zupa pomidorowa, kanapki', health: 'Lekki katar', notes: 'Pytał o wycieczkę – trzeba oddać zgodę do piątku.' } },
      { id: uid(), author_id: P.tata.id, kind: 'important', body: 'Zgoda na wycieczkę do piątku! Leży w teczce w plecaku.', created_at: ts(1300) },
      { id: uid(), author_id: P.babcia.id, kind: 'praise', body: 'Sam z siebie posprzątał pokój i pomógł przy obiedzie 😊', created_at: ts(240) },
      { id: uid(), author_id: P.tata.id, kind: 'behavior', body: 'Kłótnia o tablet, był niegrzeczny. Ustaliłem: jutro bez tabletu. Proszę, trzymajcie się tego.', created_at: ts(90) },
      { id: uid(), author_id: P.wujek.id, kind: 'chat', body: 'Ok, u mnie też bez tabletu 👍', created_at: ts(60) },
    ],
    push_subscriptions: [],
    days_off: [],
  };
}

function demoApi() {
  let db;
  try { db = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch { db = null; }
  if (!db) db = seed();
  const save = () => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch { /* brak miejsca */ } };
  save();
  const listeners = [];
  const changed = (table) => { save(); listeners.forEach((cb) => cb(table)); };
  const me = () => db.profiles.find((p) => p.id === db.me);
  const isAdult = () => me()?.role === 'adult';
  const denied = () => { throw new Error('permission denied'); };
  const visible = (table, rows) => {
    if (isAdult()) return rows;
    if (['messages', 'shopping_items', 'push_subscriptions'].includes(table)) return [];
    if (['events', 'rules', 'info_items'].includes(table)) return rows.filter((r) => r.for_child);
    return rows;
  };
  const cmp = (a, b) => (a == null ? -1 : b == null ? 1 : a < b ? -1 : a > b ? 1 : 0);

  return {
    demo: true,
    email: () => `${(me()?.name || 'demo').toLowerCase()}@kolowrot.invalid`,
    async session() { return db.me; },
    async signIn() {},
    async signUp() {},
    async signOut() {},
    async changePassword() {},
    async myProfile() { return me(); },
    async join() { return me(); },
    async updateProfile(patch) { Object.assign(me(), patch); changed('profiles'); },
    switchUser(id) { db.me = id; save(); },
    reset() { localStorage.removeItem(DEMO_KEY); },
    async list(table, o = {}) {
      let rows = visible(table, [...(db[table] || [])]);
      if (o.eq) rows = rows.filter((r) => r[o.eq[0]] === o.eq[1]);
      if (o.gte) rows = rows.filter((r) => r[o.gte[0]] >= o.gte[1]);
      if (o.lte) rows = rows.filter((r) => r[o.lte[0]] <= o.lte[1]);
      if (o.order) rows.sort((a, b) => cmp(a[o.order], b[o.order]) * (o.desc ? -1 : 1) || (o.order2 ? cmp(a[o.order2], b[o.order2]) : 0));
      if (o.limit) rows = rows.slice(0, o.limit);
      return structuredClone(rows);
    },
    async insert(table, rows) {
      if (!isAdult()) denied();
      const list = (Array.isArray(rows) ? rows : [rows]).map((r) => ({
        id: uid(), created_at: new Date().toISOString(),
        ...(table === 'messages' ? { author_id: db.me } : {}),
        ...(table === 'shopping_items' ? { added_by: db.me } : {}),
        done: false, child_reported: false, swap_requested: false,
        ...r,
      }));
      (db[table] ||= []).push(...list);
      changed(table);
      return structuredClone(list);
    },
    async update(table, id, patch) {
      if (!isAdult()) denied();
      const row = (db[table] || []).find((r) => r.id === id);
      if (!row) denied();
      Object.assign(row, patch);
      changed(table);
      return structuredClone(row);
    },
    async remove(table, id) {
      if (!isAdult()) denied();
      db[table] = (db[table] || []).filter((r) => r.id !== id);
      changed(table);
    },
    async updateWhere(table, where, patch) {
      if (!isAdult()) denied();
      const rows = (db[table] ||= []).filter((r) => matches(r, where));
      rows.forEach((r) => Object.assign(r, patch));
      changed(table);
      return structuredClone(rows);
    },
    async removeWhere(table, where) {
      if (!isAdult()) denied();
      db[table] = (db[table] || []).filter((r) => !matches(r, where));
      changed(table);
    },
    async childReport(taskId, value) {
      const t = db.tasks.find((r) => r.id === taskId);
      if (t && !t.done) {
        t.child_reported = value;
        t.child_reported_at = value ? new Date().toISOString() : null;
      }
      changed('tasks');
    },
    onChange(cb) { listeners.push(cb); },
    async notify() {},
    async pushPublicKey() { throw new Error('Powiadomienia działają dopiero po podłączeniu Supabase.'); },
    async testPush() { return 0; },
    async savePushSub() {},
    async deletePushSub() {},
  };
}
