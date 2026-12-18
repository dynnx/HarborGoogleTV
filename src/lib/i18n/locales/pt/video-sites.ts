const videoSites: Record<string, string> = {
  "{count} followers":
    "{count} seguidores",
  "{count} followers#one":
    "{count} seguidor",
  "Kind":
    "Tipo",
  "The site did not answer.":
    "O site não respondeu.",
  "The plugin tried to reach an address it did not list, so Harbor stopped it.":
    "O plugin tentou acessar um endereço que não estava na lista, então o Harbor o parou.",
  "The site wants you to sign in for this. Harbor can't sign in to video sites.":
    "O site quer que você entre para isso. O Harbor não consegue entrar em sites de vídeo.",
  "The site wants to check that you are a person. Harbor can't do that check.":
    "O site quer verificar se você é uma pessoa. O Harbor não consegue fazer essa verificação.",
  "The site has an age limit on this and wants you to sign in.":
    "O site tem um limite de idade para isso e quer que você entre.",
  "The site says this is not available.":
    "O site diz que isto não está disponível.",
  "This plugin can't do that.":
    "Este plugin não pode fazer isso.",
  "This list has been open for a while. Load it again to go on.":
    "Esta lista está aberta há um tempo. Carregue-a de novo para continuar.",
  "The plugin took too long, so Harbor stopped it.":
    "O plugin demorou demais, então o Harbor o parou.",
  "The plugin stopped working. Try again, or check for an update.":
    "O plugin parou de funcionar. Tente de novo ou procure uma atualização.",
  "The plugin could not read the site. The site may have changed or blocked it.":
    "O plugin não conseguiu ler o site. O site pode ter mudado ou bloqueado o plugin.",
  "That did not work. Try again.":
    "Não funcionou. Tente de novo.",
  "That is not a web address.":
    "Isso não é um endereço da web.",
  "Nothing usable came back from that address.":
    "Nada utilizável veio desse endereço.",
  "That address is not a Grayjay plugin or a list of them.":
    "Esse endereço não é um plugin do Grayjay nem uma lista deles.",
  "The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.":
    "O plugin não corresponde à sua assinatura. Alguém pode tê-lo alterado, então o Harbor não o adicionou.",
  "This plugin needs something Harbor does not have: {name}.":
    "Este plugin precisa de algo que o Harbor não tem: {name}.",
  "{name} is already added from someone else. Remove it first if you want this one.":
    "{name} já foi adicionado de outra origem. Remova-o primeiro se quiser este.",
  "This site only plays in a real web browser, so Harbor can't play it.":
    "Este site só toca em um navegador de verdade, então o Harbor não consegue reproduzi-lo.",
  "This video is copy protected, so Harbor can't play it.":
    "Este vídeo tem proteção contra cópia, então o Harbor não consegue reproduzi-lo.",
  "This video comes in a form Harbor's player can't open yet.":
    "Este vídeo está em um formato que o player do Harbor ainda não consegue abrir.",
  "The site gave no video to play here.":
    "O site não deu nenhum vídeo para tocar aqui.",
  "Shorts":
    "Shorts",
  "{name} is up to date.":
    "{name} está atualizado.",
  "Added {name}. It is under Video sites in the menu.":
    "{name} adicionado. Fica em Sites de vídeo no menu.",
  "Remove {name} from Harbor?":
    "Remover {name} do Harbor?",
  "Add a video site":
    "Adicionar um site de vídeo",
  "Paste the link of a Grayjay plugin, or of a list of them. Harbor shows you what it may do and adds nothing until you say yes.":
    "Cole o link de um plugin do Grayjay ou de uma lista deles. O Harbor mostra o que ele pode fazer e não adiciona nada até você dizer sim.",
  "Plugin link":
    "Link do plugin",
  "Harbor comes with no sites of its own. Signing in to a site does not work here, so only what anyone can see without an account shows up.":
    "O Harbor não vem com sites próprios. Entrar em um site não funciona aqui, então só aparece o que qualquer pessoa vê sem uma conta.",
  "In that list":
    "Nessa lista",
  "You already have everything in it.":
    "Você já tem tudo o que há nela.",
  "Your video sites":
    "Seus sites de vídeo",
  "No video sites yet":
    "Nenhum site de vídeo ainda",
  "Once you add one, Video sites appears in the menu.":
    "Depois de adicionar um, Sites de vídeo aparece no menu.",
  "version {n}":
    "versão {n}",
  "version {n} is ready":
    "a versão {n} está pronta",
  "Check for update":
    "Verificar atualização",
  "Browse, search and play from the sites you added.":
    "Navegue, pesquise e reproduza a partir dos sites que você adicionou.",
  "Open Video sites":
    "Abrir Sites de vídeo",
  "Any address on the internet":
    "Qualquer endereço na internet",
  "{host} and everything under it":
    "{host} e tudo que fica dentro dele",
  "The plugin is signed, and the signature fits.":
    "O plugin está assinado e a assinatura confere.",
  "The plugin is not signed, so Harbor can't tell if someone changed it.":
    "O plugin não está assinado, então o Harbor não sabe se alguém o alterou.",
  "It can run code it gets from those addresses. That code stays locked in with the plugin.":
    "Ele pode executar código que recebe desses endereços. Esse código fica trancado junto com o plugin.",
  "It can't see your files, your accounts or the rest of Harbor.":
    "Ele não vê seus arquivos, suas contas nem o resto do Harbor.",
  "Harbor can't sign in to video sites, so parts that need an account won't work.":
    "O Harbor não consegue entrar em sites de vídeo, então partes que exigem uma conta não vão funcionar.",
  "The site may ask to check that you are a person. Harbor can't do that check, so it stops there.":
    "O site pode pedir para verificar se você é uma pessoa. O Harbor não consegue fazer essa verificação, então para por aí.",
  "Update {name}?":
    "Atualizar {name}?",
  "Add {name}?":
    "Adicionar {name}?",
  "Harbor did not make it and has not checked it. Only go on if you trust the people behind it.":
    "O Harbor não criou isto e não verificou. Continue só se você confiar nas pessoas por trás.",
  "Made by":
    "Feito por",
  "It does not say":
    "Não informa",
  "Comes from":
    "Vem de",
  "What it says":
    "O que diz",
  "New addresses it may contact":
    "Novos endereços que ele pode acessar",
  "Addresses it may contact":
    "Endereços que ele pode acessar",
  "The plugin said: {message}":
    "O plugin disse: {message}",
  "1 view":
    "1 visualização",
  "Opens in your browser":
    "Abre no seu navegador",
  "{count} likes":
    "{count} curtidas",
  "{count} likes#one":
    "{count} curtida",
  "No comments.":
    "Nenhum comentário.",
  "Video site":
    "Site de vídeo",
  "Manage sites":
    "Gerenciar sites",
  "This site has nothing on its home page. Try a search.":
    "Este site não tem nada na página inicial. Tente uma pesquisa.",
  "Nothing found for {query}.":
    "Nada encontrado para {query}.",
  "Results for {q}":
    "Resultados para {q}",
  "Channels":
    "Canais",
  "Video sites":
    "Sites de vídeo",
};

export default videoSites;
