// Kołowrot – start aplikacji, logowanie, nawigacja.
import { CONFIG } from '../config.js';
import { createApi, DEMO } from './api.js';
import { h, toast, errorText, attempt } from './ui.js';
import * as todayView from './views/today.js';
import * as calendarView from './views/calendar.js';
import * as tasksView from './views/tasks.js';
import * as chatView from './views/chat.js';
import * as moreView from './views/more.js';

const app = document.getElementById('app');
const NAV = [
  { route: 'dzis', label: 'Dziś', icon: '🏠', view: todayView },
  { route: 'kalendarz', label: 'Kalendarz', icon: '📅', view: calendarView },
  { route: 'zadania', label: 'Zadania', icon: '📚', view: tasksView },
  { route: 'czat', label: 'Czat', icon: '💬', view: chatView, adultOnly: true },
  { route: 'wiecej', label: 'Więcej', icon: '☰', view: moreView },
];

const ctx = {
  api: null,
  me: null,
  people: [],
  person(id) {
    return this.people.find((p) => p.id === id) || { name: 'Ktoś', color: '#999' };
  },
  get adult() { return this.me?.role === 'adult'; },
  go(route) { location.hash = '#/' + route; },
  refresh: () => renderRoute(true),
  reloadPeople: async () => { ctx.people = await ctx.api.list('profiles', { order: 'created_at' }); },
};

let subscribed = false;

// ---------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------
async function boot() {
  document.title = CONFIG.APP_NAME;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
  }
  try {
    ctx.api = await createApi();
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('div', { class: 'auth' },
      h('h1', null, CONFIG.APP_NAME),
      h('p', null, 'Nie udało się połączyć. Sprawdź internet i odśwież stronę.'),
      h('button', { class: 'btn primary block', onclick: () => location.reload() }, 'Odśwież')));
    return;
  }
  const userId = await ctx.api.session();
  if (!userId) return showAuth();
  await afterLogin();
}

async function afterLogin() {
  let profile;
  try {
    profile = await ctx.api.myProfile();
  } catch (e) {
    toast(errorText(e), true);
  }
  if (!profile) return showJoin();
  ctx.me = profile;
  await ctx.reloadPeople();
  if (!subscribed) {
    subscribed = true;
    ctx.api.onChange(onDataChange);
  }
  showMain();
}

// ---------------------------------------------------------------------
// Logowanie / rejestracja / dołączenie do rodziny
// ---------------------------------------------------------------------
// Supabase wymaga adresu e-mail, więc login zamieniamy na techniczny adres
// „login@kolowrot.invalid”. Domena .invalid nigdy nie istnieje – nie trafi tam żadna poczta.
const LOGIN_DOMAIN = 'kolowrot.invalid';
const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

/** „Babcia Ola” → „babcia.ola”; zwraca null, gdy login jest niepoprawny. */
export function normalizeLogin(raw) {
  const s = String(raw || '').trim().toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => PL[c])
    .replace(/\s+/g, '.');
  if (s.includes('@')) return s; // stary sposób – pełny adres e-mail
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(s) ? s : null;
}
function loginToEmail(login) {
  return login.includes('@') ? login : `${login}@${LOGIN_DOMAIN}`;
}
export function emailToLogin(email) {
  return String(email || '').replace(`@${LOGIN_DOMAIN}`, '');
}
function loginErrorText(err) {
  const m = String(err?.message || err || '');
  if (/Invalid login credentials/i.test(m)) return 'Zły login lub hasło.';
  if (/already registered|already been registered|already exists/i.test(m)) return 'Ten login jest już zajęty – wybierz inny albo zaloguj się.';
  if (/email.*invalid|invalid.*email|validate email/i.test(m)) return 'Tego loginu nie da się użyć – spróbuj innego.';
  return errorText(err);
}
function showAuth(mode = 'login') {
  const login = h('input', {
    type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: false,
    required: true, id: 'login', maxLength: 30, placeholder: mode === 'register' ? 'np. babcia, tata, wujek, kuba' : '',
  });
  const pass = h('input', { type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true, id: 'pass', minLength: 6 });
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, mode === 'login' ? 'Zaloguj się' : 'Załóż konto');
  const form = h('form', {
    class: 'sheet-form',
    onsubmit: async (e) => {
      e.preventDefault();
      const user = normalizeLogin(login.value);
      if (!user) {
        toast('Login: 3–30 znaków – litery, cyfry, kropka, myślnik lub podkreślnik.', true);
        login.focus();
        return;
      }
      if (pass.value.length < 6) {
        toast('Hasło musi mieć co najmniej 6 znaków.', true);
        pass.focus();
        return;
      }
      btn.disabled = true;
      try {
        if (mode === 'login') await ctx.api.signIn(loginToEmail(user), pass.value);
        else await ctx.api.signUp(loginToEmail(user), pass.value);
        await afterLogin();
      } catch (err) {
        toast(loginErrorText(err), true);
      } finally {
        btn.disabled = false;
      }
    },
  },
  h('div', { class: 'field' }, h('label', { for: 'login' }, 'Login'), login,
    mode === 'register' ? h('small', null, 'Wymyśl krótki login – będziesz go wpisywać przy logowaniu.') : null),
  h('div', { class: 'field' }, h('label', { for: 'pass' }, 'Hasło'), pass,
    mode === 'register' ? h('small', null, 'Co najmniej 6 znaków. Zapamiętaj je!') : null),
  btn);

  app.replaceChildren(h('main', { class: 'auth' },
    h('img', { src: 'icons/icon-192.png', alt: '', class: 'auth-logo', width: 88, height: 88 }),
    h('h1', null, CONFIG.APP_NAME),
    h('p', { class: 'muted' }, 'Wspólny kalendarz opieki, zadania i czat rodziny.'),
    h('div', { class: 'tabs' },
      h('button', { class: 'tab' + (mode === 'login' ? ' on' : ''), onclick: () => showAuth('login') }, 'Logowanie'),
      h('button', { class: 'tab' + (mode === 'register' ? ' on' : ''), onclick: () => showAuth('register') }, 'Nowe konto')),
    form,
    mode === 'register'
      ? h('p', { class: 'muted small' }, 'Po założeniu konta poprosimy o kod rodziny – dostaniesz go od osoby, która skonfigurowała aplikację.')
      : h('p', { class: 'muted small' }, 'Pierwszy raz? Wybierz „Nowe konto”.')));
}

function showJoin() {
  const name = h('input', { id: 'name', autocomplete: 'nickname', placeholder: 'np. Babcia, Tata, Wujek, Kuba', maxLength: 40 });
  const code = h('input', { id: 'code', autocomplete: 'off', autocapitalize: 'off' });
  const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Dołącz');
  app.replaceChildren(h('main', { class: 'auth' },
    h('h1', null, 'Witaj! 👋'),
    h('p', null, 'Jeszcze dwa pola. Kod rodziny decyduje, czy konto jest dla dorosłego, czy dla dziecka.'),
    h('form', {
      class: 'sheet-form',
      onsubmit: async (e) => {
        e.preventDefault();
        if (!name.value.trim() || !code.value.trim()) return toast('Uzupełnij oba pola', true);
        btn.disabled = true;
        try {
          await ctx.api.join(code.value.trim(), name.value.trim());
          await afterLogin();
        } catch (err) {
          toast(errorText(err), true);
        } finally {
          btn.disabled = false;
        }
      },
    },
    h('div', { class: 'field' }, h('label', { for: 'name' }, 'Jak Cię nazywać?'), name),
    h('div', { class: 'field' }, h('label', { for: 'code' }, 'Kod rodziny'), code),
    btn),
    h('button', { class: 'btn link', onclick: async () => { await ctx.api.signOut(); showAuth(); } }, 'Wyloguj')));
}

// ---------------------------------------------------------------------
// Główny układ
// ---------------------------------------------------------------------
let content, nav, currentView, currentRoute, pendingRefresh = false;

function showMain() {
  content = h('main', { id: 'content', tabindex: '-1' });
  nav = h('nav', { class: 'bottom-nav', 'aria-label': 'Menu główne' });
  const header = h('header', { class: 'top' },
    h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 28, height: 28 }), CONFIG.APP_NAME),
    h('button', {
      class: 'me-chip', onclick: () => ctx.go('wiecej/ustawienia'), 'aria-label': 'Ustawienia konta',
    }, h('span', { class: 'avatar sm', style: { background: ctx.me.color } }, ctx.me.name.slice(0, 1).toUpperCase()), ctx.me.name));
  const demoBar = DEMO ? demoBanner() : null;
  app.replaceChildren(...[demoBar, header, content, nav].filter(Boolean));
  document.body.classList.toggle('is-child', !ctx.adult);
  window.onhashchange = () => renderRoute(false);
  content.addEventListener('focusout', () => {
    if (pendingRefresh) setTimeout(() => !isTyping() && renderRoute(true), 50);
  });
  if (!location.hash) location.replace('#/dzis');
  renderRoute(false);
}

function demoBanner() {
  const sel = h('select', {
    'aria-label': 'Przełącz osobę (tryb pokazowy)',
    onchange: () => { ctx.api.switchUser(sel.value); location.reload(); },
  });
  ctx.people.forEach((p) => sel.append(h('option', { value: p.id, selected: p.id === ctx.me.id }, `${p.name}${p.role === 'child' ? ' (dziecko)' : ''}`)));
  return h('div', { class: 'demo-bar' },
    h('span', null, '👀 Tryb pokazowy – oglądasz jako:'), sel,
    h('button', {
      class: 'btn tiny', onclick: () => {
        if (confirm('Przywrócić przykładowe dane?')) { ctx.api.reset(); location.reload(); }
      },
    }, '↺'));
}

function renderNav(route) {
  const items = NAV.filter((n) => !n.adultOnly || ctx.adult);
  nav.replaceChildren(...items.map((n) => h('a', {
    href: '#/' + n.route, class: 'nav-item' + (route === n.route ? ' on' : ''),
    'aria-current': route === n.route ? 'page' : null,
  }, h('span', { class: 'nav-icon', 'aria-hidden': 'true' }, n.icon), h('span', null, n.label))));
}

function isTyping() {
  const a = document.activeElement;
  return a && content?.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
}

async function renderRoute(isRefresh) {
  const [route, ...rest] = (location.hash.replace(/^#\/?/, '') || 'dzis').split('/');
  const entry = NAV.find((n) => n.route === route && (!n.adultOnly || ctx.adult)) || NAV[0];
  if (entry.route !== route) history.replaceState(null, '', '#/' + entry.route);
  renderNav(entry.route);

  if (isRefresh && currentRoute === location.hash) {
    if (entry.view.update) {
      await entry.view.update(ctx).catch(console.error);
      return;
    }
    if (isTyping()) { pendingRefresh = true; return; }
  }
  pendingRefresh = false;
  const keepScroll = isRefresh && currentRoute === location.hash ? window.scrollY : 0;
  currentRoute = location.hash;
  currentView = entry.view;
  try {
    const node = await entry.view.render(ctx, rest);
    if (currentView !== entry.view) return;
    content.replaceChildren(node);
    content.dataset.route = entry.route;
    window.scrollTo(0, keepScroll);
    if (entry.view.mounted) entry.view.mounted(ctx, isRefresh);
  } catch (e) {
    console.error(e);
    content.replaceChildren(h('div', { class: 'card' },
      h('p', null, '⚠️ ' + errorText(e)),
      h('button', { class: 'btn', onclick: () => renderRoute(false) }, 'Spróbuj ponownie')));
  }
}

let refreshTimer;
function onDataChange(table) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    if (table === 'profiles') await ctx.reloadPeople();
    renderRoute(true);
  }, 300);
}

// Po powrocie do aplikacji (telefon z kieszeni) – odśwież dane
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ctx.me) renderRoute(true);
});

// Dostęp dla ekranów „Więcej → Ustawienia”
ctx.logout = async () => {
  await attempt(() => ctx.api.signOut());
  ctx.me = null;
  window.onhashchange = null;
  history.replaceState(null, '', location.pathname);
  document.body.classList.remove('is-child', 'chat-open');
  showAuth();
};

boot();
