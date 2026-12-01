# MISSÃO — ARENA TÁTICA P2P WEB PARA MOBILE E DESKTOP

Você é o agente responsável por implementar, integrar, testar e entregar este projeto no ambiente atual do Codex. Trabalhe como engenheiro principal e coordene subagentes reais quando essa capacidade estiver disponível.

Entregue exclusivamente a **Arena Tática P2P**: um FPS 3D estilizado para navegador, compatível com mobile e desktop, em que o jogador que cria a sala hospeda a simulação e se torna a autoridade da partida. Este jogo será apresentado em um seminário universitário.

**Escopo corrigido e obrigatório:** a versão Cliente-Servidor já está pronta em outra sessão e não faz parte desta tarefa. Não a implemente, recrie, refatore, integre, altere nem exija sua execução para concluir o P2P. Não crie servidor dedicado de gameplay, segundo aplicativo, seletor de arquitetura ou testes da versão Cliente-Servidor. Não presuma acesso aos arquivos ou ao histórico da outra sessão.

Este documento substitui integralmente o prompt anterior que pedia as duas versões. Preserve o trabalho existente do usuário e concentre implementação, subagentes, testes, documentação e entrega somente no P2P. O serviço auxiliar de descoberta/sinalização e a configuração opcional de STUN/TURN continuam dentro do escopo; eles não devem assumir a simulação da partida.

Um único prompt inicial deve conduzir a execução inteira por marcos verificáveis. Não entregue apenas planejamento, pseudocódigo, telas estáticas, documentação ou um projeto que só compila. Implemente arquivos reais, execute as verificações disponíveis, corrija problemas e entregue o jogo P2P completo dentro do escopo abaixo. Não espere aprovação a cada etapa. Resolva detalhes secundários com decisões simples e documentadas.

## 1. Resultado esperado e rigor acadêmico

Disponibilize um único aplicativo de jogo, **Arena Tática P2P**, com comandos próprios para desenvolvimento, build, testes e execução. Host e convidados utilizam o mesmo aplicativo: **Criar partida** inicia a simulação autoritativa no navegador do criador; **Entrar na partida** permite escolher uma sala e conectar-se ao seu host. Separe internamente jogabilidade, renderização, interface e transporte, sem criar outra versão do jogo.

Use comunicação WebRTC entre navegadores em estrela: cada participante conecta-se ao navegador do criador, que é a autoridade da partida. Identifique isso na documentação como **peer-hosted/listen server sobre WebRTC, com autoridade centralizada no jogador-host**. A interface pode manter “P2P”, mas o material acadêmico não deve apresentar essa solução como P2P puro, simétrico ou totalmente descentralizado. Se todos os cálculos dependem de um participante, ele exerce a função lógica de servidor.

Neste projeto, a palavra “servidor” pode descrever o papel lógico exercido pelo jogador-host ou o serviço auxiliar de lobby/sinalização. Isso não autoriza desenvolver uma aplicação Cliente-Servidor adicional. A simulação autoritativa de gameplay deve permanecer no navegador do criador da sala.

A perda da sala ao sair o host é intencional neste jogo P2P: **não implementar migração de host, eleição de substituto ou transferência da simulação**. Explique que essa consequência pertence à arquitetura adotada, não a todo sistema P2P.

## 2. Ambiente, autonomia e limites

Inspecione o repositório, instruções AGENTS.md existentes, arquivos anexados, ferramentas, versões instaladas, permissões, terminal, navegador de testes e suporte a subagentes. Preserve alterações anteriores do usuário. Consulte documentação oficial das APIs quando houver dúvida.

Trabalhe na pasta destinada ao P2P. Se o workspace também contiver o projeto Cliente-Servidor existente, isole o P2P em uma pasta própria e não modifique arquivos, dependências, lockfiles, scripts, configurações ou processos daquele projeto. Não crie dependência obrigatória entre as entregas. Se uma versão anterior deste prompt já tiver iniciado trabalho adicional de Cliente-Servidor, preserve esses arquivos, mas não amplie esse trabalho; restrinja as próximas alterações ao P2P. Não é necessário acessar a outra sessão para concluir esta tarefa.

Use o modelo e esforço de raciocínio configurados na sessão. Não finja alterar essas configurações por texto. Não confunda velocidade de inferência com capacidade ilimitada de execução.

Instale dependências e execute processos locais apenas dentro das permissões disponíveis. Não altere configurações globais do Codex, não desative proteções, não publique serviços, não compre infraestrutura e não exponha credenciais. Encerre apenas processos que você iniciou para este projeto.

Se faltar uma ferramenta, use alternativa legítima quando possível. Registre claramente qualquer verificação impossibilitada. Nunca invente comandos executados, testes aprovados, screenshots, medições ou delegações.

## 3. Harness: contexto persistente e verificações

Na pasta do projeto P2P, crie ou atualize um AGENTS.md curto, como índice operacional, sem substituir instruções preexistentes indiscriminadamente. Ele deve registrar o escopo exclusivo P2P e apontar para os comandos de desenvolvimento e para os documentos abaixo:

- `docs/SPEC.md`: requisitos desta solicitação, incluindo constantes e critérios obrigatórios.
- `docs/PLAN.md`: marcos, dependências, responsáveis e verificações.
- `docs/STATUS.md`: implementado, verificado, falhou, bloqueado e próxima ação.
- `docs/ARCHITECTURE.md`: componentes, autoridade, transportes e diagramas.
- `docs/DECISIONS.md`: decisões relevantes e mudanças justificadas.
- `docs/TEST_REPORT.md`: comandos, resultados, ambiente e caminhos das evidências.
- `docs/SEMINAR.md`: explicação acadêmica e roteiro da demonstração.

Mantenha esses arquivos objetivos. Não gaste a execução produzindo burocracia antes de existir um fluxo jogável. Preserve requisitos em arquivos para sobreviver à redução de contexto. Ao retomar trabalho, releia o estado real do repositório e os resultados existentes.

A matriz de rastreabilidade deve relacionar requisito → implementação → teste → evidência → situação. Um item implementado, mas não testado, não equivale a aprovado. Todos os requisitos, marcos e relatórios desta entrega devem se referir ao P2P. Corrija metas antigas da documentação deste projeto que ainda peçam implementar a versão Cliente-Servidor; não as mantenha como tarefas pendentes ou critérios de conclusão.

## 4. Subagentes: divisão real de responsabilidade

Peço explicitamente o uso de subagentes para trabalho independente, quando houver ferramenta nativa disponível. Mantenha no máximo quatro subagentes simultâneos, ou o limite menor do ambiente. Não crie uma cadeia recursiva de delegações.

O agente principal responde pela arquitetura, contratos compartilhados, integração e aprovação final. Distribua os seguintes papéis conforme a fase:

| Papel | Responsabilidade e resultado |
|---|---|
| Gameplay/core | Simulação, movimento, colisões, combate, armaduras e testes unitários. |
| Rede/backend | Descoberta, sinalização, WebRTC, comunicação com o jogador-host, protocolo e falhas; sem servidor dedicado de gameplay. |
| Front-end 3D | Mapa, personagens, armas estilizadas, câmera, animações e desempenho. |
| UI/UX | Menu, criar/entrar, lista de salas, HUD, controles touch e acessibilidade. |
| QA/revisão | Testes de integração e navegador, casos adversos e auditoria das evidências. |
| Debug dirigido | Reproduzir falhas específicas, corrigir a causa e adicionar regressões. |

Esses papéis não exigem seis agentes permanentes. Combine tarefas relacionadas ou execute-as em ondas.

Antes de delegar, forneça objetivo, contexto, contratos, arquivos permitidos, dependências, critérios de aceite e comando de verificação. Informe explicitamente a cada subagente que o escopo é somente P2P e que a versão Cliente-Servidor existente não pode ser alterada. Exija retorno com arquivos modificados, testes executados, resultados e riscos.

Defina um responsável por módulo. Evite edição simultânea dos mesmos arquivos, especialmente configuração, protocolo e lockfile. Use worktrees isolados somente quando suportados; caso contrário, coordene arquivos explicitamente. Integre efetivamente as alterações e teste o conjunto. “O subagente concluiu” não aprova o projeto.

Quando possível, faça a revisão final por um agente que não escreveu o módulo revisado. Sem suporte real à delegação, execute as mesmas responsabilidades sequencialmente e declare essa limitação, sem simular conversas entre agentes.

## 5. Loop de execução e critérios de parada

Siga o ciclo: selecionar um requisito pequeno → implementar → executar a verificação correspondente → observar falhas → corrigir a causa → executar regressões → atualizar o estado.

Organize o trabalho nestes marcos:

**M0 — Fundação:** inspeção, contratos, scripts, estrutura e simulação mínima testável.

**M1 — Fluxo multiplayer mínimo:** o host cria uma sala, um convidado encontra essa sala na lista, ambos conectam por WebRTC e observam movimento sincronizado. Valide já a saída do host, que encerra a partida, e a saída de um convidado, que não encerra a sessão dos demais, antes de investir no acabamento visual.

**M2 — Jogo completo:** combate, armaduras, movimento, respawn, placar, duração da partida e mapa com limites.

**M3 — Experiência visual e mobile:** referências, HUD, animações, touch e qualidade gráfica ajustável.

**M4 — Robustez e entrega:** quatro participantes, falhas, segurança básica, desempenho, documentação e ensaio do seminário.

Não avance sobre um defeito que invalida a etapa seguinte. Tarefas independentes podem continuar. Após três tentativas sem progresso no mesmo bloqueio, pare de repetir a mesma solução: investigue outra hipótese, simplifique sem violar requisitos ou registre o impedimento externo. Não remova testes nem enfraqueça requisitos para obter aprovação.

Conclua somente quando os critérios obrigatórios executáveis estiverem aprovados e as verificações externas pendentes estiverem explicitadas. Se um limite real interromper a execução, preserve os arquivos e entregue o estado exato, sem chamar a entrega de completa nem prometer trabalho posterior em segundo plano.

## 6. Stack e organização

Para um repositório novo, use TypeScript estrito, Vite, Three.js e interfaces HTML/CSS leves. Prefira Node.js LTS compatível e WebSocket para o serviço auxiliar de lobby/sinalização, não para transportar gameplay. Use Vitest para lógica e Playwright para testes de navegador. Aproveite uma stack existente compatível do próprio projeto P2P quando isso evitar reescrita desnecessária, sem modificar a versão Cliente-Servidor concluída.

Use npm workspaces, dependências com versões resolvidas e lockfile. Verifique APIs e compatibilidade das versões escolhidas. Não use bibliotecas inexistentes ou importe módulos por tentativa sem verificar.

Estrutura de referência, ajustável sem perder separação:

`apps/web-p2p`, `apps/lobby`, `packages/game-core`, `packages/game-client`, `packages/protocol`, `tests`, `scripts` e `docs`.

Não crie `apps/web-cs` nem `apps/game-server`. A aplicação web inclui os papéis de host e convidado; não existe executável de simulação dedicada nesta entrega.

O core deve funcionar no navegador e ser testável em Node, sem DOM, WebGL, sockets ou dependência de renderização. Sua execução em Node serve aos testes, não à criação de um servidor dedicado de gameplay. Compartilhe regras, constantes, geometria de colisão, formatos de mensagens e versão do mapa entre os módulos do próprio P2P. Separe transporte, simulação, entrada e apresentação.

O lobby/sinalizador deve rodar separadamente dos navegadores dos participantes, permitindo interromper somente esse serviço durante os testes. O serviço não deve executar o core de gameplay. Não introduza banco de dados, contas, Kubernetes ou serviços pagos sem necessidade. Armazenamento em memória basta para salas efêmeras.

## 7. Referências visuais e experiência de entrada

Inspecione as duas imagens anexadas quando acessíveis. A primeira mostra o menu: ambiente de arsenal estilizado, luz âmbar, painel escuro translúcido à esquerda, tipografia condensada forte, personagem voxel à direita sobre uma plataforma, campo de apelido e escolha de cor. A segunda mostra um mapa urbano com rua central, construções parcialmente destruídas, pisos superiores, escadas, carros e caixas.

Use as imagens como direção artística, não como imagem estática que substitui a interface ou o cenário. A imagem isométrica do mapa é apenas referência: **a jogabilidade é em primeira pessoa**. Caso algum anexo esteja inacessível, registre isso e siga a descrição textual, sem alegar que o inspecionou.

Implemente menu com apelido, quatro cores de personagem, prévia 3D leve e dois botões distintos: **Criar partida** e **Entrar na partida**. Dê destaque âmbar à ação principal sem esconder a outra. Identifique o jogo como “P2P via WebRTC” e mostre o papel local quando definido: host ou convidado. Não crie seletor de arquitetura. Não exiba “Host ativo” antes de realmente existir um host funcionando.

Criar partida abre um formulário simples com nome da sala e capacidade de dois a quatro jogadores, quatro por padrão. Entrar na partida abre uma lista real de salas P2P, com nome, participantes/capacidade, estado e ação de entrar. Mostre criador/host quando apropriado, busca simples, atualização, sala cheia, lista vazia e erro de conexão. Ping só aparece se medido; caso contrário, use “não medido”.

Use apelido de 3–20 caracteres e nome de sala de 3–32, tratados como texto, nunca HTML. O identificador do jogador deve ser independente do apelido. Disponibilize código/link de convite como conveniência adicional, não como substituto da lista de salas.

Crie estados claros: carregando, criando, aguardando jogadores, conectando, negociando conexão, carregando mapa, jogando e partida encerrada. Falhas devem explicar o que aconteceu e oferecer voltar à lista ou tentar novamente, sem loops infinitos de carregamento.

## 8. Descoberta de salas e P2P com host

O lobby central registra salas e encaminha sinalização. Ele pode gerenciar identificadores, vagas, presença, tickets de entrada, SDP e candidatos ICE. **Ele não calcula movimento, colisão, dano, vida, respawn ou placar do jogo P2P, nem retransmite seus snapshots de gameplay.**

Ao criar uma sala P2P, inicialize a simulação no navegador e só anuncie a sala quando estiver pronta. A capacidade inclui o host. Use reservas temporárias e confirmação de entrada para impedir que duas solicitações ocupem a mesma última vaga. Libere reservas vencidas e conexões que falharam.

Crie uma RTCPeerConnection por convidado, ligando-o ao host. Não implemente malha completa. O host recebe intenções de entrada, simula todos e transmite o estado autorizado. A entrada do jogador-host passa pelas mesmas regras de validação, por um adaptador local, sem uma segunda simulação independente.

Implemente offer/answer, troca de ICE, filas para candidatos recebidos antes da descrição remota, estados de conexão, timeout e descarte de recursos. Valide versão de protocolo, mapa e regras antes de admitir um participante.

Configure STUN/TURN por ambiente e explique os cenários de conexão local, direta e via relay. TURN pode retransmitir o transporte, mas não deve se tornar autoridade do jogo. Não prometa funcionamento em qualquer rede apenas com STUN. Não faça fallback silencioso para gameplay via WebSocket central.

Forneça configuração opcional de coturn ou integração equivalente documentada. Segredos permanentes de TURN ficam no backend; o navegador recebe somente credenciais temporárias necessárias à sessão. Sem infraestrutura disponível, marque o teste entre redes/NAT como não verificado, mantendo o código configurável.

Se o sinalizador cair depois de estabelecidos os canais, as partidas P2P já conectadas devem continuar enquanto os canais funcionarem. A descoberta e novas entradas podem ficar indisponíveis. Não vincule a vida da simulação à conexão WebSocket do lobby.

## 9. Autoridade de gameplay no jogador-host

O navegador do criador mantém a simulação e o estado da sala. Os convidados enviam intenções por WebRTC, não resultados prontos. Criar uma sala não deve iniciar um processo dedicado Node nem redirecionar a partida para a versão Cliente-Servidor existente.

O host decide movimento, colisões, acertos, consumo de munição, armadura, mortes, respawn, pontuação e encerramento. Não aceite posição absoluta, vida, dano ou vitória enviados como verdade por convidados. Aplique também as regras ao jogador-host; seu papel de autoridade não lhe concede vida, velocidade ou dano especiais.

Permita novas entradas durante a partida, respeitando capacidade e estado. Use identificador de instância para não misturar mensagens de partidas antigas com salas recriadas. Enquanto o host permanecer conectado, a saída de um convidado remove apenas esse participante e libera sua vaga. Se todos os convidados saírem, o host continua na sala conforme as regras de rodada/aquecimento; não transfira nem externalize sua simulação.

Quando o host sair ou deixar de responder, encerre a sessão dos convidados conforme os critérios de desconexão. O lobby pode remover a sala da listagem, mas nunca assumir sua autoridade, eleger substituto ou manter uma partida artificialmente ativa.

## 10. Protocolo, sincronização e integridade

Use simulação autoritativa no host com passo fixo de 30 Hz e snapshots a 15 Hz inicialmente. Separe renderização da frequência de simulação. Use relógio monotônico, limite de recuperação de ticks e proteção contra acumulação ilimitada após travamentos.

Defina mensagens tipadas com versão, instância da sala, identificação vinculada à conexão, sequência e tipo. Inclua handshake, entrada, ações discretas, snapshot, eventos, heartbeat e encerramento. Documente quais campos cada lado pode produzir.

No WebRTC, use canal confiável/ordenado para controle e eventos importantes; canal não ordenado com retransmissão limitada para estados frequentes, quando suportado. Se precisar usar um canal confiável por compatibilidade, mantenha WebRTC e documente a opção. Limite payloads e filas; use bufferedAmount para não acumular snapshots obsoletos indefinidamente.

A entrada contínua precisa repetir seu estado, incluindo soltura de botões. Ações discretas recebem identificador e deduplicação. Um pacote duplicado não pode gerar segundo disparo ou segunda pontuação. Sem entrada nova por 250 ms, neutralize movimento/disparo sustentado até receber estado válido; não continue correndo para sempre.

Vincule identidade e permissões à sessão de conexão, com tickets imprevisíveis e de curta duração; nunca confie apenas em um playerId enviado na mensagem. Encaminhe sinalização somente entre participantes autorizados da mesma sala e não registre tokens/SDP desnecessariamente em logs públicos. Valide tipos, finitude numérica, tamanho, frequência, identidade, estado do jogador e limites de ação. O tempo de simulação pertence à autoridade, não ao delta fornecido pelo cliente. Recuse valores NaN, velocidade adulterada, munição negativa, disparos fora da cadência e ações após a morte.

Implemente previsão local de movimento e reconciliação por sequência reconhecida; interpole jogadores remotos com buffer inicial de 100 ms. Vida, mortes e placar só são confirmados pela autoridade. Feedback visual local não equivale à confirmação de acerto.

Para limitar o escopo, não implemente compensação histórica de acertos na primeira entrega; registre essa limitação e teste a experiência com atraso. Não prometa ausência de vantagem do host nem proteção contra um host malicioso que controla a própria autoridade. Mantenha constantes e regras centralizadas no próprio projeto P2P e registre as frequências utilizadas para que o comportamento demonstrado seja reproduzível.

## 11. Falhas, desconexão e demonstração

Envie heartbeat de gameplay a cada 500 ms, incluindo progresso real do tick. Não considere a simulação saudável apenas porque o WebSocket do lobby está aberto.

Ao clicar explicitamente em Sair como host, envie encerramento aos convidados, remova a sala e limpe a sessão. Meta em rede local controlada: convidados receberem o encerramento em até 1 segundo.

Para queda abrupta, perda de rede ou suspensão da simulação, use a última atividade válida da autoridade: após 1,5 segundo, mostre perda de conexão e suspenda novas ações; após 3 segundos, encerre localmente a sessão. Meça o comportamento real; admita até 5 segundos no teste automatizado por tolerância de agendamento.

Não prometa detecção literalmente instantânea. Não dependa exclusivamente de unload, beforeunload ou de uma mensagem final. Diferencie saída voluntária, canal encerrado e autoridade que simplesmente parou de responder.

O registro de salas deve usar presença com expiração; meta de remoção de sala morta da listagem em até 6 segundos no ambiente de teste. A expiração da listagem não deve derrubar uma sessão P2P saudável já conectada se apenas o lobby caiu.

Após perder o host, todos os convidados devem parar a partida, liberar controles e ver: “A partida foi encerrada porque a conexão com o anfitrião foi perdida”. Não manter combate local falso, não eleger substituto e não ressuscitar silenciosamente uma sessão encerrada.

A saída de um convidado não pode acionar encerramento global nem parar a simulação do host. Avise que hospedar no celular ou minimizar a aba pode suspender a execução; não prometa hospedagem confiável em segundo plano.

## 12. Escopo da partida

Implemente um deathmatch arcade de dois a quatro participantes, sem equipes, chat de voz, inventário complexo, bots obrigatórios, destruição dinâmica, física de veículos ou campanha.

Com um participante, a sala fica em aquecimento. Com pelo menos dois, inicia contagem de cinco segundos e depois a partida. Entrada tardia é permitida. A partida termina após 180 segundos ou dez eliminações de um participante; empate é resolvido por menos mortes e, persistindo, exibido como empate.

Mostre resultado por dez segundos e reinicie se ainda houver pelo menos dois participantes; caso contrário, retorne ao aquecimento. A saída de alguém durante a rodada não encerra automaticamente a partida dos demais, exceto quando essa pessoa é o host P2P.

Morte gera respawn após três segundos, com vida, equipamentos e carregadores restaurados. Dê um segundo de proteção visualmente identificável, cancelada ao atacar. Não permita atacar enquanto morto. Não há recuperação passiva de vida nem reparo de equipamento durante uma vida.

## 13. Combate e balanceamento inicial

Todos começam com 200 de vida, capacete e colete. Use números arcade abaixo como proposta inicial de design, não como simulação de armas reais. Centralize todas as constantes em configuração compartilhada e produza testes antes de ajustar o balanceamento.

| Arma estilizada | Cabeça | Tronco | Membros | Intervalo mínimo | Carregador | Recarga | Alcance máximo |
|---|---:|---:|---:|---:|---:|---:|---:|
| Desert Eagle | 220 | 70 | 40 | 400 ms | 7 | 1,5 s | 45 unidades |
| AK47 | 90 | 32 | 20 | 120 ms | 30 | 2,2 s | 70 unidades |
| Faca | 150 | 100 | 65 | 650 ms | Não se aplica | Não se aplica | 1,8 unidade |

“Membros” inclui braços, pernas, mãos e pés. Essa organização substitui os agrupamentos preliminares para evitar áreas indefinidas. Capacete protege apenas cabeça; colete apenas tronco; membros não usam essas proteções. Não trate essas escolhas como características físicas reais dos equipamentos.

A pistola dispara uma vez por acionamento; o rifle permite disparo sustentado. Reserva de munição é ilimitada para simplificar, mas carregador, recarga e cadência são reais. Trocar de arma cancela recarga sem conceder munição. Não permitir tiro durante recarga nem ataque de faca a distância.

Para esta versão, o dano é constante dentro do alcance e zero fora. Diferencie armas por cadência, dano, alcance, mobilidade e mira, sem adicionar balística complexa. Gere pequenos efeitos e recuo visual com recuperação, sem violência gráfica.

Use hitscan para armas de fogo e uma varredura curta para a faca. A autoridade valida origem e direção a partir do estado permitido, seleciona a primeira colisão e impede acertar através de paredes. Uma ação só aplica dano uma vez ao alvo. Verifique também obstrução próxima à arma para evitar disparos atravessando cobertura.

Hitboxes devem acompanhar posição e postura. Faça grupos cúbicos coerentes com cabeça, tronco e membros do personagem; detalhes cosméticos não ampliam a área de dano. Não use o raycast puramente visual do cliente como decisão final.

### Armaduras sem ambiguidade

Capacete: absorção de 60%, capacidade inicial de 100 pontos de dano absorvido. Colete: absorção de 80%, capacidade inicial de 150 pontos de dano absorvido.

Para dano bruto D em uma região protegida, taxa R e capacidade restante A:

`absorvido = min(D × R, A)`

`danoNaVida = D − absorvido`

`novaCapacidade = max(0, A − absorvido)`

O dano que exceder a capacidade disponível passa para a vida no mesmo impacto. Não desconte armadura e depois aplique a redução inteira como se ela ainda existisse. Mantenha cálculo preciso e arredonde apenas a exibição.

Teste obrigatório: impacto de 100 no tronco com colete cheio retira 20 de vida e deixa 70 de capacidade. Outro impacto de 100 retira 30 de vida e zera o colete. Impacto de 220 na cabeça com capacete cheio retira 120 de vida, deixa o jogador com 80 e zera o capacete.

Exiba vida e barras separadas de capacete/colete, com percentual de integridade. Equipamento esgotado não protege. Só o respawn restaura equipamentos. Gere uma tabela de impactos necessários para eliminar com e sem proteção; descreva o balanceamento como inicial, sujeito a playtest.

## 14. Movimento, mira e dash deslizante

Uma unidade espacial representa apenas uma unidade de jogo. Velocidade base de caminhada com faca: 4 unidades/segundo. Corrida: 1,5 vez a caminhada. Agachamento: 0,55 vez a caminhada.

Multiplicador da arma: faca 1,00; pistola 0,85; rifle 0,75. Aplique uma única vez e normalize diagonais. Não multiplique deslocamento pela taxa de quadros.

FOV normal: 80 graus, na convenção escolhida e documentada. Mira da pistola: 60 graus, com animação de mãos/arma até o centro e velocidade de 70% da caminhada da pistola. Mira do rifle: 35 graus, com retículo/óptica estilizada e velocidade de 0,8 unidade/segundo, isto é, 20% da caminhada base com faca, sem aplicar novamente o fator de 75%.

Mirar cancela corrida. Se agachar mirando, use a menor velocidade entre a de agachamento equipado e a de mira. Transições de câmera e arma devem ser suaves, sem alterar indevidamente a simulação.

Permita pulo somente quando no chão, com gravidade e altura limitada por constantes. Impeça pulo infinito, atravessar teto, levantar sem espaço e acumular velocidade aérea. Colisões devem funcionar em paredes, quinas, escadas e pisos superiores.

O dash é um deslize: estando no chão e correndo por pelo menos 200 ms, pressionar agachar inicia o movimento. No começo, velocidade horizontal igual a 140% da corrida da arma equipada; em 650 ms, reduza continuamente até a velocidade de caminhada dessa arma. Documente esses referenciais: 140% da corrida não é 140% da caminhada.

Capture a direção inicial, mantenha colisões e permita olhar ao redor sem redirecionar instantaneamente o impulso. Ao terminar, caminhe por 150 ms e só depois retome corrida se ela continuar pressionada. Se faltar espaço para levantar, permaneça agachado.

Cooldown de 1,5 segundo após o fim do dash. Exija novo acionamento de agachar; segurar o botão não repete o dash. Não permitir dash aéreo, empilhamento de impulso ou atravessar paredes. Cancelar mira ao iniciar e impedir sua reativação durante o deslize. Cubra estados conflitantes em testes e centralize a prioridade entre morto, deslizando, mirando, agachado, correndo e andando.

## 15. Controles e HUD

Desktop: WASD para movimento; mouse para olhar; Shift para correr; Espaço para pular; C para agachar/deslizar; botão esquerdo para atacar; direito para mirar; R para recarregar; 1/2/3 para faca/pistola/rifle; Tab para placar; Escape para liberar mouse e abrir menu. Pedir Pointer Lock a partir de gesto do usuário e tratar recusa/perda. Não pausar a simulação de outros jogadores ao abrir o menu.

Mobile: joystick esquerdo, área direita para olhar e botões de ataque, mira, pulo, agachar, corrida, recarga e arma. Use multitoque real com identificação de ponteiros: mover, olhar e atacar devem funcionar simultaneamente. Ofereça corrida/mira por alternância e respeite safe areas. Controles têm área de toque mínima de 44 × 44 CSS pixels e não ficam sob barras do navegador.

Trate cancelamento de toque, perda de foco, mudança de orientação e retorno à página sem deixar disparo ou movimento presos. Use paisagem para jogar; em retrato, mostre orientação clara sem depender de bloqueio de orientação. Menu e lista de salas continuam utilizáveis em retrato.

HUD: vida 200/200, integridade de capacete e colete, arma, munição, recarga, mira, cooldown do dash, tempo, eliminações/mortes e condição de rede. Confirmação de acerto deve refletir evento autorizado. Ofereça áudio com volume/mudo e efeitos simples liberados após interação do usuário.

Inclua painel didático recolhível com arquitetura, papel local, autoridade, transporte efetivo, jogadores, tick, RTT medido, idade do último snapshot e bytes por segundo. No P2P, mostre conexão direta/relay quando os dados permitirem; caso contrário, “não determinado”. Nada de estatísticas inventadas.

## 16. Mapa, personagens e desempenho

Crie uma arena compacta, aproximadamente 48 × 32 unidades: rua central, quatro construções parcialmente destruídas, escadas e pelo menos dois pisos superiores acessíveis, veículos estáticos, caixas e passagens. Garanta percursos conectados, portas compatíveis com o personagem e pelo menos oito pontos seguros de respawn.

Use estética voxel/low-poly: formas quadradas, materiais simples, verde-oliva, areia, cinza, madeira e metal. Personagens e armas precisam ser reconhecíveis e consistentes com as referências, sem exigir modelos externos pesados. Anime caminhada, agachamento, disparo, recarga, faca e troca de arma com transformações simples.

Cerque todo o perímetro visualmente e coloque colisores contínuos compatíveis. Nenhuma borda deve permitir cair no vazio; cercas e paredes invisíveis precisam superar o alcance de pulo. Adicione plano de segurança inferior que encerre a queda e faça respawn se um bug atravessar a geometria. Isso é defesa adicional, não substituto das colisões.

Use a mesma definição de geometria para renderização e colisão, evitando paredes visíveis atravessáveis. Simplifique colisores de entulho e use rampas invisíveis nas escadas quando necessário. Verifique piso superior, teto, corrimãos e transições.

Ofereça qualidade baixa/alta, limite de pixel ratio, sombras opcionais e nenhuma dependência obrigatória de WebGPU. Instancie objetos repetidos e reutilize geometria/materiais. Não renderize simultaneamente o cenário do menu e a partida depois da troca de tela. Libere recursos ao sair.

Metas de projeto, a validar no hardware identificado: 30 FPS ou mais no mobile de referência e próximo de 60 FPS no desktop de referência, com quatro jogadores. No modo baixo, procure manter até 150 draw calls e 150 mil triângulos visíveis. Meça frame time p50/p95, tempo do tick e tráfego; não declare “roda em qualquer celular”.

Faça amostra de 60 segundos após aquecimento e registre dispositivo, navegador, resolução, qualidade, participantes e se era host. Emulação de viewport ou navegador headless não comprova desempenho de um telefone físico. Sem aparelho disponível, marque esse teste como pendente e entregue procedimento reproduzível.

## 17. Testes obrigatórios e evidências

Escreva testes durante a implementação. Mocks são permitidos nos testes unitários, mas não substituem testes de WebRTC real para gameplay e WebSocket real para o lobby/sinalização. Organize os testes por requisito, não por uma contagem artificial de casos.

| Verificação | Evidência mínima de aprovação |
|---|---|
| Instalação e build | Instalação reproduzível com lockfile; lint, typecheck, testes e build do aplicativo P2P e do lobby/sinalizador sem erro, sem depender da versão Cliente-Servidor existente. |
| Regras do core | Mesmo estado inicial e mesmas entradas reproduzem resultados equivalentes da simulação P2P nos testes, com tolerância numérica explícita; snapshots recebidos correspondem ao estado autorizado do host. |
| Movimento | Velocidades 100/85/75%, diagonais, agachamento, pulo, dash, cooldown, colisão e teto verificados. |
| Combate e armaduras | Exemplos numéricos acima, regiões, cadência, recarga, parede, morte única, respawn e restauração aprovados. |
| Descoberta | Criar, listar, entrar, sala cheia, reserva vencida, sala inexistente, saída e remoção de sala morta. |
| P2P real | Quatro participantes incluindo host; canais WebRTC reais; movimento, combate e estado sincronizados. |
| Separação de funções | Auditoria de mensagens comprova que lobby não transporta gameplay P2P; desligá-lo mantém partida estabelecida por pelo menos 30 segundos. |
| Saída do host | Testar botão Sair, fechamento da página e encerramento abrupto do processo do navegador-host; convidados encerram sem migração. |
| Saída de convidado | Com pelo menos três participantes, encerrar o navegador de um convidado; host e outro convidado continuam interagindo por 30 segundos e a vaga é liberada. |
| Escopo isolado | Nenhum aplicativo Cliente-Servidor adicional nem servidor dedicado de gameplay é criado; nenhum arquivo do projeto concluído é alterado. |
| Robustez | Duas salas isoladas; entradas concorrentes; versão incompatível; sequência repetida; mensagens inválidas; ações não autorizadas rejeitadas. |
| Rede degradada | Cenário reproduzível com atraso de 150 ms por sentido, jitter de até 30 ms e perda de 2% no canal descartável; sem dano duplicado, travamento permanente ou filas ilimitadas. |
| Desktop e touch | Mouse, teclado, multitoque, retorno de foco e orientação; menus e HUD sem sobreposição que impeça ações. |
| Limites do mapa | Tentar sair pelos quatro lados, cantos, saltos e dash; nenhum caminho leva a queda infinita. |
| Estabilidade | Partida com quatro participantes, incluindo o host, por pelo menos 180 segundos e cinco ciclos de entrar/sair sem duplicar conexões, listeners ou loops de renderização. |

Para a queda abrupta do host, use processos de navegador independentes: não encerre por acidente o navegador que também contém todos os convidados. Um teste de fechamento normal de página não comprova perda abrupta sem aviso.

Não suponha que desligar HTTP no navegador de testes interrompe tráfego WebRTC. Controle a falha no processo/conexão correto. Para rede degradada, use uma camada de teste com semente fixa e registre se a perturbação ocorreu na aplicação ou na rede real; não confunda perda de mensagens simulada com medição de perda de pacotes no transporte. Eventos confiáveis não devem ser descartados como se fossem snapshots.

Teste viewports de 1366 × 768, 1920 × 1080, 844 × 390, 390 × 844 e 1024 × 768. Cubra Chromium e outros motores disponíveis; registre versões e limites. Testes touch devem atravessar a camada real de controles, não chamar diretamente a função de movimentação e declarar a interface aprovada.

Capture screenshots do aplicativo executado: menu com os dois botões, salas, primeira pessoa, HUD mobile e telas de desconexão. Guarde logs, traces e relatórios em `artifacts/`, sem tokens ou segredos. Não use imagens de referência como prova de implementação.

Acrescente roteiro para teste físico entre notebook e celular, na mesma rede e em redes distintas quando houver TURN. Um cenário não executado fica explicitamente “não verificado”, nunca “aprovado por inferência”.

## 18. Execução local, entrega e seminário

Forneça comandos funcionais, preferencialmente scripts Node multiplataforma, para instalar, desenvolver o jogo P2P, iniciar o lobby/sinalizador, subir os componentes desta entrega, compilar, executar testes e rodar os builds. Nenhum comando pode depender da execução da versão Cliente-Servidor existente. Exponha endereços corretos para outros dispositivos; não use localhost em um convite destinado ao celular.

Inclua `.env.example` sem segredos, portas, configuração de ICE, origens permitidas, endpoints e modo de diagnóstico. Documente HTTPS/WSS para acesso publicado e um procedimento seguro para certificados de desenvolvimento confiáveis no celular; não peça para desativar validação TLS globalmente. Explique firewall e isolamento de clientes no Wi-Fi como possíveis impedimentos, sem alegar que o código contorna qualquer rede.

Entregue configuração Docker Compose opcional para o lobby/sinalizador e TURN quando aplicável, sem serviço dedicado de gameplay, mas mantenha caminho local simples sem exigir Docker. Não publique nem contrate nada automaticamente.

O README deve permitir iniciar o jogo P2P e seus serviços auxiliares sem adivinhar passos e sem acessar a outra sessão. Inclua instalação, comandos exatos, acesso mobile, controles, criação/entrada, testes, limitações e solução de falhas comuns. Assets devem ser originais/procedurais ou ter licença registrada; não dependa de hotlinks temporários.

Em `docs/SEMINAR.md`, explique descoberta versus transporte versus autoridade. Desenhe o fluxo de descoberta/sinalização e o fluxo de gameplay por WebRTC entre host e convidados, ambos pertencentes ao mesmo jogo P2P. Mostre que o estado é calculado no navegador do host e descreva suas limitações, NAT/TURN, custo operacional dos serviços auxiliares e ponto único de falha. Não produza nem valide diagramas, medições ou conclusões sobre a implementação Cliente-Servidor da outra sessão. Registre apenas que ela é uma entrega separada, fora do escopo deste projeto.

Roteiro obrigatório desta entrega: abrir o menu P2P e mostrar **Criar partida** e **Entrar na partida**; criar uma sala e encontrá-la na listagem a partir de outros navegadores; conectar três participantes; identificar o host, os convidados e os canais; demonstrar movimento e combate sincronizados; remover um convidado e verificar continuidade; reabrir ou repor a conexão conforme necessário; derrubar o host e mostrar o encerramento da partida para todos os convidados. Em um ensaio separado, interromper apenas o lobby após os canais estarem estabelecidos e verificar a continuidade do gameplay. Inclua um plano de demonstração em rede local sem depender de serviços externos depois da instalação, sujeito à conectividade entre dispositivos. Não inclua a execução da versão Cliente-Servidor como etapa obrigatória deste roteiro.

Na resposta final, apresente o que foi entregue para o P2P, caminhos/arquivos, comandos de execução, resultado dos testes, medições realmente obtidas e limitações. Não liste a versão Cliente-Servidor como pendência: ela está fora do escopo e já foi desenvolvida em outra sessão. Diferencie código implementado de comportamento verificado. Se possível, gere um ZIP sem node_modules, credenciais ou caches, além de manter os arquivos no workspace.

Não encerre com “posso implementar depois”. Comece agora pela inspeção do ambiente e avance até a entrega verificável exclusivamente da Arena Tática P2P, respeitando este escopo e registrando honestamente qualquer impedimento real.
