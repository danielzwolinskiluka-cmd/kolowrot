// Ekran „Zadania” – prace domowe, sprawdziany. Zatwierdza tylko dorosły.
import {
  h, sheet, attempt, ask, toast, today, addDays, diffDays, relDay, fmtLong, fmtShort, ago, empty, weekday, WEEKDAYS_SHORT, plural,
} from '../ui.js';
import { offDays, schoolYearEnd } from '../holidays.js';

export const TASK_KINDS = [
  { value: 'homework', label: '📘 Praca domowa' },
  { value: 'test', label: '📝 Sprawdzian' },
  { value: 'other', label: '📌 Inne' },
];
const KIND_ICON = { homework: '📘', test: '📝', other: '📌' };

let tab = 'todo';
let showLater = false;

export async function render(ctx) {
  const t = today();
  const [todo, done] = await Promise.all([
    ctx.api.list('tasks', { eq: ['done', false], order: 'due_date' }),
    ctx.api.list('tasks', { eq: ['done', true], gte: ['due_date', addDays(t, -45)], order: 'due_date', desc: true }),
  ]);

  const root = h('div', { class: 'stack' });
  root.append(h('div', { class: 'title-row' },
    h('h1', null, 'Zadania'),
    ctx.adult ? h('button', { class: 'btn primary', onclick: () => taskForm(ctx) }, '+ Dodaj') : null));

  root.append(h('div', { class: 'tabs' },
    h('button', { class: 'tab' + (tab === 'todo' ? ' on' : ''), onclick: () => { tab = 'todo'; ctx.refresh(); } },
      `Do zrobienia (${todo.filter((x) => !(x.series_id && x.due_date > addDays(t, 14))).length})`),
    h('button', { class: 'tab' + (tab === 'done' ? ' on' : ''), onclick: () => { tab = 'done'; ctx.refresh(); } }, 'Zrobione')));

  if (!ctx.adult && tab === 'todo') {
    root.append(h('p', { class: 'muted small' }, 'Gdy coś zrobisz, kliknij „Zrobiłem!”. Dorosły to sprawdzi i zatwierdzi.'));
  }

  // Powtarzające się zadania pokazujemy tylko na najbliższe 2 tygodnie (reszta po kliknięciu)
  const horizon = addDays(t, 14);
  const isLater = (x) => x.series_id && x.due_date > horizon;
  const laterCount = todo.filter(isLater).length;
  const rows = tab === 'todo' ? (showLater ? todo : todo.filter((x) => !isLater(x))) : done;
  if (!rows.length && !laterCount) {
    root.append(empty(tab === 'todo' ? 'Brak zadań do zrobienia. 🎉' : 'Nic tu jeszcze nie ma.', tab === 'todo' ? '🎈' : '📭'));
    return root;
  }

  // Grupowanie po terminie
  const groups = new Map();
  for (const x of rows) {
    const key = tab === 'todo' && x.due_date < t ? 'overdue' : x.due_date;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  for (const [key, items] of groups) {
    const title = key === 'overdue' ? '⏰ Po terminie' : `${cap(relDay(key))}${['dziś', 'jutro', 'pojutrze'].includes(relDay(key)) ? ' · ' + fmtLong(key) : ''}`;
    root.append(h('section', { class: 'card' + (key === 'overdue' ? ' attention' : '') },
      h('h3', null, title),
      items.map((x) => taskRow(ctx, x))));
  }
  if (tab === 'todo' && laterCount) {
    root.append(h('button', {
      class: 'btn link center', onclick: () => { showLater = !showLater; ctx.refresh(); },
    }, showLater ? '▲ Ukryj dalsze powtórzenia' : `▼ Pokaż dalsze powtórzenia (${laterCount})`));
  }
  return root;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Jeden wiersz zadania – używany też na ekranie „Dziś”. */
export function taskRow(ctx, x) {
  const days = diffDays(today(), x.due_date);
  const due = x.done ? ''
    : days < 0 ? `po terminie (${relDay(x.due_date)})`
      : days > 2 && days < 7 ? `termin za ${days} dni`
        : `na ${relDay(x.due_date)}`;
  const body = h('div', { class: 'grow' },
    h('div', null,
      h('span', { 'aria-hidden': 'true' }, KIND_ICON[x.kind] + ' '),
      x.subject ? h('b', null, x.subject + ': ') : null,
      x.title,
      x.kind === 'test' ? h('span', { class: 'badge red' }, 'sprawdzian') : null),
    x.details ? h('div', { class: 'small muted' }, x.details) : null,
    h('div', { class: 'small ' + (days < 0 && !x.done ? 'warn' : 'muted') },
      due,
      x.series_id && !x.done ? ' · 🔁 co tydzień ' : '',
      x.done && x.done_by ? `✔ zatwierdził(a): ${ctx.person(x.done_by).name}` : '',
      !x.done && x.child_reported ? h('span', { class: 'badge green' }, '✋ zgłoszone jako zrobione') : null));

  if (ctx.adult) {
    const check = h('button', {
      class: 'check-btn' + (x.done ? ' on' : ''),
      'aria-label': x.done ? 'Oznacz jako niezrobione' : 'Zatwierdź jako zrobione',
      onclick: async (e) => {
        e.stopPropagation();
        const patch = x.done
          ? { done: false, done_by: null, done_at: null, child_reported: false, child_reported_at: null }
          : { done: true, done_by: ctx.me.id, done_at: new Date().toISOString() };
        await attempt(() => ctx.api.update('tasks', x.id, patch), x.done ? 'Przywrócono do zrobienia' : 'Zatwierdzone ✔');
        ctx.refresh();
      },
    }, x.done ? '✔' : '');
    const row = h('div', { class: 'row task tappable' + (x.done ? ' done' : ''), onclick: () => taskForm(ctx, x), role: 'button', tabindex: 0 }, check, body);
    if (!x.done && x.child_reported) {
      body.append(h('div', { class: 'btn-row' },
        h('button', { class: 'btn small primary', onclick: (e) => { e.stopPropagation(); check.click(); } }, '✔ Zatwierdź'),
        h('button', {
          class: 'btn small', onclick: async (e) => {
            e.stopPropagation();
            await attempt(() => ctx.api.update('tasks', x.id, { child_reported: false, child_reported_at: null }), 'Odesłane do poprawki');
            ctx.refresh();
          },
        }, 'Jeszcze nie')));
    }
    return row;
  }

  // Widok dziecka – tylko zgłoszenie
  const row = h('div', { class: 'row task' + (x.done ? ' done' : '') },
    h('span', { class: 'check-btn static' + (x.done ? ' on' : '') }, x.done ? '✔' : ''), body);
  if (!x.done) {
    body.append(h('div', { class: 'btn-row' }, x.child_reported
      ? [h('span', { class: 'small muted' }, `Czeka na sprawdzenie (${ago(x.child_reported_at)}) `),
        h('button', { class: 'btn small', onclick: () => report(ctx, x, false) }, 'Cofnij')]
      : h('button', { class: 'btn small primary', onclick: () => report(ctx, x, true) }, '🙌 Zrobiłem!')));
  }
  return row;
}

async function report(ctx, x, value) {
  await attempt(() => ctx.api.childReport(x.id, value), value ? 'Super! Dorosły to sprawdzi 👍' : 'Cofnięto');
  ctx.refresh();
}

// ---------------------------------------------------------------------
// Powtarzanie
// ---------------------------------------------------------------------
const repeatForOptions = () => [
  { value: 'school', label: `Do końca roku szkolnego (${fmtShort(schoolYearEnd(today()))})` },
  { value: '4', label: 'Przez 4 tygodnie' },
  { value: '8', label: 'Przez 8 tygodni' },
  { value: '13', label: 'Przez 3 miesiące' },
];

/**
 * Wszystkie daty od `start`, które wypadają w zaznaczone dni tygodnia.
 * `off` – mapa dni wolnych (data → nazwa); te dni są pomijane.
 */
export function seriesDates(start, days, repeatFor, off = new Map()) {
  const end = repeatFor === 'school' ? schoolYearEnd(start) : addDays(start, 7 * Number(repeatFor) - 1);
  const dates = [];
  const skipped = [];
  for (let d = start; d <= end && dates.length < 400; d = addDays(d, 1)) {
    if (!days.includes(weekday(d))) continue;
    if (off.has(d)) skipped.push([d, off.get(d)]);
    else dates.push(d);
  }
  return { dates, skipped };
}

const norm = (s) => String(s || '').trim().toLowerCase();
/** Dni tygodnia, w które dany przedmiot jest w planie lekcji. */
function planDaysFor(schedule, subject) {
  if (!norm(subject)) return [];
  return [...new Set(schedule.filter((s) => norm(s.title) === norm(subject)).map((s) => s.weekday))].sort((a, b) => a - b);
}
const daysText = (days) => days.map((d) => WEEKDAYS_SHORT[d - 1]).join(', ');
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

// ---------------------------------------------------------------------
// Formularz zadania
// ---------------------------------------------------------------------
export async function taskForm(ctx, task) {
  const editing = !!task;
  const [recent, schedule, daysOff] = await Promise.all([
    ctx.api.list('tasks', { gte: ['due_date', addDays(today(), -120)] }).catch(() => []),
    ctx.api.list('schedule_items').catch(() => []),
    ctx.api.list('days_off').catch(() => []),
  ]);
  const off = offDays(daysOff, today(), addDays(today(), 400));
  const hasMen = daysOff.some((r) => r.kind === 'break');
  const subjects = [...new Set([...recent.map((r) => r.subject), ...schedule.map((s) => s.title)].filter(Boolean))].sort();

  if (editing && task.series_id) return seriesTaskForm(ctx, task, subjects);

  // Podpowiedź: „Angielski jest w planie we wt, czw – użyj tych dni”
  const planHint = h('span', null, 'Zaznacz dni, na które zadanie ma być (np. dni lekcji tego przedmiotu).');
  const updateHint = (v, setField) => {
    const days = planDaysFor(schedule, v.subject);
    if (!days.length) {
      planHint.replaceChildren('Zaznacz dni, na które zadanie ma być (np. dni lekcji tego przedmiotu).');
      return;
    }
    planHint.replaceChildren(
      `„${v.subject}” jest w planie lekcji: ${daysText(days)}. `,
      h('button', { type: 'button', class: 'btn link inline', onclick: () => setField('repeat_days', days) }, 'Użyj tych dni'));
  };

  return sheet({
    title: editing ? 'Edytuj zadanie' : 'Nowe zadanie',
    fields: [
      { name: 'kind', label: 'Rodzaj', type: 'chips', options: TASK_KINDS, value: task?.kind || 'homework' },
      {
        name: 'subject', label: 'Przedmiot', type: 'text', value: task?.subject || '', list: subjects, placeholder: 'np. Angielski',
        onChange: (v, set) => updateHint(v, set),
      },
      { name: 'title', label: 'Co trzeba zrobić', type: 'text', value: task?.title || '', required: true, placeholder: 'np. Ćwiczenia z zeszytu' },
      {
        name: 'due_date', label: editing ? 'Na kiedy' : 'Na kiedy (przy powtarzaniu: od kiedy)', type: 'date',
        value: task?.due_date || addDays(today(), 1), required: true,
      },
      { name: 'details', label: 'Szczegóły', type: 'textarea', value: task?.details || '' },
      ...(editing ? [] : [
        {
          name: 'repeat', label: '🔁 Powtarzaj co tydzień', type: 'checkbox', value: false,
          onChange: (v, set) => {
            if (!v.repeat || v.repeat_days?.length) return;
            const fromPlan = planDaysFor(schedule, v.subject);
            set('repeat_days', fromPlan.length ? fromPlan : [weekday(v.due_date || today())]);
            updateHint(v, set);
          },
        },
        { name: 'repeat_days', label: 'W które dni (termin)', type: 'days', value: [], required: true, hint: planHint, showIf: (v) => v.repeat },
        { name: 'repeat_for', label: 'Jak długo', type: 'select', value: 'school', options: repeatForOptions(), showIf: (v) => v.repeat },
        {
          name: 'skip_off', label: '🏖️ Pomijaj ferie, przerwy świąteczne i święta', type: 'checkbox', value: true,
          showIf: (v) => v.repeat,
        },
      ]),
    ],
    onSubmit: async (v) => {
      // „angielski” → „Angielski”, jeśli taki przedmiot jest w planie lekcji
      const subject = schedule.find((s) => norm(s.title) === norm(v.subject))?.title || v.subject;
      const row = { kind: v.kind, subject, title: v.title, due_date: v.due_date, details: v.details };
      if (editing) {
        await ctx.api.update('tasks', task.id, row);
        toast('Zapisano');
      } else if (v.repeat) {
        const { dates, skipped } = seriesDates(v.due_date, v.repeat_days, v.repeat_for, v.skip_off ? off : new Map());
        if (!dates.length) {
          toast('W wybranym okresie nie ma żadnego z zaznaczonych dni.', true);
          return false;
        }
        const series_id = newId();
        await ctx.api.insert('tasks', dates.map((d) => ({ ...row, due_date: d, series_id })));
        toast(`Dodano ${plural(dates.length, 'powtórzenie', 'powtórzenia', 'powtórzeń')} (${daysText(v.repeat_days)}, do ${fmtShort(dates.at(-1))})`
          + (skipped.length ? `, pominięto ${plural(skipped.length, 'dzień wolny', 'dni wolne', 'dni wolnych')}` : ''));
        if (v.skip_off && !hasMen) {
          setTimeout(() => toast('Wskazówka: dodaj ferie swojego województwa w Więcej → Dni wolne od szkoły.'), 3200);
        }
      } else {
        await ctx.api.insert('tasks', row);
        toast('Dodano zadanie');
      }
      ctx.refresh();
    },
    actions: editing ? [{
      label: '🗑️ Usuń zadanie', class: 'danger',
      onClick: async () => {
        if (!(await ask('Usunąć to zadanie?'))) return false;
        await ctx.api.remove('tasks', task.id);
        toast('Usunięto');
        ctx.refresh();
      },
    }] : [],
  });
}

/** Edycja jednego z powtórzeń: „tylko to” albo „to i następne”. */
async function seriesTaskForm(ctx, task, subjects) {
  const where = { eq: [['series_id', task.series_id], ['done', false]], gte: ['due_date', task.due_date] };
  const following = (await ctx.api.list('tasks', { eq: ['series_id', task.series_id] }))
    .filter((x) => !x.done && x.due_date >= task.due_date);
  const fields = [
    { name: 'kind', label: 'Rodzaj', type: 'chips', options: TASK_KINDS, value: task.kind },
    { name: 'subject', label: 'Przedmiot', type: 'text', value: task.subject || '', list: subjects },
    { name: 'title', label: 'Co trzeba zrobić', type: 'text', value: task.title, required: true },
    { name: 'due_date', label: 'Na kiedy (tylko to powtórzenie)', type: 'date', value: task.due_date, required: true },
    { name: 'details', label: 'Szczegóły', type: 'textarea', value: task.details || '' },
  ];
  const n = following.length;
  return sheet({
    title: 'Zadanie powtarzające się',
    intro: `🔁 Jedno z powtórzeń (zostało ${n}, ostatnie: ${fmtShort(following.at(-1)?.due_date || task.due_date)}).`,
    fields,
    submitLabel: 'Zapisz tylko to',
    onSubmit: async (v) => {
      await ctx.api.update('tasks', task.id, { kind: v.kind, subject: v.subject, title: v.title, due_date: v.due_date, details: v.details });
      toast('Zapisano');
      ctx.refresh();
    },
    actions: [
      {
        label: `Zapisz to i następne (${n})`,
        onClick: async (v) => {
          if (!v.title) { toast('Uzupełnij pole „Co trzeba zrobić”', true); return false; }
          await ctx.api.updateWhere('tasks', where, { kind: v.kind, subject: v.subject, title: v.title, details: v.details });
          toast(`Zmieniono ${n} powtórzeń`);
          ctx.refresh();
        },
      },
      {
        label: '🗑️ Usuń tylko to', class: 'danger',
        onClick: async () => {
          if (!(await ask('Usunąć to jedno powtórzenie (np. bo są ferie)?'))) return false;
          await ctx.api.remove('tasks', task.id);
          toast('Usunięto');
          ctx.refresh();
        },
      },
      {
        label: `🗑️ Usuń to i następne (${n})`, class: 'danger',
        onClick: async () => {
          if (!(await ask(`Usunąć ${n} powtórzeń (od ${fmtShort(task.due_date)})? Wykonane zostaną.`))) return false;
          await ctx.api.removeWhere('tasks', where);
          toast('Usunięto powtórzenia');
          ctx.refresh();
        },
      },
    ],
  });
}
