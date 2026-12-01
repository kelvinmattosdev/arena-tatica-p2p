# Seminário

## Preparação

Instale as dependências antes da apresentação. Abra `npm run dev` no notebook. Deixe o telefone e o notebook na mesma rede privada e use o IPv4 do notebook nos links. Teste primeiro a configuração local sem STUN/TURN. Um navegador por participante deve ficar ativo, especialmente o host.

## Roteiro de demonstração

1. Abra o menu e mostre **Criar partida** e **Entrar na partida**. O jogador anfitrião escolhe uma sala de quatro vagas.
2. Abra outras duas sessões de navegador e use a lista para encontrar e entrar na mesma sala. Mostre o aquecimento, a contagem e o início da rodada.
3. Expanda **Rede**. Localize o host, os convidados, o estado da rota e o RTT medido. O lobby WebSocket administra descoberta, vagas e sinalização. As mensagens do jogo circulam por DataChannel em estrela.
4. Movimente um jogador à vista dos outros. Demonstre um acerto, mudança de armadura/vida e sincronização do placar.
5. Feche um convidado e confira a continuidade e a liberação da vaga. Entre novamente ou use outro participante.
6. Feche o host sem usar o menu. Observe o encerramento automático para todos os convidados. O criador é o ponto único de falha desta arquitetura. O host exerce uma função lógica de servidor sobre transporte entre pares.
7. Para o ensaio separado, inicie `npm run lobby` e `npm run dev:web` em terminais distintos. Conecte jogadores, encerre somente o terminal do lobby e continue movimentando-se e usando as armas. Abra a lista em nova aba para mostrar a indisponibilidade de descoberta com a partida existente ativa.

## Roteiro físico

No notebook e celular, tente criar/entrar e jogue em paisagem. Confira joystick, giro e disparo simultâneos. Faça uma amostra de 60 segundos depois do aquecimento com quatro jogadores e qualidade Baixa. Registre hardware, navegador, resolução, papel, participantes, p50/p95, RTT, tick, tráfego, draw calls e triângulos. Repita em redes diferentes com TURN configurado e registre se houve rota direta ou relay.

## Limitações da arquitetura

A latência e a conectividade variam conforme NAT, firewall e navegador. STUN ajuda a descobrir rotas, e TURN retransmite dados quando necessário, consumindo largura de banda. O host controla o estado oficial e pode ter vantagem de latência. A versão usa o estado corrente para acertos, sem retrocesso histórico. O projeto Cliente-Servidor pertence a uma entrega separada.
