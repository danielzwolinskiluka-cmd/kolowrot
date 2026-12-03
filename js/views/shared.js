// Wspólne formularze: dyżury, wydarzenia, przekazanie.
import { h, sheet, attempt, ask, toast, today, addDays, fmtLong, fmtShort, timeRange, ago, avatar, plural } from '../ui.js';

const adultsOptions = (ctx) => ctx.people.filter((p) => p.role === 'adult').map((p) => ({ value: p.id, label: p.name }));

// ---------------------------------------------------------------------
// Dyżury
// ---------------------------------------------------------------------
export function shiftForm(ctx, { day, shift } = {}) {
  const editing = !!shift;
  return sheet({
    title: editing ? 'Edytuj dyżur' : 'Nowy dyżur',
    fields: [
      { name: 'day', label: 'Dzień', type: 'date', value: shift?.day || day || today(), required: true },
      { name: 'caregiver_id', label: 'Kto się opiekuje', type: 'chips', options: adultsOptions(ctx), value: shift?.caregiver_id || ctx.me.id },
      { name: 'start_time', label: 'Od godziny', type: 'time', value: shift?.start_time?.slice(0, 5) || '' },
      { name: 'end_time', label: 'Do godziny', type: 'time', value: shift?.end_time?.slice(0, 5) || '', hint: 'Godziny możesz zostawić puste (= cały dzień).' },
      { name: 'note', label: 'Notatka', type: 'text', value: shift?.note || '', placeholder: 'np. odbiór ze szkoły o 13:30' },
      ...(editing ? [] : [
        {
          name: 'repeat', label: 'Powtarzaj co tydzień', type: 'select', value: '0',
          options: [
            { value: '0', label: 'Nie powtarzaj' },
            { value: '4', label: 'Przez 4 tygodnie' },
            { value: '8', label: 'Przez 8 tygodni' },
            { value: '13', label: 'Przez 3 miesiące' },
            { value: '26', label: 'Przez pół roku' },
            { value: 'custom', label: 'Własna liczba tygodni…' },
          ],
        },
        {
          name: 'weeks', label: 'Ile tygodni (licząc z tym)', type: 'number', inputmode: 'numeric', value: '',
          placeholder: 'np. 10', required: true, showIf: (v) => v.repeat === 'custom',
          hint: 'Od 1 do 52. Np. 10 = ten dyżur i 9 kolejnych w ten sam dzień tygodnia.',
        },
      ]),
    ],
    onSubmit: async (v) => {
      const row = { day: v.day, caregiver_id: v.caregiver_id, start_time: v.start_time, end_time: v.end_time, note: v.note };
      if (editing) {
        await ctx.api.update('care_shifts', shift.id, row);
        toast('Zapisano');
      } else {
        const n = v.repeat === 'custom' ? Number(v.weeks) : Number(v.repeat || 0);
        if (v.repeat === 'custom' && !(Number.isInteger(n) && n >= 1 && n <= 52)) {
          toast('Podaj liczbę tygodni od 1 do 52.', true);
          return false;
        }
        const rows = [row];
        for (let i = 1; i < n; i++) rows.push({ ...row, day: addDays(v.day, 7 * i) });
        await ctx.api.insert('care_shifts', rows);
        toast(rows.length > 1
          ? `Dodano ${plural(rows.length, 'dyżur', 'dyżury', 'dyżurów')} (do ${fmtShort(rows.at(-1).day)})`
          : 'Dodano dyżur');
      }
      ctx.refresh();
    },
    actions: editing ? [{
      label: '🗑️ Usuń dyżur', class: 'danger',
      onClick: async () => {
        if (!(await ask('Usunąć ten dyżur?'))) return false;
        await ctx.api.remove('care_shifts', shift.id);
        toast('Usunięto');
        ctx.refresh();
      },
    }] : [],
  });
}

export function shiftActions(ctx, s) {
  const p = ctx.person(s.caregiver_id);
  const mine = s.caregiver_id === ctx.me.id;
  const actions = [];
  if (mine && !s.swap_requested) {
    actions.push({ label: '🔁 Poproś o zastępstwo', class: 'primary', onClick: () => { requestSwap(ctx, s); } });
  }
  if (mine && s.swap_requested) {
    actions.push({
      label: 'Anuluj prośbę o zastępstwo',
      onClick: async () => {
        await ctx.api.update('care_shifts', s.id, { swap_requested: false, swap_note: null });
        toast('Prośba anulowana');
        ctx.refresh();
      },
    });
  }
  if (!mine) {
    actions.push({ label: s.swap_requested ? '🙋 Biorę ten dyżur' : '🙋 Przejmij ten dyżur', class: s.swap_requested ? 'primary' : '', onClick: () => takeShift(ctx, s) });
  }
  actions.push({ label: '✏️ Edytuj', onClick: () => { shiftForm(ctx, { shift: s }); } });
  return sheet({
    title: `${fmtLong(s.day)}`,
    content: h('div', { class: 'row shift' }, avatar(p, 'lg'),
      h('div', { class: 'grow' },
        h('div', { class: 'big' }, p.name),
        h('div', { class: 'muted' }, timeRange(s.start_time, s.end_time) || 'cały dzień'),
        s.note ? h('div', { class: 'small' }, s.note) : null,
        s.swap_requested ? h('div', { class: 'small warn' }, '🔁 szuka zastępstwa' + (s.swap_note ? `: ${s.swap_note}` : '')) : null)),
    onSubmit: null,
    actions,
  });
}

async function requestSwap(ctx, s) {
  await sheet({
    title: 'Prośba o zastępstwo',
    intro: `${fmtLong(s.day)} ${timeRange(s.start_time, s.end_time)}. Pozostali dorośli dostaną powiadomienie.`,
    fields: [{ name: 'swap_note', label: 'Powód / szczegóły (opcjonalnie)', type: 'text', placeholder: 'np. wyjazd służbowy' }],
    submitLabel: 'Wyślij prośbę',
    onSubmit: async (v) => {
      await ctx.api.update('care_shifts', s.id, { swap_requested: true, swap_note: v.swap_note });
      ctx.api.notify('swap-request', { id: s.id });
      toast('Prośba wysłana');
      ctx.refresh();
    },
  });
}

export async function takeShift(ctx, s) {
  const prev = s.caregiver_id;
  const who = ctx.person(prev).name;
  if (!(await ask(`Przejmujesz dyżur (${fmtShort(s.day)} ${timeRange(s.start_time, s.end_time)}) od: ${who}?`))) return false;
  await attempt(async () => {
    await ctx.api.update('care_shifts', s.id, { caregiver_id: ctx.me.id, swap_requested: false, swap_note: null });
    ctx.api.notify('swap-taken', { id: s.id, previous: prev });
  }, 'Dyżur jest Twój. Dziękujemy! 🙌');
  ctx.refresh();
}

// ---------------------------------------------------------------------
// Wydarzenia
// ---------------------------------------------------------------------
export const EVENT_KINDS = [
  { value: 'doctor', label: '🩺 Lekarz' },
  { value: 'school', label: '🏫 Szkoła' },
  { value: 'activity', label: '⚽ Zajęcia' },
  { value: 'other', label: '📌 Inne' },
];

export function eventForm(ctx, { day, event } = {}) {
  const editing = !!event;
  return sheet({
    title: editing ? 'Edytuj wydarzenie' : 'Nowe wydarzenie',
    fields: [
      { name: 'kind', label: 'Rodzaj', type: 'chips', options: EVENT_KINDS, value: event?.kind || 'other' },
      { name: 'title', label: 'Co', type: 'text', value: event?.title || '', required: true, placeholder: 'np. Dentysta, wywiadówka, wycieczka' },
      { name: 'day', label: 'Dzień', type: 'date', value: event?.day || day || today(), required: true },
      { name: 'start_time', label: 'Godzina', type: 'time', value: event?.start_time?.slice(0, 5) || '' },
      { name: 'place', label: 'Gdzie', type: 'text', value: event?.place || '' },
      { name: 'details', label: 'Szczegóły', type: 'textarea', value: event?.details || '' },
      { name: 'for_child', label: 'Widoczne dla dziecka', type: 'checkbox', value: event ? event.for_child : true },
    ],
    onSubmit: async (v) => {
      if (editing) await ctx.api.update('events', event.id, v);
      else await ctx.api.insert('events', v);
      toast('Zapisano');
      ctx.refresh();
    },
    actions: editing ? [{
      label: '🗑️ Usuń', class: 'danger',
      onClick: async () => {
        if (!(await ask('Usunąć to wydarzenie?'))) return false;
        await ctx.api.remove('events', event.id);
        ctx.refresh();
      },
    }] : [],
  });
}

// ---------------------------------------------------------------------
// Notatka z przekazania dziecka
// ---------------------------------------------------------------------
const MOODS = ['😀 Świetny', '🙂 Dobry', '😐 Taki sobie', '😢 Smutny', '😠 Zły / marudny'];
const HOMEWORK = ['✅ Odrobione', '🟡 Częściowo', '❌ Nieodrobione', '➖ Nie było'];

export function handoverSheet(ctx) {
  return sheet({
    title: '🔄 Notatka z przekazania',
    intro: 'Krótko: jak minął czas z dzieckiem. Zobaczą to pozostali dorośli.',
    fields: [
      { name: 'mood', label: 'Nastrój dziecka', type: 'chips', options: MOODS.map((m) => ({ value: m, label: m })), value: MOODS[1] },
      { name: 'homework', label: 'Lekcje', type: 'chips', options: HOMEWORK.map((m) => ({ value: m, label: m })), value: HOMEWORK[0] },
      { name: 'meals', label: 'Jedzenie', type: 'text', placeholder: 'np. obiad zjedzony, kolacja: kanapki' },
      { name: 'health', label: 'Zdrowie / leki', type: 'text', placeholder: 'np. lekki katar, dostał syrop o 18:00' },
      { name: 'notes', label: 'Co jeszcze warto wiedzieć?', type: 'textarea', placeholder: 'np. trzeba podpisać zgodę na wycieczkę' },
    ],
    submitLabel: 'Zapisz i wyślij',
    onSubmit: async (v) => {
      const [row] = await ctx.api.insert('messages', { kind: 'handover', body: 'Przekazanie', data: v, author_id: ctx.me.id });
      ctx.api.notify('message', { id: row.id });
      toast('Notatka zapisana');
      ctx.refresh();
    },
  });
}

export function handoverCard(ctx, m) {
  const d = m.data || {};
  const p = ctx.person(m.author_id);
  const line = (label, val) => (val ? h('div', { class: 'kv' }, h('span', { class: 'muted' }, label), h('span', null, val)) : null);
  return h('div', { class: 'handover' },
    h('div', { class: 'row' }, avatar(p), h('div', { class: 'grow' }, h('b', null, p.name), h('div', { class: 'muted small' }, ago(m.created_at)))),
    line('Nastrój', d.mood),
    line('Lekcje', d.homework),
    line('Jedzenie', d.meals),
    line('Zdrowie', d.health),
    d.notes ? h('p', { class: 'note' }, d.notes) : null);
}
