# Kołowrot – instrukcja uruchomienia krok po kroku

Całość zajmie ok. **45–60 minut** i jest **darmowa**. Nie trzeba nic instalować na komputerze –
wszystko robisz w przeglądarce. Pliki edytujesz zwykłym **Notatnikiem**
(prawy przycisk myszy na pliku → *Otwórz za pomocą* → *Notatnik*).

Potrzebujesz dwóch darmowych kont:

| Serwis | Do czego |
|---|---|
| **GitHub** (github.com) | „hosting” – tu leży aplikacja i stąd otwiera się ją na telefonie |
| **Supabase** (supabase.com) | baza danych – tu zapisują się dyżury, zadania, czat; tu jest logowanie |

> 💡 **Chcesz najpierw zobaczyć aplikację?** Zrób tylko krok 1 (GitHub). Dopóki plik `config.js` jest pusty,
> aplikacja działa w **trybie pokazowym** z przykładowymi danymi (zapisanymi tylko na tym telefonie).
> Na żółtym pasku u góry przełączasz, czyimi oczami patrzysz: Babcia / Tata / Wujek / dziecko.

---

## Krok 1. Wrzuć aplikację na GitHub

> ✅ **Ten krok jest już zrobiony.** Aplikacja leży w repozytorium
> **https://github.com/danielzwolinskiluka-cmd/kolowrot**, a jej adres to
> **https://danielzwolinskiluka-cmd.github.io/kolowrot/**.
> Poniższy opis przyda się tylko, gdyby trzeba było zrobić to od nowa.

1. Wejdź na **github.com** → *Sign up* → załóż konto (zapamiętaj swoją nazwę użytkownika, np. `jankowalski`).
2. Po zalogowaniu kliknij **+** (prawy górny róg) → **New repository**.
   - *Repository name*: `kolowrot`
   - zaznacz **Public** (darmowe strony działają tylko dla publicznych repozytoriów – to bezpieczne,
     bo w plikach nie ma żadnych danych rodziny; dane są w Supabase, chronione hasłem)
   - kliknij **Create repository**.
3. Na stronie nowego repozytorium kliknij link **uploading an existing file**
   (albo *Add file → Upload files*).
4. Otwórz w Windows folder `Kolowrot` i **przeciągnij do okna przeglądarki** wszystko **oprócz** folderu `.claude`:
   `css`, `icons`, `js`, `supabase`, `config.js`, `index.html`, `manifest.webmanifest`, `sw.js`, `INSTRUKCJA.md`, `README.md`.
   Poczekaj, aż wszystkie pliki się wczytają, i kliknij zielony **Commit changes**.
5. Włącz stronę: w repozytorium **Settings** → po lewej **Pages** →
   *Source*: **Deploy from a branch**, *Branch*: **main**, folder **/ (root)** → **Save**.
6. Po 1–3 minutach odśwież tę stronę – u góry pojawi się adres, np.
   **`https://jankowalski.github.io/kolowrot/`**. To jest adres Waszej aplikacji. ✅

Otwórz go na telefonie – zobaczysz tryb pokazowy.

---

## Krok 2. Załóż bazę danych w Supabase

> ✅ **Kroki 2–5 są już zrobione** (projekt Supabase `kolowrot`, adres `https://qnloyxmdbkhmauhkxrzl.supabase.co`,
> ferie dla Wielkopolski wpisane, powiadomienia i codzienne przypomnienia działają).
> Zostało tylko ustawienie **kodów rodziny** – patrz „Zmiana kodów rodziny” na końcu instrukcji.

1. Wejdź na **supabase.com** → **Start your project** → zaloguj się (najprościej przyciskiem *Continue with GitHub*).
2. **New project**:
   - *Name*: `kolowrot`
   - *Database Password*: kliknij *Generate a password* i **zapisz je gdzieś** (raczej się nie przyda, ale lepiej mieć)
   - *Region*: **Central EU (Frankfurt)** (najbliżej Polski)
   - **Create new project** i poczekaj ok. 2 minuty.
3. Po lewej kliknij **SQL Editor** (ikonka `>_`) → **New query** (lub *+*).
4. Otwórz Notatnikiem plik `supabase/01_baza.sql`, zaznacz wszystko (**Ctrl+A**), skopiuj (**Ctrl+C**)
   i wklej (**Ctrl+V**) w okno edytora w Supabase.
5. **WAŻNE – ustaw kody rodziny.** W wklejonym tekście (u góry) znajdź dwie linijki:
   ```
   'ZMIEN-MNIE-dorosly',      -- ← KOD DLA DOROSŁYCH
   'ZMIEN-MNIE-dziecko'       -- ← KOD DLA DZIECKA
   ```
   Zamień teksty w apostrofach na swoje kody, np.:
   ```
   'Sloneczko-Dorosli-2026',  -- ← KOD DLA DOROSŁYCH
   'Kuba-Tygrys-77'           -- ← KOD DLA DZIECKA
   ```
   - Kod dla dorosłych dajesz **tylko** babci, tacie, wujkowi. Kod dziecka – **tylko** dziecku.
   - To kod decyduje, czy konto jest „dorosłe”, czy „dziecięce”. Niech będą trudne do zgadnięcia.
   - Apostrofy `'` i przecinek po pierwszym kodzie muszą zostać!
6. Kliknij **Run** (lub Ctrl+Enter). Na dole powinno pojawić się: **„Gotowe! Baza Kołowrotu jest przygotowana.”** ✅
   (Jeśli Supabase zapyta o potwierdzenie „destructive operation” – kliknij *Run this query*. Skrypt niczego nie kasuje.)

---

## Krok 3. Wyłącz potwierdzanie e-maili

Darmowy Supabase wysyła maile tylko do właściciela projektu, więc babcia czy wujek nie dostaliby maila
z potwierdzeniem i nie mogliby się zarejestrować. Dlatego to wyłączamy:

1. Po lewej **Authentication** → **Sign In / Providers** (w niektórych wersjach: *Providers* → *Email*).
2. Wyłącz **Confirm email** → **Save**. ✅

> Bezpieczeństwo nie cierpi: bez kodu rodziny nowe konto nie widzi **niczego**.

---

## Krok 4. Połącz aplikację z bazą (plik `config.js`)

1. W Supabase kliknij **Connect** (u góry) albo po lewej **Project Settings** → **API Keys** / **Data API**.
2. Skopiuj dwie rzeczy:
   - **Project URL** – wygląda tak: `https://abcdefghijkl.supabase.co`
   - **Publishable key** – zaczyna się od `sb_publishable_…`
     (jeśli go nie ma, weź klucz **anon public** z zakładki *Legacy API keys* – długi tekst zaczynający się od `eyJ`).
   - ⚠️ **Nie** kopiuj klucza *secret* ani *service_role* – ten musi zostać tajny!
3. Otwórz plik na GitHubie: **https://github.com/danielzwolinskiluka-cmd/kolowrot/edit/main/config.js**
   (albo w repozytorium kliknij `config.js`, a potem ikonkę ołówka ✏️).
   Wklej oba teksty między apostrofy:
   ```js
   SUPABASE_URL: 'https://abcdefghijkl.supabase.co',
   SUPABASE_KEY: 'sb_publishable_xxxxxxxxxxxxxxxx',
   ```
4. Kliknij zielony **Commit changes…**, a potem w okienku jeszcze raz **Commit changes**.
   Po 1–2 minutach strona się zaktualizuje.
   (Możesz też poprosić mnie o to w Claude – wpiszę i wyślę to za Ciebie.)
5. Otwórz adres aplikacji – zamiast trybu pokazowego zobaczysz **ekran logowania**. ✅

> Ten klucz „publishable” może być publiczny – tak jest zaprojektowany. Dane chronią hasła
> i reguły w bazie (np. dziecko fizycznie nie może pobrać czatu – pilnuje tego serwer).

---

## Krok 5. Powiadomienia na telefon (funkcja „powiadomienia”)

1. W Supabase po lewej **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Usuń przykładowy kod w edytorze. Otwórz Notatnikiem `supabase/functions/powiadomienia/index.ts`,
   skopiuj całość i wklej.
3. Nazwa funkcji (*Function name*, na dole lub u góry): **`powiadomienia`** (dokładnie tak, małymi literami).
4. Kliknij **Deploy function** i poczekaj, aż się wdroży.
5. Wejdź w funkcję → zakładka **Details** / **Settings** → wyłącz
   **Enforce JWT verification** (może się nazywać *Verify JWT with legacy secret*) → **Save**.
   (Funkcja sama sprawdza, kto ją wywołuje – to ustawienie tylko przeszkadzałoby codziennym przypomnieniom.)

### Codzienne przypomnienia (ok. 18:00)

6. **SQL Editor** → **New query** → wklej zawartość pliku `supabase/02_przypomnienia.sql`.
7. Znajdź `TWOJ-ADRES` i zamień na swój Project URL (ten sam co w `config.js`), np.:
   `rtrim('https://abcdefghijkl.supabase.co', '/')`
8. **Run** → powinno się pojawić „Gotowe! Przypomnienia będą wysyłane…”. ✅

Co przychodzi w powiadomieniach:
- **wieczorem** (ok. 18:00 zimą, 19:00 latem): „Jutro masz dyżur”, „Sprawdzian jutro/pojutrze”,
  „Na jutro do zrobienia: …”, wydarzenia na jutro; dziecko dostaje „Jutro opiekuje się Tobą: …”;
- **od razu**: nowa wiadomość na czacie, notatka z przekazania, prośba o zastępstwo, „X przejmuje Twój dyżur”.

---

## Krok 6. Każdy domownik na swoim telefonie

Wyślij wszystkim adres aplikacji (np. SMS-em) i odpowiedni kod rodziny. Każdy robi:

1. Otwiera adres – **Android: w Chrome**, **iPhone: w Safari**.
2. **Nowe konto** → **login** (np. `babcia`, `tata`, `wujek`, `kuba` – bez e-maila!) + hasło (min. 6 znaków) → **Załóż konto**.
   Login: 3–30 znaków, litery, cyfry, kropka, myślnik; wielkość liter i polskie znaki nie mają znaczenia.
3. Wpisuje **jak go nazywać** (np. „Babcia”) i **kod rodziny** → **Dołącz**.
4. **Dodaje aplikację do ekranu głównego**:
   - Android (Chrome): ⋮ → *Dodaj do ekranu głównego* / *Zainstaluj aplikację*
   - iPhone (Safari): przycisk *Udostępnij* (kwadrat ze strzałką) → *Do ekranu początk.*
5. Otwiera aplikację **z ikonki** → **Więcej → Ustawienia → Włącz powiadomienia** → zezwala.
   Przycisk *Wyślij próbne* sprawdza, czy działa.
   (Na iPhonie powiadomienia działają **tylko** z ikonki na ekranie głównym, iOS 16.4 lub nowszy.)

Gotowe! 🎉

---

## Pierwsze kroki w aplikacji (dla dorosłych)

0. **Więcej → Dni wolne od szkoły** → wybierz województwo → **Wczytaj**. Wczytają się ferie zimowe,
   przerwy świąteczne i wakacje z kalendarza MEN 2026/2027. Święta (np. Boże Ciało) aplikacja zna sama.
   Dni dyrektorskie i inne wolne dopisz przyciskiem **+ Dodaj dzień wolny**.
   Zadania powtarzające się nie będą tworzone na te dni.
1. **Więcej → Plan tygodnia** – wpiszcie lekcje i zajęcia dodatkowe (z tym, co trzeba zabrać).
   Przy dodawaniu zaznacz od razu kilka dni (np. Angielski: Wt + Cz). Przycisk **Kopiuj dzień**
   przenosi cały dzień na inne dni.
2. **Zadania → + Dodaj → 🔁 Powtarzaj co tydzień** – dla stałych prac (np. „Angielski – ćwiczenia”).
   Jeśli przedmiot jest w planie lekcji, dni zaznaczą się same. Ferie, przerwy i święta są pomijane.
   Zadania tworzą się do końca roku szkolnego,
   a lista pokazuje tylko najbliższe 2 tygodnie. Dotknij powtórzenia, żeby zmienić lub usunąć **tylko je**
   (np. w ferie) albo **je i wszystkie następne**.
3. **Kalendarz** → dotknij dnia → **+ Dyżur**. Dla stałego grafiku użyj *Powtarzaj co tydzień*.
4. **Więcej → Wspólne zasady** – spiszcie ustalenia (tablet, spanie, słodycze, konsekwencje).
   Zaznacz „widoczne dla dziecka” przy tych, które dziecko ma znać.
5. **Więcej → Zdrowie i kontakty** – alergie, leki, telefon do lekarza i wychowawczyni.
6. Na koniec swojego dyżuru: **Dziś → „Kończę dyżur – zostaw notatkę”**.

---

## Gdy coś nie działa

| Problem | Rozwiązanie |
|---|---|
| Strona GitHub pokazuje błąd 404 | Poczekaj 3–5 minut po kroku 1.5. Sprawdź, czy `index.html` leży **bezpośrednio** w repozytorium (nie w podfolderze). |
| Ciągle jest tryb pokazowy | Sprawdź `config.js` na GitHubie (czy na pewno wgrałeś poprawioną wersję). Odśwież stronę 2 razy. |
| „Nieprawidłowy kod rodziny” | Sprawdź kod (wielkość liter nie ma znaczenia, spacje tak). Kody zmienisz w SQL Editor poleceniem poniżej. |
| „Kody rodziny nie zostały jeszcze ustawione” | Nie zmieniłeś kodów w kroku 2.5 – zmień je poleceniem poniżej. |
| „E-mail niepotwierdzony” | Wróć do kroku 3. |
| Ktoś zapomniał hasła | Logujemy się loginem (bez e-maila), więc hasła nie da się odzyskać mailem. Ustaw nowe w Supabase → *SQL Editor* (polecenie poniżej). |
| Ktoś zapomniał loginu | Login widać w aplikacji u innych osób? Nie – sprawdź w Supabase → *Authentication → Users*: login to część adresu przed `@kolowrot.invalid`. Każdy widzi swój login w *Więcej → Ustawienia*. |
| Powiadomienia nie przychodzą | Więcej → Ustawienia → *Wyłącz* i *Włącz* ponownie. Sprawdź krok 5.5. Na iPhonie – tylko z ikonki na ekranie głównym. |
| Supabase pisze, że projekt jest „paused” | Darmowy projekt usypia się po ok. tygodniu, gdy **nikt** go nie używa. Kliknij *Restore project* – dane zostają. |

**Nowe hasło dla kogoś, kto zapomniał** (SQL Editor → New query → wpisz login i nowe hasło → Run):
```sql
update auth.users
set encrypted_password = extensions.crypt('NoweHaslo123', extensions.gen_salt('bf'))
where email = 'babcia@kolowrot.invalid';
```
(zamień `NoweHaslo123` i `babcia` – login zostaw z końcówką `@kolowrot.invalid`). Potem ta osoba może zmienić hasło
w aplikacji: *Więcej → Ustawienia → Zmień hasło*.

**Zmiana kodów rodziny** (SQL Editor → New query → Run):
```sql
update family_settings set adult_code = 'NowyKodDorosly', child_code = 'NowyKodDziecka';
```
Osoby już zarejestrowane nie muszą nic robić.

**Wprowadzanie poprawek w aplikacji**: najprościej poproś o nie Claude'a – zmieni pliki i wyśle je na GitHub.
Ręcznie: plik na GitHubie → ołówek ✏️ → *Commit changes*. Telefony pobiorą nową wersję przy następnym otwarciu.
