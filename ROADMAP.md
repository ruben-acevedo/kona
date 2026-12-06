# Roadmap

Status: `[ ]` pendente · `[~]` em andamento · `[x]` feito · `[?]` aguardando decisão

Seções A–M: primeira rodada (números entre parênteses = lista original). Depois: Roadmap 2 (N), O, Q (auditoria) e P. Concluído em `release/0.3.0`: **Q1 → P3 → Q2a–Q2c → Q3 → P1 → P2**. Restam apenas decisões/testes manuais do usuário (**O5/Q2d**, **O3**) e **N10** (adiado) — ver resumo no fim do arquivo.

---

## A. Nome novo

- [x] **A1. Renomear para Kona (1).** Todas as referências trocadas para Kona: pasta do projeto, `package.json` (`name`, `productName`), títulos, textos, chaves de armazenamento, sessões (`persist:kona`), pasta de dados (`%APPDATA%\Kona`), pasta de desenvolvimento no Windows (`Kona-dev`), README e testes. Na Chrome Web Store aparece "Add to Kona" (vem do `productName`).
  - Decidido: sem migração dos dados atuais (ainda não estão em uso real).
  - Repositório: https://github.com/ruben-acevedo/kona (público desde 2026-11-25).

## B. Segurança, privacidade e login

- [x] **B1. Login do Google bloqueado (2).** "This browser or app may not be secure" ao entrar no Gmail. O Google bloqueia login em navegadores embutidos (Electron/webviews) com uma detecção própria. Investigar a causa exata, aplicar o que for possível e, se o bloqueio for intrínseco, apresentar as opções.
  - Causa: o Google checa `window.chrome.app` / `.csi` / `.loadTimes`, que todo Chrome expõe nas páginas e o Electron não. UA e client hints já estavam corretos (UA do Firefox e marca "Google Chrome" não mudam nada).
  - Correção: `page-preload.js` (preload de sessão em todas as abas, inclusive no modo privado) recria esses objetos como no Chrome. Diagnóstico em `tests/debug/google-login.js`.
  - Confirmado pelo usuário no Windows: login completo no Gmail funciona.

- [x] **B2. Auditoria de segurança e anonimato (3).** Comparar com Chrome/Safari: isolamento de processos e sandbox, atualizações de segurança do Chromium, Safe Browsing (proteção contra phishing e malware), HTTPS, fingerprinting, WebRTC (vazamento de IP), DNS seguro (DoH), permissões, extensões e configuração do Electron (contextIsolation, sandbox, webviews). Relatar o que é intrínseco do Chromium/Electron e o que depende do Kona, com opções para os próximos passos.
  - Corrigido no Kona: sandbox do Chromium em todos os processos (`app.enableSandbox`); webviews sempre isoladas (sem Node e sem preload próprio; só a interface cria abas); a interface não navega nem abre janelas; IPC aceito só da interface (`ipc.js`); páginas não abrem `file:` nem esquemas estranhos por popup; WebRTC sem IPs da rede local; **HTTPS primeiro** (volta para HTTP se o site não tiver HTTPS: erro, redirecionamento de volta ou 4 s sem resposta); **DNS seguro** com Quad9 (DoH, bloqueia domínios de malware e phishing). As duas últimas têm opção em Privacidade e segurança.
  - Já estava ok: Electron 45.5 / Chromium 156 (o mais recente); erros de certificado são recusados; conteúdo misto é bloqueado; permissões passam pela interface; a pasta de downloads recebe a "Mark of the Web" (SmartScreen/Defender analisam); cookies de terceiros bloqueados; GPC; UA e client hints iguais aos do Chrome (anti-fingerprinting por "se misturar").
  - Intrínseco (não dá para igualar ao Chrome): **Safe Browsing** do Google não existe no Electron (o DNS do Quad9 cobre parte); atualizações dependem de sair uma versão nova do Kona (ver E1); fingerprinting avançado (canvas, fontes) é o mesmo do Chromium.
  - Fica para o E1: ligar os *fuses* do Electron no executável final (criptografia de cookies com DPAPI, desligar RunAsNode e NODE_OPTIONS, validar o asar).

## C. Interação e polimento

- [x] **C1. Visão geral das abas por teclado (4).** Alt+V abre e fecha. Setas navegam entre as abas, Enter abre a selecionada, Esc fecha. Transição de abertura e efeito de foco/hover durante a navegação.
  - Feito: Alt+V abre e fecha, inclusive com o foco dentro de uma página; setas (↑↓ por linha), Home/End, Enter ou Espaço abrem, Esc fecha e devolve o foco à página. Mouse e teclado usam a mesma seleção. Cartões entram subindo em cascata; o selecionado sobe, cresce e brilha; navegando pelo teclado, os outros recuam. Teste: `tests/debug/overview-keys.js`.
  - Corrigido junto: a visão geral quebrava com abas sem domínio (`data:`, `about:blank`).
  - Corrigido depois: uma aba nova (Ctrl+T, ou aberta por uma página) não aparecia na visão geral já aberta; agora aparece na hora e fica selecionada.

- [x] **C2. Sons da interface (5).** Sons curtos e discretos, no estilo de PS5 e iPhone, para: abrir o menu lateral e navegar pelas opções, abrir a visão geral das abas e navegar nela, passar o mouse sobre os favoritos, passar o mouse no botão de personalizar e alterar opções, abrir o menu de perfis. Opção de desligar em Personalizar. Sem custo de desempenho: sons sintetizados ou pré-carregados com Web Audio, nunca bloqueando a interface.
  - Feito em `renderer/sounds.js`: quatro sons sintetizados com Web Audio (sem arquivos). *Tique* ao passar por itens (menu lateral, favoritos, botão Personalizar e opções dele, perfis, cartões da visão geral, inclusive pelas setas); *seleção* ao escolher ou alterar; *abrir* e *fechar* para menu lateral, visão geral, Personalizar e menu de perfis. Também (pedido depois): tique nos botões da barra (barra lateral, setas, nova aba, todas as abas), na barra de pesquisa e nas sugestões; *seleção* ao entrar na pesquisa, ao dar Enter, ao escolher uma sugestão e nas setas Voltar/Avançar; *tecla* ("toc" de ruído filtrado, estilo iPhone) ao digitar e apagar na pesquisa. Abrir e fechar aba têm som próprio ("bolha" suave subindo/descendo). Custo ≈0,04 ms por som; tiques limitados a 1 a cada 40 ms. Interruptor em Personalizar → Sons e em Configurações → Aparência. Teste: `tests/debug/sounds.js`.

- [x] **C3. Favoritos padrão melhores (6).** Trocar a lista padrão pelos sites mais comuns nas barras de outros navegadores (YouTube, Amazon, …). Adicionar um botão discreto e translúcido "+" depois do último favorito, que se confunde com o fundo.
  - Feito: padrão novo com YouTube, Gmail, Amazon, Mercado Livre, Netflix, Instagram, WhatsApp, Wikipédia, ChatGPT e Spotify (versões do Brasil). Perfis com a lista antiga intocada recebem a nova; listas editadas ficam como estão. Ícones desses sites vêm com o app (`renderer/sites/`), sem depender da rede. Botão "+" quase invisível depois do último favorito (aparece ao passar o mouse) abre a folha "Adicionar favorito" (endereço + nome opcional; valida o endereço e avisa se já existe). Teste: `tests/debug/favorites.js`.

- [x] **C4. Uma imagem enviada por vez (7).** No fundo da nova aba e na foto de perfil, só pode existir uma imagem enviada. Enviar outra substitui a anterior. Os fundos e avatares padrão continuam sempre disponíveis.
  - Feito: no fundo da nova aba isso já valia (`settings.customImage`). Na foto de perfil, escolher um avatar pronto apagava a foto enviada; agora o perfil guarda uma foto (`photo`), que continua disponível ao lado dos avatares prontos e é substituída pelo próximo envio. Teste: `tests/debug/single-upload.js`.

## D. Identidade visual

- [x] **D1. Logo e ícone (8).** Propor opções de logo (para o topo do README) e de ícone do app (Windows `.ico`). Depois da escolha, aplicar em tudo: janela, barra de tarefas, instalador e README.
  - Escolhido: **abacaxi dourado** (Kona é uma variedade de abacaxi) sobre o azul-noite do fundo Aurora. Mestre em `assets/icon.svg`; `npx electron scripts/icons.js` gera `assets/icon.ico` (16–256 px) e os PNGs. No Windows (`.ico`, barra de tarefas) usa `assets/icon-windows-tile.svg`: abacaxi compacto ocupando quase todo o quadrado, fundo um pouco mais claro e borda sutil (o primeiro parecia pequeno na barra escura; o usuário preferiu com fundo à versão sem fundo `icon-windows.svg`). Aplicado na janela e na barra de tarefas (com AppUserModelId próprio), em Configurações → Sobre o Kona e no topo do README. O instalador recebe o ícone no E1.

## E. Distribuição

- [x] **E1. Instalação sem npm (9).** Discutir e implementar o processo de instalação: instalador para Windows (`.exe`/MSIX), atalhos, desinstalação, atualizações automáticas e assinatura de código (sem ela, o Windows SmartScreen exibe um aviso). Ligar os fuses de segurança do Electron (ver B2).
  - Feito: `npm run dist` gera em `dist/`:
    - **`Kona-Setup-<versão>.exe`**: o arquivo que as pessoas baixam. É uma janela própria do Kona (`installer/KonaSetup.cs`, WPF compilado com o `csc.exe` do Windows): sem moldura, cantos arredondados, fundo Aurora, abacaxi, barra de progresso em degradê com brilho, animação de entrada e botão "Abrir o Kona" (abre sozinho em 2 s). Instala sem pedir administrador. `/S` instala em silêncio.
    - **`Kona-<versão>-update.exe`** + `latest.yml`: o instalador NSIS (motor, embutido no Setup e rodado em silêncio). Instala por usuário em `%LOCALAPPDATA%\Programs\Kona`, cria atalhos (Iniciar e área de trabalho), registra em "Adicionar ou remover programas" e é o que as atualizações automáticas baixam.
  - Atualização automática (`updater.js`, electron-updater): verifica os Releases do GitHub ao abrir e a cada 4 h, baixa em segundo plano, instala ao fechar; aviso "Kona x pronto para instalar · Reiniciar agora".
  - Fuses do Electron ligados no executável: cookies criptografados (DPAPI), sem RunAsNode / NODE_OPTIONS / inspect, app só do asar e com integridade validada.
  - Build no WSL sem Wine: `scripts/wine-shim/wine` extrai o desinstalador com o leitor do próprio electron-builder.
  - Desenvolvimento (`npm run windows`) agora usa `%APPDATA%\Kona-dev`; o Kona instalado usa `%APPDATA%\Kona`.
  - Pendências que dependem do usuário:
    - **Assinatura de código**: decisão acompanhada no O5 / Q2. Opções (2026-11-25): SignPath Foundation grátis para código aberto, Certum Open Source barato, Azure Artifact Signing mensal, certificado OV anual; `CSC_LINK`/`CSC_KEY_PASSWORD` assinam Kona.exe e o motor; o Kona-Setup precisa de signtool à parte.
  - Desinstalação com a mesma cara (`Desinstalar Kona.exe`, o mesmo `KonaSetup.cs` com `/define:UNINSTALL`): instalada junto com o app e registrada como o "Desinstalar" do Windows (`installer/uninstall.nsh`). Pergunta antes, tem a opção "Apagar também meus dados", mostra o progresso e se apaga ao fechar. Chamada com /S (atualizações, scripts) só repassa ao desinstalador NSIS.
  - Testado pelo usuário no Windows: instalação, atalhos, abrir e desinstalação pelas Configurações (sem sobras: pasta, registro, atalhos e o desinstalador temporário somem).
  - Repositório tornado público (2026-11-25), então os Releases servem as atualizações para qualquer pessoa.

- [x] **E2. README para o GitHub (9).** README "perfeito" e bonito, com o logo no título e o subtítulo "design inteligente, alta performance". Deve explicar o que é, recursos, como instalar, autoria e licença. Sem passos de desenvolvimento ou testes e sem menção à ajuda de IA.
  - Decidido: autor Rubén Acevedo, licença MIT, repositório criado pelo GitHub CLI na conta ruben-acevedo.
  - Feito: README com ícone, título, subtítulo, selos (versão, Windows, licença), botão de download, capturas reais (`assets/screenshots/`, perfil limpo), o que é, recursos, instalar (com o aviso do SmartScreen), atalhos, seus dados, autoria e licença. `LICENSE` (MIT) criado. O conteúdo técnico do README antigo foi para `docs/DESENVOLVIMENTO.md` (hoje `docs/DEVELOPMENT.md`, ver F1).
  - Primeiro commit e push feitos em 2026-11-25. Primeiro Release: v0.2.0 (2026-11-27, ver O5).

## F. Internacionalização

- [x] **F1. Tradução para o inglês (10).** Tudo o que a pessoa vê passa para o inglês: o Kona, o instalador, o desinstalador, o README e a documentação. Só inglês (decidido: sem português nem seletor de idioma).
  - Feito: textos da interface (`renderer/*.js`, `index.html`, `lang="en"`), datas do histórico em `en-US`, nomes de fundos e avatares, perfil padrão "Personal". Endereços internos agora são `kona://start` e `kona://settings` (sessões salvas com `kona://inicio` / `kona://configuracoes` são convertidas ao abrir; digitar `kona://configuracoes` ainda funciona).
  - Favoritos padrão nas versões internacionais: amazon.com, Reddit (no lugar do Mercado Livre, ícone em `renderer/sites/reddit.png`) e en.wikipedia.org. Perfis com qualquer uma das listas padrão antigas intocada recebem a nova.
  - README em inglês com capturas novas (`assets/screenshots/new-tab.png`, `overview.png`, `sidebar.png`, `new-tab-light.png`); `docs/DESENVOLVIMENTO.md` virou `docs/DEVELOPMENT.md`. Os comentários do código continuam em português.
  - Rótulos do relatório de testes continuam em português (só para desenvolvimento); as checagens de texto da suíte foram atualizadas.

- [x] **F2. Instalador com escolha de pasta (10).** O instalador não começa sozinho: mostra a pasta de instalação (padrão `C:\Program Files\Kona`), o botão "Change…" (seletor de pastas moderno do Windows; se a pasta escolhida não se chama Kona, instala numa `Kona` dentro dela), o tamanho, e os botões Cancel / Install.
  - Instala para todos os usuários (`nsis.perMachine: true`). A janela roda sem elevação; ao clicar em Install, o motor NSIS roda como administrador (pedido do Windows) com `/S /D=<pasta>`. Recusar o pedido mostra "Kona needs administrator permission…" e "Try again". O "Open Kona" do fim abre o navegador como usuário comum.
  - Desinstalador renomeado para `Kona Uninstaller.exe` (o NSIS já usa "Uninstall Kona.exe"). Ao confirmar, roda uma cópia elevada de si mesmo (`--remove <pasta>`) que chama o NSIS e apaga a pasta; os dados pessoais (opção "Also delete my data") são apagados pela janela, como o usuário.
  - As atualizações automáticas de uma instalação em Program Files pedem permissão de administrador (o electron-updater cuida disso).
  - Testado: compilação e as duas janelas em modo de simulação. Falta o teste real do usuário (instalar, trocar a pasta, desinstalar).

## G. Vindo de outro navegador

Alinhado com o usuário em 2026-11-25: ordem G1 → G2 → G3; sem abas abertas, sem buscador (ele escolhe nas configurações) e sem a opção de navegador padrão no instalador.

- [x] **G1. Pastas nos favoritos (11).** Favoritos viram uma árvore (`renderer/library.js`: favorito `{ id, title, url }` ou pasta `{ id, title, folder: true, children }`; listas antigas continuam valendo).
  - Menu lateral: pastas com setinha, fechadas por padrão, pastas dentro de pastas, contador; "New folder", renomear e apagar (pede confirmação se tiver conteúdo); arrastar para reordenar, para dentro de uma pasta (segurar sobre uma pasta fechada abre) e para o fim da lista; não deixa mover uma pasta para dentro dela mesma.
  - Nova aba: a pasta aparece com 4 miniaturas (estilo iPhone; espaços vazios apagados) e abre um painel com os itens; subpastas abrem no mesmo painel com "voltar"; Esc ou clicar fora fecha.
  - Teste: `tests/debug/folders.js`.

- [x] **G2. Importar do Chrome, Edge e Brave (11).** Favoritos (com pastas), histórico e extensões. Settings → General → "Import from another browser", e oferecido no primeiro uso ("Welcome to Kona", só com o perfil ainda vazio e se houver navegador para importar).
  - `importer.js` (processo principal) lê o perfil do navegador: `Bookmarks` (a barra vira o nível principal; "Outros" e "Celular" viram pastas), `History` (SQLite copiado antes de abrir, funciona com o navegador aberto; os 600 sites mais recentes/visitados e 300 buscas, os limites do Kona) e as extensões da Chrome Web Store (sem as internas do navegador e sem temas; desligadas vêm desmarcadas; as que saíram da loja aparecem como "No longer in the Web Store").
  - Favoritos importados substituem os padrão do Kona; numa lista personalizada entram no fim, sem repetir endereços. Histórico é somado ao atual. Extensões são reinstaladas da loja no perfil em uso (as configurações internas delas não vêm).
  - Senhas e logins não dá: o Chrome os criptografa de um jeito que só ele lê (avisado na janela).
  - Testes automáticos (`KONA_USER_DATA`) não recebem a oferta do primeiro uso, a não ser com `KONA_WELCOME=1`. Teste: `tests/debug/import.js` (e `import-read.js`, só leitura).

- [x] **G3. Navegador padrão (11).** O instalador registra o Kona como navegador (`installer/uninstall.nsh`: `KonaHTML` para http/https e .html/.htm/.xhtml/.svg/.pdf, `StartMenuInternet\Kona`, `RegisteredApplications`; a desinstalação remove). Uma instância só: links vindos de outros programas (e abrir o Kona de novo) viram abas na janela aberta.
  - Barra abaixo da barra de ferramentas, enquanto o Kona instalado não for o padrão: "Kona isn’t your default browser · Make default · ×". O botão abre Configurações do Windows na página do Kona (o Windows não deixa app nenhum se tornar padrão sozinho); ao voltar para o Kona, confere de novo e a barra some com "Kona is now your default browser". O × vale até o Kona ser aberto de novo.
  - No Kona de desenvolvimento (`npm run windows`, sem instalador) a barra não aparece.
  - Testado: segunda instância com link vira aba; a barra empurra a página sem cobrir (`tests/debug/default-browser.js`).
  - Corrigido (1º teste do usuário): no Windows 11 recente a escolha fica em `UserChoiceLatest\ProgId` e o `UserChoice` antigo fica desatualizado; a barra não sumia. Agora lê o novo primeiro e confirma com `app.getApplicationNameForProtocol` (`tests/debug/default-status.js`). Retestado pelo usuário em 2026-11-26: ok.

## H. Downloads

- [x] **H1. Downloads no menu lateral (12).** Alinhado em 2026-11-25: botão na barra como no Safari/Chrome, manter os dois avisos (início e fim), arrastar para fora, 100 mais recentes por perfil (sem custo de desempenho: a lista só é desenhada com o menu aberto).
  - `downloads.js` (processo principal): progresso (até 5 avisos/s), pausar, continuar, cancelar, tentar de novo, abrir, mostrar na pasta, ícone do Windows por tipo de arquivo e arrastar (`startDrag`). Abrir/mostrar/arrastar só valem para arquivos que o Kona baixou (`downloads-known.json`).
  - Menu lateral → Downloads (Ctrl+J, também com o foco numa página): ícone, nome, "12 MB of 80 MB" / "3.2 MB/s · 20 s left", barra de progresso, pausar/continuar e cancelar; concluído abre com um clique, "Show in folder", × tira da lista; cancelado/falhou tem Retry; apagado do disco aparece "Deleted"; "Clear list" (os arquivos ficam). Contador de downloads em andamento.
  - Barra de ferramentas: botão com anel de progresso, aparece no primeiro download da sessão; quica ao terminar; clicar abre a lista.
  - Lista por perfil (`downloadsList` em `renderer/library.js`); os do modo privado só na memória. Teste: `tests/debug/downloads.js`.

## I. Menu de contexto

- [x] **I1. Botão direito (13).** Alinhado em 2026-11-25: menu desenhado pelo Kona (não o nativo do Windows) com os itens do Chrome, em tudo (páginas, barra de endereço, abas, favoritos da nova aba e campos da interface); corretor nos idiomas do Windows; sem "Translate"; Inspect e View page source para todos.
  - Páginas (`context-menu.js` no processo principal avisa e executa; `renderer/context-menu.js` desenha): página (Back, Forward, Reload, Save page as…, Print…, View page source), link (Open in new tab — em segundo plano —, Copy address, Save link as…, Add to Favorites), imagem (Open, Save as…, Copy image, Copy address, Search with Google), texto selecionado (Copy, Search <buscador> for “…”), campos (Undo, Redo, Cut, Copy, Paste, Paste as plain text, Select all + sugestões do corretor e Add to dictionary), vídeo/áudio (Play/Pause, Mute, Loop, Show controls, Picture in picture, Open/Save/Copy address) e Inspect sempre.
  - Interface: aba (New tab, Reload, Duplicate, Add/Remove Favorites, Close tab, Close other tabs; botão direito não troca de aba), aba ativa (+ Copy address, Paste and go), barra de endereço editando (Undo, Cut, Copy, Paste, Paste and go, Select all), favoritos da nova aba e do painel de pasta (Open, Open in new tab, Copy address, Rename…, Remove; pastas: Open, Open all, Rename…, Delete), campos de texto da interface.
  - Teclado no menu: ↑/↓, Home/End, Enter, Esc. Fecha ao clicar fora (também dentro da página), rolar, redimensionar ou a janela perder o foco.
  - Atalhos novos para combinar com o menu: Alt+←/→ e os botões laterais do mouse (voltar/avançar), Ctrl+S (salvar página), Ctrl+P (imprimir), Ctrl+U (código-fonte, aba `view-source:`), Ctrl+Shift+I numa página (ferramentas de desenvolvedor dela).
  - Corretor ortográfico: idiomas preferidos do Windows (aqui en-US e pt-BR), em todos os perfis e no modo privado.
  - "Save … as" pede a pasta mesmo com o salvamento automático ligado. Teste: `tests/debug/context-menu.js`.

## J. Verificação "não sou um robô" do Google

- [~] **J1. Primeira busca no Google cai na verificação (14).** Relatado em 2026-11-25: com perfil novo, a 1ª busca mostrava "unusual traffic"; depois não pergunta mais (o cookie fica liberado).
  - Reproduzido (`tests/debug/google-captcha.js`, perfil novo, digitando a busca). Antes da busca, o Kona fazia 26 pedidos de sugestão (um por letra) pela sessão do perfil, e o 1º deles criava o cookie do Google usado na busca.
  - Mudanças: sugestões numa sessão própria, só na memória e sem cookies (também mais privado); espera 160 ms de pausa na digitação (1 pedido em vez de 26 no teste); busca do Google no formato da barra do Chrome (`&oq=…&sourceid=chrome&ie=UTF-8`, função `searchUrl`).
  - Não deu para concluir: depois dos testes da noite, o Chrome de verdade com perfil novo também caiu na verificação (o Google marcou o IP; IPv6 de provedor brasileiro). Falta a comparação limpa, com o IP "frio": 1 busca com Chrome em perfil novo e 1 com Kona em perfil novo. Não repetir buscas automáticas seguidas do mesmo IP.

## K. O básico do dia a dia

- [x] **K1. Buscar na página, zoom e reabrir aba (15).** Pedido em 2026-11-25 antes de passar a usar o Kona de vez (senhas ficam para uma conversa à parte).
  - Buscar na página: Ctrl+F (também com o foco na página) abre uma barra flutuante no estilo do Kona; "2 of 10", Enter/Shift+Enter, F3/Shift+F3, Ctrl+G, setas; "No results" em vermelho; Esc fecha e devolve o foco à página. Fecha ao trocar de aba ou navegar.
  - Zoom: Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+0 e Ctrl+roda do mouse, nos passos do Chrome (25%–500%). Guardado por site (`settings.siteZoom`), vale para todas as abas do site; quando não é o padrão, aparece na barra de endereço ("125%"; clicar volta ao padrão). O "Default page zoom" das configurações continua sendo o padrão.
  - Reabrir aba fechada: Ctrl+Shift+T e no menu da aba; até 25 abas, na mesma posição; não guarda no modo privado; zera ao trocar de grupo/perfil.
  - Atalhos atualizados em Settings → About Kona e no README. Teste: `tests/debug/page-tools.js`.

## L. Navegador de mercado

Ordem combinada em 2026-11-25 (recomendação aceita, com o modo leitura incluído):

- [x] **L1. Netflix, Spotify, Prime, Disney+ (Widevine).** Electron da castLabs (com o Widevine) + registro VMP.
  - `scripts/electron-win.js`: o Electron para Windows (rodar, testar, empacotar) é o v45.2.1+wvcus da castLabs, baixado dos Releases deles e conferido pelo SHA-256. O npm do projeto continua com o Electron oficial (o npm desta máquina bloqueia pacotes de git/URL, e só o Windows precisa do Widevine).
  - `main.js`: `components.whenReady()` em segundo plano (na 1ª vez o Widevine é baixado do Google, ~1 s). Teste: `tests/debug/widevine.js` (MediaKeys criado numa página).
  - Registro VMP: conta EVS gratuita do autor (criada em 2026-11-25; ferramenta em `~/.local/kona-evs`, credenciais em `~/.config/evs`). `scripts/evs-sign.js` assina o Kona.exe em `afterSign` (depois de o electron-builder gravar ícone/versão; `-H Kona` para não pegar o "Kona Uninstaller.exe"). O Electron de desenvolvimento também foi assinado ("streaming", 1330 dias). Falta o teste do usuário na Netflix/Spotify.
- [x] **L2. Ver PDF no navegador.** Leitor de PDF do Chromium ligado nas abas (`plugins` no webview). Teste: `tests/debug/pdf.js`.
- [x] **L3. Extensões completas.** Botões na barra e popups (destrava Bitwarden e outros gerenciadores).
  - Decidido: modelo do Chrome (quebra-cabeça com a lista; fixar na barra), extensões novas já entram fixadas.
  - `extensions.js` (electron-chrome-extensions 4.10, MIT): um gerenciador por perfil; abas do Kona visíveis em chrome.tabs (criar/selecionar/fechar pedidos pelas extensões viram ações da interface); itens de chrome.contextMenus no menu do botão direito; ícones via `crx://`.
  - `extension-shims.js`: o Electron expõe `browser` sem os complementos que a biblioteca põe em `chrome` (tabs, commands…); extensões que preferem `browser` (uBlock Origin Lite) paravam e o popup abria vazio. Agora `browser` usa as versões de `chrome`.
  - `renderer/extensions-bar.js`: ícones fixados com contador, lista no estilo do Kona (fixar/desafixar, Manage extensions, Chrome Web Store), popup ancorado no botão, botão direito (Options, Pin/Unpin, Remove). Teste: `tests/debug/extensions-bar.js` (uBlock Origin Lite: fixado, popup completo, chrome.tabs enxerga a aba).
- [~] **L4. Senhas.** Gerenciador próprio: salvar, preencher, criptografia do Windows, importar CSV do Chrome.
  - Decidido: "segue o Chrome em tudo" — preencher ao clicar no campo e escolher a conta; Windows Hello para mostrar/copiar/editar/exportar; gerador de senha forte (salva sozinha ao usar); "Offer to save passwords"; exportar CSV; subdomínios do mesmo site oferecidos ("from accounts.google.com"); funciona também no modo privado.
  - `passwords.js` (principal): por perfil em `<userData>/passwords/<perfil>.json`, cada senha criptografada com safeStorage (DPAPI). A origem vem sempre do frame que mandou a mensagem; a senha só vai para o frame cuja origem bate. Windows Hello via `UserConsentVerifier` (PowerShell), 60 s de folga; sem Windows Hello configurado, segue liberado. Importa CSV de Chrome/Edge/Firefox/Bitwarden (colunas url/login_uri, username/login_username, password/login_password); exporta no formato do Chrome.
  - `page-passwords.js` (preload das páginas, mundo isolado): avisa foco em campos de login, preenche (setter nativo + eventos, para React/Vue), percebe o envio (submit, Enter, botão) e a 1ª etapa de logins em duas telas (Google).
  - `renderer/passwords.js`: lista sob o campo, balão Save/Update/Never/Not now, Settings → Passwords (ligar/desligar, Manage…, Import…, Export…) e a tela com busca, mostrar, copiar, editar, apagar e "Never saved".
  - Teste: `tests/debug/passwords.js` (sem chamar o Windows Hello). Falta o teste do usuário: Windows Hello (mostrar/copiar/exportar), importar o CSV do Chrome e logins reais.
- [x] **L5. Tela cheia e som.** F11, vídeo em tela cheia de verdade, indicador de som na aba e silenciar aba.
  - Vídeo em tela cheia (requestFullscreen, ex.: YouTube): a janela já ia para tela cheia, mas a barra do Kona ficava na frente; agora `body.page-fullscreen` esconde toda a interface e a página ocupa a tela; Esc volta.
  - F11 (também com o foco na página): tela cheia da janela; a barra some e desliza de volta ao levar o mouse ao topo (some ao sair da faixa do topo, ao sair da barra ou ao clicar na página); fica enquanto se edita o endereço.
  - Som: a aba que toca mostra 🔊 (azul); clicar silencia (🔇) e clicar de novo reativa; "Mute tab"/"Unmute tab" no menu da aba. `audio-state-changed` do webContents → `tab:audio`.
  - Teste: `tests/debug/fullscreen.js`.
- [x] **L6. Modo leitura (como o do Safari).**
  - Decidido: "segue tudo do Safari" — ícone na barra de endereço só em artigos; "Aa" com tamanho (12 passos), 8 fontes (equivalentes do Windows: System/Segoe, Georgia, Palatino, Times New Roman, Cambria, Constantia, Sitka, Candara), fundos White/Sepia/Gray/Night (padrão segue o tema do Kona), "Listen to Page" (vozes do Windows, destaca o parágrafo lido) e "Use Reader automatically on <site>". O Safari não tem largura de coluna, então não entrou.
  - `reader.js` + `reader-page.js`: Readability da Mozilla (Apache 2.0, citado no README) num mundo isolado da página; a versão limpa fica numa camada (shadow DOM fechado) por cima da página, que continua intacta (sair não recarrega). Esc sai; Ctrl+Shift+R alterna.
  - `renderer/reader-ui.js`: botões na barra, painel "Aa", estado por aba (zera ao navegar).
  - Corrigido no teste: fundo não mudava (transição sobre variável CSS); o `<article>` do site herdava o estilo da coluna. As capturas de teste ficam atrasadas se a janela estiver atrás de outras (o Windows para de redesenhar): o teste traz a janela para a frente antes de capturar.
  - Teste: `tests/debug/reader.js`.
- [x] **L7. Publicar a primeira versão** (Release no GitHub, atualização automática; assinatura opcional). Feito no O5: v0.2.0 (2026-11-27).

Depois, conforme o uso: várias janelas, fixar abas, preenchimento de endereços/cartões, tradução, buscadores personalizados, pré-visualização de impressão, português, proteção contra golpes (Safe Browsing/Web Risk), sincronização, macOS/Linux/celular, acessibilidade, relatório de travamentos.

## M. Ajustes do uso (2026-11-26)

- [x] **M1. Importação: botões durante a instalação.** Import, Cancel e o X somem enquanto a importação roda (só o progresso e "This may take a moment"); no fim aparece "Done". Teste: `tests/debug/import.js`.
- [x] **M2. Passkey abrindo sozinha no Gmail.** O login do Google pede passkey em "mediação condicional" (no Chrome vira uma sugestão discreta na lista de preenchimento); sem essa lista, o pedido abria a janela de passkey do Windows. `page-preload.js` informa que a mediação condicional não existe e segura pedidos condicionais sem abrir janela (até a página cancelar). A passkey continua quando a pessoa escolhe usá-la. Teste: `tests/debug/passkey-conditional.js` (sem chamar passkey de verdade). Confirmado pelo usuário no Gmail (2026-11-26).
- [x] **M3. Autocompletar na barra de endereço.** Relato (2026-11-26): "já é a terceira vez que digitei meet.google.com e ele não completou". O Kona só mostrava a lista; agora completa na própria barra como o Chrome: site visitado mais de uma vez cujo endereço começa com o digitado (o mais visitado, depois o mais recente); sem "/" completa o site, com "/" o endereço inteiro; o resto aparece selecionado; Enter abre o completado (1º item da lista); continuar digitando mantém; Backspace/Delete tiram e não trazem de volta; não completa no meio de composição (IME). `browseHistory.inlineFor` + `omnibox.update` (`renderer/omnibox.js`). Teste: `tests/debug/autocomplete.js`; suíte `sugestoes` passa.
- [x] **M4. Ícones dos favoritos no menu lateral.** O menu mostrava só a inicial; agora usa o mesmo `siteIcon` da nova aba (ícone embutido dos sites padrão, ícone grande do site, favicon e, sem nenhum, a inicial no quadradinho). Teste: `tests/debug/sidebar-icons.js`.

---

# Roadmap 2 — Funcionar como os outros navegadores

Criado em 2026-11-26. Só funcionalidade: o Kona fazendo o que as pessoas esperam do Chrome, do Edge e do Safari. Ordem combinada: N1–N4 primeiro (N3 e N4 começam por uma conferência), depois N7, N8 e N16, depois N5 e o resto um por vez.

### Faz falta logo
- [x] **N1. Compartilhar a tela** (Meet, Teams, Zoom, Discord). Hoje bloqueado. Alinhar o visual do seletor antes.
  - Alinhado: como no Chrome, no visual do Kona — seletor "Choose what to share" com Entire screen / Window / Kona tab, "Also share system audio", pergunta a cada vez; barra "<site> is sharing your screen · Stop sharing".
  - `screen-share.js` (principal): `setDisplayMediaRequestHandler` em cada sessão de abas; o seletor abre na hora e as telas/janelas (desktopCapturer, com miniaturas) chegam em seguida; recusar é `callback(null)` (um objeto vazio lançava erro no processo principal — relatado pelo usuário com captura da janela de erro) e toda resposta é protegida para nunca derrubar o Kona. `page-preload.js`/`page-share.js` guardam as capturas da página para o "Stop sharing" e avisam quando o site parou sozinho.
  - `renderer/screen-share-ui.js`: indicador que desliza entre as opções, grade que sai para um lado e entra do outro com a altura acompanhando, itens entrando em cascata; sons (abrir, trocar de opção, escolher, Share = som de aba abrindo, Stop = som de aba fechando, o site parar sozinho = fechar).
  - Pedido junto: som em todos os botões novos (pastas, downloads, botões da barra de endereço, busca na página, extensões, senhas, leitor, compartilhar, avisos e janelas) via listas HOVER/CLICK de `renderer/sounds.js`; um clique que já toca o próprio som não toca dois "select".
  - Lição: um `const EASE` repetido entre scripts derrubou o arquivo novo inteiro (sem erro visível); conferir nomes globais repetidos entre `renderer/*.js`.
  - Teste: `tests/debug/screen-share.js` (sem erros no processo principal).
- [x] **N2. Várias janelas.** Ctrl+N, arrastar aba para fora, mover aba entre janelas.
  - Feito: Ctrl+N (e "New window" no menu da aba), "Open link in new window" no menu de links, arrastar aba (muda a ordem; solta longe da barra → janela nova onde soltou; solta na barra de outra janela → vai para ela), "Move to new window" / "Move to window: …" no menu da aba.
  - A aba muda de janela com o histórico de voltar/avançar, mas recarrega (vídeo e formulário pela metade se perdem; o `<webview>` não muda de janela — igualar o Chrome pediria trocar por `WebContentsView`).
  - A 1ª janela é a principal: guarda a sessão e mostra os grupos. As outras têm só as próprias abas; se a principal fechar, a mais antiga assume (e recebe as abas sem grupo guardadas, se a principal estava num grupo).
  - Favoritos, lista de leitura, histórico, ajustes e downloads ficam iguais em todas as janelas. Permissões, compartilhar a tela e extensões respondem na janela da aba.
  - Limites: trocar de perfil pede fechar as outras janelas; abas do modo privado não mudam de janela e janelas privadas não recebem abas.
  - Testado (`tests/debug/windows.js`): todos os casos acima + smoke de downloads, extensões e geral. Falta o teste manual do usuário (arrastar com o mouse de verdade, várias telas).
- [x] **N3. Bloqueio de pop-ups.** Conferir se pop-ups sem clique (propaganda) viram abas; bloquear como o Chrome.
  - Conferido: pop-up aberto sem clique virava aba. Agora (main.js) só abre o que vem até 5 s depois de um clique ou tecla da pessoa naquela aba (como a "ativação" do Chrome); o resto é bloqueado e a barra de endereço mostra o ícone (aviso "Pop-up blocked" no 1º). Clicar no ícone: a lista (clicar abre) e "Always allow pop-ups from <site>" (`settings.popupsAllowed`, por perfil). Teste: `tests/debug/popups-links.js`.
  - Corrigido (relato do usuário: "quando comecei a transmitir ele abriu uma aba em branco"): o Kona transformava todo pop-up em aba. Agora, como no Chrome, pedido de aba (`target=_blank`) vira aba do Kona e pop-up de verdade (`disposition: new-window`, `about:blank` ou com tamanho) vira janela pop-up ligada à página que a abriu — os controles de apresentação do Meet e os logins "Entrar com Google/Microsoft" (window.opener/postMessage) dependem disso. A janela não tem menu, o que ela abrir vira aba e ela fecha junto com a aba de origem. Teste: `tests/debug/popup-window.js`.
- [x] **N4. Links especiais** (mailto:, tel:, zoommtg:, msteams:…): conferir se abrem o programa certo.
  - Conferido: já funciona como no Chrome — o Kona pergunta "<site> wants to open an app on your computer" (permissão "Open external apps") e lembra por site; permitido, o Windows abre o programa do protocolo.
- [x] **N5. Português (e outros idiomas).** Inglês, português (Brasil) e espanhol.
  - O idioma segue o do Windows (o 1º da lista; sem tradução → inglês) e pode ser escolhido em Configurações › Geral › Language. A troca vale na hora, sem recarregar as abas; as páginas do próprio Chromium (erro, PDF, data) e o idioma enviado aos sites passam a valer na próxima abertura (`--lang`, guardado em `language.json`).
  - Como funciona: `tl('texto em inglês')` / `tln(n, singular, plural)` (`renderer/i18n.js`); dicionários em `renderer/i18n/pt-BR.js` e `es.js` (os mesmos servem ao processo principal, `i18n.js`); o HTML fixo é traduzido na abertura. `node scripts/i18n-check.js` lista o que falta traduzir (`--loose` mostra textos fora de `tl()`). 529 textos.
  - Fora por enquanto: o instalador. Os nomes de perfil já criados ficam como estão (são dados da pessoa).
  - Testado: `tests/debug/i18n.js` + smoke, barra lateral, pastas, menu de contexto, Configurações. Corrigido no caminho: o arrastar de link do N8 tinha uma função com o mesmo nome da do arrastar de favoritos (quebrava o arrasto na barra lateral).
- [x] **N6. Recuperar a sessão depois de um travamento.**
  - As abas de todas as janelas ficam guardadas o tempo todo (`session-recovery.json`; nada do modo privado). Um marcador (`session.lock`) existe enquanto o Kona está aberto; se ainda estiver lá na abertura, o Kona fechou de forma errada → barra "Kona didn’t close properly · Restore tabs" (com "Restore tabs" ligado, restaura direto). Restaurar reabre cada janela com as abas dela. `session.js` + `renderer/session-ui.js`.
  - Aba cuja página travou: aviso no lugar da página com "Reload". Página que parou de responder (~15 s sem atender o que a pessoa faz): "The page isn’t responding · Wait / Close page". Interface de uma janela que travou: recarrega sozinha, com as abas.
  - Testado: `tests/debug/crash-recovery.js` (roda duas vezes: trava e reabre) + várias janelas e smoke.

### Esperado em qualquer navegador
- [x] **N7. Fixar abas.** "Pin tab" / "Unpin tab" no menu da aba. A fixada fica no começo da barra, só com o ícone (a ativa abre o endereço, como as outras), e aparece em todas as janelas e em todos os grupos, como no Safari (não no modo privado). Link para outro site dentro dela abre numa aba nova; Ctrl+W e o botão do meio não a fecham (vai para a aba seguinte); "Close tab" no menu desafixa e fecha. Arrastar muda a ordem só entre as fixadas; não muda de janela. Guardadas por perfil (`kona:pinned:<perfil>`), com o endereço atual. Testado: `tests/debug/pinned.js`.
- [x] **N8. Atalhos de abas:** Ctrl+1…9, Ctrl+PgUp/PgDn, arrastar link para a barra de abas.
  - Feito: Ctrl+1…8 (aba N), Ctrl+9 (última), Ctrl+PgUp/PgDn (anterior/seguinte), Ctrl+Shift+PgUp/PgDn (leva a aba; fixadas só entre fixadas) — também com o foco na página. Soltar link/texto na barra: sobre uma aba abre nela (contorno azul), entre abas abre numa aba nova ali (traço azul); texto vira busca; só http(s). Atalhos novos listados em Configurações. Testado: `tests/debug/tab-shortcuts.js`.
- [x] **N9. Preencher endereços e cartões.**
  - Campos reconhecidos pelo `autocomplete` que os sites marcam para o Chrome; sem ele, pelo nome/rótulo em inglês, português e espanhol (inclui número, complemento e bairro, comuns no Brasil). Focar um campo mostra a lista; escolher preenche o formulário inteiro (inclusive listas de seleção de estado e validade).
  - Formulário enviado com dados novos → "Save address?" / "Save card?" (ou "Update…"). Nada é salvo no modo privado.
  - Cartões: número criptografado pelo Windows (DPAPI), lista só com bandeira e 4 últimos dígitos, CVV nunca salvo nem preenchido, só preenche em https e depois do Windows Hello.
  - Configurações › Addresses and cards: ligar/desligar, adicionar, editar, apagar. Importação: endereços do Chrome/Edge/Brave (cartões não: o Chrome os tranca).
  - `page-autofill.js`, `autofill.js`, `renderer/autofill-ui.js`. Testado: `tests/debug/autofill.js` (precisa do certificado de teste em `tests/fixtures/tls/`, ignorado pelo git) + importação (4 endereços lidos do Chrome do usuário) + senhas.
- [x] **N10. Traduzir páginas.** (adiado pelo usuário em 2026-11-26; feito em 2026-12-04, ver seção X)
- [x] **N11. Instalar sites como aplicativo (PWA).**
  - Site com manifest: ícone "Instalar app" na barra de endereço; qualquer site: botão direito na página › "Instalar como app…" (sem ícone que sirva, o app ganha um com a inicial). A janela de instalar mostra o ícone, o nome (editável) e "Criar também um atalho na área de trabalho" (desligado). Ao instalar, a página passa para a janela do app e a aba fecha (como no Chrome).
  - A janela do app é a interface do Kona no "modo app": uma aba só, faixa fina com voltar/avançar, ícone, título e ⋮ (Recarregar, Copiar link, Localizar, Imprimir, Zoom, Abrir no Kona, Desinstalar). Senhas, preenchimento, permissões e downloads funcionam como no navegador. Usa o perfil onde foi instalado. Fora do site do app, o endereço aparece antes do título; links em nova aba/janela e Ctrl+T vão para uma janela do navegador.
  - Windows: atalho em menu Iniciar › Kona Apps (e na área de trabalho, se marcado) com `--kona-app=<id>`, ícone .ico próprio e identidade própria na barra de tarefas (dá para fixar). Abre o app direto, mesmo com o Kona fechado; com ele aberto, só a janela do app (uma por app).
  - Já instalado: o ícone da barra vira "Abrir no app". Configurações › Apps: lista, Abrir, Desinstalar (apaga atalhos e ícones; os dados do site ficam no perfil).
  - Os ajustes de privacidade de cada perfil agora ficam também no disco (`site-prefs.json`), para o app aberto pelo atalho já nascer com eles.
  - `apps.js`, `renderer/app-mode.js`, `main.js`, `renderer/library.js`. Testado: `tests/debug/apps.js` (atalhos numa pasta de teste via `KONA_SHORTCUT_DIR`) + crash-recovery (2 aberturas).
  - Fora por enquanto: abrir tipos de arquivo pelo app, links especiais e "compartilhar com".
- [x] **N12. Barra de endereço mais esperta:** contas, buscadores por atalho, busca dentro do site.
  - Contas: calculadora própria (nada é executado como código): + − × ÷ ^ %, parênteses, "15% de 80", "200 + 10%"; vírgula decimal em pt/es. A resposta aparece no topo; Enter continua pesquisando; escolher a resposta copia.
  - "Ir para a aba": abas desta janela e das outras (a outra janela vem para a frente); janelas privadas não entram. Favoritos aparecem na lista (estrela) antes do histórico.
  - Busca dentro do site: atalho + Tab (ou espaço), ou o começo do nome do site + Tab → etiqueta "YouTube" na barra; Enter pesquisa no site; Backspace com o campo vazio ou Esc sai. Prontos: YouTube (yt), Wikipedia (w, no idioma), Google Maps (maps), Amazon (amz), Mercado Livre (ml, em pt), GitHub (gh). @abas / @favoritos / @histórico buscam só ali. Configurações › Geral › Busca em sites: editar, apagar, adicionar, restaurar o padrão. Não aprende buscadores sozinho (decisão do usuário).
  - `renderer/omnibox-smart.js` + `omnibox.js`. Testado: `tests/debug/omnibox-smart.js` + autocompletar, smoke, extensões.
  - Corrigido no caminho (bug antigo): a biblioteca de extensões "selecionava" a 1ª aba que conhecia numa janela, e uma aba carregando em segundo plano roubava a vez da atual (ex.: ao abrir com várias abas).
- [x] **N13. Pré-visualização de impressão.**
  - Ctrl+P (e "Imprimir…" no botão direito e no ⋮ dos apps) abre a tela do Kona: prévia da folha inteira à esquerda (a página vira PDF com as mesmas opções), e à direita Destino (impressoras do Windows ou "Salvar como PDF", lembra o último), Páginas (todas ou "1-3, 5", com aviso se não existirem), Cópias, Layout, Cor (prévia em cinza no preto e branco) e Mais configurações (papel, margens, escala, frente e verso, cabeçalhos e rodapés, gráficos de fundo). Contagem de páginas ou de folhas (com cópias e frente e verso).
  - Imprimir manda direto para a impressora escolhida; "Salvar como PDF" pergunta onde salvar; "Imprimir usando a janela do Windows…" abre a janela de antes (opções do driver). PDFs abertos numa aba continuam com a janela do Windows.
  - Limitação: o `window.print()` chamado pela própria página (botão "Imprimir" de um site) ainda abre a janela do Windows.
  - `print.js`, `renderer/print-ui.js`. Testado: `tests/debug/print-preview.js` (nada vai para impressora; o PDF vai para um arquivo de teste via `KONA_PDF_TARGET`) + context-menu.
- [x] **N14. Aviso de download perigoso.**
  - Tipos que podem rodar programas (.exe, .msi, .bat, .ps1, .vbs, .js, .jar, .hta, .reg, .lnk, .iso… — a família que o Chrome trata como perigosa) e qualquer arquivo vindo por http de fora da máquina: o arquivo fica numa pasta à parte (`Downloads-holding`) e a lista mostra "This type of file can harm your computer" / "Insecure download" com **Discard** (destaque) e **Keep**. Manter leva à pasta de downloads (ou pergunta onde, se o ajuste pede) com a marca de internet (Zone.Identifier); descartar apaga. Sem decisão ao fechar o Kona = descartado.
  - Sem o serviço de reputação do Google (Safe Browsing pede chave/acordo), avisa sempre para esses tipos (opção (a), escolhida pelo usuário).
  - Antivírus: o Windows já examina todo download ao salvar (o Chromium pede); se barra, a lista mostra "Blocked by Windows: virus or unwanted program detected".
  - Testado: `tests/debug/download-danger.js` + downloads. Falta testar o bloqueio do antivírus (com o arquivo de teste EICAR, que faz o Windows Defender mostrar um alerta) — só com o usuário avisado.
- [-] **N15. Barra de favoritos.** (descartado pelo usuário em 2026-11-26)
- [x] **N16. Controle de mídia global e teclas de mídia.**
  - Feito: botão ♪ na barra (só quando alguma aba, de qualquer janela, tem mídia; azul enquanto toca). Painel "Playing now": capa, título e artista (do `navigator.mediaSession` do site), tocar/pausar, faixa anterior/seguinte (quando o site oferece), clicar leva à aba (troca de janela se preciso). Abas privadas só aparecem na própria janela. `media.js` + `page-media.js` (captura os botões de mídia do site com função de cara nativa). Testado: `tests/debug/media.js` + ua/smoke.
  - Confirmado pelo usuário no Windows (2026-12-02): funciona.
- [x] **N17. Configurações por site** (JavaScript, pop-ups, cookies).
  - Clicar no cadeado (ou no ⓘ das páginas http) abre o painel do site: conexão segura ou não, JavaScript / Pop-ups / Cookies (Padrão · Permitir · Bloquear, com o padrão escrito embaixo), as permissões já respondidas (câmera, microfone…), quantos cookies o site guarda, "Apagar dados do site", "Recarregue para aplicar" (JavaScript e cookies) e o atalho para as Configurações.
  - Vale para o site inteiro (domínio, com subdomínios); câmera/microfone etc. continuam pela origem exata. Na janela privada, o que se muda vale só até ela fechar.
  - JavaScript bloqueado: regra de segurança da web (CSP `script-src 'none'`) na página e nos quadros dela; ícone na barra. O `<noscript>` não aparece (limitação).
  - Pop-ups: "Permitir" abre até sem clique; "Bloquear" barra as janelas pop-up mesmo com clique (links com target=_blank clicados continuam abrindo como aba). Os "sempre permitir pop-ups" de antes passaram para cá.
  - Cookies: "Bloquear" corta os cookies do site em todo lugar; "Permitir" libera também os de terceiros dentro dele (logins embutidos).
  - Configurações › Permissões dos sites: cartão "JavaScript, pop-ups e cookies por site" (mudar, esquecer, buscar com mais de 5).
  - `renderer/site-info.js`, `session-policy.js`, `main.js`. Testado: `tests/debug/site-settings.js` (usa o certificado de `tests/fixtures/tls/`) + popups-links e popup-window.
  - Corrigido no caminho: dicas (title) das abas que apareciam como `tl("…")` em vez do texto traduzido.

### Grande, para depois
- [x] **N20. Acessibilidade completa.**
  - Teclado: anel de foco na cor de destaque (só pelo teclado); janelas e menus fechados saem do Tab e dos leitores de tela (antes só ficavam transparentes); janelas prendem o Tab e, ao fechar, o foco volta para quem as abriu; abas pelas setas (←/→, Home/End, Enter ativa ou edita o endereço, Delete fecha).
  - Leitores de tela: abas com nome e "atual"; avisos (toast) anunciados; sugestões da barra de endereço e item do menu de contexto anunciados ao andar pelas setas; interruptores com nome e estado (ligado/desligado); listas das Configurações com nome; as Configurações mantêm o foco ao se redesenhar.
  - Contraste (WCAG AA): azul dos botões com texto branco (`--accent-fill`) e azul de texto (`--accent-text`) separados; vidro do tema escuro mais opaco (texto legível sobre página branca). Alto contraste do Windows: bordas reais, seleção na cor do sistema, interruptores visíveis.
  - Sons também pelo teclado: andar pelo Tab/setas toca o tique; toda janela (sheet) toca abrir/fechar.
  - `renderer/a11y.js`. Testado: `tests/debug/a11y.js` (auditoria axe-core sem problemas em 5 telas) + sounds, tab-sounds, context-menu, omnibox-smart, settings, sidebar, passwords. Falta: teste com NVDA/Narrador de verdade.
- [x] **N22. Avatares de perfil ilustrados.** Pedido em 2026-11-26: no lugar dos ícones genéricos (Estrela, Montanha…), ilustrações com personalidade no traço do abacaxi do logo (formas planas, degradês, brilho).
  - 10 grupos × 4 opções: abacaxis (óculos, fone, chapéu, dormindo), cachorros (border collie, vira-lata caramelo, pug, husky), gatos (laranja, preto, siamês, cinza), futebol (Brasil, branco, preto, verde), flores (girassol, tulipa, rosa, cerejeira), mulher e homem (4 tons de pele), Halloween (morcego, abóbora, fantasma, corvo), música (guitarra, microfone, teclado, bateria), games (controle, fliperama, headset, portátil). Mais a foto enviada (sem avatar genérico: a opção "Inicial" saiu).
  - Na tela do perfil: grade com os 10 grupos; escolher um abre a fileira com as 4 opções dele. Passar o mouse (ou o teclado) num avatar: o ícone pula, gira de leve e um reflexo de luz o atravessa. Avatares antigos viram o abacaxi de óculos.
  - Primeira abertura: "Crie seu perfil" (nome e avatar) aparece antes de tudo, sem cancelar; a oferta de importar vem depois. Testado: `tests/debug/first-profile.js`.
  - Desenhos: `scripts/avatars/` (Python) gera `renderer/avatars.js`; no app cada um é uma imagem isolada (`data:` SVG), pré-decodificada depois da abertura. Testado: `tests/debug/avatars.js` + suíte perfis + single-upload.

## O. Navegador principal (2026-11-27)
Objetivo combinado: não é produto comercial, é um projeto aberto no GitHub. Mas quem baixar (e o próprio usuário, que vai usá-lo como navegador principal) precisa ter uma experiência tão funcional quanto a de qualquer outro navegador. Licenças comerciais não importam; segurança e uso diário importam. Ordem combinada:

- [x] **O1. Economia de memória.** Como a do Chrome: aba parada é suspensa (a página sai da memória; o histórico de voltar/avançar fica guardado no processo principal e volta quando se clica nela).
  - Modos (Configurações › Desempenho): Moderado (2 h, ou antes se o Windows estiver quase sem memória), **Equilibrado** (padrão: 1 h, ou antes com pouca memória), Máximo (15 min). Com pouca memória (< 12% livre), suspende primeiro as paradas há mais tempo, uma por vez.
  - Nunca suspende: a aba atual, tocando som, compartilhando a tela, com câmera/microfone liberados, de site com notificações permitidas (WhatsApp, Gmail…), com formulário preenchido, ou de site em "Sempre manter estes sites ativos" (lista nas Configurações e interruptor no painel do cadeado).
  - Aba suspensa: ícone apagado com anel tracejado (barra e menu lateral); a dica diz quanto liberou ("Inativa para economizar memória · 137 MB liberados").
  - Ao abrir o Kona, só as abas recentes e vizinhas carregam em segundo plano; as outras quando se clica (como no Chrome).
  - `renderer/memory-saver.js`; processo principal: `tab:suspend-info`, `tab:stash`, `sys:memory` (main.js) e `keepAliveReason` (session-policy.js). Testado: `tests/debug/memory-saver.js` (6 abas: liberou ~260 MB; histórico volta; exceções respeitadas) + settings, sidebar, site-settings, tab-shortcuts, crash-recovery, windows.
- [x] **Ajustes de uso (2026-11-27).** Menu lateral pelo teclado: Alt+Z abre já no 1º item; ↓/↑ (Ctrl: de 3 em 3), Home/End, Enter abre (a subtela recebe o foco), Esc volta, Delete fecha a aba; a seleção cinza desliza de item em item (cursor com mola, posição pelo layout) e o destaque fixo sai enquanto se navega; o foco não se perde quando o menu se redesenha. Sons nas abas: clicar toca "seleção", Ctrl+Tab / Ctrl+1…9 / Ctrl+PgUp/PgDn tocam o tique; o tique de "passar o mouse" só sai com o mouse se mexendo (sem tique dobrado quando a interface se redesenha). Testado: `tests/debug/sidebar-keys.js` + sounds, tab-sounds, a11y.
- [x] **O2. Proteção contra golpes e malware.** Como o Safe Browsing do Chrome, com listas abertas e sem conta: URLhaus (malware; desde 10/2026 o abuse.ch exige chave, então vem pelo espelho aberto do malware-filter), OpenPhish e Phishing.Database (golpes). ~505 mil sites.
  - Conferido neste computador (nada do que se visita sai da máquina): cada entrada vira uma impressão digital de 53 bits num Float64Array ordenado (~4 MB); conferir um endereço ≈ 0,01 ms. Listas atualizadas em segundo plano a cada 6 h (com cache em disco; sem internet, usa a última cópia). Plataformas grandes (Google Docs, GitHub, Weebly…) nunca são bloqueadas por inteiro, só endereços ou subdomínios exatos.
  - Site perigoso: a navegação é cancelada antes de abrir e aparece o aviso vermelho por cima da aba ("Site enganoso à frente" / "Site perigoso à frente"), com "Voltar à segurança" e "Abrir mesmo assim (não recomendado)" (libera o site até o Kona fechar). Download de endereço de malware: nem começa, com aviso.
  - Configurações › Privacidade e segurança: liga/desliga com a data das listas e quantos sites; chave própria do Google Safe Browsing opcional (aí o Google também confere, sem segurar a página).
  - `safe-browsing.js` (processo principal, no interceptador único de navegações junto com o HTTPS primeiro, só páginas e frames), `renderer/safe-ui.js`. Testado: `tests/debug/safe-browsing.js` + download-danger, downloads, site-settings. (O teste https-fallback antigo já falhava igual antes: depende de um site real.)
- [~] **O3. Terminar o que está pela metade:** J1 (verificação do Google na 1ª busca), L4 (senhas). N16 confirmado em 2026-12-02.
  - Parado em 2026-11-27 (retomar daqui). O código dos três está feito; o que falta em cada um é verificação real, que depende do usuário:
    - J1: comparação limpa com o IP "frio": 1 busca no Chrome com perfil novo e 1 no Kona com perfil novo (não repetir buscas automáticas seguidas do mesmo IP).
    - L4: Windows Hello (mostrar/copiar/exportar senha), importar o CSV do Chrome e logins reais.
  - Roteiro de teste manual entregue em 2026-11-27; o usuário preferiu testar depois e seguir para o O4. Fica pendente do teste dele (corrigir o que aparecer).
- [x] **O4. "Relatar um problema" e licenças.** Em Settings › About Kona (a janela principal não tem menu ⋯; o único lugar é este).
  - "Report a problem…": abre numa aba a issue nova do GitHub com o modelo (o que aconteceu, passos, o que esperava) e o ambiente preenchido: versão do Kona (e "development" fora do instalador), Chromium/Electron, Windows com versão e build ("Windows 11 25H2 (build 26200.9974)", do registro), arquitetura e idioma. Nada vai sozinho; sem sites, extensões nem histórico.
  - "Open-source licenses": tela com o Kona (MIT), Chromium ("View licenses" abre o `LICENSES.chromium.html` que vem ao lado do Kona.exe), Electron, as 28 bibliotecas de produção com o texto de cada licença (clicar expande) e as listas de golpes/malware usadas pelo Safe Browsing.
  - `scripts/licenses.js` gera `assets/licenses.json` (roda no `npm run dist`; o arquivo fica no repositório). `renderer/about.js`, `app:info`/`app:licenses` em `session-policy.js`. Teste: `tests/debug/about.js`.
- [x] **N21. Reescrever o README** (abaixo).
- [x] **O6. Comparar o consumo de memória com Chrome e Edge** (feito em 2026-11-27). Mesmas páginas reais (Wikipedia, YouTube, GitHub, Reddit, BBC, Amazon, Stack Overflow, The Verge, docs do Python, NYT), perfis temporários, janela maximizada, medido depois de 40 s parado; soma da memória privada (a coluna "Memória" do Gerenciador de Tarefas) de todos os processos do navegador. Média de 2 rodadas (variaram menos de 2%):

  | | 1 aba | 10 abas | processos (10 abas) |
  |---|---|---|---|
  | Kona | 222 MB | 1636 MB | 32 |
  | Chrome | 230 MB | 1798 MB | 55 |
  | Edge | 194 MB | 1418 MB | 35 |

  - O Kona gasta 9% menos que o Chrome com 10 abas e fica empatado com 1 aba. O Edge gasta 13% menos que o Kona com 10 abas, quase tudo nas páginas: 1145 MB contra 1367 MB, com o mesmo número de processos.
  - O processo de vídeo (GPU) do Kona usa mais: 133 MB contra cerca de 95 MB no Chrome e no Edge, por causa dos efeitos da interface (desfoque, transparência). O processo principal usa menos: 86 MB contra 118 a 146 MB.
  - `tests/debug/memory-compare.js`: abre o Chrome e o Edge instalados e mede o Kona com o mesmo método. Leva uns 6 minutos.
- [~] **O5. Publicar e manter atualizado** (junta o L7). Primeira Release no GitHub com a atualização automática; script de manutenção para a rotina mensal de subir o Electron/Chromium (castLabs), rodar os testes e gerar a Release. Decidir sobre a assinatura: grátis para open-source pela SignPath Foundation (pedido e aprovação) ou explicar no README como passar pelo aviso do SmartScreen. **Feito:** v0.2.0 (2026-11-27), v0.3.0 e v0.3.1 (2026-12-02) publicadas com `npm run release`; `npm run update-electron`; a atualização automática foi conferida na prática (Kona instalado 0.3.0 → 0.3.1 sozinho; precisa ficar aberto alguns minutos, a checagem roda 15 s depois de abrir e a cada 4 h). **Falta:** decidir a assinatura.
- [x] **O7. Um perfil por janela (como o Chrome).** Pedido em 2026-11-27. Antes havia um "perfil atual" único para o Kona inteiro, e trocar de perfil pedia fechar as outras janelas.
  - Escolher outro perfil (menu de perfis ou Configurações › Perfis › Open): traz para a frente a janela dele, se houver; senão abre uma janela nova dele. Só troca na própria janela quando ela está sozinha e vazia (só a nova aba), ou ao apagar o perfil dela.
  - Cada janela guarda o seu perfil (`PROFILES.win`, vindo de `?partition=`; `data.current` é só o último usado, que decide a próxima abertura). A janela principal (guarda as abas e mostra os grupos) é uma por perfil; Ctrl+N abre no mesmo perfil.
  - Processo principal: `winPart` (janela → perfil) e `partitionFor(webContents)`; senhas, endereços/cartões (e os ajustes "oferecer salvar"), importação, extensões, downloads ("Retry") e a economia de memória usam o perfil da janela/aba que pediu. Extensão que abre aba usa uma janela do próprio perfil. Janela privada segue os ajustes do perfil de onde foi aberta.
  - Abas só mudam entre janelas do mesmo perfil (arrastar, "Mover para a janela", "Ir para a aba"). Recuperar depois de travamento: cada janela volta no seu perfil.
  - Com mais de um perfil aberto: o nome no título da janela ("Kona (Work)", aparece no Alt+Tab) e o avatar sobre o ícone na barra de tarefas.
  - DNS seguro virou ajuste geral (`kona-global.json`; o Chromium tem um DNS só): "Vale para todos os perfis".
  - Apagar um perfil com janela aberta é recusado ("Feche as janelas de … para apagá-lo").
  - Teste: `tests/debug/profile-windows.js` + windows, passwords, autofill, crash-recovery, extensions-bar, downloads, settings-smoke, first-profile, apps.
- Opcional, depois: bloqueio de anúncios e rastreadores embutido (hoje dá com uma extensão, ex.: uBlock Origin Lite).

### Por último
- [x] **N21. Reescrever o README** com tudo o que há de novo, seguindo a filosofia do navegador: **design, funcionalidade e performance**. Pedido em 2026-11-26. Atualizar capturas de tela, recursos (pastas, importação, downloads, menu de contexto, Ctrl+F/zoom, Netflix/Spotify, PDF, extensões completas, senhas, tela cheia/som, modo leitura, compartilhar a tela, pop-ups, autocompletar…) e atalhos; sem passos de desenvolvimento nem menção à ajuda de IA.
  - Feito em 2026-11-27: recursos em Design / Intelligence / tudo de um navegador / Performance e segurança, 3 capturas novas (modo leitura, painel do site, impressão; `tests/debug/readme-shots.js`), atalhos completos e "Your data" atualizado (listas de golpes, Widevine, Report a problem).

## Q. Auditoria do repositório (2026-12-01)
Achados do `ponytail-audit.md` (duas passagens), todos conferidos no código em 2026-12-01. Vem antes do P: corrigir com a estrutura atual e só depois mover arquivos.

### Q1. Dados e segurança
- [x] **Q1a. Desinstalar pode apagar arquivos alheios (audit 1).** O instalador aceita uma pasta "Kona" já existente com outros arquivos, e `RemoveElevated` apaga a pasta inteira. Aceitar só pasta nova, vazia ou uma instalação do Kona; na desinstalação, apagar só o que é do Kona.
  - O instalador, o desinstalador e o motor de atualização verificam os caminhos relativos do pacote, inclusive nas subpastas. A remoção usa a lista de arquivos do build (`installer/windows-files.txt`), recusa links no caminho e remove apenas diretórios vazios. Ao atualizar uma instalação anterior à correção, o novo motor faz a remoção seletiva.
  - Validado no Windows com três pacotes de teste isolados, incluindo uma instalação com o desinstalador anterior. Tanto `pessoal.dat` na raiz quanto `resources/pessoal.txt` bloquearam a atualização e conservaram o conteúdo. A desinstalação manual e a silenciosa também recusaram os arquivos. Sem arquivos alheios, as duas trocas de versão e a remoção final concluíram. Um arquivo em uso provocou a restauração dos arquivos já movidos. Regressão da verificação de pasta: `tests/installer-folders.ps1`.
- [x] **Q1b. Downloads vazam entre perfis (audit 2).** `broadcast` manda os avisos para todas as janelas e o renderer só filtra os privados. Mandar só para as janelas do perfil (ou da janela privada) dono do download e conferir o dono nas ações.
  - Feito: `downloads.js` guarda o perfil dono de cada download e só avisa as janelas dele (`windowsFor` em `main.js`; download privado só na janela privada que o fez). Pausar/continuar/cancelar/Manter/Descartar só valem vindos dessas janelas. Teste: `tests/debug/profile-windows.js` (4b) + downloads, download-danger.
- [x] **Q1c. Apagar perfil deixa senhas, cartões e endereços (audit 3).** `profile:forget` não apaga `passwords/<perfil>.json` nem os dados do preenchimento (nem as cópias na memória); a interface deixa chaves locais como a lista de downloads.
  - Feito: `profile:forget` agora também chama `forgetProfile` de senhas e preenchimento (arquivo e memória, com ofertas pendentes), desinstala os apps do perfil e tira os ajustes dele do `site-prefs.json`; a interface apaga todas as chaves `kona:<tipo>:<id>`. Teste: `tests/debug/profile-windows.js` (7) + apps.
- [x] **Q1d. Windows Hello "ocupado" libera (audit 9).** `verifyUser` aceita qualquer `unavailable:` (inclusive `DeviceBusy`). Liberar sem verificação só para `DeviceNotPresent` / `NotConfiguredForUser`; o resto recusa.
  - Feito em `passwords.js` (vale para senhas e cartões); a folga de 60 s só depois de `Verified`. Entra no teste manual do L4 (Windows Hello).
- [x] **Q1e. Senhas e cartões presos na memória (audit 10).** O mapa `suggestions` (senhas) e o equivalente do preenchimento guardam a oferta de salvar até o Kona fechar: limpar ao chegar outra oferta da mesma aba, ao fechar a aba e depois de um tempo.
  - Feito: `keepSuggestion` / `forgetTab` em `passwords.js` e `autofill.js` (uma lista e uma oferta por aba; somem ao fechar a aba e 10 min sem resposta); a interface responde "dismiss" à oferta anterior quando chega outra. Testes: passwords, autofill.

### Q2. Publicação e builds
- [x] **Q2a. Release pela metade (audit 5).** O motor + `latest.yml` vão ao ar antes de compilar o Kona-Setup. Gerar tudo, subir como rascunho e publicar no fim.
  - Feito: o electron-builder só gera (`--publish never`); `publishRelease` em `scripts/dist.js` confere os 4 arquivos e o `latest.yml` (versão, nome e SHA-512 do motor), cria o Release em rascunho (tag no commit atual) ou completa o rascunho existente, confere os arquivos lá e só então publica (com o texto da página, que saiu do `release.js`). Release já publicado: recusa. Testado: build completo (`latest.yml` confere) e as consultas ao GitHub; a publicação de verdade fica para a 0.3.0.
- [x] **Q2b. Cache do Electron incompleto (audit 11).** `ensure()` aceita a pasta só porque existe `electron.exe`. Extrair numa pasta temporária e renomear no fim; checagem igual no launcher e no empacotador.
  - Feito: `isComplete` (lista de arquivos essenciais, para não invalidar o cache atual, cujo electron.exe tem a assinatura EVS) usado por `ensure` e pelo `dist.js`; extração em `<pasta>.partial-<pid>` renomeada no fim. Testado: cache com só o electron.exe é baixado de novo e fica completo.
- [x] **Q2c. `--only` com nome errado passa (audit 7).** Recusar suítes desconhecidas antes de abrir o navegador.
  - Feito: `tests/suites.js` (nomes lidos dos `want('…')` do harness) usado por `scripts/test.js`, `scripts/windows.js` e o próprio harness; `--only=perfil` → "Suíte desconhecida", código 2.
- [?] **Q2d. Assinatura das atualizações (audit 4).** Depende da decisão do O5.
  - Analisado (2026-12-02): cada opção de certificado do O5 opera sem `.pfx` local (SignPath assina no CI via GitHub, Certum usa HSM em nuvem SimplySign, Azure Artifact Signing usa `dlib` e certificado OV usa token físico). Quando a opção for escolhida, ativar `win.verifyUpdateCodeSignature: true` + `signtoolOptions.publisherName` em `package.json`, assinar também `Kona-Setup` e `Kona Uninstaller`, e garantir que a assinatura VMP (`scripts/evs-sign.js`) rode depois do `signtool`.

### Q3. Ajustes
- [x] **Q3a. Importar senhas grava o cofre a cada linha (audit 6).** Uma gravação e um aviso no fim.
  - Feito: `upsert(…, { persist: false })` na importação e um `save` no fim. Teste em `tests/debug/passwords.js` (6): 2000 linhas → 1 gravação, ~50 ms.
- [x] **Q3b. Recuperação da sessão pode não salvar (audit 12).** O timer de `session.js` recomeça a cada mudança; pôr um tempo máximo entre gravações.
  - Feito: continua juntando mudanças (800 ms de calma), mas grava no máximo 3 s depois da 1ª mudança pendente (simulação: mudanças a cada 500 ms → grava a cada ~3 s; antes, nunca enquanto durassem). Teste: crash-recovery.
- [x] **Q3c. Função de nome de arquivo duplicada (audit 8).** `session-policy.js` passa a usar a `uniquePath` de `downloads.js`.
  - Feito. Testes: downloads, download-danger.

## P. Próxima versão: código organizado (2026-11-27)
- [x] **P1. Código todo em inglês.** Comentários, nomes e textos internos que estão em português passam para inglês (código, scripts, testes e mensagens dos scripts). A interface já é traduzida pelo i18n e fica como está. Os documentos do repositório (README já em inglês; ROADMAP) a decidir.
  - Feito: todos os comentários, mensagens de scripts (`test.js`, `windows.js`, `release.js`, `licenses.js`, `i18n-check.js`, `report.js`, `suites.js`), gerador de avatares (`scripts/avatars/*.py`), rótulos de relatório do `tests/harness.js` e todos os scripts em `tests/debug/` passaram para inglês.
  - Mantidos de propósito: dicionários `renderer/i18n/`, dados/atalhos multilíngues (`page-autofill.js`, `page-passwords.js`, `@abas`/`@favoritos`/`@histórico`, redirecionamento legado `kona://configuracoes`), chaves já gravadas em perfis (`Extensions-perfis`, IDs de fundos) e IDs internos de seções/suítes (`--only=…`). `README.md` e `docs/DEVELOPMENT.md` estão em inglês; `ROADMAP.md` permanece em português como diário de trabalho.
  - Conferido: sintaxe e imports dos 143 `.js` + scripts Python, regeneração idêntica de `renderer/avatars.js` (0 diff) e `i18n-check` (`801/801 translated` em pt-BR e es).
- [x] **P2. Reorganizar a arquitetura.** Hoje há ~25 arquivos `.js` soltos na raiz (main, ipc, session, passwords, autofill, extensions, downloads, print, reader, page-*.js, preload…). Separar em pastas por papel: processo principal (e, dentro dele, por recurso), scripts de página (preloads `page-*`), interface (`renderer/`), e ajustar `package.json` (main, files do build), os testes e os scripts. Planejar a estrutura com o usuário antes de mover; sem mudar comportamento; suíte completa no Windows no fim.
  - Feito: os 26 `.js` da raiz foram separados em `main/` (`main.js`, `ipc.js`, `i18n.js`, `session.js`, `updater.js` + `paths.js` centralizando os caminhos de `preload/`, `renderer/` e `assets/`), `main/security/` (`session-policy.js`, `safe-browsing.js`), `main/data/` (`passwords.js`, `autofill.js`, `importer.js`), `main/features/` (`apps.js`, `context-menu.js`, `downloads.js`, `extensions.js`, `media.js`, `print.js`, `reader.js`, `screen-share.js`) e `preload/` (`preload.js`, `page-*.js`, `extension-shims.js`, `reader-page.js`).
  - Ajustados `package.json` (`"main": "main/main.js"`, `build.files` copiando `main/**/*` e `preload/**/*`), `scripts/windows.js`, `scripts/i18n-check.js`, `docs/DEVELOPMENT.md`, `tests/harness.js` e todos os scripts em `tests/debug/`.
  - Conferido: todos os 143 arquivos `.js` (sintaxe, `require` relativos e caminhos de `paths.*`), `i18n-check` (801/801 em pt-BR e es), `licenses.js`, build completo do instalador (`npm run dist`: `Kona-Setup` + motor NSIS + integridade do `app.asar` + fuses + assinatura VMP da castLabs válida por 1324 dias) e **suíte completa nativa no Windows** (`npm run test:windows`: **279 ok · 2 alertas · 0 falhas** em 286 verificações, 0 erros de console, 0 processos travados e referências visuais entre 0,00% e 0,08%).
- [x] **P3. Botão "Photo" centralizado.** Relato (2026-11-27): em "Create your profile" › Picture, o ícone da câmera e o texto "Photo" ficam deslocados dentro do círculo; centralizar o conteúdo no botão (horizontal e vertical), como os avatares ao lado.
  - Corrigido (2026-12-01): o botão é `flex` em coluna e não centralizava o conteúdo (`align-items`/`justify-content: center`). `tests/debug/first-profile.js` mede o desvio (0 px nos dois eixos) e salva a captura ampliada.

## R. Relatos de uso da 0.3.0 (2026-11-28 a 2026-11-30)
Cinco pontos do uso real, todos feitos na `0.3.1` (R1, R2, R3, R5, R6).
- [x] **R1. Texto digitado some ao trocar de aba.** Começar a digitar na barra, ir para outra aba e voltar apagava o texto.
  - Feito: a aba guarda o rascunho (`t.draft`) quando se sai dela para outra aba e o devolve ao voltar (como o Chrome). Enter e Esc descartam; clicar na página reverte o texto; mudar de endereço também. Teste: `tests/harness.js` (sugestões).
- [x] **R2. Menu do botão direito aparece longe do mouse.** Causa provável (o relato original não pôde ser reproduzido): o menu, quando não cabia, ia para o lado oposto do cursor e travava em 8 px da borda, ficando longe do clique.
  - Feito: o menu fica no clique; se não cabe, abre do outro lado só quando cabe lá; se não cabe em nenhum, desliza o mínimo (`fitMenu` em `renderer/context-menu.js`). Mais alto que a janela: `max-height` com rolagem, volta ao topo ao reabrir e a seta rola até o item. Teste: `tests/unit/dom/sweep.js` (posicionamento). Falta confirmar à mão perto das bordas e com zoom na página.
- [x] **R3. Barra de endereço não fecha ao clicar na própria barra, fora do texto.** O clique no `.tab` tirava o foco no `mousedown`, mas o `click` focava o campo de novo.
  - Feito: se o campo já estava em edição no `mousedown`, o `click` só fecha. Teste: `tests/harness.js` (sugestões).
- [x] **R5. Ao abrir o Kona, digitar vai direto para a barra.** Antes só havia foco em Ctrl+T/botão de nova aba.
  - Feito: ao abrir com aba vazia (`kona://start`), um único foco no evento `load` (sem as retentativas do `focusAddress`), só se nada mais tiver o foco. Sem teste automático (o harness já nasce focado).
- [x] **R6. Nova aba abre as pesquisas recentes sozinha.** Deveria só selecionar a barra e sugerir ao digitar.
  - Feito: focar a barra vazia não mostra lista; as sugestões aparecem ao digitar. O teste "new tab shows the recent searches" passou a "shows no suggestions until typing".
- Conferido: suíte completa no Windows com as mudanças: 275 ok, 0 falhas funcionais novas. Duas verificações de `settings` ("changing the search engine…", "turning suggestions off…") falham de forma intermitente também na `main` original (1 de 3 rodadas), então não vêm daqui.

## T. Foco ao trocar de aba (release 0.3.1)
- [x] **T1. Ctrl+Tab (e Ctrl+Shift+Tab, Ctrl+PgUp/PgDn, Ctrl+1…9) para uma aba vazia coloca o cursor na barra.** Igual a abrir uma aba nova: a barra fica selecionada e nada é sugerido até digitar; histórico e recentes aparecem durante a digitação. Aba de página não recebe foco na barra.
  - Feito: `focusIfBlank()` em `renderer/app.js` depois de cada troca por teclado. Teste de DOM em `tests/unit/dom/sweep.js` e, no Windows, "Ctrl+Tab onto an empty tab focuses its address bar…" (`tests/harness.js`, suíte sugestões: 15 ok, 0 falhas).
  - Revisão ponytail: as tentativas de foco (30/120/300 ms) agora são ignoradas se a aba ativa mudou, para não puxar a barra de uma página ao passar rápido por abas. Teste de DOM cobre; não conferido na janela real.
  - Achado no teste manual: ao trocar para uma aba à direita com texto digitado, a lista de sugestões aparecia desalinhada (a aba ainda estava se alargando, 0,4 s, quando a lista foi posicionada). Corrigido: a lista acompanha a aba até ela assentar (`omnibox.open`). Testes no Windows: "suggestions stay aligned…" (2 casos; o da aba à direita falhava com 23 px de desvio sem a correção).
  - Fora do escopo: clicar numa aba vazia com o mouse não move o foco para a barra.
  - Conferido: unitários 200 ok (89,87% linhas, 80,85% branches, 81,71% funções); Windows, suíte completa após a revisão: 281 ok, 0 falhas, 3 avisos de 1 quadro perdido (aba nova, biblioteca, perfis).

## S. Testes unitários e correção de bugs (release 0.3.1)
Branch `release/0.3.1` (ex-`unit-tests`, com `fix/field-bugs-0.3.1` mesclada).
- [x] **S1. Testes unitários com 80% de cobertura.** `npm run test:unit` e `npm run test:coverage` (falha abaixo de 80% de linhas, branches ou funções). Suítes em `tests/unit/` para `main`, `preload` e `renderer` (cenários de DOM num Electron sem janela, cerca de 1 min).
  - Resultado: 197 testes passando; 89,86% de linhas, 80,77% de branches, 81,69% de funções.
  - Limite conhecido: as varreduras forçadas de painéis (`tests/unit/dom/sweep.js`) provam que a página não trava e nenhum erro escapa, não que cada ação faz a coisa certa. Só o `#profile-sheet` tem erros tolerados (`profiles-ui.js`).
- [x] **S2. Seis bugs achados pelos testes, corrigidos, cada um com teste.**
  - Listas `null` nos cofres de senhas e autofill (listar quebrava).
  - Cartão Elo aparecia como Visa; o Elo agora é reconhecido pelas faixas de BIN (6 primeiros dígitos), antes das outras bandeiras.
  - Cartão com mês e ano separados aceitava mês 13 e ano de 2 dígitos; tudo passa por `parseExp` (mês inválido grava 0/0).
  - `10^300` na barra respondia Infinity.
  - Download das listas do Safe Browsing: o timer sempre é limpo e cobre o corpo; limite de 5 min para linhas lentas.
  - Cache de veredito do Google era por host; agora é por página.
- [x] **S3. Revisão ponytail (nível ultra)** aplicada: limite de 5 min no download das listas, filtro de erros restrito a um painel, linhas mortas e depuração removidas dos testes, teste de DOM do rascunho da aba, mais cobertura em `context-menu`, Elo por faixa.
- Conferido no Windows (`npm run test:windows`, cópia `app-test`): suíte da barra (`--only=sugestoes`) 14 ok, 0 falhas; suíte completa 281 ok, 0 falhas, 2 avisos de desempenho (abrir uma aba com página: 1 quadro perdido; abrir 12 abas em sequência: 6 quadros perdidos).
  - A primeira execução completa teve 3 falhas na suíte `biblioteca` ("create a tab group", "going back to the ungrouped tabs…" e erro `#sb-groups [data-set]` não encontrado). A suíte isolada passou (30 ok) e uma segunda execução completa também passou: tratado como intermitente, sem causa identificada. Se voltar, olhar a interferência entre as suítes `sugestoes` e `biblioteca` (foco no campo de texto ao criar o grupo).
  - Não coberto em teste automático: o foco ao abrir uma aba vazia (R5) e o descarte do rascunho por Enter/Esc.

## U. Teclado no menu (release 0.3.2)
- [~] **U1. Foco e setas nas Configurações.** Abrir as Configurações (engrenagem do menu, clique ou Enter, ou Ctrl+,) fecha o menu e leva o foco para elas: ↑/↓ nas seções, → ou Enter entra, ↑/↓ nos controles, ← volta.
- [~] **U2. Foco e setas no menu de perfis.** Clicar (ou Enter) no perfil foca o menu; ↑/↓, Home/End; Esc volta ao botão.

## V. IA no Kona — descontinuada (2026-12-02)
- [-] **Descartada pelo usuário.** O plano (painel Alt+X com chat, IA lendo a página, um modelo grátis para leigos) foi detalhado e revisado, mas a premissa de IA **grátis, fácil e permitida para uso pessoal** não se sustenta nos termos dos provedores:
  - **Gemini API** (grátis): termos exigem 18+, uso "profissional ou comercial, não de consumidor", e só serviços pagos para usuários no EEE, Suíça e Reino Unido; revisores humanos podem ler o conteúdo do plano grátis.
  - **Groq** (grátis): "não para uso de consumidor".
  - **OpenRouter**: aceita pessoas (18+) e tem login de um clique, mas os modelos grátis visíveis são especializados e os termos falam em comprar créditos.
  - **Entrar com ChatGPT**: permitido para apps open source sem aprovação, mas só para planos pagos (Go, Plus, Pro, Business).
  - Considerado e não escolhido: painel que abre o próprio site da IA (ChatGPT, Gemini, Claude) com a conta da pessoa.
- Retomar só se surgir um caminho gratuito e permitido para consumidor (o Google insinuou novidades para dezembro de 2026). O histórico do plano está no git (`bc1fbdd`).

## W. Refatoração de arquitetura (release 0.3.3, branch `release/0.3.3`, 2026-12-02)
Revisão de arquitetura com foco em módulos "profundos" (interface pequena, muito comportamento atrás), nos arquivos que mais mudam. Sem funcionalidade nova; a 0.3.3 só sai quando a refatoração inteira estiver pronta. Cada etapa testada nos testes unitários e no Windows nativo (scripts e suítes do que ela afeta).
- [x] **W1. Profile Store** (`8a1e4f6`): `main/data/store.js` é dono da regra de partição de perfil (antes 5 cópias da regex), da leitura tolerante, da escrita atômica (.tmp + rename), do debounce com espera máxima, dos arquivos por perfil e da criptografia `safeStorage`. Senhas e autofill deixaram de ter cópias idênticas do armazenamento. `site-prefs.json`, `apps.json`, `kona-global.json`, `language.json` e `downloads-known.json` passaram a ser gravados de forma atômica (antes um travamento no meio da gravação podia corromper o arquivo). Testes: `tests/unit/store.test.js` numa pasta temporária real.
- [x] **W2. Settings Schema** (`5575555`): `renderer/settings-schema.js` guarda os padrões das configurações e quais o processo principal aplica; a UI carrega como script e o main faz `require` (como os dicionários de idioma). Antes os padrões estavam repetidos em `app.js` e `session-policy.js`. O `sanitize()` continua no main (é a validação do que a UI envia).
- [x] **W3. Barra de endereço** (`ade2bdb`): foco, digitação, Esc e Enter do campo de cada aba saíram de `app.js` (`createTabEl`) para `omnibox.js`, por eventos delegados de `#tabs` (funciona também para abas criadas antes de o script carregar).
- [x] **W4. Posição das abas** (`8cfee67`): `placeTab(t, index)` é o único lugar que muda a posição de uma aba, sempre na sua zona (fixadas primeiro). Usado ao criar, fixar, desafixar, arrastar e em Ctrl+Shift+PgUp/PgDn.
- [x] **W5. Histórico** (`9a6cd72`): `browseHistory` saiu de `omnibox.js` para `renderer/history.js`, com testes unitários próprios.
- [x] **W6. Uma regra de "site"** (`73be00b`): o `main.js` tinha um `siteOf` aproximado para manter a aba fixada no site, diferente do de `session-policy.js` (ex.: `github.io`, `vercel.app`); agora usa a regra única. Também traduziu os últimos comentários em português que sobraram da P1.
- [x] **W7. Lista de abas** (`f975c6a`): `replaceTabs(list)` troca a barra inteira (abas fixadas sincronizadas, fechar as abas de um grupo, aba adotada em janela nova). Toda escrita em `tabs` e no `mru` agora acontece em `app.js` (`makeTab`, `placeTab`, `replaceTabs`, `closeTab`, `activate`); os outros arquivos só leem.
- [-] **Não feitos, por decisão:**
  - Gerar os ~120 métodos do `preload/preload.js` a partir de uma tabela: cada canal continuaria com uma linha, alguns métodos tratam os argumentos (`!!on`), e a mudança renomearia 120+ chamadas; o preload é a lista explícita do que a UI pode pedir ao main (proteção de segurança).
  - Mover a parte de extensões do `main.js` para `main/features/extensions.js`: depende de janelas, partições e sessões do `main.js`, que viriam como ganchos; a interface cresceria sem ganho.
  - Passar os campos que cada recurso guarda na aba (`t.reader`, `t.muted`, …) por uma interface: são estado de cada recurso.
- **Resultados:** 211 testes unitários passando (cobertura ~89,9% linhas, ~80,7% ramos). No Windows: passwords, autofill, apps, i18n, crash-recovery, downloads, autocomplete, omnibox-smart, import, smoke, pinned, tab-shortcuts, windows, group-repro e as suítes `configuracoes`, `endereco`, `sugestoes`, `abas` e `biblioteca` passaram.
- [x] **W8. Falso alarme do teste:** em `tests/debug/profile-windows.js`, o download do perfil 2 chegava só à janela dele, mas o teste procurava o nome exato `work-report.txt`. O arquivo vai para a pasta Downloads real e, depois de execuções anteriores, se chamava `work-report (8).txt`. Agora o teste acha o download pelo endereço e apaga o arquivo no final; os 16 checks passam no Windows.
- [x] **W9. Teste instável:** a suíte `biblioteca`, rodada logo depois de `abas`, falhou 1 vez em 5 ao criar um grupo, porque o texto era digitado após uma espera fixa de 200 ms, antes de o campo do nome ter foco. Agora `tests/harness.js` espera o foco no campo antes de digitar. A criação do grupo passou nas 3 execuções de `abas`+`biblioteca` no Windows cujo resultado ficou registrado (houve outras 2 sem resultado salvo). Nelas sobraram só falhas de fluidez (fps) em checks de desempenho, que variam a cada execução.
- [x] **Revisão (ponytail-review) do commit `291c2c8`:** nada a corrigir. O caminho do arquivo existe desde o início do download (a pasta de destino é definida antes de ele começar). A remoção do arquivo vem depois de uma espera de 800 ms, e o download de teste tem só 2 bytes. Se o campo do grupo nunca receber o foco, a espera dura no máximo 3 s e o check registra a falha.
- [x] **W10. Publicação da 0.3.3:** bateria completa no Windows com 285 ok, 1 aviso (1 quadro atrasado ao trocar para as abas sem grupo) e 0 falhas. Depois, `release/0.3.3` junta na `main` e `npm run release` publica.

## X. Tradução de páginas (N10, próxima versão, 2026-12-04)
Pedida para o site do Kona mostrar a tradução como o do Safari. Motor escolhido pelo usuário: **Google Tradutor** (endpoint gratuito `translate.googleapis.com/translate_a/t`, o mesmo das extensões; não é a API paga). A alternativa local (Bergamot, do Firefox) foi recusada.
- [x] **X1. Na página** (`preload/translate-page.js`, mundo isolado 1998): junta os blocos de texto como HTML, com os links e negritos dentro (`<x id=n>`), além de `title`, `alt`, `placeholder`, `aria-label` e o título da aba. Pula código, campos, `translate="no"` e `.notranslate`. Na volta, reaproveita os nós originais (o link continua o mesmo elemento, com endereço e eventos) e corrige os espaços que o Google move em volta das tags. "Mostrar original" devolve os nós exatos, sem recarregar. Conteúdo novo (rolagem infinita) é traduzido enquanto a tradução estiver ligada.
- [x] **X2. No main** (`main/features/translate.js`): lotes de até 4.500 caracteres, 4 pedidos por vez, até 20 rodadas por página. Se a rede falhar, a página volta ao original e a UI avisa. Códigos de idioma validados antes de montar o pedido.
- [x] **X3. Na UI** (`renderer/translate-ui.js`): ícone na barra quando a página declara outro idioma (detecção local, pelo `lang`; nada é enviado antes do clique). Painel com origem → destino (20 idiomas, nomes por `Intl.DisplayNames`), Traduzir / Mostrar original, "Sempre traduzir <idioma>" e "Nunca traduzir <site>" (`settings.translate`), e o aviso de que o texto vai para o Google. Item no menu de contexto da página. Sons e Esc como no painel do Leitor. Textos em pt-BR e es.
- [x] **Testes:** `tests/unit/translate.test.js` (lotes, falha de rede, códigos inválidos, aviso de idioma) e um cenário de DOM (link reaproveitado, `<pre>` intacto, restauração exata). No Windows, `tests/debug/translate-check.js` com uma página fictícia em espanhol (`saltandember.kitchen/es`): **10/10 ok**.
- **Limites conhecidos:** sem `lang` na página, o ícone não aparece sozinho (dá para traduzir pelo menu de contexto, com detecção automática). O endpoint gratuito pode mudar ou limitar acessos; nesse caso, trocar pela Cloud Translation API com chave, como já é feito no Safe Browsing.

## Y. Ferramentas inteligentes no estilo do Safari (2026-12-04; Y4–Y6 na 0.5.10)

Inspiradas em apple.com/br/safari. Nenhuma precisa de IA paga. Y4–Y6 vieram da lista de discussão (D2, D10, D12) e estão no site, na seção "All eyes on your productivity".

- [x] **Y1. Texto ao vivo** (2026-12-04): "Copiar texto da imagem" e "Selecionar texto na imagem" no menu da imagem. Usa o leitor de texto em imagens do Windows 10/11 (`Windows.Media.Ocr`) por um PowerShell que fica aberto enquanto é usado (fecha após 2 min parado): local, sem internet. Captura só o pedaço da tela da imagem (amplia imagens pequenas até 3×); as palavras ficam por cima da imagem numa camada transparente e selecionável (mundo isolado 1997, shadow root fechado), que acompanha a rolagem; Esc ou clique fora fecha. `main/features/live-text.js`, `preload/live-text-page.js`. Testes: `tests/unit/live-text.test.js`; no Windows, `tests/debug/live-text-check.js` com um cartaz fictício (`noastudio.design/poster`): **7/7 ok** (1ª leitura ~0,5 s, seguintes ~0,1 s). Limites: só imagens do documento principal (não dentro de iframes) e só a parte visível na tela.
- [x] **Y2. Pesquisar imagem com o Google Lens:** já existia ("Search image with Google" no menu da imagem abre o Lens).
- [x] **Y3. Comentários e notas na página:** marcar um trecho de qualquer site com cor e escrever uma nota; as marcações voltam ao reabrir o site; lista de notas na barra lateral. Guardado no perfil, local. O difícil é reencontrar o trecho quando o site muda.
- [~] **Y4 (era D2). Respostas na barra de endereço.** (0.5.10: clima, voos e resumo da Wikipedia feitos; ver abaixo. 0.5.11: o resumo da Wikipedia virou uma linha com foto dentro da lista, na seção "Kona Suggestions" (com clima e voo), e as seções ganharam separadores; foto da Wikipedia corrigida (agora vem de thumb.wikimedia.org); "weather"/"clima" sem lugar usa a cidade do fuso do Windows; mais companhias aéreas (HA); Ctrl+W com a lista aberta fecha a lista; tudo conferido contra os serviços reais em tests/debug/real-services.js. Faltam definição, moeda/unidade e fuso) Painel ao lado/abaixo das sugestões com informação sobre o que está digitado ou selecionado. Ideias:
  - Resumo da **Wikipedia** (a API pública de resumo não pede chave): título, foto e 2–3 linhas do verbete da sugestão selecionada.
  - Cartões rápidos: definição de palavra, conversão de moeda e unidade, fuso horário (a calculadora já existe).
  - Do vídeo do Safari (2026-12-05): clima, rastreio de voos e prévia da Wikipedia aparecendo enquanto se digita.
  - **IA:** a seção **V** foi descontinuada em 2026-12-02; reabrir é decisão sua (modelo local ou chave própria).
  - **Privacidade:** tudo isso manda o texto digitado para fora do computador. Só pedir quando a sugestão ficar selecionada por um instante, e ter um interruptor em Configurações, como as sugestões de busca.
- [x] **Y5 (era D10/Z7). Ocultar itens que distraem:** é o **Z7**; o vídeo mostra que também some com avisos de login e paywalls e que continua oculto ao recarregar. Feito: "Hide distracting items…" no menu da página e da aba; clicar some com o item (efeito de dissolver), Ctrl+Z ou Undo traz de volta, Esc ou Done termina; a lista fica por site (estilo do usuário aplicado antes de pintar) e "Show hidden items (n)" desfaz tudo. Em janela privada não guarda nada.
- [x] **Y6 (era D12). Aviso de queda de preço:** acompanhar um produto numa loja e avisar quando o preço baixar. Pede checar a página de tempos em tempos em segundo plano; decidir como ler o preço (dados estruturados da página) e com que frequência. Feito: preço lido do JSON-LD Product/offers ou das metas `product:price`/`itemprop=price` (nunca do texto visível); etiqueta na barra de endereço, "Notify me when the price drops"; a janela principal confere cada produto no máximo a cada 6 h pela sessão do perfil (nunca em janela privada); queda → notificação do Windows e aviso; lista e interruptor em Configurações › Geral.
- **Fora:** identificar plantas, animais e lugares como a Pesquisa Visual do Safari (não há equivalente local e gratuito no Windows); o Y2 cobre o caso pelo Google.

## Z. Versão 0.5.0 “Transparent Pineapple” (2026-12-04)

Junta a tradução (**X**), o texto ao vivo e os destaques (**Y1–Y3**), os painéis de vidro mais finos e o site do Kona.

- [x] **Z1. Desfazer um destaque.** `Ctrl+Z` logo depois de destacar tira o destaque recém-feito (vários seguidos, um por vez). Só vale até a pessoa digitar algo na página ou navegar: depois disso a tecla volta a ser o desfazer da própria página. Em campos de texto do Kona, continua desfazendo o texto.
- [x] **Z2. Remover pelo trecho selecionado.** Ao selecionar um trecho que já tem destaque, a barrinha flutuante ganha o botão da lixeira ("Remove highlight"). O menu do botão direito sobre um destaque já tinha "Remove highlight".
- [x] **Z3. Site: “Every frame” abre com a lava.**
- [x] **Z4. Travada na 1ª abertura da visão geral** (perfil novo, ~85 ms): na nova aba os controles da barra são de vidro e, ao abrir a visão geral, a barra vira sólida de uma vez; esse estado não era aquecido na partida. Agora o aquecimento (`warmUp`) passa por ele.
- [x] **Z5. Contraste nas janelas de diálogo do tema claro:** `--panel-sheet` mais denso (0,8), porque o texto cinza não chegava a 4,5:1 sobre o vidro fino.
- [x] **Z6. Testes ajustados ao visual novo:** o teste do tom da barra olha os controles de vidro (não há mais barra própria na nova aba); referências visuais do tema claro refeitas (linha "Highlights" na barra lateral e vidro mais fino).
- [x] **Z0. Bateria completa no Windows (2026-12-04):** **283 ok · 3 avisos · 0 falhas**. Os avisos são 1 quadro atrasado cada (33 ms, custo na GPU): abrir aba com página, rolar a nova aba e criar perfil; mudam de uma execução para outra. Destaques ponta a ponta (`tests/debug/notes-check.js`): 16/16.
- **Bateria anterior (13 falhas) × agora:** 1ª abertura da visão geral → corrigida (Z4); tom da barra → teste desatualizado (Z6); contraste em duas telas do tema claro → corrigido (Z5); cliques na barra de endereço (4 pontos, na nova aba) → não se repetiram em nenhuma das execuções seguintes (suíte sozinha e duas baterias completas). Só 6 das 13 linhas ficaram registradas na sessão anterior; as demais foram resumidas como "cliques na barra de endereço e duas telas".

### Comparação com o Safari e outros produtos da Apple (ideias, não iniciadas — plano a combinar)

Já existe no Kona: perfis, grupos de abas, abas fixadas, visão geral, Leitor com "Ouvir a página", tradução, texto ao vivo, destaques, PiP, silenciar aba, sites como apps, configurações por site, busca rápida em sites.

Falta, em ordem de quanto ajuda no dia a dia:
- [x] **Z7. Ocultar itens que distraem** (Safari 18): clicar num banner, aviso de cookies ou vídeo fixo e ele some; lembrado por site. Feito na 0.5.10 como **Y5**.
- [ ] **Z8. Gestos do touchpad:** dois dedos para os lados = voltar/avançar, com a página deslizando; pinça para abrir a visão geral.
- [ ] **Z9. Compartilhar:** botão que abre a janela "Compartilhar" do Windows (link, e-mail, dispositivos próximos) e "Copiar link do destaque" (o link abre a página já no trecho).
- [ ] **Z10. Links sem rastreio:** tirar `utm_*`, `fbclid`, `gclid` ao copiar um link e na navegação privada.
- [ ] **Z11. Navegação privada trancada:** pedir o Windows Hello para voltar às abas privadas depois de bloquear o computador.
- [ ] **Z12. Fechar abas sozinho:** opção de fechar abas não abertas há um dia, uma semana ou um mês.
- [ ] **Z13. Lista de leitura offline:** guardar a página para ler sem internet.
- [ ] **Z14. Leitor automático por site:** "Sempre usar o Leitor neste site".
- [ ] **Z15. Relatório de privacidade:** quantos rastreadores foram bloqueados por site (precisa de um bloqueador de rastreadores, que o Kona ainda não tem).
- **Fora:** iCloud (abas e senhas entre aparelhos), Handoff, Apple Pay, Ocultar IP e resumos por IA (seção V descontinuada).

### Para discutir (pedido em 2026-12-04, depois do commit `23bbeda` da branch `toolbar-site-color`) — nada iniciado
- [ ] **D1. Ícones de perfil maiores.** O pedido foi "parte do ícone, perfil maiores (talvez)": confirmar se é o avatar do perfil (rodapé da barra lateral, menu de perfis, folha "Create your profile") e onde ele deve crescer.
- **D2 → Y4** (ferramentas inteligentes).
- [~] **D3. Vidro escuro sobre páginas claras.** (0.5.5: desfoque de 40 para 16px e escurecimento compensado, 5,3:1 sobre branco; falta conferir o card "Personal" do site) Sobre uma página clara e lisa (card "Personal" do site), o vidro escuro vira cinza uniforme: o desfoque (40px) e o escurecimento (`brightness(.5)`) apagam o que está atrás. Testar menos desfoque ou escurecer menos, sem perder 4,5:1 no texto.
- [~] **D4. Uma barra superior própria, minimalista, mas que não pareça o Safari.** (0.5.5: ícones soltos, abacaxi colorido que balança e reluz, acento dourado; o resto ainda para conversar) Ideias para conversar:
  - **Ilha flutuante:** a página vai até o topo da janela e a barra vira uma cápsula de vidro centralizada sobre ela, com as abas como ícones que se abrem ao passar o mouse.
  - **Some ao rolar:** a barra se recolhe ao descer a página e volta ao subir ou ao levar o mouse ao topo (mais espaço, e a cor do site disfarça a troca).
  - **Identidade do abacaxi:** o botão da barra lateral vira o abacaxi do logo, e o acento dourado do ícone entra no lugar do azul do sistema (foco, seleção, aba ativa).
  - **Abas como pílulas de cor:** cada aba ganha a cor do próprio site (a mesma da barra), e a ativa se destaca pela cor, não pela caixa.
  - **Abas verticais** como modo opcional, dentro da barra lateral que já existe.

### Escolhidos em 2026-12-05 do vídeo "Safari has quietly won the browser wars" — feitos na 0.5.10
- [x] **D5. Pular entre as seções das sugestões pelo teclado:** Ctrl+↑/↓ salta de um grupo para outro (abas abertas, favoritos, histórico, buscas). Feito: Ctrl+↓ vai ao início da próxima seção (do fim volta ao topo), Ctrl+↑ ao início da atual ou da anterior.
- [x] **D6. Lupa da barra de endereço:** clicar nela mostra as buscas recentes e troca o buscador só para aquela busca. Feito: até 5 buscas recentes (nenhuma em janela privada) e os outros buscadores com "Only for this search"; o texto digitado fica no chip do buscador escolhido.
- [x] **D7. Arrastar a barra de endereço:** soltar o endereço em outro app (e-mail, chat, área de trabalho) para compartilhar o link. Feito: o cadeado arrasta o link (uri-list, texto e HTML com o título), com etiqueta do site; páginas internas não arrastam. Soltar na barra de abas abre o link em nova aba.
- [x] **D8. Segurar o "+":** abre a lista das abas fechadas há pouco (a mesma do Ctrl+Shift+T, até 25). Feito: segurar 0,45 s abre "Recently closed" (mais nova primeiro); soltar em cima de uma a reabre, como no macOS. Clique simples continua abrindo aba; botão direito também abre a lista.
- [x] **D9. Selecionar várias abas** com Ctrl+clique (e Shift+clique para um intervalo) para mover, arrastar ou fechar juntas. Feito: arrastar leva o grupo (para outra janela ou nova janela, na ordem), Ctrl+W fecha o grupo, Esc desmarca, menu do grupo (mover para nova janela/outra janela, favoritos, fechar).
- **D10 → Y5** (ferramentas inteligentes).
- [x] **D11. PiP que gruda nas bordas:** ao arrastar, a janela do vídeo encaixa nos cantos e bordas da tela; com uma tecla segurada (Ctrl?), fica onde for solta. Feito (só Windows): enquanto há vídeo em PiP, um ajudante PowerShell acompanha a janela; ao soltar, ela desliza para o lado mais perto (e para o topo/base quando perto deles), com Ctrl fica onde caiu. O ajudante fecha com o último PiP.
- **D12 → Y6** (ferramentas inteligentes).
- [x] **D13. Transição ao acoplar uma aba numa janela:** hoje a aba aparece de uma vez na outra janela. Pensar numa animação (a aba entra na barra no ponto em que foi solta, as vizinhas abrem espaço) e, ao arrastar por cima da outra janela, mostrar onde ela vai entrar. Feito: enquanto a aba está fora, a janela debaixo do cursor abre um vão no ponto de entrada e mostra a etiqueta da aba (com o número quando é um grupo); ao soltar, a aba entra com animação (respeita "reduzir movimento").

---

## Resumo do que falta (2026-12-02 · `main`, versão 0.3.1 publicada)

Todo o código planejado está concluído e publicado: a `0.3.0` (**Q1**, **Q2a–Q2c**, **Q3**, **P1**, **P2**, **P3**) e a `0.3.1` (**R**, **S**, **T**: correções da barra de endereço, foco ao trocar de aba, menu de contexto, 6 bugs achados pelos testes e 200 testes unitários com 80% de cobertura). Validado na suíte nativa do Windows (**281 ok · 3 avisos de desempenho · 0 falhas**). O que resta depende de decisão ou teste manual do usuário:

**0.3.2:** correções de teclado (**U1**, **U2**). A IA (seção V) foi descontinuada.

**0.3.3 (publicada):** refatoração de arquitetura (**W1–W10**), concluída.

- **Decisão de assinatura (`O5` / `Q2d`):** escolher entre SignPath Foundation (grátis open-source), Certum, Azure Artifact Signing, certificado OV ou manter sem assinatura por enquanto (aviso do SmartScreen documentado no README).
- **Verificações manuais (`O3`):**
  - **J1:** 1 busca no Chrome (perfil novo) vs. 1 busca no Kona (perfil novo) com IP "frio".
  - **L4:** Windows Hello (mostrar/copiar/exportar senha), importação de CSV do Chrome e logins reais.
- **Testes manuais pontuais em itens já prontos:**
  - **L1:** reprodução com Widevine na Netflix/Spotify.
  - **N2:** arrastar abas com o mouse entre janelas/telas. (0.5.10: inserir em outra janela corrigido e testado com mouse real no Windows; falta só com duas telas de escalas diferentes)
  - **N14:** bloqueio do Windows Defender com arquivo de teste EICAR.
  - **N20:** navegação real com leitor de tela (NVDA / Narrador).
- **0.5.0 “Transparent Pineapple”:** tradução (**X**), texto ao vivo e destaques (**Y**), vidro mais fino, site no GitHub Pages e os ajustes da seção **Z**. Ideias para depois: **Z7–Z15** (comparação com o Safari).
- **Sem foco automático testado:** o foco ao abrir o Kona com aba vazia (**R5**) não tem teste automático (o harness já nasce focado); confirmado à mão em 2026-12-02.
- **Feito na 0.5.5:** botão "Check for updates" em Configurações › Sobre, com o estado da atualização e os erros do atualizador em `updater.log` (pasta do perfil).
- **Feito na 0.5.7:** Alt+C abre e fecha o painel de personalização, só na nova aba.
- **Feito na 0.5.8:** fundo "From the Curation" na nova aba: fotos escolhidas a dedo (57 na estreia) que trocam a cada 10 min com um efeito de foco, servidas pelo site (`site/wallpapers/curation.json`), então novas fotos não pedem build. Processo em `docs/WALLPAPERS.md`.
- **Feito na 0.5.9:** curadoria com 71 fotos em ordem aleatória (nova ordem a cada volta, diferente em cada instalação); crédito da foto só em texto e roda para a próxima foto; favoritos da nova aba reordenáveis ao arrastar; setas, Enter e Esc no painel do Alt+C; trocar de aba sai da tela cheia do vídeo.
- **0.5.10 (em andamento, branch `release/0.5.10`):** painel "Aa" do Leitor com efeito ao passar o mouse nas fontes (fundo e leve deslocamento) e nos fundos (cresce com anel); "New window" no menu do ícone da barra de tarefas (`--new-window`); arrastar aba para a barra de outra janela usa a posição real do cursor (N2: o usuário só conseguia desacoplar, não inserir). Ideias do Safari feitas: ferramentas inteligentes **Y4–Y6** (respostas na barra, ocultar itens, queda de preço) e interação **D5–D9, D11, D13**. Site: três cartões novos em "All eyes on your productivity" (aguarda aprovação para commit).
  - **Testes (2026-12-05):** unitários 247/247 (13 novos do processo principal, 9 cenários novos de interface); real no Windows `tests/debug/safari.js` 32/32 três vezes seguidas, com mouse e teclado do sistema (respostas e cartão, Ctrl+setas, lupa e busca única no Bing, segurar +, Ctrl+clique e arrastar o grupo para outra janela com o vão e a chegada, ocultar/desfazer/recarregar, etiqueta de preço e queda, PiP encaixando e Ctrl livre); suíte completa do Windows **281 ok · 5 avisos · 0 falhas** (avisos: 3 quedas de 1 quadro já conhecidas e 2 referências das sugestões, atualizadas por causa da lupa); `windows.js` (N2), atalhos de aba, cliques na barra e menus de contexto sem regressão.
  - **Bugs achados nos testes e corrigidos:** Ctrl+clique no centro de uma aba (o campo de endereço) não selecionava; o cartão da Wikipedia aparecia no canto da janela quando não cabia ao lado da lista; "Hide distracting items…" sem separador no menu da aba.
  - **Para testar à mão:** arrastar o cadeado para outro app (o arrasto do sistema com mouse simulado trava às vezes; o teste existe com `KONA_DND=1`), notificação do Windows ao clicar, PiP em tela com escala ≠ 100%.
