# Set de gravação

App web para iPhone (PWA) para quem grava vídeos apresentando lugares: carrega um roteiro, mostra a fala como teleprompter e grava com a câmera frontal.

**Privacidade:** nenhum roteiro fica neste repositório. O app começa vazio; roteiros, progresso e notas ficam só no aparelho (IndexedDB). Use **Backup** para guardar uma cópia no Arquivos/iCloud.

## Como usar no iPhone
1. Abra o endereço do app no **Safari**.
2. Toque em **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra pelo ícone. Toque em **Carregar roteiro** e cole o texto (ou escolha um `.txt`).

## Qualidade do vídeo
Na tela Gravar, toque no selo ⚙ (canto de cima) para escolher resolução (720p, 1080p, 4K), taxa de bits (5 a 50 Mbps), formato (Automático ou H.264 High; HEVC foi retirado porque congelava a imagem) e se a imagem aparece durante a gravação. Atalhos: Máximo (4K · 30 · 50), Equilibrado (1080p · 30 · 30), Leve (720p · 30 · 8). Padrão: Máximo. Sempre 30 fps; cores e exposição ficam no automático do iPhone. Quando o iPhone permite, dá para escolher o modo de energia da câmera. O selo de fps mostra os quadros reais da câmera.

## Formato do roteiro
```
# Nome do local
> Regra de filmagem (uma por linha)
= Rótulo: valor
## Rótulo da fala | indicação de imagem
Texto da fala (uma ou mais linhas, até o próximo marcador)
- [externa] descrição do take
- [interna] descrição do take
```
- Cada local começa com `# `. Um texto pode ter vários locais.
- `=` são informações (endereço, horário, preço, como chegar…).
- Linhas em branco fora das falas são ignoradas.

## Arquivos
`index.html`, `app.css`, `app.js` (telas), `prompter.js` (teleprompter), `parser.js` (leitor do roteiro), `db.js` (armazenamento), `sw.js` (funciona sem internet), `manifest.webmanifest`, `icons/`.
Sem build: são arquivos estáticos publicados pelo GitHub Pages (branch `main`, pasta raiz).
Ao publicar mudanças, aumente `VERSAO` em `sw.js` e `VERSAO_APP` em `app.js` (aparece no rodapé do Início).
