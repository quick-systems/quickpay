// The Polish seller guide in /docs?lang=pl: the same articles as seller-guide.js. General guidance, not legal or tax advice.

export const SELLER_GUIDE_PL = [
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-account",
    title: "Zadbaj o swoje konto Stripe",
    summary: "To Ty jesteś sprzedawcą: czego oczekuje od Ciebie Stripe.",
    blocks: [
      { type: "p", text: "Każda płatność trafia na Twoje własne konto Stripe, więc to Ty jesteś sprzedawcą: na wyciągu kupującego widać Twoją firmę, potwierdzenie od Stripe przychodzi od Ciebie, a zwroty, spory i opłaty za nie schodzą z salda Twojego konta Stripe. quickpay obsługuje płatność i dostarcza zamówienia, ale konto jest Twoje i to Ty odpowiadasz za jego dobrą opinię." },
      {
        type: "list",
        items: [
          "Dokończ weryfikację i dbaj o aktualne dane. Gdy Stripe prosi o dodatkowe informacje, strona „Wypłaty” pokazuje „Konfiguracja niedokończona”, a Stripe wysyła Ci e-mail. Dopóki nie odpowiesz, Stripe może wstrzymać płatności lub wypłaty.",
          "Opisz, co naprawdę sprzedajesz. Stripe ocenia konta na podstawie opisu działalności i strony internetowej, więc podaj nazwę swojego serwera Discord lub strony i rodzaj towarów, na przykład „Role na Discordzie i rangi na serwerze gry”.",
          "Daj kupującym możliwość kontaktu: e-mail do obsługi lub kanał na Discordzie w publicznych danych konta Stripe oraz krótkie zasady zwrotów tam, gdzie ludzie kupują.",
          "W ustawieniach Stripe wpisz rozpoznawalny opis na wyciągu (statement descriptor). Dzięki temu kupujący rozpoznają obciążenie na swoim wyciągu, zamiast je kwestionować.",
          "Zanim zaczniesz sprzedawać coś nietypowego, sprawdź w Stripe listę działalności zakazanych i objętych ograniczeniami. Są na niej między innymi waluta lub przedmioty z gry, której nie prowadzisz, oraz gry losowe, na przykład płatne losowania lub rozdania z nagrodą.",
          "Spodziewaj się pytań, gdy Twoja sprzedaż nagle wzrośnie, na przykład po dużej premierze. Szybka odpowiedź dla Stripe pozwala uniknąć przerw w wypłatach.",
          "Trzymaj na saldzie Stripe tyle, żeby starczyło na zwroty. Jeśli saldo spadnie poniżej zera, Stripe pobierze brakującą kwotę z kolejnych płatności, a jeśli może, także z Twojego konta bankowego.",
          "Włącz uwierzytelnianie dwuskładnikowe na kontach Stripe i Discord. Do zespołu w Stripe dodawaj tylko osoby, którym ufasz.",
        ],
      },
      { type: "note", text: "O weryfikacji, kontrolach konta i wypłatach decyduje Stripe. quickpay nie może ich przyspieszyć ani zmienić decyzji Stripe. Z pomocą techniczną Stripe skontaktujesz się w panelu Stripe." },
    ],
  },
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-payment-methods",
    title: "Metody płatności",
    summary: "Które metody płatności włączyć i gdzie.",
    blocks: [
      { type: "p", text: "quickpay nigdy sam nie wybiera metod płatności. Każda płatność, na Discordzie i na Twoich stronach, oferuje to, co jest włączone na Twoim koncie Stripe, a Stripe pokazuje każdemu kupującemu te metody, które pasują do waluty ceny, kwoty i kraju kupującego. Sekcja „Jak kupujący mogą płacić” na stronie „Wypłaty” pokazuje, co jest włączone." },
      {
        type: "steps",
        items: [
          "Na stronie „Wypłaty” kliknij „Włącz więcej w Stripe”. Otworzy się Settings, Payment methods w Twoim panelu Stripe. Jeśli widzisz tam więcej niż jedną konfigurację, wybierz tę dla quickpay.",
          "Włącz metody, z których korzystają Twoi kupujący. Zanim metoda zacznie działać, Stripe może poprosić o dodatkowe informacje. Do tego czasu quickpay pokazuje ją jako „Włączone, czekają na Stripe”.",
          "Ustal cenę w walucie, której wymaga metoda. Metoda, która nie obsługuje waluty produktu, po prostu się przy nim nie pojawi.",
        ],
      },
      {
        type: "table",
        head: ["Metoda", "Warto wiedzieć"],
        rows: [
          ["Karty, Apple Pay, Google Pay, Link", "Apple Pay i Google Pay działają razem z kartami. Na Twoich stronach wymagają domeny zarejestrowanej na Twoim koncie Stripe. quickpay rejestruje ją przy pierwszej płatności."],
          ["BLIK, Przelewy24", "Popularne w Polsce. BLIK przyjmuje tylko ceny w PLN. Zwroty nie są natychmiastowe: zwrot BLIK może potrwać do dwóch godzin, zanim dotrze do banku kupującego."],
          ["iDEAL | Wero, Bancontact, EPS", "Płatności bankowe popularne w Holandii, Belgii i Austrii, dla cen w EUR."],
          ["Klarna i inne płatności odroczone", "Kupujący płaci dostawcy później, a Ty dostajesz pieniądze jak zwykle. O sporach decyduje dostawca."],
          ["Polecenie zapłaty SEPA i inne polecenia zapłaty", "Pieniądze docierają po kilku dniach. quickpay dostarcza zamówienie, gdy Stripe potwierdzi płatność, a mimo to bank kupującego może jeszcze cofnąć polecenie zapłaty."],
          ["PayPal", "Niedostępny w płatnościach quickpay: Stripe nie oferuje PayPala dla płatności przyjmowanych bezpośrednio na koncie sprzedawcy."],
        ],
      },
      { type: "note", text: "Metody bankowe i portfele przenoszą kupującego na stronę jego banku i z powrotem. Jeśli tam anuluje, okno płatności na Twojej stronie pokaże „Płatność anulowana” z przyciskiem „Spróbuj ponownie” i nic nie zostanie pobrane." },
    ],
  },
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-refunds",
    title: "Zwroty",
    summary: "Kiedy zwracać pieniądze i ile to kosztuje.",
    blocks: [
      { type: "p", text: "Zwrot prawie zawsze wychodzi taniej niż spór: spór kosztuje dodatkową opłatę oprócz samej płatności i działa na niekorzyść Twojego konta, a zwrot nie. Jeśli kupujący nie dostał tego, za co zapłacił, albo ewidentnie się pomylił, szybko zwróć pieniądze. W artykule Zwroty i spory przeczytasz, co zwrot robi z rolami, kodami i webhookami." },
      {
        type: "list",
        items: [
          "Zwracaj pieniądze na stronie „Sprzedaż”, w zakładce „Zamówienia” serwera albo w panelu Stripe. quickpay zauważa także zwroty zrobione w Stripe.",
          "Przy zwrocie Stripe nie oddaje swojej opłaty za obsługę płatności. quickpay zwraca swoją prowizję platformy, jeśli płatność ją zawierała.",
          "Pieniądze schodzą z salda Twojego konta Stripe. Gdy saldo jest za niskie, zwrot na kartę czeka, aż saldo go pokryje. Zwroty przy innych metodach się nie udają i musisz oddać kupującemu pieniądze w inny sposób.",
          "Zwrot na kartę zwykle pojawia się u kupującego w ciągu 5 do 10 dni roboczych, zależnie od banku. Przy metodach bankowych, takich jak BLIK, pieniądze wracają na konto bankowe.",
          "Rzadko zwrot się nie udaje, na przykład na zamknięte konto bankowe. Stripe oddaje wtedy pieniądze na Twoje saldo i pokazuje w panelu zwrot jako nieudany, a Ty musisz oddać kupującemu pieniądze w inny sposób. W quickpay sprzedaż pozostaje oznaczona jako zwrócona.",
          "Dostarczonego kodu nie da się cofnąć. Ustal zasady dla kluczy i plików do pobrania, zanim zaczniesz je sprzedawać.",
        ],
      },
      { type: "h", text: "Napisz zasady zwrotów" },
      { type: "p", text: "Napisz, co i kiedy można zwrócić, na przykład „Role można zwrócić w ciągu 14 dni, jeśli nie były używane”, i pokaż to tam, gdzie ludzie kupują: w opisie produktu, w przypiętej wiadomości albo na swojej stronie. Jasne zasady pomagają kupującym, a jeśli kupujący mimo to zakwestionuje płatność, są dowodem." },
      { type: "note", text: "Prawo konsumenckie w kraju kupującego może dawać mu prawa wykraczające poza Twoje zasady, na przykład prawo do odstąpienia od zakupu przez internet. Sprawdź przepisy, które Cię dotyczą." },
    ],
  },
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-disputes",
    title: "Spory i obciążenia zwrotne",
    summary: "Co się dzieje, gdy kupujący kwestionuje płatność, i jak odpowiedzieć.",
    blocks: [
      { type: "p", text: "Spór, czyli obciążenie zwrotne (chargeback), to prośba kupującego do jego banku o cofnięcie płatności. Stripe od razu pobiera z Twojego salda kwestionowaną kwotę i zwykle opłatę za spór, powiadamia Cię e-mailem i w panelu oraz wyznacza termin na odpowiedź. quickpay wstrzymuje wszystko, czego jeszcze nie dostarczono w ramach zamówienia, i publikuje alert „Spory”." },
      {
        type: "steps",
        items: [
          "Otwórz spór w Payments, Disputes w panelu Stripe i zanotuj powód oraz termin, zwykle od 7 do 21 dni. Niektóre spory zaczynają się jako zapytanie (inquiry) lub wczesne ostrzeżenie o oszustwie (early fraud warning). Na nie też odpowiedz.",
          "Zdecyduj. Jeśli kupujący ma rację, zaakceptuj spór: spór zamyka się od razu i później nie możesz już wysłać dowodów. Dopóki spór jest otwarty, nie możesz osobno zwrócić płatności.",
          "W przeciwnym razie zbierz dowody, które odpowiadają na podany powód, i nic więcej. Banki czytają mnóstwo sporów, więc najlepiej działa krótko, rzeczowo i w kolejności zdarzeń.",
          "Wyślij je raz, przed terminem. Stripe od razu przekazuje odpowiedź i potem nie możesz jej edytować ani dodać plików, więc połącz wszystkie dowody jednego rodzaju w jeden plik.",
          "Poczekaj na bank. Decyzja zwykle zajmuje od 2 do 3 miesięcy. Gdy wygrasz, pieniądze wracają, a quickpay zdejmuje wstrzymanie. Gdy przegrasz, zamówienie kończy się tak jak przy zwrocie.",
        ],
      },
      { type: "h", text: "Dowody dla Discorda i produktów cyfrowych" },
      {
        type: "list",
        items: [
          "Dane sprzedaży ze strony „Sprzedaż” lub z zakładki „Zamówienia”: data, kwota, produkt, e-mail i ID użytkownika Discord kupującego, status dostarczenia oraz to, kiedy nastąpiło.",
          "Dowód, że kupujący korzystał z tego, co kupił: wiadomości, które napisał na płatnym kanale, jego aktywność po zakupie, aktywowany klucz.",
          "Twoja rozmowa z kupującym, zasady zwrotów, które widział, i opis produktu.",
          "Przy zarzucie „nie rozpoznaję tej płatności” lub oszustwa: wszystko, co łączy kupującego z płatnością, na przykład ten sam e-mail lub to samo konto Discord, z którego wcześniej kupowano bez sporu.",
        ],
      },
      { type: "p", text: "Organizacje kartowe śledzą, jaka część Twoich płatności kończy się sporem. Stripe uznaje odsetek sporów powyżej 0,75% za nadmierny, a nagły skok może narobić kłopotów jeszcze wcześniej. Liczy się każdy spór, wygrany czy przegrany, więc zapobieganie sporom jest ważniejsze niż ich wygrywanie." },
      { type: "note", text: "PayPal, Klarna i niektóre metody bankowe mają własne zasady i terminy sporów. Kieruj się terminem, który Stripe pokazuje przy każdym sporze." },
    ],
  },
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-fraud",
    title: "Oszustwa, Radar i 3D Secure",
    summary: "Trzymaj kradzione karty z dala od swojego sklepu.",
    blocks: [
      { type: "p", text: "Produkty cyfrowe przyciągają kradzione karty, bo są dostarczane natychmiast. Prawdziwy posiadacz karty zgłasza potem spór z powodu oszustwa, a Ty tracisz pieniądze i płacisz opłatę za spór." },
      {
        type: "list",
        items: [
          "Stripe Radar sprawdza każdą płatność kartą na Twoim koncie według domyślnych reguł. W panelu Stripe Radar pokazuje ryzyko każdej płatności i pozwala ją przejrzeć lub zablokować. Własne reguły zależą od Twojego planu Radar.",
          "Płatności, które Radar kieruje do sprawdzenia, są opłacane i dostarczane jak wszystkie inne. Regularnie przeglądaj kolejkę płatności do sprawdzenia w Stripe i zwracaj pieniądze za wszystko, czemu nie ufasz.",
          "3D Secure prosi bank kupującego o potwierdzenie płatności, na przykład w aplikacji bankowej. Stripe Checkout uruchamia tę weryfikację zawsze, gdy wymaga tego bank lub prawo, a reguły Radar mogą jej wymagać częściej. Stratę ze sporu o oszustwo przy płatności, która przeszła 3D Secure, zwykle ponosi bank, a nie Ty, ale nigdy nie jest to gwarantowane.",
          "Wczesne ostrzeżenie o oszustwie (early fraud warning) oznacza, że bank, który wydał kartę, już podejrzewa oszustwo. Natychmiastowy zwrot niewielkiej płatności zwykle kosztuje mniej niż spór, który zazwyczaj po nim następuje.",
          "Zwracaj uwagę na wiele nieudanych płatności z rzędu, wiele zakupów z nowych kont naraz albo jednego kupującego, który płaci kilkoma kartami. quickpay ogranicza, jak szybko jeden kupujący może rozpoczynać kolejne płatności.",
        ],
      },
      { type: "note", text: "Niczego nie dostarczaj, dopóki płatność nie pojawi się na stronie „Sprzedaż”. quickpay dostarcza zamówienie dopiero wtedy, gdy Stripe potwierdzi wpływ pieniędzy, więc zrzut ekranu czy wiadomość „płatność wysłana” niczego nie dowodzą." },
    ],
  },
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-discord",
    title: "Sprzedaż na Discordzie",
    summary: "Co sprzedawać, dostarczanie ról i oszustwa, na które trzeba uważać.",
    blocks: [
      { type: "h", text: "Co sprzedawać" },
      {
        type: "list",
        items: [
          "Role, które odblokowują kanały, przywileje lub wsparcie, role czasowe dające dostęp na wzór subskrypcji, klucze licencyjne i linki do pobrania przez unikalne kody lub wiadomość z dostawą.",
          "W opisie produktu napisz dokładnie, co daje rola. Samo „VIP” prowokuje spory, a „VIP: kanały #vip i kolorowy nick przez 30 dni” już nie.",
          "Przestrzegaj Warunków korzystania z usługi i Wytycznych dla społeczności Discorda oraz listy działalności objętych ograniczeniami w Stripe. Jeśli Discord usunie Twój serwer, kupujący stracą to, za co zapłacili.",
        ],
      },
      { type: "h", text: "Dostarczanie ról" },
      {
        type: "list",
        items: [
          "Przeciągnij rolę quickpay nad wszystkie role, które sprzedajesz, i nigdy nie sprzedawaj roli z uprawnieniami administracyjnymi. Bot takich ról nie sprzeda.",
          "Zanim ogłosisz produkt, sam użyj `/buy`, żeby zobaczyć panel, i obserwuj pierwszą prawdziwą sprzedaż w zakładce „Zamówienia”, aż zobaczysz przy niej „Dostarczone”.",
          "Trzymaj uprawnienia płatnej roli w jednym miejscu. Jeśli później dasz tej roli więcej, dostaną to też wszyscy wcześniejsi kupujący.",
          "Poproś kupujących, żeby mieli otwarte wiadomości prywatne na serwerze albo używali `/purchases`, gdzie kody i wiadomości zostają.",
        ],
      },
      { type: "h", text: "Na jakie oszustwa uważać" },
      {
        type: "list",
        items: [
          "Fałszywe zrzuty ekranu płatności albo „Zapłaciłem, daj mi rolę”. Liczą się tylko strony „Sprzedaż” i „Zamówienia”.",
          "Osoby podszywające się pod innych, które piszą do członków Twojego serwera w wiadomościach prywatnych i wysyłają własne linki do płatności. Powiedz członkom, że płatność zaczyna się tylko od `/buy`, otwiera `quickpay.kotelek.dev`, a potem stronę płatności Stripe.",
          "Kupujący, który dostaje dostęp, a potem otwiera spór. Zachowuj dowody wymienione w artykule Spory i obciążenia zwrotne, a gdy ktoś zamiast tego poprosi o zwrot, zrób go szybko.",
          "Przejęte konta administracji, przez które ktoś zmienia produkty lub wypłaty. Używaj uwierzytelniania dwuskładnikowego, dawaj uprawnienie Zarządzanie serwerem tylko osobom, które go potrzebują, i obserwuj zmiany wypłat w zakładce „Ustawienia”.",
        ],
      },
      { type: "note", text: "Nigdy nie proś nikogo o dane karty na Discordzie i nigdy nie przyjmuj płatności poza stroną płatności. Płatności poza Stripe nie są rejestrowane, dostarczane ani chronione." },
    ],
  },
  {
    section: "Poradnik sprzedawcy",
    slug: "seller-taxes",
    title: "Podatki",
    summary: "To Ty jesteś sprzedawcą, także dla celów podatkowych. Sprawdź lokalne przepisy.",
    blocks: [
      { type: "p", text: "Płatności trafiają na Twoje konto Stripe, więc to Ty jesteś sprzedawcą przy każdej sprzedaży, także dla celów podatkowych. quickpay nie dolicza podatku do Twoich płatności i nie składa za Ciebie żadnych deklaracji. Ta strona wyjaśnia ogólne zasady. Nie jest poradą prawną ani podatkową, a przepisy zależą od tego, gdzie mieszkasz i gdzie są Twoi kupujący." },
      {
        type: "list",
        items: [
          "Wielu sprzedawców to osoby prywatne bez firmy. Stripe przyjmuje konta osób fizycznych, ale w większości krajów regularna sprzedaż jest przychodem, a regularne sprzedawanie może zostać uznane za działalność gospodarczą, którą trzeba zarejestrować.",
          "Podatek dochodowy: to, co zarabiasz na sprzedaży, zwykle podlega opodatkowaniu, nawet jeśli to niewielkie kwoty. Zapisuj zarobki od pierwszej sprzedaży.",
          "VAT i podatek od sprzedaży: w wielu krajach od towarów i usług cyfrowych pobiera się VAT, GST lub podatek od sprzedaży (sales tax), czasem od pierwszej sprzedaży, czasem dopiero po przekroczeniu rocznego progu, a czasem według kraju kupującego, a nie Twojego.",
          "Faktury: w niektórych krajach sprzedaż wymaga faktury, zwłaszcza sprzedaż firmom. Opcja „Faktury dla kupujących” na stronie „Wypłaty” sprawia, że Stripe wystawia fakturę do każdej płatności, z danymi firmy kupującego, jeśli je poda.",
          "Dokumentacja: zachowuj eksport CSV ze strony „Sprzedaż” i raporty Stripe (płatności, opłaty, zwroty i wypłaty). Opłaty Stripe i prowizja platformy quickpay to koszty działalności, które być może uda Ci się odliczyć.",
          "Stripe może zgłaszać wartość Twoich płatności organom podatkowym, gdy wymaga tego prawo, i może poprosić Cię o numer identyfikacji podatkowej.",
        ],
      },
      { type: "note", text: "Zanim zaczniesz sprzedawać regularnie, zapytaj lokalny urząd skarbowy lub doradcę podatkowego, co Cię dotyczy: czy musisz się zarejestrować, jakie podatki naliczać i jaką dokumentację prowadzić. Stripe Tax potrafi obliczać podatek na Twoim koncie Stripe, ale płatności quickpay z niego nie korzystają." },
    ],
  },
];
