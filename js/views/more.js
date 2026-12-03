// Ekran „Więcej”: plan tygodnia, zasady, zdrowie i kontakty, zakupy, domownicy, ustawienia.
import { CONFIG } from '../../config.js';
import {
  h, sheet, attempt, ask, toast, timeRange, WEEKDAYS, avatar, empty, errorText, today, weekday, fmtShort, fmtLong, plural,
} from '../ui.js';
import { SCHOOL_YEARS, VOIVODESHIPS, menEntries, offDays, polishHolidays, schoolYearOf } from '../holidays.js';
import { pushSupported, pushState, enablePush, disablePush } from '../push.js';

const PAGES = [
  { id: 'plan', icon: '🗓️', title: 'Plan tygodnia', desc: 'Lekcje i zajęcia dodatkowe', render: planPage },
  { id: 'wolne', icon: '🏖️', title: 'Dni wolne od szkoły', desc: 'Ferie, przerwy świąteczne, święta', render: daysOffPage },
  { id: 'zasady', icon: '🤝', title: 'Wspólne zasady', desc: 'Ustalenia, których wszyscy się trzymamy', render: rulesPage },
  { id: 'zdrowie', icon: '🩺', title: 'Zdrowie i kontakty', desc: 'Leki, alergie, lekarze, telefony', render: infoPage },
  { id: 'zakupy', icon: '🛒', title: 'Do kupienia / zabrania', desc: 'Wspólna lista', render: shoppingPage, adultOnly: true },
  { id: 'domownicy', icon: '👨‍👩‍👦', title: 'Domownicy', desc: 'Kto korzysta z aplikacji', render: peoplePage },
  { id: 'ustawienia', icon: '⚙️', title: 'Ustawienia', desc: 'Powiadomienia, hasło, wylogowanie', render: settingsPage },
];

export async function render(ctx, [sub]) {
  const page = PAGES.find((p) => p.id === sub && (!p.adultOnly || ctx.adult));
  if (page) {
    const body = await page.render(ctx);
    return h('div', { class: 'stack' },
      h('div', { class: 'title-row' },
        h('button', { class: 'icon-btn', 'aria-label': 'Wstecz', onclick: () => ctx.go('wiecej') }, '‹'),
        h('h1', { class: 'grow' }, `${page.icon} ${page.title}`)),
      body);
  }
  return h('div', { class: 'stack' },
    h('h1', null, 'Więcej'),
    h('div', { class: 'card flush menu' }, PAGES.filter((p) => !p.adultOnly || ctx.adult).map((p) => h('a', { href: '#/wiecej/' + p.id, class: 'menu-item' },
      h('span', { class: 'menu-icon', 'aria-hidden': 'true' }, p.icon),
      h('span', { class: 'grow' }, h('b', null, p.title), h('small', { class: 'muted' }, p.desc)),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')))));
}

// ---------------------------------------------------------------------
// Plan tygodnia
// ---------------------------------------------------------------------
async function planPage(ctx) {
  const items = await ctx.api.list('schedule_items', { order: 'weekday', order2: 'start_time' });
  const root = h('div', { class: 'stack' });
  if (ctx.adult) {
    root.append(h('button', { class: 'btn primary', onclick: () => planForm(ctx) }, '+ Dodaj zajęcia / lekcję'));
    root.append(h('p', { class: 'muted small' },
      'Wpisz tu lekcje (np. Angielski wt i czw) i zajęcia dodatkowe. Przy dodawaniu zadania z tego przedmiotu aplikacja podpowie, w które dni je powtarzać.'));
  }
  if (!items.length) root.append(empty('Plan jest pusty. ' + (ctx.adult ? 'Dodaj lekcje i zajęcia dodatkowe.' : ''), '🗓️'));
  const todayWd = ((new Date().getDay() + 6) % 7) + 1;
  for (let wd = 1; wd <= 7; wd++) {
    const day = items.filter((i) => i.weekday === wd);
    if (!day.length) continue;
    root.append(h('section', { class: 'card' + (wd === todayWd ? ' today-card' : '') },
      h('div', { class: 'title-row' },
        h('h3', null, WEEKDAYS[wd - 1], wd === todayWd ? h('span', { class: 'badge' }, 'dziś') : null),
        ctx.adult ? h('button', { class: 'btn small', onclick: () => planCopyForm(ctx, null, day) }, '📄 Kopiuj dzień') : null),
      day.map((s) => h('div', {
        class: 'row' + (ctx.adult ? ' tappable' : ''), onclick: ctx.adult ? () => planForm(ctx, s) : null,
        role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
      },
      h('span', { class: 'time' }, timeRange(s.start_time, s.end_time) || '—'),
      h('div', { class: 'grow' }, h('b', null, s.title),
        s.place ? h('div', { class: 'small muted' }, '📍 ' + s.place) : null,
        s.bring ? h('div', { class: 'small' }, '🎒 Zabrać: ' + s.bring) : null)))));
  }
  return root;
}

function planForm(ctx, item) {
  return sheet({
    title: item ? 'Edytuj zajęcia' : 'Nowe zajęcia',
    intro: item ? null : 'Zaznacz wszystkie dni, w które są te zajęcia – np. Angielski we wtorek i czwartek dodasz za jednym razem.',
    fields: [
      { name: 'title', label: 'Nazwa', type: 'text', value: item?.title || '', required: true, placeholder: 'np. Angielski, Szkoła, Basen' },
      item
        ? { name: 'weekday', label: 'Dzień tygodnia', type: 'select', value: String(item.weekday), options: WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d })) }
        : { name: 'weekdays', label: 'W które dni', type: 'days', value: [], required: true },
      { name: 'start_time', label: 'Od', type: 'time', value: item?.start_time?.slice(0, 5) || '' },
      { name: 'end_time', label: 'Do', type: 'time', value: item?.end_time?.slice(0, 5) || '' },
      { name: 'place', label: 'Gdzie', type: 'text', value: item?.place || '' },
      { name: 'bring', label: 'Co zabrać', type: 'text', value: item?.bring || '', placeholder: 'np. strój na WF' },
    ],
    onSubmit: async (v) => {
      const row = { title: v.title, start_time: v.start_time, end_time: v.end_time, place: v.place, bring: v.bring };
      if (item) {
        await ctx.api.update('schedule_items', item.id, { ...row, weekday: Number(v.weekday) });
        toast('Zapisano');
      } else {
        await ctx.api.insert('schedule_items', v.weekdays.map((weekday) => ({ ...row, weekday })));
        toast(v.weekdays.length > 1 ? `Dodano na ${v.weekdays.length} dni` : 'Zapisano');
      }
      ctx.refresh();
    },
    actions: item ? [
      {
        label: '📄 Kopiuj na inny dzień',
        onClick: () => { planCopyForm(ctx, item); },
      },
      deleteAction(ctx, 'schedule_items', item.id, 'Usunąć te zajęcia?'),
    ] : [],
  });
}

/** Kopiuje jedne zajęcia (item) albo cały dzień (items) na inne dni tygodnia. */
function planCopyForm(ctx, item, items) {
  const source = items || [item];
  const fromDay = source[0].weekday;
  return sheet({
    title: items ? `Kopiuj cały dzień: ${WEEKDAYS[fromDay - 1]}` : `Kopiuj: ${item.title}`,
    intro: items
      ? `Skopiujesz ${items.length === 1 ? '1 pozycję' : items.length < 5 ? `${items.length} pozycje` : `${items.length} pozycji`} (${items.map((i) => i.title).join(', ')}).`
      : 'Te same godziny, miejsce i rzeczy do zabrania – na inne dni.',
    fields: [{ name: 'weekdays', label: 'Na które dni', type: 'days', value: [], required: true }],
    submitLabel: 'Kopiuj',
    onSubmit: async (v) => {
      const targets = v.weekdays.filter((d) => d !== fromDay);
      if (!targets.length) { toast('Wybierz inny dzień niż oryginał.', true); return false; }
      const rows = targets.flatMap((weekday) => source.map((s) => ({
        title: s.title, start_time: s.start_time, end_time: s.end_time, place: s.place, bring: s.bring, weekday,
      })));
      await ctx.api.insert('schedule_items', rows);
      toast(`Skopiowano (${rows.length})`);
      ctx.refresh();
    },
  });
}

// ---------------------------------------------------------------------
// Dni wolne od szkoły
// ---------------------------------------------------------------------
async function daysOffPage(ctx) {
  const t = today();
  const sy = schoolYearOf(t);
  const [y1, y2] = sy.split('/');
  const from = `${y1}-09-01`;
  const to = `${y2}-08-31`;
  const rows = (await ctx.api.list('days_off', { order: 'start_day' })).filter((r) => r.end_day >= from);
  const root = h('div', { class: 'stack' });
  root.append(h('p', { class: 'muted' },
    'Zadania powtarzające się co tydzień nie będą tworzone na te dni. Święta ustawowe aplikacja zna sama.'));

  // Wczytanie kalendarza MEN
  if (ctx.adult && SCHOOL_YEARS[sy]) {
    const loaded = rows.some((r) => r.kind === 'break');
    let saved = 'wielkopolskie';
    try { saved = localStorage.getItem('kolowrot-region') || saved; } catch { /* */ }
    const region = h('select', { 'aria-label': 'Województwo' },
      h('option', { value: '' }, '— wybierz województwo —'),
      VOIVODESHIPS.map((v) => h('option', { value: v, selected: v === saved }, v)));
    root.append(h('section', { class: 'card' + (loaded ? '' : ' hint') },
      h('h3', null, `📅 Kalendarz roku szkolnego ${sy}`),
      h('p', { class: 'small' }, loaded
        ? '✅ Wczytany. Możesz wczytać ponownie (np. po zmianie województwa) – poprzednie ferie i przerwy zostaną zastąpione.'
        : 'Wczytaj terminy ferii zimowych, przerw świątecznych i wakacji z kalendarza MEN.'),
      h('div', { class: 'composer-row' }, region,
        h('button', {
          class: 'btn primary', onclick: async () => {
            if (!region.value) return toast('Wybierz województwo', true);
            try { localStorage.setItem('kolowrot-region', region.value); } catch { /* */ }
            await attempt(async () => {
              await ctx.api.removeWhere('days_off', { eq: [['kind', 'break']], gte: ['start_day', from], lte: ['start_day', to] });
              await ctx.api.insert('days_off', menEntries(sy, region.value));
            }, 'Wczytano kalendarz szkolny');
            await cleanupSeries(ctx, from, to);
            ctx.refresh();
          },
        }, 'Wczytaj'))));
  }

  // Lista wpisów
  const list = h('section', { class: 'card' }, h('h3', null, 'Ferie, przerwy i inne dni wolne'));
  if (!rows.length) list.append(h('p', { class: 'muted' }, 'Brak wpisów.'));
  for (const r of rows) {
    list.append(h('div', {
      class: 'row' + (ctx.adult ? ' tappable' : ''), onclick: ctx.adult ? () => dayOffForm(ctx, r) : null,
      role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
    },
    h('span', { 'aria-hidden': 'true' }, r.title.startsWith('Ferie') || r.title === 'Wakacje' ? '🏖️' : r.kind === 'break' ? '🎄' : '📌'),
    h('div', { class: 'grow' }, h('b', null, r.title),
      h('div', { class: 'small muted' }, r.start_day === r.end_day ? fmtLong(r.start_day) : `${fmtShort(r.start_day)} – ${fmtShort(r.end_day)}`))));
  }
  if (ctx.adult) list.append(h('button', { class: 'btn', onclick: () => dayOffForm(ctx) }, '+ Dodaj dzień wolny (np. dyrektorski)'));
  root.append(list);

  // Święta ustawowe w dni robocze
  const hol = [...polishHolidays(Number(y1)), ...polishHolidays(Number(y2))]
    .filter(([d]) => d >= from && d <= to && weekday(d) <= 5)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  root.append(h('section', { class: 'card' },
    h('h3', null, '🇵🇱 Święta (uwzględniane automatycznie)'),
    hol.map(([d, name]) => h('div', { class: 'row' },
      h('span', { class: 'time' }, fmtShort(d)), h('div', { class: 'grow' }, name)))));
  return root;
}

function dayOffForm(ctx, r) {
  return sheet({
    title: r ? 'Dzień wolny' : 'Nowy dzień wolny',
    intro: r ? null : 'Np. dzień dyrektorski, wycieczka klasowa, rekolekcje. Jeden dzień – wpisz tę samą datę dwa razy.',
    fields: [
      { name: 'title', label: 'Nazwa', type: 'text', value: r?.title || '', required: true, placeholder: 'np. Dzień wolny (dyrektorski)' },
      {
        name: 'start_day', label: 'Od', type: 'date', value: r?.start_day || today(), required: true,
        onChange: (v, set) => { if (!v.end_day || v.end_day < v.start_day) set('end_day', v.start_day); },
      },
      { name: 'end_day', label: 'Do (włącznie)', type: 'date', value: r?.end_day || today(), required: true },
    ],
    onSubmit: async (v) => {
      if (v.end_day < v.start_day) { toast('Data „Do” nie może być przed „Od”.', true); return false; }
      if (r) await ctx.api.update('days_off', r.id, v);
      else await ctx.api.insert('days_off', { ...v, kind: 'other' });
      toast('Zapisano');
      await cleanupSeries(ctx, v.start_day, v.end_day);
      ctx.refresh();
    },
    actions: r ? [deleteAction(ctx, 'days_off', r.id, 'Usunąć ten wpis? (Usunięte wcześniej zadania nie wrócą same.)')] : [],
  });
}

/** Proponuje usunięcie powtarzających się zadań, które wypadają w dni wolne. */
async function cleanupSeries(ctx, from, to) {
  const start = from > today() ? from : today();
  const [tasks, rows] = await Promise.all([
    ctx.api.list('tasks', { eq: ['done', false], gte: ['due_date', start], lte: ['due_date', to] }),
    ctx.api.list('days_off'),
  ]);
  const off = offDays(rows, start, to);
  const hits = tasks.filter((x) => x.series_id && off.has(x.due_date));
  if (!hits.length) return;
  const n = plural(hits.length, 'powtarzające się zadanie', 'powtarzające się zadania', 'powtarzających się zadań');
  if (!(await ask(`${n} wypada w dni wolne (np. ${fmtShort(hits[0].due_date)}: ${off.get(hits[0].due_date)}). Usunąć je?`))) return;
  await attempt(async () => {
    for (const x of hits) await ctx.api.remove('tasks', x.id);
  }, `Usunięto: ${plural(hits.length, 'zadanie', 'zadania', 'zadań')}`);
}

// ---------------------------------------------------------------------
// Zasady
// ---------------------------------------------------------------------
async function rulesPage(ctx) {
  const rules = await ctx.api.list('rules', { order: 'created_at' });
  const root = h('div', { class: 'stack' });
  root.append(h('p', { class: 'muted' }, ctx.adult
    ? 'Spiszcie, na co się umawiacie – żeby u każdego obowiązywało to samo. Zasady oznaczone 👀 widzi też dziecko.'
    : 'Zasady, na które się umówiliśmy. 🤝'));
  if (ctx.adult) root.append(h('button', { class: 'btn primary', onclick: () => ruleForm(ctx) }, '+ Dodaj zasadę'));
  if (!rules.length) root.append(empty('Brak spisanych zasad.', '🤝'));
  rules.forEach((r, i) => root.append(h('section', {
    class: 'card rule' + (ctx.adult ? ' tappable' : ''), onclick: ctx.adult ? () => ruleForm(ctx, r) : null,
    role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
  },
  h('div', { class: 'row' }, h('span', { class: 'rule-num' }, String(i + 1)),
    h('div', { class: 'grow' }, h('b', null, r.title), r.details ? h('p', { class: 'small' }, r.details) : null,
      ctx.adult ? h('div', { class: 'small muted' }, r.for_child ? '👀 widzi dziecko' : '🔒 tylko dorośli') : null)))));
  return root;
}

function ruleForm(ctx, r) {
  return sheet({
    title: r ? 'Edytuj zasadę' : 'Nowa zasada',
    fields: [
      { name: 'title', label: 'Zasada', type: 'text', value: r?.title || '', required: true, placeholder: 'np. Tablet max 1 h dziennie' },
      { name: 'details', label: 'Szczegóły', type: 'textarea', value: r?.details || '' },
      { name: 'for_child', label: 'Widoczna dla dziecka', type: 'checkbox', value: r ? r.for_child : true },
    ],
    onSubmit: async (v) => {
      if (r) await ctx.api.update('rules', r.id, v);
      else await ctx.api.insert('rules', v);
      toast('Zapisano');
      ctx.refresh();
    },
    actions: r ? [deleteAction(ctx, 'rules', r.id, 'Usunąć tę zasadę?')] : [],
  });
}

// ---------------------------------------------------------------------
// Zdrowie i kontakty
// ---------------------------------------------------------------------
const CATS = [
  { value: 'allergy', label: '⚠️ Alergie' },
  { value: 'meds', label: '💊 Leki' },
  { value: 'doctor', label: '🩺 Lekarze' },
  { value: 'contact', label: '📞 Kontakty' },
  { value: 'other', label: '📋 Inne' },
];

async function infoPage(ctx) {
  const items = await ctx.api.list('info_items', { order: 'created_at' });
  const root = h('div', { class: 'stack' });
  if (ctx.adult) root.append(h('button', { class: 'btn primary', onclick: () => infoForm(ctx) }, '+ Dodaj informację'));
  if (!items.length) root.append(empty('Brak wpisów. Dodaj alergie, leki, numery do lekarza i szkoły.', '🩺'));
  for (const c of CATS) {
    const list = items.filter((i) => i.category === c.value);
    if (!list.length) continue;
    root.append(h('section', { class: 'card' }, h('h3', null, c.label), list.map((i) => h('div', {
      class: 'row' + (ctx.adult ? ' tappable' : ''), onclick: ctx.adult ? () => infoForm(ctx, i) : null,
      role: ctx.adult ? 'button' : null, tabindex: ctx.adult ? 0 : null,
    },
    h('div', { class: 'grow' }, h('b', null, i.title), i.details ? h('div', { class: 'small' }, i.details) : null,
      ctx.adult && i.for_child ? h('div', { class: 'small muted' }, '👀 widzi dziecko') : null),
    i.phone ? h('a', { class: 'btn small', href: 'tel:' + i.phone.replace(/[^\d+]/g, ''), onclick: (e) => e.stopPropagation() }, '📞 ' + i.phone) : null))));
  }
  return root;
}

function infoForm(ctx, i) {
  return sheet({
    title: i ? 'Edytuj' : 'Nowa informacja',
    fields: [
      { name: 'category', label: 'Kategoria', type: 'chips', options: CATS, value: i?.category || 'contact' },
      { name: 'title', label: 'Nazwa', type: 'text', value: i?.title || '', required: true, placeholder: 'np. Pediatra – dr Kowalska' },
      { name: 'details', label: 'Szczegóły', type: 'textarea', value: i?.details || '', placeholder: 'np. dawkowanie, godziny przyjęć' },
      { name: 'phone', label: 'Telefon', type: 'tel', value: i?.phone || '', inputmode: 'tel' },
      { name: 'for_child', label: 'Widoczne dla dziecka', type: 'checkbox', value: i ? i.for_child : false },
    ],
    onSubmit: async (v) => {
      if (i) await ctx.api.update('info_items', i.id, v);
      else await ctx.api.insert('info_items', v);
      toast('Zapisano');
      ctx.refresh();
    },
    actions: i ? [deleteAction(ctx, 'info_items', i.id, 'Usunąć ten wpis?')] : [],
  });
}

// ---------------------------------------------------------------------
// Zakupy / do zabrania
// ---------------------------------------------------------------------
async function shoppingPage(ctx) {
  const items = await ctx.api.list('shopping_items', { order: 'created_at' });
  const input = h('input', { type: 'text', placeholder: 'Co trzeba kupić lub zabrać?', 'aria-label': 'Nowa pozycja', enterkeyhint: 'done' });
  const add = async () => {
    const title = input.value.trim();
    if (!title) return;
    await attempt(() => ctx.api.insert('shopping_items', { title }));
    input.value = '';
    input.blur();
    ctx.refresh();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && add());
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const row = (i) => h('div', { class: 'row task' + (i.done ? ' done' : '') },
    h('button', {
      class: 'check-btn' + (i.done ? ' on' : ''), 'aria-label': i.done ? 'Odznacz' : 'Kupione / zabrane',
      onclick: async () => { await attempt(() => ctx.api.update('shopping_items', i.id, { done: !i.done })); ctx.refresh(); },
    }, i.done ? '✔' : ''),
    h('div', { class: 'grow' }, i.title, h('div', { class: 'small muted' }, 'dodał(a): ' + ctx.person(i.added_by).name)),
    h('button', {
      class: 'icon-btn', 'aria-label': 'Usuń',
      onclick: async () => { await attempt(() => ctx.api.remove('shopping_items', i.id)); ctx.refresh(); },
    }, '✕'));
  return h('div', { class: 'stack' },
    h('div', { class: 'card' }, h('div', { class: 'composer-row' }, input, h('button', { class: 'btn primary', onclick: add }, 'Dodaj'))),
    h('section', { class: 'card' }, open.length ? open.map(row) : h('p', { class: 'muted' }, 'Lista jest pusta. 👌')),
    done.length ? h('section', { class: 'card' }, h('h3', null, 'Załatwione'), done.map(row),
      h('button', {
        class: 'btn small', onclick: async () => {
          for (const i of done) await ctx.api.remove('shopping_items', i.id);
          toast('Wyczyszczono');
          ctx.refresh();
        },
      }, 'Usuń załatwione')) : null);
}

// ---------------------------------------------------------------------
// Domownicy
// ---------------------------------------------------------------------
const COLORS = ['#e4572e', '#2e86de', '#17a589', '#8e44ad', '#f39c12', '#d81b60', '#5d6d7e', '#27ae60'];

async function peoplePage(ctx) {
  await ctx.reloadPeople();
  return h('div', { class: 'stack' },
    h('section', { class: 'card' }, ctx.people.map((p) => h('div', { class: 'row' },
      avatar(p),
      h('div', { class: 'grow' }, h('b', null, p.name, p.id === ctx.me.id ? h('span', { class: 'badge' }, 'Ty') : null),
        h('div', { class: 'small muted' }, p.role === 'adult' ? 'dorosły' : 'dziecko'))))),
    h('button', {
      class: 'btn', onclick: () => sheet({
        title: 'Mój profil',
        fields: [
          { name: 'name', label: 'Imię / jak Cię nazywać', type: 'text', value: ctx.me.name, required: true },
          { name: 'color', label: 'Mój kolor w kalendarzu', type: 'color', value: ctx.me.color, options: COLORS.map((c) => ({ value: c, label: c })) },
        ],
        onSubmit: async (v) => {
          await ctx.api.updateProfile({ name: v.name.slice(0, 40), color: v.color });
          Object.assign(ctx.me, v);
          await ctx.reloadPeople();
          toast('Zapisano');
          location.reload();
        },
      }),
    }, '✏️ Zmień moje imię lub kolor'),
    h('p', { class: 'muted small' }, 'Nowa osoba dołącza sama: otwiera aplikację, zakłada konto i wpisuje kod rodziny.'));
}

// ---------------------------------------------------------------------
// Ustawienia
// ---------------------------------------------------------------------
async function settingsPage(ctx) {
  const root = h('div', { class: 'stack' });

  // Powiadomienia
  const pushCard = h('section', { class: 'card' }, h('h3', null, '🔔 Powiadomienia'));
  const state = ctx.api.demo ? 'demo' : await pushState().catch(() => 'unsupported');
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const info = {
    demo: 'W trybie pokazowym powiadomienia są wyłączone.',
    unsupported: ios && !standalone
      ? 'Na iPhonie powiadomienia działają tylko po dodaniu aplikacji do ekranu głównego (Safari → Udostępnij → „Do ekranu początk.”). Potem otwórz ją z ikonki.'
      : 'Ta przeglądarka nie obsługuje powiadomień. Spróbuj w Chrome (Android) lub Safari (iPhone).',
    denied: 'Powiadomienia są zablokowane w ustawieniach telefonu/przeglądarki dla tej strony. Odblokuj je tam, a potem wróć tutaj.',
    off: ctx.adult
      ? 'Włącz, aby dostawać: przypomnienie o jutrzejszym dyżurze, sprawdzianach, prośby o zastępstwo i nowe wiadomości z czatu.'
      : 'Włącz, aby dostawać przypomnienia o sprawdzianach i o tym, kto Cię jutro odbiera.',
    on: '✅ Powiadomienia są włączone na tym telefonie.',
  }[state];
  pushCard.append(h('p', null, info));
  if (state === 'off') {
    pushCard.append(h('button', {
      class: 'btn primary', onclick: async (e) => {
        e.target.disabled = true;
        try {
          await enablePush(ctx.api);
          toast('Powiadomienia włączone 🔔');
          ctx.refresh();
        } catch (err) {
          toast(errorText(err), true);
          e.target.disabled = false;
        }
      },
    }, 'Włącz powiadomienia'));
  }
  if (state === 'on') {
    pushCard.append(h('div', { class: 'btn-row' },
      h('button', {
        class: 'btn', onclick: async () => {
          const n = await attempt(() => ctx.api.testPush());
          if (!n) toast('Nie udało się wysłać – spróbuj wyłączyć i włączyć powiadomienia.', true);
        },
      }, 'Wyślij próbne'),
      h('button', { class: 'btn', onclick: async () => { await attempt(() => disablePush(ctx.api), 'Wyłączono'); ctx.refresh(); } }, 'Wyłącz')));
  }
  root.append(pushCard);

  // Konto
  root.append(h('section', { class: 'card' },
    h('h3', null, '👤 Konto'),
    h('p', null, 'Zalogowano jako ', h('b', null, ctx.me.name), ctx.adult ? ' (dorosły)' : ' (dziecko)'),
    h('p', { class: 'small' }, 'Twój login: ', h('b', null, String(ctx.api.email() || '').replace('@kolowrot.invalid', ''))),
    h('div', { class: 'btn-row' },
      ctx.api.demo ? null : h('button', {
        class: 'btn', onclick: () => sheet({
          title: 'Zmiana hasła',
          fields: [{ name: 'password', label: 'Nowe hasło (min. 6 znaków)', type: 'password', required: true, autocomplete: 'new-password' }],
          onSubmit: async (v) => {
            if (v.password.length < 6) { toast('Hasło musi mieć co najmniej 6 znaków.', true); return false; }
            await ctx.api.changePassword(v.password);
            toast('Hasło zmienione');
          },
        }),
      }, 'Zmień hasło'),
      h('button', {
        class: 'btn danger', onclick: async () => {
          if (!(await ask('Wylogować się z tego telefonu?'))) return;
          if (!ctx.api.demo) await disablePush(ctx.api).catch(() => {});
          ctx.logout();
        },
      }, 'Wyloguj'))));

  root.append(h('section', { class: 'card' },
    h('h3', null, '📲 Aplikacja na telefonie'),
    h('p', { class: 'small' }, ios
      ? 'iPhone: otwórz tę stronę w Safari → przycisk Udostępnij → „Do ekranu początk.”.'
      : 'Android: w Chrome dotknij ⋮ → „Dodaj do ekranu głównego” / „Zainstaluj aplikację”.'),
    h('p', { class: 'small muted' }, `${CONFIG.APP_NAME} · wersja 1.0`)));
  return root;
}

function deleteAction(ctx, table, id, question) {
  return {
    label: '🗑️ Usuń', class: 'danger',
    onClick: async () => {
      if (!(await ask(question))) return false;
      await ctx.api.remove(table, id);
      toast('Usunięto');
      ctx.refresh();
    },
  };
}
