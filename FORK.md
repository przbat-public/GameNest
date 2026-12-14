# FORK.md: rodzinny fork GameNest

**English summary.** This is a family fork (a separate copy on GitHub) of the original project
[absswds/GameNest](https://github.com/absswds/GameNest) ("upstream"), licensed under Apache-2.0.
It runs on a Mac without internet as a game server on the home local network (LAN), for a
Polish family's tablets and phones. It stays a thin overlay close to the original project:
general fixes go to the original project as pull requests first, features that only this fork
needs live in new files (`fork/`, `public/fork/`, `scripts/macos/`, `docs/pl/`), and family
content and data stay out of this public repository (`content/` and `data/` are listed in
`.gitignore`, so Git does not store them). Section 4(b) of the Apache-2.0 licence requires a
notice of the changes. As that notice, `git diff --stat --diff-filter=M master...HEAD` lists the
original project's files this fork changes (relative to the last commit of the original project
merged into the fork; the `master` branch is a plain copy of the original project),
`--diff-filter=A` lists the files the fork adds, and the files that exist only in the fork are
listed below. The rest of this document is in Polish. Guidelines for coding assistants based on
artificial intelligence ("agents") are in [AGENTS.md](AGENTS.md); the manual for the person who
runs the server on the Mac is in [docs/pl/HOST.md](docs/pl/HOST.md).

---

## Cel

GameNest to serwer gier planszowych, karcianych i imprezowych w sieci lokalnej. Ten fork, czyli
własna kopia oryginalnego projektu [absswds/GameNest](https://github.com/absswds/GameNest) (po
angielsku nazywanego „upstream”), dostosowuje go do jednego domu:

- Mac jest gospodarzem: działa na nim serwer, bez internetu;
- gracze używają iPadów, tabletów z Androidem i telefonów pod adresem `http://<IP-Maca>:3000`,
  gdzie `<IP-Maca>` to adres Maca w sieci domowej (adres IP);
- interfejs i treści mają być po polsku i bezpieczne dla dzieci;
- gra ma się nie zawieszać i nie wymagać wiedzy technicznej od osoby, która obsługuje Maca.

Plan rozwoju jest prowadzony poza repozytorium (plik „Plan rozwoju GameNest szczegółowy.md”).
Zaczyna się od etapu „Tydzień 0: szybkie poprawki”, potem są kolejno etapy: „Nic się nie
zawiesza” (stabilność), „Wszystko po polsku”, „Nasze treści i tryb dla dzieci”, „Telewizor jako
plansza”, „Polskie klasyki” oraz „Liga rodzinna i sztuczna inteligencja przy stole”. Ten plik
streszcza to, czego potrzeba do pracy na kodzie.

## Model nakładki

Fork jest **cienką nakładką blisko oryginalnego projektu**: dodaje własne pliki, a w plikach
oryginalnego projektu zmienia jak najmniej linii. Oryginalny projekt wydaje nową wersję mniej
więcej co 3 tygodnie, a każda linia zmieniona w jego pliku może dać konflikt przy synchronizacji
(scalaniu nowej wersji oryginalnego projektu do forka). Próbne scalanie (symulacja merge'a)
pokazało, że nakładka, która dodaje pliki i podpina się do kodu dopiero w czasie działania
programu, przechodzi kolejne wydania bez konfliktów. Głęboka przebudowa kodu (refaktor) dawała
konflikt na około 600 liniach.

### Gdzie trafia kod

| Koszyk | Zawartość |
|---|---|
| **Pull request do oryginalnego projektu** (kod zgodny z Node 18, od razu też w forku) | Poprawka pliku `package-lock.json` (lockfile, czyli lista dokładnych wersji zależności); strażniki workflowów (workflow to plik w `.github/workflows/` z automatycznym zadaniem GitHub Actions, a strażnik to warunek, dzięki któremu zadania tworzące wydanie i aplikację na Androida działają tylko w oryginalnym repozytorium); szew testowy (szew to miejsce w kodzie, w które można wpiąć inne zachowanie; tutaj testy same uruchamiają serwer na wolnym porcie); przebudowa botów przy zamianie miejsc (`swap_seat`); przejęcie opuszczonego miejsca przez bota; limity i schemat opcji pokoju; rdzeń tłumaczeń interfejsu (i18n, czyli obsługa wielu języków) dla dowolnej liczby języków, z językiem wybieranym osobno przez każdego gracza; poprawki Kalamburów; brakujący tekst przycisku `bt_clear` w Big Two; limity czasu myślenia botów i pula wątków, w których liczą się ruchy botów; ładowanie kodu, który rysuje daną grę (renderera), dopiero gdy jest potrzebny, oraz pamięć podręczna przeglądarki (cache); rola widza (oglądanie gry bez miejsca przy stole); czas serwera (`serverNow`) w stanie gry, żeby odliczania na tabletach zgadzały się z Makiem; pełny tekst licencji czcionek OFL (SIL Open Font License) |
| **Nowe pliki tylko w forku** | `public/js/lang/pl.js`, `catalog-pl.js`, `lang/server-pl.js`, `public/js/tutorials-pl.js`, `public/fork/*` (ładowarka `boot.js`, podtrzymanie ekranu tabletu, wybór języka, strona `/tv` dla telewizora), `fork/*` (ładowanie treści rodzinnych, panel administracyjny, statystyki, obsługa modelu językowego, czyli sztucznej inteligencji), `scripts/macos/*`, nowe gry |
| **Prywatne repozytorium lub katalogi wpisane do `.gitignore`** | `content/` (rodzinny quiz, ankiety Familiady, własne słowa) i `data/` (profile, wyniki, zapisane stany pokojów, czyli snapshoty), ładowane przez zmienne środowiskowe `GAMENEST_CONTENT_DIR` i `GAMENEST_DATA_DIR`. Szczegóły: sekcja „Treści prywatne”. |
| **Nie ruszać** | `android/`, `desktop-entry.js`, konfiguracja `pkg` w `package.json` (budowanie wersji na Windows), `README.md`, `README.zh-CN.md`, dokumentacja oryginalnego projektu (`docs/ARCHITECTURE.md`, `docs/releases/`, `.github/*.md`). Usunięcie lub przepisanie tych plików daje konflikt przy każdej ich zmianie w oryginalnym projekcie. W workflowach dodajemy tylko strażniki. |

### Budżet haków

Hak to jedna linia w pliku oryginalnego projektu, która ładuje kod forka. Funkcje forka mogą
zmieniać pliki oryginalnego projektu tylko w tych miejscach:

| Hak | Stan |
|---|---|
| `server.js` ładuje `fork/index.js` (oraz, dopóki oryginalny projekt nie przyjmie własnego punktu podpięcia dla zdarzeń, wywołania, które powiadamiają kod forka o zdarzeniach na serwerze) | Jest, linia 12. Warunkowy (`fs.existsSync`), bo kopia projektu w aplikacji na Androida nie zawiera `fork/`; bez warunku aplikacja na Androida (plik instalacyjny APK) zbudowana z forka padałaby przy starcie. |
| Jeden `<script src="/fork/boot.js" defer></script>` w `public/game.html` i w `public/index.html` | Jest w `game.html` (po `room-client.js`). W `index.html` jeszcze go nie ma; dojdzie razem z wyborem języka w etapie „Wszystko po polsku”. |
| Rejestr języków | Planowany w etapie „Wszystko po polsku” (jako część rdzenia tłumaczeń, najlepiej jako pull request do oryginalnego projektu). |

Pozostałe zasady:

- **Bez edycji kodu HTML stron.** Elementy interfejsu forka dodajemy w czasie działania strony
  skryptami z `public/fork/*`.
- **Bez masowego formatowania** i bez tłumaczenia chińskich komentarzy.
- **Najpierw czerwony test** (test, który nie przechodzi, bo pokazuje błąd), potem poprawka.
  Commit z czerwonym testem jest widoczny w historii.
- **Licencje.** Z repozytoriów bez licencji lub na licencji GPL bierzemy zasady gier, nie kod.
  Zapożyczenia na licencji MIT wpisujemy do `NOTICE`.
- Szczegóły dla agentów (asystentów sztucznej inteligencji, którzy edytują kod):
  [AGENTS.md](AGENTS.md).

### Pliki tylko w forku

Te pliki nie istnieją w oryginalnym projekcie. Pliki w `fork/` i `public/fork/` mają dodatkowo
nagłówek „Fork-only”.

| Ścieżka | Po co |
|---|---|
| `fork/index.js` | Zapisuje awarie w logu z datą i godziną (nieobsłużony wyjątek, `uncaughtException`, kończy proces; nieobsłużone odrzucenie obietnicy, `unhandledRejection`, jest tylko zapisywane w logu) oraz linię startową w logu |
| `public/fork/boot.js` | Ładuje funkcje forka w przeglądarce (lista `features`; przy każdej funkcji podane są strony, na których działa) |
| `public/fork/keepawake.js`, `keepawake.mp4`, `keepawake.webm` | Ekran tabletu nie gaśnie w pokoju gry, także gdy strona jest otwarta przez nieszyfrowane `http` |
| `scripts/macos/*` | Gospodarz na Macu (uruchamianie serwera na Macu): `GameNest.command`, `install-launchd.sh`, `status.sh`, `uninstall-launchd.sh`, `common.sh` |
| `tests/fork-keepawake.test.js`, `tests/fork-syntax.test.js`, `tests/macos-scripts.test.js` | Testy plików forka |
| `tests/family/`, `tools/perf/` | Testy regresji (pilnują, żeby błąd nie wrócił), zbudowane ze skryptów odtwarzających błędy z przeglądu kodu z grudnia 2026 (testy znanych, jeszcze nienaprawionych błędów są oznaczone `todo`; opis w `tests/family/README.md`), oraz narzędzia do pomiaru wydajności (`tools/perf/README.md`). Powstały w etapie „Tydzień 0: szybkie poprawki”. |
| `FORK.md`, `AGENTS.md`, `CLAUDE.md`, `docs/pl/` | Dokumentacja forka |

### Pliki oryginalnego projektu zmienione tylko dla forka

Oprócz poprawek przeznaczonych dla oryginalnego projektu fork zmienia w jego plikach tylko te
miejsca (dwa pierwsze to haki z budżetu opisanego w sekcji „Budżet haków”). Przy synchronizacji
sprawdź je w pierwszej kolejności:

| Plik | Zmiana |
|---|---|
| `server.js` | Hak ładujący `fork/index.js` (linia 12) |
| `public/game.html` | `<script src="/fork/boot.js" defer>` |
| `.gitignore` | `AGENTS.md` i `CLAUDE.md` nie są już ignorowane; dodane `/content/` i `/data/` |
| `scripts/run-tests.js` | `npm test` uruchamia też `tests/family/*.test.js`, jeśli ten folder istnieje |

Pozostałe zmiany w plikach oryginalnego projektu to poprawki przeznaczone do pull requestów
(patrz „Kolejność pull requestów do oryginalnego projektu”).

## Gałęzie, tagi i zdalne repozytoria

| Nazwa | Znaczenie |
|---|---|
| `upstream` | Zdalne repozytorium (remote) oryginalnego projektu: `https://github.com/absswds/GameNest.git` |
| `origin` | Ten publiczny fork na GitHubie |
| `fork-base-v2.4.0` | Tag na commicie `2b3502e`: ostatni commit oryginalnego projektu (wersja v2.4.0 z późniejszymi commitami) przed zmianami forka. Punkt startu forka. Jako punkt odniesienia dla `git diff` wystarcza tylko do pierwszej synchronizacji (patrz sekcja „Licencja i informacja o modyfikacjach” niżej). |
| `master` | Kopia gałęzi `master` oryginalnego projektu (`upstream/master`). Nie ma własnych commitów forka; przy synchronizacji przesuwamy ją tylko przez `git merge --ff-only`. |
| `quick-wins` | Gałąź zbierająca zmiany etapu „Tydzień 0: szybkie poprawki”; zawiera wszystkie zmiany forka. Dziś to ona jest wybrana w głównej kopii repozytorium na Macu. |
| `t0/<zadanie>`, później `m1/<zadanie>` i tak dalej | Gałęzie robocze jednego zadania, scalane do gałęzi, która zbiera zmiany danego etapu. Przedrostek oznacza etap: `t0` to „Tydzień 0: szybkie poprawki”, `m1` to „Nic się nie zawiesza”, `m2` to „Wszystko po polsku” i dalej w kolejności etapów z sekcji „Cel”. |

Uwagi:

- Automatyczne testy na GitHubie (GitHub Actions, workflow `ci.yml`) uruchamiają się przy
  wypchnięciu (push) do `master` i przy pull requestach. Żeby sprawdziły `quick-wins`, otwórz w
  forku pull request `quick-wins` → `master` (jako szkic, czyli draft; nie scalaj go, dopóki
  `master` ma zostać kopią oryginalnego projektu). **Uwaga:** w pull requeście z forka GitHub domyślnie
  ustawia „base repository” na `absswds/GameNest`. Zmień je na ten fork, inaczej powstanie pull
  request do oryginalnego projektu z kilkudziesięcioma commitami forka. Alternatywa bez pull
  requesta: osobny workflow tylko w forku (nowy plik) z `push: branches: [quick-wins]`.
  Taki szkic jest już otwarty: [pull request nr 1](https://github.com/przbat-public/GameNest/pull/1).
- W gałęzi `master` workflowy nie mają strażników (strażniki są tylko w gałęziach forka). Dopóki
  oryginalny projekt nie przyjmie pull requesta ze strażnikami:
  - nie wypychaj tagów oryginalnego projektu `v*` do `origin`: tag wskazuje commit oryginalnego
    projektu bez strażnika, więc `release.yml` mógłby utworzyć wydanie w forku;
  - wypchnięcie `master` do `origin` uruchomi budowanie aplikacji na Androida
    (`android-apk.yml`): to strata minut automatycznych zadań na GitHubie, a powstaje tylko plik
    wynikowy (artefakt), bez wydania;
  - najprościej wyłączyć w forku workflowy „Release” i „Build Android APK”
    (GitHub → Actions → workflow → „…” → Disable workflow).

## Synchronizacja z oryginalnym projektem

Co miesiąc albo po każdym wydaniu oryginalnego projektu. Budżet: 2–4 godziny. Potrzebny internet.

1. **Pobierz.**
   ```bash
   git fetch upstream --tags
   git log --oneline master..upstream/master
   ```
2. **Przejrzyj zmiany.** Zobacz, co się zmieniło w „gorących” plikach, czyli tych, których zmiany
   najczęściej dotykają forka:
   ```bash
   git diff --stat master upstream/master -- server.js public/js/room-client.js \
     public/game.html public/index.html public/js/lang lang public/js/tutorials.js \
     public/js/game-catalog.js games/drawguess.js package-lock.json
   ```
   Zanotuj: nowe gry, nowe klucze tekstów interfejsu, nowe samouczki, nowe sprawdzenia
   `=== 'en'` (traktują każdy język inny niż angielski jak chiński), zmiany w plikach z hakami.
   Skrypt `scripts/upstream-digest.js` (automatyczny przegląd zmian) i cotygodniowe automatyczne
   sprawdzanie, jak bardzo fork odbiega od oryginalnego projektu, są planowane w etapie
   „Wszystko po polsku”.
3. **Przesuń `master`.**
   ```bash
   git switch master
   git merge --ff-only upstream/master
   ```
4. **Scal do gałęzi forka** (dziś `quick-wins`), najlepiej przez gałąź próbną:
   ```bash
   git switch -c sync/<wersja> quick-wins
   git merge master            # albo: git merge v2.5.0
   ```
   Przy konflikcie wygrywa wersja oryginalnego projektu, chyba że chodzi o hak forka albo naszą
   poprawkę, której oryginalny projekt jeszcze nie ma. Jeśli oryginalny projekt przyjął nasz
   pull request, zostaw jego wersję i usuń naszą.
5. **Sprawdź haki i ślad forka** (listę plików, które fork zmienia i dodaje).
   ```bash
   grep -n "require('./fork')" server.js
   grep -n 'fork/boot.js' public/game.html
   git diff --stat master...HEAD    # ślad forka względem nowej wersji oryginalnego projektu
   ```
   Porównaj ślad z tabelą „Pliki oryginalnego projektu zmienione tylko dla forka”. Pliki z pull
   requestów przyjętych przez oryginalny projekt powinny z niego zniknąć.
6. **Testy.**
   ```bash
   npm ci                      # tylko jeśli zmienił się package-lock.json (wymaga internetu)
   npm run check && npm test
   ```
7. **Rodzinna lista kontrolna** na iPadzie i tablecie z Androidem (10 minut):
   lobby (strona startowa z listą gier i pokojów) się ładuje, przełącznik języka działa; pokój
   UNO z botem, w którym zamieniono miejsca przyciskiem zamiany miejsc (⇅), startuje, a bot
   rusza; Kalambury przyjmują własne polskie słowa; ekran nie gaśnie w pokoju; Mac odpowiada pod
   tym samym adresem.
8. **Scal** gałąź próbną do gałęzi forka, zaktualizuj Maca (`docs/pl/HOST.md`, sekcja
   „Aktualizacja”) i wpisz synchronizację do dziennika poniżej.

Po etapie „Wszystko po polsku” dochodzi krok: model językowy (sztuczna inteligencja) przygotowuje
szkic brakujących polskich tekstów (kluczy `pl`), człowiek go sprawdza, a test parytetu (każdy
tekst ma wersję polską) musi przechodzić.

### Dziennik synchronizacji

Dane do punktu decyzyjnego po etapie „Telewizor jako plansza” (ostatnia sekcja tego pliku).
Jedno z kryteriów: dwie kolejne synchronizacje trwały ponad dzień każda.

| Data | Wersja oryginalnego projektu (od → do) | Czas | Konflikty (pliki) | Uwagi |
|---|---|---|---|---|
| | | | | |

## Kolejność pull requestów do oryginalnego projektu

Pull requesty przygotowujemy na gałęziach utworzonych od `upstream/master`, przenosząc na nie
commity z gałęzi forka (`git cherry-pick`). Testy, które korzystają z `tests/helpers/server.js`,
wymagają, żeby najpierw został przyjęty szew testowy (pull request nr 2).

| # | Temat | Commity na `quick-wins` |
|---|---|---|
| 1 | Plik `package-lock.json` (adresy `registry.npmjs.org`, `.npmrc`, `.nvmrc`, sprawdzenie adresów w automatycznych testach na GitHubie) i strażniki workflowów | `7c40e34`, `63b069d` |
| 2 | Szew testowy (`PORT=0` uruchamia serwer na dowolnym wolnym porcie, `GAMENEST_NO_AUTOSTART` wyłącza samoczynny start serwera, pomocnik testów `tests/helpers/server.js`) | `3f0747d` |
| 3 | Zweryfikowane poprawki błędów | zamiana miejsc (`swap_seat`) i boty: `7616bfb` `3abecf8` `ea575af` `bf319a8` `e74d898`; UNO: `b379946` `1e20689`; Exploding Kittens: `8d5c7a7` `53924ec`; drobne widoczne błędy: `b93480e` `fc309e3` `e8a0e22` `fe5a596` `afb17e6` `60c42ed` `95afa51`; Kalambury: `15e2105` `3c31f4c` `92709dd` `5feb8e5` `b48c0db` `a7ccf1c` `c3921fa`; czytelność: `f942a9f` `ee0007b` `fbc1df6` `c2f5e7b` `a519dbc` `6401d3b` |
| 4 | Limity opcji pokoju i lista dozwolonych wartości opcji `lang` (później schemat opcji, w etapie „Nasze treści i tryb dla dzieci”) | `e85ff60`, `87e3e54`, `3c4356b`, `7e75407`, `8da1666`, `ea3161d` |
| 5 | Rdzeń tłumaczeń (i18n) dla dowolnej liczby języków | Powstanie w etapie „Wszystko po polsku” |

Kalambury a Android: pierwsza wersja poprawki używała w wyrażeniach regularnych klas znaków
`\p{...}`, których Node w aplikacji na Androida nie obsługuje (brakuje w nim pełnej biblioteki
obsługi Unicode, ICU), więc aplikacja na Androida w ogóle by nie wystartowała. Zastąpiono je
jawnymi zakresami znaków (`03ebd8e`), a `tests/server-regex-portability.test.js` pilnuje, żeby
`\p{...}` nie wróciło do kodu serwera. Polskie litery są też zamieniane na litery bez polskich
znaków według tabeli, bo bez tej biblioteki `normalize()` nic nie robi.

Commity forka (`fork/`, `public/fork/`, `scripts/macos/`, hak w `server.js` i `game.html`,
dokumentacja forka) nie trafiają do oryginalnego projektu.

## Licencja i informacja o modyfikacjach (Apache-2.0, punkt 4(b))

- GameNest jest na licencji Apache-2.0. `LICENSE` i `NOTICE` zostają bez zmian i są
  rozpowszechniane razem z forkiem.
- Ślad forka liczymy względem ostatniego commita oryginalnego projektu scalonego do forka.
  `master` jest kopią oryginalnego projektu, więc służą do tego trzy kropki (`master...HEAD`;
  punktem odniesienia jest wtedy wspólny przodek obu gałęzi):
  ```bash
  git diff --stat --diff-filter=M master...HEAD   # pliki oryginalnego projektu zmienione w tym forku
  git diff --stat --diff-filter=A master...HEAD   # pliki dodane przez fork (także te dla pull requestów)
  ```
  Ze zdalnym repozytorium `upstream` to samo daje `upstream/master...HEAD`. Do pierwszej
  synchronizacji wynik jest taki sam jak dla `fork-base-v2.4.0..HEAD`. Po scaleniu nowszej wersji
  oryginalnego projektu porównanie z tagiem pokazałoby też zmiany samego oryginalnego projektu,
  więc go wtedy nie używaj. Historia Gita przy każdym pliku pokazuje, co i dlaczego zmieniono.
- Nowe pliki forka są wymienione w tabeli „Pliki tylko w forku”; te w `fork/` i `public/fork/`
  mają nagłówek „Fork-only”. Zmiany forka w plikach oryginalnego projektu wymienia tabela
  „Pliki oryginalnego projektu zmienione tylko dla forka”.
- Kod z zewnątrz: tylko na zgodnej licencji (MIT, BSD, Apache) i z wpisem w `NOTICE`. Z
  repozytoriów bez licencji lub na licencjach GPL/AGPL bierzemy tylko zasady gier.
- To notatka o zgodności z licencją, nie porada prawna.

## Treści prywatne

**Decyzja:** rodzinne treści i dane nie trafiają do tego repozytorium.

- `content/` w katalogu głównym: rodzinny quiz, ankiety Familiady, własne słowa do Kalamburów
  i Tajniaka. W `.gitignore`.
- `data/` w katalogu głównym: profile, wyniki, zapisane stany pokojów (snapshoty). W
  `.gitignore`.
- W kolejnych etapach serwer będzie je czytał z katalogów wskazanych przez zmienne
  środowiskowe `GAMENEST_CONTENT_DIR` (ładowanie treści, etap „Nasze treści i tryb dla dzieci”)
  i `GAMENEST_DATA_DIR` (statystyki i trwałe zapisywanie pokojów, etap „Liga rodzinna i sztuczna
  inteligencja przy stole”). Domyślnie będą to `content/` i `data/`. Dziś żaden kod ich jeszcze
  nie czyta.
- Te katalogi nie są w Gicie, więc kopię zapasową robi Time Machine na Macu.
- Później treści można przenieść do osobnego **prywatnego** repozytorium i wskazać je przez
  `GAMENEST_CONTENT_DIR`. Uwaga: forka publicznego repozytorium nie da się zmienić w prywatny.
  Prywatne może być tylko osobne repozytorium (nie fork) albo prywatna kopia.
- Ogólne paczki bez danych rodziny (na przykład polskie słowa do Kalamburów) mogą być w
  publicznym forku.

## Status etapu „Tydzień 0: szybkie poprawki”

Stan gałęzi `quick-wins` razem z tą dokumentacją. „Do sprawdzenia na urządzeniu”
znaczy: testy automatyczne przechodzą, brakuje próby na prawdziwym iPadzie lub tablecie.

| Zadanie | Status | Uwagi |
|---|---|---|
| Podstawowe ustawienia forka: zdalne repozytorium `upstream`, tag startowy, strażniki workflowów, ten plik | Zrobione; potrzebny krok właściciela | Zdalne repozytorium `upstream` i tag `fork-base-v2.4.0` istnieją w lokalnej kopii. Strażniki workflowów: `63b069d`. `FORK.md` powstał w tej gałęzi (`quick-wins`). Gałąź `quick-wins` jest na GitHubie, a GitHub Actions w forku działają (14.12.2026 uruchomiły się dla pull requesta nr 1). **Właściciel:** wypchnąć tag `fork-base-v2.4.0`, sprawdzić, że tag testowy (na przykład `v0.0.0-test`) **na commicie z `quick-wins`** nie tworzy wydania ani aplikacji na Androida, potem usunąć ten tag (lokalnie i na GitHubie). Tag na commicie z `master` wskazuje kod bez strażnika (patrz „Gałęzie, tagi i zdalne repozytoria”). |
| Naprawa pliku `package-lock.json` | Zrobione | `7c40e34`: 95 adresów przepisanych z serwera lustrzanego `registry.npmmirror.com` na `registry.npmjs.org`, `.npmrc`, `.nvmrc` (Node 22), sprawdzenie adresów w automatycznych testach na GitHubie. `npm ci` działa na npm 12. Testy na Node 18 były już w automatycznych testach oryginalnego projektu. Na Macu nie ma Node 18, ale 14.12.2026 automatyczne testy na GitHubie w forku przeszły dla tej gałęzi na Node 18, 20, 22 i 24 (pull request nr 1). |
| Wytyczne dla agentów (asystentów sztucznej inteligencji, którzy edytują kod) | Zrobione | `AGENTS.md` i `CLAUDE.md` (zawiera tylko linię `@AGENTS.md`, która wczytuje `AGENTS.md`); oba nie są już ignorowane przez `.gitignore`. `.claude/settings.json` (ustawienia Claude Code dla repozytorium) celowo nie powstał: powstanie dopiero po przejrzeniu przez właściciela. |
| Decyzja o prywatności treści rodzinnych | Zrobione | `content/` i `data/` w `.gitignore`; szczegóły w sekcji „Treści prywatne” wyżej. |
| Przeniesienie skryptów odtwarzających błędy z przeglądu kodu do `tests/family/` | Zrobione | `tests/family/` zawiera testy regresji. 17 otwartych błędów to podtesty oznaczone `todo`: taki test opisuje znany, jeszcze nienaprawiony błąd; jego wynik jest raportowany, ale nie psuje `npm test`. Naprawią je zadania etapu „Nic się nie zawiesza”: przejęcie opuszczonego miejsca przez bota, stała długość fazy wiedźmy w Wilkołakach, zasady UNO (dobieranie kart, efekt karty startowej, koniec gry przy pustych stosach) i zadanie dodatkowe, jeśli starczy czasu: pasowanie bota w Go. Opis i tabela, który skrypt odpowiada któremu testowi: `tests/family/README.md`. Udany (zielony) `npm test` oznacza `ℹ fail 0` w podsumowaniu; długi blok „✖ failing tests” na końcu wyniku to właśnie te podtesty `todo`, a nie błędy. `scripts/run-tests.js` uruchamia też `tests/family/*.test.js`. Narzędzia do pomiaru wydajności są w `tools/perf/` (poza `npm test`; wyniki pomiarów z przeglądu, do porównań, w `tools/perf/README.md`). |
| Szew testowy: testy same uruchamiają serwer | Zrobione | `3f0747d`. Zamiast warunku `require.main === module` jest zmienna `GAMENEST_NO_AUTOSTART=1`, bo `desktop-entry.js` (wersja na Windows) i aplikacja na Androida polegają na tym, że `require('./server')` uruchamia serwer. `PORT=0` (dowolny wolny port) działa; `npm test` przechodzi, gdy port 3000 jest zajęty. |
| Przebudowa botów przy zamianie miejsc (`swap_seat`) i starcie gry (`start_game`) | Zrobione; do sprawdzenia na urządzeniu | Wcześniej po zamianie miejsc gry UNO, Da Vinci, Monopoly i Reversi zawieszały się na pierwszej turze bota. Najpierw czerwony test (`7616bfb`), potem poprawka (`3abecf8`). Test całego przebiegu: po zamianie miejsc przyciskiem ⇅ bot rusza po około 1 sekundzie w UNO i Reversi. Nazwa bota przechodzi razem z botem: po zamianie „Bot 2” może siedzieć na pierwszym miejscu. |
| UNO: zapomniane UNO | Zrobione | `1e20689`: kara to 2 karty, a gra toczy się dalej; zagranie karty razem z zawołaniem UNO (`{cardId, uno:true}`) to jeden ruch. Przycisk UNO widać już przy 2 kartach. Kara jest automatyczna (inni gracze nie muszą nikogo „złapać”). |
| Exploding Kittens: karta Defuse (rozbrojenie) dla każdego gracza | Zrobione | `53924ec`: każdy gracz ma Defuse przy 2–6 graczach. 6 kart Defuse do 5 graczy, 7 przy 6 graczach (zasady wydania Party Pack); w talii zostają 2 zapasowe (1 przy 5–6 graczach). Plan rozwoju mówił o „n+2” kartach (liczba graczy plus 2). |
| Limity opcji pokoju | Zrobione | Opcje `botDepth` i `botNodes` są odrzucane, nieznany poziom trudności zamienia się na „normal”, rozmiar planszy Reversi jest przycinany, opcje czasowe najwyżej do doby, wszystkie opcje razem najwyżej **16 KB (kilobajtów)** (nie 8 KB: inaczej nie mieszczą się własne karty „Prawdy czy wyzwania”), a u gospodarza pokoju (gracza, który zarządza pokojem; na początku jest nim ten, kto go założył) odrzucona opcja wraca do wartości obowiązującej w pokoju. Test całego przebiegu: trzy złośliwe zmiany opcji (`set_option`) odrzucone, pokój dalej działa; pamięć zajmowana przez proces serwera wzrosła z 95 do 100 MB (megabajtów). |
| Ekran tabletu nie gaśnie (keep-awake), także przez nieszyfrowane `http` | Zrobione; do sprawdzenia na urządzeniu; decyzja właściciela | Odstępstwo od planu rozwoju (plan zakładał wyciszone, zapętlone wideo): wideo jest **niewyciszone** (z cichą ścieżką dźwięku) i bez atrybutu `loop` (zapętlenia), bo wyciszone i zapętlone wideo nie blokuje wygaszania ekranu ani w silniku Safari (WebKit), ani w Chrome. Skutek: na iPadzie strona przejmuje odtwarzanie dźwięku, więc **muzyka z innych aplikacji się zatrzymuje**, a w „Teraz odtwarzane” może się pojawić „GameNest”; Android może ściszać inne aplikacje. Działa po pierwszym dotknięciu, przez cały czas otwarcia strony pokoju (także w poczekalni). Sprawdzone tylko w przeglądarce Chromium na Macu (polecenie `pmset` pokazało „Video Wake Lock”), nie na iPadzie. |
| Gospodarz na Macu, pierwsza wersja | Zrobione; potrzebny krok właściciela | `scripts/macos/*` i `fork/index.js`. Testowane tylko na sucho, bez instalowania (`--dry-run`, `status.sh`, krótkie uruchomienie `GameNest.command`). Prawdziwej instalacji LaunchAgenta (usługi macOS, która uruchamia serwer po zalogowaniu), restartu Maca i ponownego uruchomienia serwera po zabiciu procesu (`kill`) nikt jeszcze nie sprawdził. Zgodę w zaporze macOS trzeba dać ręcznie, raz. |
| Drobne widoczne błędy | Zrobione | Komunikaty błędów przy dołączaniu do pokoju i tworzeniu pokoju są w języku gracza (`fc309e3`, `60c42ed`); przegrana w jednoosobowym Sudoku nie jest już pokazywana jako remis (`e8a0e22`); gra 24 punkty przyjmuje najwyżej 6 graczy (`fe5a596`); przycisk w Big Two nie pokazuje już surowego klucza `bt_clear` (`afb17e6`); poprawione liczby graczy w katalogu gier dla 24 punktów i Da Vinci (`95afa51`). |
| Kalambury po polsku | Zrobione; do sprawdzenia na urządzeniu | Własne słowa są dzielone po przecinku, średniku i nowej linii (spacja dzieli tylko między znakami chińskimi), hasło ma do 30 znaków, maska hasła (podpowiedź z zakrytymi literami) pokazuje przerwę między słowami, zgadywanie „zolw” zalicza hasło „żółw”, pola zgadywania przyjmują do 50 znaków. Działa w aplikacji na Androida (bez wyrażeń `\p{...}`, `03ebd8e`). |
| Czytelność tekstu | Zrobione | Kolor przygaszonego tekstu `--text-muted` zmieniony z #999 na #6c6c6c, więc na jasnych tłach spełnia minimalny kontrast tekstu 4,5:1 zalecany przez wytyczne dostępności stron internetowych (WCAG, poziom AA); tekst samouczków jest ciemniejszy i większy; w Kalamburach jest etykieta z długością hasła. Bez zmian: arena (stół gry) w Liar's Dice i kolor `--accent`. |
| Instrukcja dla osoby, która obsługuje Maca, i test na urządzeniach | Instrukcja zrobiona; test: do zrobienia przez właściciela | [docs/pl/HOST.md](docs/pl/HOST.md). Wyniki testu wpisać w sekcji „Wyniki testu urządzeń” poniżej. |

Pełny zestaw testów na `quick-wins` z tą dokumentacją (Node 24, macOS): `npm test` daje 929
testów, 906 zaliczonych, 0 błędów, 6 pominiętych i 17 testów `todo`. Pominięte są testy pakietu
`mcp/`, który pozwala programowi sztucznej inteligencji zająć miejsce przy stole przez protokół
MCP (Model Context Protocol); są pominięte, bo `mcp/node_modules` nie jest zainstalowane. Testy
`todo` to znane błędy w `tests/family/`, które mają naprawić zadania etapu „Nic się nie
zawiesza”. `npm run check` sprawdza 318 plików bez błędów.

## Wyniki testu urządzeń

Do wypełnienia przez właściciela. Wyniki ustalają priorytety etapu „Telewizor jako plansza”
(wydajność, zegar, telewizor). Jak przygotować tablety: [docs/pl/HOST.md](docs/pl/HOST.md).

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
| 2 | Czas ładowania strony pokoju | Na najstarszym tablecie: od dotknięcia „Join” lub zeskanowania kodu QR do widoku poczekalni, w sekundach. Strona ładuje 2,2–2,4 MB kodu JavaScript. Pierwsze wejście i drugie. | | |
| 3 | Płynność Węża | Snake Battle z 2–3 botami, 2 minuty. Płynnie / czasem szarpie / nie da się grać. | | |
| 4 | Zegar tabletu a Mac | Różnica w sekundach między zegarem tabletu a Maca (odliczania w grach liczą się zegarem tabletu). | | |
| 5 | Ekran nie gaśnie przez 10 minut | Domyślna Autoblokada (na przykład 2 minuty), wejście do pokoju, jedno dotknięcie, 10 minut bez dotykania. Czy ekran nie zgasł? Czy muzyka z innej aplikacji się zatrzymała? | | |
| 6 | UNO: zamiana miejsc z botem | Pokój UNO, dodaj bota, zamień się z nim miejscami przyciskiem zamiany miejsc (⇅), start. Czy bot rusza w ciągu 3 sekund? | | |
| 7 | Kalambury (Draw & Guess): polskie słowa | W poczekalni „Game Settings” → pole „Custom words” → „Save Custom Words”. Słowa „biały niedźwiedź, Pałac Kultury”: 2 hasła i widoczna przerwa w masce hasła. Hasło „żółw”, zgadywanie „zolw”: zaliczone? | | |
| 8 | (opcjonalnie) UNO na 3 graczy: zapomniane UNO | Ty i 2 boty. Przy 2 kartach zagraj kartę bez dotknięcia „UNO!”. Czy dostajesz 2 karty kary, a gra toczy się dalej i nikt inny nie wygrywa? | | |
| 9 | (opcjonalnie) Exploding Kittens na 6 graczy | Ty i 5 botów; przyciskiem ⇅ zamień się z botem na 5. lub 6. miejscu, start. Czy masz Defuse na ręce? (Wcześniej gracze 5–6 go nie mieli.) | | |

Nazwy gier i przycisków są po angielsku, bo do etapu „Wszystko po polsku” interfejs jest po
chińsku lub po angielsku. Zapisz wersję iPadOS najstarszego iPada: Kalambury używają reguły
stylu `overflow-wrap: anywhere` (łamanie długich słów), która wymaga iPadOS 15.4 lub nowszego.

**Mac (gospodarz):**

- [ ] `scripts/macos/install-launchd.sh` zainstalowany; po restarcie Maca i zalogowaniu
      serwer działa bez otwierania Terminala.
- [ ] `pmset -g assertions` (albo `status.sh`) pokazuje `caffeinate` (program, który nie
      pozwala Macowi zasnąć).
- [ ] Po zabiciu procesu `node` lobby wraca w około 10 sekund, a `server.out.log` ma nową linię
      „GameNest process … starting”.
- [ ] Zapora: tablety łączą się przy włączonej zaporze macOS.
- [ ] (opcjonalnie) Hotspot: przy włączonym Udostępnianiu internetu przez Wi‑Fi
      `scripts/macos/install-launchd.sh --dry-run >/dev/null` pokazuje adres `192.168.2.x`
      w sekcji „Players would open”.

**Uwagi i wnioski dla etapu „Telewizor jako plansza”:**

## Otwarte decyzje

Zebrane z raportów z zadań etapu „Tydzień 0: szybkie poprawki”. Do rozstrzygnięcia przez
właściciela.

1. **Podtrzymanie ekranu (keep-awake):** czy akceptujemy niewyciszone wideo (na iPadzie
   zatrzymuje muzykę z innych aplikacji)? Czy ma działać tylko w trakcie gry, a nie w całym
   pokoju? Alternatywy: Autoblokada „Nigdy” lub Dostęp nadzorowany na tabletach do gry,
   szyfrowane połączenie (HTTPS) z własnym, lokalnym urzędem certyfikacji (CA).
2. **Kalambury w pull requeście do oryginalnego projektu:** opisać kompromis dla chińskich list
   rozdzielanych spacją (`c3921fa`) i to, że angielskie listy rozdzielane samą spacją („cat dog
   bird”) są teraz jednym hasłem.
3. **UNO:** kara automatyczna czy „złapanie” przez innych graczy? Komunikat „X zapomniał UNO:
   +2”? Czy łatwe boty mają czasem zapominać, żeby dzieci widziały zasadę?
4. **Exploding Kittens:** 7 kart Defuse przy 6 graczach (zasady wydania Party Pack) zamiast
   „n+2” (liczba graczy plus 2) z planu rozwoju? Rozdanie 4 kart zamiast oficjalnych 7 zostało
   bez zmian.
5. **Hak w `server.js`:** zostaje warunkowy (`fs.existsSync`), czy dopisać `fork/` do list
   folderów kopiowanych do aplikacji na Androida (to edycja `android/` i workflowów)? Czy
   zostawić linię startową procesu w logu (widać ją też w testach i na Androidzie)?
6. **Opcje pokoju:** czy blokować też `botTemp`, `botMaxLoss`, `botLossK` (nieszkodliwe, ale
   przeglądarka gracza może je ustawić)?
7. **Nazwy botów po zamianie miejsc:** czy domyślne nazwy „Bot N” (Bot 1, Bot 2 i tak dalej)
   mają się zmieniać razem z miejscem?
8. **Czytelność, dalszy ciąg:** kontrast koloru `--accent` (2,35:1), `--lb-text-3` w lobby
   (2,98:1), arena w Liar's Dice.
9. **Model gałęzi:** która gałąź jest „rodzinna” na dłużej (dziś `quick-wins`) i czy zostaje
   domyślną na GitHubie zamiast `master`?
10. **`NOTICE`:** dopisać linię o modyfikacjach forka, czy wystarczy ten plik?
11. **Zapamiętane opcje pokoju:** przeglądarka gospodarza pokoju zapisuje opcję w pamięci
    przeglądarki (`localStorage`, klucz `gn_opts_<gra>`), zanim serwer ją przyjmie. Odrzucona
    wartość (w praktyce tekst powyżej 16 KB) wraca w każdym nowym pokoju tej gry. Poprawić teraz
    czy razem ze schematem opcji (etap „Nasze treści i tryb dla dzieci”)?
12. **2048 w grze jednoosobowej:** przegrana nadal pokazuje „Opponent Wins”. Poprawić tak jak w
    Sudoku?
13. **`npm run check` a `fork/`:** dopisać `fork` do katalogów sprawdzanych przez
    `scripts/check-syntax.js` (zmiana jednego słowa w pliku oryginalnego projektu) czy zostać przy
    `tests/fork-syntax.test.js`?

Pozostałe drobne pytania (na przykład nagłówek „Fork-only” w `scripts/macos/*`, kontrast
`--lb-accent`) są w raportach z zadań etapu „Tydzień 0: szybkie poprawki”, poza repozytorium.

## Punkt decyzyjny po etapie „Telewizor jako plansza”

Po tym etapie decydujemy (na samą decyzję przewidziano pół dnia pracy): zostajemy przy nakładce
czy przechodzimy na selektywne rozwidlenie (fork, który przejmuje z oryginalnego projektu tylko
wybrane zmiany). Kryteria: (a) oryginalny projekt odrzucił szwy (punkty podpięcia) dla roli widza,
schematu opcji lub puli wątków dla botów; (b) dwie kolejne synchronizacje kosztowały ponad dzień
każda (sekcja „Dziennik synchronizacji” wyżej); (c) ostatnie wydania nie przyniosły niczego, w co
gra ta rodzina. Decyzję wpisać tutaj.

**Decyzja:** (jeszcze nie podjęta)
