# Dokumentacja techniczna AdminOS

Stan na 2026-12-31. Dla osób, które rozwijają lub utrzymują system. Schemat bazy i polityki odczytano z produkcji, resztę z kodu.

**Repozytorium jest publiczne.** Nie zapisuj tu haseł, kluczy, danych osobowych ani niezałatanych luk.

Powiązane: [historia zmian i odbiory](CHANGE_REQUESTS.md), [zasady pracy z kodem](PROJECT_CONTEXT.md), [wyniki weryfikacji](VALIDATION.md).

## 1. Z czego składa się system

| Część | Gdzie działa | Rola |
| --- | --- | --- |
| Aplikacja | Vercel, https://admin-os-lake.vercel.app | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 |
| Baza, konta, pliki | Supabase, projekt `mutflmihoxndxefuxsno` | Postgres z RLS, Auth, Storage, Realtime |
| E-maile | Google Apps Script, `scripts/gas/mailer.gs` | Wysyłka przez `MailApp` |
| CRED | Google Apps Script (kod poza tym repozytorium) | Rejestr CRED w arkuszu |
| Kod i CI | GitHub, `ssuew-it/admin-os` | Gałąź `master` to produkcja |

```text
Przeglądarka ── klucz publiczny + sesja ──> Supabase (o dostępie decyduje RLS)
      │
      └──> Next.js na Vercelu ── service role ──> Supabase (omija RLS)
                 ├── token ──> Apps Script: e-maile
                 └── token ──> Apps Script: CRED
```

Większość ekranów to komponenty klienckie, które rozmawiają wprost z Supabase. Dlatego **uprawnienia muszą być w bazie**: ukrycie przycisku niczego nie chroni.

Serwer Next.js obsługuje tylko to, czego przeglądarka nie może zrobić sama:

| Punkt wejścia | Kto może wywołać | Co robi |
| --- | --- | --- |
| `app/actions/externalCase.ts` | każdy, bez logowania | Publiczny wniosek, wysyłka plików, terminy posiedzeń |
| `POST /api/notifications` | zalogowany; uprawnienia zależą od zdarzenia | Powiadomienia i e-maile |
| `GET /api/notifications/deadline-check` | Vercel Cron z `CRON_SECRET` | Przypomnienia o terminach, codziennie o 5:00 UTC |
| `GET /api/cred` | aktywne konto | Odczyt CRED (`list`, `getCase`) |
| `POST /api/cred` | zarząd | Zmiany w CRED, z wpisem do `audit_log` |

## 2. Moduły

| Adres | Moduł | Dostęp | Główne tabele |
| --- | --- | --- | --- |
| `/` | Panel Główny | członek | `tasks`, `cases` |
| `/tasks` | Zadania, Tablica Zarządu | członek; Tablica Zarządu tylko zarząd | `tasks` |
| `/taskowicze` | Taskowicze: liczba zadań każdej osoby i ordery | członek | `users`, `tasks` |
| `/cases` | Rejestr Spraw | członek | `cases`, `case_comments` |
| `/cred` | CRED | członek czyta, zarząd zmienia | arkusz Google |
| `/archiving` | Archiwizacja (teczki) | członek | `archive_folders` |
| `/meetings` | Spotkania i protokoły | członek; zamyka i usuwa zarząd | `meeting_protocols` |
| `/calendar`, `/documents` | Kalendarz, Dokumenty (brak w menu) | członek | `tasks`, `cases`, `meeting_protocols`; `documents` |
| `/users` | Kadry i Weryfikacja | zarząd | `users` |
| `/brainstorm` | Burza Mózgów | zarząd | `brainstorm_cards` |
| `/executive` | Kierownictwo: uchwały, brudnopis | zarząd | `decisions`, `board_notes` |
| `/scores` | System Motywacyjny (ukryty flagą) | osobne uprawnienie, patrz 3 | `member_scores`, `scores_access` |
| `/wniosek`, `/wniosek/status` | Biuro Podawcze | publiczny | `cases` |

Flagi w `lib/features.ts` ukrywają: System Motywacyjny, załączniki zadań, porządek obrad i pola tekstowe protokołu. Ukrycie nie zmienia danych ani uprawnień.

### Taskowicze i ordery

- Ranking liczy zadania według osoby przypisanej (`owner_id`), bez zadań nieprzypisanych. „W trakcie” to wszystkie nieukończone, także te o statusie `to_do`.
- Każdy członek widzi liczby wszystkich osób. Zadania z Tablicy Zarządu ukrywa RLS, więc członek może zobaczyć niższe liczby niż zarząd.
- Order zarząd nadaje ręcznie w Kadrach. Nie zależy od liczby zadań, a to samo miejsce może mieć kilka osób. Zmiana orderu nie trafia do `audit_log`.
- Order pokazuje `components/UserMedal.tsx`: w Taskowiczach, Zadaniach, Sprawach, Kadrach i na Panelu Głównym.

## 3. Konta i uprawnienia

Rejestracja tworzy konto w Supabase Auth, a trigger `handle_new_user` dodaje profil w `public.users` z rolą `pending`. Zarząd zatwierdza konto w Kadrach.

| `system_role` | Znaczenie |
| --- | --- |
| `pending` | Czeka na zatwierdzenie, widzi tylko własny profil |
| `member`, `active` | Aktywny członek |
| `admin`, `superadmin` | Zarząd |
| `inactive` | Konto zawieszone, widzi tylko własny profil |

Polityki RLS korzystają z trzech funkcji: `is_active_member()`, `is_app_admin()` (admin lub superadmin) i `app_user_id()`. Konto jest rozpoznawane po adresie e-mail: `users.email = auth.email()`.

**System Motywacyjny ma osobne uprawnienia.** Decydują `is_scores_admin()` (jedno wskazane konto) i `has_scores_access()`, a nie rola. `scores_access.user_id` wskazuje `auth.users.id`, nie `public.users.id`. Tych identyfikatorów nie wolno zamieniać.

### Reguły pilnowane przez bazę

| Dane | Reguła |
| --- | --- |
| Sprawy | Czyta i dodaje członek; zmienia prowadzący lub zarząd; usuwa zarząd |
| Sprawy „Tylko Zarząd” (`board_only`) | Widzi zarząd i prowadzący |
| Zadania | Czyta i zmienia każdy członek; zadania z Tablicy Zarządu tylko zarząd i osoba przypisana |
| Komentarze | Widoczne razem ze sprawą; zmienia i usuwa autor lub zarząd |
| Protokoły | Szkic zmienia członek; zamyka i usuwa zarząd; zamkniętego i jego pliku nie zmienia nikt ¹ |
| Uchwały | Tylko zarząd; autor zgłasza projekt, zatwierdza inna osoba, treści nie można zmienić ¹ |
| `audit_log` | Dopisuje członek, czyta zarząd, nikt nie zmienia |
| `users` | Role i ordery zmienia zarząd |
| `rate_limits` | Niedostępna dla kont aplikacji ² |

¹ Od migracji `20261229_lock_protocols_decisions.sql`. ² Od migracji `20261229_form_rate_limit.sql`. Obie działają na produkcji od 2026-12-29.

Pomyłkowo zamknięty protokół można otworzyć wyłącznie w SQL Editorze Supabase:

```sql
UPDATE public.meeting_protocols SET protocol_status = 'draft' WHERE id = '<id>';
```

## 4. Baza danych

Tabele używane przez aplikację:

| Tabela | Zawartość i ważne pola |
| --- | --- |
| `users` | Profile: `system_role`, `org_function`, `tags`, `personal_limit`, `task_medal` (order: 1, 2, 3 lub puste) |
| `cases` | Sprawy i wnioski: `case_number`, `status` (`new`, `in_progress`, `closed`), `confidentiality_level`, `owner_id`, `cred_signature`, `attachments` |
| `case_comments` | Komentarze do spraw |
| `tasks` | Zadania: `status` (`to_do`, `in_progress`, `done`), `priority`, `deadline`, `is_zarzad`, `verification_status`, `checklists` |
| `meeting_protocols` | Spotkania: `date`, `protocol_status` (`draft`, `finalized`), `attendance`, `agenda_items`, `file_url` |
| `decisions` | Uchwały: `status` (`draft`, `active`), `author_id`, `approver_id` |
| `board_notes` | Wspólny brudnopis Zarządu |
| `archive_folders` | Teczki archiwalne |
| `documents` | Dokumenty do weryfikacji |
| `brainstorm_cards` | Karty Burzy Mózgów |
| `notifications` | Powiadomienia w dzwoneczku |
| `audit_log` | Historia zmian: role i konta, status i prowadzący spraw, teczki, CRED |
| `member_scores`, `scores_access` | Oceny i dostęp do nich |
| `rate_limits` | Liczniki prób z formularza publicznego |

- Tabela `meetings` jest stara. Spotkania są w `meeting_protocols`.
- `knowledge_articles` to dane po usuniętej Bazie Wiedzy. Aplikacja nie ma do nich dostępu.
- Numer wniosku (`WNI/RRRR/NNNN`) nadaje trigger `generate_case_number`. Licznik nie zeruje się z nowym rokiem.

### Migracje

Pliki są w `supabase/migrations`. **Nic nie uruchamia ich automatycznie, także wdrożenie na Vercelu.** Repozytorium nie zawiera pełnego schematu startowego, więc nie używaj `supabase db reset`.

1. Napisz plik `RRRRMMDD_opis.sql` w transakcji, tak aby można go było uruchomić ponownie.
2. Dodaj test w `tests/`, który wykonuje migrację w PGlite.
3. Po uzgodnieniu uruchom ją na produkcji:

   ```sh
   npm run sb -- db query --linked -f supabase/migrations/<plik>.sql
   ```

4. Sprawdź efekt zapytaniem i dopisz datę wdrożenia w `CHANGE_REQUESTS.md`.

Polecenie wymaga `.env.supabase` (wzór: `.env.supabase.example`) i katalogu połączonego z projektem (`npm run sb -- link`).

## 5. Pliki

Magazyn `adminos-files` jest prywatny, limit 25 MB na plik.

- W bazie zapisany jest dawny adres publiczny. Służy tylko do wskazania pliku, a `components/FileLink.tsx` otwiera go linkiem podpisanym ważnym 5 minut.
- Foldery: `wnioski/` (formularz publiczny), `cases/<id>/`, `protocols/<id>/`.
- Formularz publiczny wysyła pliki linkiem wydanym przez serwer: do 3 plików, PDF, JPG, PNG, DOC lub DOCX, do 10 MB.

## 6. Publiczny wniosek

1. `submitExternalCase` sprawdza długość pól i limity, po czym zapisuje sprawę przez service role.
2. Wnioskodawca od razu widzi numer.
3. Po wysłaniu odpowiedzi serwer powiadamia zarząd i wysyła potwierdzenie na podany adres.
4. Status sprawdza się numerem i e-mailem przez funkcję `public_request_status`, która zwraca tylko status i daty.

E-mail i telefon są zapisane w pierwszej linii opisu: `[E-mail: adres | Tel: numer]`. Od tego formatu zależą potwierdzenia i sprawdzanie statusu, więc nie zmieniaj go w jednym miejscu.

Limity na godzinę (`lib/rate-limit.ts`): 20 wniosków i 60 plików z jednego adresu IP oraz 5 wniosków na jeden e-mail. Limit IP jest wysoki, bo sieć uczelni może mieć wspólny adres. Baza przechowuje skrót HMAC zamiast adresu i usuwa liczniki po dobie. Awaria licznika nie blokuje wniosków, zostawia tylko wpis w logach.

## 7. Powiadomienia i e-maile

Przeglądarka wysyła tylko nazwę zdarzenia i identyfikator rekordu. Odbiorców i treść ustala serwer:

`lib/notify.ts` → `POST /api/notifications` → `resolve.ts` (kto i co) → `dispatch.ts` (zapis bez powtórek, e-mail)

Funkcja `insert_notification_once` zapobiega duplikatom. Dzwoneczek odświeża się przez Realtime. E-mail wychodzi tylko dla zdarzeń wymagających działania (`EMAIL_TYPES` w `lib/notifications/events.ts`).

Nowe zdarzenie wymaga zmian w `events.ts`, `resolve.ts`, `app/api/notifications/route.ts` i testach.

## 8. Zmienne środowiskowe

Ustawiane w Vercel → Settings → Environment Variables, lokalnie w `.env.local`. Po zmianie potrzebne jest ponowne wdrożenie.

| Zmienna | Skutek braku |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Aplikacja nie działa |
| `SUPABASE_SERVICE_ROLE_KEY` (sekret) | Nie działa publiczny wniosek ani powiadomienia |
| `NEXT_PUBLIC_APP_URL` | Linki i logo w e-mailach wskazują `localhost` |
| `MAIL_GAS_URL`, `MAIL_GAS_TOKEN` (sekret) | E-maile są pomijane, dzwoneczek działa |
| `CRON_SECRET` (sekret) | Brak przypomnień o terminach |
| `CRED_API_URL`, `CRED_TOKEN` (sekret) | Nie działa CRED |

Sekretom nigdy nie nadawaj prefiksu `NEXT_PUBLIC_`, bo trafiłyby do przeglądarki. Zmiana `SUPABASE_SERVICE_ROLE_KEY` zeruje liczniki limitów, co jest nieszkodliwe.

## 9. Praca nad kodem i wdrożenie

Uruchomienie lokalne opisuje [README](../README.md).

1. Załóż gałąź od świeżego `master`. Gałąź `main` jest stara, nie używaj jej.
2. Przed wypchnięciem: `npm run typecheck`, `npm test`, `npm run build`.
3. Otwórz PR do `master`. Wymagana jest jedna akceptacja. CI sprawdza typy, testy, build i lint wybranych plików, a Vercel tworzy podgląd.
4. Jeśli zmiana ma migrację, ustal kolejność: zwykle najpierw migracja, potem merge.
5. Merge do `master` wdraża produkcję automatycznie.

Wycofanie: w Vercelu wybierz poprzednie wdrożenie i „Instant Rollback”, potem cofnij commit w `master`. **Rollback nie cofa migracji.**

Testy uruchamiają prawdziwe migracje i polityki w lokalnym Postgresie (PGlite), bez kluczy i bez łączenia z produkcją. Nie obejmują kliknięć w przeglądarce ani wysyłki e-maili.

## 10. Gdy coś nie działa

| Objaw | Co sprawdzić |
| --- | --- |
| Zapis „udany”, ale bez efektu | RLS przy braku uprawnień zmienia 0 wierszy bez błędu. Dodaj `.select('id')` i sprawdź wynik, jak w `lib/meetings.ts` |
| Użytkownik widzi ekran oczekiwania | `system_role` w Kadrach |
| Nie przychodzą e-maile | Logi Vercela, `MAIL_GAS_*`, dzienny limit wysyłki konta Google |
| Dzwoneczek nie odświeża się sam | Czy `notifications` jest w publikacji `supabase_realtime` |
| Wnioskodawca widzi „Zbyt wiele zgłoszeń” | Limity w `lib/rate-limit.ts` |
| CRED zwraca błąd | `CRED_*` i wdrożenie skryptu Apps Script |
| „Protokół jest zamknięty…” | Reguła bazy, patrz rozdział 3 |

## 11. Znane ograniczenia

- Kalendarza i Dokumentów nie ma w menu.
- Pełny lint zgłasza stare błędy i w CI jest tylko informacyjny.
