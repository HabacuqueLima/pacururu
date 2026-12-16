# PACURURU

Jogo de ação e navegação fluvial inspirado nos arcades de voo com rolagem vertical, como River Raid.

## Protótipo atual

- Rio com curvas e largura variável.
- Avião controlado pelo jogador.
- Margens que causam colisão.
- Barcos e helicópteros inimigos.
- Disparos e pontuação por destruição.
- Pontes que precisam ser destruídas antes da travessia.
- Combustível que diminui durante o voo e tanques para reabastecimento.
- Três vidas, recorde local e efeitos sonoros simples.
- Teclado e controles por toque.

## Controles

- Setas ou WASD: pilotar.
- Espaço: atirar.
- P: pausar / continuar.
- Em telas sensíveis ao toque: use os botões na parte inferior ou arraste o dedo sobre a área do jogo.

## Estrutura

- `index.html`: interface e HUD.
- `style.css`: aparência e layout responsivo.
- `game.js`: mecânica, desenho provisório e áudio.
- `assets/`: espaço para as ilustrações originais que serão enviadas.

Os desenhos atuais são formas temporárias. As funções `drawPlayer`, `drawEnemy` e `drawBridge` estão separadas para facilitar a substituição pelas artes definitivas.

## Publicação

O GitHub Actions publica o conteúdo de `main` no GitHub Pages. Em **Settings → Pages**, selecione **GitHub Actions** como origem de publicação.
