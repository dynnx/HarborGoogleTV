const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} متابع",
  "{count} followers#one":
    "{count} متابع",
  "{count} followers#few":
    "{count} متابعين",
  "Kind":
    "النوع",
  "The site did not answer.":
    "لم يردّ الموقع.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "حاولت الإضافة الوصول إلى عنوان لم تذكره، لذلك أوقفها Harbor.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "يطلب الموقع تسجيل الدخول لهذا. لا يستطيع Harbor تسجيل الدخول إلى مواقع الفيديو.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "يريد الموقع التأكد من أنك شخص حقيقي. لا يستطيع Harbor إجراء هذا التحقق.",
  "The site has an age limit on this and wants you to sign in.":
    "للموقع حدّ عمري لهذا المحتوى ويطلب تسجيل الدخول.",
  "The site says this is not available.":
    "يقول الموقع إن هذا غير متاح.",
  "This plugin can't do that.":
    "لا تستطيع هذه الإضافة فعل ذلك.",
  "This list has been open for a while. Load it again to go on.":
    "هذه القائمة مفتوحة منذ فترة. حمّلها مرة أخرى للمتابعة.",
  "The plugin took too long, so Harbor stopped it.":
    "استغرقت الإضافة وقتًا طويلًا، لذلك أوقفها Harbor.",
  "The plugin stopped working. Try again, or check for an update.":
    "توقفت الإضافة عن العمل. حاول مرة أخرى أو تحقق من وجود تحديث.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "تعذّر على الإضافة قراءة الموقع. ربما تغيّر الموقع أو حظرها.",
  "That did not work. Try again.":
    "لم ينجح ذلك. حاول مرة أخرى.",
  "That is not a web address.":
    "هذا ليس عنوان ويب.",
  "Nothing usable came back from that address.":
    "لم يعد من هذا العنوان شيء قابل للاستخدام.",
  "That address is not a Grayjay plugin or a list of them.":
    "هذا العنوان ليس إضافة Grayjay ولا قائمة بها.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "الإضافة لا تطابق توقيعها. ربما غيّرها أحد، لذلك لم يضفها Harbor.",
  "This plugin needs something Harbor does not have: {name}.":
    "تحتاج هذه الإضافة إلى شيء لا يملكه Harbor: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} مضافة بالفعل من مصدر آخر. أزلها أولًا إذا أردت هذه.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "يعمل هذا الموقع في متصفح ويب حقيقي فقط، لذلك لا يستطيع Harbor تشغيله.",
  "This video is copy protected, so Harbor can't play it.":
    "هذا الفيديو محمي من النسخ، لذلك لا يستطيع Harbor تشغيله.",
  "This video comes in a form Harbor's player can't open yet.":
    "هذا الفيديو بصيغة لا يستطيع مشغّل Harbor فتحها بعد.",
  "The site gave no video to play here.":
    "لم يعطِ الموقع أي فيديو للتشغيل هنا.",
  "Shorts":
    "شورتس",
  "{name} is up to date.":
    "{name} محدّث.",
  "Added {name}. It is under Video sites in the menu.":
    "تمت إضافة {name}. ستجده تحت مواقع الفيديو في القائمة.",
  "Remove {name} from Harbor?":
    "إزالة {name} من Harbor؟",
  "Add a video site":
    "إضافة موقع فيديو",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "الصق رابط إضافة Grayjay أو قائمة بها. يعرض لك Harbor ما قد تفعله ولا يضيف شيئًا حتى توافق.",
  "Plugin link":
    "رابط الإضافة",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "لا يأتي Harbor بأي مواقع من عنده. تسجيل الدخول إلى موقع لا يعمل هنا، لذلك يظهر فقط ما يراه الجميع دون حساب.",
  "In that list":
    "في تلك القائمة",
  "You already have everything in it.":
    "لديك كل ما فيها بالفعل.",
  "Your video sites":
    "مواقع الفيديو الخاصة بك",
  "No video sites yet":
    "لا توجد مواقع فيديو بعد",
  "Once you add one, Video sites appears in the menu.":
    "بعد أن تضيف موقعًا، تظهر مواقع الفيديو في القائمة.",
  "version {n}":
    "الإصدار {n}",
  "version {n} is ready":
    "الإصدار {n} جاهز",
  "Check for update":
    "التحقق من التحديث",
  "Browse, search and play from the sites you added.":
    "تصفّح وابحث وشغّل من المواقع التي أضفتها.",
  "Open Video sites":
    "فتح مواقع الفيديو",
  "Any address on the internet":
    "أي عنوان على الإنترنت",
  "{host} and everything under it":
    "{host} وكل ما تحته",
  "The plugin is signed, and the signature fits.":
    "الإضافة موقّعة، والتوقيع سليم.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "الإضافة غير موقّعة، لذلك لا يستطيع Harbor معرفة ما إذا غيّرها أحد.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "يمكنها تشغيل شيفرة تأتيها من تلك العناوين. تبقى هذه الشيفرة محبوسة داخل الإضافة.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "لا تستطيع رؤية ملفاتك أو حساباتك أو بقية Harbor.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "لا يستطيع Harbor تسجيل الدخول إلى مواقع الفيديو، لذلك لن تعمل الأجزاء التي تحتاج إلى حساب.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "قد يطلب الموقع التأكد من أنك شخص حقيقي. لا يستطيع Harbor إجراء هذا التحقق، فيتوقف عندها.",
  "Update {name}?":
    "تحديث {name}؟",
  "Add {name}?":
    "إضافة {name}؟",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "لم يصنعه Harbor ولم يفحصه. تابع فقط إذا كنت تثق بمن صنعوه.",
  "Made by":
    "صنعه",
  "It does not say":
    "لا يذكر",
  "Comes from":
    "يأتي من",
  "What it says":
    "ما يقوله",
  "New addresses it may contact":
    "عناوين جديدة قد يتصل بها",
  "Addresses it may contact":
    "عناوين قد يتصل بها",
  "The plugin said: {message}":
    "قالت الإضافة: {message}",
  "1 view":
    "مشاهدة واحدة",
  "Opens in your browser":
    "يُفتح في متصفحك",
  "{count} likes":
    "{count} إعجاب",
  "{count} likes#one":
    "{count} إعجاب",
  "{count} likes#few":
    "{count} إعجابات",
  "No comments.":
    "لا توجد تعليقات.",
  "Video site":
    "موقع فيديو",
  "Manage sites":
    "إدارة المواقع",
  "This site has nothing on its home page. Try a search.":
    "لا يوجد شيء في الصفحة الرئيسية لهذا الموقع. جرّب البحث.",
  "Nothing found for {query}.":
    "لا نتائج لـ {query}.",
  "Results for {q}":
    "نتائج {q}",
  "Channels":
    "القنوات",
  "Video sites":
    "مواقع الفيديو",
};

export default videoSites;
