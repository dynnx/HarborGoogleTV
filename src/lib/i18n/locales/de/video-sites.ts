const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} Follower",
  "{count} followers#one":
    "{count} Follower",
  "Kind":
    "Art",
  "The site did not answer.":
    "Die Seite hat nicht geantwortet.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "Das Plugin wollte eine Adresse aufrufen, die es nicht angegeben hat, deshalb hat Harbor es gestoppt.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "Die Seite verlangt dafür eine Anmeldung. Harbor kann sich nicht bei Videoseiten anmelden.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "Die Seite will prüfen, ob du ein Mensch bist. Harbor kann diese Prüfung nicht durchführen.",
  "The site has an age limit on this and wants you to sign in.":
    "Die Seite hat dafür eine Altersgrenze und verlangt eine Anmeldung.",
  "The site says this is not available.":
    "Die Seite sagt, dass das nicht verfügbar ist.",
  "This plugin can't do that.":
    "Das kann dieses Plugin nicht.",
  "This list has been open for a while. Load it again to go on.":
    "Diese Liste ist schon eine Weile offen. Lade sie neu, um fortzufahren.",
  "The plugin took too long, so Harbor stopped it.":
    "Das Plugin hat zu lange gebraucht, deshalb hat Harbor es gestoppt.",
  "The plugin stopped working. Try again, or check for an update.":
    "Das Plugin funktioniert nicht mehr. Versuche es erneut oder suche nach einem Update.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "Das Plugin konnte die Seite nicht lesen. Vielleicht wurde sie geändert oder blockiert.",
  "That did not work. Try again.":
    "Das hat nicht geklappt. Versuche es erneut.",
  "That is not a web address.":
    "Das ist keine Webadresse.",
  "Nothing usable came back from that address.":
    "Von dieser Adresse kam nichts Brauchbares zurück.",
  "That address is not a Grayjay plugin or a list of them.":
    "Diese Adresse ist weder ein Grayjay-Plugin noch eine Liste davon.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "Das Plugin passt nicht zu seiner Signatur. Jemand hat es möglicherweise verändert, deshalb hat Harbor es nicht hinzugefügt.",
  "This plugin needs something Harbor does not have: {name}.":
    "Dieses Plugin braucht etwas, das Harbor nicht hat: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} ist bereits von jemand anderem hinzugefügt. Entferne es zuerst, wenn du dieses möchtest.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "Diese Seite funktioniert nur in einem echten Webbrowser, deshalb kann Harbor sie nicht abspielen.",
  "This video is copy protected, so Harbor can't play it.":
    "Dieses Video ist kopiergeschützt, deshalb kann Harbor es nicht abspielen.",
  "This video comes in a form Harbor's player can't open yet.":
    "Dieses Video hat ein Format, das der Player von Harbor noch nicht öffnen kann.",
  "The site gave no video to play here.":
    "Die Seite hat hier kein Video zum Abspielen geliefert.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} ist auf dem neuesten Stand.",
  "Added {name}. It is under Video sites in the menu.":
    "{name} hinzugefügt. Du findest es im Menü unter Videoseiten.",
  "Remove {name} from Harbor?":
    "{name} aus Harbor entfernen?",
  "Add a video site":
    "Videoseite hinzufügen",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Füge den Link eines Grayjay-Plugins oder einer Liste davon ein. Harbor zeigt dir, was es darf, und fügt nichts hinzu, bevor du zustimmst.",
  "Plugin link":
    "Plugin-Link",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harbor bringt keine eigenen Seiten mit. Die Anmeldung bei einer Seite funktioniert hier nicht, deshalb erscheint nur, was jeder ohne Konto sehen kann.",
  "In that list":
    "In dieser Liste",
  "You already have everything in it.":
    "Du hast bereits alles davon.",
  "Your video sites":
    "Deine Videoseiten",
  "No video sites yet":
    "Noch keine Videoseiten",
  "Once you add one, Video sites appears in the menu.":
    "Sobald du eine hinzufügst, erscheinen Videoseiten im Menü.",
  "version {n}":
    "Version {n}",
  "version {n} is ready":
    "Version {n} ist bereit",
  "Check for update":
    "Nach Updates suchen",
  "Browse, search and play from the sites you added.":
    "Stöbere, suche und spiele Inhalte von den Seiten ab, die du hinzugefügt hast.",
  "Open Video sites":
    "Videoseiten öffnen",
  "Any address on the internet":
    "Jede Adresse im Internet",
  "{host} and everything under it":
    "{host} und alles darunter",
  "The plugin is signed, and the signature fits.":
    "Das Plugin ist signiert, und die Signatur stimmt.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "Das Plugin ist nicht signiert, deshalb kann Harbor nicht erkennen, ob es verändert wurde.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Es kann Code ausführen, den es von diesen Adressen bekommt. Dieser Code bleibt im Plugin eingesperrt.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "Es kann deine Dateien, deine Konten und den Rest von Harbor nicht sehen.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor kann sich nicht bei Videoseiten anmelden, deshalb funktionieren Teile, die ein Konto brauchen, nicht.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "Die Seite verlangt möglicherweise eine Prüfung, ob du ein Mensch bist. Harbor kann diese Prüfung nicht durchführen und bricht dann ab.",
  "Update {name}?":
    "{name} aktualisieren?",
  "Add {name}?":
    "{name} hinzufügen?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor hat es nicht erstellt und nicht geprüft. Mach nur weiter, wenn du den Leuten dahinter vertraust.",
  "Made by":
    "Erstellt von",
  "It does not say":
    "Es steht nicht drin",
  "Comes from":
    "Stammt von",
  "What it says":
    "Was es sagt",
  "New addresses it may contact":
    "Neue Adressen, die es aufrufen darf",
  "Addresses it may contact":
    "Adressen, die es aufrufen darf",
  "The plugin said: {message}":
    "Das Plugin sagte: {message}",
  "1 view":
    "1 Aufruf",
  "Opens in your browser":
    "Öffnet sich in deinem Browser",
  "{count} likes":
    "{count} Likes",
  "{count} likes#one":
    "{count} Like",
  "No comments.":
    "Keine Kommentare.",
  "Video site":
    "Videoseite",
  "Manage sites":
    "Seiten verwalten",
  "This site has nothing on its home page. Try a search.":
    "Diese Seite hat nichts auf ihrer Startseite. Probiere eine Suche.",
  "Nothing found for {query}.":
    "Nichts gefunden für {query}.",
  "Results for {q}":
    "Ergebnisse für {q}",
  "Channels":
    "Kanäle",
  "Video sites":
    "Videoseiten",
};

export default videoSites;
