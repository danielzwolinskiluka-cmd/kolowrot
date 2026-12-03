// Ekran „Dziś” – najważniejsze rzeczy na jednym ekranie.
import { h, today, addDays, weekday, fmtLong, relDay, fmtShort, timeRange, ago, avatar, section, attempt, empty } from '../ui.js';
import { shiftActions, takeShift, handoverSheet, handoverCard } from './shared.js';
import { taskRow } from './tasks.js';

export async function render(ctx) {
  const t = today();
  const tomorrow = addDays(t, 1);
  const q = [
    ctx.api.list('care_shifts', { gte: ['day', t], lte: ['day', addDays(t, 14)], order: 'day', order2: 'start_time' }),
    ctx.api.list('tasks', { eq: ['done', false], lte: ['due_date', addDays(t, 3)], order: 'due_date' }),
    ctx.api.list('events', { gte: ['day', t], lte: ['day', tomorrow], order: 'day', order2: 'start_time' }),
    ctx.api.list('schedule_items', { eq: ['weekday', weekday(t)], order: 'start_time' }),
  ];
  if (ctx.adult) {
    q.push(ctx.api.list('messages', { gte: ['created_at', new Date(Date.now() - 14 * 86400000).toISOString()], order: 'created_at', desc: true, limit: 100 }));
  }
  const [shifts, tasks, events, schedule, messages = []] = await Promise.all(q);

  const todayShifts = shifts.filter((s) => s.day === t);
  const tomorrowShifts = shifts.filter((s) => s.day === tomorrow);
  const root = h('div', { class: 'stack' });

  root.append(h('div', { class: 'hello' },
    h('h1', null, ctx.adult ? `Dzień dobry, ${ctx.me.name}` : `Cześć, ${ctx.me.name}! 👋`),
    h('p', { class: 'muted cap' }, fmtLong(t))));

  const hint = installHint(ctx);
  if (hint) root.append(hint);

  // --- Kto dziś opiekuje się dzieckiem
  const careCard = section(ctx.adult ? '🧡 Dziś opiekę ma' : '🧡 Dziś opiekuje się Tobą');
  if (!todayShifts.length) {
    careCard.append(h('p', { class: 'muted' }, 'Nikt nie jest wpisany na dziś.'));
    if (ctx.adult) careCard.append(h('button', { class: 'btn', onclick: () => ctx.go('kalendarz') }, '+ Wpisz dyżur w kalendarzu'));
  }
  for (const s of todayShifts) careCard.append(shiftLine(ctx, s, true));
  if (tomorrowShifts.length) {
    careCard.append(h('div', { class: 'sub' },
      h('span', { class: 'muted' }, 'Jutro: '),
      tomorrowShifts.map((s, i) => [i ? ', ' : '', h('b', null, ctx.person(s.caregiver_id).name), s.start_time ? ` (${timeRange(s.start_time, s.end_time)})` : ''])));
  } else if (ctx.adult) {
    careCard.append(h('div', { class: 'sub warn' }, '❗ Na jutro nikt nie jest jeszcze wpisany.'));
  }
  root.append(careCard);

  // --- Prośby o zastępstwo
  if (ctx.adult) {
    const swaps = shifts.filter((s) => s.swap_requested);
    if (swaps.length) {
      const card = section('🔁 Prośby o zastępstwo');
      card.classList.add('attention');
      for (const s of swaps) {
        const mine = s.caregiver_id === ctx.me.id;
        card.append(h('div', { class: 'row' },
          avatar(ctx.person(s.caregiver_id)),
          h('div', { class: 'grow' },
            h('b', null, mine ? 'Twoja prośba' : ctx.person(s.caregiver_id).name), ' · ', h('span', { class: 'cap' }, relDay(s.day)), ` (${fmtShort(s.day)}) `, timeRange(s.start_time, s.end_time),
            s.swap_note ? h('div', { class: 'muted small' }, s.swap_note) : null),
          mine
            ? h('button', { class: 'btn small', onclick: () => attempt(() => ctx.api.update('care_shifts', s.id, { swap_requested: false, swap_note: null }), 'Prośba anulowana').then(ctx.refresh) }, 'Anuluj')
            : h('button', { class: 'btn small primary', onclick: () => takeShift(ctx, s) }, 'Biorę')));
      }
      root.append(card);
    }
  }

  // --- Do zatwierdzenia (dziecko zgłosiło)
  if (ctx.adult) {
    const reported = tasks.filter((x) => x.child_reported);
    const all = reported.length ? reported : [];
    if (all.length) {
      const card = section('✋ Dziecko zgłosiło wykonanie');
      card.classList.add('attention');
      card.append(h('p', { class: 'muted small' }, 'Sprawdź i zatwierdź – dopiero wtedy zadanie jest oznaczone jako zrobione.'));
      all.forEach((x) => card.append(taskRow(ctx, x)));
      root.append(card);
    }
  }

  // --- Ostatnie przekazanie
  if (ctx.adult) {
    const handover = messages.find((m) => m.kind === 'handover');
    const amOnDuty = todayShifts.some((s) => s.caregiver_id === ctx.me.id);
    const card = section('🔄 Ostatnie przekazanie');
    if (handover) card.append(handoverCard(ctx, handover));
    else card.append(h('p', { class: 'muted' }, 'Brak notatek z ostatnich dni.'));
    card.append(h('button', {
      class: 'btn ' + (amOnDuty ? 'primary' : ''), onclick: () => handoverSheet(ctx),
    }, amOnDuty ? '✍️ Kończę dyżur – zostaw notatkę' : '✍️ Napisz notatkę z przekazania'));
    root.append(card);

    const important = messages.filter((m) => m.kind === 'important').slice(0, 3);
    if (important.length) {
      const imp = section('📌 Ważne (z czatu)');
      for (const m of important) {
        imp.append(h('div', { class: 'row' }, avatar(ctx.person(m.author_id)),
          h('div', { class: 'grow' }, h('div', null, m.body), h('div', { class: 'muted small' }, ago(m.created_at)))));
      }
      imp.append(h('button', { class: 'btn link', onclick: () => ctx.go('czat') }, 'Otwórz czat →'));
      root.append(imp);
    }
  }

  // --- Zadania na najbliższe dni
  const upcoming = tasks.filter((x) => !(ctx.adult && x.child_reported));
  const tcard = section(ctx.adult ? '📚 Zadania – najbliższe dni' : '📚 Twoje zadania');
  if (!upcoming.length) tcard.append(empty('Nic pilnego – wszystko zrobione!', '🎉'));
  upcoming.forEach((x) => tcard.append(taskRow(ctx, x)));
  tcard.append(h('button', { class: 'btn link', onclick: () => ctx.go('zadania') }, 'Wszystkie zadania →'));
  root.append(tcard);

  // --- Plan dnia
  const todaysEvents = events.filter((e) => e.day === t);
  const tomorrowEvents = events.filter((e) => e.day === tomorrow);
  if (schedule.length || todaysEvents.length || tomorrowEvents.length) {
    const pcard = section('🗓️ Plan na dziś');
    for (const s of schedule) {
      pcard.append(h('div', { class: 'row' },
        h('span', { class: 'time' }, timeRange(s.start_time, s.end_time) || '—'),
        h('div', { class: 'grow' }, h('b', null, s.title), s.place ? h('div', { class: 'muted small' }, '📍 ' + s.place) : null,
          s.bring ? h('div', { class: 'small' }, '🎒 Zabrać: ' + s.bring) : null)));
    }
    for (const e of todaysEvents) pcard.append(eventLine(e));
    if (!schedule.length && !todaysEvents.length) pcard.append(h('p', { class: 'muted' }, 'Nic szczególnego.'));
    if (tomorrowEvents.length) {
      pcard.append(h('div', { class: 'sub' }, h('span', { class: 'muted' }, 'Jutro: ')));
      tomorrowEvents.forEach((e) => pcard.append(eventLine(e)));
    }
    root.append(pcard);
  }

  return root;
}

function eventLine(e) {
  const icons = { doctor: '🩺', school: '🏫', activity: '⚽', other: '📌' };
  return h('div', { class: 'row' },
    h('span', { class: 'time' }, e.start_time ? e.start_time.slice(0, 5) : '—'),
    h('div', { class: 'grow' }, h('b', null, `${icons[e.kind] || '📌'} ${e.title}`),
      e.place ? h('div', { class: 'muted small' }, '📍 ' + e.place) : null,
      e.details ? h('div', { class: 'small' }, e.details) : null));
}

function shiftLine(ctx, s, big) {
  const p = ctx.person(s.caregiver_id);
  const mine = s.caregiver_id === ctx.me.id;
  return h('div', {
    class: 'row shift' + (ctx.adult ? ' tappable' : ''),
    onclick: ctx.adult ? () => shiftActions(ctx, s) : null,
    role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
  },
  avatar(p, big ? 'lg' : ''),
  h('div', { class: 'grow' },
    h('div', { class: 'big' }, p.name, mine && ctx.adult ? h('span', { class: 'badge' }, 'Ty') : null),
    h('div', { class: 'muted' }, timeRange(s.start_time, s.end_time) || 'cały dzień'),
    s.note ? h('div', { class: 'small' }, s.note) : null,
    s.swap_requested ? h('div', { class: 'small warn' }, '🔁 szuka zastępstwa') : null),
  ctx.adult ? h('span', { class: 'chev', 'aria-hidden': 'true' }, '›') : null);
}

function installHint(ctx) {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let dismissed = false;
  try { dismissed = localStorage.getItem('kolowrot-install-hint') === '1'; } catch { /* */ }
  if (standalone || dismissed) return null;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const card = h('section', { class: 'card hint' },
    h('h3', null, '📲 Dodaj do ekranu głównego'),
    h('p', null, ios
      ? 'W Safari dotknij przycisku Udostępnij (kwadrat ze strzałką) → „Do ekranu początk.”. Aplikacja będzie miała własną ikonkę, a powiadomienia zaczną działać.'
      : 'W Chrome dotknij ⋮ (prawy górny róg) → „Dodaj do ekranu głównego” lub „Zainstaluj aplikację”.'),
    h('button', {
      class: 'btn small', onclick: () => {
        try { localStorage.setItem('kolowrot-install-hint', '1'); } catch { /* */ }
        card.remove();
      },
    }, 'Zrobione / nie pokazuj'));
  return card;
}
