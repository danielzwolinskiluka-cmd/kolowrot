// Ekran „Czat” – tylko dla dorosłych (pilnuje tego też serwer).
import { h, attempt, ask, iso, fmtLong, today, clock, avatar, empty } from '../ui.js';
import { handoverSheet, handoverCard } from './shared.js';

const KINDS = [
  { value: 'chat', label: '💬 Wiadomość', short: '💬' },
  { value: 'praise', label: '👍 Pochwała', short: '👍' },
  { value: 'behavior', label: '⚠️ Uwaga', short: '⚠️' },
  { value: 'important', label: '📌 Ważne', short: '📌' },
];
const FILTERS = [
  { value: 'all', label: 'Wszystko' },
  { value: 'behavior', label: '👍⚠️ Zachowanie' },
  { value: 'handover', label: '🔄 Przekazania' },
  { value: 'important', label: '📌 Ważne' },
];
const KIND_LABEL = { praise: '👍 Pochwała', behavior: '⚠️ Uwaga o zachowaniu', important: '📌 Ważne', handover: '🔄 Przekazanie' };

let filter = 'all';
let kind = 'chat';
let draft = '';
let feed, ctxRef;

export async function render(ctx) {
  ctxRef = ctx;
  feed = h('div', { class: 'feed', 'aria-live': 'polite' });
  await fillFeed(ctx);

  const text = h('textarea', {
    rows: 1, placeholder: 'Napisz do pozostałych dorosłych…', 'aria-label': 'Treść wiadomości',
    oninput: () => { draft = text.value; autoGrow(text); },
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send(); } },
  });
  text.value = draft;
  const sendBtn = h('button', { class: 'send-btn', 'aria-label': 'Wyślij', onclick: () => send() }, '➤');
  const kindChips = h('div', { class: 'chips compact', role: 'radiogroup', 'aria-label': 'Rodzaj wpisu' },
    KINDS.map((k) => h('button', {
      class: 'chip' + (kind === k.value ? ' on' : ''), role: 'radio', 'aria-checked': String(kind === k.value),
      onclick: () => {
        kind = k.value;
        kindChips.querySelectorAll('.chip').forEach((c, i) => {
          c.classList.toggle('on', KINDS[i].value === kind);
          c.setAttribute('aria-checked', String(KINDS[i].value === kind));
        });
      },
    }, k.label)));

  async function send() {
    const body = text.value.trim();
    if (!body) return;
    sendBtn.disabled = true;
    try {
      const [row] = await attempt(() => ctx.api.insert('messages', { kind, body, author_id: ctx.me.id }));
      ctx.api.notify('message', { id: row.id });
      text.value = draft = '';
      autoGrow(text);
      kind = 'chat';
      kindChips.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('on', i === 0));
      await fillFeed(ctx);
      scrollToEnd();
    } catch { /* komunikat już pokazany */ } finally {
      sendBtn.disabled = false;
    }
  }

  return h('div', { class: 'chat' },
    h('div', { class: 'title-row' },
      h('h1', null, 'Czat dorosłych'),
      h('button', { class: 'btn small', onclick: () => handoverSheet(ctx) }, '🔄 Przekazanie')),
    h('p', { class: 'muted small' }, '🔒 Dziecko nie widzi tego czatu.'),
    h('div', { class: 'chips compact filters' }, FILTERS.map((f) => h('button', {
      class: 'chip' + (filter === f.value ? ' on' : ''),
      onclick: () => { filter = f.value; ctx.refresh(); },
    }, f.label))),
    feed,
    h('div', { class: 'composer' }, kindChips, h('div', { class: 'composer-row' }, text, sendBtn)));
}

export function mounted() {
  scrollToEnd();
  document.body.classList.add('chat-open');
  window.addEventListener('hashchange', () => document.body.classList.remove('chat-open'), { once: true });
}

/** Odświeżenie na żywo – tylko lista wiadomości (nie kasuje pisanego tekstu). */
export async function update(ctx) {
  if (!feed?.isConnected) return;
  const nearBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
  await fillFeed(ctx);
  if (nearBottom) scrollToEnd();
}

function scrollToEnd() {
  requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 160) + 'px';
}

async function fillFeed(ctx) {
  let rows = (await ctx.api.list('messages', { order: 'created_at', desc: true, limit: 300 })).reverse();
  if (filter === 'behavior') rows = rows.filter((m) => m.kind === 'praise' || m.kind === 'behavior');
  else if (filter !== 'all') rows = rows.filter((m) => m.kind === filter);

  const items = [];
  let lastDay = null;
  for (const m of rows) {
    const day = iso(new Date(m.created_at));
    if (day !== lastDay) {
      items.push(h('div', { class: 'day-sep' }, h('span', { class: 'cap' }, day === today() ? 'Dziś' : fmtLong(day))));
      lastDay = day;
    }
    items.push(bubble(ctx, m));
  }
  feed.replaceChildren(...(items.length ? items : [empty(filter === 'all' ? 'Napiszcie pierwszą wiadomość!' : 'Brak wpisów tego rodzaju.', '💬')]));
}

function bubble(ctx, m) {
  const mine = m.author_id === ctx.me.id;
  const p = ctx.person(m.author_id);
  const del = mine ? h('button', {
    class: 'msg-del', 'aria-label': 'Usuń wiadomość',
    onclick: async () => {
      if (!(await ask('Usunąć tę wiadomość?'))) return;
      await attempt(() => ctx.api.remove('messages', m.id), 'Usunięto');
      await fillFeed(ctx);
    },
  }, 'usuń') : null;

  if (m.kind === 'handover') {
    return h('div', { class: 'msg wide' }, h('div', { class: 'msg-kind' }, KIND_LABEL.handover), handoverCard(ctx, m), h('div', { class: 'msg-meta' }, clock(m.created_at), del));
  }
  return h('div', { class: `msg ${mine ? 'mine' : ''} k-${m.kind}` },
    mine ? null : avatar(p, 'sm'),
    h('div', { class: 'msg-body' },
      mine ? null : h('div', { class: 'msg-author', style: { color: p.color } }, p.name),
      KIND_LABEL[m.kind] ? h('div', { class: 'msg-kind' }, KIND_LABEL[m.kind]) : null,
      h('div', { class: 'msg-text' }, m.body),
      h('div', { class: 'msg-meta' }, clock(m.created_at), del)));
}

// Gdy realtime nie działa (np. słaby zasięg) – odświeżaj co 30 s, gdy czat jest otwarty
setInterval(() => {
  if (ctxRef && feed?.isConnected && document.visibilityState === 'visible') update(ctxRef).catch(() => {});
}, 30000);
