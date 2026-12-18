const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} abonnés",
  "{count} followers#one":
    "{count} abonné",
  "Kind":
    "Type",
  "The site did not answer.":
    "Le site n'a pas répondu.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "Le plugin a essayé de joindre une adresse qu'il n'avait pas indiquée, alors Harbor l'a arrêté.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "Le site demande de se connecter pour cela. Harbor ne peut pas se connecter aux sites vidéo.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "Le site veut vérifier que vous êtes une personne. Harbor ne peut pas faire cette vérification.",
  "The site has an age limit on this and wants you to sign in.":
    "Le site impose une limite d'âge pour cela et demande de se connecter.",
  "The site says this is not available.":
    "Le site indique que ce n'est pas disponible.",
  "This plugin can't do that.":
    "Ce plugin ne peut pas faire cela.",
  "This list has been open for a while. Load it again to go on.":
    "Cette liste est ouverte depuis un moment. Rechargez-la pour continuer.",
  "The plugin took too long, so Harbor stopped it.":
    "Le plugin a mis trop de temps, alors Harbor l'a arrêté.",
  "The plugin stopped working. Try again, or check for an update.":
    "Le plugin a cessé de fonctionner. Réessayez ou cherchez une mise à jour.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "Le plugin n'a pas pu lire le site. Le site a peut-être changé ou l'a bloqué.",
  "That did not work. Try again.":
    "Ça n'a pas marché. Réessayez.",
  "That is not a web address.":
    "Ce n'est pas une adresse web.",
  "Nothing usable came back from that address.":
    "Rien d'utilisable n'est revenu de cette adresse.",
  "That address is not a Grayjay plugin or a list of them.":
    "Cette adresse n'est ni un plugin Grayjay ni une liste de plugins.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "Le plugin ne correspond pas à sa signature. Quelqu'un l'a peut-être modifié, alors Harbor ne l'a pas ajouté.",
  "This plugin needs something Harbor does not have: {name}.":
    "Ce plugin a besoin de quelque chose que Harbor n'a pas : {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} est déjà ajouté par quelqu'un d'autre. Supprimez-le d'abord si vous voulez celui-ci.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "Ce site ne fonctionne que dans un vrai navigateur web, donc Harbor ne peut pas le lire.",
  "This video is copy protected, so Harbor can't play it.":
    "Cette vidéo est protégée contre la copie, donc Harbor ne peut pas la lire.",
  "This video comes in a form Harbor's player can't open yet.":
    "Cette vidéo est dans un format que le lecteur de Harbor ne sait pas encore ouvrir.",
  "The site gave no video to play here.":
    "Le site n'a fourni aucune vidéo à lire ici.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} est à jour.",
  "Added {name}. It is under Video sites in the menu.":
    "{name} ajouté. Il se trouve sous Sites vidéo dans le menu.",
  "Remove {name} from Harbor?":
    "Supprimer {name} de Harbor ?",
  "Add a video site":
    "Ajouter un site vidéo",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Collez le lien d'un plugin Grayjay, ou d'une liste de plugins. Harbor vous montre ce qu'il peut faire et n'ajoute rien tant que vous n'avez pas dit oui.",
  "Plugin link":
    "Lien du plugin",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harbor ne vient avec aucun site. La connexion à un site ne fonctionne pas ici, donc seul ce que tout le monde peut voir sans compte apparaît.",
  "In that list":
    "Dans cette liste",
  "You already have everything in it.":
    "Vous avez déjà tout ce qu'elle contient.",
  "Your video sites":
    "Vos sites vidéo",
  "No video sites yet":
    "Aucun site vidéo pour l'instant",
  "Once you add one, Video sites appears in the menu.":
    "Une fois que vous en ajoutez un, Sites vidéo apparaît dans le menu.",
  "version {n}":
    "version {n}",
  "version {n} is ready":
    "la version {n} est prête",
  "Check for update":
    "Rechercher une mise à jour",
  "Browse, search and play from the sites you added.":
    "Parcourez, cherchez et lisez depuis les sites que vous avez ajoutés.",
  "Open Video sites":
    "Ouvrir Sites vidéo",
  "Any address on the internet":
    "N'importe quelle adresse sur internet",
  "{host} and everything under it":
    "{host} et tout ce qui en dépend",
  "The plugin is signed, and the signature fits.":
    "Le plugin est signé, et la signature correspond.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "Le plugin n'est pas signé, donc Harbor ne peut pas savoir si quelqu'un l'a modifié.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Il peut exécuter du code reçu de ces adresses. Ce code reste enfermé avec le plugin.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "Il ne peut pas voir vos fichiers, vos comptes ni le reste de Harbor.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor ne peut pas se connecter aux sites vidéo, donc les parties qui demandent un compte ne fonctionneront pas.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "Le site peut demander de vérifier que vous êtes une personne. Harbor ne peut pas faire cette vérification, donc cela s'arrête là.",
  "Update {name}?":
    "Mettre à jour {name} ?",
  "Add {name}?":
    "Ajouter {name} ?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor ne l'a pas créé et ne l'a pas vérifié. Continuez seulement si vous faites confiance à ses auteurs.",
  "Made by":
    "Créé par",
  "It does not say":
    "Ce n'est pas indiqué",
  "Comes from":
    "Provient de",
  "What it says":
    "Ce qu'il dit",
  "New addresses it may contact":
    "Nouvelles adresses qu'il peut contacter",
  "Addresses it may contact":
    "Adresses qu'il peut contacter",
  "The plugin said: {message}":
    "Le plugin a dit : {message}",
  "1 view":
    "1 vue",
  "Opens in your browser":
    "S'ouvre dans votre navigateur",
  "{count} likes":
    "{count} mentions J'aime",
  "{count} likes#one":
    "{count} mention J'aime",
  "No comments.":
    "Aucun commentaire.",
  "Video site":
    "Site vidéo",
  "Manage sites":
    "Gérer les sites",
  "This site has nothing on its home page. Try a search.":
    "Ce site n'a rien sur sa page d'accueil. Essayez une recherche.",
  "Nothing found for {query}.":
    "Rien trouvé pour {query}.",
  "Results for {q}":
    "Résultats pour {q}",
  "Channels":
    "Chaînes",
  "Video sites":
    "Sites vidéo",
};

export default videoSites;
