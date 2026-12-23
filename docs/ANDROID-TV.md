# HPmovies no celular e na TV

O PC é o servidor. O app (APK) abre no celular ou na TV o site que o PC publica:
quando o site muda, o app muda junto, sem reinstalar. Fontes, chaves, tradutor e
`.env` ficam só no computador.

## No PC

Encerre o `npm run dev` e, na pasta do projeto, rode:

```bash
npm run start:lan
```

O comando compila, sobe o sistema e mostra o endereço (ex.: `http://192.168.1.10:4000`)
e o link do APK. Deixe a janela aberta. Enquanto ela roda, o Windows não suspende
(a tela pode desligar); `HPMOVIES_KEEP_AWAKE=false` desliga isso. `Ctrl+C` encerra.

Reservar o IP do PC no roteador evita que o endereço mude.

## Instalar o app

O APK pronto está em `dist/apk/HPmovies.apk` (Android 7 ou superior).

- **Celular:** com o `start:lan` rodando, abra no navegador
  `http://192.168.1.10:4000/download/HPmovies.apk` e autorize instalar dessa fonte.
- **Fire TV Stick (Fire OS):** instale o app **Downloader** pela loja da Amazon.
  Em *Configurações → Minha Fire TV → Opções do desenvolvedor*, ative os apps de
  fontes desconhecidas (se o menu não aparecer, entre em *Sobre* e pressione o
  nome do aparelho sete vezes). No Downloader, digite o link do APK. Fire TV com
  Vega OS não instala APK.
- **Android TV / Google TV:** use um gerenciador que baixe ou abra APK (ou um
  pendrive).

Na primeira abertura o app procura o PC na rede. Se não achar, digite o endereço
mostrado no terminal, por exemplo `192.168.1.10:4000`. Para trocar depois, use
**Conexão com o PC** no menu lateral (na TV, também o botão Menu do controle) e
escolha **Trocar servidor**.

## Fora de casa (celular)

O [Tailscale](https://tailscale.com/download) cria uma rede privada entre os seus
aparelhos, sem abrir portas no roteador. O plano pessoal é gratuito. Uma vez só:

1. Instale no PC e no celular e entre com a mesma conta.
2. No painel do Tailscale, em *DNS*, ative **MagicDNS** e **HTTPS Certificates**.
3. No PC, rode `tailscale serve --bg 4000`.

Depois disso, **reinicie** o `npm run start:lan`. Ele passa a mostrar a linha
**Fora de casa**, com um endereço `https://nome-do-pc.….ts.net`. No app do
celular, informe esse endereço em **Conexão com o PC**, **começando com
`https://`**. Com o Tailscale ligado no celular ele funciona de qualquer lugar,
inclusive em casa.

Deixe o Tailscale ligado: se o app abrir em casa sem ele, acha o PC pela rede
local e passa a usar esse endereço; na rua será preciso informar o `https://`
de novo.

- O Tailscale não existe para Fire OS 6: nesse Fire Stick o HPmovies funciona só
  na rede de casa.
- Para outra pessoa, use o compartilhamento de máquina do Tailscale, que libera
  apenas este PC.
- Não use `tailscale funnel` nem encaminhamento de portas: o HPmovies não tem
  senha e ficaria aberto na internet.

## Filmes e séries

O vídeo de filmes e séries passa pelo PC, pois o addon local só atende nele. A
primeira consulta leva de 20 a 30 segundos, e o filme abre pausado: aperte o play.
Quando uma fonte entrega arquivos vazios ou que o aparelho não decodifica, o
player passa para a próxima sozinho; também dá para escolher em **Fonte de vídeo**.

## Toque no celular

Com os controles escondidos, o primeiro toque no vídeo só os mostra. Com eles à
vista, tocar no vídeo ou no botão pausa e retoma.

## Controle remoto

| Botão | Fora do player | No player |
| --- | --- | --- |
| Setas | Movem o foco | Em tela cheia, ◀ ▶ pulam 10 s; ▲ ▼ mostram os controles |
| OK | Abre o item | Entra em tela cheia; em tela cheia, pausa e retoma |
| Voltar | Fecha menus ou volta a página | Sai da tela cheia ou fecha o painel |
| Play/pausa, avançar, retroceder | — | Controlam o vídeo |

Na barra de tempo, ◀ ▶ pulam 10 s e ▼ vai para o play.

## Se algo não funcionar

- **App não acha o PC:** o aparelho precisa estar na mesma rede (rede de convidados
  ou isolamento de clientes no roteador bloqueiam). Use o endereço manual.
- **Firewall:** o Windows pede permissão para o Node na primeira vez; permita.
  Portas: TCP 4000 e UDP 39741.
- **TV com tela estranha:** o terminal do PC mostra
  `App aberto no aparelho (TV), WebView Chrome N`. Anote o número: ele diz quais
  recursos o navegador interno da TV suporta.
- **Lista e histórico** ficam em cada aparelho, separados por endereço: usar o
  endereço local e o do Tailscale no mesmo celular cria duas listas.

## Gerar o APK de novo

Só é preciso se algo em `android/` mudar (há uma cópia do APK atual em
`.local/apk/`, caso `dist/` seja apagada). No Windows, instale o JDK 17 e o Android
SDK 35 (Android Studio), defina `JAVA_HOME` e `ANDROID_HOME` e rode
`npm run android:build`. `android:setup` e `android:build:open` são para Linux x64.

Guarde `.local/android-toolchain/debug.keystore`: sem essa chave, uma versão nova
só instala depois de desinstalar a anterior.

## O que foi verificado

Em 22/12/2026, neste PC: descoberta UDP, `/api/app-info`, download do APK com hash
conferido e, em um navegador emulando o app (TV 960×540 só com controle, e
celular), navegação, episódio tocando, tela cheia, seek, troca de episódio e
Voltar. O APK foi testado em um celular real, onde os animes tocaram; a correção
de filmes, séries e toque no vídeo, feita depois desse teste, foi conferida no
celular emulado, pela rede local. **A TV ainda não foi testada**, e o acesso pelo
Tailscale depende da instalação.
