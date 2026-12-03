# Kołowrot 🧡

Aplikacja na telefon dla rodziny, która wspólnie opiekuje się dzieckiem.

- **Kalendarz opieki**: kto i kiedy ma dziecko, stałe dyżury co tydzień, prośby o zastępstwo („Biorę!”).
- **Zadania**: prace domowe i sprawdziany, także powtarzane co tydzień (dni podpowiadane z planu lekcji). Dziecko zgłasza „Zrobiłem!”, a zatwierdza dorosły.
- **Czat dorosłych**: wiadomości, pochwały, uwagi o zachowaniu, ważne ustalenia. Dziecko go nie widzi.
- **Notatka z przekazania**: nastrój, lekcje, jedzenie, zdrowie.
- **Plan tygodnia**, **wspólne zasady**, **zdrowie i kontakty**, **lista do kupienia / zabrania**.
- **Powiadomienia push**: wieczorne przypomnienia o jutrze, a nowe wiadomości od razu.

Instrukcja uruchomienia krok po kroku: **[INSTRUKCJA.md](INSTRUKCJA.md)**

## Budowa (dla ciekawych)

- Czysty HTML/CSS/JavaScript bez kompilacji, hostowany na GitHub Pages, działa jako PWA.
- Supabase odpowiada za logowanie, bazę Postgres i odświeżanie na żywo.
- Uprawnienia pilnuje baza (Row Level Security) w `supabase/01_baza.sql`.
- Funkcja `supabase/functions/powiadomienia` wysyła Web Push (szyfrowanie RFC 8291, VAPID).
- Gdy `config.js` jest pusty, aplikacja działa w trybie pokazowym z danymi w `localStorage`.
