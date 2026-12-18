const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} obserwujących",
  "{count} followers#one":
    "{count} obserwujący",
  "{count} followers#few":
    "{count} obserwujących",
  "Kind":
    "Rodzaj",
  "The site did not answer.":
    "Strona nie odpowiedziała.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "Wtyczka próbowała połączyć się z adresem, którego nie podała, więc Harbor ją zatrzymał.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "Ta strona wymaga zalogowania. Harbor nie może logować się do serwisów wideo.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "Strona chce sprawdzić, czy jesteś człowiekiem. Harbor nie może tego zrobić.",
  "The site has an age limit on this and wants you to sign in.":
    "Ta strona ma ograniczenie wiekowe i wymaga zalogowania.",
  "The site says this is not available.":
    "Strona twierdzi, że to jest niedostępne.",
  "This plugin can't do that.":
    "Ta wtyczka tego nie potrafi.",
  "This list has been open for a while. Load it again to go on.":
    "Ta lista jest otwarta od dawna. Wczytaj ją ponownie, aby kontynuować.",
  "The plugin took too long, so Harbor stopped it.":
    "Wtyczka działała zbyt długo, więc Harbor ją zatrzymał.",
  "The plugin stopped working. Try again, or check for an update.":
    "Wtyczka przestała działać. Spróbuj ponownie lub sprawdź aktualizacje.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "Wtyczka nie mogła odczytać strony. Strona mogła się zmienić lub ją zablokować.",
  "That did not work. Try again.":
    "To się nie udało. Spróbuj ponownie.",
  "That is not a web address.":
    "To nie jest adres internetowy.",
  "Nothing usable came back from that address.":
    "Z tego adresu nie wróciło nic użytecznego.",
  "That address is not a Grayjay plugin or a list of them.":
    "Ten adres nie jest wtyczką Grayjay ani listą wtyczek.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "Wtyczka nie zgadza się ze swoim podpisem. Ktoś mógł ją zmienić, więc Harbor jej nie dodał.",
  "This plugin needs something Harbor does not have: {name}.":
    "Ta wtyczka potrzebuje czegoś, czego Harbor nie ma: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} jest już dodany z innego źródła. Najpierw go usuń, jeśli chcesz dodać ten.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "Ta strona działa tylko w prawdziwej przeglądarce, więc Harbor nie może jej odtworzyć.",
  "This video is copy protected, so Harbor can't play it.":
    "Ten film jest chroniony przed kopiowaniem, więc Harbor nie może go odtworzyć.",
  "This video comes in a form Harbor's player can't open yet.":
    "Ten film jest w formie, której odtwarzacz Harbor jeszcze nie otworzy.",
  "The site gave no video to play here.":
    "Strona nie dała tu żadnego filmu do odtworzenia.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} jest aktualny.",
  "Added {name}. It is under Video sites in the menu.":
    "Dodano {name}. Znajdziesz go w menu, w sekcji Serwisy wideo.",
  "Remove {name} from Harbor?":
    "Usunąć {name} z Harbor?",
  "Add a video site":
    "Dodaj serwis wideo",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Wklej link do wtyczki Grayjay lub do listy wtyczek. Harbor pokaże, co może robić, i niczego nie doda, dopóki się nie zgodzisz.",
  "Plugin link":
    "Link do wtyczki",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harbor nie ma własnych serwisów. Logowanie do serwisów tu nie działa, więc widać tylko to, co każdy zobaczy bez konta.",
  "In that list":
    "Na tej liście",
  "You already have everything in it.":
    "Masz już wszystko, co w niej jest.",
  "Your video sites":
    "Twoje serwisy wideo",
  "No video sites yet":
    "Nie ma jeszcze serwisów wideo",
  "Once you add one, Video sites appears in the menu.":
    "Gdy jakiś dodasz, w menu pojawią się Serwisy wideo.",
  "version {n}":
    "wersja {n}",
  "version {n} is ready":
    "wersja {n} jest gotowa",
  "Check for update":
    "Sprawdź aktualizacje",
  "Browse, search and play from the sites you added.":
    "Przeglądaj, szukaj i odtwarzaj z dodanych serwisów.",
  "Open Video sites":
    "Otwórz Serwisy wideo",
  "Any address on the internet":
    "Dowolny adres w internecie",
  "{host} and everything under it":
    "{host} i wszystko pod nim",
  "The plugin is signed, and the signature fits.":
    "Wtyczka jest podpisana, a podpis się zgadza.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "Wtyczka nie jest podpisana, więc Harbor nie wie, czy ktoś ją zmienił.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Może uruchamiać kod pobrany z tych adresów. Ten kod zostaje zamknięty razem z wtyczką.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "Nie widzi Twoich plików, kont ani reszty Harbor.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor nie może logować się do serwisów wideo, więc części wymagające konta nie zadziałają.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "Strona może poprosić o sprawdzenie, czy jesteś człowiekiem. Harbor nie może tego zrobić, więc na tym się kończy.",
  "Update {name}?":
    "Zaktualizować {name}?",
  "Add {name}?":
    "Dodać {name}?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor tego nie stworzył i nie sprawdził. Kontynuuj tylko, jeśli ufasz autorom.",
  "Made by":
    "Autor",
  "It does not say":
    "Nie podano",
  "Comes from":
    "Pochodzi z",
  "What it says":
    "Co podaje",
  "New addresses it may contact":
    "Nowe adresy, z którymi może się łączyć",
  "Addresses it may contact":
    "Adresy, z którymi może się łączyć",
  "The plugin said: {message}":
    "Wtyczka podała: {message}",
  "1 view":
    "1 wyświetlenie",
  "Opens in your browser":
    "Otwiera się w przeglądarce",
  "{count} likes":
    "{count} polubień",
  "{count} likes#one":
    "{count} polubienie",
  "{count} likes#few":
    "{count} polubienia",
  "No comments.":
    "Brak komentarzy.",
  "Video site":
    "Serwis wideo",
  "Manage sites":
    "Zarządzaj serwisami",
  "This site has nothing on its home page. Try a search.":
    "Ta strona nie ma nic na stronie głównej. Spróbuj wyszukać.",
  "Nothing found for {query}.":
    "Nic nie znaleziono dla: {query}.",
  "Results for {q}":
    "Wyniki dla: {q}",
  "Channels":
    "Kanały",
  "Video sites":
    "Serwisy wideo",
};

export default videoSites;
