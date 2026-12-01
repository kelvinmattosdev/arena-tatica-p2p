# Arquitetura

O jogo usa peer-hosted, também chamado listen server, sobre WebRTC. A autoridade central da partida é o navegador que criou a sala. Cada convidado se conecta diretamente a ele.

```mermaid
flowchart LR
  H[Navegador host] <-->|Registro, presença e sinalização| L[Lobby WebSocket]
  A[Convidado A] <-->|Descoberta e sinalização| L
  B[Convidado B] <-->|Descoberta e sinalização| L
  A <-->|Intenções e estado WebRTC| H
  B <-->|Intenções e estado WebRTC| H
  H --- S[Simulação autoritativa a 30 Hz]
```

O lobby reserva vagas e restringe a troca de SDP/ICE ao anfitrião e ao titular do ticket. O host confirma a vaga após o handshake de protocolo, mapa e regras. Apenas o navegador host executa a simulação em produção. Uma interrupção do lobby torna a descoberta indisponível. Os canais de dados estabelecidos têm ciclo de vida próprio.

Um worker de relógio dispara a simulação do host e a coleta de inputs do convidado. A sessão usa um timer da página se o worker estiver indisponível. O host mede o tempo monotônico e acumula até três segundos de atraso, processando passos fixos a 30 Hz em lotes que cedem tempo à interface. Em execução regular, publica snapshots a 15 Hz. Durante a recuperação, publica o estado mais recente de cada lote em vez de enviar toda a sequência acumulada. O convidado transmite o input atual ao retomar.

A sessão de gameplay inclui versão e instância no envelope. A identidade do convidado é vinculada ao canal aceito. O estado frequente trafega em canal sem ordem e sem retransmissão, com limites de payload e fila. O canal confiável carrega handshake, finalização da sessão, eventos, medidas RTT e cópias de inputs com ações discretas e mudanças nas ações sustentadas. As sequências e os IDs de ações repetidas impedem duplicatas. O host valida as intenções e envia snapshots. O convidado reaplica entradas ainda pendentes de confirmação por uma janela curta ajustada pelo RTT. Quando a posição prevista diverge da posição confirmada, a câmera suaviza a correção mantendo a rotação imediata. Reaparecimentos e mudanças grandes de posição reiniciam a previsão. Os adversários usam interpolação com alvo de 100 ms. Vida, munição e placar do HUD provêm do estado autorizado.

## Módulos

| Módulo | Responsabilidade |
|---|---|
| `apps/web-p2p` | Sessão host/convidado, estado e reconciliação, dispostos na interface HTML, controles, lobby e HUD |
| `apps/lobby` | Registro em memória, autorização de mensagens de sinalização, reservas, presença e credenciais TURN temporárias |
| `packages/game-core` | Arena compartilhada e regras determinísticas, sem dependências de DOM ou de rede |
| `packages/game-client` | Gráficos Three.js, efeitos sonoros, cenário e avatar procedurais |
| `packages/protocol` | Contratos de rede, cliente WebSocket, DataChannels e descarte de recursos |

Na VPS, o Traefik serve a origem pública HTTPS e encaminha as requisições a uma réplica da Arena. O processo Node serve o build web, o sinalizador em `/ws` e o healthcheck em `/health`. O registro de salas fica em memória. Quando a conexão direta exige relay, os navegadores usam o TURN configurado. [Guia de publicação](DEPLOY.md)
