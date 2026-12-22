import { OWNER } from "./owner.js";

const IDENTITY = `${OWNER.name}, miejsce zamieszkania i adres: ${OWNER.address.pl}, e-mail: ${OWNER.email}, telefon: ${OWNER.phone}`;
const CONTACT = `e-mail ${OWNER.email}, telefon ${OWNER.phone} albo pisemnie na adres: ${OWNER.address.pl}`;
const BRAND = "„quick systems” to nazwa marki, pod którą działają serwisy. Nie jest to firma, spółka ani zarejestrowana działalność gospodarcza.";
const FORM = "Usługodawca prowadzi działalność nierejestrowaną w rozumieniu art. 5 ustawy z dnia 6 marca 2018 r. Prawo przedsiębiorców i nie posiada wpisu do CEIDG, numeru NIP nadanego dla tej działalności ani numeru REGON.";
const RETENTION_YEARS = "6 lat od końca roku kalendarzowego, w którym nastąpiło dane zdarzenie";
const VAT = "Usługodawca korzysta ze zwolnienia z VAT na podstawie art. 113 ust. 1 ustawy z dnia 11 marca 2004 r. o podatku od towarów i usług, dlatego nie dolicza VAT do cen planów ani do prowizji platformy, a rachunki wystawia bez VAT.";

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
          `Administratorem Twoich danych osobowych jest ${IDENTITY}. Administrator samodzielnie prowadzi i utrzymuje serwisy, jest stroną umów z użytkownikami i właścicielem konta platformy w Stripe.`,
          `Kontakt w sprawach danych osobowych: ${CONTACT}.`,
          "Administrator nie wyznaczył inspektora ochrony danych. Nie jest to wymagane przez art. 37 RODO, ponieważ główna działalność administratora nie polega na regularnym i systematycznym monitorowaniu osób na dużą skalę ani na przetwarzaniu na dużą skalę szczególnych kategorii danych lub danych dotyczących wyroków skazujących.",
          BRAND,
        ],
      },
      {
        id: "account_data",
        heading: "3. Dane posiadaczy konta (sprzedawców i członków zespołów)",
        body: [
          "Dane pochodzą od Ciebie, z Discord (logowanie OAuth) i ze Stripe:",
          [
            "z Discord: identyfikator użytkownika, nazwa wyświetlana, nazwa użytkownika, adres awatara, adres e-mail; w quickpay także lista Twoich serwerów Discord i uprawnień na nich (zakresy identify, email, guilds, guilds.members.read), w quickshop zakresy identify i email,",
            "tokeny dostępu i odświeżania Discord oraz rekord sesji logowania,",
            "konfiguracja usług: sklepy, produkty, kategorie, kody promocyjne, vouchery, adresy serwerów gry, strony internetowe z przyciskami płatności, adresy webhooków, ustawienia serwerów Discord, historia przekazania odbioru płatności serwera Discord,",
            "klucze API wtyczki Minecraft (z etykietą i datą ostatniego użycia),",
            "dane rozliczeniowe: identyfikator połączonego konta Stripe, identyfikator klienta i subskrypcji Stripe oraz status subskrypcji, plan (Free, Pro albo Network), indywidualna stawka prowizji, historia sprzedaży, zamówień, zwrotów i sporów,",
            "dane klienta rozliczeniowego w Stripe: nazwa wyświetlana i adres e-mail Konta, a po zakupie planu albo zmianie danych w portalu rozliczeń Stripe także imię i nazwisko, adres rozliczeniowy oraz, jeżeli je podasz, nazwa firmy i numer identyfikacji podatkowej; waluta subskrypcji, rachunki za plan, miesięczne rachunki zbiorcze za prowizje platformy i ich korekty; te dane są przechowywane w Stripe na koncie platformy,",
            "grafiki przesłane do quickshop (logo sklepu, ikony produktów i kategorii); nazwy plików zawierają identyfikator konta,",
            "zaproszenia do zespołu sklepu (adres e-mail albo nazwa użytkownika Discord osoby zaproszonej) i członkostwo w zespołach,",
            "projekty motywów sklepu tworzone w edytorze motywów quickshop oraz, jeżeli połączysz konto GitHub, login i identyfikator konta GitHub, przyznane zakresy, zaszyfrowany token dostępu GitHub, zgłoszenia motywów (kopia zgłoszonego motywu, wynik walidacji, numer, adres i stan pull requesta, nazwa forka i gałęzi) oraz dziennik zdarzeń zgłoszeń,",
            "zapis akceptacji regulaminu, warunków dla sprzedawców i umowy powierzenia (dokument, wersja, data akceptacji, bez adresu IP).",
          ],
          "Nie przetwarzamy danych kart płatniczych. Dane kart i dane potrzebne do weryfikacji sprzedawcy zbiera i przetwarza Stripe.",
          "Zgłaszanie motywów (quickshop): połączenie konta GitHub jest dobrowolne i służy wyłącznie do zgłaszania motywów do publicznego repozytorium quick-systems/quickshop-themes. Logujesz się w GitHub (OAuth, zakres public_repo). Token dostępu GitHub przechowujemy zaszyfrowany, odszyfrowujemy go wyłącznie na serwerze tuż przed wywołaniem GitHub i nie pokazujemy go w panelu ani w eksporcie danych. Przy zgłoszeniu serwis w Twoim imieniu tworzy na Twoim koncie GitHub fork repozytorium motywów, gałąź z plikami motywu i pull request; Twój login GitHub jest wpisany jako autor motywu. Fork, pull request i jego treść są publiczne w GitHub i podlegają zasadom GitHub. Zgłoszenie przegląda administrator motywów; motyw jest publikowany wyłącznie po tym przeglądzie. Połączenie możesz odłączyć w ustawieniach konta: usuwamy wtedy token i próbujemy unieważnić dostęp w GitHub.",
        ],
      },
      {
        id: "admin_log",
        heading: "4. Administratorzy motywów i dziennik działań administratorów",
        body: [
          "Konta z rolą administratora motywów mogą przeglądać, zatwierdzać, odrzucać i publikować zgłoszenia motywów oraz zarządzać nazwami motywów. Przy takim koncie zapisujemy rolę, datę jej nadania i konto, które ją nadało.",
          "Każde działanie administratora motywów jest zapisywane w dzienniku działań administratorów: identyfikator konta administratora, serwis, rodzaj działania, identyfikator zgłoszenia, motywu lub nazwy motywu, którego dotyczy, szczegóły działania (np. zmiana statusu, podany powód, identyfikatory kont poprzedniego i nowego właściciela nazwy motywu) oraz data. Wpisy pośrednio dotyczą także autora motywu, którego zgłoszenie było przeglądane.",
          "Celem dziennika jest bezpieczeństwo serwisów i rozliczalność działań administratorów, w tym możliwość wyjaśnienia sporów o publikację motywu. Podstawą jest prawnie uzasadniony interes administratora danych (art. 6 ust. 1 lit. f RODO). Baza danych nie pozwala zmieniać ani usuwać wpisów w zwykłym trybie, aby dziennik był wiarygodny.",
          "Usunięcie konta nie usuwa wpisów dziennika. Wpisy przechowujemy przez okres wskazany w punkcie 10, ponieważ są potrzebne do ustalania, dochodzenia lub obrony roszczeń (art. 17 ust. 3 lit. e RODO). Możesz wnieść sprzeciw; rozpatrzymy go, ważąc Twoją sytuację z celem dziennika.",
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
            "zakup w quickshop: nick w grze, adres e-mail ze Stripe Checkout, zakupione przedmioty i polecenia dla serwera gry, kwota, waluta, identyfikator płatności, status dostawy, wykorzystany voucher, zwrot i spór,",
            "napiwek albo płatność „zapłać, ile chcesz” przez quickpay: dodatkowo wyświetlana nazwa (najwyżej 40 znaków) i wiadomość (najwyżej 300 znaków), które wspierający może podać; obie są opcjonalne.",
          ],
          "Płatność odbywa się na koncie Stripe sprzedawcy. Sprzedawca jest stroną sprzedaży. Zasady podziału ról między sprzedawcą a administratorem danych opisuje punkt 8.",
        ],
      },
      {
        id: "discord_members",
        heading: "6. Członkowie serwerów Discord i odwiedzający",
        body: [
          "Gdy korzystasz z poleceń bota quickpay na serwerze Discord, przetwarzamy Twój identyfikator i nazwę użytkownika Discord, serwer, wybrany produkt i kod rabatowy oraz link do płatności przypisany do Twojego identyfikatora. Bot korzysta wyłącznie z intencji Guilds i nie czyta treści wiadomości. Bot wysyła kupującym i sprzedawcom wiadomości prywatne dotyczące zakupu, dostawy, zwrotu i odbioru płatności; wiadomości czekające na wysłanie są zapisywane w bazie danych.",
          "Na kanale sprzedawcy bot może opublikować informację, że dany użytkownik rozpoczął płatność.",
          "Odwiedzający strony serwisów: adres IP i dane żądania w dziennikach hostingu Vercel, wpisy ograniczania liczby żądań, statystyki Vercel Analytics wyłącznie po wyrażeniu zgody oraz zapisy w pamięci przeglądarki opisane w Polityce cookies.",
        ],
      },
      {
        id: "purposes",
        heading: "7. Cele i podstawy prawne",
        body: [
          "Przetwarzamy dane w następujących celach:",
          [
            "założenie i prowadzenie konta, logowanie przez Discord, świadczenie usług quickpay i quickshop, wiadomości e-mail i wiadomości bota związane z kontem: wykonanie umowy (art. 6 ust. 1 lit. b RODO),",
            "obsługa sprzedaży sprzedawców (płatność, zapis sprzedaży, dostawa roli, kodu lub przedmiotu w grze, potwierdzenie zakupu e-mailem w quickshop, udostępnienie danych sprzedawcy): w imieniu sprzedawcy na podstawie umowy powierzenia; podstawę prawną określa sprzedawca jako administrator,",
            "wyświetlanie nazwy i wiadomości wspierającego w powiadomieniach o napiwkach i nakładkach na transmisję sprzedawcy: w imieniu sprzedawcy na podstawie umowy powierzenia; podstawę prawną określa sprzedawca jako administrator,",
            "plany Pro i Network (zakup, odnowienie, zmiana planu, anulowanie i rozliczenie przez Stripe), rachunki za plan i miesięczne rachunki zbiorcze za prowizje platformy: wykonanie umowy (art. 6 ust. 1 lit. b RODO),",
            "dokumentacja przychodu z prowizji platformy i z planów Pro i Network oraz obowiązki podatkowe: obowiązek prawny (art. 6 ust. 1 lit. c RODO w związku z przepisami podatkowymi),",
            "dokumentacja sprzedaży, od której pobrano prowizję, zwroty, spory płatnicze, ustalenie, dochodzenie i obrona roszczeń: prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO),",
            "bezpieczeństwo, ograniczanie liczby żądań, zapobieganie nadużyciom, dziennik działań administratorów: prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO),",
            "statystyki odwiedzin Vercel Analytics: zgoda wyrażona w banerze cookies (art. 6 ust. 1 lit. a RODO i art. 399 ustawy Prawo komunikacji elektronicznej); analityka nie jest wczytywana bez zgody,",
            "połączenie konta GitHub, zgłaszanie motywów (utworzenie forka, gałęzi i pull requesta w imieniu użytkownika) i przegląd zgłoszeń: wykonanie umowy (art. 6 ust. 1 lit. b RODO),",
            "zapis akceptacji dokumentów: prawnie uzasadniony interes w wykazaniu zawarcia umowy i treści zaakceptowanych warunków (art. 6 ust. 1 lit. f RODO); realizacja Twoich praw: obowiązek prawny (art. 6 ust. 1 lit. c RODO w związku z art. 12 do 22 RODO).",
          ],
          "Nie wysyłamy wiadomości marketingowych, nie sprzedajemy danych, nie profilujemy użytkowników i nie podejmujemy decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu, które wywoływałyby wobec Ciebie skutki prawne.",
          "Podanie danych jest dobrowolne, ale bez logowania przez Discord nie można założyć konta, a bez danych płatności nie można dokonać zakupu.",
        ],
      },
      {
        id: "seller_role",
        heading: "8. Sprzedawcy i dane ich kupujących",
        body: [
          "Sprzedawca sprzedaje własne produkty i jest stroną sprzedaży (merchant of record). Wobec danych swoich kupujących sprzedawca jest administratorem: to on decyduje, co, komu i na jakich warunkach sprzedaje. Administrator serwisów przetwarza te dane w imieniu sprzedawcy na podstawie Umowy powierzenia, a we własnych celach (prowizja, dokumentacja rozliczeń, bezpieczeństwo, spory, polecenie /purchases w bocie) jako odrębny administrator.",
          "Sprzedawca otrzymuje dane kupujących w panelu i eksportach (adres e-mail, w quickshop także nick), w webhookach wysyłanych na adres wskazany przez sprzedawcę (quickpay, w tym adres e-mail kupującego), w powiadomieniach na kanale Discord sprzedawcy (w tym nazwa użytkownika Discord) oraz przez wtyczkę Minecraft (nick i polecenia do wykonania). Członkowie zespołu sklepu widzą zamówienia sklepu.",
          "Publiczna witryna sklepu quickshop może pokazywać nicki pięciu kupujących z największymi wydatkami wraz z awatarem postaci, jeżeli sprzedawca wybrał motyw z tą sekcją. O publikacji tej listy decyduje sprzedawca i odpowiada za jej podstawę prawną; administrator serwisów wyświetla ją w imieniu sprzedawcy. Awatar pobiera nasz serwer z mc-heads.net na podstawie nicku, więc przeglądarka odwiedzającego nie łączy się z mc-heads.net ani z minotar.net.",
          "Wspierający, który daje napiwek przez quickpay, może podać wyświetlaną nazwę i wiadomość. Obie są opcjonalne; bez nazwy napiwek jest pokazywany jako anonimowy. Są one wyświetlane publicznie w imieniu sprzedawcy: w nakładce z powiadomieniami o napiwkach przez 24 godziny od płatności, we wpisie na kanale Discord sprzedawcy, jeżeli sprzedawca go ustawił, oraz w panelu sprzedawcy. Nakładki na transmisję i widżety celów osadzone przez sprzedawcę (na przykład w OBS) pokazują je widzom sprzedawcy; same widżety celów pokazują tylko zebraną kwotę i liczbę wspierających. Linki są odrzucane, a obraźliwe słowa maskowane. Sprzedawca może w każdej chwili ukryć wiadomość, po czym nie jest ona już pokazywana w powiadomieniach ani nakładkach; wpis wysłany już na kanał Discord pozostaje tam, dopóki sprzedawca go nie usunie. O wyświetlaniu decyduje sprzedawca i odpowiada za jego podstawę prawną.",
        ],
      },
      {
        id: "recipients",
        heading: "9. Odbiorcy danych i przekazywanie poza EOG",
        body: [
          "Dane przekazujemy wyłącznie w zakresie potrzebnym do działania serwisów:",
          [
            "Vercel (Vercel Inc.): hosting aplikacji, dzienniki serwera i, po wyrażeniu zgody, Vercel Analytics; przetwarza dane w naszym imieniu na swoich warunkach,",
            "własny serwer administratora: baza danych PostgreSQL ze wszystkimi danymi zapisanymi w serwisach; dane nie są tam przekazywane innemu podmiotowi,",
            "Cloudflare R2 (Cloudflare, Inc.): przechowywanie grafik quickshop, które przeglądarki pobierają bezpośrednio z adresu magazynu; przetwarza dane w naszym imieniu na swoich warunkach,",
            "Purelymail (purelymail.com): wysyłka wiadomości e-mail quickshop przez SMTP (potwierdzenia zakupu, zaproszenia, powitanie, eksport danych, usunięcie konta, powiadomienia o zwrotach i sporach); przetwarza dane w naszym imieniu na swoich warunkach,",
            "Stripe: płatności, konta sprzedawców, subskrypcje planów Pro i Network, portal rozliczeń oraz rachunki za plan i prowizje; Stripe przetwarza dane płatnicze i dane weryfikacyjne sprzedawców jako odrębny administrator na swoich zasadach,",
            "Discord: logowanie OAuth, bot, wiadomości do kupujących i sprzedawców, przyznawanie ról, powiadomienia na kanałach sprzedawców; Discord działa jako odrębny administrator na swoich zasadach,",
            "GitHub: połączenie konta GitHub (OAuth), zgłoszenia motywów i pobieranie opublikowanych motywów; login autora, fork i pull request są publiczne w GitHub; GitHub działa jako odrębny administrator na swoich zasadach,",
            "mc-heads.net oraz zapasowo minotar.net: nasz serwer przekazuje nick gracza z listy kupujących, aby pobrać awatar postaci; adres IP odwiedzającego nie jest przekazywany,",
            "sprzedawcy: dane ich kupujących (punkt 8),",
            "organy publiczne: wyłącznie na podstawie przepisów prawa.",
          ],
          "Usługi pomocnicze bez danych kont: api.mcsrvstat.us (sprawdzanie stanu serwera gry na podstawie jego adresu) i api.frankfurter.app (kursy walut). Zasoby wczytywane w przeglądarce opisuje Polityka cookies.",
          "Vercel, Cloudflare, Stripe, Discord, GitHub i Purelymail mają siedzibę lub przetwarzają dane także poza Europejskim Obszarem Gospodarczym, w szczególności w Stanach Zjednoczonych. Przekazanie odbywa się na podstawie mechanizmu stosowanego przez danego dostawcę w jego warunkach, w szczególności decyzji Komisji Europejskiej stwierdzającej odpowiedni stopień ochrony w ramach EU-US Data Privacy Framework (wobec dostawców, którzy uzyskali certyfikację) albo standardowych klauzul umownych przyjętych przez Komisję Europejską. Informacje o tych zabezpieczeniach przekażemy na prośbę wysłaną na adres kontaktowy.",
        ],
      },
      {
        id: "retention",
        heading: "10. Okres przechowywania",
        body: [
          "Przechowujemy dane przez następujące okresy:",
          [
            "sesje logowania: do wylogowania, najdłużej 30 dni; usuwane natychmiast przy usunięciu konta,",
            "linki do płatności tworzone przez bota: usuwane po upływie 30 dni od wygaśnięcia linku,",
            "wpisy ograniczania liczby żądań (adres IP lub jego skrócona postać, identyfikatory): usuwane okresowo, po około 1 godzinie od końca okna limitu,",
            "lokalny stan bota na jego serwerze: zapisy przyznanych ról do 30 dni, zapisy powiadomień do 7 dni, kolejka ponownych prób odebrania ról do 30 dni (wpisy, których nie da się już przypisać do sprzedaży, do 60 dni),",
            "wiadomości bota zapisane w bazie danych: jak dokumentacja sprzedaży, której dotyczą; usuwane wcześniej, gdy osoba, do której są adresowane, usunie konto,",
            "wyświetlane nazwy i wiadomości wspierających: jak dokumentacja sprzedaży, do której należą; ukryta wiadomość pozostaje przy sprzedaży, ale nie jest już pokazywana,",
            "dane konta: do usunięcia konta; przy usunięciu są usuwane lub zastępowane identyfikatorem technicznym (punkt 12),",
            "połączenie z GitHub (login, zakresy, zaszyfrowany token): do odłączenia albo usunięcia konta; projekty motywów: do ich usunięcia albo usunięcia konta,",
            `zgłoszenia motywów i dziennik ich zdarzeń: przez czas publikacji motywu w galerii, a następnie ${RETENTION_YEARS}; fork i pull request w GitHub pozostają na Twoim koncie GitHub i w publicznej historii repozytorium motywów,`,
            `dokumentacja sprzedaży, zamówień, zwrotów, sporów, prowizji i planów Pro i Network (w tym rachunki i ich korekty), historia przekazania odbioru płatności, zapisy akceptacji dokumentów, dziennik usunięć kont oraz dziennik działań administratorów: ${RETENTION_YEARS}; okres ten obejmuje przedawnienie zobowiązań podatkowych i roszczeń cywilnych, a w razie toczącego się sporu przechowujemy dane do jego zakończenia,`,
            "dzienniki hostingu i dane Vercel Analytics: przez okres ustalony przez Vercel dla tych usług.",
          ],
          "Po upływie tych okresów dane usuwamy albo anonimizujemy.",
        ],
      },
      {
        id: "rights",
        heading: "11. Twoje prawa",
        body: [
          "Masz prawo dostępu do danych i otrzymania ich kopii, sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia danych, sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie oraz cofnięcia zgody w dowolnym momencie (bez wpływu na przetwarzanie przed jej cofnięciem).",
          "Masz prawo wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).",
          `Żądania wyślij na ${OWNER.email}. Odpowiemy bez zbędnej zwłoki, najpóźniej w ciągu miesiąca. Możemy poprosić o potwierdzenie tożsamości, np. przez zalogowanie się na konto albo odpowiedź z adresu e-mail, którego dotyczy żądanie. Żądanie kupującego dotyczące danych, których administratorem jest sprzedawca, przekażemy sprzedawcy i pomożemy mu je zrealizować.`,
          "Kupujący przez bota może sprawdzić swoje zakupy na danym serwerze poleceniem /purchases.",
        ],
      },
      {
        id: "export_deletion",
        heading: "12. Eksport danych i usunięcie konta",
        body: [
          "Eksport: w quickpay plik JSON pobierany z panelu konta (oraz eksport sprzedaży CSV), w quickshop plik JSON wysyłany na adres e-mail konta (najwyżej 2 razy na godzinę). Eksport obejmuje dane z obu serwisów, w tym zapisy akceptacji dokumentów, projekty i zgłoszenia motywów oraz login połączonego konta GitHub (bez tokenu).",
          "Usunięcie konta wykonasz samodzielnie w panelu quickpay albo quickshop. Usunięcie jest wstrzymane, dopóki trzeba zakończyć sprawy dotyczące pieniędzy innych osób: odbiór płatności serwera Discord, na którym jest bot, istniejące sklepy, aktywny plan Pro albo Network, subskrypcje ról, za które członkowie nadal płacą, otwarte spory płatnicze i oczekujące wypłaty. Usunięcie konta nie anuluje subskrypcji, które opłacasz jako członek serwera; anulujesz je poleceniem /subscriptions na serwerze.",
          "Po usunięciu: usuwamy sesje, powiązanie z Discord wraz z tokenami (i unieważniamy dostęp w Discord, jeśli to możliwe), połączenie z GitHub wraz z tokenem (i unieważniamy dostęp w GitHub, jeśli to możliwe), projekty motywów, klucze API, członkostwa i zaproszenia w zespołach oraz wiadomości bota adresowane do Ciebie; usuwamy domeny, adresy i webhooki stron; usuwamy nazwę, awatar i nazwę użytkownika, a adres e-mail zastępujemy adresem technicznym.",
          "Zachowujemy rekord konta w formie technicznej (bez danych kontaktowych), identyfikatory Stripe, dokumentację sprzedaży i zamówień (w tym dane kupujących w tych rekordach), dziennik usunięcia, zapisy akceptacji dokumentów, zgłoszenia motywów z dziennikiem ich zdarzeń oraz wpisy dziennika działań administratorów. Te dane przechowujemy wyłącznie w celach i przez okresy opisane w punktach 7 i 10.",
        ],
      },
      {
        id: "cookies",
        heading: "13. Pliki cookie i pamięć przeglądarki",
        body: [
          "Pliki cookie, pamięć przeglądarki, analitykę i zasoby zewnętrzne opisuje Polityka cookies.",
        ],
      },
      {
        id: "security",
        heading: "14. Bezpieczeństwo",
        body: [
          "Stosujemy m.in. połączenia HTTPS, sesje zapisane po stronie serwera, szyfrowanie tokenów GitHub, weryfikację podpisów webhooków Stripe, podpisy webhooków wysyłanych do sprzedawców, ochronę przed żądaniami z innych stron, ograniczanie liczby żądań i dziennik działań administratorów.",
        ],
      },
      {
        id: "age",
        heading: "15. Wiek użytkowników",
        body: [
          "Konto zakłada się przez Discord, który określa własny minimalny wiek użytkowników. Sprzedaż wymaga konta Stripe, które podlega wymaganiom Stripe, w tym co do wieku. Zgodę na analitykę osoba poniżej 16 lat może wyrazić tylko za zgodą rodzica lub opiekuna. Jeżeli dowiemy się, że przetwarzamy dane dziecka bez wymaganej zgody, usuniemy je, o ile przepisy nie wymagają ich zachowania.",
        ],
      },
      {
        id: "changes",
        heading: "16. Zmiany polityki",
        body: [
          "Każda wersja polityki ma identyfikator wersji i datę. O istotnych zmianach informujemy w serwisach przed ich wejściem w życie. Poprzednie wersje udostępniamy na prośbę wysłaną na adres kontaktowy.",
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
        body: [
          `Usługodawcą i stroną umów zawieranych w ramach Serwisów jest ${IDENTITY}.`,
          FORM,
          BRAND,
        ],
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
            "Konsument: konsument w rozumieniu art. 22¹ Kodeksu cywilnego; postanowienia o Konsumentach stosuje się także do osoby fizycznej zawierającej umowę bezpośrednio związaną z jej działalnością gospodarczą, gdy umowa nie ma dla niej charakteru zawodowego (art. 38a ustawy o prawach konsumenta),",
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
            "prowadzenie Konta i panelu (bezpłatnie),",
            "quickpay: przyciski płatności na stronach internetowych Sprzedawców, sprzedaż ról i kodów na serwerach Discord przez bota, powiadomienia i webhooki dla Sprzedawców,",
            "quickshop: sklepy dla serwerów Minecraft, publiczne witryny sklepów, dostawa zamówień przez wtyczkę Minecraft, zespoły sklepów, motywy sklepów,",
            "plany płatne Pro i Network (subskrypcje miesięczne): Pro obniża prowizję platformy, Network ją znosi i usuwa limit liczby sklepów quickshop, a oba plany rozszerzają funkcje quickshop opisane w cenniku.",
          ],
          "Bez subskrypcji Konto korzysta z planu Free, za który nie pobiera się opłaty miesięcznej. Korzystanie z Serwisów przez Sprzedawcę jest odpłatne wyłącznie w formie prowizji platformy od sprzedaży, której stawka zależy od planu, oraz opcjonalnej subskrypcji planu Pro albo Network (Warunki dla sprzedawców i punkt 8).",
        ],
      },
      {
        id: "buyers",
        heading: "4. Informacje dla Kupujących",
        body: [
          "Kupując przez przycisk quickpay, bota quickpay albo sklep quickshop, zawierasz umowę ze Sprzedawcą, a nie z Usługodawcą. Usługodawca udostępnia Sprzedawcy technologię sprzedaży, nie jest stroną sprzedaży i nie przyjmuje Twoich pieniędzy: płatność trafia na konto Stripe Sprzedawcy.",
          "Za produkt, jego opis, cenę, dostawę, reklamacje, odstąpienie od umowy i zwroty odpowiada Sprzedawca. Usługodawca nie sprawdza, czy Sprzedawca jest przedsiębiorcą. Jeżeli Sprzedawca nie jest przedsiębiorcą, przepisy o prawach konsumenta nie mają zastosowania do umowy między Tobą a Sprzedawcą.",
          `Jeżeli nie możesz skontaktować się ze Sprzedawcą albo produkt narusza prawo lub Regulamin, napisz na ${OWNER.email}.`,
        ],
      },
      {
        id: "requirements",
        heading: "5. Wymagania techniczne",
        body: [
          "Do korzystania z Serwisów potrzebne są: urządzenie z dostępem do internetu, aktualna przeglądarka z włączoną obsługą JavaScript i plików cookie oraz konto Discord. Bot wymaga dodania go do serwera Discord z uprawnieniem do zarządzania rolami. Dostawa w quickshop wymaga serwera Minecraft z zainstalowaną wtyczką.",
        ],
      },
      {
        id: "account",
        heading: "6. Konto",
        body: [
          "Umowa o prowadzenie Konta zostaje zawarta na czas nieoznaczony z chwilą pierwszego zalogowania przez Discord. To samo Konto działa w quickpay i quickshop. Użytkownik odpowiada za bezpieczeństwo swojego konta Discord i kluczy API.",
          "Osoba niepełnoletnia może korzystać z Serwisów tylko w zakresie dozwolonym przez prawo, a do zawarcia umów wymagających pełnej zdolności do czynności prawnych potrzebuje zgody przedstawiciela ustawowego. Discord i Stripe stosują własne wymagania co do wieku.",
          "Przed rozpoczęciem sprzedaży (połączenie Stripe, utworzenie sklepu, strony z przyciskami płatności lub odbioru płatności serwera Discord) Użytkownik akceptuje aktualną wersję Regulaminu, Warunków dla sprzedawców i Umowy powierzenia, a przed zakupem planu Pro albo Network i przed zmianą planu płatnego aktualną wersję Regulaminu i Warunków dla sprzedawców. Po zmianie wersji tych dokumentów Serwisy poproszą o ponowną akceptację przed kolejną taką czynnością. Odczyt danych, eksport danych, anulowanie planu i usunięcie Konta nigdy nie wymagają akceptacji.",
        ],
      },
      {
        id: "rules",
        heading: "7. Zasady korzystania",
        body: [
          "Zabronione jest dostarczanie treści o charakterze bezprawnym, sprzedaż produktów niezgodnych z prawem, z regulaminem Discord, z zasadami Stripe lub z zasadami gry, a także działania zakłócające pracę Serwisów, w tym obchodzenie limitów i zabezpieczeń.",
          "W razie naruszenia Usługodawca wzywa Użytkownika do jego usunięcia. Jeżeli naruszenie trwa, Usługodawca może ograniczyć lub zawiesić korzystanie z danej funkcji albo wypowiedzieć umowę, podając uzasadnienie na adres e-mail Konta. Wypowiedzenie następuje z 30-dniowym okresem wypowiedzenia, chyba że przepisy prawa wymagają natychmiastowego działania albo naruszenie jest rażące lub powtarzające się; wtedy ze skutkiem natychmiastowym. Użytkownik może odpowiedzieć na uzasadnienie w trybie reklamacji (punkt 9).",
        ],
      },
      {
        id: "pro",
        heading: "8. Plany Pro i Network",
        body: [
          "Pro i Network to plany płatne w formie subskrypcji miesięcznej, płatnej przez Stripe na rzecz Usługodawcy. Plan jest wspólny dla quickpay i quickshop. Ceny planów w PLN, EUR i USD, stawki prowizji i zakres każdego planu są podane w cenniku na stronach głównych Serwisów i na stronie wyboru planu w ustawieniach Konta.",
          "Plan płatny wybiera się w ustawieniach Konta, wskazując walutę płatności (PLN, EUR albo USD). Cena i waluta są pokazywane na stronie płatności Stripe przed zapłatą. Plan obowiązuje od potwierdzenia płatności przez Stripe. Subskrypcja odnawia się automatycznie co miesiąc w tej samej walucie, a opłata jest pobierana z podanej metody płatności, dopóki subskrypcja nie zostanie anulowana. Jeżeli Stripe nie pobierze opłaty za kolejny okres, do czasu jej zapłaty Konto korzysta z warunków planu Free.",
          "W trakcie subskrypcji można w ustawieniach Konta przejść z Pro na Network albo z Network na Pro. Zmianę rozlicza Stripe proporcjonalnie do czasu pozostałego do końca bieżącego okresu rozliczeniowego; kwotę wynikającą z tego rozliczenia strona Stripe pokazuje przed potwierdzeniem zmiany, a dopłata jest pobierana od razu. Zmiana planu nie zmienia waluty subskrypcji.",
          `Subskrypcję można anulować w każdej chwili w portalu rozliczeń Stripe dostępnym w ustawieniach Konta; anulowanie działa na koniec opłaconego okresu, po którym Konto przechodzi na plan Free. W portalu dostępna jest historia płatności. Za każdą płatność za plan, w tym za dopłatę przy zmianie planu, Usługodawca wystawia rachunek w walucie subskrypcji, dostępny na stronie Konta. ${VAT}`,
          `Konsument może odstąpić od umowy subskrypcji planu Pro albo Network bez podania przyczyny w terminie 14 dni od jej zawarcia, wysyłając oświadczenie na ${OWNER.email} albo pisemnie na adres Usługodawcy. Można skorzystać z wzoru formularza stanowiącego załącznik nr 2 do ustawy o prawach konsumenta, ale nie jest to obowiązkowe. Usługodawca zwraca całą kwotę zapłaconą za pierwszy okres, łącznie z dopłatą za zmianę planu, jeżeli została pobrana, w ciągu 14 dni od otrzymania oświadczenia, tym samym sposobem płatności, a subskrypcja zostaje zakończona.`,
        ],
      },
      {
        id: "complaints",
        heading: "9. Reklamacje i rozwiązywanie sporów",
        body: [
          `Reklamacje dotyczące Serwisów, w tym braku zgodności usługi z umową, można składać na ${OWNER.email} lub pisemnie na adres Usługodawcy. Reklamacja powinna zawierać opis problemu i dane kontaktowe. Usługodawca odpowiada w ciągu 14 dni od otrzymania reklamacji. Konsumentowi przysługują uprawnienia z tytułu braku zgodności usługi cyfrowej z umową określone w ustawie o prawach konsumenta.`,
          "Reklamacje dotyczące produktu kupionego od Sprzedawcy Kupujący kieruje do Sprzedawcy.",
          "Konsument może skorzystać z pozasądowych sposobów rozpatrywania reklamacji i dochodzenia roszczeń, np. z pomocy miejskiego lub powiatowego rzecznika konsumentów albo wojewódzkiego inspektoratu Inspekcji Handlowej; informacje są dostępne na stronie prawakonsumenta.uokik.gov.pl. Usługodawca nie zobowiązał się do korzystania z określonego podmiotu pozasądowego rozwiązywania sporów; decyzję o udziale w takim postępowaniu podejmuje w konkretnej sprawie.",
        ],
      },
      {
        id: "liability",
        heading: "10. Odpowiedzialność",
        body: [
          "Usługodawca odpowiada za należyte świadczenie swoich usług na zasadach określonych w przepisach prawa. Regulamin nie wyłącza ani nie ogranicza odpowiedzialności, której przepisy nie pozwalają wyłączyć lub ograniczyć, w szczególności wobec Konsumentów.",
          "Usługodawca nie jest stroną umów między Sprzedawcami a Kupującymi i nie odpowiada za ich wykonanie. Usługodawca nie odpowiada za działanie usług Stripe, Discord, GitHub i serwerów gry, na które nie ma wpływu, w zakresie, w jakim przerwa lub błąd nie wynika z jego działania lub zaniechania.",
        ],
      },
      {
        id: "termination",
        heading: "11. Zakończenie korzystania i usunięcie Konta",
        body: [
          "Użytkownik może w każdej chwili usunąć Konto w panelu, co oznacza wypowiedzenie umowy ze skutkiem natychmiastowym. Usunięcie jest wstrzymane, dopóki trzeba zakończyć sprawy dotyczące pieniędzy innych osób (odbiór płatności serwera Discord z botem, istniejące sklepy, aktywny plan Pro albo Network, otwarte spory, oczekujące wypłaty).",
          `Usunięcie Konta kończy dostęp, usuwa dane kontaktowe i powiązania z Discord. Historia sprzedaży, zamówień, zwrotów i sporów oraz zapisy akceptacji dokumentów nie są usuwane: pozostają w formie, w której nie zawierają danych kontaktowych Sprzedawcy, jako dokumentacja rozliczeń i zawartych umów, przez ${RETENTION_YEARS}. Szczegóły opisuje Polityka prywatności.`,
        ],
      },
      {
        id: "changes",
        heading: "12. Zmiany Regulaminu",
        body: [
          "Każda wersja Regulaminu ma identyfikator wersji i datę. Usługodawca może zmienić Regulamin z ważnych przyczyn, w szczególności zmiany przepisów, zmiany usług, zmiany zasad Stripe lub Discord albo potrzeby zwiększenia bezpieczeństwa.",
          "O zmianie Usługodawca informuje w Serwisach i na adres e-mail Konta co najmniej 15 dni przed jej wejściem w życie, chyba że zmiana wynika z przepisów prawa lub dotyczy wyłącznie nowych funkcji. Użytkownik, który nie akceptuje zmiany, może przed tym dniem usunąć Konto. Przed kolejną czynnością sprzedaży albo zakupem lub zmianą planu płatnego Serwisy poproszą o akceptację nowej wersji.",
        ],
      },
      {
        id: "law",
        heading: "13. Prawo właściwe",
        body: [
          "Regulamin podlega prawu polskiemu. Wybór prawa nie pozbawia Konsumenta ochrony przyznanej mu przez bezwzględnie obowiązujące przepisy państwa jego zwykłego pobytu. Spory rozstrzygają sądy właściwe według przepisów ogólnych.",
        ],
      },
    ],
  },

  seller_terms: {
    title: "Warunki dla sprzedawców",
    summary: "Kto sprzedaje, jak działają płatności, plany, prowizje, wypłaty, zwroty i spory oraz jakie obowiązki ma sprzedawca wobec kupujących.",
    sections: [
      {
        id: "scope",
        heading: "1. Zakres",
        body: [
          `Warunki dotyczą Użytkowników, którzy sprzedają przez quickpay (przyciski płatności na stronach internetowych, bot Discord) lub przez quickshop (sklepy). Uzupełniają Regulamin. Usługodawcą i stroną tych warunków jest ${IDENTITY}. ${FORM} „quick systems” to nazwa marki, a nie podmiot prawny.`,
        ],
      },
      {
        id: "merchant",
        heading: "2. Sprzedawca jako strona sprzedaży",
        body: [
          "Sprzedawca jest stroną sprzedaży (merchant of record). Płatność Kupującego jest obciążeniem bezpośrednim (direct charge) na koncie Stripe Sprzedawcy. Usługodawca nie jest stroną sprzedaży, nie przyjmuje pieniędzy Kupujących i ich nie przechowuje.",
          "Sprzedawca odpowiada za produkt, jego opis, cenę, dostawę, reklamacje, prawa konsumentów, podatki i dokumenty sprzedaży.",
        ],
      },
      {
        id: "stripe",
        heading: "3. Konto Stripe",
        body: [
          "Sprzedaż wymaga połączenia konta Stripe (Stripe Connect). Weryfikację Sprzedawcy przeprowadza Stripe w swoim formularzu, a Sprzedawca zawiera umowę ze Stripe na warunkach Stripe i ma dostęp do pełnego panelu Stripe. Opłaty Stripe za przetwarzanie płatności są pobierane z konta Sprzedawcy.",
        ],
      },
      {
        id: "fees",
        heading: "4. Plany i prowizja platformy",
        body: [
          "Sprzedawca płaci Usługodawcy wyłącznie prowizję platformy od sprzedaży oraz, jeżeli wybierze plan Pro albo Network, miesięczną opłatę za subskrypcję na zasadach punktu 8 Regulaminu. Plan Free nie ma opłaty miesięcznej.",
          "Od płatności Kupujących Stripe pobiera na rzecz Usługodawcy prowizję platformy (application fee), naliczaną procentowo od kwoty płatności według stawki obowiązującej dla Konta w chwili rozpoczęcia płatności. Stawka zależy od planu: w planie Free obowiązuje stawka podstawowa, w planie Pro stawka obniżona, a w planie Network prowizja platformy nie jest pobierana. Stawki są podane w cenniku Serwisów, a stawka obowiązująca dla Konta jest widoczna w panelu quickpay i quickshop.",
          "Usługodawca może uzgodnić ze Sprzedawcą indywidualną stawkę w wiadomości e-mail; obowiązuje ona od dnia wskazanego w tym uzgodnieniu i zastępuje stawkę planu niezależnie od tego, z którego planu korzysta Sprzedawca, także po zmianie planu.",
          `Prowizja jest pobierana w chwili płatności i nie wymaga osobnej zapłaty. Po zakończeniu każdego miesiąca, w którym pobrano prowizje, Usługodawca wystawia Sprzedawcy rachunek zbiorczy z ich zestawieniem, osobno dla każdej waluty, oznaczony jako opłacony; prowizje zwrócone przed jego wystawieniem nie są w nim ujmowane. Rachunki są dostępne na stronie Konta. ${VAT}`,
          "O zmianie stawek prowizji albo cen planów Pro i Network Usługodawca informuje w Serwisach i na adres e-mail Konta co najmniej 15 dni wcześniej. Nowa stawka dotyczy płatności rozpoczętych po dniu zmiany.",
        ],
      },
      {
        id: "payouts",
        heading: "5. Wypłaty",
        body: [
          "Środki ze sprzedaży wypłaca Stripe na rachunek bankowy Sprzedawcy według harmonogramu Stripe. Usługodawca nie realizuje wypłat. W quickpay odbiorcą płatności serwera Discord jest konto, które je odebrało albo przyjęło ich przekazanie; płatności opłacone wcześniej zostają u poprzedniego odbiorcy.",
          `Historyczne salda i wypłaty z poprzedniej wersji serwisów są pokazywane wyłącznie do odczytu. W sprawie takiego salda Sprzedawca może skontaktować się z Usługodawcą: ${OWNER.email}.`,
        ],
      },
      {
        id: "refunds",
        heading: "6. Zwroty",
        body: [
          "Zwrot zleca Sprzedawca. Zwrot zlecony z panelu quickpay lub quickshop obejmuje całą niezwróconą jeszcze kwotę płatności i zwraca Sprzedawcy także prowizję platformy pobraną od tej kwoty. Po zwrocie dostawa jest cofana: bot odbiera przyznaną rolę, a zamówienie quickshop nie jest dostarczane, jeżeli nie zostało jeszcze dostarczone.",
          "Zwrot zlecony bezpośrednio w panelu Stripe nie zwraca automatycznie prowizji platformy. Sprzedawca może poprosić Usługodawcę o jej zwrot w trybie reklamacji.",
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
          "Na spór odpowiada Sprzedawca w panelu Stripe. Kwotę sporu i opłaty za spór pobiera Stripe zgodnie z umową Sprzedawcy ze Stripe. Przegrany spór nie zwraca automatycznie prowizji platformy.",
        ],
      },
      {
        id: "duties",
        heading: "8. Obowiązki Sprzedawcy wobec Kupujących",
        body: [
          [
            "przekazanie Kupującym informacji wymaganych prawem, w tym danych Sprzedawcy, ceny, zasad zwrotów i prawa odstąpienia od umowy,",
            "realizacja praw konsumentów, w tym obowiązków dotyczących treści i usług cyfrowych; Serwisy dostarczają produkty automatycznie zaraz po płatności, ale nie zbierają w imieniu Sprzedawcy oświadczenia Kupującego o żądaniu natychmiastowego dostarczenia i utracie prawa odstąpienia (art. 38 ust. 1 pkt 1 i 13 ustawy o prawach konsumenta), więc Sprzedawca, który chce się na nie powołać, musi je uzyskać sam, a w przeciwnym razie uwzględnia odstąpienie w terminie 14 dni i zleca zwrot,",
            "rozpatrywanie reklamacji dotyczących produktów,",
            "sprzedaż wyłącznie produktów zgodnych z prawem, z zasadami Stripe, z regulaminem Discord i z zasadami gry,",
            "rozliczenie podatków i wystawianie dokumentów sprzedaży,",
            "przetwarzanie danych Kupujących zgodnie z prawem jako ich administrator (Umowa powierzenia), w tym zapewnienie podstawy prawnej publicznej listy kupujących, jeżeli Sprzedawca ją włączył.",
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
          "Sprzedawca może w każdej chwili zakończyć sprzedaż. Usunięcie Konta jest wstrzymane, dopóki trzeba zakończyć sprawy dotyczące pieniędzy innych osób (odbiór płatności serwera Discord z botem, istniejące sklepy, otwarte spory, oczekujące wypłaty, aktywny plan Pro albo Network). Dokumentacja sprzedaży pozostaje po usunięciu Konta.",
          "Usługodawca może ograniczyć, zawiesić albo zakończyć sprzedaż Sprzedawcy wyłącznie na zasadach punktu 7 Regulaminu, z uzasadnieniem przesłanym na adres e-mail Konta i z 30-dniowym okresem wypowiedzenia, poza przypadkami opisanymi tam jako wymagające natychmiastowego działania.",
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
            "__Host-qp_admin (quickpay) i qs_admin (quickshop): dostęp do panelu administracyjnego, tylko dla obsługi serwisów, 8 godzin.",
          ],
          "Te pliki są niezbędne do świadczenia usługi, o którą prosisz, i nie wymagają zgody (art. 399 ust. 3 ustawy Prawo komunikacji elektronicznej).",
        ],
      },
      {
        id: "storage",
        heading: "2. Pamięć przeglądarki (localStorage)",
        body: [
          [
            "qp-cookie-consent i qs-cookie-consent: zapamiętanie zamknięcia informacji o plikach cookie,",
            "qp-cookie-choice i qs-cookie-choice: zapamiętanie wyboru dotyczącego analityki wraz z wersją tej polityki i datą wyboru,",
            "qp-migration-notice-dismissed (quickpay): zapamiętanie zamknięcia komunikatu w panelu,",
            "qp_lang (quickpay): plik cookie zapamiętujący język wybrany dla strony i panelu quickpay; wygasa po roku.",
          ],
          "O ile nie podano inaczej, zapisy pozostają do czasu wyczyszczenia danych przeglądarki. Służą wyłącznie zapamiętaniu Twoich wyborów i nie wymagają zgody.",
        ],
      },
      {
        id: "referral",
        heading: "3. Plik cookie polecenia",
        body: [
          [
            "qp_ref_<ID strony> (quickpay, własny plik cookie danej strony): ustawiany przez skrypt płatności quickpay na stronie sprzedawcy lub na stronie produktu quickpay, gdy wchodzisz przez link partnera (adres z ?ref=KOD). Zapisuje kod partnera i czas tej wizyty, aby późniejszy zakup na tej samej stronie został przypisany temu partnerowi. Działa przez tyle dni, ile wynosi okres polecenia ustawiony przez sprzedawcę: 30 dni, chyba że sprzedawca ustawił od 1 do 365 dni. Wcześniejszy link pozostaje ważny do wygaśnięcia.",
          ],
          "Plik odczytuje wyłącznie skrypt płatności quickpay na tej samej stronie. Nie zawiera danych konta, płatności ani kontaktowych i nie służy do profilowania, reklamy ani śledzenia Cię między stronami. Jeśli go usuniesz, późniejszy zakup po prostu nie zostanie przypisany partnerowi.",
        ],
      },
      {
        id: "analytics",
        heading: "4. Analityka (Vercel Analytics)",
        body: [
          "Oba serwisy mogą korzystać z Vercel Analytics do statystyk odwiedzin (np. adres strony, źródło wejścia, kraj, typ przeglądarki i urządzenia). Traktujemy to narzędzie jako wymagające zgody. Skrypt analityki jest wczytywany dopiero po kliknięciu „Accept analytics” w banerze; bez wyboru albo po odrzuceniu analityka nie jest wczytywana. Gdy zmienia się wersja tej polityki, baner pyta ponownie.",
          "Zgodę możesz cofnąć w każdej chwili: przycisk „Ustawienia cookies” na tej stronie ponownie otwiera baner, w którym wybierasz „Reject analytics”. Od kliknięcia przycisku zdarzenia analityki nie są wysyłane, a po odrzuceniu strona przeładowuje się bez skryptu analityki.",
        ],
      },
      {
        id: "third_party",
        heading: "5. Zasoby zewnętrzne",
        body: [
          [
            "Stripe: strony płatności Stripe Checkout oraz osadzony formularz płatności (js.stripe.com) w przyciskach quickpay na stronach sprzedawców; Stripe stosuje własne pliki cookie na zasadach swojej polityki,",
            "Discord: awatary i ikony serwerów z cdn.discordapp.com w panelach quickpay i quickshop, widoczne dla zalogowanych użytkowników,",
            "GitHub: podglądy motywów z raw.githubusercontent.com w galerii motywów w panelu quickshop i w panelach administracyjnych, widoczne dla zalogowanych użytkowników,",
            "Cloudflare R2: logo sklepów oraz ikony produktów i kategorii w witrynach sklepów quickshop są pobierane z adresu magazynu, który utrzymujemy w Cloudflare R2.",
          ],
          "Przeglądarka, pobierając te zasoby, przekazuje danemu dostawcy swój adres IP. Czcionki są serwowane z naszych serwerów. Awatary graczy w witrynach sklepów pobiera nasz serwer (adres /api/avatar), więc przeglądarka odwiedzającego nie łączy się z mc-heads.net ani z minotar.net.",
        ],
      },
      {
        id: "control",
        heading: "6. Zarządzanie",
        body: [
          "Pliki cookie i pamięć przeglądarki można usunąć w ustawieniach przeglądarki. Usunięcie niezbędnych plików cookie wylogowuje z serwisu, a usunięcie zapisu wyboru powoduje ponowne wyświetlenie banera.",
        ],
      },
    ],
  },

  dpa: {
    title: "Umowa powierzenia przetwarzania danych osobowych",
    summary: "Umowa między Sprzedawcą (administratorem danych Kupujących) a Usługodawcą (podmiotem przetwarzającym), zawierana na podstawie art. 28 RODO.",
    sections: [
      {
        id: "parties",
        heading: "1. Strony i zawarcie",
        body: [
          "Administrator: Sprzedawca, który akceptuje tę umowę w serwisie quickpay lub quickshop.",
          `Podmiot przetwarzający: ${IDENTITY}. ${BRAND}`,
          "Umowę zawiera się w formie elektronicznej przez jej akceptację w Serwisie przed rozpoczęciem sprzedaży. Akceptacja jest zapisywana z wersją i datą.",
        ],
      },
      {
        id: "subject",
        heading: "2. Przedmiot, charakter i cel",
        body: [
          "Podmiot przetwarzający przetwarza dane Kupujących Administratora wyłącznie w celu obsługi sprzedaży Administratora przez Serwisy: utworzenia płatności w Stripe, zapisania sprzedaży lub zamówienia, dostawy produktu (rola Discord, kod, wiadomość bota, przedmiot w grze przez wtyczkę), powiadomień i webhooków dla Administratora, potwierdzeń zakupu e-mailem w quickshop, publicznej listy kupujących, jeżeli Administrator ją włączył, oraz udostępnienia danych w panelu i eksportach Administratora.",
        ],
      },
      {
        id: "data",
        heading: "3. Rodzaje danych i kategorie osób",
        body: [
          "Kategorie osób: Kupujący Administratora oraz członkowie serwerów Discord korzystający z bota na serwerze Administratora.",
          "Rodzaje danych: adres e-mail, identyfikator i nazwa użytkownika Discord, nick w grze, zakupione produkty, kwoty, waluty, identyfikatory płatności, przekazane kody i wiadomości, status dostawy, zwroty i spory. Umowa nie obejmuje szczególnych kategorii danych.",
        ],
      },
      {
        id: "duration",
        heading: "4. Czas trwania i koniec umowy",
        body: [
          "Umowa obowiązuje przez czas korzystania przez Administratora z Serwisów. Przed usunięciem Konta Administrator może pobrać dane swoich Kupujących w eksporcie.",
          "Po zakończeniu umowy Podmiot przetwarzający przestaje przetwarzać dane w imieniu Administratora. Dane sprzedaży pozostają wyłącznie jako dokumentacja rozliczeń Podmiotu przetwarzającego, przetwarzana przez niego jako odrębnego administratora w celach i przez okresy opisane w Polityce prywatności; pozostałe dane są usuwane.",
        ],
      },
      {
        id: "obligations",
        heading: "5. Obowiązki podmiotu przetwarzającego",
        body: [
          "Podmiot przetwarzający:",
          [
            "przetwarza dane wyłącznie na udokumentowane polecenie Administratora, którym jest konfiguracja sprzedaży w Serwisach i ta umowa; inne polecenia Administrator może przesłać e-mailem; Podmiot przetwarzający informuje, jeżeli polecenie jego zdaniem narusza prawo,",
            "przetwarza dane osobiście i nie upoważnia innych osób do dostępu do nich; jeżeli to zmieni, zobowiąże te osoby do zachowania poufności,",
            "stosuje środki bezpieczeństwa opisane w Polityce prywatności, odpowiednie do ryzyka (art. 32 RODO),",
            "korzysta z dalszych podmiotów przetwarzających wyłącznie na zasadach punktu 6,",
            "pomaga Administratorowi w realizacji praw Kupujących oraz obowiązków z art. 32 do 36 RODO, przekazując mu bez zbędnej zwłoki otrzymane żądania,",
            "zawiadamia Administratora o naruszeniu ochrony danych jego Kupujących bez zbędnej zwłoki po jego stwierdzeniu, przekazując informacje potrzebne do zgłoszenia naruszenia,",
            "udostępnia informacje potrzebne do wykazania spełnienia obowiązków i umożliwia audyty, przede wszystkim przez odpowiedź na pisemne pytania; inspekcja na miejscu wymaga uzgodnienia terminu i nie może obejmować danych innych Sprzedawców.",
          ],
        ],
      },
      {
        id: "subprocessors",
        heading: "6. Dalsze podmioty przetwarzające",
        body: [
          [
            "Vercel Inc.: hosting aplikacji i dzienniki serwera,",
            "Purelymail (purelymail.com): wysyłka potwierdzeń zakupu e-mailem w quickshop,",
            "mc-heads.net oraz zapasowo minotar.net: pobranie awatara postaci na podstawie nicku, jeżeli Administrator włączył publiczną listę kupujących.",
          ],
          "Baza danych działa na własnym serwerze Podmiotu przetwarzającego. Administrator udziela ogólnej zgody na powyższe podmioty. O zamiarze dodania albo zmiany dalszego podmiotu Podmiot przetwarzający informuje w Serwisach i na adres e-mail Konta co najmniej 14 dni wcześniej; Administrator może wnieść sprzeciw, a jeżeli nie zostanie on uwzględniony, może zakończyć umowę przez usunięcie Konta. Przekazywanie danych poza EOG opisuje Polityka prywatności.",
          "Stripe i Discord przetwarzają dane Kupujących jako odrębni administratorzy na podstawie własnych umów z Kupującymi i Administratorem.",
        ],
      },
      {
        id: "own_purposes",
        heading: "7. Przetwarzanie we własnych celach",
        body: [
          "W zakresie prowizji platformy, dokumentacji rozliczeń, bezpieczeństwa i zapobiegania nadużyciom, obsługi sporów płatniczych oraz polecenia /purchases w bocie Usługodawca przetwarza dane Kupujących jako odrębny administrator na zasadach Polityki prywatności.",
        ],
      },
    ],
  },
};
