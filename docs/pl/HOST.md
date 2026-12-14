# GameNest na Macu: instrukcja gospodarza

Mac jest serwerem gier, czyli komputerem, który prowadzi rozgrywkę. Tablety i telefony łączą
się z nim przez domowe Wi‑Fi i grają w przeglądarce internetowej. Internet nie jest potrzebny
do grania. Potrzebny jest tylko raz: do instalacji i aktualizacji.

W tej instrukcji `~/GameNest` oznacza folder z GameNest na Macu. Znak `~` to Twój folder
domowy (ten z Twoją nazwą użytkownika). Jeśli GameNest jest w innym folderze, wpisz jego
ścieżkę, czyli jego położenie na dysku.

Komendy (polecenia tekstowe) wpisujesz w aplikacji **Terminal**. Aby ją otworzyć, naciśnij
⌘ + spacja (otworzy się wyszukiwarka Spotlight), wpisz „Terminal” i naciśnij Enter. Każdą
komendę wpisz albo wklej i zatwierdź klawiszem Enter. Tekst po znaku `#` w komendach to tylko
komentarz z wyjaśnieniem.

`sudo` to słowo, które uruchamia komendę z uprawnieniami administratora Maca. Nigdy nie
dopisuj `sudo` przed skryptami GameNest (plikami z folderu `scripts/macos/`).

## 1. Pierwsza instalacja (raz, z internetem)

1. **Node.js** (program, na którym działa serwer GameNest). Pobierz ze strony nodejs.org
   aktualną wersję oznaczoną LTS (wersja z długim wsparciem), 22 lub nowszą. Zainstaluj
   pobrany plik `.pkg` (zwykły instalator macOS). Sprawdź w Terminalu:
   ```bash
   node -v
   ```
   Wynik to np. `v24.11.0`. Pierwsza liczba ma być 22 lub większa (absolutne minimum: 18).
2. **Kod GameNest** (pliki programu). Trzymaj go poza folderami Biurko, Dokumenty i Pobrane.
   Usługa w tle (sposób B w sekcji 2) może nie mieć dostępu do tych folderów.
   ```bash
   git clone <adres forka na GitHubie> ~/GameNest
   cd ~/GameNest
   git switch quick-wins
   ```
   `git` to program do pobierania kodu. Pierwsza komenda pobiera kod do folderu `~/GameNest`.
   Zamiast `<adres forka na GitHubie>` (razem z nawiasami `< >`) wpisz adres naszej rodzinnej
   kopii GameNest na GitHubie. Taką kopię cudzego projektu nazywa się forkiem; nasza jest
   kopią projektu absswds/GameNest. Druga komenda przechodzi do folderu `~/GameNest`. Trzecia
   wybiera gałąź `quick-wins`, czyli wersję kodu, której używamy.

   Jeśli macOS zaproponuje instalację narzędzi wiersza poleceń (Command Line Tools, potrzebne
   do `git`), zgódź się. Którą gałąź uruchamiać, podaje plik [FORK.md](../../FORK.md) (dziś
   `quick-wins`).
3. **Biblioteki** (dodatkowe części programu, z których korzysta GameNest). Komenda `npm ci`
   pobiera je z internetu:
   ```bash
   cd ~/GameNest
   npm ci
   ```
   Uruchamiaj `npm ci` tylko z internetem. Najpierw usuwa stare biblioteki, a bez sieci nie
   pobierze nowych.
4. **Próbny start.** W Finderze otwórz folder `~/GameNest/scripts/macos/` i kliknij dwa razy
   plik `GameNest.command`. Otworzy się okno Terminala z adresem dla graczy, np.
   `http://192.168.1.50:3000`. Część `192.168.1.50` to adres IP, czyli numer Maca w domowej
   sieci. Liczba `3000` po dwukropku to port: numer, pod którym serwer GameNest czeka na
   tablety. Wpisz ten adres w przeglądarce na tablecie.
5. **Zapora** (ochrona macOS przed połączeniami z innych urządzeń): sekcja 3.
6. **Autostart**, czyli samoczynne uruchamianie serwera (zalecany): sekcja 2, sposób B.
7. **Stały adres Maca w domowej sieci**: sekcja 4.
8. **Przygotowanie tabletów**: sekcje 5–7.

## 2. Uruchamianie i zatrzymywanie

### Sposób A: ręcznie, dwuklikiem

- Kliknij dwa razy plik `scripts/macos/GameNest.command` w folderze `~/GameNest`.
- Okno Terminala musi zostać otwarte. Pokazuje adresy dla graczy i komunikaty serwera.
- Mac nie usypia, dopóki okno jest otwarte.
- **Zatrzymanie:** naciśnij w tym oknie Ctrl+C (klawisze Control i C razem) albo zamknij okno.
- Skrót na Biurku tworzy ta komenda (wystarczy raz):
  ```bash
  ln -s ~/GameNest/scripts/macos/GameNest.command ~/Desktop/GameNest.command
  ```
- Jeśli GameNest działa już jako usługa w tle (sposób B), okno tylko o tym napisze i nic nie
  uruchomi. To nie jest błąd.

### Sposób B: usługa w tle (autostart)

Usługa w tle to program, który macOS uruchamia sam, bez otwierania okna. Takie usługi
uruchamia część macOS o nazwie launchd. Skrypt `install-launchd.sh` zgłasza do niej GameNest.

```bash
cd ~/GameNest
scripts/macos/install-launchd.sh --dry-run   # podgląd, nic nie zmienia
scripts/macos/install-launchd.sh             # instalacja
```

Pierwsza komenda przechodzi do folderu GameNest. Druga, z dopiskiem `--dry-run` („na próbę”),
tylko pokazuje, co zostałoby zrobione. Trzecia instaluje usługę.

Po instalacji:

- serwer startuje sam po zalogowaniu na Macu;
- po awarii launchd uruchamia go ponownie po około 10 sekundach;
- Mac nie usypia, dopóki serwer działa (pilnuje tego program macOS `caffeinate`);
- logi, czyli zapis komunikatów i błędów serwera, są w folderze `~/Library/Logs/GameNest/`
  (pliki `server.out.log` i `server.err.log`).

Ważne:

- Po restarcie Maca **trzeba się zalogować**. Serwer startuje dopiero po zalogowaniu.
- Instalator zapamiętuje ścieżkę do Node.js, czyli miejsce, w którym Node.js jest
  zainstalowany. Po aktualizacji lub zmianie Node.js uruchom `install-launchd.sh` jeszcze raz.
- Port (liczba po dwukropku w adresie): jeśli instalujesz bez dodatkowych opcji, serwer używa
  portu 3000. Gdy port 3000 jest zajęty przez inny program, serwer używa jednego z portów
  3001…3005. Jeśli dopiszesz do komendy instalacji `--port 3000`, port się nie zmienia, ale
  przy zajętym porcie serwer nie wystartuje.

**Stan usługi:**
```bash
scripts/macos/status.sh       # stan, adresy dla graczy, ostatnie 20 linii logów
scripts/macos/status.sh 50    # ostatnie 50 linii
```
`status.sh` pokazuje adresy tylko wtedy, gdy usługa w tle działa.

**Wyłączenie autostartu** (logi zostają). Najpierw podgląd, potem właściwe wyłączenie:
```bash
scripts/macos/uninstall-launchd.sh --dry-run
scripts/macos/uninstall-launchd.sh
```

### Gdzie znaleźć adres dla graczy

Te napisy są po angielsku. „Players open” znaczy „gracze otwierają”, a „Players would
open” znaczy „gracze otworzyliby”.

- **Sposób A:** w oknie `GameNest.command`, pod napisem „Players open”.
- **Sposób B:** w wyniku komendy `scripts/macos/status.sh`, pod „Players open” (tylko gdy
  usługa działa).
- **Zawsze, nawet bez uruchomionego serwera:**
  ```bash
  scripts/macos/install-launchd.sh --dry-run >/dev/null
  ```
  Adresy są pod „Players would open”. Ta komenda niczego nie zmienia. Dopisek `>/dev/null`
  ukrywa długi tekst techniczny, który nie jest tu potrzebny.
- Gdy serwer działa: otwórz w Safari na samym Macu stronę
  `http://localhost:3000/network-info` (`localhost` oznacza „ten sam komputer”). Adres dla
  graczy jest w polu `url`.

## 3. Zapora macOS (raz)

Zapora to ochrona macOS, która może blokować połączenia przychodzące z innych urządzeń, także
z tabletów.

Sprawdź: **Ustawienia systemowe → Sieć → Zapora** (po angielsku Firewall). Jeśli jest
wyłączona, nic nie rób. Jeśli jest włączona, wybierz jeden z trzech sposobów:

1. Uruchom w Terminalu, w folderze `~/GameNest`:
   ```bash
   scripts/macos/install-launchd.sh --dry-run >/dev/null
   ```
   Dopisek `>/dev/null` ukrywa długi tekst w formacie XML (zapis ustawień usługi). Gdy zapora
   blokuje Node.js, na końcu pojawią się dwie komendy
   `sudo /usr/libexec/ApplicationFirewall/socketfilterfw …`. To komendy zapory macOS, nie
   skrypty GameNest. Wpisz je w Terminalu (możesz je skopiować i wkleić). Terminal poprosi o
   hasło administratora Maca. Jeśli tych komend nie ma, Node.js jest już dozwolony. (Bez
   `>/dev/null` te komendy są nad tekstem XML, nie na końcu. Prawdziwa instalacja, czyli
   komenda bez `--dry-run`, pokazuje je na samym końcu.)
2. Albo w oknie ustawień: **Zapora → Opcje… → „+”** i wybierz plik programu `node`. Jego
   ścieżkę pokazuje linia zaczynająca się od `node:` w podglądzie `--dry-run` (komenda z
   punktu 1). W oknie wyboru pliku naciśnij ⌘ + Shift + G i wklej tę ścieżkę. Potem ustaw
   „Zezwalaj na połączenia przychodzące”.
3. Albo gdy macOS sam zapyta, czy „node” może przyjmować połączenia przychodzące, wybierz
   „Pozwól” (po angielsku Allow).

Opcja „Blokuj wszystkie połączenia przychodzące” musi być wyłączona. Po aktualizacji Node.js
ścieżka do niego może się zmienić: wtedy powtórz tę sekcję.

## 4. Stały adres Maca (rezerwacja adresu w routerze)

Router to domowe urządzenie, które tworzy sieć Wi‑Fi. Sam przydziela urządzeniom adresy IP
(ta funkcja routera nazywa się DHCP). Bez rezerwacji Mac może kiedyś dostać inny adres.

Tablety pamiętają język i imię osobno dla każdego adresu. Kod QR i zakładki też wskazują adres.
Dlatego Mac powinien mieć zawsze ten sam. Rezerwacja adresu sprawia, że router zawsze daje
Macowi ten sam adres IP.

1. Na Macu: **Ustawienia systemowe → Wi‑Fi → Szczegóły…** przy sieci domowej.
   - „Prywatny adres Wi‑Fi” ustaw na „Wyłączone” albo „Stały” (nie „Rotacyjny”).
   - Zanotuj adres MAC i obecny adres IP. Adres MAC to identyfikator, po którym router
     rozpoznaje Maca w tej sieci Wi‑Fi. Zanotuj ten, który widać w tym oknie (nazwa nie ma
     związku z nazwą komputera Mac).
2. Otwórz panel routera, czyli stronę ustawień routera w przeglądarce. Jej adres jest zwykle
   na naklejce na routerze, np. `http://192.168.1.1`. Znajdź tam ustawienia DHCP i
   „rezerwację adresu” (po angielsku Address reservation albo Static lease). Przypisz Macowi,
   rozpoznawanemu po adresie MAC, jego obecny adres IP.
3. Wyłącz i włącz Wi‑Fi na Macu. Adres dla graczy (sekcja 2, „Gdzie znaleźć adres dla
   graczy”) powinien być ten sam.

Na iPadach działa też adres z nazwą Maca zamiast liczb: `http://<nazwa-maca>.local:3000`.
Pokazują go te same miejsca co adres dla graczy (linia z `.local`). Android nie zawsze go
rozumie, więc na tabletach używaj adresu IP (tego z liczbami).

## 5. Dołączanie z tabletów

- Mac i tablety muszą być w tej samej sieci Wi‑Fi. Sieć dla gości (osobna sieć Wi‑Fi dla
  gości w routerze) często izoluje urządzenia, czyli nie pozwala im łączyć się ze sobą.
- Na tablecie otwórz Safari lub Chrome i wpisz adres dla graczy (sekcja 2, „Gdzie znaleźć adres
  dla graczy”), np. `http://192.168.1.50:3000`. Dodaj go do zakładek albo do ekranu początkowego.
- Safari może pisać o niezabezpieczonym połączeniu. To dlatego, że adres zaczyna się od `http`
  (połączenie bez szyfrowania), a nie od `https`. W domowej sieci to normalne.
- Po otwarciu adresu widać lobby, czyli stronę główną z listą gier.
- **Kto zakłada grę:** wybiera grę i dotyka „Create Room” („Utwórz pokój”). W poczekalni
  pokoju widać kod pokoju i kod QR.
- **Pozostali gracze:** skanują kod QR aparatem tabletu albo wpisują kod pokoju w pole „Enter
  room code” („Wpisz kod pokoju”) i dotykają „Join” („Dołącz”), albo wybierają pokój z listy
  „LAN Rooms” (pokoje w sieci domowej).
- Pokój zakładaj na stronie otwartej przez **adres IP**. Kod QR zawiera adres, przez który
  otwarto stronę, a Android może nie otworzyć adresu `.local`.
- Imię gracza: najwyżej 8 znaków.
- Nie wychodź z pokoju w trakcie partii. Tablet zablokowany w grze dłużej niż 2 minuty traci
  miejsce, a jego tury są pomijane. Poprawka jest planowana w etapie „Nic się nie zawiesza”
  planu rozwoju GameNest (etap poprawek stabilności).

## 6. Ekran tabletu nie może gasnąć

**iPad, tablet tylko do gry:**
**Ustawienia → Ekran i jasność → Autoblokada → Nigdy.**

**iPad dla dziecka: Dostęp nadzorowany.** To funkcja iPada, która trzyma tablet w jednej
aplikacji. Wyjście z niej wymaga kodu.

1. **Ustawienia → Dostępność → Dostęp nadzorowany**: włącz.
2. W „Ustawieniach kodu” ustaw kod. W „Autoblokadzie ekranu” wybierz „Nigdy”.
3. Otwórz grę w Safari i naciśnij trzy razy przycisk górny (albo przycisk Początek). Wybierz
   „Start”.
4. Aby zakończyć: znowu naciśnij trzy razy ten sam przycisk, wpisz kod i wybierz „Zakończ”.

**Android:** **Ustawienia → Wyświetlacz → Limit czasu ekranu** (albo „Wygaszanie ekranu”) →
najdłuższy czas. Nazwy zależą od producenta.

**Automatyczna ochrona przed wygaszaniem ekranu (po angielsku keep-awake).** Na stronach
otwartych przez `http` (bez szyfrowania) przeglądarki nie pozwalają stronie blokować
wygaszania ekranu. Dlatego strona pokoju, po pierwszym dotknięciu, odtwarza niewidoczne, ciche
wideo ze ścieżką dźwiękową. Dopóki wideo jest odtwarzane, ekran nie gaśnie. Działa przez cały
czas otwarcia pokoju, także w poczekalni.

Skutki uboczne:

- **iPad zatrzymuje muzykę** grającą w innej aplikacji (np. Spotify). W Centrum sterowania może
  się pokazać „GameNest”.
- Na iPadzie dźwięk sygnalizujący turę gracza może być słyszalny nawet przy wyciszeniu.
- Android może ściszać inne aplikacje.

Nikt jeszcze nie sprawdził tego na prawdziwym iPadzie (test w sekcji 10). Jeśli ekran mimo to
gaśnie, użyj Autoblokady „Nigdy” albo Dostępu nadzorowanego.

## 7. Język

Dopóki nie zostanie ukończony etap „Wszystko po polsku” planu rozwoju GameNest, interfejs
(napisy i przyciski) jest po chińsku (domyślnie) albo po angielsku. Na każdym tablecie zrób to
raz:

1. Otwórz lobby, czyli stronę główną z listą gier (adres dla graczy z sekcji 5).
2. W prawym górnym rogu dotknij przycisku **„中/EN”** (中 to chiński, EN to angielski). Strona
   przeładuje się po angielsku.

Przeglądarka pamięta wybór dla tego adresu. Trzeba go powtórzyć po zmianie adresu (np. adres IP
z liczbami zamiast adresu z `.local`), w trybie prywatnym przeglądarki i po wyczyszczeniu
danych witryn.

Safari może też zapomnieć wybór po ok. tygodniu korzystania z Safari bez wejścia na GameNest.
Skrót na ekranie początkowym (Udostępnij → „Do ekranu początkowego”) temu zapobiega. Jeśli
skrót otwiera się jak osobna aplikacja (bez paska adresu), ma własną pamięć: wybierz w nim
język raz jeszcze.

Pokój założony z angielskiego interfejsu ma też angielskie komunikaty serwera. Część tekstów w
niektórych grach nadal jest po chińsku. Polski interfejs przyjdzie w etapie „Wszystko po
polsku”.

## 8. Gdy coś nie działa

| Objaw | Co zrobić |
|---|---|
| Tablet nie otwiera strony | Czy tablet i Mac są w tej samej sieci Wi‑Fi? Czy serwer działa: okno `GameNest.command` jest otwarte (sposób A) albo `scripts/macos/status.sh` pokazuje `pid` (numer działającego procesu serwera) i „Players open” (sposób B)? Czy adres się zgadza (sekcja 2, „Gdzie znaleźć adres dla graczy”)? Czy zapora nie blokuje połączeń (sekcja 3)? Czy Mac nie śpi? |
| Adres ma `:3001` zamiast `:3000` | Port 3000 jest zajęty przez inny program. Sprawdź, który program go trzyma, komendą `lsof -nP -iTCP:3000 -sTCP:LISTEN`. Zamknij ten program (np. drugie okno `GameNest.command`) i uruchom `scripts/macos/install-launchd.sh` jeszcze raz. |
| Mac usypia | Podłącz zasilacz. Nie zamykaj klapy MacBooka (zamknięcie usypia Maca mimo wszystko). Sprawdź komendą `pmset -g assertions \| grep -i caffeinate` (albo `status.sh`): gdy serwer działa, wynik powinien pokazać `caffeinate` (program macOS, który nie pozwala Macowi usnąć). Gaśnięcie samego ekranu Maca nie przeszkadza. |
| Serwer przestał działać (awaria) | Usługa w tle (sposób B) wraca sama po około 10 sekundach. Trwające partie przepadają: tablety wrócą do lobby, załóż pokój od nowa. Błąd z datą i godziną jest w pliku `~/Library/Logs/GameNest/server.err.log`, a każdy start serwera w pliku `server.out.log` (linia „GameNest process … starting”). `status.sh` pokazuje liczbę startów (`runs`) i kod, z jakim serwer ostatnio się zakończył (`last exit code`). Wyślij oba pliki programiście. |
| Usługa w tle nie startuje | Uruchom `scripts/macos/status.sh` i przeczytaj pokazane logi. Komunikat „Node.js 18 or newer is required” („wymagany Node.js 18 lub nowszy”) lub „node not found” („nie znaleziono Node.js”): zainstaluj Node.js (sekcja 1). Ostrzeżenie o folderze, który macOS chroni (np. Biurko, Dokumenty, Pobrane): przenieś GameNest np. do `~/GameNest` i zainstaluj ponownie. Komunikat „launchctl bootstrap failed” (macOS nie przyjął usługi): uruchom instalator w Terminalu na samym Macu, na którym jesteś zalogowany, a nie zdalnie z innego komputera (przez SSH, czyli połączenie zdalne do Terminala). |
| `GameNest.command` pisze „installed as a background service” („zainstalowany jako usługa w tle”) | Serwer już działa w tle. Nic nie rób. |
| Gracz wypadł, jego tury są pomijane | Tablet był zablokowany dłużej niż 2 minuty. Ustaw tablety według sekcji 6. |
| Odliczanie czasu w grze na tablecie jest dziwne | Zegar tabletu różni się od zegara Maca. Ustaw datę i czas automatycznie (gdy jest internet) albo ręcznie. |
| Chińskie napisy | Zmień język według sekcji 7. |

## 9. Aktualizacja (z internetem)

Zwykle robi to programista. Nie aktualizuj tuż przed wieczorem gier.

```bash
cd ~/GameNest
git pull
npm ci                                # tylko gdy zmienił się package-lock.json
scripts/macos/install-launchd.sh      # restart usługi z nowym kodem
```

`git pull` pobiera nową wersję kodu. `npm ci` uruchamiaj tylko wtedy, gdy zmienił się plik
`package-lock.json` (spis bibliotek, których potrzebuje GameNest). Ostatnia komenda instaluje
usługę w tle jeszcze raz, czyli uruchamia serwer ponownie z nowym kodem.

## 10. Test urządzeń

Ten test robi się raz, na jednym iPadzie i jednym tablecie z Androidem (najlepiej najstarszym).
Zajmuje około 1–2 godzin. Lista sprawdzeń i miejsce na wyniki są w pliku
[FORK.md](../../FORK.md), w sekcji „Wyniki testu urządzeń”. Test obejmuje:

- polskie litery w imionach graczy;
- czas ładowania strony pokoju;
- płynność gry Wąż (Snake Battle);
- różnicę między zegarem tabletu a zegarem Maca;
- automatyczną ochronę przed wygaszaniem ekranu (sekcja 6) przez 10 minut;
- UNO z botem (graczem sterowanym przez komputer) po użyciu przycisku zamiany miejsc (⇅);
- polskie hasła w Kalamburach (Draw & Guess);
- opcjonalnie: karę w UNO za zapomniane „UNO!” (zagranie przedostatniej karty bez dotknięcia
  przycisku „UNO!”);
- opcjonalnie: kartę Defuse (rozbrojenie) w Exploding Kittens na 6 graczy;
- sprawdzenie autostartu na Macu (sposób B z sekcji 2).
