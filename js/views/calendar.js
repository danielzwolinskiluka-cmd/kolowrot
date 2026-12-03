// Ekran „Kalendarz” – miesiąc z dyżurami + szczegóły wybranego dnia.
import { h, iso, parse, today, addDays, weekday, fmtLong, timeRange, avatar, MONTHS, empty } from '../ui.js';
import { shiftForm, shiftActions, eventForm, EVENT_KINDS } from './shared.js';
import { taskRow } from './tasks.js';
import { offDays } from '../holidays.js';

let month = null; // 'YYYY-MM-01'
let selected = null;

export async function render(ctx) {
  const t = today();
  if (!month) month = t.slice(0, 8) + '01';
  if (!selected) selected = t;

  const first = parse(month);
  const gridStart = addDays(month, -(weekday(month) - 1));
  const last = iso(new Date(first.getFullYear(), first.getMonth() + 1, 0));
  const gridEnd = addDays(last, 7 - weekday(last));

  const [shifts, events, tasks, schedule, daysOff] = await Promise.all([
    ctx.api.list('care_shifts', { gte: ['day', gridStart], lte: ['day', gridEnd], order: 'start_time' }),
    ctx.api.list('events', { gte: ['day', gridStart], lte: ['day', gridEnd], order: 'start_time' }),
    ctx.api.list('tasks', { gte: ['due_date', gridStart], lte: ['due_date', gridEnd] }),
    ctx.api.list('schedule_items', { order: 'start_time' }),
    ctx.api.list('days_off').catch(() => []),
  ]);
  const off = offDays(daysOff, gridStart, gridEnd);
  const by = (rows, key) => rows.reduce((m, r) => ((m[r[key]] ||= []).push(r), m), {});
  const shiftsBy = by(shifts, 'day');
  const eventsBy = by(events, 'day');
  const tasksBy = by(tasks, 'due_date');

  const root = h('div', { class: 'stack' });
  const move = (n) => {
    const d = new Date(first.getFullYear(), first.getMonth() + n, 1);
    month = iso(d);
    ctx.refresh();
  };
  root.append(h('div', { class: 'month-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'Poprzedni miesiąc', onclick: () => move(-1) }, '‹'),
    h('h1', null, `${MONTHS[first.getMonth()]} ${first.getFullYear()}`),
    h('button', { class: 'icon-btn', 'aria-label': 'Następny miesiąc', onclick: () => move(1) }, '›')));

  // Siatka
  const grid = h('div', { class: 'cal-grid', role: 'grid' },
    ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map((d) => h('div', { class: 'cal-dow', role: 'columnheader' }, d)));
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) {
    const day = d;
    const dayShifts = shiftsBy[day] || [];
    const hasTest = (tasksBy[day] || []).some((x) => x.kind === 'test' && !x.done);
    const hasEvent = (eventsBy[day] || []).length > 0;
    const cell = h('button', {
      class: ['cal-day', day.slice(0, 7) !== month.slice(0, 7) && 'other', day === t && 'today', day === selected && 'sel', weekday(day) > 5 && 'weekend', off.has(day) && weekday(day) <= 5 && 'off'].filter(Boolean).join(' '),
      'aria-label': fmtLong(day) + (off.has(day) ? ` – ${off.get(day)}` : ''),
      title: off.get(day) || null,
      'aria-pressed': String(day === selected),
      onclick: () => { selected = day; ctx.refresh(); },
    },
    h('span', { class: 'num' }, String(parse(day).getDate())),
    h('span', { class: 'who' }, dayShifts.slice(0, 2).map((s) => h('span', {
      class: 'who-chip' + (s.swap_requested ? ' swap' : ''), style: { background: ctx.person(s.caregiver_id).color },
    }, ctx.person(s.caregiver_id).name.slice(0, 1)))),
    h('span', { class: 'dots' },
      hasTest ? h('i', { class: 'dot red', title: 'sprawdzian' }) : null,
      hasEvent ? h('i', { class: 'dot blue', title: 'wydarzenie' }) : null));
    grid.append(cell);
  }
  root.append(h('div', { class: 'card flush' }, grid,
    h('div', { class: 'legend' },
      ctx.people.filter((p) => p.role === 'adult').map((p) => h('span', null, h('i', { class: 'sw', style: { background: p.color } }), p.name)),
      h('span', null, h('i', { class: 'dot red' }), 'sprawdzian'),
      h('span', null, h('i', { class: 'dot blue' }), 'wydarzenie'),
      h('span', null, h('i', { class: 'sw off-sw' }), 'wolne od szkoły'))));

  if (selected !== t) {
    root.append(h('button', { class: 'btn link center', onclick: () => { selected = t; month = t.slice(0, 8) + '01'; ctx.refresh(); } }, '↩ Wróć do dzisiaj'));
  }

  // Szczegóły dnia
  const det = h('section', { class: 'card' }, h('h3', { class: 'cap' }, fmtLong(selected)));
  if (off.has(selected)) det.append(h('div', { class: 'off-note' }, `🏖️ Wolne od szkoły: ${off.get(selected)}`));
  const dayShifts = shiftsBy[selected] || [];
  det.append(h('h4', null, '🧡 Opieka'));
  if (!dayShifts.length) det.append(h('p', { class: 'muted' }, 'Nikt nie jest wpisany.'));
  for (const s of dayShifts) {
    const p = ctx.person(s.caregiver_id);
    det.append(h('div', {
      class: 'row shift' + (ctx.adult ? ' tappable' : ''), onclick: ctx.adult ? () => shiftActions(ctx, s) : null,
      role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
    },
    avatar(p),
    h('div', { class: 'grow' }, h('b', null, p.name), ' ', h('span', { class: 'muted' }, timeRange(s.start_time, s.end_time) || 'cały dzień'),
      s.note ? h('div', { class: 'small' }, s.note) : null,
      s.swap_requested ? h('div', { class: 'small warn' }, '🔁 szuka zastępstwa' + (s.swap_note ? ': ' + s.swap_note : '')) : null),
    ctx.adult ? h('span', { class: 'chev' }, '›') : null));
  }

  const dayEvents = eventsBy[selected] || [];
  const dayTasks = tasksBy[selected] || [];
  const daySchedule = schedule.filter((s) => s.weekday === weekday(selected));
  if (dayEvents.length) {
    det.append(h('h4', null, '📅 Wydarzenia'));
    for (const e of dayEvents) {
      const kind = EVENT_KINDS.find((k) => k.value === e.kind)?.label.split(' ')[0] || '📌';
      det.append(h('div', {
        class: 'row' + (ctx.adult ? ' tappable' : ''), onclick: ctx.adult ? () => eventForm(ctx, { event: e }) : null,
        role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
      },
      h('span', { class: 'time' }, e.start_time ? e.start_time.slice(0, 5) : '—'),
      h('div', { class: 'grow' }, h('b', null, `${kind} ${e.title}`),
        e.place ? h('div', { class: 'small muted' }, '📍 ' + e.place) : null,
        e.details ? h('div', { class: 'small' }, e.details) : null,
        ctx.adult && !e.for_child ? h('div', { class: 'small muted' }, '🔒 tylko dla dorosłych') : null)));
    }
  }
  if (dayTasks.length) {
    det.append(h('h4', null, '📚 Termin zadań'));
    dayTasks.forEach((x) => det.append(taskRow(ctx, x)));
  }
  if (daySchedule.length) {
    det.append(h('h4', null, '🗓️ Stały plan'));
    for (const s of daySchedule) {
      det.append(h('div', { class: 'row' },
        h('span', { class: 'time' }, timeRange(s.start_time, s.end_time) || '—'),
        h('div', { class: 'grow' }, h('b', null, s.title), s.bring ? h('div', { class: 'small' }, '🎒 ' + s.bring) : null)));
    }
  }
  if (!dayShifts.length && !dayEvents.length && !dayTasks.length && !daySchedule.length && !ctx.adult) {
    det.append(empty('Wolne! Nic nie zaplanowano.', '😎'));
  }
  if (ctx.adult) {
    det.append(h('div', { class: 'btn-row' },
      h('button', { class: 'btn primary', onclick: () => shiftForm(ctx, { day: selected }) }, '+ Dyżur'),
      h('button', { class: 'btn', onclick: () => eventForm(ctx, { day: selected }) }, '+ Wydarzenie')));
  }
  root.append(det);
  return root;
}
