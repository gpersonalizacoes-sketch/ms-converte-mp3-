# 🎵 Conversor de Áudio para MP3

Converte WAV, WMA, AAC, FLAC, OGG, M4A, OPUS, AIFF, AMR (e o áudio de vídeos MP4/MOV/MKV/WEBM) para **MP3** usando **FFmpeg.wasm**. Tudo roda **no navegador**: nenhum áudio é enviado para servidor.

## Requisitos

- **Node.js 18 ou mais recente**: <https://nodejs.org> (versão LTS)
- **Visual Studio Code** (opcional, recomendado)
- Navegador atualizado: Chrome, Edge, Firefox ou Safari
- Internet **somente no `npm install`** (para baixar o FFmpeg.wasm). Depois disso o conversor funciona offline.

## Passo a passo

1. Abra a pasta `conversor-mp3` no VS Code (**Arquivo → Abrir Pasta…**).
2. Abra o terminal integrado (**Terminal → Novo Terminal** ou `` Ctrl+` ``).
3. Instale as dependências:

   ```bash
   npm install
   ```

   Esse comando baixa `@ffmpeg/ffmpeg` e `@ffmpeg/core` e, em seguida, copia os arquivos para `public/vendor/` automaticamente (script `postinstall`). No fim deve aparecer **"FFmpeg.wasm pronto"**.

4. Inicie o servidor local:

   ```bash
   npm start
   ```

5. Abra no navegador: **<http://localhost:5173>**

Para usar outra porta: `PORT=8080 npm start` (no Windows PowerShell: `$env:PORT=8080; npm start`).

No VS Code também dá para rodar com **F5** ("Iniciar conversor") ou pelo menu **Terminal → Executar Tarefa → npm: start**.

> ⚠️ Não abra o `index.html` com duplo clique (`file://`). O FFmpeg.wasm usa Web Workers e módulos ES, que o navegador só permite quando a página vem de um servidor (`http://localhost`).

## Como testar todas as funcionalidades

| Funcionalidade | Como testar | Resultado esperado |
|---|---|---|
| Selecionar arquivo | Clique na área central ou no botão "Selecionar arquivos" | Abre o seletor; o arquivo aparece na lista com nome, formato e tamanho |
| Arrastar e soltar | Arraste um ou vários áudios para a área tracejada | A área fica roxa; os arquivos entram na lista |
| Opções de qualidade | Depois de adicionar arquivos | Aparecem 128 / 192 / 256 / 320 kbps (320 vem marcado) |
| Converter | Clique em **Converter para MP3** | Na primeira vez: "Carregando o motor de conversão…"; depois a barra de progresso avança com a % de cada arquivo |
| Conclusão | Espere terminar | Mensagem verde "Conversão concluída!" e item verde com tamanho do MP3 |
| Baixar | Clique em **Baixar MP3** | Baixa `nome-original.mp3` |
| Vários arquivos | Adicione 2 ou mais e converta | Convertidos em sequência; aparece **Baixar todos** |
| Trocar qualidade | Mude a qualidade depois de converter | Itens voltam para "Pronto para converter"; converta de novo |
| Cancelar | Clique em **Cancelar** durante a conversão | A conversão para; os itens restantes voltam a ficar pendentes |
| Remover item | Clique no **×** de um arquivo | Sai da lista |
| Limpar lista | Clique em **Limpar lista** | Lista apagada, volta à tela inicial |
| Arquivo inválido | Selecione um `.txt` ou `.pdf` | Mensagem vermelha "formato não suportado" |
| Arquivo corrompido | Renomeie um `.txt` para `.flac` e converta | Item vermelho: "Arquivo inválido ou corrompido" |
| Vídeo sem áudio | Converta um MP4 sem som | Item vermelho: "Este arquivo não possui nenhuma faixa de áudio" |
| Celular/tablet | DevTools (`F12`) → modo dispositivo, ou abra pelo celular na mesma rede | Layout em uma coluna, sem rolagem horizontal |

Para conferir o MP3 gerado: abra no player do computador, ou veja as propriedades do arquivo (a taxa de bits mostrada deve ser a escolhida).

## Estrutura

```
conversor-mp3/
├── public/                  # Tudo que o navegador carrega
│   ├── index.html           # Estrutura da página
│   ├── css/styles.css       # Visual (cores e tamanhos em variáveis no topo)
│   ├── js/
│   │   ├── app.js           # Interface: lista, botões, fila, mensagens
│   │   ├── converter.js     # FFmpeg.wasm: carregamento, conversão, erros
│   │   └── utils.js         # Formatos aceitos, limite de tamanho, formatação
│   ├── assets/favicon.svg
│   └── vendor/              # Gerado pelo npm install (FFmpeg.wasm), não editar
├── scripts/copy-ffmpeg.js   # Copia o FFmpeg de node_modules para public/vendor
├── server.js                # Servidor local sem dependências
├── package.json
└── .vscode/                 # Atalhos de execução no VS Code
```

## Qualidade do áudio

O comando usado (em `converter.js`) é:

```
ffmpeg -i entrada -map 0:a:0 -map_metadata 0 -c:a libmp3lame -b:a <taxa>k -compression_level 0 -id3v2_version 3 -write_xing 1 saida.mp3
```

- **LAME** com `compression_level 0`, o modo mais preciso do codificador.
- Taxa de amostragem original é mantida quando o MP3 a suporta (44,1/48 kHz); áudio de 96 kHz é convertido para 48 kHz (máximo do MP3).
- Áudio 5.1 é convertido para estéreo (MP3 suporta no máximo 2 canais).
- Título, artista, álbum etc. são preservados.
- Dica: para manter o máximo de fidelidade, use **320 kbps**. Converter um arquivo que já é de baixa qualidade (ex.: MP3 de 128 kbps) para 320 kbps não recupera a qualidade perdida.

## Como personalizar

- **Cores**: variáveis `--blue`, `--purple` etc. no topo de `css/styles.css`.
- **Formatos aceitos / limite de tamanho**: `SUPPORTED_EXTENSIONS` e `MAX_FILE_SIZE` em `js/utils.js` (também atualize o `accept` do `<input>` em `index.html`).
- **Qualidades**: adicione um `<label class="q-option">` em `index.html`; o valor é lido automaticamente.
- **Parâmetros do FFmpeg**: array `args` em `js/converter.js`.

## Publicar online

É um site estático: publique a pasta `public/` (já com `public/vendor/` gerado) em qualquer hospedagem estática (Netlify, Vercel, GitHub Pages, Cloudflare Pages). Requisitos: servir `.wasm` com o tipo `application/wasm` (as hospedagens citadas já fazem isso) e usar HTTPS.

## Problemas comuns

| Problema | Solução |
|---|---|
| "Não foi possível carregar o FFmpeg" | Rode `npm install` (ou `npm run setup`) e reinicie o `npm start`. Confira se existe `public/vendor/core/ffmpeg-core.wasm`. |
| `npm` não reconhecido | Instale o Node.js e reabra o VS Code. |
| Porta 5173 ocupada | `PORT=8080 npm start` |
| Arquivo muito grande trava | O WebAssembly tem memória limitada; o limite é 500 MB por arquivo. |
| Primeira conversão demora para começar | Normal: o motor (≈31 MB) é carregado uma vez e depois fica em cache. |
