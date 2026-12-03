// Dni wolne od szkoły: święta ustawowe (liczone automatycznie) + kalendarz MEN.
import { iso, addDays } from './ui.js';

/** Data Wielkanocy (algorytm Meeusa/Jonesa/Butchera). */
function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(year, month - 1, day));
}

/** Święta ustawowo wolne od pracy w Polsce (te, które mogą wypaść w dzień szkolny). */
export function polishHolidays(year) {
  const e = easter(year);
  return [
    [`${year}-01-01`, 'Nowy Rok'],
    [`${year}-01-06`, 'Trzech Króli'],
    [addDays(e, 1), 'Poniedziałek Wielkanocny'],
    [`${year}-05-01`, 'Święto Pracy'],
    [`${year}-05-03`, 'Święto Konstytucji 3 Maja'],
    [addDays(e, 60), 'Boże Ciało'],
    [`${year}-08-15`, 'Wniebowzięcie NMP'],
    [`${year}-11-01`, 'Wszystkich Świętych'],
    [`${year}-11-11`, 'Święto Niepodległości'],
    [`${year}-12-24`, 'Wigilia'],
    [`${year}-12-25`, 'Boże Narodzenie'],
    [`${year}-12-26`, 'Drugi dzień świąt'],
  ];
}

// ---------------------------------------------------------------------
// Kalendarz roku szkolnego (MEN). Na kolejne lata – dopisać nowy wpis.
// ---------------------------------------------------------------------
export const VOIVODESHIPS = [
  'dolnośląskie', 'kujawsko-pomorskie', 'lubelskie', 'lubuskie', 'łódzkie', 'małopolskie', 'mazowieckie', 'opolskie',
  'podkarpackie', 'podlaskie', 'pomorskie', 'śląskie', 'świętokrzyskie', 'warmińsko-mazurskie', 'wielkopolskie', 'zachodniopomorskie',
];

export const SCHOOL_YEARS = {
  '2026/2027': {
    end: '2027-06-25',
    breaks: [
      { start_day: '2026-12-23', end_day: '2026-12-31', title: 'Zimowa przerwa świąteczna' },
      { start_day: '2027-03-25', end_day: '2027-03-30', title: 'Wiosenna przerwa świąteczna' },
      { start_day: '2027-06-26', end_day: '2027-08-31', title: 'Wakacje' },
    ],
    ferie: [
      { start_day: '2027-01-18', end_day: '2027-01-31', regions: ['dolnośląskie', 'łódzkie', 'opolskie', 'podkarpackie', 'podlaskie', 'śląskie'] },
      { start_day: '2027-02-01', end_day: '2027-02-14', regions: ['lubelskie', 'mazowieckie', 'pomorskie', 'świętokrzyskie'] },
      { start_day: '2027-02-15', end_day: '2027-02-28', regions: ['kujawsko-pomorskie', 'lubuskie', 'małopolskie', 'warmińsko-mazurskie', 'wielkopolskie', 'zachodniopomorskie'] },
    ],
  },
};

/** Rok szkolny trwający w danym dniu, np. '2026/2027'. */
export function schoolYearOf(day) {
  const y = Number(day.slice(0, 4));
  return Number(day.slice(5, 7)) >= 9 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

/** Ostatni dzień zajęć: z kalendarza MEN albo ostatni piątek czerwca. */
export function schoolYearEnd(day) {
  const sy = schoolYearOf(day);
  if (SCHOOL_YEARS[sy]) return SCHOOL_YEARS[sy].end;
  const y = Number(sy.slice(5));
  const d = new Date(y, 5, 30);
  while (d.getDay() !== 5) d.setDate(d.getDate() - 1);
  return iso(d);
}

/** Wpisy do tabeli days_off dla wybranego województwa. */
export function menEntries(schoolYear, region) {
  const sy = SCHOOL_YEARS[schoolYear];
  if (!sy) return [];
  const ferie = sy.ferie.find((f) => f.regions.includes(region));
  return [
    ...sy.breaks.map((b) => ({ ...b, kind: 'break' })),
    ...(ferie ? [{ start_day: ferie.start_day, end_day: ferie.end_day, title: `Ferie zimowe (${region})`, kind: 'break' }] : []),
  ];
}

/**
 * Mapa „data → nazwa” wszystkich dni wolnych w przedziale [from, to]:
 * święta ustawowe + wpisy z tabeli days_off.
 */
export function offDays(rows, from, to) {
  const map = new Map();
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const [d, name] of polishHolidays(y)) if (d >= from && d <= to) map.set(d, name);
  }
  for (const r of rows || []) {
    for (let d = r.start_day; d <= r.end_day; d = addDays(d, 1)) {
      if (d >= from && d <= to && !map.has(d)) map.set(d, r.title);
    }
  }
  return map;
}
