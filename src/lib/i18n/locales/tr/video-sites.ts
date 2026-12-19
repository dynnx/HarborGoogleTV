const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} takipçi",
  "Kind":
    "Tür",
  "The site did not answer.":
    "Site yanıt vermedi.",
  "The plugin tried to reach an address it did not list, so Pier stopped it.":
    "Uzantı listelemediği bir adrese ulaşmaya çalıştı, bu yüzden Pier onu durdurdu.",
  "The site wants you to sign in for this. Pier can't sign in to video sites.":
    "Site bunun için oturum açmanı istiyor. Pier video sitelerinde oturum açamaz.",
  "The site wants to check that you are a person. Pier can't do that check.":
    "Site senin insan olduğunu doğrulamak istiyor. Pier bu doğrulamayı yapamaz.",
  "The site has an age limit on this and wants you to sign in.":
    "Sitenin bununla ilgili yaş sınırı var ve oturum açmanı istiyor.",
  "The site says this is not available.":
    "Site bunun mevcut olmadığını söylüyor.",
  "This plugin can't do that.":
    "Bu uzantı bunu yapamaz.",
  "This list has been open for a while. Load it again to go on.":
    "Bu liste bir süredir açık. Devam etmek için yeniden yükle.",
  "The plugin took too long, so Pier stopped it.":
    "Uzantı çok uzun sürdü, bu yüzden Pier onu durdurdu.",
  "The plugin stopped working. Try again, or check for an update.":
    "Uzantı çalışmayı bıraktı. Tekrar dene veya güncelleme olup olmadığına bak.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "Uzantı siteyi okuyamadı. Site değişmiş veya onu engellemiş olabilir.",
  "That did not work. Try again.":
    "Olmadı. Tekrar dene.",
  "That is not a web address.":
    "Bu bir web adresi değil.",
  "Nothing usable came back from that address.":
    "Bu adresten kullanılabilir bir şey gelmedi.",
  "That address is not a Grayjay plugin or a list of them.":
    "Bu adres bir Grayjay uzantısı ya da uzantı listesi değil.",
  "The plugin does not match its signature. Someone may have changed it, so Pier did not add it.":
    "Uzantı imzasıyla uyuşmuyor. Biri değiştirmiş olabilir, bu yüzden Pier onu eklemedi.",
  "This plugin needs something Pier does not have: {name}.":
    "Bu uzantı Pier'de olmayan bir şeye ihtiyaç duyuyor: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} başka birinden zaten eklenmiş. Bunu istiyorsan önce onu kaldır.",
  "This site only plays in a real web browser, so Pier can't play it.":
    "Bu site yalnızca gerçek bir web tarayıcısında oynatılır, bu yüzden Pier oynatamaz.",
  "This video is copy protected, so Pier can't play it.":
    "Bu video kopyalamaya karşı korumalı, bu yüzden Pier oynatamaz.",
  "This video comes in a form Pier's player can't open yet.":
    "Bu video Pier oynatıcısının henüz açamadığı bir biçimde geliyor.",
  "The site gave no video to play here.":
    "Site burada oynatılacak bir video vermedi.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} güncel.",
  "Added {name}. It is under Video sites in the menu.":
    "{name} eklendi. Menüde Video siteleri altında.",
  "Remove {name} from Pier?":
    "{name} Pier'den kaldırılsın mı?",
  "Add a video site":
    "Video sitesi ekle",
  "Paste the link of a Grayjay plugin, or of a list of them. Pier shows you what it may do and adds nothing until you say yes.":
    "Bir Grayjay uzantısının veya uzantı listesinin bağlantısını yapıştır. Pier neler yapabileceğini gösterir ve sen evet demeden hiçbir şey eklemez.",
  "Plugin link":
    "Uzantı bağlantısı",
  "Pier comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Pier'in kendi siteleri yok. Sitelerde oturum açmak burada çalışmaz, bu yüzden yalnızca hesap olmadan herkesin görebildiği şeyler görünür.",
  "In that list":
    "Bu listede",
  "You already have everything in it.":
    "İçindekilerin hepsi zaten sende var.",
  "Your video sites":
    "Video siteleriniz",
  "No video sites yet":
    "Henüz video sitesi yok",
  "Once you add one, Video sites appears in the menu.":
    "Bir tane eklediğinde menüde Video siteleri görünür.",
  "version {n}":
    "sürüm {n}",
  "version {n} is ready":
    "sürüm {n} hazır",
  "Check for update":
    "Güncellemeleri denetle",
  "Browse, search and play from the sites you added.":
    "Eklediğin sitelerde gez, ara ve oynat.",
  "Open Video sites":
    "Video sitelerini aç",
  "Any address on the internet":
    "İnternetteki herhangi bir adres",
  "{host} and everything under it":
    "{host} ve altındaki her şey",
  "The plugin is signed, and the signature fits.":
    "Uzantı imzalı ve imza uyuyor.",
  "The plugin is not signed, so Pier can't tell if someone changed it.":
    "Uzantı imzalı değil, bu yüzden Pier birinin onu değiştirip değiştirmediğini anlayamaz.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Bu adreslerden aldığı kodu çalıştırabilir. Bu kod uzantının içinde kilitli kalır.",
  "It can't see your files, your accounts or the rest of Pier.":
    "Dosyalarını, hesaplarını veya Pier'in geri kalanını göremez.",
  "Pier can't sign in to video sites, so parts that need an account won't work.":
    "Pier video sitelerinde oturum açamaz, bu yüzden hesap gerektiren kısımlar çalışmaz.",
  "The site may ask to check that you are a person. Pier can't do that check, so it stops there.":
    "Site senin insan olduğunu doğrulamak isteyebilir. Pier bu doğrulamayı yapamaz, bu yüzden orada durur.",
  "Update {name}?":
    "{name} güncellensin mi?",
  "Add {name}?":
    "{name} eklensin mi?",
  "Pier did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Pier bunu yapmadı ve kontrol etmedi. Yalnızca arkasındaki kişilere güveniyorsan devam et.",
  "Made by":
    "Yapan",
  "It does not say":
    "Belirtilmemiş",
  "Comes from":
    "Geldiği yer",
  "What it says":
    "Ne diyor",
  "New addresses it may contact":
    "Ulaşabileceği yeni adresler",
  "Addresses it may contact":
    "Ulaşabileceği adresler",
  "The plugin said: {message}":
    "Uzantı şunu dedi: {message}",
  "1 view":
    "1 görüntüleme",
  "Opens in your browser":
    "Tarayıcında açılır",
  "{count} likes":
    "{count} beğeni",
  "No comments.":
    "Yorum yok.",
  "Video site":
    "Video sitesi",
  "Manage sites":
    "Siteleri yönet",
  "This site has nothing on its home page. Try a search.":
    "Bu sitenin ana sayfasında hiçbir şey yok. Aramayı dene.",
  "Nothing found for {query}.":
    "{query} için bir şey bulunamadı.",
  "Results for {q}":
    "{q} için sonuçlar",
  "Channels":
    "Kanallar",
  "Video sites":
    "Video siteleri",
};

export default videoSites;
