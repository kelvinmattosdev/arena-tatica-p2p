# Inspeção visual e de controles

A execução integrada usou Chromium Headless 159.0.8154.6 em Windows, com WebGL por SwiftShader. Um navegador emulado como desktop (1366 × 768) criou a sala. Outro, em viewport móvel (844 × 390), encontrou a sala na lista, entrou e recebeu estado por WebRTC direto. A inspeção viu o host iniciar a partida e mudar de arma. Um disparo com o mouse alterou a munição. Uma sequência de três contatos simultâneos pelo CDP acionou joystick, área de mira e ataque, com consumo de munição registrado.

| Captura | Conteúdo inspecionado |
| --- | --- |
| [Menu](../artifacts/visual-menu.png) | Apelido, quatro amostras de uniforme, seleção Areia no personagem 3D e ações Criar partida e Entrar na partida. |
| [Salas](../artifacts/visual-rooms.png) | Sala criada em execução, com nome do host, ocupação 1/4, estado Aguardando e ação Entrar. |
| [Rua](../artifacts/visual-street.png) | Visão em primeira pessoa durante o aquecimento. Mostra a rua central, carros, barreiras, caixas, escadas, arma e HUD. A captura foi enquadrada caminhando pelo controle do jogo. |
| [Partida](../artifacts/visual-arena.png) | Jogador-host em primeira pessoa no início de uma rodada, com a indicação de proteção de respawn. |
| [HUD móvel](../artifacts/hud-mobile-final.png) | Convidado com WebRTC ativo, joystick, botões de toque e HUD em paisagem. Captura da revisão final de interface. |

O teste integrado selecionou Areia e verificou a gravação de `#bb9764` no armazenamento local. O teste de interface confirmou abertura do menu de pausa, uso do placar com Tab, volume em zero após retomar e volume em zero ao criar outra sala. A verificação de volume observou o controle e a persistência. A percepção sonora fica por verificar com saída de áudio real. [Relatório da execução de interface](../artifacts/qa-desktop-mobile/playwright.json)

Uma execução posterior isolada aprovou movimento, giro e ataque simultâneos, além de neutralização no cancelamento de toque. [Relatório do multitoque](../artifacts/qa-touch/playwright.json)

Em uma amostra de diagnóstico do convidado com dois participantes, qualidade baixa e 844 × 390, o painel mostrou **54 chamadas de desenho**, **23.120 triângulos**, **211 ms de RTT**, **13.197 B/s** de tráfego de aplicação e **216,7 / 266,6 ms** de tempo de quadro p50/p95. Outras verificações rodavam no mesmo computador durante a amostra. Os resultados descrevem essa execução com renderização por software. As metas de FPS em hardware de referência e a amostra controlada de 60 segundos precisam de verificação própria.

Para repetir a inspeção, execute `npm run dev`, abra o endereço anunciado em duas janelas, escolha uma cor, crie uma sala e entre pela listagem a partir da segunda janela. Após a contagem, confira o painel Rede, teste os controles, ajuste o volume no menu e abra o menu de novo após retomar a partida. Para reproduzir as asserções automatizadas de interface, use `npm run test:e2e -- tests/e2e/ui.spec.ts`.

