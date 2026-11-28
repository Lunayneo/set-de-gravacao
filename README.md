# Set de gravação

App web (PWA) para quem grava vídeos apresentando lugares: **planner de gravação + teleprompter**, para iPhone e tablet.
Ele carrega um roteiro com falas, takes, regras e informações, mostra cada fala como teleprompter e ajuda a controlar o que já foi gravado (tentativas, ★ melhor tentativa, "Gravado", checklist de takes, notas).
O app não grava vídeo: grave com a câmera que preferir e use o app para ler e organizar.

**Privacidade:** nenhum roteiro fica neste repositório. O app começa vazio; roteiros, progresso e notas ficam só no aparelho (IndexedDB). Use **Backup** para guardar uma cópia no Arquivos/iCloud.

## Como usar
1. Abra o endereço do app no **Safari** (iPhone ou iPad).
2. Toque em **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra pelo ícone. Toque em **Carregar roteiro** e cole o texto (ou escolha um `.txt`).

No tablet, o teleprompter ocupa a tela inteira e funciona na vertical ou na horizontal. A letra vai até 140 px (A+).

## Controle remoto Bluetooth (ou teclado)
No teleprompter, um controle pareado que funcione como teclado comanda o app:

| Tecla | Ação |
|---|---|
| Espaço, Enter, Play/Pausa | rolar / pausar |
| → ou Page Down | próxima fala |
| ← ou Page Up | fala anterior |
| ↑ / ↓ | mais rápido / mais devagar |
| + / − | letra maior / menor |
| Esc | sair |

Cada tecla recebida aparece rapidamente na tela. O botão OK/centro do controle também rola/pausa (nomes comuns: Select, OK, Enter). Se chegar uma tecla desconhecida, o app mostra botões para escolher o que ela faz (Rolar/Pausar, Próxima, Anterior), e a escolha fica guardada. Botões de volume não chegam ao Safari.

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
Ao publicar mudanças, aumente `VERSAO` em `sw.js` e `VERSAO_APP` em `app.js` (a versão aparece nas telas).
