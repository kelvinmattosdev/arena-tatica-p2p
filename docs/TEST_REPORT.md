# Relatório de testes

Ambiente de desenvolvimento e QA com Windows, Node.js 26.13.1, npm 11.20.0, Chromium 159.0.8154.6 e Firefox 159 do Playwright 1.65.1. Máquina com Intel Xeon E5-2680 v4 e AMD Radeon RX 580 2048SP. Os testes de interface usaram renderização por software ou pela GPU. O ensaio de desempenho confirmou ANGLE Direct3D 11 sobre a GPU AMD. O teste mobile emulado aplicou eventos reais de múltiplos ponteiros do navegador.

| Requisito | Implementação | Verificação e evidência | Situação |
|---|---|---|---|
| Instalação e lançamento | Workspaces npm, script de processos, Vite e lobby compilável | `npm ci` em instalação isolada com lockfile. Lint, typecheck e builds aprovados. Smoke de `npm start` por HTML e WebSocket através do proxy de produção. | Aprovado |
| Movimento e regras | `packages/game-core` | Vitest. Velocidades e diagonais, mira, salto, teto, escadas, dash, perímetro, fases e replay determinístico. | Aprovado |
| Combate e armadura | Core, HUD e transporte | Vitest para regiões, capacidade de armadura, cadência, alcance, obstrução, recarga, morte e respawn. A sincronização pelo navegador está na linha de estabilidade. | Aprovado no núcleo |
| Lobby e robustez | `apps/lobby`, `packages/protocol` | Integração WebSocket real, concorrência de vagas, expiração, autorização entre salas, formato de sinalização e credenciais TURN temporárias. | Aprovado |
| Menu, salas e tamanhos | `apps/web-p2p` | Chromium com 1366×768, 1920×1080, 844×390, 390×844 e 1024×768. [Relatório final de interface](../artifacts/qa-browser-final/playwright.json). | Aprovado |
| Controle desktop | `Controls`, pausa e HUD | Chromium com Pointer Lock, troca de arma, Esc, Tab, Espaço no botão Menu e cópia de convite. A cor selecionada aparece no estado da partida. O ganho mestre Web Audio foi medido em 1 → 0 → 1 → 0, com persistência após voltar e entrar novamente. [Evidência](../artifacts/qa-desktop/playwright.json). | Aprovado |
| Toque e orientação | Joystick direcional, câmera e disparo arrastável | Chromium emulado com medições em paisagem normal e compacta. Joystick, giro, mira e disparo simultâneos, cancelamento de toques e retorno do botão Atirar à posição inicial. O host recebeu os comandos via WebRTC. [HUD móvel](../artifacts/hud-arena-mobile.png) · [Relatório móvel](../artifacts/qa-hud-freefire/playwright.json). | Aprovado na emulação |
| Arsenal e corrida automática | HUD, troca de arma, recarga e dash | Toque troca armas e recarrega pela arma equipada. A partida WebRTC confirmou avanço automático, bloqueio de outro dash durante o deslize e novas tentativas ao fim do movimento e após pousar. [Relatório móvel](../artifacts/qa-hud-freefire/playwright.json). | Aprovado na emulação |
| Sensibilidade da câmera | Controle no menu de pausa | O teste mediu rotações diferentes para o mesmo arrasto a 25% e 250% e confirmou a persistência após reabrir a página. [Relatório móvel](../artifacts/qa-hud-freefire/playwright.json). | Aprovado na emulação |
| Mira, disparo e cancelamento de corrida | Controles de toque e estado autorizado | A mira some com a faca. Toques e arrastos de Atirar com a AK47 em mira gastam munição confirmada pelo host. Mover e soltar o joystick deixa a corrida automática desligada. [Regressões de toque](../artifacts/qa-toque-regressao-final/playwright.json). | Aprovado na emulação |
| Troca de arma com mira e movimento | Teclado, arsenal por toque e estado autorizado | Troca no PC com W e botão direito pressionados. Troca no celular com um dedo no joystick e outro no arsenal. A mira fechou e o movimento continuou. [Interface](../artifacts/qa-interface-armas/playwright.json). | Aprovado |
| Assistência de mira móvel | Correção angular para o peito, linha de visão e altura manual | Em WebRTC, a mira sem zoom alinhou no tronco e acompanhou o alvo em movimento. Um arrasto de 11 px para cima alinhou na cabeça e preservou essa linha por pelo menos 12 ticks. A mira por mouse preservou o ângulo escolhido. [Regressão móvel](../artifacts/qa-mira-peito/playwright.json). | Aprovado na emulação |
| Recuo, calor e dispersão | Disparos autorizados e efeitos no cliente | O convidado disparou 17 tiros em uma rajada WebRTC. O primeiro saiu alinhado, a rajada se espalhou e o recuo respeitou o limite de 0,15 rad. A mira abriu de 19 para 49 px e voltou a 19 px após soltar o gatilho. [Regressão de rajada](../artifacts/qa-rajadas-interface/playwright.json). | Aprovado na emulação |
| Recarga automática | Regra do anfitrião e HUD | Um convidado WebRTC esvaziou a AK47 e a Desert Eagle. O HUD exibiu a recarga e os carregadores voltaram ao total sem uma ação de recarga. [Interface](../artifacts/qa-recarga-automatica/playwright.json). | Aprovado na emulação |
| Dano flutuante e acerto crítico | Eventos autorizados, projeção e HUD | O HUD do convidado exibiu 14 de dano no tronco e 120 na cabeça. O teste confirmou valor, cor, contorno escuro, pulso na mira e remoção do efeito. A referência inicial de altura incidia sobre o braço e foi ajustada para o tronco no teste. [Validação final](../artifacts/qa-combate-final/playwright.json). | Aprovado |
| Eliminações e coroa | Eventos autorizados, avisos e renderização | WebRTC confirmou o nome do alvo, o destaque de headshot e a progressão de Kill para Double Kill. O adversário recebeu o líder e desenhou a coroa com teste de profundidade desativado. O Vitest confirmou a sequência até seis e o reinício após o intervalo. [Regressões](../artifacts/qa-eliminacoes/playwright.json). | Aprovado |
| Movimento do convidado com estados irregulares | Previsão e correção visual | Partida WebRTC com atrasos de 35 e 170 ms nos snapshots. Caminhada, corrida e salto somaram 160 quadros sem recuo da posição da câmera no trajeto medido. [Regressão de movimento](../artifacts/qa-predicao-convidado/playwright.json). | Aprovado na emulação |
| Movimento desktop entre duas abas | Posição visual da câmera | Na caminhada com anfitrião e convidado no mesmo Chromium, a amostra passou de 22 quadros quase parados em 43 para zero em 43. [Antes](../artifacts/qa-duas-abas-antes/playwright.json) · [Depois](../artifacts/qa-duas-abas/playwright.json). | Aprovado |
| Relógio com temporizadores atrasados | Worker de relógio e recuperação de passos | Com o temporizador de janela limitado a uma chamada por segundo, passaram 4,20 s de partida em 4,225 s reais. Com worker desativado e sem despertar por inputs, passaram 4,00 s de partida em 4,218 s reais. Ambos os testes usaram WebRTC real. [Regressão de relógio](../artifacts/qa-clock-worker/playwright.json). | Aprovado |
| Tela cheia móvel e app da tela inicial | API do navegador e manifesto do app | Entrada e saída por toque no menu e na partida. A entrada também funcionou no endereço HTTP da rede local. O Chromium validou a instalação em localhost e o teste abriu uma partida no modo app simulado. [Relatório móvel](../artifacts/qa-controles-mobile/playwright.json). | Aprovado na emulação |
| Proteção contra fechamento da aba | Keyboard Lock e confirmação nativa | Chromium aceitou a captura de `KeyW` em tela cheia e o jogador continuou se movendo com Ctrl + W. Um pedido de fechamento da aba mostrou a confirmação durante a partida. A aba fechou após sair pelo menu. [Relatório de interface](../artifacts/qa-protecao-aba/playwright.json). | Aprovado |
| Estabelecimento WebRTC | Canais `control` e `state` | Duas sessões reais, rota direta e troca no canal de estado após fechar WebSocket do convidado. [Relatório](../artifacts/qa-transport/). | Aprovado |
| Compatibilidade Firefox | Menu, listagem e camada WebRTC | Firefox 159 em 1366×768 e 390×844, com teste de transporte direto pelos dois canais. [Relatório](../artifacts/qa-firefox/playwright.json). | Aprovado no smoke |
| Isolamento do P2P | Workspace da Arena e dependências locais | O lobby não importa o core. O processo publicado pelo launcher hospeda apenas lobby e interface, com simulação no host. | Aprovado por inspeção e smoke |
| Quatro participantes e estabilidade | Sessão browser e core | 180,730 s com quatro participantes, 5.422 ticks, movimento e acerto sincronizados. Fechamento do processo de convidado manteve três jogadores por 922 ticks. Cinco ciclos de reposição liberaram a vaga. [Medições](../artifacts/continuidade-webRTC.json). | Aprovado |
| Sinalização separada | Lobby e canais WebRTC | Lobby interrompido por 31,122 s. Gameplay continuou com 934 ticks e movimento. Auditoria WebSocket registrou somente mensagens de lobby, presença e sinalização. [Medições](../artifacts/sem-sinalizador.json). | Aprovado |
| Queda do host | Sessão browser | Fechamento de página e encerramento abrupto de processo independente no Chromium. Na queda abrupta, convidado encerrou em 4,373 s. [Relatório final](../artifacts/qa-complete/playwright.json). | Aprovado |
| Saída voluntária | Sessão, Pointer Lock e menu | Host liberou o mouse com Esc e usou Sair. Dois convidados receberam o encerramento em 108 ms. [Relatório final](../artifacts/qa-complete/playwright.json). | Aprovado |
| Rede degradada | Canais WebRTC e entradas deduplicadas | Perturbação na camada de aplicação com semente fixa, atraso de 150 ± 30 ms por sentido e descarte de 2% no canal de estado. Foram descartadas 5 mensagens no host e 7 no convidado. Pico de fila 7/9. Um ataque duplicado no teste produziu um acerto autorizado. [Relatório final](../artifacts/qa-complete/playwright.json). | Aprovado no caso degradado |
| Celular físico, NAT e relay | ICE configurável, modo baixo e procedimentos | Roteiro em [SEMINAR.md](SEMINAR.md). Sem evidência em redes distintas, coturn real ou aparelho físico. | Não verificado |
| Docker Compose | Anexo opcional | Docker indisponível no ambiente de execução. | Não verificado |
| Proteção da configuração local | Bloqueio no Vite | Smoke retorna HTTP 403 para `turnserver.conf` e confirma HTML e handshake normal de sinalização pelo proxy. | Aprovado |

## Repetir

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

O teste de estabilidade dura mais de três minutos por incluir continuidade e reconexões. Execute suites gráficas separadas em sequência para evitar contenção de renderização por software. As portas da suíte são independentes da demo local e podem ser configuradas por `ARENA_TEST_WEB_PORT` e `ARENA_TEST_LOBBY_PORT`.

Para repetir o perfil Chromium nativo usado no Windows, defina a variável na sessão do PowerShell e execute a suíte.

```powershell
$env:ARENA_TEST_GPU = 'native'
npm run test:e2e
```

Para repetir o smoke Firefox, instale o navegador pelo Playwright e filtre os casos de transporte e dos dois tamanhos usados na medição.

```powershell
npx playwright install firefox
$env:ARENA_TEST_BROWSER = 'firefox'
npm run test:e2e -- tests/e2e/ui.spec.ts tests/e2e/transport.spec.ts --grep '1366|390 × 844|duas sessões'
```

## Revisão com subagentes

Usei subagentes para núcleo, rede e 3D. No QA, eles navegaram pelo menu, criaram salas, jogaram com mouse e teclado e exercitaram três contatos simultâneos no HUD móvel. A revisão encontrou captura inadequada de Espaço no botão Menu, sobreposição parcial no HUD móvel e idade de snapshot ocasionalmente negativa. Essas três ocorrências foram corrigidas. A suíte desktop verifica a regressão de foco. A inspeção gráfica está em [VISUAL_QA.md](VISUAL_QA.md).

Após a correção dos controles e da sincronização, o Vitest aprovou 32 casos. Os 26 casos distintos de Chromium foram aprovados em execuções separadas. A rodada de multiplayer passou em nove casos, incluindo estabilidade com quatro jogadores, e teve duas interrupções do navegador. O cenário de relógio sem Worker perdeu o contexto durante a contagem inicial e o teste de atalhos excedeu o tempo de abertura da página. Cada um passou duas vezes na reexecução isolada com o mesmo código. [Interface](../artifacts/qa-interface-regressao/playwright.json) · [Multiplayer e transporte](../artifacts/qa-sync-rede/playwright.json) · [Relógio](../artifacts/qa-clock-repeat/playwright.json) · [Atalhos](../artifacts/qa-teclado-regressao/playwright.json).

A atualização de mira, arsenal e dano passou em 36 casos do Vitest e 30 cenários distintos do Chromium em execuções separadas. Após o ajuste final da assistência, os cinco cenários focados passaram. [Interface](../artifacts/qa-interface-armas/playwright.json) · [Rede](../artifacts/qa-combate-rede/playwright.json) · [Cenários focados](../artifacts/qa-combate-final/playwright.json).

A atualização de assistência ao peito, recuo e calor passou em 40 casos do Vitest e 31 cenários no Chromium, incluindo 18 de interface, 12 de rede e um de mira móvel. [Interface](../artifacts/qa-rajadas-interface/playwright.json) · [Rede](../artifacts/qa-rajadas-rede/playwright.json) · [Assistência](../artifacts/qa-mira-peito/playwright.json).

## Medição no desktop

Amostra contínua de 60 s no host, Chromium headless, 640 × 360, qualidade Baixa, quatro jogadores, AMD Radeon RX 580 com ANGLE Direct3D 11.

| Métrica | Resultado |
|---|---:|
| Quadros | 3.596 |
| FPS médio | 59,94 |
| Intervalo entre quadros p50 / p95 | 16,7 / 16,8 ms |
| Frequência e custo do tick | 30,0 Hz · 0,057 ms/tick |
| Tráfego de aplicação no host | 128.510 B/s |
| Chamadas de desenho e triângulos na leitura | 56 · 23.468 |

[Dados da amostra](../artifacts/desempenho-quatro-jogadores.json)

Em uma execução inicial, a contenção de SwiftShader afetou o estabelecimento e a duração das conexões. O ensaio por GPU isolou a carga. Em uma rodada anterior, a verificação final de saída encontrou o painel de rede sobre uma ação em janela compacta. A altura e a largura do painel foram limitadas. O teste focado reproduziu a interação com Pointer Lock, Esc e dois convidados e passou.

## Preparação para GitHub e VPS

Uma cópia gerada a partir dos arquivos que entrariam no Git passou em `npm ci`, `npm ls --depth=0`, `npm run lint`, `npm run typecheck`, `npm test` (43 casos) e `npm run build` com Node.js 24.22.3. O `npm audit` retornou zero vulnerabilidades conhecidas. A checagem do índice confirmou a exclusão de dependências instaladas, builds, relatórios, arquivos de ambiente e chaves.

O build também passou com somente os arquivos copiados na etapa de compilação do Dockerfile. Em uma pasta com os três componentes da imagem de execução (lobby compilado, interface compilada e `ws`), o Node serviu a página, os assets, o manifesto e `/health` na mesma origem. O teste confirmou HTTP 404 para arquivos fora das rotas públicas e recusou o upgrade de `/ws` com origem divergente da configurada. Dois navegadores Chromium conectados por WebRTC sincronizaram salto, dano e headshot. O teste que injeta regras de eliminação em módulos do Vite passou em desenvolvimento.

O cenário de estabilidade no build de produção passou com quatro jogadores WebRTC por 180 segundos. Verificou combate, movimento, queda de um convidado, continuidade da partida, cinco entradas e a saída do anfitrião. O WebSocket transportou somente os tipos de mensagem do lobby e da sinalização.

O Docker CLI 29.10.1 aceitou a stack com as opções padrão e personalizadas. Rejeitou a configuração sem imagem obrigatória. O actionlint aprovou o workflow. O Docker Engine Linux e a VPS ficam para a validação da imagem, do HTTPS público e da partida entre redes. A CI inclui a construção e o teste de navegador do contêiner.
