# Especificação

O contrato completo é o [prompt da Arena Tática P2P](prompts/PROMPT_CODEX_ARENA_P2P.md). As constantes executáveis de balanceamento, corpo, cadência, vida e tempo ficam em [rules.ts](../packages/game-core/rules.ts). As colisões e o desenho da arena compartilham [arena.ts](../packages/game-core/arena.ts).

- Aquecimento com um jogador, contagem de 5 s com dois, rodada de 180 s ou 10 eliminações e intervalo de resultado de 10 s. Em caso de empate em eliminações, vence quem morreu menos. Persistindo o empate, a interface sinaliza empate.
- Vida 200, capacete 100 absorvendo até 60% na cabeça e colete 150 absorvendo até 80% no tronco. Uma região protegida transfere para a vida todo o dano que exceder a absorção restante. Respawn em 3 s, com 1 s de proteção cancelada por ataque.
- Faca 4 u/s, pistola 85% e rifle 75%. Corrida 150% e agachamento 55% sobre a caminhada equipada. Mira da pistola 70% da sua caminhada, mira do rifle 0,8 u/s. FOV vertical normal 80°, pistola 60°, rifle 35°.
- O host acumula calor e recuo a cada disparo aceito. O recuo vertical máximo é 0,15 rad no rifle e 0,10 rad na pistola. O calor abre a dispersão, inclusive com a mira ativa. As armas esfriam em pausas entre disparos e enquanto estão guardadas. A assistência de toque ajusta a direção da câmera em direção ao peito de adversários próximos e visíveis.
- Dash de 650 ms de 140% da corrida até a caminhada. Requer corrida no chão. Uma nova ação durante o deslize é descartada. O jogador pode deslizar novamente ao fim do movimento, sem recarga. Saltar ou sair de uma plataforma encerra o deslize. Após pousar, o jogador pode voltar a deslizar enquanto corre.
- Pulo livre de 16 ticks (cerca de 0,53 s), com altura máxima aproximada de 0,82 unidade.
- Host 30 Hz, snapshots 15 Hz, inputs convidados 30 Hz. Entrada contínua neutralizada após 250 ms sem pacote novo. Heartbeat a cada 500 ms. Aviso de conexão após 1,5 s sem progresso e encerramento após 3 s.
- A capacidade de 2–4 inclui quem hospeda. Sala independente por instância. Apelido de 3–20 caracteres, nome da sala de 3–32.

## Impactos para eliminação

Cada célula indica impactos com a proteção inicial / sem a proteção, em uma região fixa, fora da janela de invulnerabilidade.

| Arma | Cabeça | Tronco | Membros |
|---|---:|---:|---:|
| Desert Eagle | 2 / 1 | 5 / 3 | 5 / 5 |
| AK47 | 4 / 3 | 11 / 7 | 10 / 10 |
| Faca | 2 / 2 | 4 / 2 | 4 / 4 |

O balanceamento inicial usa valores arcade. Cadência, alcance, mobilidade e geometrias complementam a tabela.

