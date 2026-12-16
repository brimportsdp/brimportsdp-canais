# BRIMPORTSDP CANAIS

App web (PWA) no estilo streaming, feito só com HTML, CSS e JavaScript puro. Roda em qualquer navegador, pode ser instalado no celular e hospedado de graça no GitHub Pages.

- Catálogo de filmes e séries com dados do **TMDB** (capas, sinopses, elenco, trailers).
- Canais de TV ao vivo, filmes e séries com **player próprio** (MP4, WebM, HLS e YouTube).
- Continuar assistindo, Minha Lista, busca, favoritos e configurações, tudo salvo no próprio navegador.

> ⚠️ **Posicionamento legal (importante)**
> O app **não traz nenhum canal, filme ou série pronto** e **não usa listas piratas**. O TMDB fornece só informações (metadados). Quem reproduz vídeo é você, cadastrando **apenas fontes que tem autorização para exibir**: conteúdo próprio, domínio público, licença expressa ou transmissão que o dono disponibiliza publicamente. O app não contorna DRM e não finge reprodução: se não há fonte cadastrada, ele avisa.

---

## 1. O que tem dentro

| Área | O que faz |
|---|---|
| Início | Destaques, continuar assistindo, minha lista, filmes e séries em alta, canais, lançamentos, gêneros |
| Filmes / Séries | Listas por categoria com paginação; detalhes com elenco, trailer e similares |
| Séries | Série > Temporada > Episódio > Player, marcar como visto, próximo episódio |
| Canais | Categorias, favoritos, busca local, status (online/offline) |
| Buscar | Busca com atraso (debounce), buscas recentes, filtro por tipo, pessoas |
| Player | MP4/WebM/HLS/YouTube, retomar de onde parou, velocidade, legendas, tela cheia, atalhos de teclado |
| Configurações | Chave do TMDB, cor de destaque, opções de reprodução, **cadastro de fontes autorizadas**, limpeza de dados, instalar app |

Atalhos do player: `Espaço`/`K` play/pause, `←`/`→` voltar/avançar 10 s, `↑`/`↓` volume, `M` mudo, `F` tela cheia, `C` legendas, `N` próximo episódio.

---

## 2. Estrutura de arquivos

```
BRIMPORTSDP-CANAIS/
├── index.html          página única (shell do app)
├── manifest.json       configuração do PWA
├── sw.js               service worker (cache do app e das imagens)
├── README.md
├── css/
│   ├── style.css       tema, componentes, player
│   └── responsive.css  ajustes de tela (celular, tablet, TV)
├── js/
│   ├── config.js       configurações e chave do TMDB
│   ├── utils.js        funções de apoio (DOM seguro, ícones, toasts)
│   ├── storage.js      LocalStorage (favoritos, progresso, ajustes)
│   ├── api.js          integração com o TMDB
│   ├── sources.js      fontes autorizadas (canais, filmes, episódios)
│   ├── ui.js           cards, carrosséis, hero, grades
│   ├── navigation.js   roteador (#/rotas)
│   ├── favorites.js    Minha Lista e Continuar assistindo
│   ├── catalog.js      início, filmes, detalhes, pessoas
│   ├── series.js       séries, temporadas, episódios
│   ├── channels.js     canais
│   ├── search.js       busca
│   ├── player.js       player de vídeo
│   ├── settings.js     configurações e painel de fontes
│   └── app.js          inicialização, PWA, instalação
├── data/
│   ├── channels.json   canais autorizados (vem vazio)
│   └── sources.json    fontes de filmes/séries (vem vazio)
└── assets/
    ├── logo.png        troque pela sua logo
    ├── favicon.png
    ├── icons/          ícones do PWA (192, 512, maskable, apple-touch)
    └── channels/       logos dos canais
```

### Diferenças em relação ao plano original (e por quê)

1. **Uma página só com rotas `#/...`, em vez de vários `pages/*.html`.** Evita recarregar a tela a cada clique, mantém o player e o estado estáveis e funciona no GitHub Pages sem configuração de servidor. A navegação (voltar, avançar, links) continua funcionando normalmente.
2. **Scripts clássicos compartilhando `window.BRI`, em vez de módulos ES.** Funciona abrindo por qualquer servidor simples e evita problemas de caminho/CORS com módulos. A ordem dos `<script>` no `index.html` importa: não reordene.
3. **Arquivos extras:** `utils.js`, `sources.js`, `ui.js`, `sw.js` e `data/sources.json`. Eles separam responsabilidades (segurança do DOM, fontes autorizadas, componentes visuais, cache offline).
4. **Tipo `youtube` adicionado** às fontes, usando o embed oficial (`youtube-nocookie.com`). Serve para conteúdo seu ou com permissão publicado no YouTube.
5. **Painel de fontes dentro do app** (Configurações), além dos arquivos JSON, para você cadastrar sem editar código. Cada cadastro exige o texto da licença e a confirmação de autorização.

---

## 3. Chave do TMDB (obrigatória para o catálogo)

1. Crie uma conta gratuita em <https://www.themoviedb.org>.
2. Acesse <https://www.themoviedb.org/settings/api> e peça uma chave (uso pessoal/não comercial).
3. Copie a **Chave da API** (32 caracteres) **ou** o **Token de Acesso de Leitura** (começa com `eyJ`). Os dois funcionam.
4. Coloque a chave de um destes jeitos:
   - **Pelo app (mais fácil):** Configurações > Conexão com o TMDB > cole > *Salvar* > *Testar*. Fica salva só no seu navegador.
   - **Para todos que abrirem o site:** abra `js/config.js` e cole entre as aspas de `TMDB_API_KEY: ''`.

**Aviso de segurança:** num site estático tudo é público, inclusive a chave. Use somente a chave de **leitura** do TMDB. Se não quiser expor a chave, crie um proxy (por exemplo, um Cloudflare Worker que adiciona a chave) e aponte `TMDB_BASE` em `js/config.js` para ele. Sem chave, o app mostra uma tela de configuração em vez de quebrar.

---

## 4. Abrir no seu computador

Abrir o `index.html` direto (duplo clique, `file://`) mostra a tela, mas o navegador bloqueia a leitura de `data/*.json` e o service worker. Use um servidor local:

```bash
# na pasta do projeto, escolha um:
python3 -m http.server 8080
# ou
npx serve .
```

Depois acesse <http://localhost:8080>. O service worker (modo instalável/offline) funciona em `localhost` e em `https`.

### Como testar rapidamente
1. Abra o app e confira a tela de boas-vindas (sem chave do TMDB).
2. Coloque a chave, teste, e veja a Início carregar com os carrosséis.
3. Abra um filme: deve aparecer "Sem fonte autorizada" (esperado, até você cadastrar uma).
4. Cadastre uma fonte de teste de sua propriedade (veja a seção 5) e clique em **Assistir**.
5. Pause no meio, saia e volte: deve aparecer em **Continuar assistindo** e retomar do mesmo ponto.

---

## 5. Cadastrar canais e fontes autorizadas

### Pelo app (recomendado)
Configurações > **Fontes autorizadas**. Há dois formulários:

- **Canal:** nome, categoria, endereço do stream, tipo e licença.
- **Filme/Série:** ID do TMDB (o número no fim do endereço da página, ex.: `themoviedb.org/movie/603` → `603`), endereço, tipo e licença. Para séries, informe também temporada e episódio.

Dica: na página de um filme/série sem fonte, o botão de cadastro já abre o formulário preenchido.

Os cadastros ficam só no seu navegador. Para publicar para todos: no fim da seção, baixe os botões **channels.json** e **sources.json** (eles juntam o que já está nos arquivos com o que você cadastrou) e substitua `data/channels.json` e `data/sources.json` no GitHub.

### Pelos arquivos
Modelo de canal em `data/channels.json` (copie o `_modelo`, preencha e coloque dentro de `channels`):

```json
{
  "id": "canal-001",
  "name": "Nome do Canal",
  "category": "Entretenimento",
  "logo": "assets/channels/logo-do-canal.png",
  "streamUrl": "https://exemplo.com/stream.m3u8",
  "streamType": "hls",
  "license": "Transmissão própria",
  "enabled": true
}
```

Filmes e séries em `data/sources.json` (a chave é o ID do TMDB; episódios usam `"TEMPORADAxEPISÓDIO"`):

```json
{
  "movies": {
    "603": { "url": "https://exemplo.com/filme.mp4", "type": "mp4", "license": "Conteúdo próprio" }
  },
  "series": {
    "1399": { "1x1": { "url": "https://exemplo.com/s01e01.m3u8", "type": "hls", "license": "Conteúdo próprio" } }
  }
}
```

Tipos aceitos: `mp4`, `webm`, `hls` (`.m3u8`) e `youtube`. Endereços precisam ser `https://` (`http://` só se o próprio site estiver em `http`). Endereços `javascript:` e semelhantes são recusados.

**Atenção:** o servidor do vídeo precisa permitir que o seu site o reproduza (CORS, principalmente para HLS). Se o vídeo abre em outra aba mas não no app, o problema costuma ser CORS no servidor do vídeo.

---

## 6. Trocar a logo

Substitua `assets/logo.png` (quadrada, fundo transparente; a atual tem 256×256) mantendo o mesmo nome. Para os ícones de instalação, troque também `assets/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` e `apple-touch-icon.png`, e `assets/favicon.png`.

---

## 7. Instalar como app (PWA)

Só funciona com o site em **https** (o GitHub Pages já é).

- **Android (Chrome):** menu ⋮ > *Instalar app* / *Adicionar à tela inicial*. Ou use o botão em Configurações > Instalar.
- **iPhone/iPad (Safari):** botão Compartilhar > *Adicionar à Tela de Início*.
- **Computador (Chrome/Edge):** ícone de instalar na barra de endereço.

**Limites do modo offline:** o app em si (telas) abre sem internet. Catálogo do TMDB, vídeos e canais **precisam de internet**: o app nunca guarda vídeos nem a resposta da API do TMDB. Imagens já vistas ficam em cache.

**YouTube:** o embed costuma exigir que o site esteja hospedado em https (ex.: GitHub Pages). Em `file://` ou em alguns ambientes de teste o YouTube pode recusar tocar.

**Atualizar o app instalado:** ao publicar mudanças, aumente `CACHE_VERSION` em `sw.js` (ex.: `v1.0.1`) para os usuários receberem a versão nova.

---

## 8. Publicar no GitHub Pages (passo a passo)

1. **Baixe** o ZIP do projeto e extraia numa pasta.
2. **Abra localmente** (seção 4) e confirme que carrega.
3. **Teste** o básico: início, um filme, busca e configurações.
4. **Coloque a chave do TMDB** em `js/config.js` (ou deixe vazio e cada pessoa cola a sua em Configurações).
5. **Crie uma conta** em <https://github.com> (grátis).
6. **Crie um repositório:** botão *New*, nome (ex.: `brimportsdp-canais`), marque *Public*, *Create repository*.
7. **Envie os arquivos:** *Add file > Upload files*, arraste **o conteúdo da pasta** (o `index.html` precisa ficar na raiz do repositório, junto de `css`, `js`, `data`, `assets`, `manifest.json` e `sw.js`) e clique em *Commit changes*.
8. **Ative o Pages:** *Settings > Pages > Build and deployment*, em *Source* escolha *Deploy from a branch*, branch `main`, pasta `/ (root)`, *Save*.
9. **Acesse** `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/` (leva de 1 a 3 minutos na primeira vez).
10. **Atualizar:** edite/envie os arquivos alterados no repositório e aumente `CACHE_VERSION` em `sw.js`. Se o app não mudar, feche e reabra ou limpe os dados do site.

Todos os caminhos do projeto são relativos, então funciona em subpasta (`/nome-do-repo/`) sem ajustes.

---

## 9. Segurança e privacidade

- Nada vindo da internet entra no HTML por `innerHTML`: o app monta a tela com funções seguras (anti-XSS). Nomes de canais com `<script>` aparecem como texto.
- Endereços de vídeo, legendas e logos são validados (`https`, sem `javascript:`).
- Dados salvos só no seu navegador (LocalStorage): favoritos, progresso, ajustes, fontes cadastradas e a chave do TMDB, se você a colocar em Configurações. Não há servidor, login nem rastreamento do app.
- Dados corrompidos no LocalStorage são ignorados sem quebrar o app. Em Configurações > "Seus dados neste aparelho" você apaga favoritos, histórico, progresso e cache.

---

## 10. Créditos e atribuição

Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. Os dados e imagens de filmes e séries são fornecidos pelo [The Movie Database](https://www.themoviedb.org). A atribuição também aparece no rodapé do app: **mantenha-a**.

HLS é reproduzido com [hls.js](https://github.com/video-dev/hls.js) (carregado sob demanda do CDN jsDelivr); o Safari usa o suporte nativo.

---

## 11. O que foi testado (e o que não foi)

### Testado de verdade (navegador real automatizado, TMDB simulado): 81 verificações, todas passaram
Rodei o app num navegador (Chromium) com uma API do TMDB **simulada** e vídeos de teste locais. Cobriu:

- tela inicial sem chave, chave errada e certa;
- carrosséis da Início, gêneros, favoritos, detalhes de filme com trailer;
- cadastro de fonte autorizada (exige licença e confirmação; `javascript:` recusado);
- player com vídeo **WebM**: play/pause, busca na barra, mudo, velocidade, salvar progresso, retomar;
- Continuar assistindo; séries com temporadas, episódios, marcar visto e próximo episódio;
- busca (menu e página, pessoas, vazio, recentes);
- canais: estado vazio, nomes com HTML (sem XSS), filtro de favoritos, status, fonte quebrada, canal inexistente;
- Minha Lista; configurações (tema, limpar dados, exportar);
- LocalStorage corrompido;
- service worker registrando e criando os caches;
- layout de celular (barra inferior, sem rolagem horizontal, player).

Houve apenas 2 erros de console, ambos esperados: o 401 do teste de chave errada e o 404 da fonte de vídeo quebrada de propósito.

### NÃO testado (confirme você ao publicar)
- **TMDB real:** as respostas reais, limites de uso e a chave verdadeira não foram usados nos testes. O tratamento de erros foi escrito conforme a documentação, mas confirme com a sua chave.
- **HLS / hls.js:** o CDN não estava acessível no ambiente de teste, então streams `.m3u8` **não foram reproduzidos**.
- **MP4 real e YouTube:** testei com WebM; o iframe do YouTube foi substituído por um stub nos testes.
- **Aparelhos reais:** iPhone, Android, TV. Só simulei a tela de celular no navegador.
- **Instalação do PWA** (aviso de instalar) e **uso offline** na prática.
- A revisão visual foi feita por capturas de tela, não por teste com pessoas.

Se algo não funcionar na sua máquina, anote a tela e a mensagem de erro: o app mostra mensagens claras em português para chave inválida, limite de uso, falta de internet e vídeo que não abre.

---

## 12. Licença

Código deste projeto: use e modifique à vontade. O conteúdo que você cadastrar é de sua responsabilidade: só publique o que você tem direito de exibir.
