// Drobne narzędzia do budowania interfejsu (bez zewnętrznych bibliotek).

/** Tworzy element DOM. Tekst zawsze trafia jako textContent (bezpieczne). */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && k !== 'list' && k !== 'form') {
        try { el[k] = v; } catch { el.setAttribute(k, v); }
      } else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// ---------------------------------------------------------------------
// Daty (format 'YYYY-MM-DD', zawsze w czasie lokalnym telefonu)
// ---------------------------------------------------------------------
const DAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const DAYS_SHORT = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
export const WEEKDAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'];
export const WEEKDAYS_SHORT = ['pn', 'wt', 'śr', 'czw', 'pt', 'sob', 'nd'];
const DAY_OPTIONS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map((label, i) => ({ value: i + 1, label, full: WEEKDAYS[i] }));

export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const today = () => iso(new Date());
export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function diffDays(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}
/** 1 = poniedziałek … 7 = niedziela */
export function weekday(s) {
  return ((parse(s).getDay() + 6) % 7) + 1;
}
export function fmtLong(s) {
  const d = parse(s);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}
export function fmtShort(s) {
  const d = parse(s);
  return `${DAYS_SHORT[d.getDay()]} ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}
export function relDay(s) {
  const n = diffDays(today(), s);
  if (n === 0) return 'dziś';
  if (n === 1) return 'jutro';
  if (n === 2) return 'pojutrze';
  if (n === -1) return 'wczoraj';
  if (n > 2 && n < 7) return `za ${n} dni`;
  if (n < -1 && n > -7) return `${-n} dni temu`;
  return fmtShort(s);
}
/** Odmiana: plural(2, 'zadanie', 'zadania', 'zadań') → '2 zadania' */
export function plural(n, one, few, many) {
  const word = n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
  return `${n} ${word}`;
}
export const time = (t) => (t ? t.slice(0, 5) : '');
export function timeRange(a, b) {
  if (!a) return '';
  return b ? `${time(a)}–${time(b)}` : `od ${time(a)}`;
}
export function ago(ts) {
  const d = new Date(ts);
  const sec = (Date.now() - d) / 1000;
  if (sec < 60) return 'przed chwilą';
  if (sec < 3600) return `${Math.floor(sec / 60)} min temu`;
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = iso(d);
  if (day === today()) return `dziś ${hm}`;
  if (day === addDays(today(), -1)) return `wczoraj ${hm}`;
  return `${fmtShort(day)} ${hm}`;
}
export function clock(ts) {
  const d = new Date(ts);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------
// Komunikaty i okna
// ---------------------------------------------------------------------
let toastTimer;
export function toast(msg, isError = false) {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = msg;
  el.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ''), isError ? 5000 : 2500);
}

export function errorText(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'Zły e-mail lub hasło.';
  if (/already registered|already been registered/i.test(m)) return 'Ten e-mail jest już zarejestrowany – zaloguj się.';
  if (/at least 6|Password should/i.test(m)) return 'Hasło musi mieć co najmniej 6 znaków.';
  if (/Email not confirmed/i.test(m)) return 'E-mail niepotwierdzony. Wyłącz potwierdzanie e-maili w Supabase (instrukcja, krok 3).';
  if (/valid email|invalid format|Unable to validate email/i.test(m)) return 'Nieprawidłowy adres e-mail.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Brak połączenia z internetem.';
  if (/row-level security|permission denied/i.test(m)) return 'Brak uprawnień do tej operacji.';
  return m || 'Coś poszło nie tak.';
}

/** Wykonuje akcję i pokazuje błąd w dymku. */
export async function attempt(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    console.error(e);
    toast(errorText(e), true);
    throw e;
  }
}

/**
 * Wysuwany od dołu formularz.
 * fields: [{ name, label, type: text|textarea|date|time|select|chips|checkbox|color,
 *            value, options: [{value,label}], required, placeholder, hint, list }]
 * actions: dodatkowe przyciski [{ label, class, onClick(values) }]
 */
export function sheet({ title, intro, fields = [], submitLabel = 'Zapisz', onSubmit, actions = [], content }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const close = (val) => {
      overlay.classList.remove('open');
      setTimeout(() => overlay.remove(), 200);
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
      resolve(val);
    };
    const onKey = (e) => e.key === 'Escape' && close(null);
    document.addEventListener('keydown', onKey);

    const inputs = {};
    const form = h('form', { class: 'sheet-form', novalidate: true });
    for (const f of fields) {
      if (f.type === 'hidden') continue;
      const id = 'f-' + f.name + '-' + Math.random().toString(36).slice(2, 7);
      let input;
      if (f.type === 'textarea') {
        input = h('textarea', { id, rows: f.rows || 3, placeholder: f.placeholder || '' });
        input.value = f.value ?? '';
      } else if (f.type === 'select') {
        input = h('select', { id }, f.options.map((o) => h('option', { value: o.value }, o.label)));
        input.value = f.value ?? f.options[0]?.value ?? '';
      } else if (f.type === 'chips' || f.type === 'color' || f.type === 'days') {
        // chips = wybór jednej opcji, days = wybór wielu dni tygodnia (1 = pn … 7 = nd)
        const multi = f.type === 'days';
        const opts = multi ? DAY_OPTIONS : f.options;
        input = h('div', {
          class: 'chips' + (f.type === 'color' ? ' colors' : '') + (multi ? ' days' : ''),
          role: multi ? 'group' : 'radiogroup', id,
        });
        input.value = multi ? [...(f.value || [])] : (f.value ?? opts[0]?.value);
        input.sync = () => input.querySelectorAll('.chip').forEach((c) => {
          const on = multi ? input.value.includes(c.optValue) : c.optValue === input.value;
          c.classList.toggle('on', on);
          c.setAttribute(multi ? 'aria-pressed' : 'aria-checked', String(on));
        });
        for (const o of opts) {
          const b = h('button', {
            type: 'button', class: 'chip', role: multi ? null : 'radio',
            style: f.type === 'color' ? { background: o.value } : null,
            'aria-label': o.full || o.label,
            onclick: () => {
              if (multi) {
                input.value = input.value.includes(o.value)
                  ? input.value.filter((x) => x !== o.value)
                  : [...input.value, o.value].sort((a, b2) => a - b2);
              } else input.value = o.value;
              input.sync();
              changed(f.name);
            },
          }, f.type === 'color' ? '' : o.label);
          b.optValue = o.value;
          input.append(b);
        }
        input.sync();
      } else if (f.type === 'checkbox') {
        input = h('input', { id, type: 'checkbox', onchange: () => changed(f.name) });
        input.checked = !!f.value;
      } else {
        input = h('input', {
          id, type: f.type || 'text', placeholder: f.placeholder || '',
          autocomplete: f.autocomplete || 'off', inputmode: f.inputmode || null,
        });
        if (f.list?.length) {
          const listId = id + '-list';
          input.setAttribute('list', listId);
          form.append(h('datalist', { id: listId }, f.list.map((v) => h('option', { value: v }))));
        }
        input.value = f.value ?? '';
      }
      if (input.tagName === 'INPUT' || input.tagName === 'TEXTAREA' || input.tagName === 'SELECT') {
        if (input.type !== 'checkbox') {
          input.addEventListener('input', () => changed(f.name));
          input.addEventListener('change', () => changed(f.name));
        }
      }
      const wrap = f.type === 'checkbox'
        ? h('label', { class: 'check', for: id }, input, h('span', null, f.label))
        : h('div', { class: 'field' },
          h('label', { for: id }, f.label, f.required ? ' *' : ''),
          input,
          f.hint ? h('small', null, f.hint) : null);
      inputs[f.name] = { input, f, wrap };
      form.append(wrap);
    }

    // Pola zależne od innych pól (showIf) i reakcje na zmiany (onChange)
    function updateVisibility() {
      const v = values();
      for (const { f, wrap } of Object.values(inputs)) if (f.showIf) wrap.hidden = !f.showIf(v);
    }
    function setField(name, val) {
      const e = inputs[name];
      if (!e) return;
      if (e.input.sync) {
        e.input.value = Array.isArray(val) ? [...val] : val;
        e.input.sync();
      } else if (e.f.type === 'checkbox') e.input.checked = !!val;
      else e.input.value = val ?? '';
      updateVisibility();
    }
    function changed(name) {
      updateVisibility();
      const f = inputs[name]?.f;
      if (f?.onChange) f.onChange(values(), setField);
    }

    const values = () => {
      const v = {};
      for (const f of fields) if (f.type === 'hidden') v[f.name] = f.value;
      for (const [name, { input, f }] of Object.entries(inputs)) {
        if (f.type === 'checkbox') v[name] = input.checked;
        else {
          const val = typeof input.value === 'string' ? input.value.trim() : input.value;
          v[name] = val === '' ? null : val;
        }
      }
      return v;
    };
    updateVisibility();

    const submitBtn = h('button', { type: 'submit', class: 'btn primary block' }, submitLabel);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = values();
      for (const [name, { f, input, wrap }] of Object.entries(inputs)) {
        if (wrap.hidden) continue;
        const missing = v[name] == null || v[name] === '' || (Array.isArray(v[name]) && !v[name].length);
        if (f.required && missing) {
          toast(`Uzupełnij pole „${f.label}”`, true);
          input.focus?.();
          return;
        }
      }
      submitBtn.disabled = true;
      try {
        const r = onSubmit ? await onSubmit(v) : v;
        if (r !== false) close(v);
      } catch (err) {
        console.error(err);
        toast(errorText(err), true);
      } finally {
        submitBtn.disabled = false;
      }
    });
    if (onSubmit !== null) form.append(submitBtn);
    for (const a of actions) {
      form.append(h('button', {
        type: 'button', class: 'btn block ' + (a.class || ''),
        onclick: async () => {
          try {
            const r = await a.onClick(values());
            if (r !== false) close(null);
          } catch (err) {
            console.error(err);
            toast(errorText(err), true);
          }
        },
      }, a.label));
    }

    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-head' },
        h('h2', null, title),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Zamknij', onclick: () => close(null) }, '✕')),
      intro ? h('p', { class: 'muted' }, intro) : null,
      content || null,
      form);
    const overlay = h('div', { class: 'overlay', onclick: (e) => e.target === overlay && close(null) }, panel);
    document.body.append(overlay);
    void overlay.offsetHeight; // wymusza przeliczenie układu, żeby zadziałała animacja
    overlay.classList.add('open');
    const first = form.querySelector('input:not([type=checkbox]), textarea');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  });
}

export function ask(question) {
  return Promise.resolve(window.confirm(question));
}

/** Kolorowe kółko z inicjałem osoby */
export function avatar(person, size = '') {
  const name = person?.name || '?';
  return h('span', {
    class: 'avatar ' + size, style: { background: person?.color || '#999' }, title: name, 'aria-hidden': 'true',
  }, name.slice(0, 1).toUpperCase());
}

export function empty(text, icon = '🌤️') {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, icon), h('p', null, text));
}

export function section(title, ...children) {
  return h('section', { class: 'card' }, title ? h('h3', null, title) : null, ...children);
}
