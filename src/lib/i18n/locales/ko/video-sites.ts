const videoSites: Record<string, string> = {
  "{count} followers":
    "팔로워 {count}명",
  "Kind":
    "종류",
  "The site did not answer.":
    "사이트가 응답하지 않았습니다.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "플러그인이 목록에 없는 주소에 접속하려고 해서 Harbor가 중지했습니다.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "이 사이트는 로그인을 요구합니다. Harbor는 동영상 사이트에 로그인할 수 없습니다.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "사이트가 사람인지 확인하려 합니다. Harbor는 이 확인을 할 수 없습니다.",
  "The site has an age limit on this and wants you to sign in.":
    "이 콘텐츠는 연령 제한이 있어 로그인이 필요합니다.",
  "The site says this is not available.":
    "사이트에서 사용할 수 없다고 합니다.",
  "This plugin can't do that.":
    "이 플러그인은 그 작업을 할 수 없습니다.",
  "This list has been open for a while. Load it again to go on.":
    "이 목록을 연 지 오래되었습니다. 계속하려면 다시 불러오세요.",
  "The plugin took too long, so Harbor stopped it.":
    "플러그인이 너무 오래 걸려서 Harbor가 중지했습니다.",
  "The plugin stopped working. Try again, or check for an update.":
    "플러그인이 작동을 멈췄습니다. 다시 시도하거나 업데이트를 확인하세요.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "플러그인이 사이트를 읽지 못했습니다. 사이트가 바뀌었거나 차단했을 수 있습니다.",
  "That did not work. Try again.":
    "실패했습니다. 다시 시도하세요.",
  "That is not a web address.":
    "웹 주소가 아닙니다.",
  "Nothing usable came back from that address.":
    "이 주소에서 쓸 수 있는 내용이 오지 않았습니다.",
  "That address is not a Grayjay plugin or a list of them.":
    "이 주소는 Grayjay 플러그인도, 플러그인 목록도 아닙니다.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "플러그인이 서명과 일치하지 않습니다. 누군가 변경했을 수 있어 Harbor가 추가하지 않았습니다.",
  "This plugin needs something Harbor does not have: {name}.":
    "이 플러그인에는 Harbor에 없는 것이 필요합니다: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name}은(는) 다른 곳에서 이미 추가되었습니다. 이것을 쓰려면 먼저 제거하세요.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "이 사이트는 실제 웹 브라우저에서만 재생되어 Harbor에서 재생할 수 없습니다.",
  "This video is copy protected, so Harbor can't play it.":
    "이 동영상은 복사 방지가 걸려 있어 Harbor에서 재생할 수 없습니다.",
  "This video comes in a form Harbor's player can't open yet.":
    "이 동영상은 Harbor 플레이어가 아직 열 수 없는 형식입니다.",
  "The site gave no video to play here.":
    "사이트가 재생할 동영상을 제공하지 않았습니다.",
  "Shorts":
    "쇼츠",
  "{name} is up to date.":
    "{name}은(는) 최신 버전입니다.",
  "Added {name}. It is under Video sites in the menu.":
    "{name}을(를) 추가했습니다. 메뉴의 동영상 사이트에 있습니다.",
  "Remove {name} from Harbor?":
    "Harbor에서 {name}을(를) 제거할까요?",
  "Add a video site":
    "동영상 사이트 추가",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Grayjay 플러그인 또는 플러그인 목록의 링크를 붙여 넣으세요. Harbor가 할 수 있는 일을 보여 드리고, 허락하기 전에는 아무것도 추가하지 않습니다.",
  "Plugin link":
    "플러그인 링크",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "Harbor에는 기본 사이트가 없습니다. 여기서는 사이트 로그인이 되지 않아 계정 없이 누구나 볼 수 있는 것만 표시됩니다.",
  "In that list":
    "목록 안",
  "You already have everything in it.":
    "이미 모두 가지고 있습니다.",
  "Your video sites":
    "내 동영상 사이트",
  "No video sites yet":
    "아직 동영상 사이트가 없습니다",
  "Once you add one, Video sites appears in the menu.":
    "하나를 추가하면 메뉴에 동영상 사이트가 나타납니다.",
  "version {n}":
    "버전 {n}",
  "version {n} is ready":
    "버전 {n} 사용 가능",
  "Check for update":
    "업데이트 확인",
  "Browse, search and play from the sites you added.":
    "추가한 사이트에서 둘러보고, 검색하고, 재생하세요.",
  "Open Video sites":
    "동영상 사이트 열기",
  "Any address on the internet":
    "인터넷의 모든 주소",
  "{host} and everything under it":
    "{host} 및 그 하위 전체",
  "The plugin is signed, and the signature fits.":
    "플러그인이 서명되어 있고 서명이 일치합니다.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "플러그인에 서명이 없어서 누군가 변경했는지 Harbor가 알 수 없습니다.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "해당 주소에서 받은 코드를 실행할 수 있습니다. 그 코드는 플러그인 안에 격리됩니다.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "내 파일, 계정, Harbor의 나머지 부분은 볼 수 없습니다.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "Harbor는 동영상 사이트에 로그인할 수 없어서 계정이 필요한 부분은 작동하지 않습니다.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "사이트가 사람인지 확인을 요구할 수 있습니다. Harbor는 이 확인을 할 수 없어 거기서 멈춥니다.",
  "Update {name}?":
    "{name}을(를) 업데이트할까요?",
  "Add {name}?":
    "{name}을(를) 추가할까요?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "Harbor가 만든 것이 아니며 확인하지도 않았습니다. 만든 사람을 신뢰하는 경우에만 계속하세요.",
  "Made by":
    "만든 사람",
  "It does not say":
    "명시되지 않음",
  "Comes from":
    "출처",
  "What it says":
    "설명",
  "New addresses it may contact":
    "새로 접속할 수 있는 주소",
  "Addresses it may contact":
    "접속할 수 있는 주소",
  "The plugin said: {message}":
    "플러그인 메시지: {message}",
  "1 view":
    "조회수 1회",
  "Opens in your browser":
    "브라우저에서 열림",
  "{count} likes":
    "좋아요 {count}개",
  "No comments.":
    "댓글이 없습니다.",
  "Video site":
    "동영상 사이트",
  "Manage sites":
    "사이트 관리",
  "This site has nothing on its home page. Try a search.":
    "이 사이트는 홈에 표시할 것이 없습니다. 검색해 보세요.",
  "Nothing found for {query}.":
    "{query}에 대한 결과가 없습니다.",
  "Results for {q}":
    "{q} 검색 결과",
  "Channels":
    "채널",
  "Video sites":
    "동영상 사이트",
};

export default videoSites;
