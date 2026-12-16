/*
 * BRIMPORTSDP CANAIS — configuração
 * ---------------------------------------------------------------
 * CHAVE DA API DO TMDB
 *
 * Opção A (mais fácil, sem editar arquivos): abra o app, vá em
 *   Configurações > Conexão com o TMDB e cole a sua chave. Ela fica salva
 *   só no seu navegador.
 *
 * Opção B (vale para todos que abrirem o site): cole a chave abaixo,
 *   entre as aspas, em TMDB_API_KEY.
 *   Aceita os dois formatos que o TMDB oferece:
 *     - "Chave da API" (v3, 32 caracteres)
 *     - "Token de Acesso de Leitura da API" (v4, começa com eyJ...)
 *
 * IMPORTANTE: tudo que está num site estático é público. Use somente a
 * chave/token de LEITURA do TMDB (a que o próprio TMDB entrega no painel
 * de API). Nunca coloque aqui senhas ou chaves com poder de escrita.
 * Se quiser esconder a chave, use um proxy/backend (veja o README).
 *
 * Como obter a chave (gratuita): https://www.themoviedb.org/settings/api
 */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});

  BRI.config = {
    APP_NAME: 'BRIMPORTSDP CANAIS',
    VERSION: '1.0.0',

    // ---- cole sua chave aqui (opção B) ----
    TMDB_API_KEY: '',

    // Se você criar um proxy próprio para esconder a chave, aponte aqui
    // (ex.: 'https://meu-proxy.exemplo.workers.dev/3'). Deixe como está para usar o TMDB direto.
    TMDB_BASE: 'https://api.themoviedb.org/3',
    IMG_BASE: 'https://image.tmdb.org/t/p',

    LANGUAGE: 'pt-BR',
    REGION: 'BR',

    REQUEST_TIMEOUT_MS: 12000,
    CACHE_TTL_MS: 30 * 60 * 1000, // 30 min
    SEARCH_DEBOUNCE_MS: 400,
    SEARCH_MIN_CHARS: 2,

    HERO_ROTATE_MS: 9000,
    MAX_PROGRESS_ENTRIES: 400,
    MAX_HISTORY_ENTRIES: 150,
    COMPLETED_THRESHOLD: 0.95, // 95% = concluído
    MIN_RESUME_SECONDS: 5,     // abaixo disso não vale salvar/retomar

    // Chave efetiva: a salva nas Configurações vence a do arquivo.
    getApiKey() {
      let fromSettings = '';
      try {
        fromSettings = (BRI.storage && BRI.storage.getSettings().apiKey) || '';
      } catch (e) { /* ignore */ }
      return String(fromSettings || this.TMDB_API_KEY || '').trim();
    }
  };
})(window);
