# Arena Tática P2P

Deathmatch 3D de dois a quatro jogadores. O navegador do criador da sala calcula a partida. O lobby anuncia salas e negocia as conexões WebRTC. Os modelos, materiais, cenário e efeitos sonoros são procedurais.

## Rodar

Com Node.js 24 LTS e npm.

```sh
npm ci
npm run dev
```

Abra http://localhost:5185. Para jogar em dois dispositivos conectados à mesma rede, abra `http://IP-DO-COMPUTADOR:5185` em ambos. Compartilhe o endereço de rede ou copie o convite a partir de uma página aberta com esse endereço. No Windows, use `ipconfig` para descobrir o IPv4 da interface Wi-Fi ou Ethernet. Autorize somente a porta 5185 na rede privada se o firewall perguntar. Redes de convidados que isolam clientes podem impedir a descoberta ou o canal direto.

- `npm run dev:web` e `npm run lobby` iniciam os processos separadamente. A rota HTTP de saúde do lobby é `/health` na porta 8787.
- `npm run build && npm start` compila e roda os builds para uma demonstração local.
- `npm run lint && npm run typecheck && npm test` verifica estilo, tipos, núcleo e integração WebSocket.
- `npx playwright install chromium && npm run test:e2e` instala o Chromium gerenciado pelo Playwright e roda a suíte de navegador.

## GitHub e publicação

O GitHub Actions instala pelo lockfile, verifica tipos e lint, roda os testes, audita dependências de produção e testa a imagem Docker com dois navegadores conectados por WebRTC. Os relatórios locais em `artifacts/` são gerados pelos testes.

Na VPS, o Traefik termina o HTTPS e o contêiner serve a interface, o diagnóstico em `/health` e o sinalizador em `/ws`. Use a [stack do Portainer](deploy/portainer.swarm.yml) e siga o [guia de publicação](docs/DEPLOY.md) para publicar a imagem e verificar uma partida entre redes.

## Jogar

Escolha apelido e uniforme. Use **Criar partida** para hospedar e **Entrar na partida** para navegar pelas salas divulgadas. O segundo jogador inicia a contagem de cinco segundos. Com um jogador a arena fica em aquecimento. O menu da partida tem volume, mudo, qualidade, controles, placar, convite e saída. Quem hospeda deve manter a aba ativa durante a demonstração.

No desktop, WASD move, mouse olha, Espaço pula e Shift agacha. Toque e solte Ctrl para ativar ou desativar a corrida. Você também pode manter Ctrl pressionado enquanto se move, em qualquer ordem. Para segurar Ctrl e W juntos no Chrome, use a tela cheia pelo botão do jogo. Pressione C enquanto corre para deslizar. Use clique esquerdo para atacar, direito para mirar, R para recarregar, teclas 1/2/3 para escolher faca/pistola/fuzil, Tab para o placar e Esc para o menu. Clique ou toque na arena para autorizar o som e, no desktop, capturar o ponteiro.

No celular, jogue em paisagem. O joystick e **Correr** ficam à esquerda. À direita, segure e arraste **Atirar** para disparar e girar a câmera com o mesmo dedo. **Pular** e **Agachar** ficam junto à borda direita. O botão **Mirar** aparece com a Desert Eagle e a AK47. **Correr** ativa o avanço automático. Mover o joystick cancela essa corrida até tocar em **Correr** de novo. Toque em **Agachar** durante uma corrida no chão para deslizar. O dash pode ser usado de novo assim que o deslize termina ou assim que o jogador pousa e volta a correr após interrompê-lo com um pulo.

Vida, capacete e colete ficam embaixo. No arsenal do canto superior direito, os slots 1, 2 e 3 correspondem à Faca, Desert Eagle e AK47. Toque numa arma para equipá-la ou na arma equipada para recarregar. A recarga começa automaticamente quando o carregador esvazia. A contagem mostra os cartuchos do carregador e o símbolo ∞ indica reserva ilimitada. Ajuste a **Sensibilidade da câmera** de 25% a 250% no menu de pausa. A configuração vale para toque e mouse e fica salva neste navegador.

Você pode trocar de arma enquanto anda ou corre. Ao equipar outra arma, a mira fecha automaticamente. No celular, a assistência puxa para o peito de adversários próximos e visíveis, inclusive sem zoom. Arraste a câmera para cima para mirar na cabeça e para baixo para retomar o auxílio vertical.

Em rajadas longas, a arma sobe até o limite de recuo. O bico esquenta, a mira abre e os disparos se espalham. Solte **Atirar** para a arma esfriar e recuperar a precisão. O dano causado aparece acima do alvo em amarelo-claro. Acertos na cabeça aparecem em vermelho e animam a mira.

O aviso de eliminação mostra o nome do adversário e destaca quando o golpe final foi um headshot. Eliminações separadas por até oito segundos contam para a sequência. A coroa acima do líder em eliminações é visível através das paredes. Em caso de empate, ela segue a ordem do placar.

Toque em **Tela cheia** no menu inicial ou no ícone ao lado de **Menu** durante a partida. Se a barra de endereço continuar visível, abra a Arena como app pelo ícone da tela inicial. No Safari do iPhone, use **Compartilhar → Adicionar à Tela de Início** e ative **Abrir como App da Web**. [Guia da Apple](https://support.apple.com/pt-br/guide/iphone/iphea86e5236/ios)

No PC, entre em tela cheia pelo ícone ao lado de **Menu** para evitar que **Ctrl + W** feche a aba em navegadores com suporte à captura em origens seguras, como localhost e HTTPS. Se o navegador receber o atalho de fechamento durante uma partida, ele pode pedir confirmação. Para terminar a sessão normalmente, use **Menu → Sair**. [Keyboard Lock no Chrome](https://developer.chrome.com/docs/capabilities/web-apis/keyboard-lock)

No Chrome para Android, use **Instalar aplicativo**. Quando a instalação pelo botão estiver disponível, o navegador abre a confirmação. Para habilitar essa oferta no celular pela rede local, sirva a Arena por HTTPS confiável com o procedimento abaixo. [Critérios do Chrome para instalação](https://web.dev/articles/install-criteria)

## HTTPS, ICE e diagnóstico

Copie `.env.example` para `.env` se precisar configurar portas, origens ou ICE. O Vite encaminha `/ws` ao lobby em dev e preview. A stack de produção usa a mesma origem HTTPS para a interface e `/ws`. Em uma instalação com sinalizador em outro domínio, defina `VITE_LOBBY_URL` antes do build e configure `LOBBY_ORIGINS` com as origens HTTPS exatas da interface. Para desenvolvimento por IP, gere um certificado com SAN desse IP e instale a CA de desenvolvimento apenas nos dispositivos de teste, usando os mecanismos de confiança do sistema.

Exemplo de HTTPS em bancada com mkcert e Caddy. Substitua `192.168.0.64` pelo IPv4 do notebook. Execute no notebook e use o certificado público da CA, `rootCA.pem`, para habilitar a confiança no celular de teste.

```sh
mkcert -install
mkcert -cert-file arena-local.pem -key-file arena-local-key.pem 192.168.0.64
mkcert -CAROOT
```

```caddyfile
https://192.168.0.64:5443 {
  tls ./arena-local.pem ./arena-local-key.pem
  reverse_proxy 127.0.0.1:5185
}
```

Execute `npm run dev` e `caddy run --config Caddyfile` no notebook. No dispositivo de teste, instale `rootCA.pem` como certificado de autoridade pelo sistema e habilite confiança explícita se o sistema exigir. Abra `https://192.168.0.64:5443` e confirme que o certificado é reconhecido. Guarde as chaves privadas localmente e remova a confiança da CA de teste ao concluir.

Na rede local, comece sem servidores ICE externos. Entre redes, configure STUN para descoberta de endereços e TURN para retransmissão quando não houver rota direta. Para um TURN local de ensaio, copie `turnserver.conf.example` para `turnserver.conf`, configure realm, endereço externo quando aplicável e o mesmo segredo aleatório em `static-auth-secret` e `ICE_TURN_SECRET`. Aponte `ICE_TURN_URLS` para um endereço alcançável pelos jogadores. O perfil `docker compose --profile turn up` inicia lobby e TURN, enquanto a interface é servida pelo processo web. O sinalizador entrega apenas credenciais TURN temporárias. Em uso externo, configure coturn e firewall para o intervalo de relay e TLS de acordo com o ambiente.

Abra **Rede** no HUD para ver tick, idade do snapshot, rota ICE quando identificável, RTT do convidado até o host e tráfego da aplicação. Se as salas estiverem indisponíveis, verifique `/health` e o encaminhamento de `/ws`. Se a sala aparece mas falha ao conectar entre redes, confira o estado ICE, origens, firewall e configuração TURN. Para a qualidade gráfica, selecione **Baixa** no menu quando a carga do navegador afetar o jogo.

[Arquitetura](docs/ARCHITECTURE.md) · [Regras](docs/SPEC.md) · [Seminário](docs/SEMINAR.md) · [Testes](docs/TEST_REPORT.md)
