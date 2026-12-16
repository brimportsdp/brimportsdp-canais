/* settings.js — Configurações: chave do TMDB, aparência, reprodução, fontes autorizadas (painel do
 * administrador), dados locais e informações do app.
 * Não há login: o painel de fontes grava neste navegador. Para publicar para todos, exporte os JSON. */
(function (global) {
  'use strict';
  const BRI = (global.BRI = global.BRI || {});
  const { h, icon, clear, toast, downloadJSON } = BRI.utils;
  const ui = BRI.ui;
  const S = () => BRI.storage;

  const ACCENTS = [['amber', 'Âmbar', '#ffb020'], ['violet', 'Violeta', '#9b6bff'], ['teal', 'Turquesa', '#22d3b6'], ['red', 'Vermelho', '#ff4d5e'], ['blue', 'Azul', '#4da3ff']];

  /* ---------- helpers de formulário ---------- */
  function section(id, title, desc, ...children) {
    return h('section', { class: 'set-section', id }, h('h2', { class: 'set-title' }, title), desc ? h('p', { class: 'set-desc' }, desc) : null, children);
  }
  function field(id, label, control, hint) {
    return h('div', { class: 'field' }, h('label', { for: id }, label), control, hint ? h('p', { class: 'hint' }, hint) : null);
  }
  function select(id, options, value, onChange) {
    const el = h('select', { class: 'select', id }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
    if (onChange) el.addEventListener('change', () => onChange(el.value));
    return el;
  }
  function toggle(id, label, desc, checked, onChange) {
    const input = h('input', { type: 'checkbox', id, checked: !!checked });
    input.addEventListener('change', () => onChange(input.checked));
    return h('label', { class: 'switch', for: id }, input, h('span', { class: 'switch-ui', 'aria-hidden': 'true' }),
      h('span', { class: 'switch-text' }, h('strong', null, label), desc ? h('small', null, desc) : null));
  }
  function message() { return h('p', { class: 'form-msg', role: 'status' }); }
  function say(el, text, kind) { el.textContent = text; el.className = 'form-msg' + (kind ? ' ' + kind : ''); }

  /* ---------- TMDB ---------- */
  function tmdbSection() {
    const stored = S().getSettings().apiKey;
    const fromFile = !!BRI.config.TMDB_API_KEY;
    const input = h('input', {
      class: 'input', id: 'set-key', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: 'Chave (v3) ou token de leitura (v4)', value: stored
    });
    const eye = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Mostrar ou ocultar a chave', onClick: () => { input.type = input.type === 'password' ? 'text' : 'password'; } }, icon('info'));
    const msg = message();
    const saveBtn = h('button', { class: 'btn btn-primary', type: 'button' }, 'Salvar e testar');
    const removeBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, 'Remover chave');

    saveBtn.addEventListener('click', async () => {
      const key = input.value.trim();
      if (!key) { say(msg, 'Cole a chave primeiro.', 'err'); return; }
      saveBtn.disabled = true;
      say(msg, 'Testando a chave…');
      const prev = S().getSettings().apiKey;
      S().saveSettings({ apiKey: key });
      BRI.api.clearCache();
      try {
        await BRI.api.testKey();
        say(msg, 'Chave aceita pelo TMDB. Tudo certo!', 'ok');
      } catch (err) {
        S().saveSettings({ apiKey: prev });
        say(msg, BRI.api.friendly(err), 'err');
      } finally { saveBtn.disabled = false; }
    });
    removeBtn.addEventListener('click', () => {
      S().saveSettings({ apiKey: '' });
      BRI.api.clearCache();
      input.value = '';
      say(msg, fromFile ? 'Chave removida deste navegador. O app voltou a usar a chave do arquivo js/config.js.' : 'Chave removida.', 'ok');
    });

    return section('tmdb', 'Conexão com o TMDB',
      'O catálogo (capas, sinopses, elenco, temporadas) vem da API do TMDB. A chave fica salva só neste navegador.',
      field('set-key', 'Chave da API ou token de leitura', h('div', { class: 'input-row' }, input, eye),
        fromFile ? 'Também há uma chave definida em js/config.js; a que você salvar aqui tem prioridade neste navegador.' : 'Gratuita em themoviedb.org/settings/api (uso pessoal).'),
      h('div', { class: 'btn-row' }, saveBtn, removeBtn), msg);
  }

  /* ---------- aparência ---------- */
  function appearanceSection() {
    const cur = S().getSettings().accent;
    const wrap = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Cor de destaque' });
    ACCENTS.forEach(([v, label, color]) => {
      const b = h('button', {
        class: 'swatch' + (v === cur ? ' active' : ''), type: 'button', role: 'radio', 'aria-checked': v === cur ? 'true' : 'false',
        'aria-label': label, title: label, style: { background: color },
        onClick: () => {
          S().saveSettings({ accent: v });
          Array.from(wrap.children).forEach((x) => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
        }
      }, icon('check'));
      wrap.appendChild(b);
    });
    return section('look', 'Aparência', 'Escolha a cor de destaque do app.', wrap);
  }

  /* ---------- reprodução ---------- */
  function playbackSection() {
    const s = S().getSettings();
    return section('playback', 'Reprodução', null,
      toggle('set-next', 'Tocar o próximo episódio automaticamente', 'Mostra uma contagem de 8 segundos ao final, quando o próximo episódio tem fonte autorizada.', s.autoplayNext, (v) => S().saveSettings({ autoplayNext: v })),
      toggle('set-rm', 'Tirar concluídos de “Continue assistindo”', 'Títulos que você terminou deixam de aparecer na seção.', s.removeCompleted, (v) => S().saveSettings({ removeCompleted: v })),
      toggle('set-subs', 'Ligar legendas automaticamente', 'Quando a fonte tiver legendas.', s.subtitlesDefault, (v) => S().saveSettings({ subtitlesDefault: v })),
      field('set-q', 'Qualidade preferida', select('set-q', [['auto', 'Automática'], ['high', 'Mais alta'], ['low', 'Mais baixa (economiza dados)']], s.defaultQuality, (v) => S().saveSettings({ defaultQuality: v })), 'Vale para fontes HLS que oferecem mais de uma qualidade.'),
      field('set-ss', 'Tamanho da legenda', select('set-ss', [['sm', 'Pequeno'], ['md', 'Médio'], ['lg', 'Grande']], s.subtitleSize, (v) => S().saveSettings({ subtitleSize: v }))));
  }

  /* ---------- fontes autorizadas (admin) ---------- */
  function sourcesSection(ctx, query) {
    const typeOptions = [['', 'Detectar pelo endereço']].concat(BRI.sources.TYPES.map((t) => [t, BRI.sources.TYPE_LABEL[t]]));
    let tab = 'channel';
    const prefill = { kind: 'movie', id: '', season: '', episode: '' };
    const add = query.add || '';
    if (add === 'channel') tab = 'channel';
    else {
      const m = /^(movie|tv):(\d+)(?::(\d+):(\d+))?$/.exec(add);
      if (m) {
        tab = 'title';
        prefill.kind = m[1] === 'movie' ? 'movie' : 'episode';
        prefill.id = m[2]; prefill.season = m[3] || ''; prefill.episode = m[4] || '';
      }
    }

    const holder = h('div', { class: 'admin-form-holder' });
    const listHolder = h('div', { class: 'admin-list' });

    const consent = (id) => h('label', { class: 'check', for: id }, h('input', { type: 'checkbox', id, required: true }),
      h('span', null, 'Confirmo que tenho autorização para transmitir/exibir esta fonte.'));

    function channelForm() {
      const f = {
        name: h('input', { class: 'input', id: 'ch-name', required: true, maxlength: '80', placeholder: 'Ex.: Minha TV' }),
        cat: select('ch-cat', BRI.sources.CATEGORIES.map((c) => [c, c]), 'Entretenimento'),
        url: h('input', { class: 'input', id: 'ch-url', type: 'url', required: true, placeholder: 'https://…/stream.m3u8', inputmode: 'url', autocomplete: 'off' }),
        type: select('ch-type', typeOptions, ''),
        logo: h('input', { class: 'input', id: 'ch-logo', placeholder: 'https://… ou assets/channels/logo.png (opcional)', autocomplete: 'off' }),
        lic: h('input', { class: 'input', id: 'ch-lic', required: true, maxlength: '200', placeholder: 'Ex.: transmissão própria; licença CC-BY' })
      };
      const ok = consent('ch-ok');
      const msg = message();
      const form = h('form', { class: 'admin-form', novalidate: true, onSubmit: (e) => {
        e.preventDefault();
        if (!ok.querySelector('input').checked) { say(msg, 'Marque a confirmação de autorização.', 'err'); return; }
        if (!f.lic.value.trim()) { say(msg, 'Descreva a autorização no campo “Autorização / licença”.', 'err'); return; }
        const r = BRI.sources.addLocalChannel({ name: f.name.value, category: f.cat.value, url: f.url.value, type: f.type.value, logo: f.logo.value, license: f.lic.value });
        if (!r.ok) { say(msg, r.error, 'err'); return; }
        toast('Canal adicionado. Ele aparece em Canais.', { type: 'ok' });
        form.reset(); say(msg, 'Canal adicionado.', 'ok'); paintList();
      } },
      field('ch-name', 'Nome do canal *', f.name), field('ch-cat', 'Categoria', f.cat),
      field('ch-url', 'Endereço do stream *', f.url, 'Use https://. Formatos: HLS (.m3u8), MP4, WebM ou link do YouTube.'),
      field('ch-type', 'Formato', f.type), field('ch-logo', 'Logo', f.logo), field('ch-lic', 'Autorização / licença *', f.lic),
      ok, h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, icon('plus'), 'Adicionar canal')), msg);
      return form;
    }

    function titleForm() {
      const kindSel = select('ts-kind', [['movie', 'Filme'], ['episode', 'Episódio de série']], prefill.kind);
      const f = {
        id: h('input', { class: 'input', id: 'ts-id', type: 'number', min: '1', required: true, inputmode: 'numeric', placeholder: 'Ex.: 603', value: prefill.id }),
        season: h('input', { class: 'input', id: 'ts-s', type: 'number', min: '0', inputmode: 'numeric', placeholder: '1', value: prefill.season }),
        episode: h('input', { class: 'input', id: 'ts-e', type: 'number', min: '1', inputmode: 'numeric', placeholder: '1', value: prefill.episode }),
        url: h('input', { class: 'input', id: 'ts-url', type: 'url', required: true, placeholder: 'https://…/arquivo.mp4', inputmode: 'url', autocomplete: 'off' }),
        type: select('ts-type', typeOptions, ''),
        sub: h('input', { class: 'input', id: 'ts-sub', type: 'url', placeholder: 'https://…/legenda.vtt (opcional)', autocomplete: 'off' }),
        lic: h('input', { class: 'input', id: 'ts-lic', required: true, maxlength: '200', placeholder: 'Ex.: domínio público; conteúdo próprio' })
      };
      const epRow = h('div', { class: 'field-row' }, field('ts-s', 'Temporada', f.season), field('ts-e', 'Episódio', f.episode));
      const paintKind = () => { epRow.hidden = kindSel.value !== 'episode'; };
      kindSel.addEventListener('change', paintKind);
      paintKind();
      const ok = consent('ts-ok');
      const msg = message();
      const form = h('form', { class: 'admin-form', novalidate: true, onSubmit: (e) => {
        e.preventDefault();
        if (!ok.querySelector('input').checked) { say(msg, 'Marque a confirmação de autorização.', 'err'); return; }
        if (!f.lic.value.trim()) { say(msg, 'Descreva a autorização no campo “Autorização / licença”.', 'err'); return; }
        const subs = f.sub.value.trim() ? [{ url: f.sub.value.trim(), label: 'Português', lang: 'pt' }] : [];
        const r = BRI.sources.addLocalTitleSource({
          kind: kindSel.value, tmdbId: f.id.value, season: f.season.value, episode: f.episode.value,
          url: f.url.value, type: f.type.value, license: f.lic.value, subtitles: subs
        });
        if (!r.ok) { say(msg, r.error, 'err'); return; }
        toast('Fonte adicionada. O botão Assistir já funciona nesse título.', { type: 'ok' });
        f.url.value = ''; f.sub.value = ''; say(msg, 'Fonte adicionada.', 'ok'); paintList();
      } },
      field('ts-kind', 'Tipo', kindSel),
      field('ts-id', 'ID do título no TMDB *', f.id, 'É o número no endereço da página: themoviedb.org/movie/603 → 603.'),
      epRow,
      field('ts-url', 'Endereço do vídeo *', f.url, 'Use https://. Formatos: MP4, WebM, HLS (.m3u8) ou link do YouTube.'),
      field('ts-type', 'Formato', f.type), field('ts-sub', 'Legenda (.vtt)', f.sub), field('ts-lic', 'Autorização / licença *', f.lic),
      ok, h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, icon('plus'), 'Adicionar fonte')), msg);
      return form;
    }

    function paintForm() {
      clear(holder);
      holder.appendChild(tab === 'channel' ? channelForm() : titleForm());
    }

    function paintList() {
      clear(listHolder);
      const items = BRI.sources.listLocal();
      listHolder.appendChild(h('h3', { class: 'set-sub' }, `Cadastradas neste aparelho (${items.length})`));
      if (!items.length) { listHolder.appendChild(h('p', { class: 'hint' }, 'Nada cadastrado aqui ainda.')); return; }
      items.forEach((it) => {
        const actions = [];
        if (it.kind === 'channel') {
          const ch = BRI.sources.getChannel(it.id);
          actions.push(h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onClick: () => { BRI.sources.setLocalChannelEnabled(it.id, !(ch && ch.enabled)); paintList(); } }, ch && ch.enabled ? 'Desativar' : 'Ativar'));
        }
        actions.push(h('button', {
          class: 'btn btn-sm btn-ghost danger', type: 'button', 'aria-label': `Remover ${it.label}`,
          onClick: async () => {
            if (!(await BRI.utils.confirm(`Remover “${it.label}” deste aparelho?`, { okLabel: 'Remover' }))) return;
            if (it.kind === 'channel') BRI.sources.removeLocalChannel(it.id);
            else BRI.sources.removeLocalTitleSource(it.kind, it.id, it.season, it.episode);
            paintList();
          }
        }, icon('trash')));
        listHolder.appendChild(h('div', { class: 'admin-item' },
          h('div', { class: 'admin-item-main' }, h('strong', null, it.label), h('span', null, [it.detail, it.license].filter(Boolean).join(' · '))),
          h('div', { class: 'admin-item-actions' }, actions)));
      });
    }

    const tabs = ui.chips([{ value: 'channel', label: 'Canais' }, { value: 'title', label: 'Filmes e séries' }], tab, (v) => { tab = v; paintForm(); }, 'Tipo de fonte');

    const exportBox = h('div', { class: 'export-box' },
      h('h3', { class: 'set-sub' }, 'Publicar para todos'),
      h('p', { class: 'hint' }, 'O cadastro acima vale só neste navegador. Para valer para todos que abrirem o site, baixe os arquivos abaixo (já unidos com o que está no repositório) e substitua data/channels.json e data/sources.json no GitHub.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => downloadJSON('channels.json', BRI.sources.exportAll().channels) }, icon('download'), 'channels.json'),
        h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => downloadJSON('sources.json', BRI.sources.exportAll().sources) }, icon('download'), 'sources.json')));

    paintForm();
    paintList();

    const el = section('sources', 'Fontes autorizadas',
      'Aqui o administrador cadastra canais, filmes e episódios que tem direito de exibir (conteúdo próprio, domínio público ou licença expressa). O app não reproduz nada que não esteja cadastrado e não contorna DRM nem bloqueios.',
      h('div', { class: 'notice' }, icon('info'), h('div', null, h('strong', null, 'Sem login'), h('p', null, 'Este painel não tem senha: ele só grava neste aparelho. Quem pode alterar o que vale para todos é quem controla os arquivos do repositório.'))),
      tabs, holder, listHolder, exportBox);

    if (add) {
      setTimeout(() => {
        if (!ctx.alive) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const target = el.querySelector(tab === 'title' ? '#ts-url' : '#ch-name');
        if (target) target.focus({ preventScroll: true });
      }, 120);
    }
    return el;
  }

  /* ---------- dados ---------- */
  function dataSection() {
    const row = (label, desc, fn, okMsg) => h('div', { class: 'data-row' },
      h('div', null, h('strong', null, label), h('small', null, desc)),
      h('button', { class: 'btn btn-sm btn-ghost danger', type: 'button', onClick: async () => {
        if (!(await BRI.utils.confirm(`${label}? Essa ação não pode ser desfeita.`, { okLabel: 'Limpar' }))) return;
        fn();
        toast(okMsg, { type: 'ok' });
      } }, icon('trash'), 'Limpar'));
    return section('data', 'Seus dados neste aparelho', 'Tudo fica no navegador (LocalStorage). Nada é enviado a servidores.',
      row('Limpar Minha Lista', 'Filmes, séries e canais favoritos.', () => S().clearFavorites(), 'Minha Lista limpa.'),
      row('Limpar histórico', 'Lista do que você já assistiu.', () => S().clearHistory(), 'Histórico limpo.'),
      row('Limpar progresso', 'Continue assistindo e episódios marcados como assistidos.', () => S().clearProgress(), 'Progresso limpo.'),
      row('Limpar cache do catálogo', 'Força baixar capas e listas de novo.', () => BRI.api.clearCache(), 'Cache limpo.'),
      row('Apagar fontes cadastradas aqui', 'Canais e fontes adicionados neste navegador.', () => { S().saveLocalChannels([]); S().saveLocalSources({}); }, 'Fontes locais apagadas.'));
  }

  /* ---------- sobre ---------- */
  function aboutSection() {
    const installSlot = h('div', { class: 'btn-row' });
    function paintInstall() {
      clear(installSlot);
      if (BRI.app.isStandalone()) { installSlot.appendChild(h('p', { class: 'hint' }, 'O app já está instalado neste aparelho.')); return; }
      if (BRI.app.canInstall()) installSlot.appendChild(h('button', { class: 'btn btn-primary', type: 'button', onClick: async () => { await BRI.app.install(); paintInstall(); } }, icon('download'), 'Instalar app'));
    }
    paintInstall();
    global.addEventListener('bri:installable', paintInstall, { once: true });

    const faq = (q, ...a) => h('details', { class: 'faq' }, h('summary', null, q), h('div', { class: 'faq-body' }, a));
    return section('about', 'Sobre', null,
      h('p', { class: 'about-line' }, h('strong', null, BRI.config.APP_NAME), ` · versão ${BRI.config.VERSION}`),
      h('p', { class: 'hint' }, S().persistent ? 'Armazenamento local ativo.' : 'Atenção: este navegador bloqueou o armazenamento local; favoritos e progresso valem só até fechar a aba.'),
      installSlot,
      faq('Como instalar no celular ou computador',
        h('p', null, 'Android/Chrome: menu ⋮ > “Instalar app” ou “Adicionar à tela inicial”.'),
        h('p', null, 'iPhone/Safari: botão Compartilhar > “Adicionar à Tela de Início”.'),
        h('p', null, 'Computador (Chrome/Edge): ícone de instalar na barra de endereço. A instalação só aparece quando o site é aberto por HTTPS (ex.: GitHub Pages).')),
      faq('Como funcionam as fontes de reprodução',
        h('p', null, 'O catálogo vem do TMDB, que só fornece informações e imagens. Para assistir, o título precisa ter uma fonte autorizada cadastrada (arquivos data/*.json ou o painel “Fontes autorizadas”).'),
        h('p', null, 'O player aceita MP4, WebM, HLS (.m3u8) e YouTube (embed). Não reproduz conteúdo com DRM nem tenta burlar bloqueios.')),
      faq('Offline',
        h('p', null, 'O app (telas e arquivos) abre sem internet depois da primeira visita. Filmes, séries e canais não são baixados: precisam de internet para tocar.')),
      h('p', { class: 'tmdb-note' }, 'Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.'));
  }

  function settingsPage(ctx, params, query) {
    ctx.mount(h('div', { class: 'page page-settings' },
      ui.pageHead('Configurações', 'Chave do catálogo, aparência, reprodução e fontes autorizadas.'),
      h('div', { class: 'settings-grid' },
        tmdbSection(), appearanceSection(), playbackSection(), sourcesSection(ctx, query), dataSection(), aboutSection())));
  }

  BRI.nav.route('/config', { name: 'settings', nav: 'settings', title: 'Configurações' }, settingsPage);
})(window);
