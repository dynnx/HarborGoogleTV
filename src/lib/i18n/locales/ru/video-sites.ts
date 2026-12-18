const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} подписчиков",
  "{count} followers#one":
    "{count} подписчик",
  "{count} followers#few":
    "{count} подписчика",
  "Kind":
    "Тип",
  "The site did not answer.":
    "Сайт не ответил.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "Плагин попытался обратиться к адресу, которого нет в его списке, поэтому Harbor его остановил.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "Сайт требует войти для этого. Harbor не может входить на видеосайты.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "Сайт хочет проверить, что вы человек. Harbor не может пройти такую проверку.",
  "The site has an age limit on this and wants you to sign in.":
    "У сайта возрастное ограничение на это, и он требует войти.",
  "The site says this is not available.":
    "Сайт сообщает, что это недоступно.",
  "This plugin can't do that.":
    "Этот плагин так не умеет.",
  "This list has been open for a while. Load it again to go on.":
    "Этот список давно открыт. Загрузите его заново, чтобы продолжить.",
  "The plugin took too long, so Harbor stopped it.":
    "Плагин работал слишком долго, поэтому Harbor его остановил.",
  "The plugin stopped working. Try again, or check for an update.":
    "Плагин перестал работать. Повторите попытку или проверьте обновления.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "Плагин не смог прочитать сайт. Возможно, сайт изменился или заблокировал доступ.",
  "That did not work. Try again.":
    "Не получилось. Повторите попытку.",
  "That is not a web address.":
    "Это не веб-адрес.",
  "Nothing usable came back from that address.":
    "По этому адресу не пришло ничего подходящего.",
  "That address is not a Grayjay plugin or a list of them.":
    "Этот адрес не является плагином Grayjay или списком плагинов.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "Плагин не соответствует своей подписи. Возможно, его кто-то изменил, поэтому Harbor его не добавил.",
  "This plugin needs something Harbor does not have: {name}.":
    "Этому плагину нужно то, чего нет в Harbor: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} уже добавлен из другого источника. Сначала удалите его, если хотите добавить этот.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "Этот сайт воспроизводится только в настоящем браузере, поэтому Harbor не может его проиграть.",
  "This video is copy protected, so Harbor can't play it.":
    "Это видео защищено от копирования, поэтому Harbor не может его проиграть.",
  "This video comes in a form Harbor's player can't open yet.":
    "Это видео в формате, который плеер Harbor пока не умеет открывать.",
  "The site gave no video to play here.":
    "Сайт не дал видео для воспроизведения.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} обновлён до последней версии.",
  "Added {name}. It is under Video sites in the menu.":
    "{name} добавлен. Он в меню, в разделе «Видеосайты».",
  "Remove {name} from Harbor?":
    "Удалить {name} из Harbor?",
  "Add a video site":
    "Добавить видеосайт",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Вставьте ссылку на плагин Grayjay или на список плагинов. Harbor покажет, что он может делать, и ничего не добавит, пока вы не согласитесь.",
  "Plugin link":
    "Ссылка на плагин",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "В Harbor нет собственных сайтов. Вход на сайты здесь не работает, поэтому показывается только то, что доступно всем без аккаунта.",
  "In that list":
    "В этом списке",
  "You already have everything in it.":
    "Всё из него у вас уже есть.",
  "Your video sites":
    "Ваши видеосайты",
  "No video sites yet":
    "Видеосайтов пока нет",
  "Once you add one, Video sites appears in the menu.":
    "Когда вы добавите хотя бы один, в меню появятся «Видеосайты».",
  "version {n}":
    "версия {n}",
  "version {n} is ready":
    "версия {n} готова",
  "Check for update":
    "Проверить обновления",
  "Browse, search and play from the sites you added.":
    "Просматривайте, ищите и смотрите на добавленных сайтах.",
  "Open Video sites":
    "Открыть «Видеосайты»",
  "Any address on the internet":
    "Любой адрес в интернете",
  "{host} and everything under it":
    "{host} и всё, что под ним",
  "The plugin is signed, and the signature fits.":
    "Плагин подписан, подпись верна.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "Плагин не подписан, поэтому Harbor не может определить, меняли ли его.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Он может запускать код, полученный с этих адресов. Этот код остаётся запертым внутри плагина.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "Он не видит ваши файлы, ваши аккаунты и остальную часть Harbor.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor не может входить на видеосайты, поэтому части, которым нужен аккаунт, не будут работать.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "Сайт может запросить проверку, что вы человек. Harbor не может её пройти, поэтому на этом всё остановится.",
  "Update {name}?":
    "Обновить {name}?",
  "Add {name}?":
    "Добавить {name}?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor не создавал это и не проверял. Продолжайте, только если доверяете авторам.",
  "Made by":
    "Автор",
  "It does not say":
    "Не указано",
  "Comes from":
    "Источник",
  "What it says":
    "Что в описании",
  "New addresses it may contact":
    "Новые адреса, к которым он может обращаться",
  "Addresses it may contact":
    "Адреса, к которым он может обращаться",
  "The plugin said: {message}":
    "Плагин сообщил: {message}",
  "1 view":
    "1 просмотр",
  "Opens in your browser":
    "Откроется в браузере",
  "{count} likes":
    "{count} лайков",
  "{count} likes#one":
    "{count} лайк",
  "{count} likes#few":
    "{count} лайка",
  "No comments.":
    "Комментариев нет.",
  "Video site":
    "Видеосайт",
  "Manage sites":
    "Управление сайтами",
  "This site has nothing on its home page. Try a search.":
    "На главной странице этого сайта ничего нет. Попробуйте поиск.",
  "Nothing found for {query}.":
    "По запросу «{query}» ничего не найдено.",
  "Results for {q}":
    "Результаты по запросу «{q}»",
  "Channels":
    "Каналы",
  "Video sites":
    "Видеосайты",
};

export default videoSites;
