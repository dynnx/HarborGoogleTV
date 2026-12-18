const videoSites: Record<string, string> = {
  "{count} followers":
    "フォロワー{count}人",
  "Kind":
    "種類",
  "The site did not answer.":
    "サイトから応答がありませんでした。",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "プラグインが申告していないアドレスに接続しようとしたため、Harborが止めました。",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "このサイトはサインインを求めています。Harborは動画サイトにサインインできません。",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "このサイトは、あなたが人間かどうかの確認を求めています。Harborはその確認ができません。",
  "The site has an age limit on this and wants you to sign in.":
    "このサイトでは年齢制限があり、サインインを求められています。",
  "The site says this is not available.":
    "このサイトでは利用できないと表示されました。",
  "This plugin can't do that.":
    "このプラグインではそれはできません。",
  "This list has been open for a while. Load it again to go on.":
    "このリストはしばらく開いたままです。続けるには再読み込みしてください。",
  "The plugin took too long, so Harbor stopped it.":
    "プラグインの処理に時間がかかりすぎたため、Harborが止めました。",
  "The plugin stopped working. Try again, or check for an update.":
    "プラグインが動かなくなりました。もう一度試すか、アップデートを確認してください。",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "プラグインがサイトを読み取れませんでした。サイトが変わったか、ブロックされた可能性があります。",
  "That did not work. Try again.":
    "うまくいきませんでした。もう一度お試しください。",
  "That is not a web address.":
    "これはウェブアドレスではありません。",
  "Nothing usable came back from that address.":
    "そのアドレスから使えるものが返ってきませんでした。",
  "That address is not a Grayjay plugin or a list of them.":
    "そのアドレスはGrayjayのプラグインでも、そのリストでもありません。",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "プラグインが署名と一致しません。誰かが変更した可能性があるため、Harborは追加しませんでした。",
  "This plugin needs something Harbor does not have: {name}.":
    "このプラグインにはHarborにないものが必要です: {name}。",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name}はすでに別の提供元から追加されています。こちらを使うなら先に削除してください。",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "このサイトは本物のウェブブラウザーでしか再生できないため、Harborでは再生できません。",
  "This video is copy protected, so Harbor can't play it.":
    "この動画はコピー保護されているため、Harborでは再生できません。",
  "This video comes in a form Harbor's player can't open yet.":
    "この動画はHarborのプレイヤーがまだ開けない形式です。",
  "The site gave no video to play here.":
    "サイトから再生できる動画が返ってきませんでした。",
  "Shorts":
    "ショート",
  "{name} is up to date.":
    "{name}は最新です。",
  "Added {name}. It is under Video sites in the menu.":
    "{name}を追加しました。メニューの動画サイトにあります。",
  "Remove {name} from Harbor?":
    "{name}をHarborから削除しますか?",
  "Add a video site":
    "動画サイトを追加",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Grayjayプラグイン、またはそのリストのリンクを貼り付けてください。Harborができることを表示し、あなたが承認するまで何も追加しません。",
  "Plugin link":
    "プラグインのリンク",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harborにはサイトが最初から入っていません。ここではサイトへのサインインができないため、アカウントなしで誰でも見られるものだけが表示されます。",
  "In that list":
    "そのリストの中",
  "You already have everything in it.":
    "中身はすべて追加済みです。",
  "Your video sites":
    "あなたの動画サイト",
  "No video sites yet":
    "動画サイトはまだありません",
  "Once you add one, Video sites appears in the menu.":
    "追加すると、メニューに動画サイトが表示されます。",
  "version {n}":
    "バージョン{n}",
  "version {n} is ready":
    "バージョン{n}の準備ができました",
  "Check for update":
    "アップデートを確認",
  "Browse, search and play from the sites you added.":
    "追加したサイトから閲覧、検索、再生できます。",
  "Open Video sites":
    "動画サイトを開く",
  "Any address on the internet":
    "インターネット上のすべてのアドレス",
  "{host} and everything under it":
    "{host}とその配下すべて",
  "The plugin is signed, and the signature fits.":
    "プラグインは署名されていて、署名も一致しています。",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "プラグインは署名されていないため、Harborは誰かが変更したかどうか判断できません。",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "それらのアドレスから受け取ったコードを実行できます。そのコードはプラグイン内に閉じ込められます。",
  "It can't see your files, your accounts or the rest of Harbor.":
    "あなたのファイルやアカウント、Harborのほかの部分は見られません。",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harborは動画サイトにサインインできないため、アカウントが必要な部分は動きません。",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "サイトが人間かどうかの確認を求めることがあります。Harborはその確認ができないため、そこで止まります。",
  "Update {name}?":
    "{name}をアップデートしますか?",
  "Add {name}?":
    "{name}を追加しますか?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harborが作ったものではなく、確認もしていません。作成元を信頼できる場合のみ進めてください。",
  "Made by":
    "作成者",
  "It does not say":
    "記載なし",
  "Comes from":
    "入手元",
  "What it says":
    "説明",
  "New addresses it may contact":
    "新たに接続する可能性のあるアドレス",
  "Addresses it may contact":
    "接続する可能性のあるアドレス",
  "The plugin said: {message}":
    "プラグインのメッセージ: {message}",
  "1 view":
    "1回視聴",
  "Opens in your browser":
    "ブラウザーで開きます",
  "{count} likes":
    "いいね{count}件",
  "No comments.":
    "コメントはありません。",
  "Video site":
    "動画サイト",
  "Manage sites":
    "サイトを管理",
  "This site has nothing on its home page. Try a search.":
    "このサイトのホームには何もありません。検索してみてください。",
  "Nothing found for {query}.":
    "{query}の検索結果はありません。",
  "Results for {q}":
    "{q}の検索結果",
  "Channels":
    "チャンネル",
  "Video sites":
    "動画サイト",
};

export default videoSites;
