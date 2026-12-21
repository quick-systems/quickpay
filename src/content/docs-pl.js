import { formatPlanPrice, PLAN_CURRENCIES, planCatalog } from "@/lib/plans";
import { quickpayLimits } from "@/lib/plan-features";
import { SELLER_GUIDE_PL } from "@/content/seller-guide-pl";

// Polish documentation, served at /docs?lang=pl. The same articles, slugs, order and blocks as docs.js, which
// tests/docs-content.test.mjs keeps in step; dashboard and bot labels are quoted as the Polish versions show them.

// Polish helpers available to every article (the same names the English docs use, with Polish output).
const PLANS = planCatalog();
const percent = (value) => `${String(Number(Number(value).toFixed(2))).replace(".", ",")}%`;
const fee = (plan) => percent(PLANS[plan].feePercent);
const prices = (plan) => PLAN_CURRENCIES.map((currency) => formatPlanPrice(plan, currency)).join(", ");
const shops = (plan) => (PLANS[plan].maxShops == null ? "Bez limitu" : `Do ${PLANS[plan].maxShops}`);
const yesNo = (value) => (value ? "Tak" : "Nie");
const QP = { BASIC: quickpayLimits("BASIC"), PRO: quickpayLimits("PRO"), NETWORK: quickpayLimits("NETWORK") };
const PLURAL = new Intl.PluralRules("pl");
// Polish noun forms for a count: [one, few, many], e.g. ["osoba", "osoby", "osób"] or ["harmonogram", "harmonogramy", "harmonogramów"].
const plural = (n, [one, few, many]) => ({ one, few })[PLURAL.select(n)] ?? many;
const count = (value, forms) => (value ? `${value} ${plural(value, forms)}` : "Nie");
const days = (n) => `${n} ${plural(n, ["dzień", "dni", "dni"])}`;

export const DOCS_PL = [
  {
    section: "Pierwsze kroki",
    slug: "introduction",
    title: "Wprowadzenie",
    summary: "Czym jest quickpay, jak płyną pieniądze i czego potrzebujesz.",
    blocks: [
      { type: "p", text: "quickpay to warstwa płatności dla serwerów Discord i stron internetowych. Sprzedajesz role na Discordzie, klucze licencyjne, pliki do pobrania albo cokolwiek innego, a quickpay prowadzi płatność, zapisuje ją i wydaje to, co zostało kupione." },
      { type: "p", text: "Każda płatność powstaje na Twoim własnym koncie Stripe. quickpay nigdy nie przechowuje salda, więc pieniądze nigdy nie przechodzą przez nas, a Stripe wypłaca je na Twoje konto bankowe według swojego zwykłego harmonogramu. Z każdej płatności Stripe pobiera prowizję platformy quickpay i własną opłatę za obsługę płatności." },
      { type: "h", text: "Dwa sposoby sprzedaży" },
      {
        type: "list",
        items: [
          "Na serwerze Discord: dodaj bota quickpay i utwórz produkty, a członkowie kupują przez `/buy`. Gdy płatność przejdzie, bot nadaje rolę, wysyła unikalny kod i przekazuje kupującemu Twoją wiadomość w wiadomości prywatnej.",
          "Na własnej stronie: zarejestruj stronę, utwórz przycisk płatności i wklej jeden fragment kodu. Kupujący płacą w osadzonej płatności Stripe, a Twój serwer może dostawać podpisany webhook przy każdej płatności.",
          "Bez strony: opublikuj stronę produktu w quickpay i udostępnij jej link albo kod QR. Korzysta z tej samej płatności co przyciski na stronach.",
        ],
      },
      { type: "h", text: "Czego potrzebujesz" },
      {
        type: "list",
        items: [
          "Konta Discord, żeby się zalogować.",
          "Konta Stripe, utworzonego albo połączonego na stronie „Wypłaty”.",
          "Do sprzedaży na Discordzie: serwera, którego jesteś właścicielem albo na którym masz uprawnienie Zarządzanie serwerem lub Administrator.",
          "Do sprzedaży na stronie: podstrony, na której możesz dodać kod HTML, i opcjonalnie serwera, który odbiera webhooki.",
        ],
      },
      { type: "note", text: "Panel jest po angielsku albo po polsku: dopasowuje się do Twojej przeglądarki i kraju, dopóki nie wybierzesz języka w stopce albo na stronie „Konto”. Wszystko, co widzą kupujący (bot, strony płatności i płatność Stripe), może być w jednym z 19 języków, wybieranym osobno dla każdego serwera i każdej strony." },
    ],
  },
  {
    section: "Pierwsze kroki",
    slug: "dashboard",
    title: "Panel",
    summary: "Logowanie i poruszanie się po panelu.",
    blocks: [
      { type: "p", text: "Zaloguj się na `/auth` przyciskiem „Kontynuuj przez Discord”. quickpay prosi Discord o Twój profil, e-mail i listę serwerów; z tej listy wie, którymi serwerami możesz zarządzać. Sesja trwa 30 dni. quickpay i quickshop mają wspólne konto, więc to samo konto Discord działa w obu." },
      {
        type: "table",
        head: ["Strona", "Do czego służy"],
        rows: [
          ["Przegląd", "Zarobki z ostatnich 30 dni z wykresem dziennym, płatności, średnia sprzedaż, zarobki od początku i liczba miejsc, w których sprzedajesz, a niżej „Ostatnie płatności”. W bocznej kolumnie jest lista kroków konfiguracji („Połącz Stripe”, „Dodaj serwer Discord albo stronę”, „Utwórz pierwszy produkt”, „Udostępnij swój link”), która odhacza się według Twoich faktycznych postępów i którą można schować przyciskiem „Ukryj”, sekcja „Do zrobienia” z niedostarczonymi zamówieniami z Discorda i pomysłami, co skonfigurować dalej, oraz „Twoje serwery” i „Twoje strony”. „Skonfiguruj funkcję” na dole otwiera konfigurację krok po kroku dla każdej funkcji."],
          ["Sprzedaż", "Każda płatność, którą Twoje konto Stripe dostało z serwerów i stron, z filtrami, wyszukiwaniem, zwrotami i eksportem CSV."],
          ["Strony", "Twoje zarejestrowane strony i sklepy ze stronami produktów, ich przyciski płatności, strony produktów, kody rabatowe, wygląd okna płatności, język i webhook."],
          ["Partnerzy", "Partnerzy, którzy przysyłają Ci kupujących, ich linki i kody, prowizja, którą zarobili po odliczeniu zwrotów, oraz zapisane przez Ciebie wypłaty. Jeśli sprzedawca dodał Cię jako partnera, znajdziesz tu też własną sprzedaż i prowizję."],
          ["Napiwki", "Imiona i wiadomości wspierających, zbiórki, nakładki na stream do OBS i ogłoszenia o napiwkach na Discordzie."],
          ["Wypłaty", "Twoje konto Stripe, metody płatności dostępne dla kupujących, Twoja prowizja i plan oraz wypłaty sprzed przejścia na Stripe Connect."],
          ["Konto", "Twój plan, Stripe i wylogowanie, pobieranie danych i usunięcie konta. Na telefonie jest pod „Więcej” na dolnym pasku, a na większym ekranie pod Twoim awatarem."],
        ],
      },
      { type: "p", text: "Na komputerze górny pasek ma najpierw „Przegląd”, „Sprzedaż” i „Wypłaty”, a potem „Strony”, „Napiwki” i „Partnerzy”. Na telefonie te same strony są na dolnym pasku, a „Napiwki”, „Partnerzy” i „Konto” są pod „Więcej”. „Nowe” na górnym pasku uruchamia konfigurację krok po kroku dla strony produktu, przycisku płatności, napiwków ze zbiórką albo partnera." },
      { type: "p", text: "Sekcja „Twoje serwery” pokazuje każdy serwer Discord, którego jesteś właścicielem albo na którym masz uprawnienie Zarządzanie serwerem lub Administrator. Serwery z botem mają przycisk „Zarządzaj” (albo „Konfiguruj”, gdy konfiguracja nie jest skończona, a serwer nie ma produktów); pozostałe mają „Dodaj bota”. Lista pochodzi z Discorda i odświeża się mniej więcej raz na minutę, więc świeżo nadane uprawnienie może pojawić się dopiero po minucie." },
      { type: "note", text: "Jeśli na stronie „Przegląd” widzisz „Discord ponownie potrzebuje zgody”, kliknij „Połącz ponownie z Discordem”. Twoje logowanie przez Discord wygasło albo zostało cofnięte, a ponowne zalogowanie przywraca listę serwerów." },
    ],
  },
  {
    section: "Pierwsze kroki",
    slug: "connect-stripe",
    title: "Połącz Stripe",
    summary: "Skonfiguruj wypłaty, zanim zaczniesz sprzedawać.",
    blocks: [
      { type: "p", text: "Otwórz „Wypłaty” i kliknij „Połącz Stripe”. Konfiguracja odbywa się w Stripe: wybierasz kraj, podajesz dane działalności i konta bankowego, a Stripe je weryfikuje. quickpay nigdy nie widzi danych Twojej karty, konta bankowego ani kluczy API. Jeśli quickpay najpierw poprosi Cię o akceptację warunków dla sprzedawców, zaakceptuj je, a konfiguracja będzie kontynuowana." },
      { type: "p", text: "Karta KONTO STRIPE pokazuje, na jakim jesteś etapie:" },
      {
        type: "table",
        head: ["Stan", "Znaczenie", "Co zrobić"],
        rows: [
          ["Niepołączone", "Nie masz jeszcze konta Stripe.", "Kliknij „Połącz Stripe”."],
          ["Konfiguracja niedokończona", "Stripe potrzebuje jeszcze danych, zanim zacznie przyjmować płatności albo robić wypłaty.", "Kliknij „Dokończ konfigurację Stripe”."],
          ["W weryfikacji", "Twoje dane są już w Stripe i trwa ich sprawdzanie. Zwykle zajmuje to do jednego dnia.", "Nic. Konta w trybie testowym czasem zostają na tym etapie aż do przełączenia w tryb produkcyjny."],
          ["Połączono", "Możesz sprzedawać.", "„Otwórz panel Stripe” otwiera Twój własny panel Stripe."],
          ["Niedostępne", "Ta instancja quickpay nie ma skonfigurowanych kluczy Stripe.", "Skontaktuj się z operatorem."],
        ],
      },
      { type: "p", text: "Jedno konto Stripe obsługuje wszystko, co sprzedajesz: każdą Twoją stronę i każdy serwer Discord, z którego dostajesz wypłaty. Karta odświeża się sama, gdy po skończeniu w Stripe wrócisz do tej zakładki przeglądarki." },
      { type: "note", text: "Sprzedaż działa dopiero wtedy, gdy Stripe przyjmuje płatności na to konto. Do tego czasu `/buy` mówi członkom, że sklep nie jest jeszcze otwarty, a przyciski na stronach są niedostępne." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "add-bot",
    title: "Dodaj bota",
    summary: "Zaproś bota i skonfiguruj serwer.",
    blocks: [
      {
        type: "steps",
        items: [
          "Na stronie „Przegląd” znajdź serwer w sekcji „Twoje serwery” i kliknij „Dodaj bota” (albo otwórz serwer i kliknij „Dodaj do Discorda”).",
          "Discord pokaże zaproszenie dla tego serwera. Prosi o jedno uprawnienie, Zarządzanie rolami, i tylko tego bot potrzebuje, żeby nadać kupioną rolę. Zatwierdź je.",
          "Discord przeniesie Cię z powrotem do konfiguracji: „Język” (w tym języku czytają członkowie serwera), „Waluta” (domyślna dla nowych produktów) i „Płatności” (kto dostaje pieniądze), a potem „Gotowe” z przyciskiem „Dodaj pierwszy produkt”. „Na razie pomiń” zostawia obecne ustawienia (angielski i PLN dla nowego serwera); wszystko możesz później zmienić w zakładce „Ustawienia”.",
          "Na Discordzie otwórz Ustawienia serwera, Role i przeciągnij rolę quickpay nad każdą rolę, którą chcesz sprzedawać. Discord nie pozwala botowi nadać ani odebrać roli, która stoi na równi z jego najwyższą rolą albo wyżej.",
        ],
      },
      { type: "p", text: "Bot nie potrzebuje żadnych innych uprawnień. Kupujący korzystają z niego przez komendy z ukośnikiem, a bot odpowiada widocznymi tylko dla nich odpowiedziami i wiadomościami prywatnymi, które nie wymagają uprawnień na kanałach. Nigdy nie czyta wiadomości i nigdy nikogo nie oznacza." },
      { type: "note", text: "Tylko właściciel serwera albo osoba z uprawnieniem Zarządzanie serwerem lub Administrator może dodać bota albo zarządzać serwerem w quickpay. Każdy z tymi uprawnieniami może edytować produkty i ustawienia; operacje na pieniądzach są ograniczone, zobacz „Wypłaty serwera”." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "server-page",
    title: "Strona serwera",
    summary: "Stan, liczby, zakładki i kto co może.",
    blocks: [
      { type: "p", text: "Otwórz serwer ze strony „Przegląd”. Nagłówek pokazuje, czy serwer może sprzedawać:" },
      {
        type: "table",
        head: ["Oznaczenie", "Znaczenie"],
        rows: [
          ["Przyjmuje płatności", "Stripe na koncie wypłat jest gotowy. `/buy` działa."],
          ["Brak konta wypłat", "Nikt jeszcze nie dostaje płatności z tego serwera. Właściciel serwera Discord musi podpiąć konto w zakładce „Ustawienia”."],
          ["Stripe niepołączony", "Konto wypłat nie ma konta Stripe."],
          ["Stripe niedokończony", "Konto wypłat musi jeszcze dokończyć konfigurację Stripe."],
        ],
      },
      { type: "p", text: "Pod nim są PRZYCHÓD (zamówienia bez zwrotu, osobno dla każdej waluty), ZAMÓWIENIA, W SPRZEDAŻY i WYMAGA UWAGI (zamówienia ponawiane, nieudane, czekające na kody albo ponad limit kupującego). Zakładki to „Produkty”, „Subskrypcje”, „Zamówienia”, „Rabaty”, „Wygląd bota” i „Ustawienia”. Dopisz `?tab=orders` (albo `subscriptions`, `discounts`, `design`, `settings`) do adresu, żeby od razu otworzyć wybraną zakładkę." },
      { type: "h", text: "Kto co może" },
      {
        type: "table",
        head: ["Osoba", "Może"],
        rows: [
          ["Każdy, kto jest właścicielem serwera Discord albo ma uprawnienie Zarządzanie serwerem lub Administrator", "Edytować produkty, unikalne kody i kody rabatowe, ponawiać albo ponownie wysyłać dostawy, zmieniać wygląd bota, język, walutę i powiadomienia."],
          ["Konto wypłat (konto quickpay, które dostaje pieniądze)", "Wszystko powyżej, a do tego zwracać płatności za zamówienia opłacone na to konto, anulować subskrypcje, które płacą na to konto, albo zwracać za nie pieniądze, widzieć e-maile kupujących z tych zamówień i subskrypcji oraz przekazać wypłaty komuś innemu."],
          ["Właściciel serwera Discord", "Wszystko, co może osoba zarządzająca, a do tego wybrać konto, które dostaje płatności, i widzieć historię wypłat."],
        ],
      },
    ],
  },
  {
    section: "Bot Discord",
    slug: "guild-products",
    title: "Produkty",
    summary: "Każda opcja w edytorze produktu.",
    blocks: [
      { type: "p", text: "Otwórz „Produkty” i kliknij „Nowy produkt” (albo „Utwórz pierwszy produkt”). Edytor pokazuje na żywo „Podgląd w Discordzie”: wpis w `/buy` i wiadomość prywatną, którą dostaje kupujący. Cmd lub Ctrl + Enter zapisuje." },
      {
        type: "table",
        head: ["Pole", "Zasady", "Uwagi"],
        rows: [
          ["Nazwa", "Wymagana, do 80 znaków.", "Widoczna w `/buy`, na potwierdzeniu płatności i w wiadomości prywatnej."],
          ["Opis", "Opcjonalny, do 300 znaków.", "Krótka linijka pod nazwą w `/buy`."],
          ["Cena", "Co najmniej 2,00 (200 dla JPY), najwyżej 100000. Dwa miejsca po przecinku, dla JPY liczby całkowite. Przecinek też działa jako separator dziesiętny.", "Dolna granica to minimalna kwota płatności w Stripe."],
          ["Waluta", "Jedna z 13 walut.", "Nowe produkty dostają walutę z ustawienia „Domyślna waluta” serwera."],
          ["Co dostaje kupujący", "Co najmniej jedno z: „Rola”, „Wiadomość” i „Unikalny kod”.", "Wszystko jest dostarczane zaraz po płatności."],
          ["Rola", "Rola z listy ról serwera.", "Zasady opisuje artykuł „Sprzedaż ról”."],
          ["Na jak długo", "„Na stałe” albo „Na czas”. „Dni” od 1 do 3650, z gotowymi skrótami 7, 30, 90 i 365 dni.", "Tylko dla ról. Gdy czas minie, bot odbiera rolę; ponowny zakup ją przedłuża."],
          ["Wiadomość", "Do 1500 znaków. Działa formatowanie markdown z Discorda.", "Wysyłana w wiadomości prywatnej po płatności. Użyj jej do linków, instrukcji albo danych dostępowych."],
          ["Unikalny kod", "Włączony albo wyłączony.", "Każdy kupujący dostaje jeden kod z puli produktu. Zobacz „Unikalne kody”."],
          ["W sprzedaży", "Domyślnie włączone.", "Wyłączenie wstrzymuje produkt: zostaje w panelu, ale `/buy` go nie pokazuje."],
          ["Limit na kupującego", "„Bez limitu”, „Raz” albo „Własny” („Zakupy na kupującego”, od 1 do 1000).", "Liczą się niezwrócone zakupy tego produktu przez danego kupującego oraz jego otwarte płatności."],
        ],
      },
      { type: "h", text: "Lista produktów" },
      { type: "p", text: "Filtry to „Wszystkie”, „W sprzedaży” i „Wstrzymane”. Każdy produkt ma „Edytuj”, „Zarządzaj kodami” (produkty z unikalnymi kodami), „Duplikuj”, „Wstrzymaj” albo „Wznów sprzedaż” oraz „Usuń”. `/buy` pokazuje produkty w sprzedaży, od najstarszego. Menu produktów na Discordzie mieści 25 pozycji, więc wybrać można tylko pierwszych 25 produktów, które nie są wyprzedane." },
      {
        type: "list",
        items: [
          "Zmiany obowiązują od następnego zakupu. Już opłacone zamówienia zachowują to, co dostały.",
          "Zapisanie nowej ceny, waluty, roli, okresu, wiadomości, ustawienia unikalnego kodu albo limitu, a także wstrzymanie produktu, zamyka wszystkie wciąż otwarte linki do płatności za ten produkt, żeby nikt nie zapłacił starej ceny.",
          "„Usuń” nie zadziała, gdy ktoś właśnie płaci za produkt (zamiast tego go wstrzymaj albo spróbuj ponownie za pół godziny) ani gdy opłacone zamówienia czekają na kod z tego produktu.",
          "Po usunięciu produktu jego zamówienia zostają w historii sprzedaży.",
        ],
      },
    ],
  },
  {
    section: "Bot Discord",
    slug: "roles",
    title: "Sprzedaż ról",
    summary: "Jak działa nadawanie ról i które role można sprzedawać.",
    blocks: [
      { type: "p", text: "Lista wyboru roli pokazuje role serwera w takiej postaci, w jakiej bot ostatnio je przesłał. Rola, której bot nie może nadać, jest oznaczona z podaniem powodu i produktu z nią nie da się zapisać. Bot jeszcze raz sprawdza rolę na Discordzie tuż przed każdym nadaniem." },
      { type: "p", text: "Roli nie można sprzedawać, gdy:" },
      {
        type: "list",
        items: [
          "jest to @everyone albo zarządza nią integracja lub inny bot (role boosterów, Twitcha i botów);",
          "ma uprawnienie administracyjne, na serwerze albo na dowolnym kanale: Administrator, Kick Members, Ban Members, Manage Channels, Manage Server, View Audit Log, Manage Messages, Mention @everyone, Mute Members, Deafen Members, Move Members, Manage Nicknames, Manage Roles, Manage Webhooks, Manage Expressions, Create Expressions, Manage Threads, Manage Events, Create Events, Timeout Members, View Monetization Analytics, Priority Speaker, View Server Insights, Set Voice Channel Status, Pin Messages lub Bypass Slowmode;",
          "stoi na równi z najwyższą rolą bota albo wyżej („Rola bota jest niżej niż ta rola”). Przeciągnij rolę quickpay nad nią w Ustawieniach serwera, w sekcji Role;",
          "bot stracił uprawnienie Zarządzanie rolami albo rola została usunięta.",
        ],
      },
      { type: "p", text: "Jeśli widzisz „Lista ról nie jest jeszcze dostępna”, bot nie przesłał jeszcze ról tego serwera. Robi to przy starcie, po dołączeniu do serwera i kilka sekund po każdej zmianie ról albo kanałów. Nadal możesz wpisać ID roli (Tryb dewelopera, kliknij rolę prawym przyciskiem, Kopiuj ID roli), a bot sprawdzi ją przy nadawaniu. Dostawy ról czekają („Waiting for the server's roles to sync”), dopóki bot nie prześle ról." },
      { type: "h", text: "Role czasowe" },
      {
        type: "list",
        items: [
          "Rola wygasa po wybranej liczbie dni od płatności. Kupujący widzi datę końca w wiadomości prywatnej i w `/purchases`.",
          "Ponowny zakup tej samej roli, gdy jest aktywna, dodaje dni do obecnej daty końca.",
          "Gdy rola wygaśnie, bot ją odbiera i wysyła kupującemu wiadomość prywatną, że jego dostęp się skończył. Jeśli Discord odmówi (kolejność ról, brak uprawnienia Zarządzanie rolami), bot próbuje ponownie co godzinę.",
        ],
      },
      { type: "h", text: "Kiedy rola jest odbierana" },
      { type: "p", text: "Zwrot albo spór o płatność wygrany przez kupującego odbiera rolę, a kupujący dostaje o tym wiadomość prywatną. Rola zostaje, jeśli kupujący miał ją już przed zakupem albo jeśli nadal obejmuje ją inny aktywny zakup. Jeśli kupujący opuścił serwer albo rola została usunięta, sprawa jest uznawana za załatwioną." },
      { type: "note", text: "Jeśli bot zostanie usunięty z serwera, nie może tam odbierać ról. Wygasłe role i zwroty na tym serwerze są ponawiane przez 7 dni, a potem porzucane; jeśli dodasz bota z powrotem, usuń te role ręcznie." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "unique-codes",
    title: "Unikalne kody",
    summary: "Klucze licencyjne, karty podarunkowe i kody jednorazowe.",
    blocks: [
      { type: "p", text: "Włącz „Unikalny kod” w produkcie i zapisz. Menedżer kodów („Kody: <produkt>”) otworzy się od razu; później użyj „Zarządzaj kodami” przy produkcie." },
      {
        type: "list",
        items: [
          "Wklej kody w „Dodaj kody”, po jednym w linii, albo wczytaj plik .txt lub .csv mniejszy niż 1 MB.",
          "Do 1000 kodów naraz, każdy do 500 znaków. Powtórzone kody i kody, które już są w puli, są pomijane, a okno pokazuje, ile ich było.",
          "Stan pokazuje DOSTĘPNE, ZAJĘTE (w otwartych płatnościach) i SPRZEDANE. Wyszukiwanie obejmuje niesprzedane kody.",
          "Kod można usunąć, chyba że właśnie trwa płatność kupującego z tym kodem.",
        ],
      },
      { type: "p", text: "Gdy kupujący wybierze produkt, jeden kod zostaje zarezerwowany dla jego płatności, więc dwóch kupujących nigdy nie dostanie tego samego kodu. Produkt z unikalnymi kodami bez dostępnego kodu jest w `/buy` oznaczony jako wyprzedany. Link do płatności za taki produkt jest ważny 31 minut, a kupujący może mieć najwyżej 3 nieopłacone płatności z zarezerwowanymi kodami na serwer." },
      { type: "p", text: "Kod jest wysyłany w wiadomości prywatnej po płatności i zawsze widać go w `/purchases`, pod spoilerem. Jeśli płatność przyjdzie, gdy pula jest pusta, zamówienie ma status „Czeka na kody” i zostanie dostarczone automatycznie, gdy tylko dodasz kody." },
      { type: "note", text: "Dostarczonego kodu nie można odebrać. Zwrot albo przegrany spór odbiera rolę, ale kod zostaje u kupującego, więc jeśli to ważne, dezaktywuj go po swojej stronie." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "role-subscriptions",
    title: "Subskrypcje ról",
    summary: "Miesięczne lub roczne członkostwa: rola zostaje, dopóki członek płaci.",
    blocks: [
      { type: "p", text: "Subskrypcja sprzedaje rolę za cenę miesięczną, opcjonalnie także za cenę roczną. Członkowie subskrybują przez `/buy` i płacą w Stripe Checkout, a Stripe co okres pobiera od nich kolejną płatność na Twoje własne konto Stripe. Bot nadaje rolę po pierwszej udanej płatności, zostawia ją, dopóki członek płaci, i odbiera, gdy subskrypcja się kończy." },
      { type: "p", text: "Otwórz zakładkę „Subskrypcje” na stronie serwera i kliknij „Nowa subskrypcja” (albo „Utwórz subskrypcję”). Krótka konfiguracja krok po kroku pyta o rolę, potem o nazwę i ceny, pokazuje mniej więcej, jak subskrypcja będzie wyglądać w `/buy`, a na koniec daje ogłoszenie do wklejenia na Twoim serwerze. „Opis” i „W sprzedaży” zmienisz później przyciskiem „Edytuj”." },
      {
        type: "table",
        head: ["Pole", "Zasady", "Uwagi"],
        rows: [
          ["Nazwa", "Wymagana, do 80 znaków.", "Widoczna w `/buy`, w Stripe Checkout i na każdej fakturze."],
          ["Opis", "Opcjonalny, do 300 znaków.", "Krótka linijka pod nazwą w `/buy`."],
          ["Cena za miesiąc", "Co najmniej 2,00 (200 dla JPY), najwyżej 100000.", "Pobierana co miesiąc."],
          ["Cena roczna", "Opcjonalna, te same limity.", "Gdy jest włączona, `/buy` pokazuje subskrypcję dwa razy: miesięczną i roczną."],
          ["Waluta", "Jedna z 13 walut.", "Nowe subskrypcje dostają walutę ustawioną jako „Domyślna waluta” serwera."],
          ["Rola dla subskrybentów", "Wymagana. Rola z listy ról serwera.", "Te same zasady co w artykule „Sprzedaż ról”. Nowa rola dotyczy nowych subskrybentów."],
          ["Okres karencji w dniach", "Od 0 do 30, domyślnie 3.", "Jak długo członek zachowuje rolę po nieudanym odnowieniu, gdy Stripe ponawia obciążenie karty."],
          ["W sprzedaży", "Domyślnie włączone.", "Wyłączenie zatrzymuje nowe subskrypcje. Obecne subskrypcje dalej się odnawiają."],
        ],
      },
      { type: "h", text: "Kiedy rola jest nadawana i odbierana" },
      {
        type: "table",
        head: ["Co się dzieje", "Rola"],
        rows: [
          ["Pierwsza płatność przechodzi", "Nadana. Członek dostaje wiadomość prywatną z przyciskami „Potwierdzenie” i „Zarządzaj subskrypcją”, a gdy włączona jest opcja „Faktury dla kupujących”, także „Faktura (PDF)”."],
          ["Odnowienie zostaje opłacone", "Zostaje. Bez nowej wiadomości."],
          ["Odnowienie się nie udaje", "Zostaje na okres karencji, gdy Stripe ponawia płatność, potem jest odbierana. Gdy członek zapłaci, rola wraca razem z wiadomością prywatną."],
          ["Subskrypcja zostaje anulowana z końcem okresu (przez członka albo przez Ciebie)", "Zostaje do końca okresu, potem jest odbierana."],
          ["Anulujesz od razu albo Stripe po ponowieniach kończy subskrypcję lub oznacza ją jako nieopłaconą", "Odbierana od razu."],
          ["Ostatnia płatność zostaje zwrócona albo spór o nią zostaje przegrany", "Odbierana, tak jak przy zwrocie jednorazowego zakupu. Zwrot wcześniejszej płatności niczego nie zmienia."],
        ],
      },
      { type: "p", text: "Gdy bot odbiera rolę, wysyła członkowi wiadomość prywatną z powodem. Roli, którą członek miał przed subskrypcją albo którą nadal obejmuje inny zakup w quickpay, bot nigdy nie odbiera." },
      { type: "h", text: "Subskrybenci i MRR" },
      {
        type: "list",
        items: [
          "MRR to miesięczna wartość wszystkich subskrypcji, które nadal są rozliczane (aktywnych, kończących się z końcem okresu albo z ponawianą płatnością), z cenami rocznymi podzielonymi przez 12, osobno dla każdej waluty.",
          "Filtruj subskrybentów według statusów „Aktywna”, „Kończy się”, „Problemy z płatnością” lub „Zakończona” i szukaj po subskrypcji, e-mailu lub ID Discord. Przy subskrybencie widać datę następnego odnowienia lub zakończenia, sumę dotychczasowych płatności i jego identyfikatory.",
          "Konto wypłat może wybrać „Nie odnawiaj” (a „Wznów odnawianie” to cofa), „Anuluj teraz” albo „Zwróć i anuluj”, które zwraca ostatnią płatność razem z prowizją platformy i kończy subskrypcję jeszcze dziś.",
          "Każda płatność jest też sprzedażą w zakładce „Zamówienia” i na stronie „Sprzedaż”, z tymi samymi zwrotami, sporami, potwierdzeniami i eksportem CSV co sprzedaż jednorazowa.",
        ],
      },
      { type: "h", text: "Ceny, prowizje i faktury" },
      {
        type: "list",
        items: [
          "Nowa cena dotyczy nowych subskrybentów. Obecni subskrybenci zachowują cenę, z którą dołączyli. Zapisanie nowej ceny, waluty, nazwy lub roli albo wstrzymanie sprzedaży zamyka otwarte jeszcze linki do płatności za tę subskrypcję.",
          "Od każdej płatności pobierana jest prowizja platformy według planu, który masz w chwili obciążenia, łącznie z indywidualnie ustaloną prowizją, więc zmiana planu obejmuje obecnych subskrybentów od ich następnego odnowienia.",
          "Stripe wystawia fakturę do każdej płatności za subskrypcję. Kupujący dostają przycisk „Faktura (PDF)”, a płatność prosi o adres rozliczeniowy i numer VAT tylko wtedy, gdy włączona jest opcja „Faktury dla kupujących”. Do zwrotów jak zwykle powstają faktury korygujące.",
          "Kody rabatowe nie działają w subskrypcjach.",
          "„Usuń” nie zadziała, dopóki członkowie płacą za subskrypcję. Zamiast tego ją wstrzymaj.",
          "Subskrypcje zostają na koncie Stripe, na którym się zaczęły, nawet gdy wypłaty przejdą na kogoś innego. Przed przekazaniem karta wypłat pokazuje ich listę i prosi o potwierdzenie (zobacz „Wypłaty serwera”).",
        ],
      },
      { type: "h", text: "Co mogą zrobić członkowie" },
      { type: "p", text: "`/subscriptions` pokazuje subskrypcje członka na tym serwerze. Przycisk „Zarządzaj subskrypcją”, dostępny tam i w wiadomości prywatnej po zakupie, otwiera portal klienta Stripe na Twoim koncie. Członek zmieni w nim kartę, przejrzy i pobierze faktury oraz anuluje subskrypcję z końcem okresu. Członek może mieć naraz tylko jedną subskrypcję danego produktu." },
      { type: "note", text: "W panelu Stripe, w Settings, Billing, ustawisz, ile razy Stripe ponawia nieudane odnowienie i czy subskrypcja zostaje potem anulowana, czy oznaczona jako nieopłacona; w obu przypadkach rola zostaje odebrana. Tam też włączysz e-maile o zbliżających się odnowieniach i nieudanych płatnościach." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "discount-codes",
    title: "Kody rabatowe",
    summary: "Kody procentowe, które kupujący wpisują w /buy.",
    blocks: [
      { type: "p", text: "Otwórz „Rabaty” i kliknij „Nowy kod”. Konfiguracja krok po kroku pyta o:" },
      {
        type: "table",
        head: ["Pole", "Zasady"],
        rows: [
          ["Kod", "Od 2 do 32 znaków: litery, cyfry, `-` lub `_`. Zapisywany wielkimi literami, unikalny w obrębie serwera. „Nowy losowy kod” tworzy losowy kod."],
          ["Rabat procentowy", "Liczba całkowita od 1 do 100."],
          ["Limit użyć", "Puste pole oznacza brak limitu. Przy edycji limit nie może spaść poniżej dotychczasowej liczby użyć."],
        ],
      },
      { type: "p", text: "Kupujący wpisują kod w opcji `code`: `/buy code:SUMMER20`. Wielkość liter nie ma znaczenia. Kod dotyczy produktu, który kupujący wybierze z tego menu, a panel sklepu potwierdza, że rabat zostanie naliczony. O błędnym lub wykorzystanym kodzie kupujący dowie się przy wyborze produktu." },
      {
        type: "list",
        items: [
          "Użycie jest rezerwowane od razu po utworzeniu linku do płatności, więc dwóch kupujących nigdy nie zajmie ostatniego użycia. Jeśli link wygaśnie bez zapłaty albo odroczona płatność się nie powiedzie, użycie wraca do puli. Kupujący, który tylko zamknie płatność, zajmuje użycie do wygaśnięcia linku (24 godziny albo 31 minut dla produktów z unikalnymi kodami lub limitem na kupującego). Ponowne `/buy` z tym samym kodem i produktem używa otwartego linku, zamiast rezerwować drugie użycie.",
          "Cena po rabacie nigdy nie spada poniżej 2,00 (200 JPY), więc kod na 100% i tak pobiera to minimum.",
          "Wyłącz kod, aby go zatrzymać bez utraty statystyk. „Wykorzystany” pojawia się, gdy kod osiągnie limit użyć.",
          "Te kody działają tylko na Discordzie. Na stronach i stronach produktów działają osobne kody z większą liczbą opcji: zobacz „Kody rabatowe na stronie”.",
        ],
      },
    ],
  },
  {
    section: "Bot Discord",
    slug: "orders",
    title: "Zamówienia i dostarczanie",
    summary: "Statusy zamówień, ponowienia i ponowne wysyłanie.",
    blocks: [
      { type: "p", text: "Płatności są zapisywane na podstawie danych ze Stripe, nigdy z przeglądarki kupującego, więc zamknięcie karty przeglądarki nie zgubi zamówienia. Bot co 15 sekund sprawdza opłacone zamówienia i je dostarcza: najpierw nadaje rolę, potem wysyła wiadomość prywatną z Twoim tekstem i kodem. Wiadomość prywatna i prywatny komunikat „Płatność zakończona” mają też przycisk „Potwierdzenie”, który otwiera potwierdzenie płatności wystawione przez Stripe na Twoim koncie, a gdy włączona jest opcja „Faktury dla kupujących”, także przycisk „Faktura (PDF)”. Widzi je tylko kupujący." },
      {
        type: "table",
        head: ["Status", "Znaczenie", "Co zrobić"],
        rows: [
          ["Dostarczanie", "Opłacone, bot właśnie je dostarcza.", "Nic."],
          ["Dostarczone", "Rola nadana i wiadomość wysłana (albo kupujący ma zamknięte wiadomości prywatne).", "„Wyślij ponownie” jeszcze raz wysyła kod i wiadomość, a także rolę, jeśli nie wygasła."],
          ["Ponawianie", "Ostatnia próba się nie udała, na przykład dlatego, że rola jest wyżej niż rola bota. Bot próbuje ponownie po 1 minucie, a potem za każdym razem czeka dwa razy dłużej, maksymalnie 15 minut.", "Usuń przyczynę podaną w polu OSTATNI BŁĄD DOSTARCZENIA."],
          ["Nie dostarczono", "40 prób się nie udało (około 9 godzin) i bot przestał próbować.", "Usuń przyczynę, a potem kliknij „Ponów dostarczenie”."],
          ["Czeka na kody", "Opłacone, gdy produkt nie miał kodów.", "Dodaj kody; zamówienie zostanie dostarczone automatycznie."],
          ["Ponad limit kupującego", "Kupujący osiągnął już limit dla tego produktu.", "Zwróć płatność albo kliknij „Wyślij mimo to”."],
          ["Brak kupującego na Discordzie", "Płatność nie ma przypisanego konta Discord, więc nie ma czego dostarczyć.", "Nic."],
          ["W sporze", "Kupujący otworzył spór. Wszystko, czego jeszcze nie dostarczono, jest wstrzymane.", "Odpowiedz w panelu Stripe."],
          ["Spór przegrany", "Płatność została cofnięta.", "Nic; rola zostaje odebrana."],
          ["Zwrócone", "Pieniądze wróciły do kupującego.", "Nic."],
        ],
      },
      { type: "p", text: "Kliknij zamówienie, aby zobaczyć szczegóły: historię oraz pola KUPUJĄCY, E-MAIL (tylko dla konta, które otrzymało płatność), ID DISCORD, ID ZAMÓWIENIA, KOD, ROLA i OSTATNI BŁĄD DOSTARCZENIA. „Wymaga uwagi” filtruje zamówienia, które czekają na Ciebie. Zakładka pokazuje 100 ostatnich zamówień; wszystkie są na stronie „Sprzedaż”." },
      {
        type: "list",
        items: [
          "Zamknięte wiadomości prywatne nie blokują dostarczenia. Zamówienie i tak liczy się jako dostarczone, a kupujący zobaczy wszystko przez `/purchases`.",
          "Kupujący, który opuścił serwer, nie może dostać roli, więc zamówienie jest ponawiane jak przy każdym innym błędzie.",
          "Ponowne wysłanie zamówienia jest ograniczone do 3 razy w ciągu 10 minut i 6 razy dziennie na zamówienie.",
        ],
      },
    ],
  },
  {
    section: "Bot Discord",
    slug: "bot-commands",
    title: "Polecenia bota",
    summary: "Co mogą uruchamiać członkowie i co widzą.",
    blocks: [
      {
        type: "table",
        head: ["Polecenie", "Gdzie", "Co robi"],
        rows: [
          ["`/buy [code]`", "Na serwerze", "Prywatny panel sklepu: produkty w sprzedaży z ceną, opisem, stanem („zostało N”) i czasem dostępu. Wyprzedane produkty są przekreślone. Wybór produktu zwraca link „Zapłać teraz”. `code` to opcjonalny kod rabatowy."],
          ["`/purchases`", "Na serwerze", "Prywatna lista 15 ostatnich zakupów członka na tym serwerze: status, data wygaśnięcia roli, kody (ukryte pod spoilerem) i wiadomość od sprzedawcy."],
          ["`/subscriptions`", "Na serwerze", "Prywatna lista subskrypcji członka na tym serwerze ze statusem i datą następnej płatności lub zakończenia. Przy każdej jest przycisk „Zarządzaj subskrypcją”, który na kilka minut otwiera portal klienta Stripe sprzedawcy."],
          ["`/help`", "Na serwerze lub w wiadomości prywatnej z botem", "Wyjaśnia, jak działa quickpay, i wymienia polecenia. Na serwerze odpowiedź widzą wszyscy na kanale."],
          ["`/dashboard`", "Na serwerze lub w wiadomości prywatnej z botem", "Prywatny link do panelu quickpay."],
        ],
      },
      { type: "h", text: "Co widzi kupujący" },
      {
        type: "steps",
        items: [
          "`/buy` pokazuje sklep. Jeśli serwer nie może jeszcze sprzedawać, bot zamiast tego podaje powód (brak konta wypłat, Stripe niepołączony albo nieskonfigurowany do końca).",
          "Po wyborze produktu pojawia się „Prawie gotowe” z przyciskiem „Zapłać teraz” i informacją dla kupującego. Link otwiera Stripe Checkout w języku serwera.",
          "Po zapłacie kupujący trafia na stronę „Płatność otrzymana”. W ciągu około 15 sekund dostaje rolę i wiadomość prywatną, a prywatny komunikat zmienia się na „Płatność zakończona”.",
          "Jeśli kupujący zamknie płatność, komunikat zmienia się na „Płatność anulowana”, a ten sam link można opłacić aż do jego wygaśnięcia: po 24 godzinach albo po 31 minutach dla produktów z unikalnymi kodami lub limitem na kupującego. Ponowne `/buy` dla tego samego produktu używa otwartego linku.",
        ],
      },
      { type: "note", text: "Opisy poleceń są w języku, którego dany członek używa w Discordzie. Wszystko, co pisze bot, jest w języku serwera ustawionym w zakładce „Ustawienia”. Członek może rozpocząć najwyżej 5 płatności na minutę na jednym serwerze." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "bot-design",
    title: "Wygląd bota",
    summary: "Kolory, styl, obrazy i teksty wiadomości bota.",
    blocks: [
      { type: "p", text: "Zakładka „Wygląd bota” zmienia wygląd paneli bota na tym serwerze. Podgląd tworzy ten sam kod, którego używa bot; panel wybierzesz w polu „Wiadomość do podglądu” (Sklep, Płatność, Opłacone, Dostawa (DM), Zakupy, Ostrzeżenie, Błąd, Wygasło)." },
      {
        type: "table",
        head: ["Grupa", "Opcje"],
        rows: [
          ["Gotowe motywy", "Quickpay, Minimal, Arcade, Royal, Business. Motyw zmienia kolory, nagłówki, separatory i teksty."],
          ["Kolory", "Kolorowy pasek przy każdym panelu, tylko HEX: Główny, Panel sklepu, Panel płatności, Panel zakupów, Sukces i dostarczenie, Błędy, Ostrzeżenia, Informacje i pomoc."],
          ["Styl", "„Nagłówki” (duże, średnie, małe), „Między sekcjami” (linie albo tylko odstęp), „Znacznik czasu na każdym panelu” (w strefie czasowej każdego kupującego) i „Emoji na przycisku płatności” (jedno standardowe emoji; Discord zawsze pokazuje przyciski z linkiem na szaro)."],
          ["Obrazy", "„Miniatura (sklep, płatność, dostawa)” i „Baner nad sklepem” jako linki https do 512 znaków."],
          ["Teksty", "23 teksty w pięciu grupach: Sklep (/buy), Płatność, Po płatności, Zakupy i błędy, Każdy panel. Każdy ma własny limit, od 80 do 400 znaków. Używaj `{product}` i `{code}` tam, gdzie tekst je obsługuje. Pusty tekst oznacza tekst domyślny, przetłumaczony na język serwera."],
          ["Twoje warianty", "Zapisz do 6 nazwanych wyglądów i zastosuj je później."],
        ],
      },
      { type: "p", text: "„Zapisz szkic” zachowuje Twoją pracę bez zmiany bota. „Opublikuj” wprowadza zmiany w życie: `/buy` używa ich od razu, pozostałe wiadomości w ciągu minuty. Cofnij i ponów (Ctrl+Z, Ctrl+Shift+Z), przywracanie każdego pola i „Przywróć wszystko” są na pasku narzędzi." },
      { type: "note", text: "Dane produktów, ceny, informacja dla kupującego, działanie przycisków i uprawnienia zawsze pochodzą z quickpay i nie da się ich tu zmienić. Teksty, które napiszesz, są wysyłane dokładnie tak, jak je napiszesz, niezależnie od języka serwera." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "server-settings",
    title: "Ustawienia serwera",
    summary: "Język, waluta i powiadomienia o sprzedaży.",
    blocks: [
      { type: "h", text: "Język i waluta" },
      { type: "p", text: "„Język” ustala, w jakim języku kupujący czytają panele bota, wiadomości prywatne, `/purchases`, błędy, `/help`, strony płatności i Stripe Checkout. „Domyślna waluta” to waluta, którą dostają nowe produkty; każdy produkt może nadal mieć własną. Kliknij „Zapisz”. Bot uwzględni zmianę w ciągu minuty." },
      { type: "h", text: "Powiadomienia" },
      { type: "p", text: "Powiadomienia o sprzedaży wysyłają wiadomość na kanał Discord, gdy coś dzieje się w sklepie tego serwera. Przełącznik na karcie POWIADOMIENIA je włącza i wyłącza. W Discordzie otwórz Ustawienia serwera, Integracje, Webhooki, Nowy webhook, wybierz kanał i skopiuj adres webhooka. Wklej go w polu „Adres webhooka Discord”, wybierz zdarzenia w sekcji POWIADAMIAJ MNIE O i kliknij „Zapisz powiadomienia”. „Wyślij test” wysyła wiadomość testową na zapisany adres." },
      {
        type: "table",
        head: ["Zdarzenie", "Domyślnie", "Kiedy jest wysyłane"],
        rows: [
          ["Nowa sprzedaż", "Włączone", "Płatność przeszła."],
          ["Nieudana płatność", "Wyłączone", "Odroczona metoda płatności (na przykład polecenie zapłaty) nie powiodła się już po złożeniu zamówienia albo opłaconego zamówienia nie dało się dostarczyć, bo produktowi zabrakło kodów lub kupujący przekroczył limit. Karty odrzucone w trakcie płatności nie są zgłaszane."],
          ["Rozpoczęta płatność", "Wyłączone", "Członek otworzył płatność. Powiadomienie zawiera kod rabatowy, jeśli go użyto."],
          ["Wykonany zwrot", "Wyłączone", "Płatność została zwrócona w całości, z quickpay albo ze Stripe."],
          ["Spory", "Włączone", "Kupujący zakwestionował płatność albo spór został zamknięty."],
        ],
      },
      { type: "p", text: "Zmiany wypłat (nowe konto wypłat, przekazanie) są zawsze publikowane, gdy powiadomienia o sprzedaży są włączone." },
      { type: "note", text: "Akceptowane są tylko adresy webhooków Discord: `https://discord.com/api/webhooks/...`, ten sam adres skopiowany z Discord Canary lub PTB (`canary.discord.com`, `ptb.discord.com`) albo stary adres `discordapp.com`. Są zapisywane jako `discord.com`. Parametr `thread_id` dla wątku na forum zostaje zachowany." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "server-payouts",
    title: "Wypłaty serwera",
    summary: "Wybierz, przenieś i przekaż, kto otrzymuje pieniądze.",
    blocks: [
      { type: "p", text: "Każdy serwer ma jedno konto wypłat: konto quickpay, którego Stripe otrzymuje płatności z `/buy`. Znajdziesz je w zakładce „Ustawienia”, w sekcji „Wypłaty”. Zarządzający serwerem nigdy nie mogą go przenieść." },
      {
        type: "list",
        items: [
          "Właściciel serwera Discord łączy własne konto przyciskiem „Odbieraj płatności tutaj” albo „Przenieś wypłaty do mnie”, gdy płatności otrzymuje inne konto. Jego Stripe musi mieć status „Połączono”.",
          "Konto wypłat może przekazać wypłaty przyciskiem „Przekaż”, podając „ID użytkownika Discord tej osoby” (Tryb dewelopera, kliknij osobę prawym przyciskiem, Kopiuj ID użytkownika). Ta osoba potrzebuje uprawnienia Zarządzanie serwerem na tym serwerze Discord i konta Stripe ze statusem „Połączono”, a przekazanie przyjmuje lub odrzuca na stronie serwera. Nic się nie zmienia, dopóki go nie przyjmie. Propozycja wygasa po 7 dniach i można ją wycofać przyciskiem „Anuluj przekazanie”.",
          "Po przeniesieniu wypłat nowa sprzedaż trafia na nowe konto, a otwarte płatności starego konta zostają zamknięte. Zamówienia już opłacone zostają przy koncie, które je otrzymało, i tylko ono może je zwrócić.",
          "Subskrypcji ról nie da się przenieść: Stripe trzyma je na koncie, na którym się zaczęły, więc dalej się odnawiają i wpływają na to konto, a tylko ono może je anulować lub zwrócić. Dopóki któraś jest rozliczana, karta wypłat pokazuje ich listę, a przekazanie, przyjęcie lub przeniesienie wypłat najpierw prosi o potwierdzenie, że to rozumiesz. Jeśli mają się zakończyć, anuluj je wcześniej w zakładce „Subskrypcje”.",
          "Stare i nowe konto wypłat dostają wiadomość prywatną od bota, a na kanał powiadomień o sprzedaży trafia informacja o zmianie.",
          "„Ostatnie zmiany” pokazuje 20 ostatnich zmian. Widzą je tylko konto wypłat i właściciel serwera Discord.",
        ],
      },
      { type: "note", text: "Jeśli konto wypłat zostanie usunięte, jego wypłaty są zwalniane, a `/buy` jest zablokowane, dopóki właściciel serwera Discord znów nie połączy konta." },
    ],
  },
  {
    section: "Bot Discord",
    slug: "bot-troubleshooting",
    title: "Rozwiązywanie problemów z botem",
    summary: "Częste problemy i ich rozwiązania.",
    blocks: [
      {
        type: "table",
        head: ["Problem", "Rozwiązanie"],
        rows: [
          ["Nie widać poleceń z ukośnikiem", "Po dodaniu bota Discord może potrzebować kilku minut. Sprawdź, czy członkowie mogą używać poleceń aplikacji na tym kanale (Ustawienia serwera, Integracje, quickpay)."],
          ["`/buy` mówi, że sklep nie jest jeszcze otwarty", "Serwer nie ma konta wypłat albo jego Stripe nie jest połączony lub skonfigurowany do końca. Plakietka na stronie serwera pokazuje, który to przypadek."],
          ["`/buy` mówi, że nic nie jest w sprzedaży", "Żaden produkt nie jest „W sprzedaży”."],
          ["Produkt jest oznaczony jako wyprzedany", "Używa unikalnych kodów i nie ma żadnego dostępnego. Dodaj kody."],
          ["Zamówienia stoją w stanie „Ponawianie”", "Przeczytaj OSTATNI BŁĄD DOSTARCZENIA. Zwykle rola quickpay jest niżej niż sprzedawana rola: przeciągnij ją wyżej. W innym przypadku bot stracił uprawnienie Zarządzanie rolami albo kupujący opuścił serwer."],
          ["„Lista ról nie jest jeszcze dostępna”", "Bot jest offline albo jeszcze nie zsynchronizował tego serwera. Synchronizuje się przy starcie, po dołączeniu do serwera i po zmianach ról."],
          ["Kupujący nie dostał wiadomości prywatnej", "Ma zablokowane wiadomości prywatne od członków serwera. Dostarczenie i tak się zakończyło; kupujący może użyć `/purchases`."],
          ["„To nie jest adres webhooka Discord”", "Skopiuj adres przez Ustawienia serwera, Integracje, Webhooki, Kopiuj URL webhooka. Działają tylko adresy `/api/webhooks/` samego Discorda."],
        ],
      },
      { type: "note", text: "Jeśli nic nie odpowiada, strona statusu https://status.kotelek.dev pokazuje, czy quickpay i jego API działają." },
    ],
  },
  {
    section: "Strony",
    slug: "add-website",
    title: "Dodaj stronę",
    summary: "Zarejestruj stronę, na której sprzedajesz.",
    blocks: [
      { type: "p", text: "Otwórz „Strony” i kliknij „Dodaj stronę” („Dodaj pierwszą stronę”, gdy lista jest pusta). Wybierz „Na mojej stronie” albo „Nie mam jeszcze strony”, jeśli chcesz sprzedawać tylko przez strony produktów (zobacz „Strony produktów”). Konfiguracja ma trzy kroki. W kroku „Adres” wpisz w polu „Adres strony” adres, z którego sprzedajesz, razem z protokołem i portem, jeśli go używasz, na przykład `https://shop.example.com` albo `http://localhost:3000`. Opcjonalnie wpisz też nazwę w polu „Nazwa” (do 60 znaków). W kroku „Pierwszy przycisk” możesz utworzyć pierwszy przycisk płatności albo kliknąć „Na razie pomiń”. W kroku „Podsumowanie” zapiszesz stronę przyciskiem „Dodaj stronę”. Potem „Pobierz kod” otwiera panel strony." },
      {
        type: "list",
        items: [
          "Zapisywany jest tylko początek adresu: protokół, host i port. Ścieżka jest pomijana, a gdy brakuje protokołu, przyjmowany jest https.",
          "`www.example.com` i `example.com` to dwa różne adresy. Zarejestruj ten, pod którym naprawdę wczytuje się Twoja strona.",
          "Stronę może zarejestrować tylko jedno konto quickpay.",
          "Po płatności kupujący wracają na stronę, na której kupili, i zawsze tylko pod ten adres. Dzięki temu link do płatności nie może ich odesłać nigdzie indziej.",
        ],
      },
      { type: "p", text: "Panel strony pokazuje PRZYCHÓD i SPRZEDAŻ z ostatnich 30 dni, ZAROBIONE OGÓŁEM, „Wygląd okna płatności” i trzy zakładki. „Przyciski” zawiera przyciski płatności. „Ustawienia” mają sekcje OGÓLNE („Nazwa”, „Adres strony” i „Zapasowa strona powrotu”), PŁATNOŚCI (status Stripe, Twoja prowizja i waluty Twoich przycisków), JĘZYK PŁATNOŚCI i STREFA ZAGROŻENIA. „Webhook” ma sekcję WEBHOOK PŁATNOŚCI. Nowy adres strony działa od razu po kliknięciu „Zapisz zmiany”." },
      { type: "p", text: "Pod tą nazwą strona widnieje w panelu: w przeglądzie i w sekcji „Sprzedaż”. Jest opcjonalna i ma do 60 znaków. Bez niej strona jest pokazywana pod swoim adresem. Kupujący nigdy jej nie widzą." },
      { type: "p", text: "Kod do umieszczenia odsyła kupujących na stronę, na której kupili. „Zapasowa strona powrotu” jest używana, gdy płatność przychodzi bez adresu powrotu, na przykład gdy rozpoczyna ją Twój serwer przez API. Musi to być pełny URL pod adresem strony. Każdy przycisk może mieć własną stronę zapasową, która ma pierwszeństwo przed ustawieniem strony." },
      { type: "h", text: "Usuwanie strony" },
      { type: "p", text: "W zakładce „Ustawienia” panelu strony, w sekcji STREFA ZAGROŻENIA, kliknij „Usuń stronę” i potwierdź. quickpay najpierw zamyka płatności wciąż otwarte na stronie, a potem usuwa stronę razem z przyciskami, wyglądem okna płatności i webhookiem. Jej sprzedaż zostaje w Twojej historii." },
      {
        type: "list",
        items: [
          "Jeśli ktoś akurat płaci na stronie, usunięcie zostanie odrzucone („Ktoś właśnie płaci na tej stronie.”). Spróbuj ponownie za kilka minut.",
          "Płatność, która zakończy się w trakcie usuwania strony, i tak zostanie zapisana w sekcji „Sprzedaż”, ale bez webhooka.",
          "Każdy umieszczony przycisk przestaje działać. Ponowna rejestracja tego samego adresu daje nowe id, więc kody trzeba wkleić od nowa.",
        ],
      },
    ],
  },
  {
    section: "Strony",
    slug: "checkout-buttons",
    title: "Przyciski płatności",
    summary: "Utwórz przycisk i umieść go na stronie.",
    blocks: [
      { type: "p", text: "Każdy przycisk to jedna rzecz, którą sprzedajesz. W zakładce „Przyciski” panelu strony wypełnij pola „Produkt” („Co sprzedajesz?”, do 120 znaków), „Cena” i „Waluta” (na start jest w niej waluta, której Twoje przyciski używają najczęściej), a potem kliknij „Dodaj przycisk”. Cena podlega tym samym zasadom co produkty na Discordzie: co najmniej 2,00 (200 dla JPY), najwyżej 100000, dla JPY tylko liczby całkowite, a jako separator dziesiętny działa też przecinek." },
      { type: "p", text: "Kliknij „Umieść”, potem „Kopiuj” i wklej kod w to miejsce strony, w którym ma się pojawić przycisk:" },
      { type: "note", text: "Wolisz wersję z przewodnikiem? „Dodaj przycisk płatności” w sekcji „Strony” (albo „Osadzanie krok po kroku” w panelu strony) przeprowadzi Cię przez wybór strony, przycisk i kod, ze wskazówkami dla WordPress, Wix, Squarespace i Webflow oraz podglądem prawdziwego przycisku na żywo." },
      { type: "code", text: "<quickpay-checkout-button\n  website-id=\"web_...\"\n  checkout-button-id=\"btn_...\"\n></quickpay-checkout-button>\n<script src=\"https://quickpay.kotelek.dev/quickpay.v1.js\"></script>" },
      {
        type: "list",
        items: [
          "Wczytaj skrypt raz na stronie, po przyciskach. Jeden skrypt obsługuje dowolną liczbę przycisków.",
          "Przycisk ma napis „Kup <nazwa> - <cena> <waluta>” w języku płatności strony. Dodaj atrybut `label`, aby wpisać własny tekst, na przykład `label=\"Get VIP\"`.",
          "Kliknięcie otwiera osadzoną płatność Stripe w wyskakującym oknie. Układ Twojej strony nie musi się w ogóle zmieniać.",
          "Po zapłacie kupujący wraca na tę samą stronę z `?quickpay=paid&quickpay_session=cs_...`, a skrypt usuwa te parametry z paska adresu. Metody płatności, które otwierają stronę banku albo portfela, odsyłają kupującego z powrotem także wtedy, gdy tam anuluje. Dlatego skrypt sprawdza płatność i jeśli nic nie zostało zapłacone, pokazuje „Płatność anulowana” z przyciskiem „Spróbuj ponownie”. Realizuj zamówienia na podstawie webhooka, nie tych parametrów.",
          "Przycisk jest niedostępny (wyszarzony, z napisem „Ten sklep nie może teraz przyjmować płatności” pod spodem), dopóki Stripe nie zacznie przyjmować płatności na Twoje konto. Informuje o tym też panel strony, z linkiem do dokończenia konfiguracji.",
          "Przycisk i okno płatności rysują się we własnym shadow DOM, więc CSS Twojej strony nie może ich zepsuć. Aby zmienić przycisk z własnego arkusza stylów, użyj selektora `quickpay-checkout-button::part(button)`, a do odstępów i wyrównania samego `quickpay-checkout-button`.",
          "Kliknij „Umieść” przy przycisku, aby zobaczyć podgląd prawdziwego skryptu na żywo, na jasnej albo ciemnej przykładowej stronie, na komputerze i na telefonie. Kliknięcie podglądu otwiera prawdziwe okno płatności w trybie testowym, więc nie da się nic zapłacić.",
          "Skrypt aktywuje przyciski, które są na stronie w chwili jego wczytania. Przycisk dodany później, na przykład po zmianie trasy w aplikacji jednostronicowej, nie zostanie wykryty. Wczytaj skrypt dopiero po dodaniu przycisku.",
          "Konsola przeglądarki pokazuje ostrzeżenia `quickpay`, na przykład przy błędnym website-id albo checkout-button-id.",
        ],
      },
      { type: "p", text: "„Strona” przy przycisku publikuje go jako stronę produktu z własnym linkiem i kodem QR, zobacz „Strony produktów”." },
      { type: "h", text: "Edycja i usuwanie przycisku" },
      { type: "p", text: "„Edytuj” zmienia nazwę, cenę i walutę według tych samych zasad co wyżej. Kod do umieszczenia się nie zmienia, kupujący zobaczą zmianę po ponownym wczytaniu strony, a płatności otwarte jeszcze w starej cenie zostaną zamknięte. „Usuń” wyłącza przycisk wszędzie, gdzie jest umieszczony, i zamyka jego otwarte płatności. Jego sprzedaż zostaje w Twojej historii." },
    ],
  },
  {
    section: "Strony",
    slug: "website-discounts",
    title: "Kody rabatowe na stronie",
    summary: "Kody procentowe lub na stałą kwotę dla przycisków i stron produktów.",
    blocks: [
      { type: "p", text: "Otwórz zakładkę „Rabaty” w panelu strony i kliknij „Nowy kod”. Kody strony działają na jej umieszczonych przyciskach i na jej stronach produktów. Serwery Discord mają własne kody, zobacz „Kody rabatowe”." },
      {
        type: "table",
        head: ["Pole", "Zasady"],
        rows: [
          ["Kod", "Od 2 do 32 znaków: litery, cyfry, `-` lub `_`. Zapisywany wielkimi literami, unikalny w obrębie strony. „Nowy losowy kod” tworzy losowy kod. Później nie można zmienić jego nazwy."],
          ["Rabat", "„Procent” (liczba całkowita od 1 do 100) albo „Stała kwota” w jednej walucie, na przykład 5,00 EUR. Stała kwota działa tylko na produkty z ceną w tej walucie."],
          ["Limit użyć", "Puste pole oznacza brak limitu. Przy edycji limit nie może być niższy niż dotychczasowa liczba użyć."],
          ["Ostatni dzień", "Opcjonalnie. Kod działa do końca tego dnia w Twojej strefie czasowej, a potem ma status „Wygasł”."],
          ["Działa na", "„Wszystkie produkty” strony albo „Wybrane produkty” spośród jej przycisków."],
        ],
      },
      { type: "p", text: "Gdy strona ma włączony kod, okno płatności pokazuje „Masz kod?” nad formularzem płatności. Kupujący wpisuje kod i klika „Zastosuj”. Okno pokazuje starą i nową cenę, a formularz Stripe, potwierdzenie i faktura pokazują rabat jako osobną pozycję. Jeśli kod jest błędny, wygasły, wykorzystany albo nie dotyczy produktu, wyjaśnienie pojawia się tuż pod polem i nic nie jest pobierane." },
      {
        type: "list",
        items: [
          "Prowizja quickpay jest liczona od ceny po rabacie, nigdy od pełnej.",
          "Cena po rabacie nigdy nie spada poniżej 2,00 (200 JPY), więc kod na 100% i tak pobiera to minimum. Jeśli produkt kosztuje już minimum, kod zostanie odrzucony.",
          "Przy kodzie z limitem użyć jedno użycie jest rezerwowane, dopóki kupujący ma otwartą płatność (około 30 minut), więc ostatniego użycia nigdy nie da się wykorzystać dwa razy. Jeśli kupujący wyjdzie bez płacenia, użycie wraca, gdy Stripe zamknie płatność. Na liście użycie liczy się dopiero po udanej płatności.",
          "Wyłącz kod, aby go zatrzymać bez utraty statystyk. Edycja kodu nie zmienia płatności, które są już otwarte.",
          "Każda sprzedaż z rabatem zapisuje kod i kwotę rabatu. Znajdziesz je w eksporcie CSV z sekcji „Sprzedaż” (`discount_code`, `discount_amount`), a webhook `payment.completed` zawiera `discount_code`.",
          "Stripe pokazuje rabat jako kupon nazwany tak jak kod. quickpay tworzy te kupony na Twoim koncie Stripe, gdy kod pierwszy raz daje określoną kwotę rabatu, a potem używa ich ponownie. Nie usuwaj ich: usunięcie kuponu w Stripe sprawi tylko, że quickpay utworzy go jeszcze raz.",
        ],
      },
    ],
  },
  {
    section: "Strony",
    slug: "product-pages",
    title: "Strony produktów",
    summary: "Publiczna strona z linkiem i kodem QR, bez własnej strony internetowej.",
    blocks: [
      { type: "p", text: "Każdy przycisk płatności może być też stroną produktu pod adresem `quickpay.kotelek.dev/p/<address>`, z nazwą, opisem, obrazkiem, ceną i tą samą płatnością. W zakładce „Przyciski” panelu strony kliknij „Strona” przy przycisku. Aby zacząć od zera, kliknij „Utwórz stronę produktu” w sekcji „Strony”: konfiguracja krok po kroku wybiera lub tworzy sklep, produkt i adres, pokazuje podgląd i za jednym razem publikuje stronę z linkiem i kodem QR." },
      {
        type: "table",
        head: ["Ustawienie", "Co robi"],
        rows: [
          ["Strona publiczna", "Włączona: każdy, kto ma link, może zobaczyć stronę i kupić. Wyłączona: link prowadzi do strony „nie znaleziono”. Nowe strony są wyłączone."],
          ["Adres", "Od 3 do 48 znaków: małe litery, cyfry i pojedyncze myślniki, unikalny w całym quickpay. Podpowiadamy losowy adres. Zmiana adresu psuje stary link."],
          ["Opis", "Opcjonalny, do 2000 znaków. Pusta linia zaczyna nowy akapit."],
          ["Link do obrazka", "Opcjonalny. Link https do obrazka, który widać na stronie i w podglądach linku."],
        ],
      },
      { type: "p", text: "Gdy klikniesz „Zapisz stronę” przy włączonej stronie, okno pokaże link z przyciskami „Kopiuj” i „Otwórz stronę” oraz kod QR, który możesz pobrać jako PNG na plakaty, nakładki na stream albo opakowania." },
      {
        type: "list",
        items: [
          "Strona produktu używa wyglądu okna płatności Twojej strony: kolorów, czcionki, zaokrąglenia rogów, logo, nazwy sklepu, tekstu pod nazwą i stopki. Zmienisz je w edytorze „Wygląd okna płatności”.",
          "Działa w języku płatności strony, a kupujący płacą w tym samym oknie co na Twojej stronie, z kodami rabatowymi i polecającymi.",
          "Po zapłacie kupujący zostaje na stronie produktu i widzi podziękowanie. Stripe wysyła mu potwierdzenie e-mailem.",
          "Udostępnione linki pokazują podgląd z nazwą, ceną i Twoim obrazkiem, a gdy obrazka nie ma, kartę w Twoich kolorach. Strony produktów nie pojawiają się w wyszukiwarkach.",
          "Przyciski na Twojej stronie działają tak jak dotąd. Zmiana nazwy lub ceny przycisku zmienia też stronę produktu, a usunięcie przycisku wyłącza stronę.",
        ],
      },
      { type: "h", text: "Bez własnej strony" },
      { type: "p", text: "Kliknij „Dodaj stronę” i wybierz „Nie mam jeszcze strony”. Nadaj sklepowi nazwę, dodaj pierwszy produkt i zapisz. Taki sklep ma zakładkę „Produkty” zamiast „Przyciski”, nie ma kodów do umieszczenia ani adresu strony, a każdy produkt sprzedaje się na swojej stronie. Rabaty, wygląd okna płatności, język i webhook płatności działają tak samo jak przy stronie." },
    ],
  },
  {
    section: "Strony",
    slug: "website-language",
    title: "Język strony",
    summary: "Język, który czytają kupujący na Twojej stronie.",
    blocks: [
      { type: "p", text: "Sekcja JĘZYK PŁATNOŚCI w zakładce „Ustawienia” ustawia dla tej strony język przycisku zakupu, okna płatności, informacji dla kupującego i osadzonej płatności Stripe. Wybierz język i kliknij „Zapisz język” („Język płatności: <język>.”)." },
      { type: "p", text: "Atrybut `label` ustawiony na przycisku i teksty wpisane w edytorze „Wygląd okna płatności” zostają bez zmian. Listę języków znajdziesz w artykule „Języki i waluty”." },
    ],
  },
  {
    section: "Strony",
    slug: "popup-design",
    title: "Wygląd okna płatności",
    summary: "Dopasuj okno płatności do swojej strony.",
    blocks: [
      { type: "p", text: "W panelu strony kliknij „Wygląd okna płatności”. Podgląd uruchamia prawdziwy skrypt płatności, w widoku „Komputer” i „Telefon”." },
      {
        type: "table",
        head: ["Grupa", "Opcje"],
        rows: [
          ["Gotowe motywy", "Quickpay Night, Paper, Terminal, Candy, Slate. Motyw zmienia kolory, kształty, czcionkę i układ. Twoje teksty zostają."],
          ["Kolory", "13 kolorów, tylko HEX: Główny, Akcent, Tło okna, Powierzchnie i karty, Tekst główny, Tekst dodatkowy, Przyciski, Obramowania, Po najechaniu, Sukces, Błąd, Ostrzeżenie, Informacje. Edytor sprawdza kontrast tekstu."],
          ["Kształt i odstępy", "„Zaokrąglenie rogów okna” i „Zaokrąglenie rogów przycisków” (od 0 do 28), „Kształt przycisków” (kwadratowe, zaokrąglone, owalne), „Styl przycisków” (pełny, kontur, delikatny), „Pola formularza (Stripe)” (prostokątne, zaokrąglone, owalne), „Cień” (brak, delikatny, mocny), „Obramowanie” (0, 1 lub 2 px), „Odstępy” (zwarte, normalne, luźne), „Szerokość okna” (wąskie, normalne, szerokie) i „Czcionka”."],
          ["Marka", "„Nazwa sklepu” (60 znaków), „Tekst pod nazwą” (120), „Link do logo” (obrazek https, wyświetlany na wysokość najwyżej 28 px) i „Stopka” (160)."],
          ["Układ", "„Nagłówek” (do lewej lub na środku), „Podsumowanie zamówienia” (na górze, na dole lub ukryte), „Na telefonach” (panel od dołu lub na środku)."],
          ["Twoje warianty", "Do 6 zapisanych wyglądów."],
        ],
      },
      { type: "p", text: "„Zapisz szkic” zachowuje Twoją pracę, a kupujący nadal widzą opublikowane okno. „Opublikuj” sprawia, że nowy wygląd działa na Twojej stronie. Tło okna, kolor przycisków, kształt pól i czcionka trafiają też do formularza Stripe." },
      { type: "note", text: "Kwoty, waluty, odbiorcy ani informacji dla kupującego nie można zmienić ani ukryć." },
    ],
  },
  {
    section: "Strony",
    slug: "checkout-identity",
    title: "Nazwa i logo w płatności",
    summary: "Nadaj jednej stronie własną nazwę, logo i notkę w Stripe Checkout.",
    blocks: [
      { type: "p", text: "Stripe Checkout pokazuje wygląd Twojego konta Stripe: nazwę firmy, logo, ikonę i kolory ustawione w Stripe Dashboard, Settings, Branding. To nic nie kosztuje i dotyczy każdej płatności na każdej stronie." },
      { type: "p", text: "W planach Pro i Network zakładka „Ustawienia” w panelu strony ma sekcję WIZYTÓWKA PŁATNOŚCI, która zastępuje ten wygląd tylko dla tej strony: „Nazwa firmy” (100 znaków, widoczna na górze płatności; potwierdzenia i regulaminy nadal używają nazwy firmy ze Stripe), „Link do logo” i „Link do ikony” (obrazki https, które Stripe może pobrać) oraz „Notka przy przycisku płatności” (500 znaków zwykłego tekstu). „Użyj wyglądu konta Stripe” czyści te pola." },
      {
        type: "list",
        items: [
          "Wysyłane jest tylko to, co przyjmuje API Stripe Checkout. Układ ustala Stripe: w Stripe Checkout nie da się użyć własnego CSS ani innej struktury strony.",
          "Jeśli Stripe odrzuci obrazek lub wartość, płatność otworzy się bez tych danych, więc żadna sprzedaż nie przepadnie.",
          "Gdy plan się skończy, zapisane dane zostają, ale nie są wysyłane, dopóki właściciel strony znów nie będzie w planie Pro lub Network.",
        ],
      },
    ],
  },
  {
    section: "Strony",
    slug: "payment-webhooks",
    title: "Webhooki płatności",
    summary: "Odbieraj dane o płatnościach na własnym serwerze.",
    blocks: [
      { type: "p", text: "W zakładce „Webhook” panelu strony wpisz adres URL endpointu w sekcji WEBHOOK PŁATNOŚCI i kliknij „Zapisz”. Od tej chwili quickpay wysyła na niego (POST) podpisane zdarzenie JSON, gdy płatność zostanie zrealizowana, zwrócona albo objęta sporem. W ten sposób Twój backend przekazuje zakup: odblokowuje konto, wydaje klucz, cokolwiek sprzedajesz." },
      {
        type: "list",
        items: [
          "Adres URL musi używać https i wskazywać publiczny host. Adresy prywatne, loopback i link-local są odrzucane.",
          "Wyczyść pole i zapisz, aby wyłączyć webhook („Webhook wyłączony”).",
          "Każda strona ma własny sekret podpisu, zaczynający się od `whsec_`. „Wygeneruj nowy” go zastępuje, a stary od razu przestaje działać.",
          "„Wyślij zdarzenie testowe” wysyła zdarzenie o nazwie `test` i pokazuje odpowiedź Twojego endpointu.",
        ],
      },
      { type: "p", text: "Każde żądanie ma te nagłówki:" },
      { type: "code", text: "Content-Type: application/json\nUser-Agent: quickpay-webhooks/1\nX-Quickpay-Event: payment.completed\nX-Quickpay-Event-Id: evt_...\nX-Quickpay-Attempt: 2\nX-Quickpay-Timestamp: 1758000000\nX-Quickpay-Signature: sha256=<hex>" },
      { type: "p", text: "Nagłówek `X-Quickpay-Event-Id` zawiera `id` zdarzenia, które jest takie samo przy każdym ponowieniu. `X-Quickpay-Attempt` jest wysyłany tylko przy ponowieniu. Każda próba jest podpisywana od nowa, z własnym znacznikiem czasu." },
      { type: "p", text: "Zdarzenie payment.completed wygląda tak:" },
      { type: "code", text: "{\n  \"id\": \"evt_...\",\n  \"event\": \"payment.completed\",\n  \"created\": 1758000000,\n  \"data\": {\n    \"sale_id\": \"...\",\n    \"website_id\": \"web_...\",\n    \"button_id\": \"btn_...\",\n    \"product\": \"VIP rank\",\n    \"amount\": 9.99,\n    \"currency\": \"USD\",\n    \"customer_email\": \"buyer@example.com\",\n    \"payment_intent\": \"pi_...\",\n    \"receipt_url\": \"https://pay.stripe.com/receipts/...\",\n    \"invoice_url\": null,\n    \"invoice_pdf\": null,\n    \"created_at\": \"2026-01-01T12:00:00.000Z\"\n  }\n}" },
      {
        type: "table",
        head: ["Zdarzenie", "Kiedy", "data"],
        rows: [
          ["`payment.completed`", "Płatność się powiodła. Przy metodach płatności z opóźnieniem: gdy pieniądze dotrą.", "Jak wyżej. `amount` to kwota zapłacona przez kupującego, w jednostkach głównych (9.99, nie 999), po ewentualnym rabacie. Pole `discount_code` pojawia się, gdy kupujący użył kodu rabatowego strony. `receipt_url` to potwierdzenie Stripe z Twojego konta; `invoice_url` i `invoice_pdf` prowadzą do faktury, gdy włączone są faktury dla kupujących, a w przeciwnym razie mają wartość `null`."],
          ["`payment.refunded`", "Płatność została w całości zwrócona, z quickpay albo ze Stripe. Częściowy zwrot niczego nie wysyła.", "`sale_id`, `website_id`, `product`, `amount`, `currency`, `customer_email`, `payment_intent`."],
          ["`payment.disputed`", "Kupujący otworzył spór albo Stripe go zaktualizował.", "Pola zdarzenia zwrotu oraz `dispute_id`, `status` i `reason`, z wartościami ze Stripe."],
          ["`payment.dispute_closed`", "Spór został zamknięty.", "Pola zdarzenia sporu oraz `outcome`: `won`, `lost` albo `other`."],
          ["`test`", "Po kliknięciu „Wyślij zdarzenie testowe”.", "`website_id` i `message`."],
        ],
      },
      { type: "p", text: "Zweryfikuj każde żądanie, zanim mu zaufasz. Podpis to HMAC-SHA256 z `timestamp + \".\" + rawBody` liczony Twoim sekretem podpisu:" },
      { type: "code", text: "import crypto from \"crypto\";\n\nfunction verify(headers, rawBody, secret) {\n  const ts = headers[\"x-quickpay-timestamp\"];\n  const sig = headers[\"x-quickpay-signature\"];\n  if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;\n  const expected = \"sha256=\" + crypto\n    .createHmac(\"sha256\", secret)\n    .update(ts + \".\" + rawBody)\n    .digest(\"hex\");\n  return sig?.length === expected.length &&\n    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));\n}" },
      { type: "note", text: "Do weryfikacji użyj surowej treści żądania. Ponowna serializacja sparsowanego JSON może zmienić bajty. Odrzucaj znaczniki czasu starsze niż kilka minut, aby blokować powtórzone żądania. Odpowiadaj kodem 2xx w ciągu 5 sekund i zadbaj o idempotentną obsługę: zapisuj `id` zdarzenia i pomijaj id, które już obsłużono, bo ponowienie wysyła to samo zdarzenie jeszcze raz." },
      { type: "h", text: "Ponowienia i historia dostarczeń" },
      {
        type: "list",
        items: [
          "Każda odpowiedź inna niż 2xx, brak odpowiedzi w ciągu 5 sekund albo błąd połączenia to niepowodzenie. quickpay próbuje ponownie po około 1 minucie, 5 minutach, 30 minutach, 2, 6, 12 i 24 godzinach: 8 prób w ciągu mniej więcej dwóch dni. Potem dostarczenie jest oznaczane jako nieudane.",
          "Ponowienia trafiają na aktualny adres webhooka strony z aktualnym sekretem podpisu, więc poprawiony URL albo nowy sekret obowiązują już przy następnej próbie.",
          "Zdarzenia testowe i adresy, które nigdy nie zadziałają (brak adresu, brak https, sieć prywatna), nie są ponawiane.",
          "Ponowienie nigdy nie powtarza płatności, zwrotu ani nadania roli: ponownie wysyłana jest tylko wiadomość do Twojego serwera.",
          "„Historia dostarczeń i ponowienia” w zakładce „Webhook” pokazuje każde dostarczenie ze statusem (Wysyłanie, Ponawianie, Dostarczone, Nieudane), kod HTTP i czas każdej próby oraz „Wyślij ponownie” przy nieudanych. Mogą z niej korzystać także członkowie zespołu z rolą, która ma dostęp do webhooków.",
          `Historia jest przechowywana przez ${days(QP.BASIC.webhookHistoryDays)} w planie Free, ${days(QP.PRO.webhookHistoryDays)} w Pro i ${days(QP.NETWORK.webhookHistoryDays)} w Network. Zapisane treści zdarzeń są szyfrowane, a treść dostarczonego zdarzenia jest usuwana po 3 dniach.`,
        ],
      },
    ],
  },
  {
    section: "Strony",
    slug: "website-troubleshooting",
    title: "Rozwiązywanie problemów ze stronami",
    summary: "Częste problemy i ich rozwiązania.",
    blocks: [
      {
        type: "table",
        head: ["Problem", "Rozwiązanie"],
        rows: [
          ["Przycisk się nie pojawia", "Sprawdź, czy id w kodzie zgadzają się z panelem i czy skrypt się wczytuje: żaden bloker treści ani Content Security Policy nie może blokować `quickpay.kotelek.dev` ani `js.stripe.com`. Konsola pokazuje ostrzeżenia `quickpay`."],
          ["Przycisk jest wyszarzony", "Stripe nie przyjmuje jeszcze płatności na Twoje konto: połącz konto albo dokończ konfigurację w sekcji „Wypłaty”."],
          ["Kliknięcie nic nie robi albo okno płatności od razu się zamyka", "Sprawdź w konsoli, czy jest ostrzeżenie `quickpay`. Częste przyczyny: bloker treści na `js.stripe.com` albo konfiguracja Stripe, która od wczytania strony przestała być kompletna."],
          ["Po zapłacie kupujący trafia na stronę główną", "Adres strony (protokół, host i port) różni się od zarejestrowanego (na przykład z www i bez www). Zarejestruj dokładnie ten adres."],
          ["Nie ma linku „Masz kod?”", "Pojawia się tylko wtedy, gdy strona ma włączony kod albo masz włączonego partnera. Po utworzeniu kodu lub partnera wczytaj stronę ponownie."],
          ["Test webhooka się nie udaje", "Adres URL musi mieć https, wskazywać publiczny host i odpowiadać kodem 2xx w ciągu 5 sekund. Komunikat błędu pokazuje status zwrócony przez Twój endpoint."],
          ["Podpisy nigdy się nie zgadzają", "Weryfikuj surową treść żądania, używaj aktualnego sekretu (po „Wygeneruj nowy” zaktualizuj go na serwerze) i zostaw `sha256=` w porównaniu."],
        ],
      },
      { type: "note", text: "Jeśli nic w ogóle nie odpowiada, strona statusu https://status.kotelek.dev pokazuje, czy quickpay i jego API działają." },
    ],
  },
  {
    section: "Napiwki i zbiórki",
    slug: "tips",
    title: "Napiwki i „Zapłać, ile chcesz”",
    summary: "Pozwól wspierającym wybrać kwotę i zostawić publiczną wiadomość.",
    blocks: [
      { type: "p", text: "Produkt na napiwki to przycisk płatności albo produkt na Discordzie z ceną „Zapłać, ile chcesz”. Zamiast ceny ustawiasz walutę, najniższą i najwyższą kwotę oraz do czterech kwot w polu „Szybkie kwoty”, które pokazują się jako przyciski do jednego kliknięcia. Wspierający wybierają albo wpisują kwotę z tego zakresu i mogą dodać swoje imię oraz krótką wiadomość. Jedno i drugie jest widoczne publicznie." },
      {
        type: "steps",
        items: [
          "W sekcji „Napiwki” kliknij „Skonfiguruj napiwki”. Wybierz, gdzie wspierający dają napiwki: na Twojej stronie, na Twoim serwerze Discord albo na stronie z napiwkami z własnym linkiem i kodem QR. Ustaw „Minimum”, „Maksimum” i szybkie kwoty, a podgląd pokaże przy tym płatność. Dodaj opcjonalną zbiórkę. W ostatnim kroku dostaniesz link, fragment kodu albo ogłoszenie `/buy` oraz linki do OBS z podglądem na żywo.",
          "Ręcznie na stronie: otwórz ją w sekcji „Strony”, nad formularzem przycisku wybierz „Zapłać, ile chcesz”, nazwij przycisk (na przykład „Wesprzyj stream”), ustaw kwoty i kliknij „Dodaj przycisk napiwku”. Osadź go zwykłym fragmentem kodu.",
          "Na Discordzie: utwórz albo edytuj produkt i w polu „Cena” przełącz na „Zapłać, ile chcesz”. Rola lub wiadomość z podziękowaniem jest przy napiwkach opcjonalna.",
          "Otwórz „Napiwki” w panelu, aby zobaczyć każdy napiwek z imieniem, kwotą, wiadomością i miejscem, z którego przyszedł.",
        ],
      },
      { type: "h", text: "Co widzą wspierający" },
      {
        type: "list",
        items: [
          "Na Twojej stronie przycisk pokazuje swoją nazwę. Kliknięcie otwiera okno z szybkimi kwotami, polami „Inna kwota”, „Twoje imię” i „Wiadomość”, a potem płatność Stripe na wybraną kwotę.",
          "Na Discordzie `/buy` pokazuje produkt jako „Zapłać, ile chcesz, od <minimum>”. Po jego wybraniu otwiera się krótki formularz na kwotę, imię i wiadomość, a potem link do płatności, jak przy każdym innym produkcie.",
          "Obowiązuje zwykła prowizja platformy, a wspierający dostają takie same potwierdzenia płatności i faktury jak kupujący.",
        ],
      },
      { type: "h", text: "Moderacja" },
      {
        type: "list",
        items: [
          "Imię może mieć najwyżej 32 znaki, a wiadomość najwyżej 200. Podziały wierszy i niewidoczne znaki są usuwane.",
          "Linki są odrzucane, także adresy wpisane bez `https://` i zaproszenia na Discorda, więc wspierający nie może niczego reklamować na Twoim streamie.",
          "Przekleństwa i obelgi w kilku językach są zastępowane gwiazdkami wszędzie, gdzie są widoczne publicznie: na nakładkach, na pasku zbiórki i w ogłoszeniach na Discordzie. Panel oznacza takie napiwki etykietą „Słowa zamaskowane” i tylko Tobie pokazuje oryginalny tekst.",
          "„Ukryj” przy napiwku zachowuje płatność i jej kwotę (nadal liczy się do zbiórek), ale usuwa imię i wiadomość z nakładki z alertami. „Pokaż” przywraca je.",
          "Zwrócony napiwek zostaje na liście z oznaczeniem „Zwrócony”, nie jest już wyświetlany ani liczony.",
        ],
      },
      { type: "note", text: "Puste imię pokazuje się jako „Anonim” w języku nakładki albo serwera." },
    ],
  },
  {
    section: "Napiwki i zbiórki",
    slug: "goals",
    title: "Zbiórki",
    summary: "Cel, który wypełnia się opłaconą sprzedażą.",
    blocks: [
      { type: "p", text: "Zbiórka ma tytuł, cel i walutę, a opcjonalnie datę zakończenia. Otwórz „Napiwki”, potem „Zbiórki”, kliknij „Nowa zbiórka” i zaznacz produkty, których sprzedaż ma się liczyć: produkty na napiwki, zwykłe przyciski płatności i produkty na Discordzie, o ile mają cenę w walucie zbiórki. Ostatni krok konfiguracji daje Ci link do OBS i fragment kodu na stronę, z podglądem paska na żywo." },
      {
        type: "list",
        items: [
          "Opłacona sprzedaż liczy się od chwili utworzenia zbiórki do końca dnia jej daty zakończenia (UTC).",
          "Pełny zwrot odejmuje sprzedaż, częściowy zwrot zrobiony w Stripe odejmuje zwróconą część, a przegrany spór odejmuje sprzedaż.",
          "Ukrycie napiwku nie zmienia zbiórki.",
          "Zbiórka nie może łączyć walut. Jeśli sprzedajesz w kilku, utwórz osobną zbiórkę dla każdej waluty.",
        ],
      },
      { type: "h", text: "Pokaż zbiórkę na swojej stronie" },
      { type: "p", text: "Kliknij „Osadzanie i OBS” przy zbiórce i skopiuj „Pasek zbiórki na stronę”:" },
      { type: "code", text: "<quickpay-goal goal-id=\"goal_...\"></quickpay-goal>\n<script src=\"https://quickpay.kotelek.dev/quickpay.v1.js\"></script>" },
      {
        type: "list",
        items: [
          "Pasek pokazuje tytuł, zebraną kwotę, cel, procent i datę zakończenia, a odświeża się mniej więcej raz na minutę. Nic więcej o Twojej sprzedaży nie wychodzi poza quickpay.",
          "Pasek przejmuje język strony, możesz też ustawić na elemencie `lang=\"pl\"` (dowolny z 19 języków). `accent=\"#b66dff\"` zmienia kolor paska.",
          "Pasek sam dobiera jasny lub ciemny wygląd do tła, na którym się znajduje. Jeden skrypt obsługuje paski zbiórek i przyciski płatności na tej samej stronie.",
        ],
      },
    ],
  },
  {
    section: "Napiwki i zbiórki",
    slug: "stream-overlays",
    title: "Nakładki na stream (OBS)",
    summary: "Alert o napiwku i pasek zbiórki jako źródła przeglądarki.",
    blocks: [
      { type: "p", text: "Obie nakładki to strony internetowe z przezroczystym tłem, przygotowane pod obraz 1080p. Działają w OBS Studio, Streamlabs Desktop i każdym narzędziu, które obsługuje źródło przeglądarki." },
      {
        type: "steps",
        items: [
          "Skopiuj link: „Napiwki”, „Nakładki”, „Adres źródła przeglądarki” dla alertów o napiwkach albo „Osadzanie i OBS”, „Źródło przeglądarki w OBS” przy zbiórce.",
          "W OBS dodaj do sceny źródło Przeglądarka (Źródła, +, Przeglądarka) i wklej link jako adres URL.",
          "Ustaw rozmiar 800 x 400 dla alertów albo 1200 x 160 dla paska zbiórki. Własny CSS zostaw bez zmian.",
          "Kliknij w panelu „Wyślij testowy alert”. Test pojawi się w ciągu kilku sekund. Przesuń lub przeskaluj źródło, aż znajdzie się tam, gdzie chcesz.",
        ],
      },
      {
        type: "table",
        head: ["Ustawienie", "Co robi"],
        rows: [
          ["Język", "Język napisów „Nowy napiwek”, „Anonim” i tekstów zbiórki. Kwoty też są zapisywane według tego języka."],
          ["Czas na ekranie", "Jak długo widać każdy alert: 5, 8, 12 albo 20 sekund. Napiwki, które przyjdą jednocześnie, pojawiają się po kolei."],
          ["Akcent", "Kolor etykiety, kwoty i paska odliczania czasu."],
        ],
      },
      {
        type: "list",
        items: [
          "Alerty pojawiają się mniej więcej od 5 do 10 sekund po płatności, paski zbiórek po około 10 do 20 sekundach. Pokazują się tylko napiwki opłacone w czasie, gdy nakładka jest otwarta, więc ponowne wczytanie OBS nigdy nie powtarza starych.",
          "Każdy link zawiera tajny klucz. Kto ma link, może wyświetlić Twoją nakładkę, więc nie pokazuj go na zrzutach ekranu i kliknij „Wymień link”, jeśli wycieknie. Stary link przestaje działać w ciągu minuty.",
          "Jeśli nakładka pokazuje „This overlay link was replaced or removed”, skopiuj aktualny link z panelu do źródła.",
        ],
      },
      { type: "h", text: "Ogłaszaj napiwki na Discordzie" },
      { type: "p", text: "Na karcie „Nakładki”, w sekcji „Ogłaszaj nowe napiwki na kanale”, wklej adres URL webhooka kanału (na Discordzie: Edytuj kanał, Integracje, Webhooki, Nowy webhook, Kopiuj adres URL webhooka), kliknij „Zapisz” i „Wyślij test”. Od tej pory każdy opłacony napiwek, z Twojej strony albo z serwera, trafia tam z imieniem, kwotą i zamaskowaną wiadomością. Aby to wyłączyć, wyczyść pole." },
    ],
  },
  {
    section: "Pieniądze",
    slug: "fees",
    title: "Plany i opłaty",
    summary: "Ile kosztuje quickpay i co dodają Pro i Network.",
    blocks: [
      { type: "p", text: "Każde konto zaczyna od planu Free, który nic nie kosztuje, a od każdej sprzedaży pobiera procent jako prowizję platformy. Pro i Network to plany miesięczne z niższą prowizją platformy albo bez niej oraz dłuższymi wykresami sprzedaży. Sprzedaż działa tak samo w każdym planie, bez limitu serwerów, stron i produktów." },
      {
        type: "table",
        head: ["", "Free", "Pro", "Network"],
        rows: [
          ["Prowizja platformy od sprzedaży", fee("BASIC"), fee("PRO"), fee("NETWORK")],
          ["Cena miesięcznie", "Bezpłatnie", prices("PRO"), prices("NETWORK")],
          ["Wykresy sprzedaży w quickpay i quickshop", days(PLANS.BASIC.analyticsDays), days(PLANS.PRO.analyticsDays), days(PLANS.NETWORK.analyticsDays)],
          ["Członkowie zespołu w quickpay", count(QP.BASIC.teamMembers, ["osoba", "osoby", "osób"]), count(QP.PRO.teamMembers, ["osoba", "osoby", "osób"]), count(QP.NETWORK.teamMembers, ["osoba", "osoby", "osób"])],
          ["Zaplanowane eksporty w quickpay", count(QP.BASIC.exportSchedules, ["harmonogram", "harmonogramy", "harmonogramów"]), `${QP.PRO.exportSchedules} ${plural(QP.PRO.exportSchedules, ["harmonogram", "harmonogramy", "harmonogramów"])}, pliki przechowywane ${days(QP.PRO.exportRetentionDays)}`, `${QP.NETWORK.exportSchedules} ${plural(QP.NETWORK.exportSchedules, ["harmonogram", "harmonogramy", "harmonogramów"])}, pliki przechowywane ${days(QP.NETWORK.exportRetentionDays)}`],
          ["Nazwa, logo i notka w płatności dla każdej strony", yesNo(QP.BASIC.checkoutIdentity), yesNo(QP.PRO.checkoutIdentity), yesNo(QP.NETWORK.checkoutIdentity)],
          ["Ponowienia webhooków i historia dostarczeń", `Tak, ${days(QP.BASIC.webhookHistoryDays)}`, `Tak, ${days(QP.PRO.webhookHistoryDays)}`, `Tak, ${days(QP.NETWORK.webhookHistoryDays)}`],
          ["Raporty partnerów", days(PLANS.BASIC.analyticsDays), days(PLANS.PRO.analyticsDays), days(PLANS.NETWORK.analyticsDays)],
          ["Sklepy w quickshop", shops("BASIC"), shops("PRO"), shops("NETWORK")],
          ["Motywy Pro i własna domena w quickshop", yesNo(PLANS.BASIC.proThemes), yesNo(PLANS.PRO.proThemes), yesNo(PLANS.NETWORK.proThemes)],
          ["Priorytetowe wsparcie", yesNo(PLANS.BASIC.prioritySupport), yesNo(PLANS.PRO.prioritySupport), yesNo(PLANS.NETWORK.prioritySupport)],
        ],
      },
      { type: "p", text: "Jeden plan obejmuje quickpay i quickshop. W quickpay plan określa prowizję platformy, jak daleko wstecz sięgają wykres w panelu i raporty partnerów, miejsca w zespole, zaplanowane eksporty, nazwę i logo w płatności dla każdej strony oraz jak długo przechowywana jest historia webhooków. Ograniczone są tylko wykresy: w każdym planie każda sprzedaż zostaje na stronie „Sprzedaż”, w pliku z „Eksportuj CSV” i w Twoich sumach od początku, a ponowienia webhooków działają w każdym planie. Sklepy, motywy i własne domeny to funkcje quickshop w ramach tego samego planu, opisane w dokumentacji quickshop." },
      { type: "p", text: "Jeśli plan się skończy, a masz więcej członków zespołu lub harmonogramów, niż mieści nowy plan, nic nie jest usuwane: najnowsi członkowie i harmonogramy zostają wstrzymani, dopóki znów nie przejdziesz na wyższy plan albo części z nich nie usuniesz." },
      { type: "p", text: "Stripe pobiera własną opłatę za obsługę każdej płatności, z Twojego salda Stripe, bo płatność jest tworzona na Twoim koncie. Twoją aktualną stawkę prowizji platformy pokazuje pole TWOJA PROWIZJA na stronie „Wypłaty”. Konto może też mieć indywidualną stawkę: jest tam wtedy oznaczona jako indywidualna i obowiązuje w każdym planie." },
      { type: "p", text: "Administrator może też przyznać kontu plan Pro albo Network, z datą zakończenia lub bez niej. Strona „Konto” pokazuje wtedy plan jako przyznany i datę, do kiedy obowiązuje. Dostajesz wyższy z dwóch planów, opłacanego i przyznanego, razem z jego prowizją, a gdy przyznanie wygaśnie, znów obowiązuje plan, za który płacisz." },
      { type: "h", text: "Zakup, zmiana i anulowanie planu" },
      {
        type: "list",
        items: [
          "Na stronie „Konto” wybierz walutę, w której chcesz płacić (PLN, EUR albo USD; strona podpowiada ją na podstawie języka przeglądarki), a potem „Wybierz Pro” albo „Wybierz Network”. Otworzy się Stripe Checkout, a subskrypcja i jej rachunki pozostaną w tej walucie. Nowa stawka prowizji obowiązuje w płatnościach rozpoczętych po tym, jak Stripe potwierdzi płatność.",
          "Płatność prosi o imię i nazwisko oraz adres rozliczeniowy. Nazwa firmy i numer podatkowy są opcjonalne: zostaw je puste, jeśli kupujesz jako osoba prywatna.",
          "W płatnym planie „Przejdź na Network” albo „Przejdź na Pro” otwiera stronę Stripe, która przed potwierdzeniem pokazuje kwotę proporcjonalną. Zmiana planu zachowuje walutę subskrypcji.",
          "„Zarządzaj planem” otwiera portal rozliczeń Stripe: metoda płatności, dane rozliczeniowe, rachunki i anulowanie.",
          "Każda płatność za plan dostaje rachunek, widoczny w sekcji ROZLICZENIA na stronie „Konto”. Więcej w artykule „Faktury i potwierdzenia”.",
          "Anulowany plan działa do końca opłaconego okresu, a strona „Konto” pokazuje tę datę.",
          "Jeśli płatność za odnowienie się nie uda i Stripe oznaczy subskrypcję jako zaległą, konto wraca do planu Free i jego prowizji, dopóki subskrypcja nie zostanie opłacona.",
        ],
      },
    ],
  },
  {
    section: "Pieniądze",
    slug: "payouts",
    title: "Wypłaty",
    summary: "Jak dostajesz pieniądze.",
    blocks: [
      { type: "p", text: "Płatności trafiają na Twoje własne konto Stripe, więc Stripe wypłaca je na Twoje konto bankowe według swojego zwykłego harmonogramu. W quickpay nie ma zleceń wypłaty i nie czekasz na nas. Terminy wypłat, przewalutowanie i dane bankowe ustawiasz w panelu Stripe." },
      { type: "p", text: "Po połączeniu Stripe sekcja METODY PŁATNOŚCI pokazuje, jak kupujący mogą Ci płacić: metody włączone na Twoim koncie Stripe i aktywowane dla niego przez Stripe. Korzysta z nich każda płatność, na Discordzie i na Twoich stronach, a każdy kupujący widzi tylko te, które pasują do waluty ceny i jego kraju. „Włącz więcej w Stripe” otwiera ustawienia metod płatności w panelu Stripe. Metody włączone przez Ciebie, które Stripe musi jeszcze aktywować, są wymienione przy „Włączone, czekają na Stripe”. Które wybrać, opisuje artykuł „Metody płatności” w poradniku sprzedawcy." },
      { type: "p", text: "Po połączeniu Stripe opcja FAKTURY DLA KUPUJĄCYCH w sekcji konta Stripe włącza faktury Stripe do Twojej sprzedaży (zobacz „Faktury i potwierdzenia”)." },
      { type: "p", text: "„Wcześniejsze wypłaty” na stronie „Wypłaty” pokazują zlecenia wypłaty sprzed przejścia quickpay na Stripe Connect, z ich statusem („Wypłacona”, „Oczekuje”, „Odrzucona”). Ta sekcja pojawia się tylko wtedy, gdy masz takie zlecenia." },
      { type: "note", text: "To Ty jesteś sprzedawcą. Zwrot możesz też zrobić w panelu Stripe; quickpay to zauważy i tak samo zaktualizuje sprzedaż, rolę i Twój webhook." },
    ],
  },
  {
    section: "Pieniądze",
    slug: "refunds-disputes",
    title: "Zwroty i spory",
    summary: "Co robi zwrot albo obciążenie zwrotne.",
    blocks: [
      { type: "p", text: "Zwróć płatność na stronie „Sprzedaż” albo na karcie „Zamówienia” serwera. Zwrócić płatność może tylko konto, które ją otrzymało. Zwrot jest wykonywany na Twoim koncie Stripe, a sprzedaż ma status „Zwrot w toku”, dopóki Stripe go nie potwierdzi, zwykle w ciągu kilku sekund. Jeśli od płatności pobrano prowizję platformy, ona też jest zwracana." },
      {
        type: "list",
        items: [
          "Pełny zwrot oznacza sprzedaż jako zwróconą, odbiera rolę (chyba że kupujący miał ją wcześniej albo obejmuje ją inny zakup), wysyła kupującemu wiadomość prywatną i wysyła `payment.refunded` do webhooka strony.",
          "Dostarczony kod nie jest odbierany.",
          "Częściowy zwrot zrobiony w Stripe nie oznacza sprzedaży jako zwróconej i nie zmienia niczego innego w quickpay.",
          "Gdy płatność ma fakturę („Faktury dla kupujących”), każdy zwrot dostaje fakturę korygującą na Twoim koncie Stripe, także częściowe zwroty zrobione w panelu Stripe.",
          "Zwrot może zostać odrzucony, na przykład gdy saldo Stripe jest za niskie albo płatność jest objęta sporem. Komunikat kończy się wtedy zdaniem „Pieniądze nie zostały zwrócone.”",
        ],
      },
      { type: "h", text: "Spory" },
      { type: "p", text: "Gdy kupujący zakwestionuje płatność w swoim banku, wszystko, co z tego zamówienia nie zostało jeszcze dostarczone, jest wstrzymywane, pojawia się powiadomienie „Spory” (domyślnie włączone), a strony dostają `payment.disputed`. Dostęp, który już dostarczono, zostaje do zamknięcia sporu. Odpowiedz na spór w panelu Stripe." },
      {
        type: "list",
        items: [
          "Wygrany albo zamknięty bez obciążenia zwrotnego: wstrzymanie jest zdejmowane, a wszystko, co wstrzymano, zostaje dostarczone.",
          "Przegrany: zamówienie kończy się jak przy zwrocie. Rola jest odbierana, nic więcej nie jest dostarczane, a dostarczony kod jest zapisywany jako zatrzymany przez kupującego.",
          "Konta nie można usunąć, dopóki ma otwarty spór.",
        ],
      },
    ],
  },
  {
    section: "Pieniądze",
    slug: "invoices",
    title: "Faktury i potwierdzenia",
    summary: "Jakie dokumenty dostajesz Ty i Twoi kupujący.",
    blocks: [
      { type: "p", text: "Dokumenty powstają po dwóch stronach: przy tym, co kupujący płacą Ci na Discordzie i na Twoich stronach, sprzedawcą jesteś Ty, a przy tym, co płacisz za plan i w prowizjach platformy, sprzedawcą jest operator quickpay i quickshop." },
      { type: "h", text: "Potwierdzenia dla kupujących" },
      {
        type: "list",
        items: [
          "Płatności są realizowane na Twoim własnym koncie Stripe, więc potwierdzenie od Stripe pochodzi od Ciebie, z Twoim wyglądem marki i publicznymi danymi firmy. Stripe wysyła je e-mailem, gdy w panelu Stripe w Settings, Customer emails włączone są Successful payments i Refunds.",
          "Webhooki stron zawierają `receipt_url`, link do tego potwierdzenia, który Twoja strona może pokazać albo wysłać e-mailem.",
          "Na Discordzie wiadomość prywatna od bota i jego prywatna wiadomość „Płatność zakończona” mają przycisk „Potwierdzenie”, a gdy włączone są faktury dla kupujących, także przycisk „Faktura (PDF)”. Widzi je tylko kupujący. Wiadomość prywatna i `/purchases` są dla kupującego zapisem tego, co dostał.",
          "Wiadomość prywatna przy subskrypcji ma też przycisk „Zarządzaj subskrypcją”, który otwiera Twój portal klienta Stripe dla tego członka.",
        ],
      },
      { type: "h", text: "Faktury dla kupujących" },
      { type: "p", text: "Domyślnie wyłączone. Włącz FAKTURY DLA KUPUJĄCYCH na stronie „Wypłaty”, a Stripe wystawi z Twojego własnego konta Stripe opłaconą fakturę do każdej płatności, na Discordzie i na stronach." },
      {
        type: "list",
        items: [
          "Płatność prosi wtedy o adres rozliczeniowy i oferuje zakup jako firma („I'm purchasing as a business”) z nazwą firmy i numerem VAT, które trafiają na fakturę.",
          "Faktura korzysta z Twoich ustawień faktur w Stripe: numeracji i prefiksu, stopki, wyglądu marki i Twojego numeru podatkowego. Ustaw je w panelu Stripe w Settings, Billing, Invoices, zanim to włączysz.",
          "Stripe wysyła fakturę e-mailem razem z potwierdzeniem, gdy włączone jest Successful payments, a webhooki stron zawierają `invoice_url` i `invoice_pdf`.",
          "Stripe pobiera opłatę za każdą fakturę wystawioną w ten sposób, z Twojego salda Stripe.",
          "Ustawienie należy do Twojego konta Stripe, więc obejmuje też Twoją sprzedaż w quickshop, i dotyczy płatności rozpoczętych od minuty po jego zmianie.",
          "Gdy jest wyłączone, kupujący, który potrzebuje faktury, prosi o nią Ciebie, a Ty wystawiasz ją w swoim programie księgowym albo w panelu Stripe. Strona „Sprzedaż” pokazuje e-mail kupującego.",
        ],
      },
      { type: "h", text: "Zwroty i faktury korygujące" },
      { type: "p", text: "Gdy zwrócona płatność ma fakturę, quickpay do każdego zwrotu wystawia fakturę korygującą na Twoim koncie Stripe, także do pełnych i częściowych zwrotów zrobionych w panelu Stripe. Stripe wysyła ją kupującemu e-mailem. Faktura korygująca, której nie udało się wystawić, trafia do logów i można ją wystawić z poziomu faktury w panelu Stripe." },
      { type: "h", text: "Rachunki za Twój plan" },
      {
        type: "list",
        items: [
          "Każda płatność za Pro albo Network dostaje rachunek w walucie wybranej przy zakupie. ROZLICZENIA na stronie „Konto” pokazują 24 ostatnie dokumenty z numerem, datą, sumą i statusem („Opłacony”, „Do zapłaty”, „Unieważniony” albo „Nieopłacony”), każdy z przyciskami „PDF” i „Zobacz”, oraz korekty do wszystkiego, co zwrócono, także przy zwrotach częściowych.",
          "„Dane rozliczeniowe” otwierają stronę rozliczeń Stripe, gdzie zmienisz imię i nazwisko, adres i e-mail na kolejnych dokumentach, a także nazwę firmy i numer podatkowy, jeśli je masz. Przycisk pojawia się, gdy masz już profil rozliczeniowy, czyli po pierwszym zakupie albo pierwszym dokumencie z prowizjami.",
          "Nazwa firmy i numer podatkowy są opcjonalne. Bez nich dokumenty pokazują tylko Twoje imię i nazwisko oraz adres.",
        ],
      },
      { type: "h", text: "Dokumenty z prowizjami platformy" },
      {
        type: "list",
        items: [
          "2. dnia każdego miesiąca każdy sprzedawca, który w poprzednim miesiącu zapłacił prowizje platformy, dostaje dokument z ich zestawieniem dla każdej aplikacji: quickpay i quickshop.",
          "Prowizje zostały już pobrane z każdej sprzedaży jako opłaty aplikacji Stripe (application fee), więc dokument jest wystawiany jako opłacony i nic nie jest pobierane drugi raz.",
          "Dokument Stripe obejmuje jedną walutę, więc miesiąc ze sprzedażą w kilku walutach daje osobny dokument dla każdej waluty.",
          "Prowizje zwrócone razem ze zwrotem, zanim powstał dokument, nie są w nim ujęte.",
          "Są widoczne w sekcji ROZLICZENIA na stronie „Konto”, obok rachunków za plan, w quickpay i quickshop.",
        ],
      },
      { type: "p", text: "Rachunki za plan, dokumenty z prowizjami platformy i korekty do nich wskazują jako wystawcę operatora quickpay i quickshop, z jego adresem. Operator nie jest zarejestrowany jako podatnik VAT, więc te dokumenty nie zawierają VAT i podają, dlaczego." },
      { type: "note", text: "To Ty jesteś sprzedawcą, więc VAT i inne podatki od Twojej sprzedaży są po Twojej stronie, a quickpay nie dolicza podatku do Twoich płatności. Prowizja platformy jest widoczna przy każdej płatności w panelu Stripe jako opłata aplikacji (application fee)." },
    ],
  },
  {
    section: "Pieniądze",
    slug: "sales",
    title: "Sprzedaż i eksporty",
    summary: "Każda płatność, z filtrami i eksportem CSV.",
    blocks: [
      { type: "p", text: "„Sprzedaż” pokazuje wszystkie płatności, które Twoje konto Stripe otrzymało z serwerów i stron, od najnowszych, po 50 na stronę, z podsumowaniami PRZYCHÓD i SPRZEDAŻ z ostatnich 30 dni, ZAROBIONE OGÓŁEM oraz, jeśli są zwroty, ZWRÓCONE." },
      {
        type: "list",
        items: [
          "Filtruj według statusu („Wszystkie”, „Wymaga uwagi”, „Zwrócone”) i według źródła („Wszystkie źródła”, „Discord”, „Strona”).",
          "Szukaj po produkcie, e-mailu, ID Discord albo ID sprzedaży.",
          "Ponów dostarczenie na Discordzie albo zwróć płatność z poziomu jej wiersza.",
          "Sprzedaży z serwerów, którymi zarządzasz, ale których wypłaty trafiają do kogoś innego, tu nie ma; są na karcie „Zamówienia” tego serwera.",
        ],
      },
      { type: "p", text: "„Eksportuj CSV” pobiera całą Twoją sprzedaż, niezależnie od filtra, jako `quickpay-sales.csv` z kolumnami `date`, `source`, `item`, `amount`, `currency`, `customer_email`, `channel` (nazwa strony albo serwera), `refunded`, `delivery_status`, `role_expires_at`, `role_removed_at`, `dispute`, `discount_code` i `discount_amount`. Kwoty mają tyle miejsc po przecinku, ile przewiduje waluta: dwa w większości walut, zero w JPY. Sprzedaż usuniętej strony ma puste `channel`." },
    ],
  },
  {
    section: "Pieniądze",
    slug: "scheduled-exports",
    title: "Zaplanowane eksporty",
    summary: "Plik CSV ze sprzedażą albo prowizjami co dzień, tydzień lub miesiąc.",
    blocks: [
      { type: "p", text: "Na stronie „Sprzedaż” w sekcji „Zaplanowane eksporty” ustawisz plik CSV, który quickpay przygotuje za Ciebie: sprzedaż albo prowizje partnerów, co dzień, co tydzień (od poniedziałku do niedzieli) albo co miesiąc, w wybranej strefie czasowej. Plik powstaje mniej więcej godzinę po końcu każdego okresu, ze wszystkich sprzedaży z tego okresu, w tych samych kolumnach co „Eksportuj CSV”. Limity planu dotyczące wykresów nie obejmują eksportów." },
      {
        type: "list",
        items: [
          "„Każdy plik zawiera”: „Wiersze z tego okresu” albo „Wszystko do tego momentu”, czyli za każdym razem pełną historię.",
          "Gdy włączona jest opcja „Wiadomość na Discordzie, gdy plik jest gotowy”, bot wysyła Ci wiadomość prywatną, kiedy plik można pobrać.",
          "Pliki są przechowywane w postaci zaszyfrowanej i otwierają się tylko dla Twojego konta i ról w zespole, które mogą eksportować. Plik jest usuwany po okresie przechowywania przewidzianym w planie, a pliki, których nie udało się utworzyć, po 30 dniach.",
          "Jeśli pliku nie da się utworzyć, quickpay próbuje ponownie, najwyżej 5 razy. Jeden plik mieści najwyżej 100 000 wierszy; jeśli masz ich więcej, wybierz krótszy okres.",
          `Free nie ma harmonogramów („Eksportuj CSV” pozostaje bezpłatny). Pro ma ${QP.PRO.exportSchedules} ${plural(QP.PRO.exportSchedules, ["harmonogram", "harmonogramy", "harmonogramów"])} z plikami przechowywanymi przez ${days(QP.PRO.exportRetentionDays)}, Network ${QP.NETWORK.exportSchedules} ${plural(QP.NETWORK.exportSchedules, ["harmonogram", "harmonogramy", "harmonogramów"])} z plikami przechowywanymi przez ${days(QP.NETWORK.exportRetentionDays)}.`,
        ],
      },
    ],
  },
  {
    section: "Pieniądze",
    slug: "affiliates",
    title: "Partnerzy i polecenia",
    summary: "Śledź sprzedaż i prowizje partnerów. Wypłacasz je samodzielnie.",
    blocks: [
      { type: "p", text: "Otwórz „Partnerzy” i kliknij „Nowy partner”. Kreator pyta najpierw, kim jest partner, potem o warunki współpracy, a na końcu pokazuje jego linki i wiadomość, którą możesz mu wysłać. Uzupełnij pola „Nazwa”, „Kod” (od 2 do 32 liter, cyfr, `-` lub `_`, unikalny wśród Twoich partnerów; jeśli go nie wpiszesz, powstanie z nazwy), „Prowizja” w procentach (więcej niż 0 i najwyżej 100, maksymalnie dwa miejsca po przecinku) i opcjonalnie „E-mail partnera w quickpay”." },
      { type: "h", text: "Jak przypisywana jest sprzedaż" },
      {
        type: "list",
        items: [
          "Link polecający: dowolna podstrona Twojej witryny lub dowolna z Twoich stron produktów z dopisanym `?ref=CODE`, na przykład `https://shop.example.com/?ref=ALEX`. „Linki” przy partnerze pokazują gotowe linki do Twoich stron i opublikowanych stron produktów.",
          "Kod: kupujący wpisuje kod partnera w polu „Masz kod?” podczas płatności. Kod nie daje rabatu, chyba że istnieje kod rabatowy o tej samej treści.",
          "Pierwszy kontakt: pierwszy prawidłowy link polecający, który otworzy kupujący, jest zapamiętywany na tej stronie w pliku cookie przez liczbę dni ustawioną w sekcji PRZYPISANIE (domyślnie 30, od 1 do 365). Późniejszy link go nie zastępuje. Kod wpisany przy płatności zawsze ma pierwszeństwo.",
          "Liczą się tylko płatności z przycisków na Twoich stronach i ze stron produktów. Sprzedaż na Discordzie nie jest przypisywana.",
          "Plik cookie jest zapisywany na Twojej stronie (a przy stronach produktów w quickpay). Wspomnij o nim w informacji o plikach cookie na swojej stronie.",
        ],
      },
      { type: "h", text: "Prowizja" },
      { type: "p", text: "Każda przypisana sprzedaż pojawia się w sekcji „Ostatnie prowizje” ze stawką prowizji z chwili sprzedaży. Prowizja to stawka pomnożona przez kwotę, którą kupujący faktycznie zapłacił (po ewentualnym rabacie), pomniejszoną o zwroty: częściowy zwrot ją obniża, a pełny zwrot lub przegrany spór ją anuluje. Zmiana stawki partnera dotyczy tylko późniejszej sprzedaży." },
      {
        type: "table",
        head: ["Status", "Znaczenie"],
        rows: [
          ["Niewypłacona", "Naliczona i jeszcze nieoznaczona jako wypłacona."],
          ["Wypłacona", "Ujęta w zapisanej przez Ciebie wypłacie."],
          ["Zwrócone", "Pełny zwrot przed jakąkolwiek wypłatą, więc nic nie trzeba wypłacać."],
          ["Zwrot po wypłacie", "Zwrot nastąpił już po wypłacie prowizji. Różnica pomniejsza kolejną kwotę do wypłaty."],
          ["Spór przegrany", "Kupujący wygrał spór o obciążenie zwrotne, więc prowizja nie przysługuje."],
        ],
      },
      { type: "h", text: "Raporty" },
      { type: "p", text: "„Raporty” na stronie „Partnerzy” pokazują dla wybranego okresu, dla wszystkich partnerów lub jednego: zmierzone wejścia z linków, sprzedaż z poleceń z linku i z kodu, konwersję linków, ile zapłacili kupujący, ile zostało po zwrotach, naliczoną prowizję i zapisane wypłaty, a także prowizję w czasie. „Eksportuj raport” pobiera raport jako CSV. Okres sięga tak daleko wstecz jak wykres sprzedaży w Twoim planie." },
      {
        type: "list",
        items: [
          "Wejścia z linków są liczone od 19 grudnia 2026 r., raz na sieć odwiedzającego, partnera i dzień, gdy strona otwiera się z `?ref=`. Adresy IP nie są zapisywane. Dla wcześniejszych okresów nie są pokazywane żadne wejścia, nawet szacunkowe.",
          "Konwersja to sprzedaż z linków podzielona przez wejścia z linków, przy czym obie liczby dotyczą tych samych dni. Sprzedaż z kodu nie ma wejścia, więc nie jest wliczana.",
          "Przypisane kwoty to kwoty zapłacone przez kupujących. Prowizja jest potwierdzona: po zwrotach i przegranych sporach. Wypłaty to tylko to, co oznaczono jako wypłacone.",
        ],
      },
      { type: "h", text: "Wypłaty dla partnerów" },
      { type: "p", text: "quickpay nie wypłaca pieniędzy partnerom. Każda płatność to bezpośrednie obciążenie na Twoim koncie Stripe: pieniądze trafiają na Twoje saldo, a quickpay dostaje tylko prowizję platformy. Stripe pozwala platformie pobierać pieniądze z salda konta połączonego (account debits) tylko wtedy, gdy to platforma ponosi ryzyko ujemnego salda, a konta quickpay nie są tak skonfigurowane. Stripe nie oferuje też podziału bezpośredniego obciążenia z osobą trzecią. Dlatego prowizja zostaje u Ciebie i wypłacasz ją samodzielnie: przelewem, przez PayPal albo tak, jak się umówiliście." },
      {
        type: "steps",
        items: [
          "Sprawdź „Do wypłaty” przy partnerze albo DO WYPŁATY na górze strony dla wszystkich partnerów.",
          "Wypłać prowizję partnerowi poza quickpay.",
          "Kliknij „Oznacz jako wypłacone”, wybierz walutę, jeśli partner zarabiał w kilku, dodaj notatkę, na przykład tytuł przelewu, i potwierdź. Cała należna kwota zostaje zapisana jako jedna wypłata, a status jego niewypłaconej sprzedaży zmienia się na „Wypłacona”.",
        ],
      },
      { type: "p", text: "„Eksportuj prowizje” pobiera plik `quickpay-affiliate-commissions.csv` z kolumnami `date`, `affiliate`, `affiliate_code`, `source` (`link` lub `code`), `product`, `currency`, `sale_amount`, `refunded`, `commission_percent`, `commission`, `status` i `settled_at`. „Eksportuj wypłaty” pobiera plik `quickpay-affiliate-payouts.csv` z kolumnami `date`, `affiliate`, `affiliate_code`, `currency`, `amount` i `note`." },
      { type: "h", text: "Co widzą partnerzy" },
      { type: "p", text: "Jeśli partner ma wpisany e-mail i zaloguje się nim do quickpay, na jego stronie „Partnerzy” pojawi się sekcja „Programy, w których bierzesz udział”: Twoja nazwa, jego kod i stawka, jego linki, jego sprzedaż z prowizją i statusem, to, co oznaczono jako wypłacone, i to, co jest jeszcze do wypłaty. Partner nigdy nie widzi danych kupujących. Bez konta quickpay nie widzi nic, więc przekaż mu liczby samodzielnie, na przykład z eksportu." },
      {
        type: "list",
        items: [
          "Wyłącz partnera, aby nowa sprzedaż przestała się liczyć; jego historia zostaje. „Usuń” pojawia się tylko wtedy, gdy partner nie ma sprzedaży ani wypłat.",
          "Kodu nie można zmienić. Jeśli potrzebujesz nowego kodu, utwórz nowego partnera.",
        ],
      },
    ],
  },
  {
    section: "Pieniądze",
    slug: "languages-currencies",
    title: "Języki i waluty",
    summary: "W jakim języku kupujący czytają i w jakiej walucie płacą.",
    blocks: [
      { type: "p", text: "19 języków: English, Polski, Deutsch, Français, Español, Italiano, Português (Brasil), Nederlands, Svenska, Norsk (bokmål), Dansk, Suomi, Čeština, Slovenčina, Magyar, Română, Türkçe, Українська i 日本語. Domyślnym językiem każdego serwera i każdej strony jest angielski." },
      {
        type: "list",
        items: [
          "Język serwera obejmuje panele bota, wiadomości prywatne, `/purchases`, komunikaty o błędach, `/help`, strony płatności i Stripe Checkout.",
          "Język strony obejmuje przycisk zakupu, okno płatności, informację dla kupującego i osadzoną płatność Stripe.",
          "Stripe Checkout nie jest dostępny po ukraińsku, więc przy języku Українська Stripe używa języka przeglądarki kupującego.",
          "Linki do regulaminu i polityki prywatności prowadzą przy języku Polski do polskich dokumentów, a przy każdym innym języku do angielskich.",
          "Nazwy produktów, opisy, wiadomości i teksty, które piszesz, nigdy nie są tłumaczone.",
          "Wiadomości prywatne o wypłatach z serwera (przekazanie wypłat zaproponowane, przyjęte, odrzucone, anulowane lub wygasłe, wypłaty przeniesione) są w języku tego serwera.",
        ],
      },
      { type: "p", text: "13 walut: PLN, EUR, USD, GBP, CAD, AUD, CHF, SEK, NOK, DKK, CZK, BRL i JPY. Każdy produkt i każdy przycisk ma własną walutę. Najniższa cena to 2,00, a dla JPY, który nie ma miejsc po przecinku, 200. Sumy są pokazywane osobno dla każdej waluty i nigdy nie są przeliczane." },
    ],
  },
  ...SELLER_GUIDE_PL,
  {
    section: "Konto",
    slug: "team",
    title: "Dostęp dla zespołu",
    summary: "Pozwól innym pracować na Twoim koncie z ich własnym logowaniem przez Discord.",
    blocks: [
      { type: "p", text: "W planach Pro i Network na stronie „Zespół” (w menu konta) zapraszasz osoby na swoje konto. Wybierz rolę i, jeśli chcesz, podaj nazwę użytkownika Discord osoby, która musi przyjąć zaproszenie, a potem kliknij „Utwórz link z zaproszeniem”. Link jest pokazywany raz, działa raz i wygasa po 7 dniach; „Cofnij” go anuluje. Zaproszona osoba otwiera go po zalogowaniu do quickpay i klika „Dołącz do zespołu”." },
      {
        type: "table",
        head: ["Rola", "Co może"],
        rows: [
          ["Administrator", "Sprzedaż, zwroty, „Eksportuj CSV” i zaplanowane eksporty, partnerzy, strony, ustawienia płatności i webhooki."],
          ["Programista", "Strony, przyciski płatności, kody rabatowe, ustawienia płatności i webhooki oraz podgląd sprzedaży."],
          ["Wsparcie", "Podgląd sprzedaży i partnerów, ponowne dostarczanie zamówień z Discorda, podgląd i ponawianie webhooków. Bez zwrotów."],
          ["Podgląd", "Podgląd sprzedaży i partnerów oraz „Eksportuj CSV”."],
        ],
      },
      {
        type: "list",
        items: [
          "Tylko Ty jako właściciel widzisz wypłaty, Stripe, rozliczenia, plany, napiwki, serwery Discord i ustawienia konta, dodajesz i usuwasz strony oraz zarządzasz zespołem.",
          "Członkowie przełączają się między swoim kontem a Twoim u góry panelu. Baner pokazuje, na czyim koncie pracują.",
          "Role są sprawdzane po stronie serwera przy każdym żądaniu. Zmiana roli lub usunięcie kogoś z zespołu działa od jego następnego kliknięcia.",
          "Sekret podpisu strony nie jest przypisany do osoby: ktoś, kto mógł go zobaczyć (Administrator lub Programista), nadal go zna po usunięciu z zespołu. Kliknij „Wygeneruj nowy sekret” w zakładce „Webhook” strony i zaktualizuj swój serwer.",
          `Pro ma ${QP.PRO.teamMembers} ${plural(QP.PRO.teamMembers, ["miejsce", "miejsca", "miejsc"])} w zespole, a Network ${QP.NETWORK.teamMembers} ${plural(QP.NETWORK.teamMembers, ["miejsce", "miejsca", "miejsc"])}. Otwarte zaproszenia też zajmują miejsca.`,
          "„Ostatnia aktywność zespołu” pokazuje zaproszenia, dołączenia, zmiany ról, usunięcia i zwroty wykonane przez członków. Wpisy są przechowywane przez rok.",
          "Członek może w każdej chwili opuścić zespół na stronie „Zespół”.",
        ],
      },
    ],
  },
  {
    section: "Konto",
    slug: "account",
    title: "Konto i dane",
    summary: "Twój plan, Twoje dane i usuwanie konta.",
    blocks: [
      { type: "p", text: "Strona „Konto” pokazuje Twój PLAN (Free, Pro lub Network): w planie Free oba płatne plany z przyciskami „Wybierz Pro” i „Wybierz Network”, w płatnym planie „Przejdź na Network” lub „Przejdź na Pro” oraz „Zarządzaj planem”. Jest tam też sekcja „Stripe i sesja” z przyciskami „Zarządzaj w Stripe” (lub „Połącz Stripe”) i „Wyloguj się”. Niżej sekcja ROZLICZENIA zawiera rachunki za plan, dokumenty z prowizjami platformy i korekty oraz „Dane rozliczeniowe” (zobacz „Faktury i potwierdzenia”)." },
      { type: "h", text: "Pobierz swoje dane" },
      { type: "p", text: "„Pobierz dane” zapisuje wszystko, co jest przechowywane o Twoim koncie w quickpay i quickshop, w jednym pliku JSON, `quickpay-data.json`: serwery, strony z ich przyciskami płatności i stronami produktów, sprzedaż, sklepy, zamówienia i zakupy, Twoje plany subskrypcji i subskrybentów, kody rabatowe stron i ich użycia, Twoich partnerów z ich prowizjami i wypłatami, Twoje zbiórki i otrzymane napiwki z imionami i wiadomościami, subskrypcje, za które płacisz, oraz napiwki przekazane przez Ciebie. Adresy nakładek i alertów są pomijane, bo działają jak hasła. Jeśli sprzedawca dodał Cię jako partnera, plik zawiera też Twój kod, prowizję i wypłaty, bez kupujących, od których pochodzą." },
      { type: "h", text: "Usuwanie konta" },
      { type: "p", text: "W sekcji STREFA ZAGROŻENIA przycisk „Usuń konto” usuwa jednocześnie Twoje konto w quickpay i quickshop. Najpierw rozwiąż wszystko, co jest wymienione w sekcji „Zanim usuniesz konto”:" },
      {
        type: "table",
        head: ["Blokada", "Jak ją usunąć"],
        rows: [
          ["Otrzymujesz wypłaty z serwera Discord", "Przekaż wypłaty innemu kontu albo poproś właściciela serwera, aby je przejął."],
          ["Masz sklep w quickshop", "Najpierw usuń sklep w quickshop."],
          ["Twój płatny plan jest nadal aktywny", "Anuluj go przyciskiem „Zarządzaj planem”; konto usuniesz po zakończeniu subskrypcji."],
          ["Sprzedaż z otwartym sporem w Stripe", "Poczekaj, aż Stripe zamknie spór."],
          ["Zlecenia wypłaty nadal czekają", "Poczekaj, aż zostaną wypłacone lub odrzucone."],
          ["Strona ma nadal aktywną subskrypcję", "Najpierw anuluj subskrypcję strony."],
          ["Członkowie serwera nadal płacą Ci za subskrypcję roli", "Anuluj ich subskrypcje w zakładce „Subskrypcje” każdego serwera (blokada zawiera link do niej). Stripe obciąża ich do końca subskrypcji, więc anuluj je od razu albo na koniec okresu i wróć, gdy się zakończą."],
        ],
      },
      { type: "p", text: "Subskrypcje, za które płacisz jako członek serwera, nie blokują usunięcia, ale usunięcie konta ich nie anuluje: odnawiają się u sprzedawcy, dopóki nie anulujesz ich poleceniem `/subscriptions` na serwerze. Strona przypomina o tym, jeśli takie masz." },
      { type: "p", text: "Następnie wpisz wyświetloną frazę (`DELETE <your Discord username>`) i kliknij „Usuń na zawsze”. Jeśli od logowania minęło ponad 10 minut, quickpay najpierw poprosi Cię o ponowne zalogowanie przez Discord." },
      {
        type: "list",
        items: [
          "Usuwane od razu: powiązanie logowania przez Discord i jego tokeny, wszystkie sesje w quickpay i quickshop, klucze API wtyczki, członkostwa w sklepach innych osób, zaproszenia do sklepów, oczekujące powiadomienia oraz Twoja nazwa, e-mail, awatar i nazwa użytkownika Discord. Nazwy stron, webhooki i adresy powrotu zostają wyczyszczone, a Twoje przyciski płatności przestają sprzedawać.",
          "Zachowywane, bez Twojej nazwy i e-maila: sprzedaż, zamówienia, zwroty, spory, historia przekazań wypłat i zlecenia wypłat, bo wymagają tego przepisy rachunkowe i podatkowe oraz zasady obciążeń zwrotnych. Pozostają powiązane z anonimowym numerem konta i Twoimi identyfikatorami Stripe, aby późne zwroty i spory nadal działały.",
          "Samo konto Stripe nie jest zamykane. Zamknij je w Stripe, jeśli już go nie potrzebujesz.",
        ],
      },
    ],
  },
  {
    section: "Konto",
    slug: "buyers",
    title: "Dla kupujących",
    summary: "Jak zapłacić, gdzie znaleźć zakup i gdzie szukać pomocy.",
    blocks: [
      { type: "p", text: "Kupujesz od sprzedawcy prowadzącego serwer lub stronę, który odpowiada za zakup i jego dostarczenie. quickpay obsługuje proces płatności, a Stripe przetwarza samą płatność; quickpay nigdy nie widzi Twojej karty." },
      {
        type: "list",
        items: [
          "Na Discordzie wszystkie Twoje zakupy z danego serwera znajdziesz w `/purchases` na tym serwerze, razem z kodami i wiadomością od sprzedawcy.",
          "Jeśli link do płatności wygasł, nie pobrano żadnej opłaty. Użyj ponownie `/buy`, aby dostać nowy.",
          "Role kupione na określony czas wygasają w podanym dniu, a bot wysyła Ci wtedy wiadomość prywatną.",
          "Subskrypcje odnawiają się automatycznie. Aby zmienić kartę, zobaczyć faktury lub anulować subskrypcję, użyj `/subscriptions` na serwerze albo „Zarządzaj subskrypcją” w otrzymanej wiadomości prywatnej. Po anulowaniu rola zostaje do końca opłaconego okresu.",
          "Potwierdzenie płatności od Stripe, a także faktura, jeśli sprzedawca je wystawia, pochodzą z konta Stripe sprzedawcy. Na Discordzie wiadomość prywatna od bota po zakupie ma przyciski do obu. W sprawie faktury z danymi Twojej firmy, zwrotów, problemów z dostawą lub pytań o zakup skontaktuj się ze sprzedawcą: z administracją serwera lub obsługą strony.",
        ],
      },
    ],
  },
];
