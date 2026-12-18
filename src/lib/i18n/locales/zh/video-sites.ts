const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} 位粉丝",
  "Kind":
    "类型",
  "The site did not answer.":
    "网站没有响应。",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "脚本插件尝试访问未列出的地址，所以 Harbor 阻止了它。",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "网站要求你登录。Harbor 无法登录视频网站。",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "网站要验证你是真人。Harbor 无法完成这个验证。",
  "The site has an age limit on this and wants you to sign in.":
    "网站对此有年龄限制，要求你登录。",
  "The site says this is not available.":
    "网站表示此内容不可用。",
  "This plugin can't do that.":
    "这个脚本插件无法执行此操作。",
  "This list has been open for a while. Load it again to go on.":
    "这个列表已打开很久了。请重新加载后继续。",
  "The plugin took too long, so Harbor stopped it.":
    "脚本插件耗时太长，所以 Harbor 停止了它。",
  "The plugin stopped working. Try again, or check for an update.":
    "脚本插件已停止工作。请重试，或检查更新。",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "脚本插件无法读取该网站。网站可能已更改或将其屏蔽。",
  "That did not work. Try again.":
    "没有成功。请重试。",
  "That is not a web address.":
    "这不是网址。",
  "Nothing usable came back from that address.":
    "这个地址没有返回可用的内容。",
  "That address is not a Grayjay plugin or a list of them.":
    "这个地址不是 Grayjay 脚本插件，也不是脚本插件列表。",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "脚本插件与其签名不符。可能有人改过，所以 Harbor 没有添加。",
  "This plugin needs something Harbor does not have: {name}.":
    "这个脚本插件需要 Harbor 没有的东西：{name}。",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} 已从别处添加。如果想用这个，请先移除它。",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "这个网站只能在真正的网页浏览器中播放，Harbor 无法播放。",
  "This video is copy protected, so Harbor can't play it.":
    "这个视频有版权保护，Harbor 无法播放。",
  "This video comes in a form Harbor's player can't open yet.":
    "这个视频的格式 Harbor 的播放器暂时还打不开。",
  "The site gave no video to play here.":
    "网站没有提供可在这里播放的视频。",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} 已是最新版本。",
  "Added {name}. It is under Video sites in the menu.":
    "已添加 {name}。它在菜单的“视频网站”中。",
  "Remove {name} from Harbor?":
    "要从 Harbor 中移除 {name} 吗？",
  "Add a video site":
    "添加视频网站",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "粘贴 Grayjay 脚本插件或脚本插件列表的链接。Harbor 会告诉你它能做什么，在你同意之前不会添加任何内容。",
  "Plugin link":
    "脚本插件链接",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harbor 自带没有任何网站。这里无法登录网站，所以只会显示无需账号任何人都能看到的内容。",
  "In that list":
    "列表中",
  "You already have everything in it.":
    "你已经拥有其中的全部内容。",
  "Your video sites":
    "你的视频网站",
  "No video sites yet":
    "还没有视频网站",
  "Once you add one, Video sites appears in the menu.":
    "添加之后，菜单中会出现“视频网站”。",
  "version {n}":
    "版本 {n}",
  "version {n} is ready":
    "版本 {n} 可用",
  "Check for update":
    "检查更新",
  "Browse, search and play from the sites you added.":
    "在你添加的网站上浏览、搜索和播放。",
  "Open Video sites":
    "打开视频网站",
  "Any address on the internet":
    "互联网上的任何地址",
  "{host} and everything under it":
    "{host} 及其下的所有内容",
  "The plugin is signed, and the signature fits.":
    "脚本插件已签名，签名吻合。",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "脚本插件未签名，所以 Harbor 无法判断是否有人改过。",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "它可以运行从这些地址获取的代码。这些代码会被限制在脚本插件内。",
  "It can't see your files, your accounts or the rest of Harbor.":
    "它看不到你的文件、你的账号或 Harbor 的其余部分。",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor 无法登录视频网站，所以需要账号的部分无法使用。",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "网站可能会要求验证你是真人。Harbor 无法完成这个验证，所以会在那里停下。",
  "Update {name}?":
    "要更新 {name} 吗？",
  "Add {name}?":
    "要添加 {name} 吗？",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor 并非它的制作者，也没有检查过它。只有信任制作者时才继续。",
  "Made by":
    "制作者",
  "It does not say":
    "未说明",
  "Comes from":
    "来源",
  "What it says":
    "它的说明",
  "New addresses it may contact":
    "它可能访问的新地址",
  "Addresses it may contact":
    "它可能访问的地址",
  "The plugin said: {message}":
    "脚本插件说：{message}",
  "1 view":
    "1 次观看",
  "Opens in your browser":
    "在浏览器中打开",
  "{count} likes":
    "{count} 个赞",
  "No comments.":
    "没有评论。",
  "Video site":
    "视频网站",
  "Manage sites":
    "管理网站",
  "This site has nothing on its home page. Try a search.":
    "这个网站的首页没有内容。试试搜索。",
  "Nothing found for {query}.":
    "没有找到与 {query} 相关的内容。",
  "Results for {q}":
    "{q} 的结果",
  "Channels":
    "频道",
  "Video sites":
    "视频网站",
};

export default videoSites;
