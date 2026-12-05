const M = "OWNER CONFIRMATION REQUIRED";

const PROVIDER = [
  "Usługodawcą i stroną umów zawieranych w ramach serwisów jest Karolina Kotecka, osoba fizyczna, ul. Szparagowa 1, 91-211 Łódź, Polska, e-mail: business@kotelek.dev, telefon: +48 692 137 420.",
  `${M}: forma prawna działalności Usługodawcy (zarejestrowana działalność gospodarcza, działalność nierejestrowana albo osoba prywatna) oraz dane rejestrowe (NIP, REGON, wpis do CEIDG), jeżeli istnieją.`,
  "„quick systems” to nazwa marki, pod którą działają serwisy. Nie jest to firma, spółka ani inny podmiot prawny.",
];

export const pl = {
  privacy: {
    title: "Polityka prywatności",
    summary: "Jakie dane przetwarzamy w quickpay, w bocie Discord quickpay i w quickshop, w jakim celu, komu je przekazujemy i jak długo je przechowujemy.",
    sections: [
      {
        id: "scope",
        heading: "1. Zakres",
        body: [
          "Polityka dotyczy serwisów działających pod marką quick systems:",
          [
            "quickpay: serwis https://quickpay.kotelek.dev (przyciski płatności na stronach internetowych sprzedawców i panel sprzedawcy) oraz bot Discord quickpay (sprzedaż ról i kodów na serwerach Discord),",
            "quickshop: serwis https://quickshop.kotelek.dev (sklepy dla serwerów Minecraft, publiczne witryny sklepów i wtyczka Minecraft dostarczająca zamówienia).",
          ],
          "Oba serwisy korzystają z jednej bazy danych i jednego konta użytkownika. Logując się przez Discord do quickpay albo do quickshop, korzystasz z tego samego konta. Eksport danych i usunięcie konta obejmują oba serwisy.",
        ],
      },
      {
        id: "controller",
        heading: "2. Administrator danych",
        body: [
          "Administratorem Twoich danych osobowych jest Karolina Kotecka, osoba fizyczna, ul. Szparagowa 1, 91-211 Łódź, Polska.",
          "Kontakt w sprawach danych osobowych: business@kotelek.dev, telefon +48 692 137 420, albo pisemnie na adres administratora.",
          `${M}: forma prawna działalności administratora oraz dane rejestrowe (NIP, REGON, wpis do CEIDG), jeżeli istnieją.`,
          "Administrator nie wyznaczył inspektora ochrony danych.",
          "„quick systems” to nazwa marki, a nie podmiot prawny. Za przetwarzanie danych odpowiada administrator wskazany powyżej.",
        ],
      },
      {
        id: "operations",
        heading: "3. Obsługa techniczna serwisów",
        body: [
          "Bieżącą obsługę techniczną serwisów (utrzymanie kodu, wdrożenia, bazy danych, serwera bota) wykonuje w imieniu administratora osoba przez nią upoważniona, która ma dostęp do systemów i zapisanych w nich danych w zakresie potrzebnym do tej obsługi. Odpowiedzialność administratora za przetwarzanie danych pozostaje bez zmian.",
          `${M}: podstawa prawna współpracy administratora z osobą wykonującą obsługę techniczną (np. umowa, upoważnienie do przetwarzania danych, zobowiązanie do poufności).`,
        ],
      },
      {
        id: "account_data",
        heading: "4. Dane posiadaczy konta (sprzedawców i członków zespołów)",
        body: [
          "Dane pochodzą od Ciebie, z Discord (logowanie OAuth) i ze Stripe:",
          [
            "z Discord: identyfikator użytkownika, nazwa wyświetlana, nazwa użytkownika, adres awatara, adres e-mail; w quickpay także lista Twoich serwerów Discord i uprawnień na nich (zakresy identify, email, guilds, guilds.members.read), w quickshop zakresy identify i email,",
            "tokeny dostępu i odświeżania Discord oraz rekord sesji logowania,",
            "konfiguracja usług: sklepy, produkty, kategorie, kody promocyjne, vouchery, adresy serwerów gry, strony internetowe z przyciskami płatności, adresy webhooków, ustawienia serwerów Discord,",
            "klucze API wtyczki Minecraft (z etykietą i datą ostatniego użycia),",
            "dane rozliczeniowe: identyfikator połączonego konta Stripe, identyfikator klienta i subskrypcji Stripe, plan (Basic albo Pro), indywidualna stawka prowizji, historia sprzedaży, zamówień, zwrotów i sporów,",
            "grafiki przesłane do quickshop (logo sklepu, ikony produktów i kategorii); nazwy plików zawierają identyfikator konta,",
            "zaproszenia do zespołu sklepu (adres e-mail albo nazwa użytkownika Discord osoby zaproszonej) i członkostwo w zespołach,",
            "projekty motywów sklepu tworzone w edytorze motywów quickshop oraz, jeżeli połączysz konto GitHub, login i identyfikator konta GitHub, przyznane zakresy, zaszyfrowany token dostępu GitHub, zgłoszenia motywów (kopia zgłoszonego motywu, wynik walidacji, numer, adres i stan pull requesta, nazwa forka i gałęzi) oraz dziennik zdarzeń zgłoszeń,",
            "zapis akceptacji regulaminu, warunków dla sprzedawców i umowy powierzenia (dokument, wersja, data akceptacji, bez adresu IP).",
          ],
          "Nie przetwarzamy danych kart płatniczych. Dane kart i dane potrzebne do weryfikacji sprzedawcy zbiera i przetwarza Stripe.",
          "Zgłaszanie motywów (quickshop): połączenie konta GitHub jest dobrowolne i służy wyłącznie do zgłaszania motywów do publicznego repozytorium quick-systems/quickshop-themes. Logujesz się w GitHub (OAuth, zakres public_repo). Token dostępu GitHub przechowujemy zaszyfrowany, odszyfrowujemy go wyłącznie na serwerze tuż przed wywołaniem GitHub i nie pokazujemy go w panelu ani w eksporcie danych. Przy zgłoszeniu serwis w Twoim imieniu tworzy na Twoim koncie GitHub fork repozytorium motywów, gałąź z plikami motywu i pull request; Twój login GitHub jest wpisany jako autor motywu. Fork, pull request i jego treść są publiczne w GitHub i podlegają zasadom GitHub. Zgłoszenie przegląda administrator; motyw jest publikowany wyłącznie po tym przeglądzie. Połączenie możesz odłączyć w ustawieniach konta: usuwamy wtedy token i próbujemy unieważnić dostęp w GitHub.",
        ],
      },
      {
        id: "buyer_data",
        heading: "5. Dane kupujących",
        body: [
          "Kupujący nie musi mieć konta. Zależnie od kanału sprzedaży przetwarzamy:",
          [
            "przycisk płatności quickpay na stronie sprzedawcy: adres e-mail podany w Stripe Checkout, produkt, kwota, waluta, identyfikator płatności, data, zwrot i spór,",
            "zakup przez bota quickpay: identyfikator i nazwa użytkownika Discord, serwer, produkt, kwota, waluta, identyfikator płatności, przyznana rola i termin jej wygaśnięcia, przekazany kod lub wiadomość, status dostawy, adres e-mail ze Stripe Checkout, zwrot i spór,",
            "zakup w quickshop: nick w grze, adres e-mail ze Stripe Checkout, zakupione przedmioty i polecenia dla serwera gry, kwota, waluta, identyfikator płatności, status dostawy, wykorzystany voucher, zwrot i spór.",
          ],
          "Płatność odbywa się na koncie Stripe sprzedawcy. Sprzedawca jest stroną sprzedaży. Zasady podziału ról między sprzedawcą a administratorem opisuje punkt 9.",
        ],
      },
      {
        id: "discord_members",
        heading: "6. Członkowie serwerów Discord i odwiedzający",
        body: [
          "Gdy korzystasz z poleceń bota quickpay na serwerze Discord, przetwarzamy Twój identyfikator i nazwę użytkownika Discord, serwer, wybrany produkt i kod rabatowy oraz link do płatności przypisany do Twojego identyfikatora. Bot korzysta wyłącznie z intencji Guilds i nie czyta treści wiadomości. Bot wysyła kupującym wiadomości prywatne dotyczące zakupu.",
          "Na kanale sprzedawcy bot może opublikować informację, że dany użytkownik rozpoczął płatność.",
          "Odwiedzający strony serwisów: adres IP i dane żądania w dziennikach hostingu, wpisy ograniczania liczby żądań, statystyki Vercel Analytics oraz zapisy w pamięci przeglądarki opisane w Polityce cookies.",
        ],
      },
      {
        id: "purposes",
        heading: "7. Cele i podstawy prawne",
        body: [
          "Przetwarzamy dane w następujących celach. Wskazane podstawy są propozycją do potwierdzenia przez prawnika.",
          [
            "założenie i prowadzenie konta, logowanie przez Discord, świadczenie usług quickpay i quickshop: proponowana podstawa art. 6 ust. 1 lit. b RODO,",
            "obsługa płatności kupujących i dostawa produktów (rola Discord, kod, przedmiot w grze), wiadomości bota, potwierdzenie zakupu e-mailem w quickshop: w zakresie powierzonym przez sprzedawcę na podstawie umowy powierzenia, a w pozostałym zakresie proponowana podstawa art. 6 ust. 1 lit. b albo f RODO,",
            "subskrypcja Pro i jej rozliczenie: proponowana podstawa art. 6 ust. 1 lit. b RODO,",
            "prowizja platformy, dokumentacja rozliczeń i obowiązki podatkowe: proponowana podstawa art. 6 ust. 1 lit. c RODO,",
            "zwroty, spory płatnicze, ustalenie, dochodzenie i obrona roszczeń: proponowana podstawa art. 6 ust. 1 lit. f RODO,",
            "bezpieczeństwo, ograniczanie liczby żądań, zapobieganie nadużyciom: proponowana podstawa art. 6 ust. 1 lit. f RODO,",
            "statystyki odwiedzin Vercel Analytics: zgoda wyrażona w banerze cookies (art. 6 ust. 1 lit. a RODO), analityka nie jest wczytywana przed zgodą,",
            "połączenie konta GitHub, zgłaszanie motywów (utworzenie forka, gałęzi i pull requesta w imieniu użytkownika) i przegląd zgłoszeń: proponowana podstawa art. 6 ust. 1 lit. b RODO,",
            "zapis akceptacji dokumentów i realizacja praw osób, których dane dotyczą: proponowana podstawa art. 6 ust. 1 lit. c i f RODO.",
          ],
          `${M}: potwierdzenie podstaw prawnych przez prawnika.`,
          "Nie wysyłamy wiadomości marketingowych, nie sprzedajemy danych i nie profilujemy użytkowników.",
          "Podanie danych jest dobrowolne, ale bez logowania przez Discord nie można założyć konta, a bez danych płatności nie można dokonać zakupu.",
        ],
      },
      {
        id: "recipients",
        heading: "8. Odbiorcy danych",
        body: [
          "Dane przekazujemy wyłącznie w zakresie potrzebnym do działania serwisów:",
          [
            "Stripe (Stripe Connect i Stripe Checkout): płatności, konta sprzedawców, subskrypcja Pro; Stripe przetwarza dane płatnicze jako odrębny administrator na własnych zasadach,",
            "Discord: logowanie OAuth, bot, wiadomości do kupujących, przyznawanie ról, powiadomienia na kanałach sprzedawców; Discord działa jako odrębny administrator,",
            "Vercel: hosting aplikacji, dzienniki i Vercel Analytics,",
            "serwer bazy danych PostgreSQL (samodzielnie utrzymywany Supabase): wszystkie dane zapisane w serwisach,",
            "dostawca serwera, na którym działa bot Discord,",
            "Cloudflare R2: przechowywanie grafik quickshop,",
            "dostawca poczty SMTP: wysyłka wiadomości e-mail quickshop (potwierdzenia zakupu, zaproszenia, powitanie, eksport danych, usunięcie konta, powiadomienia o zwrotach i sporach),",
            "GitHub: połączenie konta GitHub (OAuth) i zgłoszenia motywów; login autora, fork i pull request są publiczne w GitHub; GitHub działa jako odrębny administrator,",
            "sprzedawcy: dane ich kupujących (punkt 9),",
            "organy publiczne: wyłącznie na podstawie przepisów prawa.",
          ],
          `${M}: nazwa i lokalizacja dostawcy SMTP, dostawca i lokalizacja serwera bota, właściciel i lokalizacja serwera bazy danych, rola każdego dostawcy (podmiot przetwarzający albo odrębny administrator) i status umów powierzenia z dostawcami.`,
          "Usługi pomocnicze, którym nie przekazujemy danych kont: GitHub (pobieranie opublikowanych motywów sklepów przez serwer, poza opisanym wyżej zgłaszaniem motywów), api.mcsrvstat.us (sprawdzanie stanu serwera gry na podstawie jego adresu), api.frankfurter.app (kursy walut). Przeglądarka odwiedzającego łączy się bezpośrednio z Google Fonts (quickshop), mc-heads.net (awatary graczy w witrynach sklepów quickshop), Stripe i serwerami Discord (obrazy), co ujawnia tym dostawcom adres IP. Szczegóły w Polityce cookies.",
        ],
      },
      {
        id: "seller_role",
        heading: "9. Sprzedawcy i dane ich kupujących",
        body: [
          "Sprzedawca sprzedaje własne produkty i jest stroną sprzedaży (merchant of record). Wobec danych swoich kupujących sprzedawca jest administratorem. Administrator serwisów przetwarza te dane w imieniu sprzedawcy na podstawie Umowy powierzenia, a we własnych celach (prowizja, rozliczenia, bezpieczeństwo, spory, polecenie /purchases w bocie) jako odrębny administrator.",
          `${M}: przyjęty model ról wymaga potwierdzenia przez prawnika.`,
          "Sprzedawca otrzymuje dane kupujących w panelu i eksportach (adres e-mail, w quickshop także nick), w webhookach wysyłanych na adres wskazany przez sprzedawcę (quickpay, w tym adres e-mail kupującego), w powiadomieniach na kanale Discord sprzedawcy (w tym nazwa użytkownika Discord) oraz przez wtyczkę Minecraft (nick i polecenia do wykonania). Członkowie zespołu sklepu widzą zamówienia sklepu.",
          "Publiczna witryna sklepu quickshop może pokazywać nicki pięciu kupujących z największymi wydatkami wraz z awatarem postaci z mc-heads.net, jeżeli motyw sklepu zawiera tę sekcję.",
          `${M}: podstawa prawna publicznej listy kupujących i podział odpowiedzialności za nią między sprzedawcą a administratorem.`,
        ],
      },
      {
        id: "transfers",
        heading: "10. Przekazywanie danych poza Europejski Obszar Gospodarczy",
        body: [
          "Część dostawców ma siedzibę lub przetwarza dane poza EOG, w szczególności w Stanach Zjednoczonych: Stripe, Discord, Vercel, Cloudflare, GitHub, Google (Google Fonts) oraz, zależnie od wyboru, dostawca SMTP, dostawca serwera bota i mc-heads.net.",
          `${M}: mechanizm przekazania dla każdego dostawcy (np. decyzja stwierdzająca odpowiedni stopień ochrony w ramach EU-U.S. Data Privacy Framework albo standardowe klauzule umowne), po sprawdzeniu aktualnych umów i certyfikacji.`,
        ],
      },
      {
        id: "retention",
        heading: "11. Okres przechowywania",
        body: [
          "Okresy wynikające z działania serwisów:",
          [
            "sesje logowania: do wylogowania, najdłużej 30 dni; usuwane natychmiast przy usunięciu konta,",
            "linki do płatności tworzone przez bota: usuwane po upływie 30 dni od wygaśnięcia linku,",
            "wpisy ograniczania liczby żądań (adres IP lub jego skrócona postać, identyfikatory): usuwane okresowo, po około 1 godzinie od końca okna limitu,",
            "lokalny stan bota na jego serwerze: zapisy przyznanych ról do 30 dni, zapisy powiadomień do 7 dni,",
            "dane konta: do usunięcia konta; przy usunięciu są usuwane lub zastępowane identyfikatorem technicznym (punkt 13),",
            "połączenie z GitHub (login, zakresy, zaszyfrowany token): do odłączenia albo usunięcia konta; przy usunięciu konta próbujemy unieważnić dostęp w GitHub, a dane połączenia usuwamy; projekty motywów: usuwane przy usunięciu konta,",
            "zgłoszenia motywów (kopia motywu, wynik walidacji, dane pull requesta) i dziennik zdarzeń zgłoszeń: zachowywane po usunięciu konta; fork i pull request w GitHub pozostają na Twoim koncie GitHub i w publicznej historii repozytorium motywów, a opublikowany motyw może nadal wskazywać Twój login GitHub jako autora,",
            "dokumentacja sprzedaży, zamówień, zwrotów, sporów i prowizji oraz zapis akceptacji dokumentów: zachowywane po usunięciu konta jako dokumentacja rozliczeń i zawartych umów.",
          ],
          `${M}: okres przechowywania dokumentacji rozliczeń, danych kupujących w tej dokumentacji, zapisów akceptacji dokumentów, dziennika usunięć kont, kopii zapasowych bazy danych oraz dzienników dostawców.`,
          `${M}: okres przechowywania zgłoszeń motywów i dziennika zdarzeń zgłoszeń po usunięciu konta, podstawa ich zachowania oraz zasady usuwania loginu autora z opublikowanych motywów na żądanie.`,
        ],
      },
      {
        id: "rights",
        heading: "12. Twoje prawa",
        body: [
          "Masz prawo dostępu do danych i otrzymania ich kopii, sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia danych, sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie oraz cofnięcia zgody w dowolnym momencie (bez wpływu na przetwarzanie przed jej cofnięciem).",
          "Masz prawo wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).",
          "Żądania wyślij na business@kotelek.dev. Możemy poprosić o potwierdzenie tożsamości, np. przez zalogowanie się na konto albo odpowiedź z adresu e-mail, którego dotyczy żądanie.",
          "Kupujący przez bota może sprawdzić swoje zakupy na danym serwerze poleceniem /purchases.",
        ],
      },
      {
        id: "export_deletion",
        heading: "13. Eksport danych i usunięcie konta",
        body: [
          "Eksport: w quickpay plik JSON pobierany z panelu konta (oraz eksport sprzedaży CSV), w quickshop plik JSON wysyłany na adres e-mail konta (najwyżej 2 razy na godzinę). Eksport obejmuje dane z obu serwisów, w tym zapisy akceptacji dokumentów, projekty i zgłoszenia motywów oraz login połączonego konta GitHub (bez tokenu).",
          "Usunięcie konta wykonasz samodzielnie w panelu quickpay albo quickshop. Usunięcie jest wstrzymane, dopóki trzeba zakończyć sprawy dotyczące pieniędzy innych osób: odbiór płatności serwera Discord, na którym jest bot, istniejące sklepy, aktywna subskrypcja Pro, otwarte spory płatnicze i oczekujące wypłaty.",
          "Po usunięciu: usuwamy sesje, powiązanie z Discord wraz z tokenami (i unieważniamy dostęp w Discord, jeśli to możliwe), połączenie z GitHub wraz z tokenem (i unieważniamy dostęp w GitHub, jeśli to możliwe), projekty motywów, klucze API, członkostwa i zaproszenia w zespołach oraz powiadomienia; usuwamy domeny, adresy i webhooki stron; usuwamy nazwę, awatar i nazwę użytkownika, a adres e-mail zastępujemy adresem technicznym.",
          "Zachowujemy rekord konta w formie technicznej (bez danych kontaktowych), identyfikatory Stripe, dokumentację sprzedaży i zamówień (w tym dane kupujących w tych rekordach), dziennik usunięcia, zapisy akceptacji dokumentów oraz zgłoszenia motywów z dziennikiem ich zdarzeń. Rekord konta nie może zostać usunięty z bazy.",
          `${M}: okres i podstawa zachowania tych danych po usunięciu konta.`,
        ],
      },
      {
        id: "cookies",
        heading: "14. Pliki cookie i pamięć przeglądarki",
        body: [
          "Pliki cookie, pamięć przeglądarki, analitykę i zasoby zewnętrzne opisuje Polityka cookies.",
        ],
      },
      {
        id: "security",
        heading: "15. Bezpieczeństwo",
        body: [
          "Stosujemy m.in. połączenia HTTPS, sesje zapisane po stronie serwera, weryfikację podpisów webhooków Stripe, podpisy webhooków wysyłanych do sprzedawców, ochronę przed żądaniami z innych stron i ograniczanie liczby żądań.",
        ],
      },
      {
        id: "age",
        heading: "16. Wiek użytkowników",
        body: [`${M}: minimalny wiek sprzedawców i kupujących oraz postępowanie wobec osób niepełnoletnich.`],
      },
      {
        id: "changes",
        heading: "17. Zmiany polityki",
        body: [
          "Każda wersja polityki ma identyfikator wersji i datę. O istotnych zmianach informujemy w serwisach.",
          `${M}: sposób i termin powiadamiania o zmianach oraz archiwum poprzednich wersji.`,
        ],
      },
    ],
  },

  terms: {
    title: "Regulamin",
    summary: "Zasady korzystania z quickpay, bota Discord quickpay i quickshop.",
    sections: [
      {
        id: "provider",
        heading: "1. Usługodawca",
        body: PROVIDER,
      },
      {
        id: "definitions",
        heading: "2. Definicje",
        body: [
          [
            "Serwisy: quickpay (https://quickpay.kotelek.dev wraz z botem Discord quickpay) i quickshop (https://quickshop.kotelek.dev wraz z publicznymi witrynami sklepów i wtyczką Minecraft),",
            "Użytkownik: osoba korzystająca z Serwisów, w szczególności posiadacz konta,",
            "Sprzedawca: Użytkownik, który sprzedaje własne produkty przez Serwisy,",
            "Kupujący: osoba, która płaci Sprzedawcy przez Serwisy; Kupujący nie musi mieć konta,",
            "Konto: wspólne konto Użytkownika w quickpay i quickshop zakładane przez logowanie Discord.",
          ],
        ],
      },
      {
        id: "services",
        heading: "3. Usługi",
        body: [
          "Usługodawca świadczy drogą elektroniczną następujące usługi:",
          [
            "prowadzenie Konta i panelu,",
            "quickpay: przyciski płatności na stronach internetowych Sprzedawców, sprzedaż ról i kodów na serwerach Discord przez bota, powiadomienia i webhooki dla Sprzedawców,",
            "quickshop: sklepy dla serwerów Minecraft, publiczne witryny sklepów, dostawa zamówień przez wtyczkę Minecraft, zespoły sklepów,",
            "subskrypcja Pro (płatna, miesięczna) zmieniająca prowizję i limity.",
          ],
          "Płatności obsługuje Stripe. Usługodawca nie jest stroną sprzedaży między Sprzedawcą a Kupującym i nie przyjmuje pieniędzy Kupujących. Zasady sprzedaży określają Warunki dla sprzedawców.",
        ],
      },
      {
        id: "requirements",
        heading: "4. Wymagania techniczne",
        body: [
          "Do korzystania z Serwisów potrzebne są: urządzenie z dostępem do internetu, aktualna przeglądarka z włączoną obsługą JavaScript i plików cookie oraz konto Discord. Bot wymaga dodania go do serwera Discord z uprawnieniem do zarządzania rolami. Dostawa w quickshop wymaga serwera Minecraft z zainstalowaną wtyczką.",
        ],
      },
      {
        id: "account",
        heading: "5. Konto",
        body: [
          "Konto zakłada się przez logowanie Discord. To samo Konto działa w quickpay i quickshop. Użytkownik odpowiada za bezpieczeństwo swojego konta Discord i kluczy API.",
          `${M}: minimalny wiek Użytkowników i zasady dotyczące osób bez pełnej zdolności do czynności prawnych.`,
          "Przed rozpoczęciem sprzedaży (połączenie Stripe, utworzenie sklepu, strony z przyciskami płatności lub odbioru płatności serwera Discord) oraz przed zakupem Pro Użytkownik akceptuje aktualną wersję Regulaminu, Warunków dla sprzedawców i Umowy powierzenia. Po zmianie wersji tych dokumentów Serwisy poproszą o ponowną akceptację przed kolejną taką czynnością. Odczyt danych, eksport danych i usunięcie Konta nigdy nie wymagają akceptacji.",
        ],
      },
      {
        id: "rules",
        heading: "6. Zasady korzystania",
        body: [
          "Zabronione jest dostarczanie treści o charakterze bezprawnym, sprzedaż produktów niezgodnych z prawem, z regulaminem Discord, z zasadami Stripe lub z zasadami gry, a także działania zakłócające pracę Serwisów, w tym obchodzenie limitów i zabezpieczeń.",
          `${M}: zasady i tryb zawieszania lub blokowania Kont i sklepów w razie naruszeń.`,
        ],
      },
      {
        id: "pro",
        heading: "7. Subskrypcja Pro",
        body: [
          "Pro to subskrypcja miesięczna płatna przez Stripe na rzecz Usługodawcy. Cena jest pokazywana przed zapłatą. Subskrypcję można anulować w portalu rozliczeń Stripe; anulowanie działa na koniec opłaconego okresu. Plan Pro jest wspólny dla quickpay i quickshop.",
          `${M}: prawo odstąpienia od umowy dla konsumentów, zwroty za niewykorzystany okres oraz dokumenty sprzedaży wystawiane za Pro.`,
        ],
      },
      {
        id: "complaints",
        heading: "8. Reklamacje",
        body: [
          "Reklamacje dotyczące Serwisów można składać na business@kotelek.dev lub pisemnie na adres Usługodawcy. Reklamacja powinna zawierać opis problemu i dane kontaktowe. Reklamacje dotyczące produktu kupionego od Sprzedawcy Kupujący kieruje do Sprzedawcy.",
          `${M}: termin rozpatrzenia reklamacji i pozasądowe sposoby rozwiązywania sporów.`,
        ],
      },
      {
        id: "liability",
        heading: "9. Odpowiedzialność",
        body: [`${M}: zakres odpowiedzialności Usługodawcy wymaga ustalenia z prawnikiem; ten projekt nie zawiera żadnych wyłączeń odpowiedzialności.`],
      },
      {
        id: "termination",
        heading: "10. Zakończenie korzystania i usunięcie Konta",
        body: [
          "Użytkownik może w każdej chwili usunąć Konto w panelu. Usunięcie jest wstrzymane, dopóki trzeba zakończyć sprawy dotyczące pieniędzy innych osób (odbiór płatności serwera Discord z botem, istniejące sklepy, aktywna subskrypcja Pro, otwarte spory, oczekujące wypłaty).",
          "Usunięcie Konta kończy dostęp, usuwa dane kontaktowe i powiązania z Discord. Historia sprzedaży, zamówień, zwrotów i sporów oraz zapisy akceptacji dokumentów nie są usuwane: pozostają w formie, w której nie zawierają danych kontaktowych Sprzedawcy, jako dokumentacja rozliczeń i zawartych umów. Szczegóły opisuje Polityka prywatności.",
          `${M}: okres przechowywania tej dokumentacji.`,
        ],
      },
      {
        id: "changes",
        heading: "11. Zmiany Regulaminu",
        body: [
          "Każda wersja Regulaminu ma identyfikator wersji i datę.",
          `${M}: sposób i termin powiadamiania o zmianach oraz skutki braku akceptacji nowej wersji.`,
        ],
      },
      {
        id: "law",
        heading: "12. Prawo właściwe",
        body: [
          "Regulamin podlega prawu polskiemu.",
          `${M}: zakres ochrony konsumentów z innych państw i sąd właściwy.`,
        ],
      },
    ],
  },

  seller_terms: {
    title: "Warunki dla sprzedawców",
    summary: "Kto sprzedaje, jak działają płatności, prowizje, wypłaty, zwroty i spory oraz jakie obowiązki ma sprzedawca wobec kupujących.",
    sections: [
      {
        id: "scope",
        heading: "1. Zakres",
        body: [
          "Warunki dotyczą Użytkowników, którzy sprzedają przez quickpay (przyciski płatności na stronach internetowych, bot Discord) lub przez quickshop (sklepy). Uzupełniają Regulamin. Usługodawcą jest Karolina Kotecka (dane w Regulaminie); „quick systems” to nazwa marki, a nie podmiot prawny.",
        ],
      },
      {
        id: "merchant",
        heading: "2. Sprzedawca jako strona sprzedaży",
        body: [
          "Sprzedawca jest stroną sprzedaży (merchant of record). Płatność Kupującego jest obciążeniem bezpośrednim na koncie Stripe Sprzedawcy. Usługodawca nie jest stroną sprzedaży, nie przyjmuje pieniędzy Kupujących i ich nie przechowuje.",
          "Sprzedawca odpowiada za produkt, jego opis, cenę, dostawę, reklamacje, prawa konsumentów, podatki i dokumenty sprzedaży.",
        ],
      },
      {
        id: "stripe",
        heading: "3. Konto Stripe",
        body: [
          "Sprzedaż wymaga połączenia konta Stripe (Stripe Connect). Weryfikację Sprzedawcy przeprowadza Stripe w swoim formularzu, a Sprzedawca zawiera umowę ze Stripe na warunkach Stripe. Opłaty Stripe za przetwarzanie płatności są pobierane z konta Sprzedawcy.",
        ],
      },
      {
        id: "fees",
        heading: "4. Prowizja platformy",
        body: [
          "Od każdej płatności Stripe pobiera na rzecz Usługodawcy prowizję platformy (application fee), naliczaną procentowo od kwoty płatności. Domyślna konfiguracja serwisów: 5% w planie Basic i 0% w planie Pro. Usługodawca może uzgodnić ze Sprzedawcą indywidualną stawkę.",
          `${M}: wiążąca tabela prowizji i cena Pro w środowisku produkcyjnym (wartości mogą być ustawione inaczej niż domyślne), sposób informowania o zmianie stawek oraz forma uzgadniania indywidualnych stawek.`,
        ],
      },
      {
        id: "payouts",
        heading: "5. Wypłaty",
        body: [
          "Środki ze sprzedaży wypłaca Stripe na rachunek bankowy Sprzedawcy według harmonogramu Stripe. Usługodawca nie realizuje wypłat. W quickpay odbiorcą płatności serwera Discord jest konto, które je odebrało albo przyjęło ich przekazanie; płatności opłacone wcześniej zostają u poprzedniego odbiorcy.",
          "Historyczne salda i wypłaty z poprzedniej wersji serwisów są pokazywane wyłącznie do odczytu.",
          `${M}: czy historyczne salda (users.balance) i wypłaty są nadal należne i jak zostaną rozliczone.`,
        ],
      },
      {
        id: "refunds",
        heading: "6. Zwroty",
        body: [
          "Zwrot zleca Sprzedawca. Zwrot zlecony z panelu quickpay lub quickshop zwraca też odpowiednią część prowizji platformy. Po zwrocie dostawa jest cofana: bot odbiera przyznaną rolę, a zamówienie quickshop nie jest dostarczane, jeżeli nie zostało jeszcze dostarczone.",
          `${M}: zasady zwrotu prowizji przy zwrocie zleconym bezpośrednio w panelu Stripe.`,
        ],
      },
      {
        id: "disputes",
        heading: "7. Spory płatnicze (chargebacki)",
        body: [
          "Serwisy rejestrują spory zgłoszone przez Stripe:",
          [
            "otwarcie sporu oznacza sprzedaż jako sporną i wstrzymuje dostawy, które nie zostały jeszcze wykonane, do zamknięcia sporu,",
            "spór przegrany przez Sprzedawcę jest traktowany jak zwrot: dostawa jest cofana tak samo jak po zwrocie,",
            "spór wygrany przez Sprzedawcę niczego nie cofa, a wstrzymana dostawa zostaje zwolniona.",
          ],
          "Na spór odpowiada Sprzedawca w panelu Stripe. Kwotę sporu i opłaty za spór pobiera Stripe zgodnie z umową Sprzedawcy ze Stripe.",
          `${M}: czy prowizja platformy jest zwracana przy przegranym sporze.`,
        ],
      },
      {
        id: "duties",
        heading: "8. Obowiązki Sprzedawcy wobec Kupujących",
        body: [
          [
            "przekazanie Kupującym informacji wymaganych prawem, w tym danych Sprzedawcy, ceny i zasad zwrotów,",
            "realizacja praw konsumentów, w tym obowiązków dotyczących treści i usług cyfrowych,",
            "rozpatrywanie reklamacji dotyczących produktów,",
            "sprzedaż wyłącznie produktów zgodnych z prawem, z zasadami Stripe, z regulaminem Discord i z zasadami gry,",
            "rozliczenie podatków i wystawianie dokumentów sprzedaży,",
            "przetwarzanie danych Kupujących zgodnie z prawem jako ich administrator (Umowa powierzenia).",
          ],
        ],
      },
      {
        id: "buyer_data",
        heading: "9. Dane Kupujących",
        body: [
          "Sprzedawca otrzymuje dane swoich Kupujących w panelu, eksportach, webhookach, powiadomieniach Discord i przez wtyczkę Minecraft. Wobec tych danych Sprzedawca jest administratorem, a Usługodawca przetwarza je w imieniu Sprzedawcy na zasadach Umowy powierzenia.",
        ],
      },
      {
        id: "closing",
        heading: "10. Zakończenie sprzedaży",
        body: [
          "Sprzedawca może w każdej chwili zakończyć sprzedaż. Usunięcie Konta jest wstrzymane, dopóki trzeba zakończyć sprawy dotyczące pieniędzy innych osób (odbiór płatności serwera Discord z botem, istniejące sklepy, otwarte spory, oczekujące wypłaty, aktywna subskrypcja Pro). Dokumentacja sprzedaży pozostaje po usunięciu Konta.",
          `${M}: zasady zawieszenia Sprzedawcy przez Usługodawcę i okres wypowiedzenia.`,
        ],
      },
    ],
  },

  cookies: {
    title: "Polityka cookies",
    summary: "Pliki cookie, pamięć przeglądarki, analityka i zasoby zewnętrzne używane przez quickpay i quickshop.",
    sections: [
      {
        id: "essential",
        heading: "1. Niezbędne pliki cookie",
        body: [
          [
            "next-auth.session-token (w HTTPS: __Secure-next-auth.session-token): utrzymanie zalogowania; sesja zapisana w bazie danych, najdłużej 30 dni,",
            "next-auth.csrf-token (w HTTPS: __Host-next-auth.csrf-token) i next-auth.callback-url (w HTTPS: __Secure-next-auth.callback-url): ochrona i przebieg logowania, do końca sesji przeglądarki,",
            "next-auth.state, next-auth.pkce.code_verifier, next-auth.nonce (z prefiksem __Secure- w HTTPS): tylko w trakcie logowania przez Discord, najdłużej 15 minut,",
            "qs_github_oauth (quickshop, HttpOnly, wysyłany tylko do /api/github): ochrona łączenia konta GitHub do zgłaszania motywów przed sfałszowanymi żądaniami, najdłużej 10 minut, usuwany po połączeniu,",
            "qp_admin (quickpay) i qs_admin (quickshop): dostęp do panelu administracyjnego, tylko dla obsługi serwisów, 8 godzin.",
          ],
          "Te pliki są niezbędne do działania serwisów i nie wymagają zgody.",
        ],
      },
      {
        id: "storage",
        heading: "2. Pamięć przeglądarki (localStorage)",
        body: [
          [
            "qp-cookie-consent i qs-cookie-consent: zapamiętanie zamknięcia informacji o plikach cookie,",
            "qp-cookie-choice i qs-cookie-choice: zapamiętanie wyboru dotyczącego analityki wraz z wersją polityki,",
            "qp-migration-notice-dismissed (quickpay): zapamiętanie zamknięcia komunikatu w panelu.",
          ],
          "Zapisy pozostają do czasu wyczyszczenia danych przeglądarki.",
        ],
      },
      {
        id: "analytics",
        heading: "3. Analityka (Vercel Analytics)",
        body: [
          "Oba serwisy korzystają z Vercel Analytics do statystyk odwiedzin (np. adres strony, źródło wejścia, kraj, typ urządzenia). Skrypt analityki jest wczytywany dopiero po kliknięciu „Akceptuję analitykę” w banerze. Po odrzuceniu analityka nie jest wczytywana. Wybór można zmienić w każdej chwili przyciskiem „Ustawienia cookies” na tej stronie.",
          `${M}: czy w użytej konfiguracji Vercel Analytics zgoda jest prawnie wymagana (pytanie do prawnika).`,
        ],
      },
      {
        id: "third_party",
        heading: "4. Zasoby zewnętrzne",
        body: [
          [
            "Stripe: strony płatności Stripe Checkout oraz osadzony formularz płatności (js.stripe.com) w przyciskach quickpay na stronach sprzedawców; Stripe stosuje własne pliki cookie na zasadach swojej polityki,",
            "Google Fonts (quickshop): przeglądarka pobiera czcionki z fonts.googleapis.com i fonts.gstatic.com, co ujawnia Google adres IP,",
            "mc-heads.net (witryny sklepów quickshop): przeglądarka pobiera awatary postaci, przekazując w adresie nick gracza, co ujawnia temu serwisowi adres IP,",
            "Discord: obrazy (awatary, ikony serwerów) z cdn.discordapp.com w panelu quickpay.",
          ],
          `${M}: zasady i lokalizacja przetwarzania przez mc-heads.net oraz ocena, czy zasoby zewnętrzne powinny być ładowane dopiero po zgodzie.`,
        ],
      },
      {
        id: "control",
        heading: "5. Zarządzanie",
        body: [
          "Pliki cookie i pamięć przeglądarki można usunąć w ustawieniach przeglądarki. Usunięcie niezbędnych plików cookie wylogowuje z serwisu.",
        ],
      },
    ],
  },

  dpa: {
    title: "Umowa powierzenia przetwarzania danych osobowych",
    summary: "Umowa między Sprzedawcą (administratorem danych Kupujących) a Usługodawcą (podmiotem przetwarzającym).",
    sections: [
      {
        id: "parties",
        heading: "1. Strony",
        body: [
          "Administrator: Sprzedawca, który akceptuje tę umowę w serwisie quickpay lub quickshop.",
          "Podmiot przetwarzający: Karolina Kotecka, osoba fizyczna, ul. Szparagowa 1, 91-211 Łódź, Polska, e-mail: business@kotelek.dev, telefon: +48 692 137 420. „quick systems” to nazwa marki, a nie podmiot prawny.",
          `${M}: forma prawna działalności podmiotu przetwarzającego i dane rejestrowe; czy akceptacja w serwisie jest wystarczającą formą zawarcia tej umowy (pytanie do prawnika).`,
        ],
      },
      {
        id: "subject",
        heading: "2. Przedmiot, charakter i cel",
        body: [
          "Podmiot przetwarzający przetwarza dane Kupujących Administratora wyłącznie w celu obsługi sprzedaży Administratora przez serwisy: utworzenia płatności w Stripe, zapisania sprzedaży lub zamówienia, dostawy produktu (rola Discord, kod, wiadomość bota, przedmiot w grze przez wtyczkę), powiadomień i webhooków dla Administratora, potwierdzeń zakupu e-mailem w quickshop oraz udostępnienia danych w panelu i eksportach Administratora.",
        ],
      },
      {
        id: "data",
        heading: "3. Rodzaje danych i kategorie osób",
        body: [
          "Kategorie osób: Kupujący Administratora oraz członkowie serwerów Discord korzystający z bota na serwerze Administratora.",
          "Rodzaje danych: adres e-mail, identyfikator i nazwa użytkownika Discord, nick w grze, zakupione produkty, kwoty, waluty, identyfikatory płatności, przekazane kody i wiadomości, status dostawy, zwroty i spory.",
        ],
      },
      {
        id: "duration",
        heading: "4. Czas trwania",
        body: [
          "Umowa obowiązuje przez czas korzystania przez Administratora z serwisów. Po jej zakończeniu dane sprzedaży pozostają w dokumentacji rozliczeń w zakresie opisanym w Polityce prywatności.",
          `${M}: okres przechowywania danych Kupujących po zakończeniu umowy i zasady ich usunięcia albo zwrotu.`,
        ],
      },
      {
        id: "obligations",
        heading: "5. Obowiązki podmiotu przetwarzającego",
        body: [
          "Podmiot przetwarzający:",
          [
            "przetwarza dane wyłącznie na udokumentowane polecenie Administratora, którym jest konfiguracja sprzedaży w serwisach i ta umowa,",
            "zapewnia, że osoby upoważnione do przetwarzania zobowiązały się do zachowania poufności,",
            "stosuje środki bezpieczeństwa opisane w Polityce prywatności,",
            "korzysta z dalszych podmiotów przetwarzających wymienionych w punkcie 6,",
            "pomaga Administratorowi w realizacji praw Kupujących i obowiązków dotyczących bezpieczeństwa,",
            "zawiadamia Administratora o naruszeniu ochrony danych,",
            "udostępnia informacje potrzebne do wykazania spełnienia obowiązków i umożliwia audyty.",
          ],
          `${M}: termin zawiadomienia o naruszeniu, zasady i koszty audytów oraz sposób wydawania poleceń poza konfiguracją serwisów.`,
        ],
      },
      {
        id: "subprocessors",
        heading: "6. Dalsze podmioty przetwarzające",
        body: [
          [
            "Vercel: hosting aplikacji i dzienniki,",
            "dostawca serwera bazy danych PostgreSQL,",
            "dostawca serwera bota Discord,",
            "dostawca poczty SMTP (potwierdzenia zakupu w quickshop).",
          ],
          "Stripe i Discord przetwarzają dane Kupujących jako odrębni administratorzy na podstawie własnych umów z Kupującymi i Administratorem.",
          `${M}: nazwy i lokalizacje dostawców bazy danych, serwera bota i SMTP, zasady informowania o zmianie dalszych podmiotów i prawo sprzeciwu Administratora, mechanizmy przekazania poza EOG.`,
        ],
      },
      {
        id: "own_purposes",
        heading: "7. Przetwarzanie we własnych celach",
        body: [
          "W zakresie prowizji platformy, rozliczeń, bezpieczeństwa i zapobiegania nadużyciom, obsługi sporów płatniczych oraz polecenia /purchases w bocie Usługodawca przetwarza dane Kupujących jako odrębny administrator na zasadach Polityki prywatności.",
          `${M}: potwierdzenie podziału ról przez prawnika.`,
        ],
      },
    ],
  },
};
