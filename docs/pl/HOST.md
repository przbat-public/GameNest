# GameNest na Macu: instrukcja gospodarza

Mac jest serwerem gier. Tablety i telefony łączą się z nim przez domowe Wi‑Fi. Internet nie
jest potrzebny do grania. Potrzebny jest tylko raz: do instalacji i aktualizacji.

W tej instrukcji `~/GameNest` oznacza folder z GameNest na Macu. Jeśli jest gdzie indziej,
wpisz swoją ścieżkę. Komendy wpisujesz w aplikacji **Terminal** (Spotlight: ⌘ + spacja,
„Terminal”). Nigdy nie dopisuj `sudo` przed skryptami GameNest.

## 1. Pierwsza instalacja (raz, z internetem)

1. **Node.js.** Pobierz aktualną wersję LTS z nodejs.org (22 lub nowszą) i zainstaluj plik
   `.pkg`. Sprawdź w Terminalu:
   ```bash
   node -v
   ```
   Wynik to np. `v24.11.0`. Pierwsza liczba ma być 22 lub większa (absolutne minimum: 18).
2. **Kod.** Trzymaj go poza Biurkiem, Dokumentami i Pobranymi. Usługa w tle może nie mieć
   dostępu do tych folderów.
   ```bash
   git clone <adres forka na GitHubie> ~/GameNest
   cd ~/GameNest
   git switch quick-wins
   ```
   Jeśli macOS zaproponuje instalację narzędzi wiersza poleceń (dla `git`), zgódź się.
   Gałąź do uruchamiania podaje [FORK.md](../../FORK.md) (dziś `quick-wins`).
3. **Biblioteki.**
   ```bash
   cd ~/GameNest
   npm ci
   ```
   Uruchamiaj `npm ci` tylko z internetem. Najpierw usuwa stare biblioteki, a bez sieci nie
   pobierze nowych.
4. **Próbny start.** W Finderze otwórz `~/GameNest/scripts/macos/` i kliknij dwa razy
   `GameNest.command`. Otworzy się okno Terminala z adresem, np. `http://192.168.1.50:3000`.
   Otwórz ten adres na tablecie.
5. **Zapora**: sekcja 3.
6. **Autostart** (zalecany): sekcja 2, sposób B.
7. **Stały adres**: sekcja 4.
8. **Tablety**: sekcje 5–7.

## 2. Uruchamianie i zatrzymywanie

### Sposób A: ręcznie, dwuklikiem

- Kliknij dwa razy `scripts/macos/GameNest.command`.
- Okno Terminala musi zostać otwarte. Pokazuje adresy dla graczy i komunikaty serwera.
- Mac nie usypia, dopóki okno jest otwarte.
- **Stop:** Ctrl+C w oknie albo zamknij okno.
- Skrót na Biurku (raz):
  ```bash
  ln -s ~/GameNest/scripts/macos/GameNest.command ~/Desktop/GameNest.command
  ```
- Jeśli GameNest działa już jako usługa w tle (sposób B), okno tylko o tym napisze i nic nie
  uruchomi. To nie jest błąd.

### Sposób B: usługa w tle (autostart)

```bash
cd ~/GameNest
scripts/macos/install-launchd.sh --dry-run   # podgląd, nic nie zmienia
scripts/macos/install-launchd.sh             # instalacja
```

Po instalacji:

- serwer startuje sam po zalogowaniu na Macu;
- po awarii launchd uruchamia go ponownie w ~10 s;
- Mac nie usypia, dopóki serwer działa (`caffeinate`);
- logi są w `~/Library/Logs/GameNest/` (`server.out.log` i `server.err.log`).

Ważne:

- Po restarcie Maca **trzeba się zalogować**. Serwer startuje dopiero po zalogowaniu.
- Instalator zapamiętuje ścieżkę do Node.js. Po aktualizacji lub zmianie Node.js uruchom
  `install-launchd.sh` jeszcze raz.
- Port: bez opcji serwer używa 3000, a gdy jest zajęty, 3001…3005. Z `--port 3000` port się nie
  zmienia, ale przy zajętym porcie serwer nie wystartuje.

**Stan usługi:**
```bash
scripts/macos/status.sh       # stan, adresy dla graczy, ostatnie 20 linii logów
scripts/macos/status.sh 50    # ostatnie 50 linii
```
`status.sh` pokazuje adresy tylko wtedy, gdy usługa w tle działa.

**Wyłączenie autostartu** (logi zostają):
```bash
scripts/macos/uninstall-launchd.sh --dry-run
scripts/macos/uninstall-launchd.sh
```

### Gdzie znaleźć adres dla graczy

- **Sposób A:** w oknie `GameNest.command`, pod „Players open”.
- **Sposób B:** `scripts/macos/status.sh`, pod „Players open” (tylko gdy usługa działa).
- **Zawsze, nawet bez uruchomionego serwera:**
  ```bash
  scripts/macos/install-launchd.sh --dry-run >/dev/null
  ```
  Adresy są pod „Players would open”. Ta komenda niczego nie zmienia.
- Gdy serwer działa: strona `http://localhost:3000/network-info` w Safari na Macu (pole `url`).

## 3. Zapora macOS (raz)

Sprawdź: **Ustawienia systemowe → Sieć → Zapora** (Firewall). Jeśli jest wyłączona, nic nie
rób. Jeśli jest włączona:

1. Uruchom:
   ```bash
   scripts/macos/install-launchd.sh --dry-run >/dev/null
   ```
   Dopisek `>/dev/null` ukrywa długi tekst XML. Gdy zapora blokuje Node.js, na końcu pojawią
   się dwie komendy `sudo /usr/libexec/ApplicationFirewall/socketfilterfw …`. Wpisz je (poprosi
   o hasło administratora). Jeśli ich nie ma, Node.js jest już dozwolony. (Bez `>/dev/null`
   te komendy są nad tekstem XML, nie na końcu. Prawdziwa instalacja pokazuje je na samym końcu.)
2. Albo w oknie: **Zapora → Opcje… → „+”** i wybierz plik `node` (ścieżka z linii `node:` w
   podglądzie `--dry-run`; w oknie wyboru ⌘ + Shift + G i wklej ścieżkę). Ustaw „Zezwalaj na
   połączenia przychodzące”.
3. Albo gdy macOS sam zapyta, czy „node” może przyjmować połączenia przychodzące, wybierz
   „Pozwól” (Allow).

Opcja „Blokuj wszystkie połączenia przychodzące” musi być wyłączona. Po aktualizacji Node.js
ścieżka może się zmienić: wtedy powtórz.

## 4. Stały adres Maca (rezerwacja DHCP)

Tablety pamiętają język i imię osobno dla każdego adresu. Kod QR i zakładki też wskazują adres.
Dlatego Mac powinien mieć zawsze ten sam.

1. Na Macu: **Ustawienia systemowe → Wi‑Fi → Szczegóły…** przy sieci domowej.
   - „Prywatny adres Wi‑Fi” ustaw na „Wyłączone” albo „Stały” (nie „Rotacyjny”).
   - Zanotuj adres MAC i obecny adres IP.
2. W panelu routera (adres zwykle na naklejce, np. `http://192.168.1.1`) znajdź DHCP i
   „rezerwację adresu” (Address reservation, Static lease). Przypisz Macowi jego obecny IP.
3. Wyłącz i włącz Wi‑Fi na Macu. Adres dla graczy (sekcja 2, „Gdzie znaleźć adres dla
   graczy”) powinien być ten sam.

Na iPadach działa też `http://<nazwa-maca>.local:3000` (pokazują go te same miejsca, linia z
`.local`). Android nie zawsze go rozumie, więc na tabletach używaj adresu IP.

## 5. Dołączanie z tabletów

- Mac i tablety muszą być w tej samej sieci Wi‑Fi. Sieć dla gości często izoluje urządzenia.
- Na tablecie otwórz Safari lub Chrome i wpisz adres dla graczy (sekcja 2, „Gdzie znaleźć adres
  dla graczy”), np. `http://192.168.1.50:3000`. Dodaj go do zakładek albo do ekranu początkowego.
- Safari może pisać o niezabezpieczonym połączeniu (to `http`). W domu to normalne.
- **Kto zakłada grę:** wybiera grę → „Create Room”. W poczekalni jest kod pokoju i kod QR.
- **Reszta:** skanuje QR aparatem albo wpisuje kod pokoju w pole „Enter room code” i dotyka
  „Join”, albo wybiera pokój z listy „LAN Rooms”.
- Pokój zakładaj na stronie otwartej przez **adres IP**. QR zawiera adres, przez który otwarto
  stronę, a Android może nie otworzyć adresu `.local`.
- Imię gracza: najwyżej 8 znaków.
- Nie wychodź z pokoju w trakcie partii. Tablet zablokowany w grze dłużej niż 2 minuty traci
  miejsce, a jego tury są pomijane. Poprawka jest planowana (etap M1).

## 6. Ekran tabletu nie może gasnąć

**iPad, tablet tylko do gry:**
**Ustawienia → Ekran i jasność → Autoblokada → Nigdy.**

**iPad dla dziecka: Dostęp nadzorowany** (trzyma tablet w jednej aplikacji):

1. **Ustawienia → Dostępność → Dostęp nadzorowany**: włącz.
2. W „Ustawieniach kodu” ustaw kod. W „Autoblokadzie ekranu” wybierz „Nigdy”.
3. Otwórz grę w Safari i naciśnij trzy razy przycisk górny (albo Początek). Wybierz „Start”.
4. Koniec: znowu trzy razy, wpisz kod, „Zakończ”.

**Android:** **Ustawienia → Wyświetlacz → Limit czasu ekranu** (albo „Wygaszanie ekranu”) →
najdłuższy czas. Nazwy zależą od producenta.

**Automatyczna ochrona przed wygaszaniem (keep-awake).** Przez `http` przeglądarki nie
pozwalają stronie blokować wygaszania. Dlatego strona pokoju, po pierwszym dotknięciu, odtwarza
niewidoczne, ciche wideo ze ścieżką dźwiękową. Dopóki wideo jest odtwarzane, ekran nie gaśnie.
Działa przez cały czas otwarcia pokoju, także w poczekalni.

Skutki uboczne:

- **iPad zatrzymuje muzykę** grającą w innej aplikacji (np. Spotify). W Centrum sterowania może
  się pokazać „GameNest”.
- Na iPadzie sygnał tury może być słyszalny nawet przy wyciszeniu.
- Android może ściszać inne aplikacje.

Nikt jeszcze nie sprawdził tego na prawdziwym iPadzie (test w sekcji 10). Jeśli ekran mimo to
gaśnie, użyj Autoblokady „Nigdy” albo Dostępu nadzorowanego.

## 7. Język

Do etapu M2 interfejs jest po chińsku (domyślnie) albo po angielsku. Na każdym tablecie zrób to
raz:

1. Otwórz lobby (adres z sekcji 5).
2. W prawym górnym rogu dotknij przycisku **„中/EN”**. Strona przeładuje się po angielsku.

Przeglądarka pamięta wybór dla tego adresu. Trzeba go powtórzyć po zmianie adresu (np. IP
zamiast `.local`), w trybie prywatnym i po wyczyszczeniu danych witryn.

Safari może też zapomnieć wybór po ok. tygodniu korzystania z Safari bez wejścia na GameNest.
Skrót na ekranie początkowym (Udostępnij → „Do ekranu początkowego”) temu zapobiega. Jeśli
skrót otwiera się jak osobna aplikacja (bez paska adresu), ma własną pamięć: wybierz w nim
język raz jeszcze.

Pokój założony z angielskiego interfejsu ma też angielskie komunikaty serwera. Część tekstów w
niektórych grach nadal jest po chińsku. Polski interfejs przyjdzie w etapie M2.

## 8. Gdy coś nie działa

| Objaw | Co zrobić |
|---|---|
| Tablet nie otwiera strony | Ta sama sieć Wi‑Fi? Czy serwer działa: okno `GameNest.command` otwarte (sposób A) albo `scripts/macos/status.sh` pokazuje `pid` i „Players open” (sposób B)? Czy adres się zgadza (sekcja 2, „Gdzie znaleźć adres dla graczy”)? Zapora (sekcja 3)? Czy Mac nie śpi? |
| Adres ma `:3001` zamiast `:3000` | Port 3000 jest zajęty. Sprawdź, kto go trzyma: `lsof -nP -iTCP:3000 -sTCP:LISTEN`. Zamknij ten program (np. drugie okno `GameNest.command`) i uruchom `scripts/macos/install-launchd.sh` jeszcze raz. |
| Mac usypia | Podłącz zasilacz. Nie zamykaj klapy MacBooka (zamknięcie usypia mimo wszystko). Sprawdź: `pmset -g assertions \| grep -i caffeinate` (albo `status.sh`) powinno pokazać `caffeinate`, gdy serwer działa. Gaśnięcie samego ekranu Maca nie przeszkadza. |
| Serwer padł | Usługa w tle wraca sama w ~10 s. Trwające partie przepadają: tablety wrócą do lobby, załóż pokój od nowa. Błąd z datą i godziną jest w `~/Library/Logs/GameNest/server.err.log`, a każdy start w `server.out.log` („GameNest process … starting”). `status.sh` pokazuje liczbę startów (`runs`) i `last exit code`. Wyślij oba pliki programiście. |
| Usługa nie startuje | `scripts/macos/status.sh` i jego logi. „Node.js 18 or newer is required” lub „node not found”: zainstaluj Node.js. Ostrzeżenie o chronionym folderze: przenieś GameNest np. do `~/GameNest` i zainstaluj ponownie. „launchctl bootstrap failed”: uruchom instalator w Terminalu na zalogowanym Macu, nie przez SSH. |
| `GameNest.command` pisze „installed as a background service” | Serwer już działa w tle. Nic nie rób. |
| Gracz wypadł, jego tury są pomijane | Tablet był zablokowany dłużej niż 2 minuty. Ustaw tablety według sekcji 6. |
| Odliczanie na tablecie jest dziwne | Zegar tabletu różni się od zegara Maca. Ustaw datę i czas automatycznie (przy internecie) albo ręcznie. |
| Chińskie napisy | Sekcja 7. |

## 9. Aktualizacja (z internetem)

Zwykle robi to programista. Nie aktualizuj tuż przed wieczorem gier.

```bash
cd ~/GameNest
git pull
npm ci                                # tylko gdy zmienił się package-lock.json
scripts/macos/install-launchd.sh      # restart usługi z nowym kodem
```

## 10. Test urządzeń (T0.16)

Raz, na jednym iPadzie i jednym tablecie z Androidem (najlepiej najstarszym), ok. 1–2 h. Lista
sprawdzeń i miejsce na wyniki są w [FORK.md](../../FORK.md), w sekcji „Wyniki testu urządzeń
(T0.16)”. Obejmuje: polskie litery w imionach, czas ładowania strony pokoju, płynność Węża,
zegar tabletu a Mac, keep-awake przez 10 minut, UNO z ⇅ i botem, polskie hasła w Kalamburach
(Draw & Guess), opcjonalnie karę za zapomniane UNO i Defuse w Exploding Kittens na 6 graczy,
oraz sprawdzenie autostartu na Macu.
