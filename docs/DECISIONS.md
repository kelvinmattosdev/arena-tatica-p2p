# Decisões

- Geometria compartilhada para renderização e colisão. As escadas usam rampas de simulação com degraus visuais. Formas e sons procedurais mantêm a entrega independente de arquivos externos.
- Lobby em processo próprio. Vite faz proxy do WebSocket na mesma origem durante o desenvolvimento e a demonstração.
- A porta inicial da interface é 5185. A porta convencional 5173 estava ocupada por outro aplicativo do ambiente.
- A aplicação oferece acesso direto para LAN e recebe configuração de ICE do lobby. O segredo TURN é compartilhado apenas entre o sinalizador e o serviço TURN.
- Canais confiável e frequente com funções distintas. O host executa passo fixo monotônico com recuperação limitada. Um convidado com entrada antiga perde movimento sustentado automaticamente.
- Para inspeção de automação, o elemento da arena publica posição, tick e cor do jogador local com base no último snapshot recebido. Capturas de rede de testes são coletadas no canal real.
