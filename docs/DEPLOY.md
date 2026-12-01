# Publicar a Arena Tática P2P

## Primeiro envio ao GitHub

Em um clone novo ou nesta pasta, com Node.js 24 LTS, rode `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` e `npm run build`. O arquivo `package-lock.json` precisa entrar no commit. Variáveis locais, chaves, builds e relatórios de teste são ignorados pelo Git. Os caminhos de evidências no relatório de testes apontam para arquivos gerados localmente.

Se a pasta ainda estiver sem Git, execute `git init -b main`. Crie um repositório vazio com a visibilidade desejada e então rode os comandos abaixo, usando o endereço real do repositório.

```sh
git add .
git diff --cached --stat
git commit -m "Publica Arena Tática P2P"
git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
git push -u origin main
```

## Construir e testar a imagem

```sh
docker build -t arena-tatica-p2p:local .
docker run --rm -p 127.0.0.1:8080:8080 -e LOBBY_ORIGINS=http://127.0.0.1:8080 arena-tatica-p2p:local
```

Abra `http://127.0.0.1:8080` e crie uma sala. Entre por outra janela com sessão isolada. O teste automatizado a seguir repete a conexão com dois contextos de navegador e verifica a sincronização de um salto por WebRTC.

```sh
npm ci
npx playwright install chromium
ARENA_TEST_PRODUCTION_URL=http://127.0.0.1:8080 npm run test:e2e -- tests/e2e/multiplayer.spec.ts -g 'sincroniza o salto'
```

No PowerShell, defina `$env:ARENA_TEST_PRODUCTION_URL = 'http://127.0.0.1:8080'` antes do comando `npm run test:e2e`. Para rodar a suíte inteira depois, remova a variável com `Remove-Item Env:ARENA_TEST_PRODUCTION_URL`. Alguns cenários usam módulos de teste servidos pelo Vite em desenvolvimento.

## Enviar a imagem ao registry

Execute em uma máquina com Docker e acesso ao registry. Se usar `127.0.0.1:5000`, execute no servidor que hospeda o registry local e verifique se o nó do Swarm que vai rodar a Arena consegue acessá-lo nesse endereço. Os comandos abaixo pressupõem que esse registry já está configurado no Docker.

```sh
docker build -t 127.0.0.1:5000/arena-tatica-p2p:1.0.0 .
docker push 127.0.0.1:5000/arena-tatica-p2p:1.0.0
```

Ao compilar em máquina com arquitetura diferente da VPS, use `docker buildx build --platform linux/arm64 -t IMAGEM --push .` para uma VPS ARM64, ou `linux/amd64` para x86-64. Um builder que suporte ambas também aceita `--platform linux/amd64,linux/arm64`. Use o digest informado no push para configurar o Portainer. [Docker Buildx](https://docs.docker.com/build/building/multi-platform/)

## Deploy no Portainer

A configuração usa Docker Swarm, uma rede overlay externa compartilhada com o Traefik v3.2.2 ou posterior e um registro DNS apontado para o proxy. O exemplo usa `OracleGeneralNetwork`, o nó `OracleServer`, o entrypoint `websecure` e o resolvedor TLS `letsencrypt`. As variáveis abaixo permitem adaptar esses nomes à VPS. [Traefik com Swarm](https://doc.traefik.io/traefik/reference/routing-configuration/other-providers/swarm/)

Se a VPS usa uma versão anterior à 3.2.2, use a chave `traefik.docker.network` no lugar de `traefik.swarm.network`, como na stack de referência. [Mudança das labels do Swarm](https://doc.traefik.io/traefik/migrate/v3/#swarm-provider-label-updates)

Em **Stacks → Add stack**, no ambiente Swarm, use o editor para colar [portainer.swarm.yml](../deploy/portainer.swarm.yml). Defina as variáveis em **Environment variables**, selecione o registry no Portainer se ele exigir autenticação e clique em **Deploy the stack**. [Stacks no Portainer](https://docs.portainer.io/user/docker/stacks/add)

| Variável | Valor |
| --- | --- |
| `ARENA_IMAGE` | Obrigatória. Referência publicada, preferencialmente `127.0.0.1:5000/arena-tatica-p2p@sha256:<digest>`. |
| `ARENA_HOST` | Obrigatória. Domínio público da Arena, por exemplo `arena.example.org`, sem protocolo, porta ou barra. |
| `ARENA_NODE` | Padrão `OracleServer`. Nome do nó que vai rodar o serviço. |
| `TRAEFIK_NETWORK` | Padrão `OracleGeneralNetwork`. Rede overlay já usada pelo Traefik. |
| `TRAEFIK_ENTRYPOINT` | Padrão `websecure`. |
| `TRAEFIK_CERTRESOLVER` | Padrão `letsencrypt`. |
| `ICE_STUN_URLS` | Opcional. URLs STUN separadas por vírgula. |
| `ICE_TURN_URLS` | Opcional. URLs TURN alcançáveis pelos jogadores. |
| `ICE_TURN_SECRET` | Necessário com TURN. Use o segredo compartilhado com o coturn e mantenha o valor nas variáveis do ambiente do Portainer. Administradores do Swarm podem inspecionar esse valor. |
| `ICE_TURN_TTL` | Validade das credenciais temporárias, em segundos. Padrão `3600`. |

O Traefik encaminha a interface, `/health` e o WebSocket `/ws` pela porta interna 8080. A stack autoriza WebSocket apenas da origem HTTPS do domínio configurado. O serviço usa uma réplica porque a lista de salas fica em memória. Atualizações reiniciam o sinalizador e limpam a lista de salas. Programe atualizações fora das partidas. [WebSocket no Traefik](https://doc.traefik.io/traefik/master/user-guides/websocket/)

## Conferir após o deploy

1. Abra o domínio por HTTPS e confira se `/health` responde `{"ok":true}`.
2. Crie uma sala e entre pelo celular em 4G/5G ou por outra rede. Confira a troca de estado durante a partida e a rota ICE no painel **Rede**.
3. Se a sala aparecer e a conexão entre redes travar, confira a configuração do STUN e do TURN. TURN é necessário para atender redes que bloqueiam uma conexão direta. O TLS do site e o WebSocket do sinalizador passam pelo Traefik. Os dados da partida seguem por WebRTC direto ou pelo TURN configurado.

Para atualizar, publique outra imagem, mude `ARENA_IMAGE` para o novo digest e atualize a stack. Para voltar à versão anterior, use o digest anterior.
