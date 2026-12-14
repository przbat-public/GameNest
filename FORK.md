# FORK.md: rodzinny fork GameNest

**English summary.** This is a family fork of [absswds/GameNest](https://github.com/absswds/GameNest)
(Apache-2.0), run on a Mac without internet as a LAN game server for a Polish family's
tablets and phones. It stays a thin overlay close to upstream: generic fixes go to upstream as
pull requests first, fork-only features live in new files (`fork/`, `public/fork/`,
`scripts/macos/`, `docs/pl/`), and family content and data stay out of this public repository
(`content/` and `data/` are gitignored). As the modification notice required by Apache-2.0
§4(b), `git diff --stat --diff-filter=M master...HEAD` lists the upstream files this fork
changes (relative to the last upstream commit merged into the fork; `master` tracks upstream),
`--diff-filter=A` lists the files it adds, and the fork-only files are listed below. The rest
of this document is in Polish; agent guidelines are in [AGENTS.md](AGENTS.md), the host manual
in [docs/pl/HOST.md](docs/pl/HOST.md).

---

## Cel

GameNest to serwer gier planszowych, karcianych i imprezowych w sieci lokalnej. Ten fork
dostosowuje go do jednego domu:

- Mac jest gospodarzem i działa bez internetu;
- gracze używają iPadów, tabletów z Androidem i telefonów pod adresem `http://<IP-Maca>:3000`;
- interfejs i treści mają być po polsku i bezpieczne dla dzieci;
- gra ma się nie zawieszać i nie wymagać od gospodarza wiedzy technicznej.

Plan rozwoju (Tydzień 0, potem M1–M6) jest prowadzony poza repozytorium. Ten plik streszcza to,
czego potrzeba do pracy na kodzie.

## Model nakładki

Fork jest **cienką nakładką blisko upstream**. Upstream wydaje nową wersję mniej więcej co 3
tygodnie, a każda linia zmieniona w jego pliku może dać konflikt przy synchronizacji.
Symulacja merge'a pokazała, że nakładka dodająca pliki i podpinana w runtime przechodzi
kolejne wydania czysto. Głęboki refaktor dawał konflikt na ~600 linii.

### Gdzie trafia kod

| Koszyk | Zawartość |
|---|---|
| **PR do upstream ↑** (kod zgodny z Node 18, od razu też w forku) | Poprawka lockfile'a, strażniki workflowów, szew testowy, przebudowa botów przy `swap_seat`, przejęcie opuszczonego miejsca, limity i schemat opcji, rdzeń i18n dla N języków z językiem per gracz, poprawki Kalamburów, `bt_clear`, budżety czasu i pula wątków dla botów, leniwe renderery i cache, rola widza, `serverNow`, pełny tekst OFL |
| **Nowe pliki tylko w forku** | `public/js/lang/pl.js`, `catalog-pl.js`, `lang/server-pl.js`, `public/js/tutorials-pl.js`, `public/fork/*` (boot, keep-awake, wybór języka, `/tv`), `fork/*` (loader treści, admin, statystyki, LLM), `scripts/macos/*`, nowe gry |
| **Prywatne repo lub katalogi w `.gitignore`** | `content/` (rodzinny quiz, ankiety Familiady, własne słowa) i `data/` (profile, wyniki, snapshoty), ładowane przez `GAMENEST_CONTENT_DIR` i `GAMENEST_DATA_DIR`. Szczegóły: „Treści prywatne (T0.4)”. |
| **Nie ruszać** | `android/`, `desktop-entry.js`, konfiguracja `pkg` w `package.json`, `README.md`, `README.zh-CN.md`, dokumentacja upstream (`docs/ARCHITECTURE.md`, `docs/releases/`, `.github/*.md`). Usunięcie lub przepisanie tych plików daje konflikt przy każdym ich commicie w upstream. Workflowy tylko strzeżemy. |

### Budżet haków

Funkcje forka mogą zmieniać pliki upstream tylko w tych miejscach:

| Hak | Stan |
|---|---|
| `server.js` ładuje `fork/index.js` (oraz emitery zdarzeń, dopóki upstream nie przyjmie szwu zdarzeń) | Jest, linia 11. Warunkowy (`fs.existsSync`), bo kopia projektu dla Androida nie zawiera `fork/`; bez warunku APK z forka padałby przy starcie. |
| Jeden `<script src="/fork/boot.js" defer></script>` w `public/game.html` i w `public/index.html` | Jest w `game.html` (po `room-client.js`). W `index.html` jeszcze nie ma; dojdzie z wyborem języka (M2). |
| Rejestr języków | Planowany w M2 (rdzeń i18n, najlepiej jako PR do upstream). |

Pozostałe zasady:

- **Bez edycji markupu.** Elementy interfejsu forka podpinamy w runtime z `public/fork/*`.
- **Bez masowego formatowania** i bez tłumaczenia chińskich komentarzy.
- **Najpierw czerwony test**, potem poprawka. Commit z czerwonym testem jest widoczny w historii.
- **Licencje.** Z repozytoriów bez licencji lub na GPL bierzemy zasady gier, nie kod.
  Zapożyczenia na MIT wpisujemy do `NOTICE`.
- Szczegóły dla agentów: [AGENTS.md](AGENTS.md).

### Pliki tylko w forku

Te pliki nie istnieją w upstream. Pliki w `fork/` i `public/fork/` mają dodatkowo nagłówek
„Fork-only”.

| Ścieżka | Po co |
|---|---|
| `fork/index.js` | Logowanie awarii z datą i godziną (`uncaughtException` kończy proces, `unhandledRejection` jest tylko logowane), linia startowa w logu |
| `public/fork/boot.js` | Ładowarka funkcji klienta forka (lista `features` z filtrem stron) |
| `public/fork/keepawake.js`, `keepawake.mp4`, `keepawake.webm` | Ekran tabletu nie gaśnie w pokoju gry przez `http` |
| `scripts/macos/*` | Gospodarz na Macu: `GameNest.command`, `install-launchd.sh`, `status.sh`, `uninstall-launchd.sh`, `common.sh` |
| `tests/fork-keepawake.test.js`, `tests/fork-syntax.test.js`, `tests/macos-scripts.test.js` | Testy plików forka |
| `tests/family/`, `tools/perf/` | Testy regresji z harnessów przeglądu (konwencja `todo`, opis w `tests/family/README.md`) i narzędzia wydajności (`tools/perf/README.md`). Zadanie T0.5. |
| `FORK.md`, `AGENTS.md`, `CLAUDE.md`, `docs/pl/` | Dokumentacja forka |

### Pliki upstream zmienione tylko dla forka

Oprócz poprawek przeznaczonych do upstream fork zmienia w plikach upstream tylko te miejsca
(dwa pierwsze to haki z budżetu). Przy synchronizacji sprawdź je w pierwszej kolejności:

| Plik | Zmiana |
|---|---|
| `server.js` | Hak `fork/index.js` (linia 11) |
| `public/game.html` | `<script src="/fork/boot.js" defer>` |
| `.gitignore` | Odblokowane `AGENTS.md` i `CLAUDE.md`; dodane `/content/` i `/data/` |
| `scripts/run-tests.js` | `npm test` uruchamia też `tests/family/*.test.js`, jeśli ten folder istnieje (T0.5) |

Pozostałe zmiany w plikach upstream to poprawki przeznaczone do PR-ów (patrz „Kolejność PR-ów
do upstream”).

## Gałęzie, tagi, remote'y

| Nazwa | Znaczenie |
|---|---|
| `upstream` | Remote `https://github.com/absswds/GameNest.git` |
| `origin` | Ten publiczny fork na GitHubie |
| `fork-base-v2.4.0` | Tag na `2b3502e`, ostatni commit upstream (v2.4.0+) przed zmianami forka. Punkt startu forka; jako punkt odniesienia dla `git diff` wystarcza tylko do pierwszej synchronizacji (patrz „Licencja…”). |
| `master` | Śledzi `upstream/master`. Nie ma własnych commitów forka; przy synchronizacji tylko `--ff-only`. |
| `tydzien-0` | Gałąź integracyjna Tygodnia 0: wszystkie zmiany forka. Dziś to ona jest wybrana w głównej kopii na Macu. |
| `t0/<zadanie>`, później `m1/<zadanie>` itd. | Gałęzie robocze jednego zadania, scalane do gałęzi integracyjnej etapu |

Uwagi:

- CI (`ci.yml`) uruchamia się przy pushu do `master` i przy pull requestach. Żeby CI sprawdziło
  `tydzien-0`, otwórz w forku PR `tydzien-0` → `master` (jako szkic; nie scalaj go, dopóki
  `master` ma zostać kopią upstream). **Uwaga:** w PR-ze z forka GitHub domyślnie ustawia
  „base repository” na `absswds/GameNest`. Zmień je na ten fork, inaczej powstanie PR do
  upstream z kilkudziesięcioma commitami forka. Alternatywa bez PR-a: osobny workflow tylko w
  forku (nowy plik) z `push: branches: [tydzien-0]`.
- `master` nie ma strażników workflowów (są tylko w gałęziach forka). Dopóki upstream nie
  przyjmie PR-a ze strażnikami:
  - nie wypychaj tagów upstream `v*` do `origin`: tag wskazuje commit upstream bez strażnika, więc
    `release.yml` mógłby utworzyć wydanie w forku;
  - push `master` do `origin` uruchomi build APK (`android-apk.yml`): strata minut CI, powstaje
    tylko artefakt, bez wydania;
  - najprościej wyłączyć w forku workflowy „Release” i „Build Android APK”
    (GitHub → Actions → workflow → „…” → Disable workflow).

## Synchronizacja z upstream

Co miesiąc albo po każdym wydaniu upstream. Budżet: 2–4 h. Potrzebny internet.

1. **Pobierz.**
   ```bash
   git fetch upstream --tags
   git log --oneline master..upstream/master
   ```
2. **Digest.** Zobacz, co się zmieniło w gorących plikach:
   ```bash
   git diff --stat master upstream/master -- server.js public/js/room-client.js \
     public/game.html public/index.html public/js/lang lang public/js/tutorials.js \
     public/js/game-catalog.js games/drawguess.js package-lock.json
   ```
   Zanotuj: nowe gry, nowe klucze językowe, nowe samouczki, nowe sprawdzenia `=== 'en'`,
   zmiany w plikach z hakami. Skrypt `scripts/upstream-digest.js` i cotygodniowy job dryfu są
   planowane w M2.
3. **Przesuń `master`.**
   ```bash
   git switch master
   git merge --ff-only upstream/master
   ```
4. **Scal do gałęzi forka** (dziś `tydzien-0`), najlepiej przez gałąź próbną:
   ```bash
   git switch -c sync/<wersja> tydzien-0
   git merge master            # albo: git merge v2.5.0
   ```
   Przy konflikcie: wersja upstream wygrywa, chyba że chodzi o hak forka albo naszą poprawkę,
   której upstream jeszcze nie ma. Jeśli upstream przyjął nasz PR, zostaw jego wersję i usuń
   naszą.
5. **Sprawdź haki i ślad forka.**
   ```bash
   grep -n "require('./fork')" server.js
   grep -n 'fork/boot.js' public/game.html
   git diff --stat master...HEAD    # ślad forka względem nowego upstream
   ```
   Porównaj ślad z tabelą „Pliki upstream zmienione tylko dla forka”. Pliki z przyjętych PR-ów
   powinny z niego zniknąć.
6. **Testy.**
   ```bash
   npm ci                      # tylko jeśli zmienił się package-lock.json (wymaga internetu)
   npm run check && npm test
   ```
7. **Rodzinna lista kontrolna** na iPadzie i tablecie z Androidem (10 min):
   lobby się ładuje, przełącznik języka działa, pokój UNO z botem i ⇅ startuje, bot rusza;
   Kalambury przyjmują własne polskie słowa; ekran nie gaśnie w pokoju; Mac odpowiada pod
   tym samym adresem.
8. **Scal** gałąź próbną do gałęzi forka, zaktualizuj Maca (`docs/pl/HOST.md`, „Aktualizacja”)
   i wpisz synchronizację do dziennika poniżej.

Po M2 dochodzi krok: szkic brakujących kluczy `pl` przez LLM, recenzja, zielony test parytetu.

### Dziennik synchronizacji

Dane do punktu decyzyjnego po M4 (kryterium: dwie kolejne synchronizacje po ponad dzień każda).

| Data | Upstream (od → do) | Czas | Konflikty (pliki) | Uwagi |
|---|---|---|---|---|
| | | | | |

## Kolejność PR-ów do upstream

PR-y przygotowujemy na gałęziach od `upstream/master` (cherry-pick commitów z gałęzi forka).
Testy z `tests/helpers/server.js` wymagają najpierw szwu testowego.

| # | Temat | Commity na `tydzien-0` |
|---|---|---|
| 1 | Lockfile (`registry.npmjs.org`, `.npmrc`, `.nvmrc`, strażnik w CI) i strażniki workflowów | `7c40e34`, `63b069d` |
| 2 | Szew testowy (`PORT=0`, `GAMENEST_NO_AUTOSTART`, `tests/helpers/server.js`) | `3f0747d` |
| 3 | Zweryfikowane poprawki błędów | `swap_seat` i boty: `7616bfb` `3abecf8` `ea575af` `bf319a8` `e74d898`; UNO: `b379946` `1e20689`; EK: `8d5c7a7` `53924ec`; drobne: `b93480e` `fc309e3` `e8a0e22` `fe5a596` `afb17e6` `60c42ed` `95afa51`; Kalambury: `15e2105` `3c31f4c` `92709dd` `5feb8e5` `b48c0db` `a7ccf1c` `c3921fa`; czytelność: `f942a9f` `ee0007b` `fbc1df6` `c2f5e7b` `a519dbc` `6401d3b` |
| 4 | Limity opcji i biała lista `lang` (później schemat opcji, M3) | `e85ff60`, `87e3e54`, `3c4356b`, `7e75407`, `8da1666`, `ea3161d` |
| 5 | Rdzeń i18n dla N języków | M2 |

Przed PR-em Kalamburów: `games/drawguess.js` używa wyrażeń `\p{...}`, a według
`bots/undercover.js:36` Node w aplikacji na Androida ich nie obsługuje (brak pełnego ICU).
`server.js` wczytuje przy starcie wszystkie `games/*.js` bez `try/catch`, więc APK z tym kodem
prawdopodobnie w ogóle by nie wystartował (nie tylko Kalambury). Trzeba to zastąpić jawnymi
zakresami znaków (patrz „Otwarte decyzje”). Na Macu problemu nie ma.

Commity forka (`fork/`, `public/fork/`, `scripts/macos/`, hak w `server.js` i `game.html`,
dokumentacja forka) nie idą do upstream.

## Licencja i informacja o modyfikacjach (Apache-2.0 §4(b))

- GameNest jest na licencji Apache-2.0. `LICENSE` i `NOTICE` zostają bez zmian i są
  rozpowszechniane razem z forkiem.
- Ślad forka liczymy względem ostatniego commita upstream scalonego do forka. `master` śledzi
  upstream, więc służą do tego trzy kropki (`master...HEAD`, punkt bazowy to wspólny przodek):
  ```bash
  git diff --stat --diff-filter=M master...HEAD   # pliki upstream zmienione w tym forku
  git diff --stat --diff-filter=A master...HEAD   # pliki dodane przez fork (także te dla PR-ów)
  ```
  Z remote'em `upstream` to samo daje `upstream/master...HEAD`. Do pierwszej synchronizacji
  wynik jest taki sam jak dla `fork-base-v2.4.0..HEAD`. Po scaleniu nowszego upstream
  porównanie z tagiem pokazałoby też zmiany samego upstream, więc go nie używaj.
  Historia Gita przy każdym pliku pokazuje, co i dlaczego zmieniono.
- Nowe pliki forka są wymienione w tabeli „Pliki tylko w forku”; te w `fork/` i `public/fork/`
  mają nagłówek „Fork-only”. Zmiany forka w plikach upstream wymienia tabela „Pliki upstream
  zmienione tylko dla forka”.
- Kod z zewnątrz: tylko na zgodnej licencji (MIT, BSD, Apache) i z wpisem w `NOTICE`. Z
  repozytoriów bez licencji lub na GPL/AGPL bierzemy tylko zasady gier.
- To notatka o zgodności, nie porada prawna.

## Treści prywatne (T0.4)

**Decyzja:** rodzinne treści i dane nie trafiają do tego repozytorium.

- `content/` w katalogu głównym: rodzinny quiz, ankiety Familiady, własne słowa do Kalamburów
  i Tajniaka. W `.gitignore`.
- `data/` w katalogu głównym: profile, wyniki, snapshoty pokojów. W `.gitignore`.
- W kolejnych etapach serwer będzie je czytał z `GAMENEST_CONTENT_DIR` (loader treści, M3) i
  `GAMENEST_DATA_DIR` (statystyki i trwałość pokojów, M6). Domyślnie będą to `content/` i
  `data/`. Dziś żaden kod ich jeszcze nie czyta.
- Te katalogi nie są w Gicie, więc kopię zapasową robi Time Machine na Macu.
- Później treści można przenieść do osobnego **prywatnego** repozytorium i wskazać je przez
  `GAMENEST_CONTENT_DIR`. Uwaga: forka publicznego repozytorium nie da się zmienić w prywatny.
  Prywatne może być tylko osobne repozytorium (nie fork) albo prywatna kopia.
- Ogólne paczki bez danych rodziny (np. polskie słowa do Kalamburów) mogą być w publicznym forku.

## Status Tygodnia 0

Stan gałęzi `tydzien-0` razem z tą dokumentacją. „Do sprawdzenia na urządzeniu”
znaczy: testy automatyczne przechodzą, brakuje próby na prawdziwym iPadzie lub tablecie.

| # | Zadanie | Status | Uwagi |
|---|---|---|---|
| T0.1 | Hydraulika forka | Zrobione; akcja właściciela | Remote `upstream` i tag `fork-base-v2.4.0` istnieją lokalnie. Strażniki workflowów: `63b069d`. `FORK.md`: ta gałąź. **Właściciel:** wypchnąć tag i gałąź, włączyć Actions w forku, sprawdzić, że tag testowy (np. `v0.0.0-test`) **na commicie z `tydzien-0`** nie tworzy wydania ani APK, potem usunąć ten tag (lokalnie i na GitHubie). Tag na `master` nie ma strażnika (patrz „Gałęzie…”). |
| T0.2 | Lockfile | Zrobione | `7c40e34`: 95 adresów npmmirror → npmjs, `.npmrc`, `.nvmrc` (22), strażnik w CI. `npm ci` działa na npm 12. Job na Node 18 był już w CI upstream; lokalnie nie ma Node 18, więc sprawdzi go dopiero CI forka. |
| T0.3 | Wytyczne dla agentów | Zrobione | `AGENTS.md`, `CLAUDE.md` (`@AGENTS.md`), odblokowane w `.gitignore`. `.claude/settings.json` celowo nie powstał: dopiero po przejrzeniu przez właściciela. |
| T0.4 | Prywatność treści | Zrobione | `content/` i `data/` w `.gitignore`; sekcja wyżej. |
| T0.5 | Harnessy w `tests/family/` | Zrobione | `tests/family/` z testami regresji. 17 otwartych błędów to podtesty `todo` (M1.1, M1.5, M1.6, M1.11): nie psują `npm test`; opis i mapowanie harness → test w `tests/family/README.md`. Zielony `npm test` oznacza `ℹ fail 0`; długi blok „✖ failing tests” na końcu wyniku to właśnie te podtesty `todo`, a nie błędy. `scripts/run-tests.js` uruchamia też `tests/family/*.test.js`. Narzędzia wydajności w `tools/perf/` (poza `npm test`; wyniki bazowe z przeglądu w `tools/perf/README.md`). |
| T0.6 | Szew testowy | Zrobione | `3f0747d`. Zamiast `require.main === module` jest `GAMENEST_NO_AUTOSTART=1`, bo `desktop-entry.js` i Android polegają na tym, że `require('./server')` startuje serwer. `PORT=0` działa; `npm test` przechodzi przy zajętym porcie 3000. |
| T0.7 | Boty przy `swap_seat` i `start_game` | Zrobione; do sprawdzenia na urządzeniu | Najpierw czerwony test (`7616bfb`), potem `3abecf8`. Test e2e: bot po ⇅ rusza po ~1 s w UNO i Reversi. Nazwa bota idzie za botem: po ⇅ „Bot 2” może siedzieć na pierwszym miejscu. |
| T0.8 | UNO: zapomniane UNO | Zrobione | `1e20689`: kara 2 karty, gra toczy się dalej; `{cardId, uno:true}` to jeden ruch. Przycisk UNO widać już przy 2 kartach. Kara jest automatyczna (bez „złapania”). |
| T0.9 | EK: Defuse dla każdego | Zrobione | `53924ec`: każdy gracz ma Defuse przy 2–6 graczach. 6 Defuse do 5 graczy, 7 przy 6 graczach (zasady Party Pack); w talii zostają 2 zapasowe (1 przy 5–6 graczach). Plan mówił „n+2”. |
| T0.10 | Limity opcji | Zrobione | `botDepth`/`botNodes` odrzucane, nieznany poziom trudności → normal, rozmiar planszy Reversi przycięty, opcje czasowe do doby, łącznie do **16 KB** (nie 8 KB: inaczej nie mieszczą się własne karty „Prawdy czy wyzwania”), odrzucona opcja wraca u gospodarza. Test e2e: trzy złośliwe `set_option` odrzucone, pokój dalej działa; RSS 95 → 100 MB. |
| T0.11 | Keep-awake przez `http` | Zrobione; do sprawdzenia na urządzeniu; decyzja właściciela | Odstępstwo od planu: wideo jest **niewyciszone** (z cichą ścieżką dźwięku) i bez `loop`, bo wyciszone i zapętlone nie blokuje wygaszania ani w WebKit, ani w Chrome. Skutek: na iPadzie strona przejmuje sesję audio, więc **muzyka z innych aplikacji się zatrzymuje**, a w „Teraz odtwarzane” może się pojawić „GameNest”; Android może ściszać inne aplikacje. Działa po pierwszym dotknięciu, przez cały czas otwarcia strony pokoju (także w poczekalni). Sprawdzone tylko w Chromium na Macu (`pmset` pokazał „Video Wake Lock”), nie na iPadzie. |
| T0.12 | Gospodarz na Macu v1 | Zrobione; akcja właściciela | `scripts/macos/*` i `fork/index.js`. Testowane tylko na sucho (`--dry-run`, `status.sh`, krótkie uruchomienie `GameNest.command`). Prawdziwej instalacji LaunchAgenta, restartu Maca i wznowienia po `kill` nikt jeszcze nie sprawdził. Zgoda w zaporze: ręcznie, raz. |
| T0.13 | Drobne widoczne błędy | Zrobione | Błędy dołączania i tworzenia pokoju w języku gracza (`fc309e3`, `60c42ed`), przegrana w solo Sudoku (`e8a0e22`), 24 punkty do 6 graczy (`fe5a596`), `bt_clear` (`afb17e6`), liczby graczy w katalogu dla 24 punktów i Da Vinci (`95afa51`). |
| T0.14 | Kalambury po polsku | Zrobione; do sprawdzenia na urządzeniu | Własne słowa dzielone po przecinku, średniku i nowej linii (spacja dzieli tylko między znakami chińskimi), do 30 znaków, maska pokazuje przerwę między słowami, „zolw” trafia „żółw”, pola zgadywania do 50 znaków. Ryzyko dla Androida: wyrażenia `\p{...}` mogą zatrzymać start całego serwera w APK (patrz „Kolejność PR-ów”). |
| T0.15 | Czytelność | Zrobione | `--text-muted` #999 → #6c6c6c (WCAG AA na jasnych tłach), tekst samouczków ciemniejszy i większy, chip długości słowa w Kalamburach. Bez zmian: arena Liar's Dice i kolor `--accent`. |
| T0.16 | Instrukcja gospodarza i test urządzeń | Instrukcja zrobiona; test: akcja właściciela | [docs/pl/HOST.md](docs/pl/HOST.md). Wyniki testu wpisać w sekcji poniżej. |

Pełny zestaw testów na `tydzien-0` z tą dokumentacją (Node 24, macOS): `npm test` daje 895
testów, 889 zaliczonych, 0 błędów, 6 pominiętych (testy MCP, bo `mcp/node_modules` nie jest
zainstalowane); `npm run check` sprawdza 307 plików bez błędów.

## Wyniki testu urządzeń (T0.16)

Do wypełnienia przez właściciela. Wyniki ustalają priorytety M4 (wydajność, zegar, TV).
Jak przygotować tablety: [docs/pl/HOST.md](docs/pl/HOST.md).

**Data testu:**
**Gałąź / commit na Macu:**
**Adres użyty na tabletach:**

| Urządzenie | Model | System | Przeglądarka |
|---|---|---|---|
| iPad | | iPadOS | Safari |
| Tablet z Androidem (najstarszy) | | Android | Chrome |

| # | Sprawdzenie | Jak | iPad | Android |
|---|---|---|---|---|
| 1 | Polskie litery w imionach | Imiona „Łucja”, „Gośka”, „Żaneta” (pole imienia ma limit 8 znaków). Czy litery są czytelne i w tym samym kroju co reszta tekstu? | | |
| 2 | Czas ładowania strony pokoju | Na najstarszym tablecie: od dotknięcia „Join” lub zeskanowania QR do widoku poczekalni, w sekundach. Strona ładuje 2,2–2,4 MB JS. Pierwsze wejście i drugie. | | |
| 3 | Płynność Węża | Snake Battle z 2–3 botami, 2 minuty. Płynnie / czasem szarpie / nie da się grać. | | |
| 4 | Zegar tabletu a Mac | Różnica w sekundach między zegarem tabletu a Maca (odliczania w grach liczą się zegarem tabletu). | | |
| 5 | Keep-awake 10 min | Domyślna Autoblokada (np. 2 min), wejście do pokoju, jedno dotknięcie, 10 min bez dotykania. Czy ekran nie zgasł? Czy muzyka z innej aplikacji się zatrzymała? | | |
| 6 | UNO ⇅ z botem | Pokój UNO, dodaj bota, ⇅ z botem, start. Czy bot rusza w ≤ 3 s? | | |
| 7 | Kalambury (Draw & Guess): polskie słowa | W poczekalni „Game Settings” → pole „Custom words” → „Save Custom Words”. Słowa „biały niedźwiedź, Pałac Kultury”: 2 hasła i widoczna przerwa w masce. Hasło „żółw”, zgadywanie „zolw”: zaliczone? | | |
| 8 | (opcjonalnie) UNO na 3 graczy: zapomniane UNO | Ty i 2 boty. Przy 2 kartach zagraj kartę bez dotknięcia „UNO!”. Czy dostajesz 2 karty kary, a gra toczy się dalej i nikt inny nie wygrywa? | | |
| 9 | (opcjonalnie) Exploding Kittens na 6 graczy | Ty i 5 botów; ⇅ zamień się z botem na 5. lub 6. miejscu, start. Czy masz Defuse na ręce? (Wcześniej gracze 5–6 go nie mieli.) | | |

Nazwy gier i przycisków są po angielsku, bo do etapu M2 interfejs jest chiński lub angielski.
Zapisz wersję iPadOS najstarszego iPada: Kalambury używają `overflow-wrap: anywhere`, które
wymaga iPadOS 15.4 lub nowszego.

**Mac (gospodarz):**

- [ ] `scripts/macos/install-launchd.sh` zainstalowany; po restarcie Maca i zalogowaniu
      serwer działa bez otwierania Terminala.
- [ ] `pmset -g assertions` (albo `status.sh`) pokazuje `caffeinate`.
- [ ] Po zabiciu procesu `node` lobby wraca w ~10 s, a `server.out.log` ma nową linię
      „GameNest process … starting”.
- [ ] Zapora: tablety łączą się przy włączonej zaporze macOS.
- [ ] (opcjonalnie) Hotspot: przy włączonym Udostępnianiu internetu przez Wi‑Fi
      `scripts/macos/install-launchd.sh --dry-run >/dev/null` pokazuje adres `192.168.2.x`
      w sekcji „Players would open”.

**Uwagi i wnioski dla M4:**

## Otwarte decyzje

Zebrane z raportów zadań Tygodnia 0. Do rozstrzygnięcia przez właściciela.

1. **Keep-awake:** czy akceptujemy niewyciszone wideo (na iPadzie zatrzymuje muzykę z innych
   aplikacji)? Czy ma działać tylko w trakcie gry, a nie w całym pokoju? Alternatywy:
   Autoblokada „Nigdy” lub Dostęp nadzorowany na tabletach do gry, HTTPS z lokalnym CA.
2. **Kalambury a Android:** zastąpić `\p{...}` w `games/drawguess.js` jawnymi zakresami przed
   PR-em do upstream. Kompromis dla chińskich list rozdzielanych spacją (`c3921fa`) opisać w PR.
3. **UNO:** kara automatyczna czy „złapanie” przez innych graczy? Komunikat „X zapomniał UNO:
   +2”? Czy łatwe boty mają czasem zapominać, żeby dzieci widziały zasadę?
4. **Exploding Kittens:** 7 Defuse przy 6 graczach (Party Pack) zamiast „n+2” z planu?
   Rozdanie 4 kart zamiast oficjalnych 7 zostało bez zmian.
5. **Hak w `server.js`:** zostaje warunkowy (`fs.existsSync`), czy dopisać `fork/` do list
   kopiowania dla Androida (to edycja `android/` i workflowów)? Czy zostawić linię startową
   procesu w logu (widać ją też w testach i na Androidzie)?
6. **Opcje pokoju:** czy blokować też `botTemp`, `botMaxLoss`, `botLossK` (nieszkodliwe, ale
   ustawialne przez klienta)?
7. **Nazwy botów po ⇅:** czy domyślne „Bot N” mają się zmieniać razem z miejscem?
8. **Czytelność, dalszy ciąg:** kontrast `--accent` (2,35:1), `--lb-text-3` w lobby (2,98:1),
   arena Liar's Dice.
9. **Model gałęzi:** która gałąź jest „rodzinna” na dłużej (dziś `tydzien-0`) i czy zostaje
   domyślną na GitHubie zamiast `master`?
10. **`NOTICE`:** dopisać linię o modyfikacjach forka, czy wystarczy ten plik?
11. **Zapamiętane opcje pokoju:** klient gospodarza zapisuje opcję w `localStorage`
    (`gn_opts_<gra>`), zanim serwer ją przyjmie. Odrzucona wartość (w praktyce tekst powyżej
    16 KB) wraca w każdym nowym pokoju tej gry. Poprawić teraz czy razem ze schematem opcji (M3)?
12. **2048 solo:** przegrana nadal pokazuje „Opponent Wins”. Poprawić tak jak w Sudoku?
13. **`npm run check` a `fork/`:** dopisać `fork` do celów `scripts/check-syntax.js`
    (jednowyrazowa zmiana pliku upstream) czy zostać przy `tests/fork-syntax.test.js`?

Pozostałe drobne pytania (np. nagłówek „Fork-only” w `scripts/macos/*`, kontrast `--lb-accent`)
są w raportach zadań Tygodnia 0, poza repozytorium.

## Punkt decyzyjny po M4

Po M4 (½ dnia) decydujemy: nakładka czy selektywne rozwidlenie. Kryteria: (a) upstream odrzucił
szwy widza, schematu opcji lub puli wątków; (b) dwie kolejne synchronizacje kosztowały ponad
dzień każda (dziennik wyżej); (c) ostatnie wydania nie przyniosły niczego, w co gra ta rodzina.
Decyzję wpisać tutaj.

**Decyzja:** (jeszcze nie podjęta)
