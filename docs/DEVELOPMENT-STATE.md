# Estado de desenvolvimento — 22/12/2026

## Filmes e séries no celular e toque no vídeo — 22/12/2026

No teste do usuário em um celular real, os animes tocaram, filmes e séries não, e o
primeiro toque no vídeo já pausava.

- O addon FMHY entrega a mídia em `127.0.0.1:7010`, que só existe no PC. A API passou a
  publicá-la em `/api/streaming/media/local/…` (`providers/local-relay.ts`), só para
  addons autorizados em loopback e só para o relay assinado deles.
- O addon repete o `Content-Length` comprimido da CDN e envia o corpo descompactado: o
  segmento inicial das fontes fMP4 chegava cortado, também no PC. O repasse pede
  `Range: bytes=0-`, o que obriga o `fetch` do addon a não aceitar compressão.
- O player abandona fontes com trechos vazios (menos de 376 bytes, 8 dos últimos 12) ou
  que o navegador não decodifica (8 falhas sem nenhum trecho aceito). Antes o hls.js
  pedia sem parar, estourava os 600 pedidos/min e derrubava a fonte seguinte.
- No toque, com os controles escondidos, o primeiro toque só os mostra.

Verificado: lint e tipos sem erros; unidade, 960 passaram, 1 ignorado e os mesmos 12
falham por ambiente; produção, 16 passaram; desenvolvimento, 253 passaram, 6 ignorados e
9 falharam: as 7 já conhecidas e 2 na compilação fria do servidor (`anime-episodes`,
`novel-provider`), que passaram ao repetir. Pela rede local, em celular emulado: um
filme pronto em 17 s e um episódio de série em 20 s, com os toques conferidos; anime
continua tocando.

Pendente: repetir no celular real e testar a TV; commit.

## App no celular e na TV, sobre o front novo — 22/12/2026

O app Android, o modo de rede local e a navegação por controle remoto de 29/10
não tinham sido commitados e sumiram do projeto. Foram recuperados de objetos
soltos do Git (cópia em `.local/recuperado-android-tv/`, fora do Git) e adaptados
à repaginada. Uso em [ANDROID-TV.md](ANDROID-TV.md).

- `npm run start:lan`: compila, atende na rede, responde à busca do app (UDP
  39741), serve `/download/HPmovies.apk`, aceita a origem do Tailscale e impede a
  suspensão do Windows.
- TV: foco inicial em "Assistir", controles do player, teclas de mídia e layout
  em 960×540.
- WebView antigo (Fire OS): legado para Chrome 60+, `??`/`??=` rebaixados
  (`experimental.enableNativePlugin: false` só no build), polyfills de `AbortSignal`
  e alternativas de CSS. Não usar `postcss-preset-env` com
  `color-functional-notation` e `preserve`: quebra o `background-clip: text`.
- APK: o mesmo de 29/10 (`dist/apk/HPmovies.apk`), não precisa recompilar.

Verificado: lint e tipos sem erros; unidade, 955 passaram, 1 ignorado e os mesmos
12 falham por ambiente; navegador, 250 passaram, 6 ignorados e as mesmas 7 de
antes falharam (uma oitava, o Esc nas configurações, foi corrigida e passou de
novo); build de produção, 16 passaram e os 56 pacotes são ES2018. Rede real neste
PC (`npm run start:lan`, descoberta, `/api/app-info`, download com hash igual) e
app emulado no Edge (TV só com teclas, celular 412×915), com um episódio real
tocando. **Não testado em TV ou celular reais**, nem pelo Tailscale (não
instalado). A CSS de WebView antigo foi conferida só por emulação.

Pendente: instalar no Fire Stick (no celular já está) e anotar a versão do WebView que
o terminal mostrar; instalar o Tailscale (usuário).

## Repaginada do frontend — 22/12/2026

Menu sem itens repetidos, "Hoje no ar", Top 10, sorteio por clima, próximo
episódio no "Continue de onde parou" e sinopses em português pelo Argos. Ver
[FRONTEND-DESIGN.md](FRONTEND-DESIGN.md#repaginada-de-22122026).

Verificação: lint e build passaram; 930 testes de unidade passaram e os mesmos 12
falham por ambiente; navegador (Edge via `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, o
Chromium do Playwright não está instalado): 247 passaram, 6 ignorados e 7
falharam. Essas 7 (`external-subtitles`, `intro-skip`, `subtitle-availability`)
falham igual no último commit, antes de qualquer mudança desta sessão. Capturas
em 1440, 390 e 320 px sem rolagem lateral; tradução conferida com o Argos real.

Pendente: investigar essas 7 falhas; tradução de sinopses de filmes e séries.

## Tradução local de volta, agora no Windows — 22/12/2026

Após a formatação, a máquina não tinha mais os modelos (antes rodavam em WSL).
Instalados: Python 3.12 (winget, só para o usuário), Argos EN→PT-BR 1.9 pelo
`npm run setup:translator`, Ollama (instalado pelo usuário) e `qwen3.5:9b`.

Mudanças: o instalador e o iniciador do tradutor funcionam no Windows; faixas sem
rótulo confiável têm o idioma identificado pelo conteúdo (o MovieBox marcava 12
idiomas como inglês, escondendo uma legenda em português); a origem sugerida para
traduzir é o inglês. Ver [AUTOMATIC-SUBTITLES.md](AUTOMATIC-SUBTITLES.md).

Verificação real (Legend of the Galactic Heroes, episódio 1, só com inglês):

- Inglês pelo Argos: 361 falas em 6 s, tempos preservados. No player (Edge), o
  botão gerou a faixa em poucos segundos e a fala apareceu no vídeo.
- Precisão do Argos: boa em geral; frases cortadas entre duas falas podem sair
  erradas. Juntá-las antes melhora a construção, não as expressões (não feito).
- Francês pelo Ollama: 363 falas em 6,5 min, medidos junto com outros testes;
  modelo 87% na GPU. O usuário decidiu não trocar o modelo: o foco é o inglês.

Testes: 922 passaram e os mesmos 12 falham por ambiente. Lint e build passaram.

Retomada: reiniciar `npm run dev` (deve aparecer
`[legendas] Tradutor local EN→PT-BR`) e recarregar o episódio. Sem o Argos no ar,
o inglês cai no Ollama e leva minutos.

## Toko local, Stremio em animes e torrents — 22/12/2026

Causas do "sem acesso" no Toko:

- O serviço de índice de episódios parou de repetir o `id` na resposta e o
  validador recusava o índice inteiro.
- Os provedores trocam de CDN e os hosts novos não estavam nas listas.
- O Stremio demorava cerca de 8 s e era descartado pela janela de 1,5 s, por
  isso não aparecia nos animes.

O que mudou:

- A primeira resposta sai assim que há uma fonte; `?complete=1` entrega o
  restante e o player junta as opções sem trocar a fonte atual.
- `TATAKAI_TRUST_PROVIDER_MEDIA`/`TOKO_TRUST_PROVIDER_MEDIA` (desligado por
  padrão). Ver [LOCAL-SOURCE-HOST.md](LOCAL-SOURCE-HOST.md).
- Torrents por episódio (`/api/content/anime/:id/episodes/:episode/torrents`),
  filtrados por temporada e episódio; o usuário abre ou copia o magnet.
- 31 provedores do Toko 4.5.11 registrados (vídeo, torrent, mangá e novel).
- Nomes na interface: "Toko local" (pacote instalado) e "Toko externo"
  (adaptador para um servidor separado, desligado).
- Capítulos de grupos diferentes navegam dentro do mesmo grupo. A lista em
  Fontes mostra 60 por vez, com filtro. Espanhol aparece por extenso.

Filtro de menores: no commit `3baaab6`, `adult-safety.ts` entrou com as listas
de tags e gêneros bloqueados comentadas e vazias (o filtro por texto e por idade
continuava). As listas foram restauradas e os testes do filtro voltaram a passar.
Não desativar.

Verificação real nesta data (configuração do `.env`, portas separadas):

- Índices: Attack on Titan 25, Frieren 28, Demon Slayer 26, One Piece 1180.
- Primeira resposta em cerca de 1,5 s; completa em 9 a 17 s, com `nebula`,
  `anizone`, `moviebox` (quando tem o título) e FMHY. Player em 1080p com
  legenda PT no Edge. Durações coerentes entre provedores, o que não prova que
  cada vídeo é o episódio certo.
- Mangá One Piece: 6.393 capítulos em inglês; a primeira listagem leva uns 35 s.
  Páginas abriram em `demonicscans`, `leercapitulo`, `mangakatana` e `mangapill`.
  Novel Overlord: 310 capítulos em `atsu-novel`; outros provedores de novel
  responderam só em parte. Essas fontes não trazem português (inglês e espanhol).

Testes: 908 passaram e 12 falham neste Windows por ambiente (symlink sem
permissão, `python3` ausente, sinais e separadores de caminho). Lint e build
passaram.

Retomada: reiniciar `npm run dev` para o host de fontes e o `.env` novos
valerem. Configuração em `.local/sources/sources.json`; a anterior está em
`sources.4.5.11-minimo.json`. Sem commit, push ou deploy. Ficaram de fora:
provedores franceses, MovieBox para filmes e os que só entregam páginas
incorporadas ou mídia cifrada. `src/toko.kai` é uma cópia antiga sem uso.

## Sites de streaming adulto — 24/11/2026

O usuário restaurou o filtro de menores e pediu a integração de animeshentai.biz,
assistirhentai.com e muitohentai.com. Nenhum tem API. Todos usam o player do
Blogger, que oferece MP4 progressivo de 360p. O novo provedor `adult-sites`
segue o padrão das outras fontes: `ADULT_SITES`, autorização de conteúdo e
domínio `googlevideo.com`. O player do muitohentai protegido por Referer não é
usado. Gêneros como Lolicon, Shotacon e Vida Escolar bloqueiam a obra. Também
foi corrigido o envio de mais de cinco títulos ao Tatakai, que gerava "Informe
até cinco títulos". Teste real: AniList 212667 com 7 episódios e 3 fontes no
episódio 1. O gateway entregou MP4 no início e perto do fim do arquivo.

720p: o assistirhentai hospeda alguns episódios em `videos.assistirhentai.com`,
com player video.js próprio. O provedor confere o `ftyp` e a altura no `tkhd`
antes de oferecer o arquivo, e o 720p aparece antes dos espelhos de 360p
(domínio `assistirhentai.com` em `ADULT_SITES_ALLOWED_STREAM_DOMAINS`). O "HD"
do animeshentai é o próprio Blogger (SABR) e não serve. O `vitest.config.ts`
agora zera as variáveis adultas, para o `.env` do desenvolvedor não ligar sites
reais nos testes.

Correção: o Blogger também oferece o MP4 progressivo de 720p (itag 22) quando
o envio é HD. A primeira análise usou um vídeo sem HD e concluiu, errado, que
só havia 360p. O provedor agora devolve 1080p/720p/360p, do maior para o menor,
nos três sites. Resultados vazios de mídia deixaram de ir para o cache. Passaram
910 testes, lint e build. Detalhes em [ADULT-CONTENT.md](ADULT-CONTENT.md).

## Conteúdo adulto opcional — 24/11/2026

Nova seção 18+ com títulos `isAdult` do AniList, desligada em dois níveis:
`ADULT_CONTENT_ENABLED=true` no backend e “Mostrar conteúdo adulto (18+)” em
Sua experiência, com confirmação de idade. As rotas `/api/adult/*` exigem o
cabeçalho `X-HPMovies-Adult: 18+`. O menu ganha “Conteúdo adulto” (`/adult`),
com catálogo, busca, tags, detalhes e player próprio. O conteúdo adulto não
entra em histórico, lista nem Continuar assistindo. Detalhes, rotas e
configuração em [ADULT-CONTENT.md](ADULT-CONTENT.md).

Obras que retratam menores são sempre bloqueadas. Esse limite não é
configurável. A pedido do usuário, o filtro foi reduzido a sinais fortes: saíram
Age Gap, Flat Chest, Coming of Age, Teens' Love, Shoujo e “child/kids/young”
genéricos. Na amostra real de 528 títulos, o bloqueio caiu de 288 para 185 (35%).

Reprodução: as fontes existentes (Tatakai/Toko) e a hentai-api opcional
(`HENTAI_API_URL`) são consultadas em paralelo por ID do AniList e títulos. A
hentai-api publicada não funciona hoje. O DNS da busca do HAnime morreu, o
hanime.tv usa Turnstile/CSRF e o HentaiHaven responde 403. Os schemas dela
também respondem 422 nas rotas de busca, detalhes e fontes. O cliente tolera as
duas formas de resposta para uma versão corrigida. Teste real com
`ADULT_CONTENT_ENABLED=true` em portas separadas: o catálogo trouxe 19 a 24
títulos por fileira. O Tatakai encontrou índice de 12 episódios para um título.
Nenhuma fonte entregou vídeo nos quatro títulos testados: dois 404 e dois 503.

Passaram 892 testes em 74 arquivos, typecheck, lint e build. A validação visual
com Playwright não rodou: os navegadores dele exigem `sudo npx playwright
install-deps` neste WSL (faltam `libnspr4.so` e `libasound2t64`).

## Lista de episódios e nova tentativa de reprodução — 24/11/2026

Listas preenchidas aparecem normalmente nos detalhes e no player, inclusive
quando os títulos e miniaturas vêm do catálogo. A falha do índice original
continua registrada no diagnóstico. A lista mostra erro e ação de recuperação
quando não consegue trazer episódios. A indisponibilidade de vídeo aparece na
área do player do episódio selecionado.

As ações de tentar novamente renovam a consulta das fontes do episódio em foco.
O navegador envia `refresh=1` apenas em nova tentativa explícita. O Tatakai
repassa o pedido ao host local. O Stremio refaz a consulta de streams na origem
configurada e aproveita o manifesto já carregado. O servidor evita que a resposta
com links temporários seja armazenada no cache HTTP. A troca de episódio volta
à consulta normal. O player preserva a posição e a intenção de reprodução ao
renovar uma sessão já aberta.

Em Blast of Tempest, a lista exibiu 24 episódios sem o aviso e manteve a
miniatura de First Kiss. A nova tentativa real do episódio 7 consultou as fontes
e ainda retornou HTTP 404, sem candidatos. Captura em
`/tmp/hpmovies-blast-episode-list-retry.png`. As verificações de recuperação
com mídia e provedores sintéticos são separadas desse resultado real.

Passaram 848 testes em 71 arquivos e 32 cenários Playwright distintos em desktop
e celular. Lint, build e `git diff --check` também passaram.

## Diagnóstico do Tatakai, Toko e Nebula — 24/11/2026

O host local Tatakai respondeu em `/health` e carregou a extensão Toko, que
lista Nebula e AniZone como fontes de anime. O adaptador Toko HTTP independente
está desativado nesta configuração. Ele requer um serviço próprio e habilitá-lo
na mesma porta não criaria uma fonte adicional.

O índice do Nebula respondeu HTTP 523 para Blast of Tempest, One Piece, Attack
on Titan e Chainsmoker Cat. O host local traduziu isso para HTTP 502 no índice.
Na consulta de mídia, Nebula retornou zero candidatos nos quatro casos.
O código 523 mostra que a Cloudflare não alcançou o servidor de origem na
consulta do índice. [Documentação da Cloudflare](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-523/)

AniZone retornou um candidato em One Piece E1, Attack on Titan E1 e Chainsmoker
Cat E2. A API validou o vídeo nos três casos usando seleção Tatakai explícita.
No navegador, One Piece E1 e Attack on Titan E1 foram reproduzidos com AniZone
selecionado. Áudio e quadros foram decodificados e o vídeo avançou após seek a
90 s. Os frames amostrados foram conferidos. Capturas locais em
`/tmp/hpmovies-tatakai-control-21.png` e `/tmp/hpmovies-tatakai-control-16498.png`.
Chainsmoker Cat foi conferido apenas pelo contrato da API nesta rodada.

Em Blast of Tempest E7, a extensão retornou `empty` para Nebula e AniZone. O
addon Stremio, com manifesto ativo, também retornou zero streams. A rota final
continuou em HTTP 404 com os aliases inglês e original do anime. O índice
substituto forneceu os 24 episódios e miniaturas pelo Cinemeta.

O cliente agora distingue `error` e `timeout` de um resolvedor configurado
quando a resposta chega sem fontes. Trata essa falha explícita como temporária,
permite nova consulta e evita guardá-la como ausência de vídeo. Um resultado
`empty` continua sem mídia, como na amostra de Blast of Tempest. A mensagem da
lista substituta passou a indicar explicitamente a falha do índice de vídeo.
Passaram 843 testes em 71 arquivos, lint, build e `git diff --check`.

## Miniaturas de Blast of Tempest durante a falha da fonte — 24/11/2026

A fonte principal de anime falhou ao carregar o índice de Blast of Tempest
(AniList 14075). O host local retornou HTTP 502 para o índice e o serviço de
metadados que ele consulta respondeu HTTP 523. A consulta de vídeo do episódio
7 retornou zero fontes no host local. O addon FMHY estava ativo e também
retornou zero streams para IMDb tt2294048, temporada 1, episódio 7. A
numeração coincide com o catálogo do distribuidor, que chama o episódio
“First Kiss”. [Aniplex of America](https://aniplexusa.com/blastoftempest/)

Quando nenhuma fonte entrega um índice, a API agora tenta recuperar títulos e
miniaturas do Cinemeta pelo mapeamento AniList–IMDb já usado na reprodução e
nas legendas. A lista mantém os IDs do anime, respeita as temporadas e os
deslocamentos validados e informa que o vídeo será consultado por episódio.
O índice original tem prioridade quando disponível. O AniList ainda fornece
a lista numerada se a consulta de metadados falhar. No player, o episódio
atual aparece como selecionado até haver uma fonte preparada.

Em verificação local sem fixtures de rede, Blast of Tempest mostrou 24
episódios e 24 URLs de miniaturas distintas. As imagens dos episódios 6, 7 e
8 carregaram no navegador. A navegação dos detalhes ao episódio 7 preservou
`tatakai:14075:7` e mostrou “First Kiss” e a imagem do episódio. A interface
foi conferida em desktop e a 320 px, sem overflow ou erros JavaScript.
O episódio 7 continuou indisponível para reprodução nas fontes configuradas.

Passaram 840 testes em 71 arquivos, 24 cenários Playwright em desktop e
celular, lint, build e `git diff --check`. Capturas temporárias em
`/tmp/hpmovies-tempest-desktop.png` e `/tmp/hpmovies-tempest-mobile.png`.
As correções locais ficaram no workspace com as alterações já preparadas
preservadas.

## Conexão Stremio recuperada e inicialização automática — 08/11/2026

Causa do erro “Não foi possível conectar ao addon Stremio”: frontend, API,
source host e tradutor estavam ativos, mas não havia processo escutando em
`127.0.0.1:7010`. `npm run dev` ainda não incluía o addon; a etapa anterior exigia
um segundo terminal com `npm run dev:stremio`. O serviço foi reiniciado e a
consulta de The Housemaid voltou com 21 fontes, sem demonstração. A descoberta
de fontes é separada das verificações reais de reprodução abaixo.

Corrigido o ciclo de vida para não depender desse segundo comando. **Agora basta
`npm run dev`**, com a configuração privada local já existente. `npm start`
também integra o addon opcional ao ciclo de vida, após build, sem fazer deploy.
O supervisor é habilitado somente pelo opt-in de loopback e manifesto local
exato autorizado. Não inicia executáveis para addons públicos/desativados.
Um serviço existente só é reutilizado após conferir readiness, identidade FMHY
e capacidades do manifesto; seu processo não é encerrado pelo aplicativo.
Porta ocupada por serviço diferente é recusada. Filhos próprios recebem até
três reinícios com intervalos crescentes, sem loop infinito. Sinais durante a
inicialização cancelam o filho e limpam os recursos já criados. Logs permanecem
limitados, sem copiar URLs de mídia ou erros privados do upstream. O launcher
separado continua disponível para diagnóstico.

Verificação desta etapa:

- **827 testes em 70 arquivos**, aprovados com `npm test -- --maxWorkers=2`.
  Incluem 18 contratos do supervisor opcional, seis do launcher de
  desenvolvimento e dois adicionais do ciclo de vida de produção. Mocks e
  serviços HTTP sintéticos cobrem opt-in, reuso, ownership, reinício, porta
  divergente, cancelamento, encerramento e ausência de logs privados. A primeira
  rodada com paralelismo padrão falhou no teste preexistente de expiração de
  downloads de mangá durante a carga de validação; a rodada com dois workers
  passou integralmente, sem mudar esse teste nem a implementação de downloads.
- Lint, build com TypeScript e `git diff --check` aprovados. Permanece o aviso
  conhecido do chunk Watch/HLS acima de 500 kB.
- Reinício real completo: todos os serviços foram encerrados e **somente
  `npm run dev`** foi executado. O processo FMHY passou a ser filho do launcher
  do aplicativo. Um encerramento controlado desse filho foi recuperado
  automaticamente em **823 ms**, com a identidade do manifesto conferida.
- Reprodução real, sem fixtures, interceptação ou fallback de demo:
  **Inception** via Stremio: 16 fontes, Nashira, áudio/vídeo 3840×1598;
  **Attack on Titan T1/E1** via Stremio: 13 fontes, Yildun, 3840×2160;
  anime nativo **`tatakai:16498:1`**: 18 fontes, Wezen, 1920×1080, mantendo
  o ID nativo e a fonte Stremio selecionada após seek. Todos avançaram antes e
  depois de seek, sem erro de página ou overflow em 320 px. Frames amostrados
  foram inspecionados; isso não audita filme/episódio integral, idioma do áudio,
  sincronização das legendas ou disponibilidade de todos os títulos/servidores.
  Uma imagem de catálogo TMDB falhou, sem afetar a reprodução da amostra.

Evidência normalizada, sem URLs de mídia:
[recuperação Stremio](validation/2026-11-08-stremio-recovery.json).
Instruções atuais em [STREMIO-INTEGRATION.md](STREMIO-INTEGRATION.md).
Serviços deixados ativos em loopback nas portas 5173, 4000, 7010, 8099 e 5000.
No browser já aberto na tela de erro, clicar “Tentar novamente” ou recarregar.
Não houve mudança de `.env`, fontes privadas, licenças ou dependências do
aplicativo, nem commit, push ou deploy. Bibliotecas temporárias do Chromium
foram novamente extraídas em `/tmp` para a validação local.

## Histórico, episódio nos cards e fundo do cinema concluídos — 07/11/2026

Retomada após a interrupção de energia. As mudanças anteriores de fontes,
catálogo completo, OpenSubtitles e tradução por IA foram preservadas. Esta etapa
corrigiu as três falhas visuais e de contexto relatadas nas últimas capturas.

- Filmes e séries no histórico recuperam título, fundo e pôster pelo IMDb e tipo
  exatos do ID de reprodução. Os registros antigos `Filme · tt…` são enriquecidos
  ao aparecer no carrossel ou histórico, sem limpar o armazenamento, duplicar
  entradas ou alterar posição, duração, data, conclusão e ordem. Metadados têm
  cache, deduplicação e no máximo quatro consultas simultâneas. Se a consulta
  falhar, aparece “Filme” ou “Série”; nenhuma mídia real ganha o selo de demo por
  estar sem metadados. O selo exige ID demo ou `isDemo: true` explícito.
- Cards de anime mostram “Episódio N”; séries mostram temporada e episódio.
  A numeração vem do ID efetivamente assistido, inclusive no histórico antigo.
  Filmes recebem a identificação “Filme”. Os links conservam a intenção de
  retomada e o contexto de cinema após reload.
- O carregamento inicial e o player recebem fundo/pôster dos detalhes ou do
  histórico imediatamente. URLs diretas e o formulário IMDb também consultam
  metadados em paralelo à reprodução. O pôster serve de fallback quando não há
  fundo. Metadados atrasados enriquecem o histórico e o player sem remontar o
  vídeo, perder a posição ou consultar a mídia novamente. Contexto de anime
  continua separado do cinema. Não são persistidos episódios completos,
  descrições extensas, fontes, tickets ou URLs de imagem com credenciais/query.
- Corrigida uma corrida preexistente no catálogo: buscar e trocar rapidamente
  o tipo podia apagar `q` antes do render da navegação. Filtros agora mesclam a
  query atual do browser. Busca, streaming, região, página e temporada continuam
  no retorno dos detalhes/player. Regressão determinística incluída.

Verificação desta etapa:

- **801 testes em 68 arquivos** aprovados (`npm test`), incluindo preservação e
  saneamento do histórico, identidade/numeração/links e fila de metadados.
- **72 cenários distintos de navegador** aprovados em desktop/celular nas
  rodadas de histórico, catálogo, formulário IMDb, fluxo do player, entrada por
  cards, índice de anime e recuperação de fontes. Incluem 12 novos cenários de
  histórico/cinema e dois da corrida dos filtros. Fixtures sintéticas e eventos
  de mídia simulados testam contratos de interface e persistência; não comprovam
  reprodução de um filme ou episódio externo. As verificações de HLS público
  usadas nas regressões também não comprovam identidade/idioma de anime.
- Lint, build com TypeScript e `git diff --check` aprovados. Permanece o aviso
  conhecido do chunk Watch/HLS acima de 500 kB.
- Verificação externa de metadados e imagens, sem interceptação HTTP: The
  Housemaid (`tt27543632`), The Nightmare Before Christmas (`tt0107688`), The
  Godfather (`tt0068646`) e Breaking Bad (`tt0903747`, T2/E3). Histórico legado
  semeado em navegador isolado; títulos e imagens reais foram carregados,
  tempos/datas preservados, sem selo falso de demo. Fundo do filme antes da
  mídia e após reload, desktop e 320 px conferidos, sem overflow ou erro de
  página. Não houve revalidação integral da reprodução nesta etapa.

Evidência normalizada:
[histórico e cinema](validation/2026-11-07-history-cinema-ui.json).
Capturas inspecionadas em `/tmp/hpmovies-history-cinema-real/`.
As bibliotecas temporárias do navegador precisaram ser restauradas após a queda;
para Playwright nesta máquina, usar
`LD_LIBRARY_PATH=/tmp/hpmovies-browser-libs/extracted/usr/lib/x86_64-linux-gnu`.
São bibliotecas extraídas em `/tmp`, sem nova dependência do aplicativo.

Os serviços foram reiniciados e deixados ativos em loopback nas portas 5173,
4000, 7010, 8099 e 5000. Para reiniciar após outra queda: `npm run dev:stremio`
e `npm run dev`, em terminais separados. Abrir `http://127.0.0.1:5173/` ou
`/library?tab=history`; os cards antigos serão atualizados pelos metadados sem
apagar o progresso. Código e resultados salvos no workspace. Sem commit, push,
deploy, alteração de `.env`, licenças ou bundle privado nesta retomada.

## Retomada concluída: fontes nos animes, OpenSubtitles/IA e catálogo completo — 07/11/2026

Esta seção substitui as limitações da etapa inicial abaixo: o catálogo não fica
mais restrito a oito títulos e as novas fontes já entram diretamente no player
dos animes, sem exigir busca manual no catálogo de filmes e séries.

`StreamingRegistry` consulta os provedores antigos e Stremio em paralelo. Usa
`resolveIdentity` do mapeamento já empregado nas legendas para ligar AniList a
IMDb/temporada/episódio; recusa correspondência ambígua, mantém ID e metadados
do episódio AniList e deduplica fontes sem misturar legendas nativas de vídeos
diferentes. Uma falha externa preserva os vídeos disponíveis. Stremio também
pode recuperar episódios quando a fonte anterior falha. O filtro explícito de
fonte no resolver continua respeitado. Índices de episódios não foram inventados.
Os detalhes permitem consultar o player mesmo se o índice antigo estiver vazio.

OpenSubtitles agora tem busca sob demanda em **48 idiomas**, lista de versões,
release, formato e downloads reais quando fornecidos. A seleção acontece em
Configurações do player > Buscar no OpenSubtitles. O download usa tickets locais
validados, sem receber URL arbitrária do browser. A faixa escolhida mantém o
vídeo montado e a posição, acompanha as fontes do mesmo episódio e não vaza para
o próximo. Desativação manual, tamanho, fundo e sincronização foram preservados.
O diálogo mantém foco modal, retorno de foco, Escape, tela cheia e layout a 320 px.

As versões externas recebem a oferta de tradução na seção Sua experiência, mesmo
quando existe uma legenda portuguesa ou uma tradução anterior. O Argos instalado
permanece preferido para inglês. Outros idiomas e origem não identificada podem
usar o Ollama local com `qwen3.5:9b`, já instalado, sem baixar outro modelo.
`AUTOMATIC_SUBTITLES_OLLAMA_ENABLED=true` foi acrescentado ao ambiente privado;
o exemplo público explica as três opções de configuração. Não houve alteração
dos scripts/modelos Python. IDs, ordem e timestamps são reconstruídos fora da IA;
respostas incompletas, repetidas ou truncadas falham integralmente. Um job
multilíngue por vez, lotes de 16 falas/1.800 caracteres e limite total de 30 minutos.
Parar acompanhamento interrompe o polling e informa que o job pode continuar.
O aviso de tradução automática permanece. Qualidade não é garantida em todos
os idiomas; modelo indisponível tem mensagem própria e não interrompe vídeo.

O catálogo padrão usa a origem oficial do Cinemeta para páginas de 50 entradas,
sem a lista editorial fixa. Busca e filtros de streaming/região combinados usam
o GraphQL público do JustWatch, sem chave privada. Foram encontrados **256
provedores distintos**, 48 no Brasil e 235 nos EUA, com interseção entre regiões.
Netflix, Disney+, Prime Video e outros são retornados pela fonte; Hulu apareceu
nos EUA. A troca de região limpa um provedor incompatível. Filtros e página
seguem na URL, nos detalhes, no player e no retorno. O filtro de streaming usa
assinatura (`FLATRATE`), separado de compra/aluguel. Metadados não comprovam
reprodução ou disponibilidade das fontes de vídeo.

Verificação final: **781 testes em 66 arquivos**, lint e build com TypeScript
aprovados. **55 cenários de navegador aprovados e um fullscreen móvel pulado**,
incluindo regressões do player, legendas, tradução, fontes e catálogo. O aviso
conhecido do chunk Watch/HLS acima de 500 kB continua. Fixtures de contrato e
vídeo público de teste estão separados das verificações externas reais abaixo.

Verificações reais, sem interceptação de rotas:

- Attack on Titan (`16498`), episódio 1: 13 fontes na rodada final, incluindo
  BingeBang e outras do addon no mesmo episódio `tatakai:16498:1`. Wezen MP4
  decodificou áudio/vídeo a 1920×1080, duração de 1.439,29 s. A busca mostrou
  14 versões inglesas; a escolhida foi baixada e traduzida pelo Argos, com
  **324 entradas**. Houve texto português visível, vídeo sem remount ou perda
  de posição, sem erro de página ou overflow a 320 px. É amostra de reprodução,
  não inspeção integral do episódio nem garantia de sincronização de cada fala.
- Matrix: busca inglesa retornou 55 ofertas de tradução e espanhola 38.
  Esses números são descoberta, não tradução integral dessas 93 versões.
- Ollama: três falas sintéticas em espanhol e duas em francês foram traduzidas
  com intervalos preservados. Carga inicial de 65,179 s; modelo aquecido, 1,153 s.
  São testes reais do modelo com texto sintético, separados dos arquivos reais
  do OpenSubtitles. Não demonstram qualidade universal.
- Catálogo: filmes com 50 e 46 títulos nas páginas 1 e 2, sem sobreposição;
  séries com 50; Netflix BR 48, Disney+ BR 49, Hulu EUA 46; busca por título
  combinada com Netflix funcionou. Filtros, retorno, desktop e 320 px conferidos,
  sem erro de página ou overflow. Não se afirma auditoria de todos os títulos.

Evidências sem URLs de mídia ou legendas integrais:
[anime/OpenSubtitles](validation/2026-11-07-anime-opensubtitles-playback.json),
[IA e descoberta](validation/2026-11-07-opensubtitles-translation.json) e
[catálogo completo](validation/2026-11-07-cinema-full-catalog.json).
O primeiro checker do anime esperou visibilidade de um elemento HTML `track`
oculto; a espera foi corrigida para presença no DOM e a nova rodada passou,
sem alterar o aplicativo por causa dessa falha do checker.
Capturas locais em `/tmp/hpmovies-anime-subtitles-1794061161588/` e
`/tmp/hpmovies-cinema-full-real-1794061114146/`.

Retomada: `npm run dev:stremio` e `npm run dev` em terminais separados; catálogo
em `http://127.0.0.1:5173/cinema`. A validação deixou os serviços em loopback
ativos nas portas 5173, 4000, 7010, 8099 e 5000. O Ollama existente usa 11434.
Teste real adicional: `npm run test:anime-subtitles:real`. Playwright precisou
do mesmo `LD_LIBRARY_PATH` temporário descrito na seção anterior. Instruções
atuais em [STREMIO-INTEGRATION.md](STREMIO-INTEGRATION.md). `.env`, bundle privado
e checkout FMHY permanecem ignorados. Sem commit, push, deploy ou dependências
novas no HPmovies; permanecem os riscos upstream documentados na etapa inicial.

## BingeBang, Stremio e filmes e séries — 07/11/2026

Implementados catálogo `/cinema`, busca por título, detalhes e temporadas com
índice real Cinemeta. A abertura segue IMDb, temporada e episódio explícitos;
filmes usam recurso `movie`. O formulário `/sources?kind=stremio` também permite
consultar animes por IMDb. Não há conversão automática AniList para IMDb.
Os detalhes dos animes existentes oferecem uma busca nas novas fontes pelo
título e tipo, para escolher a edição IMDb correspondente antes de assistir.
O player preserva o retorno aos detalhes ou ao formulário após reload e entre
episódios. Episódios futuros não oferecem ação de reprodução. Layout validado
em desktop e a 320 px, mantendo a identidade e os componentes existentes.

A seleção inicial tem oito filmes e oito séries com metadados consultados no
Cinemeta e identificação editorial. A listagem popular respondeu 403 nesta rede;
buscas e metadados funcionaram. Nas amostras, a busca retornou até 20 títulos;
não se afirma paginação exaustiva. Sinopses e títulos preservam o idioma da fonte.

O addon `RisPNG/fmhywebstremio` v1.24.1, revisão
`e50be0f870af2d4ba964a04e4009bf979b18668d`, foi instalado separadamente em
`.local/fmhywebstremio`, com licença MIT preservada. O patch versionado
`scripts/fmhy-hpmovies.patch` amplia de quatro para nove as tentativas BingeBang
e conserva nomes nativos no seletor. O prazo original continua limitado; isso
não garante nove fontes disponíveis. O launcher `npm run dev:stremio` restringe
o listener a `127.0.0.1:7010`, supervisiona seu filho e omite logs upstream que
poderiam expor URLs temporárias. Instalação upstream relatou 36 vulnerabilidades,
duas críticas; não foi aplicado audit fix nem preparado deploy.

Os nomes fornecidos pelo usuário foram Aldebaran, Markab, Yildun, Vega, Sirius,
Wezen, Fomalhaut, Nashira e Botein. O protocolo nativo usa search, página de
reprodução e tickets em `/api/player/sources` e `/api/player/resolve`; não oferece
nove APIs públicas estáticas. Oito nomes apareceram nas amostras; Botein não
retornou. GET `/tv` respondeu 403, mas o fluxo nativo via addon funcionou.
O registro embarcado e o README upstream divergiam sobre a saúde de BingeBang;
nenhum deles substitui uma consulta real.

Stremio agora aceita filmes, IDs agregados `all`, opt-in para relay da mesma
origem loopback e timeout configurável. MP4 `media.bin` exige MIME e assinatura
verificados em leitura limitada. Cabeçalhos arbitrários, torrents, redirects e
origens locais diferentes continuam recusados. A configuração privada `.env`
foi atualizada somente nas três chaves Stremio; não foi versionada. Nenhuma
dependência foi adicionada ao aplicativo. Bundle privado e fontes antigas
permanecem intactos.

Verificação final do código: **740 testes em 62 arquivos**, lint e build com
TypeScript aprovados. Permanece o aviso conhecido do chunk player/HLS acima de
500 kB. **28 cenários distintos de navegador** passaram em desktop e celular
(24 de catálogo/fontes e quatro da busca a partir dos animes). Usam fixtures
explícitas e são independentes das
amostras externas. Foram conferidos busca, tipos, paginação de contrato, temporadas,
episódios futuros, IMDb, teclado, reload, retorno, estados de erro e regressão
das fontes de anime, mangá e novel.

Verificação real de protocolo BingeBang, separada dos testes: Breaking Bad S01E01
retornou oito fontes; Attack on Titan S01E01, quatro; Inception, sete. Nas duas
últimas consultas houve timeout parcial upstream, preservado no relatório.
Playlists, segmentos e MP4/Range foram amostrados. O browser usando a configuração
com todas as fontes habilitadas recebeu respectivamente 14, 10 e 11 candidatos.
Yildun foi selecionado nas séries e Nashira no filme. Os três decodificaram vídeo
e áudio, avançaram por oito segundos antes de seek e quatro depois, sem erro de
página ou overflow a 320 px. Resoluções observadas: 3840×2160 nas séries e
3840×1598 no filme; não se afirma resolução nativa da produção original.
Os frames amostrados foram inspecionados, mas episódio integral, identidade
audiovisual completa, idioma falado e todos os servidores não foram auditados.
Não foram oferecidas faixas externas de legenda nas fontes escolhidas; o frame
de Inception mostrou texto inglês embutido no próprio vídeo. Não há promessa
de áudio ou legenda PT-BR nessas novas fontes.

Uma quarta reprodução real selecionou manualmente Wezen em Breaking Bad S01E01:
MP4 1920×1080, áudio e vídeo decodificados, seek seguido de avanço, respostas
206 e sem overflow a 320 px. Isso verifica o caminho `media.bin` no browser,
além da sondagem limitada do backend. Fontes e durações variaram entre consultas;
o relatório conserva os valores de cada execução, sem tratá-los como fixos.

Detalhes, preparação reproduzível, limites e comandos em
[STREMIO-INTEGRATION.md](STREMIO-INTEGRATION.md). Evidências sem URLs assinadas:
[protocolo](validation/2026-11-07-fmhy-protocol.json) e
[player real](validation/2026-11-07-stremio-playback.json).
Capturas temporárias em `/tmp/hpmovies-stremio-live-1794030183649/`.
O caso MP4 está em `/tmp/hpmovies-stremio-live-1794030351200/`.

Retomada local: `npm run dev:stremio` em um terminal, `npm run dev` em outro e
abrir `http://127.0.0.1:5173/cinema`. As duas instâncias desta validação foram
mantidas ativas. Para repetir o teste real, `npm run test:stremio:real`.
Playwright usou bibliotecas extraídas em
`/tmp/hpmovies-browser-libs/extracted/usr/lib/x86_64-linux-gnu` via
`LD_LIBRARY_PATH`, sem instalação de sistema. Sem commit, push ou deploy.

Retomada atual: desenvolvimento com `npm run dev`, frontend em
`http://127.0.0.1:5173`, API em `:4000`, fontes em `:8099` e tradutor opcional
em `:5000`. A produção também foi compilada; `npm start` usa `:4000` para
site/API. Não execute os dois modos nas mesmas portas auxiliares.
Branch integrada: `main`.

## Revisão geral de legendas — 04/11/2026

Chainsmoker Cat / Yani Neko (`207141`) voltou a oferecer PT-BR completo nos 12
episódios da amostra. O E1 tinha legendas em hosts não configurados; E2/E4 também
expuseram o nome de idioma `Portuguese (Brazilian)`, antes não reconhecido. Foram
validados e habilitados seis hosts exatos na configuração privada local, sem
alterar bundle, licenças ou versionar ambiente/URLs de mídia.

O fluxo geral agora reconhece mais nomes explícitos de idiomas, mantém ASS/SSA
com cabeçalhos permitidos e valida SRT/VTT/ASS pelo parser compartilhado. A seleção
prefere faixas completas antes de Forced/Signs/Songs/Dubtitle e, com a mesma
cobertura de português, prefere áudio japonês. Escolhas manuais e legendas
desativadas continuam preservadas. O resumo mostra o áudio da fonte ativa.

O player mostra carregamento, detecta VTT sem falas e oferece outra faixa
portuguesa sem ciclos. Ausência de português tem orientação e ação de nova
consulta. Essa consulta preserva posição e intenção de reprodução; reativar uma
faixa invalida o erro e o carregamento anteriores. Alertas foram conferidos a
320 px e os botões têm alvo mínimo de 44 px.

Verificação: 269 testes afetados em 12 arquivos; 34 cenários distintos de navegador
em desktop/celular; lint, TypeScript, build e diff sem erros. Permanece o aviso
conhecido de tamanho do chunk player/HLS. As fixtures de interface são separadas
do inventário real de legendas e das seis reproduções reais: Chainsmoker Cat
E1–E4, Demon Slayer E1 e Hunter x Hunter E1, com áudio/vídeo decodificados,
avanço após seek e texto PT-BR visível. E1/E4 selecionaram a faixa completa com
fonte japonesa. Não houve inspeção integral de todos os episódios ou do catálogo.

O checker estrito real sinalizou falhas de miniaturas externas; na primeira
rodada também houve uma falha transitória do índice durante recarga da API.
Uma tentativa posterior do catálogo retornou 500 antes de se recuperar. Esses
resultados foram mantidos no JSON. A nova execução do E1/E4 depois da recarga
final confirmou vídeo e legenda, restando as falhas de miniaturas. Não se afirma
sucesso integral de rede só porque a reprodução funcionou.

Detalhes, comandos e limites em
[SUBTITLE-REVIEW-2026-11-04.md](SUBTITLE-REVIEW-2026-11-04.md), com evidência
[2026-11-04-subtitle-review.json](validation/2026-11-04-subtitle-review.json).
Para retomar, mantenha `npm run dev` e recarregue a página do anime. Se o usuário
salvou legendas desativadas, deve ativá-las nas configurações do player.
Serviços existentes preservados; API recarregada para aplicar os hosts privados.
Sem commit, push, deploy ou dependências novas.

## Skills instaladas

UI/UX Pro Max, Frontend Design e Caveman estão em `.agents/skills`, com revisões
fixadas, licenças e hashes em `.agents/skills.lock.json`. Uso e comandos em
[PROJECT-SKILLS.md](PROJECT-SKILLS.md); orientações de aplicação em `AGENTS.md`.
A busca local de UX foi executada com sucesso. Não foram adicionadas dependências
ao aplicativo. Caveman orienta a concisão da conversa, sem reduzir a precisão do
código, documentação ou verificações.

## Mudanças retomadas e concluídas

- A página do anime mostra episódios diretamente, com busca, intervalos de 50,
  páginas de 24 e retorno do player para o anime. O painel antigo de consulta
  manual foi removido.
- A rota de índice que faltava no host foi implementada. O resolver consulta o
  índice real paginado do Nebula pelo ID AniList, valida a identidade e impõe
  limites de páginas, bytes, concorrência e tempo. O bundle original permanece
  intacto. Uma falha inicial de vídeo preserva os episódios para nova resolução.
- O transporte aceita famílias específicas de CDN configuradas para streaming,
  incluindo seus subdomínios. Imagens mantêm hosts exatos. Uma configuração só
  com raízes de streaming agora também funciona no cliente HTTP.
- HLS AES-128 comum funciona com chaves públicas de 16 bytes e segmentos TS
  validados após decifrar. IV explícito curto é expandido para 16 bytes; o caso
  de sequência implícita acima de 32 bits é recusado por incompatibilidade com
  o HLS.js. DRM e formatos incompatíveis continuam recusados.
- Os metadados explícitos de português das fontes foram normalizados. As
  correções anteriores de WebVTT, prioridade PT-BR e recuperação de legenda
  permanecem, com erros independentes dos vídeos.
- Erros de streaming têm mensagens próprias e não afirmam que o catálogo caiu.

## Correção de Demon Slayer nesta retomada

O problema foi reproduzido novamente: para AniList `101922`, episódio 1, a fonte
Nebula em inglês retornava uma compilação de **6.307 segundos**. AniZone retornava
o episódio correto com aproximadamente **1.420 segundos**.

`source-mismatches.ts` exclui somente essa combinação conhecida de anime,
episódio, provedor, idioma e formato HLS antes de emitir tickets ou sondar mídia.
É uma correção pontual de mapeamento externo, não um validador geral de identidade.
A regra deverá ser revisada quando o upstream corrigir o conteúdo. Não foi usado
um limite global que pudesse descartar filmes ou episódios longos legítimos.

O script real também exige de 18 a 35 minutos nesse caso de regressão, evitando
aprovar novamente o filme só porque ele reproduz.

## Validação de 27/10/2026

- **300 testes em 32 arquivos**, lint, TypeScript e build aprovados.
- **38 testes de navegador** aprovados em desktop e celular. A suíte inclui
  contratos isolados com fixtures e vídeo público de teste; a execução dos dois
  animes reais abaixo é independente.
- Execução real sem interceptação de rotas, fixtures ou substituição por demo:

| Anime, episódio 1 | Fonte | Duração | Vídeo decodificado | Entradas PT-BR |
| --- | --- | ---: | --- | ---: |
| Demon Slayer (`101922`) | AniZone | 1.419,96 s | 1920×1080 | 303 |
| Hunter x Hunter 2011 (`11061`) | AniZone | 1.411,45 s | 640×360 | 293 |

Nos dois casos houve mais de dez segundos de avanço, áudio decodificado, seek
seguido de novo avanço e texto PT-BR visível. Não houve erro de página, requisição
falha, alerta ou overflow na captura móvel; as respostas de mídia observadas
foram HTTP 200. A resolução registrada é a observada no trecho, não uma garantia
da resolução máxima da fonte.

O resumo numérico está em [validation/2026-10-27-playback.json](validation/2026-10-27-playback.json).
As capturas desta execução ficaram em `/tmp/hpmovies-playback-1793111949380/` e
podem desaparecer após reinício. Relatórios datados de 21 e 22/10 preservam suas
amostras históricas; não representam novos testes de todos aqueles títulos hoje.

Para repetir, com navegador e suas bibliotecas disponíveis:

```bash
npm run dev
npm run test:streaming:real -- 101922 11061
```

## Pendências para a próxima etapa

1. Ampliar a amostra real de títulos, temporadas e filmes, conferindo identidade
   do episódio e todas as qualidades HLS, pois variantes podem usar outras CDNs.
2. Revisar as faixas portuguesas que falham por disponibilidade da própria fonte,
   incluindo o caso histórico de Bleach; ele não foi revalidado nesta retomada.
3. Revalidar novos domínios antes de ampliar a configuração privada. Os registros
   temporários de algumas sondagens anteriores não sobreviveram ao reinício.
4. Aplicar as skills de design nas próximas mudanças de interface, preservando o
   briefing e a identidade do HPmovies. O foco seguinte continua sendo a cobertura
   funcional e o português.

O catálogo completo e todos os episódios externos não foram testados. Índice,
URL e HTTP 200 isolados não comprovam correspondência ou reprodução integral.
O deploy continua reservado para uma etapa posterior.

## Atualização posterior: mais legendas em português

Integração e validação de 27/10/2026: OpenSubtitles v3 passou a complementar o REST,
com deduplicação por arquivo e downloads UTF-8. O filme de Steins;Gate recebeu a
faixa PT-BR revisada do Legendei. Overgeared E02 recebeu tradução automática do
SubDL, autorizada pelo usuário, com identificação, aviso persistente e prioridade
para opções portuguesas sem a marca automática.

Os dois casos passaram no player real: 1.435 entradas no filme e 512 no episódio.
Também foram baixadas faixas v3 de Naruto, One Piece, Steins;Gate série e Your Name.
Validação desta etapa: 373 testes, oito cenários Playwright de legendas, lint,
TypeScript e build aprovados. Overgeared E01 segue sem arquivo português público
e baixável validado; Bleach requer revisão da correspondência de temporada.

Fontes, evidências e limites em [MORE-PORTUGUESE-SUBTITLES.md](MORE-PORTUGUESE-SUBTITLES.md).

## Integração à main — 27/10/2026

Por solicitação do usuário, os 22 commits de `feat/hpmovies-v2`, até `fcb2cf7`,
foram integrados à `main` local com histórico preservado e sem conflitos.
A `main` local estava alinhada com `origin/main` após o fetch. A integração
mantém o código aprovado; este registro atualiza somente a documentação.
As verificações da etapa de legendas acima continuam sendo a validação do código
integrado. Não houve push ou deploy nesta operação.

## Redesign da descoberta e cards — 27/10/2026

Interface local redesenhada com as skills frontend-design, UI/UX e caveman.
A direção segue a composição de descoberta solicitada do Crunchyroll e mantém
o verde do HPmovies: navegação mais simples, destaque com arte ampla, títulos
legíveis, fileiras de pôsteres maiores, gêneros ilustrados e seção editorial.
As decisões e a limitação de acesso à referência estão em
[FRONTEND-DESIGN.md](FRONTEND-DESIGN.md).

Os cards mostram sinopse, nota AniList, formato, ano, episódios, status e gêneros
quando disponíveis. Mouse e teclado abrem a prévia; no celular existe controle
explícito de toque. Escape fecha. Conforme o ajuste solicitado na retomada,
o card inteiro é um único link nativo: capa, título, sinopse e áreas vazias abrem
o anime. Salvar e fechar são botões independentes, sem navegação acidental e sem
botões dentro de links. O carrossel salvo foi movido para depois das demais
fileiras, evitando deslocar o card na primeira adição.

Pôsteres continuam usando `extraLarge` do AniList. O destaque limita a ampliação
do banner conforme suas dimensões naturais, reduz o tamanho de títulos longos
sem cortá-los e usa a capa se o banner falhar. Não houve alteração de fontes,
player, legendas, backend ou dependências. O idioma da sinopse segue o catálogo.

Verificações desta etapa:

- 373 testes unitários em 36 arquivos aprovados.
- Lint, TypeScript e build aprovados. Continua o aviso de bundle do player
  acima de 500 kB; ele não impediu a compilação.
- Suítes `platform.spec.ts` e `discover-design.spec.ts`: 20 cenários aprovados
  em desktop e celular; dois casos não se aplicam ao dispositivo e são pulados.
  As fixtures do catálogo são sintéticas e separadas da aplicação. Os testes
  de player dessa suíte usam demonstração; não revalidam episódios reais.
- Inspeção separada com catálogo real: 92 cards, sem erros de página ou overflow
  nas larguras 412, 768, 1024 e 1440px. Também foi conferida a prévia real a 360px,
  com sinopse e botões visíveis. Destaques reais ficaram entre 662 e 706px no
  desktop da amostra. Capturas temporárias estão em `/tmp/hpmovies-hero-refined-*`
  e `/tmp/hpmovies-card-real-*`; podem desaparecer após reinício.

Retomada: iniciar com `npm run dev` e acessar `http://127.0.0.1:5173`.
Neste ambiente, Playwright precisou das bibliotecas extraídas localmente em
`/tmp/hpmovies-browser-libs/extracted/usr/lib/x86_64-linux-gnu`, fornecidas via
`LD_LIBRARY_PATH`, sem instalação de sistema. As pendências de conteúdo real e
legendas das etapas anteriores permanecem. Não houve commit, push ou deploy.

## Salvamento no Git autorizado — 27/10/2026

Após aprovar o redesign e o clique no card inteiro, o usuário solicitou salvar
o trabalho no Git remoto. Esta etapa reúne interface, estilos, testes de navegador
e documentação na `main`, com envio para `origin`. As verificações acima cobrem
o código que está sendo salvo; não houve novas alterações funcionais nesta etapa.

O bundle privado `src/toko.kai` permanece somente local e foi incluído no
`.gitignore` para evitar seu envio acidental. Arquivos de ambiente e artefatos
de navegador continuam fora do versionamento. Não foi solicitado deploy.

## Revisão das fontes e fallback português — 27/10/2026

Os casos `/anime/207329`, `/anime/235` e `/anime/198946` foram revisados com
Toko/TatakaiServer e o arquivo privado fornecido. O runtime local passou de
Toko 4.5.5 para 4.5.7, preservando a instalação anterior, o bundle original e
as licenças. A configuração local de CDNs foi ampliada somente após conferir
manifestos, segmentos e legendas reais; pacotes e configuração continuam privados.

Correções: aliases opcionais acima do limite não bloqueiam mais o ID AniList;
rótulos portugueses CR normalizam para PT-BR; Conan deixa de ser bloqueado por
um especial de temporada zero no Fribb. OpenSubtitles agora recusa filenames
com `SxxEyyy` explicitamente incompatível com o episódio solicitado. Clevatess II
recebeu oito referências PT-BR exatas para E03/E04/E06/E07/E08/E09/E11/E12.

O player oferece **Gerar legenda em português** para faixas inglesas elegíveis.
A tradução roda em CPU com Argos/OPUS-MT local, conserva os tempos e identifica
o resultado como automático. O modelo e o ambiente Python ficam no cache do
usuário. Já estão instalados neste ambiente; `npm run dev` inicia ou reaproveita
o serviço `:5000`. Em outro ambiente, execute `npm run setup:translator` uma vez.
Sem faixa de origem, não há transcrição automática de áudio nesta implementação.

Validação final: **416 testes unitários em 39 arquivos**, lint, TypeScript e
build aprovados; **24 cenários Playwright** afetados aprovados em desktop/celular.
Seis casos reais, navegando pela página do anime, reproduziram vídeo/áudio com
seek e texto português visível: 207329 E01, Conan E01, Clevatess II E01 e E03,
Demon Slayer E01 e Hunter x Hunter E01. Clevatess E01 usou a nova geração local
com 400 entradas; os demais usaram faixas nativas ou externas já disponíveis.
Não houve erro observado ou overflow móvel nesses casos. Continua o aviso de
bundle do player acima de 500 kB, sem falha no build.

Fontes, causas, limites, comandos e JSONs de evidência estão em
[SOURCE-REVIEW-2026-10-27.md](SOURCE-REVIEW-2026-10-27.md). O fallback e sua licença
estão em [AUTOMATIC-SUBTITLES.md](AUTOMATIC-SUBTITLES.md). Não foi estabelecida
cobertura integral do catálogo. Não houve commit, push ou deploy nesta etapa.

## Apresentação das legendas — 27/10/2026

A legenda agora segue a imagem fornecida pelo usuário: texto branco sem serifa,
peso 700, contorno preto definido, sombra curta e fundo transparente por padrão.
A opção **Fundo preto da legenda** continua nas configurações e persiste quando
ativada. A fonte usada é Arial com fallbacks locais; não foi instalada uma fonte
proprietária ou alterado o bundle privado das fontes de conteúdo.

A escala foi deslocada conforme solicitado: pequena usa os antigos tamanhos da
média (16px móvel/24px desktop), média usa os antigos da grande (20px/30px) e
grande passa a 24px/36px. Em tela cheia, os tamanhos acompanham a largura do player,
com limites. A composição mantém texto centralizado junto à base e eleva a
legenda enquanto os controles estão visíveis. Em superfícies estreitas, o texto
pode compartilhar esse espaço para não ser cortado acima do vídeo; permanece
acima dos controles centrais sem bloquear cliques.

As preferências passam a `hpmovies.captions.v2`. A migração mantém idioma, tamanho
e sincronização da v1 e inicia sem a antiga caixa padrão uma vez. Escolhas de
fundo feitas na v2 prevalecem nas próximas visitas. Armazenamento bloqueado ou
corrompido continua usando valores seguros.

A tentativa de conferir o vídeo público da Crunchyroll retornou HTTP 403 com
verificação Cloudflare, sem disponibilizar o player. O ajuste visual usa a
referência enviada, sem afirmar identidade de fonte ou medição do player oficial.
O [suporte oficial sobre aparência de Closed Captions](https://crunchyroll.zendesk.com/hc/en-us/articles/38779221011092-How-to-set-custom-Closed-Captions-on-Crunchyroll)
documenta personalização, mas não estabelece a fonte ou os pixels das legendas
de anime exibidas na referência.

Verificação desta etapa: 24 testes unitários afetados aprovados; 18 cenários
Playwright de carregamento, aparência e recuperação de fontes aprovados em
desktop/celular. Os seis cenários afetados por ajustes finais de layout e migração
foram reexecutados com sucesso. Foram conferidos multiline, três tamanhos, fundo
preto após reload, tela cheia e larguras de 320/360px com controles visíveis.
Lint, TypeScript e build aprovados; permanece o aviso conhecido do chunk do player.

Também houve inspeção separada de 207329 E01 real, sem fixtures ou interceptação:
médio/grande no desktop, grande no celular e fundo preto opcional, sem texto fora
do player ou overflow da página. Essa inspeção é de apresentação e não revalida
todo o conteúdo externo. Capturas finais em `/tmp/hpmovies-caption-style-final/`;
medidas sem URLs privadas em
[validation/2026-10-27-caption-appearance.json](validation/2026-10-27-caption-appearance.json).
Não houve commit, push ou deploy nesta etapa.

## Aviso automático fora do vídeo e execução local — 27/10/2026

O aviso “Tradução automática: pode conter erros.” foi movido do overlay do
player para **Sua experiência**. O painel acompanha a faixa efetivamente
selecionada: exibe o aviso para tradução automática e o remove ao escolher
uma faixa humana, desativar legendas ou mudar para uma fonte sem essa seleção.
O vídeo e a tela cheia não recebem mais essa mensagem sobre a imagem.

Nos testes móveis foi identificado que o gradiente dos controles interceptava
o clique no botão central de reprodução. Os controles centrais agora ficam
acima do gradiente e abaixo da legenda, preservando texto legível e cliques.

O projeto foi iniciado novamente com `npm run dev`: frontend `:5173`, API
`:4000`, host das fontes `:8099` e tradutor local `:5000`, com respostas HTTP 200.
As verificações de disponibilidade não equivalem a novos testes de conteúdo.
Verificação do ajuste: 24 testes unitários afetados e quatro cenários de navegador
em desktop/celular aprovados; lint, TypeScript e build aprovados. O aviso fica
no painel, acompanha as escolhas humana/automática/desativada e está ausente do
player. As bibliotecas do navegador nesta execução estão no cache persistente:
`LD_LIBRARY_PATH=/home/arthu/.cache/hpmovies-qa/libs/usr/lib/x86_64-linux-gnu`.
Nenhum commit, push ou deploy foi realizado.

## Pular abertura — 27/10/2026

O botão **Pular abertura** agora usa marcações reais por episódio. O player já
aceitava `Playback.intro`, mas as fontes atuais não preenchiam esse campo. O novo
fallback consulta AniSkip somente depois de conhecer a duração real do vídeo,
pela rota `GET /api/streaming/episodes/:id/intro?duration=...`, separada da
resolução e da reprodução. O botão aparece apenas durante o intervalo e salta
para seu fim; conserva o estado de reprodução ou pausa.

A identidade AniList é convertida para MAL pelo campo exato `idMal` do AniList,
sem busca por título ou inferência de temporada. Para a abertura, o provider solicita `op`
ao [AniSkip](https://api.aniskip.com/api-docs). A API upstream aceita diferenças
de duração de até 20 segundos; o filtro local permite no máximo **dois segundos**,
recusa intervalos contraditórios ou fora do vídeo e não escala os tempos.
Faixas de abertura fornecidas diretamente por uma fonte continuam restritas à
fonte primária. Mudanças de fonte cancelam consultas pendentes e invalidam os
tempos anteriores.

A consulta tem timeout, limite de bytes, concorrência e cache. Ausência de dados,
incompatibilidade de edição ou falha externa deixam o vídeo funcionar sem o
botão. Não foi usada uma duração fixa estimada. Episódios fracionários, episódio
zero e IDs fora de Toko/Tatakai não usam esse fallback.

O botão tem posição estável no canto superior direito, alvo mínimo de 44px,
foco visível e suporte a teclado, celular e tela cheia. Não muda de lugar quando
os controles comuns reaparecem e fica oculto durante configurações ou mensagens
de erro. A reprodução começa sem esperar a consulta de abertura.

Verificações: **24 testes unitários afetados** em quatro arquivos, lint,
TypeScript e build aprovados; **oito cenários Playwright** em desktop e celular
aprovados. As fixtures de abertura usam vídeo público de teste e não comprovam
marcações de animes reais. Cobrem início/fim, clique e teclado, seek retroativo,
pausa, tela cheia, ausência e intervalos inválidos.

Em uma execução real separada, Conan 235 E01 teve duração de 1.496,506 segundos
e abertura cadastrada entre **0,625 e 104,875 segundos**. O botão foi usado em
desktop e celular, avançou para depois da abertura, desapareceu e manteve o
vídeo reproduzindo, sem erros, alertas ou overflow. Os trechos antes/depois
também foram inspecionados visualmente para confirmar a transição.

Amostras incompatíveis foram recusadas: Kimetsu E01 tinha diferença de 15,23s e
Hunter E01 de 5,71s em relação às durações cadastradas. O 207329 E01 não tinha
registro de abertura nesta consulta. O recurso depende da cobertura e qualidade
das marcações; não representa detecção automática da música ou de cenas.

As duas reproduções reais aprovadas estão em
[validation/2026-10-27-intro-playback.json](validation/2026-10-27-intro-playback.json).
O arquivo separa uma tentativa adicional de Kimetsu E02: a fonte de vídeo falhou
na verificação inicial e não chegou a consultar a abertura. Essa tentativa não
foi classificada como falha do botão nem como reprodução aprovada.

Capturas temporárias em `/tmp/hpmovies-intro-real-final/`. O projeto continua
local em `http://127.0.0.1:5173`. Não houve commit, push ou deploy nesta etapa.

## Próximo episódio durante o ending — 27/10/2026

O player agora mostra **Próximo episódio** durante um encerramento marcado e
também após o fim completo do vídeo. O botão usa a mesma posição e aparência de
**Pular abertura**. Ao clicar, a navegação abre o ID do próximo episódio emitido
pela fonte, mantém o anime e os aliases de busca, carrega a nova mídia e solicita
reprodução desde o início. A tela de preparação permanece visível enquanto o
episódio seguinte é resolvido. Se o navegador bloquear autoplay, continua valendo
a recuperação existente pelo botão de reprodução.

As marcações `ed` usam a mesma identidade AniList→MAL e tolerância de dois segundos
da abertura, pela rota `/api/streaming/episodes/:id/ending?duration=...`. Cache e
consultas em andamento distinguem `op` de `ed`, mantendo a identidade compartilhada.
Marcações nativas de `Playback.ending` ficam restritas à fonte primária, e mudanças
de fonte cancelam consultas anteriores. No último episódio disponível não há
botão ou consulta de encerramento desnecessária.

A transição exige clique. Sair do intervalo de ending não avança o episódio;
cenas posteriores continuam disponíveis. Sem marcação compatível, o botão ainda
pode aparecer quando o evento nativo `ended` confirma o fim do vídeo.

A intenção de iniciar o próximo do zero é consumida uma vez. Recarregar a página,
voltar pelo histórico ou tentar novamente uma fonte preserva a retomada salva,
sem repetir esse reinício. Há proteção contra cliques duplicados durante a troca.

Validação: **30 testes unitários afetados** em quatro arquivos; lint, TypeScript
e build aprovados. **22 cenários distintos de navegador** das suítes de abertura,
encerramento e recuperação de fontes foram aprovados em desktop/celular, com
reexecuções pontuais. Os contratos com fixtures verificam carregamento do episódio
seguinte, autoplay, aliases, teclado/tela cheia, retomada após reload, ausência
de navegação sem clique, pós-ending, evento `ended` e último episódio.

Separadamente, Conan E01→E02 passou em duas execuções reais, sem interceptação:
desktop e celular de 393px. O ED cadastrado é **1313,25–1405,125s**, compatível
com o vídeo de 1496,506s. O botão apareceu aos 1314s, abriu o E02 correto e o novo
vídeo começou do início com áudio e quadros decodificados em 1080p, sem erros,
alertas, requisições falhas ou overflow. O E01 contém cerca de 91s depois do ED;
esse trecho é preservado quando o usuário não solicita a troca.

Evidências numéricas sem URLs privadas ou tokens em
[validation/2026-10-27-ending-next-playback.json](validation/2026-10-27-ending-next-playback.json).
Capturas temporárias em `/tmp/hpmovies-ending-next-real/` e uma prévia móvel
completa em `/tmp/hpmovies-ending-next-mobile-preview/conan-mobile-before.png`.
O projeto segue em `http://127.0.0.1:5173`. Não houve commit, push ou deploy.

## Reinício local solicitado — 27/10/2026

Os quatro serviços foram encerrados e suas portas verificadas como inativas.
Em seguida, `npm run dev` iniciou novamente o frontend `:5173`, a API `:4000`,
o host de fontes `:8099` e o tradutor local `:5000`. Todos responderam HTTP 200
na checagem de disponibilidade; isso não representa uma nova auditoria de mídia.

Para o uso diário neste ambiente já configurado:

```bash
cd /home/arthu/Prog/HPmovies
npm run dev
```

Abrir `http://127.0.0.1:5173` e manter o terminal aberto. `Ctrl+C` encerra os
serviços; executar o mesmo comando novamente os reinicia. O modelo local já
está instalado, sem necessidade de repetir o setup a cada execução.
Não houve alteração funcional, commit, push ou deploy neste reinício.

## Viabilidade de hospedagem, Android e Fire TV — 28/10/2026

A pedido do usuário, foi feita auditoria de possibilidades sem alterar o
aplicativo. Resultado e fontes oficiais em
[DEPLOY-ANDROID-FIRE-TV-FEASIBILITY.md](DEPLOY-ANDROID-FIRE-TV-FEASIBILITY.md).

Hospedagem completa é viável, mas exige inicialização de produção do frontend,
API, host privado de fontes e tradutor quando habilitado. `npm start` inicia
somente a API. A recomendação inicial é uma VPS com proxy HTTPS e uma instância
da API, devido aos serviços restritos a loopback e tickets em memória. Revisar
rate limit atrás do proxy, provisionar os arquivos privados fora do Git e validar
fontes e transferência de mídia a partir do servidor escolhido.

Android pode reaproveitar o frontend via Capacitor/WebView; ainda não há projeto
nativo ou APK. Fire TV depende do sistema: Fire OS pode usar APK conforme versão
e WebView; Vega exige VPKG e wrapper próprio. Ambos precisam navegação completa
por controle e testes reais de mídia. Histórico e biblioteca continuam locais a
cada dispositivo.

O usuário confirmou Fire OS **6.7.1.1 (NS6711/5908)** e uso pessoal/familiar para
**8–10 pessoas no total**. O destino da TV é APK Fire OS; o sistema atende à API
mínima do Capacitor, mas falta medir o WebView. O Vite atual compila para Chrome
107 e equivalentes, sem polyfills automáticos de APIs modernas. Prever adaptação
do bundle conforme diagnóstico no aparelho, sem prometer compatibilidade pronta.

Simultaneidade ainda não foi informada. Referência inicial para avaliação: uma
VPS de 2 vCPU/4 GB RAM com uma API persistente e acesso restrito à família. Não é
capacidade medida. A 5 Mbps, dez sessões representariam 50 Mbps de saída; duas
horas por dia para dez pessoas representariam cerca de 1,35 TB em 30 dias, antes
de overhead. Dimensionar por medição e franquia de transferência. Distribuição
Android familiar também deve considerar o limite de aparelhos do caminho de
distribuição limitada documentado pelo Google. Nenhuma conta foi criada.

Verificação: 42 arquivos/436 testes unitários aprovados; lint e build aprovados.
O build mantém aviso do chunk do player acima de 500 kB. A API compilada foi
iniciada em produção local isolada, sem `.env` ou fontes externas: saúde e texto
original aprovados; raiz 404 confirmou ausência de servidor estático integrado.
Nenhuma reprodução real, carga, emulador, APK ou Fire TV foi validado nesta etapa.
Não houve instalação de ferramentas, alteração funcional, commit, push ou deploy.

## Primeira etapa recomendada — 28/10/2026

O usuário pediu uma recomendação para começar. A sequência recomendada é preparar
e validar a execução de produção local, criar um APK de teste para o Fire OS 6
informado e então escolher a hospedagem. O teste no Fire Stick deve ocorrer
antes da contratação, devido à versão ainda desconhecida do WebView.

A preparação proposta é servir o frontend compilado e `/api` pela mesma origem,
manter os serviços de fontes e tradução em loopback e coordenar seu início e
encerramento. Separar os artefatos públicos dos arquivos do backend e preservar
as rotas profundas do React Router. A inspeção confirmou que o `npm start`
atual continua iniciando somente a API. Nenhum launcher, servidor de produção,
Dockerfile ou projeto Android foi implementado nesta etapa; a aplicação e os
resultados dos testes registrados acima permanecem sem alterações.

## Hospedagem gratuita sem dependência do PC — 28/10/2026

O usuário definiu que todos os serviços deverão executar fora do computador
pessoal e pediu opções gratuitas. Testes locais continuam sendo uma etapa de
preparação; não representam a topologia de uso definitivo. A preferência atual
é pesquisar e escolher uma hospedagem gratuita antes de preparar sua implantação.

Fontes oficiais atuais foram consultadas e registradas no final de
[DEPLOY-ANDROID-FIRE-TV-FEASIBILITY.md](DEPLOY-ANDROID-FIRE-TV-FEASIBILITY.md).
Primeira candidata: Oracle Always Free, cuja documentação atual informa A1 ARM
com até 2 OCPU/12 GB RAM e 10 TB/mês de saída para a conta gratuita, sujeita a
cotas e disponibilidade regional. Cadastro exige verificação por cartão; VMs
ociosas podem ser retomadas. Não prometer os antigos 4 OCPU/24 GB.

Render/Koyeb gratuitos são candidatos a protótipos com suspensão e limitações.
Cloudflare Pages/Vercel gratuitos podem hospedar a interface; a arquitetura
atual ainda exige outro servidor para API, fontes e tradutor. Railway oferece
trial e crédito Free mensal pequeno; Google e2-micro tem franquia de saída
insuficiente para o cenário avaliado. Nenhum serviço foi contratado, conectado
ou publicado. Só documentação foi atualizada; não houve alteração funcional ou
nova execução de testes da aplicação.

## Produção compilada implementada e validada — 28/10/2026

O usuário priorizou concluir a preparação de produção e deixar a hospedagem para
depois. Essa é a etapa atual; a preferência de não depender do PC no uso futuro
continua válida para quando os serviços forem implantados na nuvem.

`npm run build` agora separa frontend em `dist/web` e backend em `dist/backend`.
`npm start` inicia o novo launcher de produção: site compilado e API Hono na
mesma origem, host privado de fontes e tradutor opcional instalado. Não inicia
Vite, não instala fontes ou modelos e não modifica o bundle privado. O servidor
recusa arquivos ocultos/privados, traversal e symlinks indevidos; entrega MIME
correto, HEAD, cache e fallback de rotas React, inclusive IDs com pontos.

O launcher verifica o build antes dos serviços, respeita o `.env` privado e
`DOTENV_CONFIG_PATH`, trata portas ocupadas e sinais durante o início, encerra
recursos próprios com prazo e preserva tradutor de outra execução. A API mantém
informações da conexão e headers de mídia. A validação de origem da tradução
passou a aceitar a própria origem de produção, preservando a rejeição de origens
externas fora da allowlist.

Verificações concluídas:

- 44 arquivos/454 testes unitários aprovados; lint e build final aprovados.
- 10 cenários Playwright em produção aprovados em desktop/celular: seis com
  fixtures de contratos, dois com texto original da API e dois com HLS externo
  de demonstração. Vite e fontes privadas não participam dessa suíte.
- Launcher compilado iniciado de fora da raiz do projeto, sem `.env` ou fontes:
  rotas profundas/decimais, API, WebVTT e bloqueio de arquivos privados aprovados.
  SIGTERM liberou as portas; ocupação da porta HTTP ou das fontes produziu erro
  explícito e limpeza correta dos serviços próprios.
- 24 arquivos públicos conferidos, sem arquivos ocultos/backend ou uma variável
  privada sentinela usada na compilação.
- Reprodução real de Detective Conan, E01, a partir da versão de produção:
  1080p, duração de 1.496,506 s, vídeo e áudio decodificados, seek, 350 cues PT-BR
  carregados e legenda visível, sem erros ou overflow. Cenas em 150, 700 e
  1.280 s foram inspecionadas e são compatíveis com o episódio. O idioma falado
  não foi auditado manualmente; a amostra não valida outros episódios.

O Chromium inicialmente não abriu por ausência de bibliotecas nativas no PATH
do loader. A validação foi concluída reutilizando as bibliotecas já existentes
em `/home/arthu/.cache/hpmovies-qa/libs/usr/lib/x86_64-linux-gnu` via
`LD_LIBRARY_PATH`, sem instalar pacotes do sistema. Permanece o aviso do chunk
do player acima de 500 kB; não impede o build.

Instruções em [PRODUCTION.md](PRODUCTION.md), evidência normalizada em
[validation/2026-10-28-production.json](validation/2026-10-28-production.json).
Capturas e resultados temporários em `/tmp/hpmovies-playback-1793191642224` e
`/tmp/hpmovies-production-content-review`, sem persistir URLs de mídia/tickets.

A execução final foi reiniciada com o build atualizado e está em
`http://127.0.0.1:4000`. Hospedagem, domínio/HTTPS, autenticação familiar, proxy
externo confiável, teste de carga e APK continuam pendentes. Não houve commit,
push ou deploy.

## Preferência atual: servidor doméstico e clientes na LAN — 28/10/2026

O usuário reconsiderou a hospedagem e propôs começar com uso individual,
mantendo o PC ligado com site, backend, fontes e tradução, e usando navegador
no computador e futuros APKs no celular e Fire Stick. Esse passa a ser o cenário
preferido de curto prazo; hospedagem na nuvem fica adiada.

A revisão confirmou que a produção atual atende à topologia após configurar
o bind do site/API para acesso pela rede doméstica. O padrão continua em
loopback; nenhuma configuração ou firewall foi alterado nesta conversa. Somente
site/API deve receber conexões dos aparelhos. Fontes e tradutor permanecem
privados em loopback. Reservar IP do PC, evitar suspensão durante uso e validar
primeiro no navegador do celular, depois no APK e controle do Fire Stick.

Na mesma LAN, o transporte de vídeo PC→aparelho usa a rede local; o cálculo
anterior de upload residencial para usuários remotos não se aplica a esse
trecho. Download das fontes e capacidade de Wi-Fi/Ethernet continuam relevantes.
Biblioteca e progresso permanecem locais a cada cliente; acesso fora de casa
e sincronização não estão configurados. APK ainda não foi criado, e o WebView
do Fire OS 6 continua exigindo medição e teste no aparelho.

Foi feita somente revisão de código e documentação das possibilidades. Não houve
alteração funcional, exposição de serviço na LAN, novo teste de dispositivo,
mudança de energia do PC, instalação, commit, push ou deploy.

## Interface Miruro, player direto e agenda — 28/10/2026

O usuário ampliou a referência inicial: cards devem abrir diretamente o player;
os detalhes ficam em “Ver anime”/nome abaixo do vídeo. Pediu também navegação
lateral transparente com expansão, fundo com arte do anime, detalhes completos,
agenda semanal no estilo Miruro e legendas maiores. A gravação local foi
inspecionada em frames e a SPA oficial foi navegada no Chromium. O HTTP 403
obtido por clientes textuais não impediu a inspeção real no navegador.

### Fluxo e aparência implementados

- Cards, destaque, editorial, busca e recomendações baseadas em AnimeCard usam
  entrada direta `/watch/anime/:id`; o backend emite o ID real do episódio e a
  rota é substituída sem etapa de detalhes. Progresso em andamento é retomado.
  Os detalhes continuam em `/anime/:id` e podem ser abertos abaixo do vídeo.
- Transição nativa com fade quando disponível e preferência de movimento reduzido
  respeitada. Estrutura do player permanece montada em mudanças de episódio,
  erro e retry; imagem ocupa a área durante a preparação. Fullscreen e progresso
  continuam preservados. Cliques modificados/nova aba mantêm links reais.
- Barra superior removida; busca flutuante e atalho `/`. Lateral transparente
  com ícones, seta para expandir os nomes, destinos existentes e configurações.
  A arte do destaque alcança o topo e passa atrás da lateral.
- Lista lateral com busca, intervalos de 50, seleção atual, rolagem própria e
  miniaturas reais. `episode-index.cjs` descartava `image` do upstream; o campo
  agora é validado e propagado pelo cliente HTTP e provider. Falha de imagem usa
  arte do anime como fallback. Bundle privado e arquivo vendor não foram editados.
- Detalhes refeitos com arte ambiente, capa, sinopse, nota, estúdios, datas,
  popularidade, título nativo, trailer, episódios, personagens e relacionados.
  Metadados opcionais vêm do AniList e ausências são explícitas. Trailer só é
  incorporado após clique; reprodução real do embed não foi auditada.
- Preferências locais: fundo ambiente, avanço automático após término nativo e
  abertura automática quando existem tempos válidos. Cenas pós-encerramento não
  são puladas apenas por um marcador de ending. Navegação manual continua disponível.
- Escala de legenda: pequena = antiga média; média = antiga grande; grande maior.
  Celular: 20/24/30 px; desktop: 30/36/44 px; fullscreen proporcional ao player.
  Diálogos excepcionalmente longos se ajustam ao espaço para evitar corte em telas
  estreitas. Preferência de fundo, idioma e sincronização continua preservada.
- O formulário manual de fontes mantém seu link de retorno mesmo quando o
  catálogo consegue carregar os detalhes do anime.

### Carregamento e continuidade

`watchEntry.ts` prepara módulo, mídia e índice por intenção de hover/foco/clique,
com caches curtos e limitados em memória. Nenhum ticket de mídia é salvo em
storage. Entrada usa `/api/content/anime/:id/episodes/:number`, sem fabricar IDs
Tatakai/Toko no cliente. Se a entrada padrão não resolver, consulta o índice real;
um episódio explicitamente selecionado na agenda nunca é substituído por E1.

O provider Toko já não aguarda todas as páginas do índice para devolver fontes
verificadas; metadados de índice são aproveitados se estiverem prontos. A lateral
continua carregando a lista em paralelo. Há preparação do próximo episódio perto
do término e ao focar/passar pelo botão. Retry renova fontes em vez de reutilizar
obrigatoriamente um ticket expirado. Histórico diferencia intenção de navegação de
reload/Back. Uma regressão de Back antes do commit React foi reproduzida no trace
e corrigida deduplicando o destino já pendente na URL.

### Agenda implementada

`/schedule`, acessível pelo calendário lateral, consulta
`/api/catalog/schedule?start=<unix>&end=<unix>`. O backend AniList usa intervalo
`[start,end)`, valida até oito dias, pagina com limite de dez páginas e indica
truncamento. Cache de cinco minutos; resultados ordenados e deduplicados.

A interface mostra segunda–domingo, contagens diárias, manhã/tarde/noite, semana
anterior/próxima, busca, filtros e São Paulo/Tóquio/UTC. Fronteiras de dias usam
IANA/Intl, incluindo mudanças de horário de verão; não dependem do fuso do host.
Aviso de lista parcial também aparece em dias vazios. Cards preservam o número
do episódio solicitado, e fontes indisponíveis continuam exibindo erro honesto.
A grade é da exibição original; não confirma estreia PT-BR, dublagem ou vídeo
reproduzível. A fonte busca garantir sobretudo horários futuros.

### Evidências reais e limites

- Conan E01/E02 foram reproduzidos sem fixtures: áudio e vídeo decodificados,
  autoplay na troca, progresso preservado, legendas PT-BR com 350/410 cues, frame
  a 150 s e layout desktop/celular. A amostra visual é coerente com Conan; isso
  não equivale a auditar integralmente episódios ou idioma falado.
- Após reinício coordenado dos serviços, o índice real trouxe 1217/1217
  miniaturas, com as duas primeiras distintas e carregadas. E01 começou antes
  do índice completo: vídeo em 12,279 s e índice em 18,617 s nessa conexão.
  Outra rodada mediu 4,560 s para E01; caches externos não foram controlados e
  a latência do provider varia. Não prometer início instantâneo.
- Agenda real: 119 eventos na semana de 26/10 a 02/11 em São Paulo. Contagens e
  horários conferidos em 1440×1000, 375×812 e 812×375. O mesmo evento apareceu
  28/10 às 12h em São Paulo, 15h UTC e 29/10 à 0h em Tóquio, corretamente.
- Pesquisa Miruro/SugoiAPI está em [PROVIDER-REVIEW-2026-10-28.md](PROVIDER-REVIEW-2026-10-28.md).
  Nenhuma dessas duas novas fontes foi anunciada como integrada/funcional.
  SugoiAPI ainda exige instância corrigida e mapeamento confiável de obras.

Evidências normalizadas, sem URLs privadas/tickets, em:

- [Referência Miruro](validation/2026-10-28-miruro-reference.json)
- [Fluxo real com dois episódios](validation/2026-10-28-watch-flow-real.json)
- [Miniaturas e início antes do índice](validation/2026-10-28-watch-thumbnails-real.json)
- [Agenda real e fusos](validation/2026-10-28-schedule-real.json)

Capturas temporárias em `/tmp/hpmovies-miruro-final-home.png`,
`/tmp/hpmovies-details-qa/`, `/tmp/hpmovies-watch-thumbnails-real-*.png` e
`/tmp/hpmovies-schedule-qa/`. Serviços locais reiniciados para carregar o resolver
CJS de miniaturas; site atual em `http://127.0.0.1:5173`, API `:4000`, fontes
`:8099` e tradução `:5000`, em loopback. Não houve alteração de `.env`, exposição
na LAN, instalação de dependências, commit, push ou deploy. `deploy/` e o vídeo
em `exemplos/` já eram arquivos locais não rastreados e foram preservados.

### Verificação final desta etapa

- `npm test`: 48 arquivos, 514 testes aprovados.
- `npm run lint` e `npm run build`: aprovados. Permanece o aviso de chunk do
  player/HLS acima de 500 kB (aproximadamente 564 kB); não impede a compilação.
- Regressão completa Playwright: 122 cenários aprovados e dois skips previstos
  por modalidade desktop/toque, em 124 cenários descobertos. Nenhuma falha na
  rodada final; inclui navegação, cards, detalhes, agenda, leitores, recuperação
  de fontes, legendas, fullscreen, retry, Back/Forward e autoplay.
- Playwright em produção compilada: dez cenários aprovados em desktop/celular,
  com fontes privadas desligadas. Contratos sintéticos e mídia pública de teste
  estão separados das verificações reais de Conan e agenda registradas acima.
- `git diff --check` aprovado. Nenhuma dependência, licença ou bundle privado
  alterado. Resultados temporários em `/tmp/hpmovies-miruro-final-e2e` e
  `/tmp/hpmovies-miruro-production-final`.

Retomada: as mudanças estão no workspace, sem commit. Para continuar o uso local,
abrir `http://127.0.0.1:5173`; agenda em `http://127.0.0.1:5173/schedule`.
Hospedagem, acesso LAN e APK permanecem fora desta etapa.

## Refinamento pontual: legendas e busca — 28/10/2026

O usuário considerou a escala anterior de legendas grande demais. A preferência
atual substitui os tamanhos registrados na etapa anterior:

- Pequena: 16px no celular e 24px no desktop, menor que a antiga pequena.
- Média: 20px/30px, equivalentes à antiga pequena.
- Grande: 24px/36px, equivalentes à antiga média.
- Fullscreen: clamps proporcionais de 2,4/3/3,6cqw. Fundo, idioma, sincronização
  e ajuste de falas longas permanecem preservados.

A busca agora tem campo visual de 36px e largura máxima de 440px. Botões e área
extra do formulário mantêm 44px de interação. No topo, a faixa externa permanece
transparente e a arte aparece atrás da busca. Depois de 16px de rolagem, surge
uma faixa de 50px com fundo e desfoque; ao voltar ao topo, desaparece. O listener
é passivo, agrupa atualizações por frame e limpa seus eventos ao desmontar.
Movimento reduzido continua respeitado. A busca não remonta ao mudar esse estado,
e o texto digitado é preservado durante a rolagem.

Verificação proporcional à mudança: quatro cenários Playwright de presets e
legendas longas aprovados; 14 cenários existentes de busca/navegação aprovados
com dois skips previstos; dois novos cenários de rolagem/foco aprovados em
desktop e celular de 375px. Lint, build com TypeScript e `git diff --check`
aprovados. Permanece somente o aviso conhecido do chunk grande do player/HLS.
Os testes de legenda usam mídia pública de demonstração e não representam uma
nova auditoria de anime, episódio ou idioma. Capturas visuais reais da busca em
`/tmp/hpmovies-search-top-real.png` e `/tmp/hpmovies-search-scrolled-real.png`;
cenários em `/tmp/hpmovies-compact-search-verified` e
`/tmp/hpmovies-captions-smaller-qa`.

Ajuste restrito às legendas e à busca solicitadas, além dos testes e desta
retomada. Site local continua em `http://127.0.0.1:5173`; sem commit, push ou deploy.

## Sistema desligado para início manual pelo usuário — 28/10/2026

A pedido do usuário, a execução local de desenvolvimento foi encerrada com
SIGTERM no grupo de processos que a iniciou. Frontend, API, host de fontes e
tradutor foram encerrados; as portas 5173, 4000, 8099 e 5000 foram verificadas
como livres. Os processos correspondentes também não apareceram na conferência
final. Nenhum serviço foi reiniciado após essa solicitação.

Para aprender iniciando cada parte: abrir três terminais na raiz
`/home/arthu/Prog/HPmovies` e executar, respectivamente,
`npm run dev:source-host`, `npm run dev:backend` e `npm run dev:frontend`.
O primeiro inclui o tradutor opcional já instalado. O site ficará em
`http://127.0.0.1:5173`. Manter os terminais abertos e usar Ctrl+C em cada um para
encerrar. O atalho `npm run dev` coordena os mesmos três grupos em um terminal;
utilizar uma dessas formas por vez para evitar portas ocupadas.

Foram feitos somente encerramento, conferência de processos/portas e registro
de retomada. Código, configuração privada, dependências e dados foram preservados.
Não houve nova execução de testes da aplicação, commit, push ou deploy.

## Mangás: provedor e download por capítulo — 30/10/2026

Mantidos o leitor existente, os modos vertical/paginado, preferências, biblioteca,
idiomas e retomada. A página de mangás agora apresenta as opções de leitura e
acesso ao MangaDex ou às fontes conectadas. Os detalhes oferecem links para a
obra e para cada capítulo no provedor. O leitor também apresenta um link visível
para a origem; endereços executáveis ou com credenciais não geram esse link.

Adicionado **Baixar CBZ** à lista de capítulos do MangaDex, à lista de mangás das
fontes conectadas e ao leitor. O arquivo contém as imagens originais numeradas
na ordem recebida e `ComicInfo.xml` com obra, edição, idioma, créditos e origem.
Query e fragmento são removidos da URL persistida nos metadados. O download é de
um capítulo por vez; não há exportação de toda a série ou conversão para PDF.
Edições externas continuam abrindo no provedor, sem download local fictício.

O serviço usa código próprio, ZIP sem compressão e CRC32, sem novas dependências.
Busca sequencialmente as páginas resolvidas pelos provedores atuais, com limite
de 500 páginas, 20 MiB por imagem e 200 MiB por capítulo. Aceita JPEG, PNG, WebP,
GIF e AVIF com MIME e assinatura compatíveis. Há progresso, cancelamento imediato
inclusive durante a busca de metadados, timeout de 30 segundos por imagem e retry
manual. Falhas não iniciam um arquivo parcial. Sair da página cancela o download.
As validações conferem obra, capítulo, provedor e idioma antes de usar a edição.

### Referências pesquisadas

Consultados pelo GitHub, sem instalação ou cópia de código:

- [Y-Matos/MangaLivre-Downloader](https://github.com/Y-Matos/MangaLivre-Downloader):
  último push em 02/11/2021, não arquivado na consulta; Selenium/ChromeDriver para
  capturar páginas e download de imagens. O README trata uma API como plano.
- [glomatico/manga-livre-dl](https://github.com/glomatico/manga-livre-dl): arquivado,
  último push em 15/09/2023; CLI com seleção de capítulos e PDF via Pillow.
- [nezzzumi/mangalivre-api](https://github.com/nezzzumi/mangalivre-api): arquivado,
  último push em 20/12/2020; Express/Got com extração de catálogo e URLs de páginas.

Os três dependem do domínio histórico `mangalivre.net` e de endpoints internos.
Não constituem API pública oficial nem comprovam compatibilidade atual. O GitHub
não identificou licença nos repositórios consultados; o package.json do nezzzumi
declara ISC. Nenhum desses projetos foi incorporado. **Não foi adicionada uma
integração com Mangá Livre**; os downloads usam MangaDex e fontes já conectadas.

### Verificação e retomada

- 75 testes em oito arquivos afetados aprovados, incluindo os 22 novos casos do
  serviço CBZ: integridade ZIP/CRC, bytes e ordem, metadados, limites, endereços,
  HTTP, imagens inválidas, timeout e cancelamento.
- 26 cenários Playwright aprovados: oito de download MangaDex, dez de download
  das fontes conectadas e oito de regressão de leitura, progresso, capítulos,
  idioma e novels. Fixtures de navegador são sintéticas e isoladas da aplicação.
- Layout conferido em desktop e celular de 375px, sem overflow horizontal. Links,
  navegação e painel da homepage também verificados com a API real.
- Verificação real separada: One Piece, capítulo 4, grupo Mega-Scan, informado
  como PT-BR pelo MangaDex. Leitor carregou imagem de 756×1200 e gerou CBZ de
  1.889.339 bytes com 14 JPEGs, de `001.jpg` a `014.jpg`, e metadados. Python
  `zipfile.testzip` confirmou CRC de todas as entradas. A primeira página foi
  inspecionada: identifica capítulo 04/Morgan e contém texto em português. Isso
  não equivale a auditar visualmente todas as páginas ou outras edições.
- Evidência normalizada, sem tickets de imagens ou credenciais:
  [2026-10-30-manga-download-real.json](validation/2026-10-30-manga-download-real.json).
- `npm run lint`, `npm run build` e `git diff --check` aprovados. Permanece o aviso
  conhecido do chunk do player/HLS acima de 500 kB, sem impedir o build.

Artefatos de QA e o CBZ real ficam apenas em `/tmp/hpmovies-manga-*`, fora do
repositório. A API e o Vite foram iniciados temporariamente em loopback para a
verificação e encerrados ao final. Host de fontes e tradutor não foram iniciados.
Para usar localmente, executar `npm run dev` e abrir `http://127.0.0.1:5173/manga`.
Nenhuma alteração de `.env`, dependências, licenças ou bundle privado. Mudanças
mantidas no workspace, sem commit, push ou deploy.

## Mangá Livre (.to), volumes e obra inteira — 30/10/2026

Esta etapa substitui a limitação anterior: agora existe integração própria com
`https://mangalivre.to`, identificada na interface como **Mangá Livre (.to)**.
Pesquisa e testes com GET público confirmaram catálogo, busca, detalhes, índice
de capítulos e imagens WebP legíveis. Não foi comprovado vínculo dessa fonte com
a equipe do antigo `mangalivre.net`; `.to` não é apresentado como API oficial.
Os projetos antigos e referências recentes serviram apenas para pesquisa, sem
cópia de código. O provedor consulta HTML público Madara, sem executar scripts
ou contornar desafios, e limita tamanho, tempo e frequência das respostas.

Seleção disponível em `/manga?provider=mangalivre&language=pt-br`. IDs de obras e
capítulos são qualificados, separados dos UUIDs MangaDex; navegação, biblioteca,
favoritos e retomada preservam essa identidade, inclusive slugs com underscore.
Gateway aceita somente imagens emitidas pela fonte, com host HTTPS fixo e DNS
verificado. Ausência de contagem de páginas não é apresentada como capítulo vazio.

Adicionados **Baixar volume** e **Baixar mangá inteiro**, além do CBZ individual.
O botão “Ver volumes e baixar mangá inteiro” consulta todas as páginas do índice.
ZIP usa estrutura `Obra/Volume 001/Capítulo 001 - título/001.ext`, com créditos por
capítulo e imagens em ordem. Volume ausente fica em **Volume não informado**;
nenhum número é inferido arbitrariamente. O arquivo inteiro reúne o conteúdo
disponível naquele idioma, não uma garantia de sequência editorial completa.
Alternativas do mesmo capítulo são deduplicadas com aviso e créditos; edições
externas e capítulos MangaDex comprovadamente vazios são excluídos com aviso.

Jobs locais escrevem ZIP/ZIP64 em diretório temporário do sistema, sem manter
toda a obra em RAM. Limites: dois arquivos preparados/em andamento, 20 GiB por
ZIP, 50 mil páginas, 10 mil capítulos e 20 MiB por imagem. Há progresso, cancel,
limpeza de parciais e descarte do arquivo pronto. Expiração considera uma hora de
inatividade, renovada durante o trabalho. A preparação continua ao abrir o leitor
e pode ser retomada pela interface após reload. Encerramento normal da API limpa
os downloads pertencentes a ela. Rotas não aceitam URLs arbitrárias ou caminhos
de disco enviados pelo cliente; requisições de mutação verificam origem e JSON.

### Evidências desta etapa

- One Piece (.to): 1.181 capítulos distintos no índice, com lacunas e edições
  alternativas; capítulo 1192 com 14 páginas. A segunda imagem foi inspecionada
  e identifica obra, capítulo e português; a primeira preserva créditos.
- Download nativo real do ZIP inteiro de **Kimi ni Okuru Eien**: um capítulo
  oneshot, 22 WebP, 4.109.729 bytes e 24 entradas. Pastas `Volume não informado`
  e `Capítulo extra - Oneshot`, sem atribuir volume inexistente. Python
  `zipfile.testzip` confirmou CRC de todas as entradas. Link nativo com atributo
  `download` funcionou; arquivo temporário preparado na API foi descartado pelo
  botão após salvar. Evidência sem tickets:
  [2026-10-30-mangalivre-whole-real.json](validation/2026-10-30-mangalivre-whole-real.json).
- 602 testes unitários/contratuais aprovados em 54 arquivos na rodada completa
  desta etapa. 36 cenários Playwright aprovados: 28 de downloads e oito de
  regressão dos leitores/fontes, em desktop e celular. Fixtures são sintéticas;
  o teste de ZIP com fixture valida o link e usa navegação para interceptar o
  attachment no Chromium. A verificação nativa real acima cobre esse limite.
- Lint, build e `git diff --check` aprovados. Permanece o aviso conhecido do chunk
  player/HLS acima de 500 kB. Referências primárias da fonte:
  [catálogo](https://mangalivre.to/manga/),
  [One Piece](https://mangalivre.to/manga/one-piece-ptbr/) e
  [capítulo 1192](https://mangalivre.to/manga/one-piece-ptbr/capitulo-1192/).

Os serviços nas portas 5173 e 4000 já estavam ligados quando esta etapa começou
e foram preservados. Não houve push, deploy, commit, alteração de `.env`, novas
dependências ou mudança do bundle privado. Retomada: o usuário acrescentou a
integração de light novels; pesquisa e implementação prosseguem nessa parte.

## Light novels: API pública e leitura PT-BR da Novel Mania — 30/10/2026

Adicionada **Novel Mania** como fonte nativa de catálogo e texto, sem depender do
AniList para identificar essas obras. `/novels` agora abre esse catálogo em PT-BR;
o seletor mantém o AniList e suas fontes conectadas disponíveis. O leitor existente
preserva temas, fontes, espaçamento, favoritos, teclado, histórico e retomada.
IDs `novelmania:<obra>` e `novelmania:<obra>/<capítulo>` são codificados nas rotas
e separados dos IDs AniList/demo. Voltar aos capítulos de uma obra nativa abre
seus detalhes, sem encaminhar ao formulário manual de fontes AniList.

O adaptador usa GETs públicos da própria fonte: `/api/novels`, `/api/categories`,
`/api/novels/:slug` e `/api/novels/:slug/chapters`. O índice é paginado até o fim,
conferindo contagens e duplicações; não considera os primeiros 50 capítulos do
HTML inicial como índice completo. O endpoint de texto da API respondeu 403 e
não é usado. A leitura consulta somente a página HTML pública normal do capítulo,
cujo conteúdo editorial está em `.rich-text-content`. Não há chaves, credenciais,
contorno de proteção, servidor extra Python/Java ou dependências novas.

Busca, categorias e popularidade/adição recente estão na interface. A API local
também normaliza status da fonte. Filtros sem suporte, como ano e nota, não são
oferecidos nessa seleção e retornam erro claro se enviados diretamente. Todos os
capítulos nativos são identificados como PT-BR; solicitar outro idioma não retorna
uma tradução fictícia. Extras e prólogos preservam o rótulo real, sem apresentar
sua posição no índice como número editorial do capítulo.

Provedor, obra, capítulo, idioma, canonical, título e navegação são conferidos
antes de exibir texto. Menus, scripts e comentários não entram nos parágrafos.
Links de origem e créditos aparecem nos detalhes/leitor. Erro ou indisponibilidade
não substituem o texto por demonstração. O fluxo AniList/Tatakai/Toko e o texto
original de demonstração permanecem preservados. Capas ausentes de obras reais
não são rotuladas como “Histórias originais”.

### Pesquisa das opções fornecidas

- [lightnovelapi](https://pypi.org/project/lightnovelapi/): versão 0.2 publicada em
  janeiro de 2020, MIT; cliente Python voltado ao Wuxiaworld, sem PT-BR comprovado.
- [Kevin-Umali/novel-api](https://github.com/Kevin-Umali/novel-api): último push em
  março de 2024; Fastify/Puppeteer para BoxNovel e Wuxiaworld.site. package.json
  declara ISC. Não comprova fonte PT-BR atual.
- [ap-atul/novel-api](https://github.com/ap-atul/novel-api): Java/ReadLightNovel,
  último push em setembro de 2021, Unlicense; não resolve por si a leitura PT-BR.
- [Upcoming Light Novels](https://rapidapi.com/vircedev-hVwFHuR7v_-/api/upcoming-light-novels):
  página pública não comprovou capítulos textuais em português; planos e chaves
  não foram contratados ou configurados.
- [lightnovel-crawler](https://github.com/lncrawl/lightnovel-crawler), GPL-3.0,
  consultado como referência atual de fontes. Nenhum código foi copiado ou
  executado. CentralNovel também forneceu texto PT-BR por GET público na pesquisa,
  mas não foi incorporada nesta etapa.

Escolhida a [Novel Mania](https://novelmania.com.br/novels) porque API de catálogo,
índice e páginas públicas de texto foram verificados de forma independente.

### Verificação final conjunta

- `npm test`: **629 testes aprovados em 57 arquivos**, incluindo 27 novos casos
  de Novel Mania, registry/rotas e validação do frontend. Fixtures são sintéticas.
- Playwright: 28 cenários de downloads de mangá, 18 da fonte nativa de novels e
  dez regressões distintas dos leitores/fontes, totalizando **56 cenários únicos**
  aprovados em desktop/celular. A última rodada de novels executou 24 cenários,
  incluindo novamente parte dessas regressões.
- Lint, build com TypeScript e `git diff --check` aprovados. Permanece apenas o
  aviso já conhecido do chunk player/HLS acima de 500 kB.
- Verificação real sem fixtures: busca por A Classe de Elite, índice de 181
  capítulos em quatro páginas, primeiro capítulo com 12 parágrafos/2.977 caracteres
  e segundo com 406 parágrafos/58.293 caracteres. Depois da troca, identidade,
  origem e texto do segundo capítulo foram aguardados e comparados à resposta
  normalizada; hashes distintos confirmam que o leitor não reteve o primeiro texto.
  A prosa em português e a identificação dos dois capítulos foram inspecionadas.
  Progresso não nulo após reload e retorno nativo aos detalhes foram conferidos.
  Isso não representa auditoria integral das 181 edições ou de outras obras.
- Evidência normalizada, sem texto integral ou credenciais:
  [2026-10-30-novelmania-real.json](validation/2026-10-30-novelmania-real.json).
  Capturas temporárias em `/tmp/hpmovies-novel-real-*` e
  `/tmp/hpmovies-novel-provider-*`. Página primária da amostra:
  [A Classe de Elite, volume 1, capítulo 1](https://novelmania.com.br/novels/a-classe-da-elite/capitulos/volume-1-capitulo-1).

Na verificação final de novels as portas 5173/4000 estavam livres. Foram iniciados
somente frontend e API em loopback, com fontes privadas e tradução desligadas por
variáveis restritas ao processo; esses dois grupos de QA foram encerrados ao final.
Para uso local: `npm run dev`, mangás em `/manga` e novels em `/novels`.
Mudanças preservadas no workspace. Sem commit, push, deploy, alteração de `.env`,
licenças, dependências ou bundle privado.

## Light novels em inglês e seleção de idioma — 31/10/2026

Adicionada **WuxiaWorld.site** como fonte nativa em inglês, mantendo **Novel Mania**
em português brasileiro e o catálogo AniList com suas fontes conectadas. Em
`/novels`, os seletores **Provedor** e **Idioma** trocam entre PT-BR e inglês.
A escolha fica na URL e nas preferências locais; links explícitos prevalecem.
A troca conserva a busca e limpa filtros/paginação específicos da fonte anterior.
No celular, o campo Provedor ocupa uma linha para exibir seu nome completo.

O adaptador TypeScript consulta páginas públicas da própria fonte e normaliza
busca, gêneros, detalhes, índice completo e texto. O índice usa o POST público
sem corpo `/novel/:slug/ajax/chapters/?t=1`, conforme o protocolo do JavaScript da
fonte. Há cache, intervalo entre requisições, timeout e limites de resposta/índice.
Não depende de chaves, Python, Java ou Puppeteer em produção. WuxiaWorld.site é
uma fonte distinta de Wuxiaworld.com; a integração não é uma API oficial.

IDs `wuxiaworldsite:<obra>` e `wuxiaworldsite:<obra>/<capítulo>` preservam a
identidade da edição. O registry e o frontend conferem provedor, obra, capítulo,
idioma e navegação. Favoritos e progresso PT-BR continuam separados dos ingleses.
Créditos e links de origem aparecem no leitor; filtros sem suporte não são
oferecidos. Solicitar PT-BR explicitamente para uma obra dessa fonte retorna
indisponibilidade, com o motivo visível, sem trocar o texto por uma demonstração.
Idioma explícito também segue nos próximos capítulos e links de retorno;
provedor explícito é encaminhado à API, que rejeita contradições com o ID da obra.
Capítulos sem histórico começam no topo; capítulos já iniciados restauram o
parágrafo salvo. Detalhes, gêneros e retorno ao catálogo mantêm provedor/idioma.

Pesquisa primária consultada:

- [WuxiaWorld.site](https://wuxiaworld.site/) e seu
  [JavaScript de capítulos](https://wuxiaworld.site/wp-content/plugins/madara-core/assets/js/script.js).
- [Kevin-Umali/novel-api](https://github.com/Kevin-Umali/novel-api/blob/master/src/controller/wuxiaworld.controller.ts),
  referência fornecida pelo usuário, e
  [lightnovel-crawler](https://github.com/lncrawl/lightnovel-crawler/blob/dev/sources/en/w/wuxiaworldsite.py),
  consultado para confirmar a fonte. Nenhum código desses projetos foi copiado
  ou instalado. Licenças existentes preservadas.
- BoxNovel apresentou falha de cadeia TLS e NovelBin respondeu 503 na pesquisa;
  não foram adicionados nem tiveram suas proteções contornadas.

Verificação desta etapa:

- `npm test`: **678 testes aprovados em 60 arquivos**, incluindo 26 do adaptador
  inglês e 23 contratos de idioma/identidade/preferências. Fixtures sintéticas.
- Playwright: **44 cenários distintos aprovados**, 20 de idiomas e 24 de regressão
  das novels/fontes em desktop e celular. Cobrem filtros, URLs, preferências,
  histórico PT-BR/EN, identidade, indisponibilidade, navegação, início e retomada.
- Lint, build com TypeScript e `git diff --check` aprovados. Permanece o aviso
  conhecido do chunk player/HLS acima de 500 kB.
- Verificação real, sem fixtures: **Complete Martial Arts Attributes**, índice
  de **3.866 capítulos** únicos da mesma obra, com extras preservados. Capítulos
  1 e 2 em inglês, respectivamente 81 parágrafos/8.257 caracteres e 87/9.833.
  Parágrafos e ordem no navegador conferidos contra a API normalizada, com hashes
  distintos; identidade e origem do segundo capítulo aguardadas após navegar.
  Prosa inglesa, layout desktop/375 px, início no topo, retomada não nula após
  reload e retorno nativo aos detalhes/catálogo conferidos. O índice PT-BR de
  A Classe de Elite continuou retornando 181 capítulos. Essa amostra não audita
  integralmente todas as obras, traduções ou capítulos da fonte.
- Evidência sem texto integral, chaves ou credenciais:
  [2026-10-31-novels-english-real.json](validation/2026-10-31-novels-english-real.json).
  Capturas temporárias em `/tmp/hpmovies-novels-english-real-*` e
  `/tmp/hpmovies-novel-languages-*`. Origem da amostra:
  [Complete Martial Arts Attributes, capítulo 1](https://wuxiaworld.site/novel/complete-martial-arts-attributes-spp/chapter-1/).

Os serviços nas portas 5173 e 4000 já estavam ligados ao retomar esta etapa e
foram preservados. Não houve commit, push, deploy, mudança de `.env`, dependências
ou bundle privado; as alterações previamente preparadas no índice Git foram
mantidas. Para usar: abrir `/novels` e selecionar Português brasileiro ou Inglês.
