/* Set de gravação — app principal (telas, rotas, dados). */
(function () {
  'use strict';
  const VERSAO_APP = 11;
  const TAG_VERSAO = '<span class="tag-versao">v' + VERSAO_APP + '</span>'; // aumente junto com VERSAO no sw.js

  /* ---------- utilidades ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  const chave = window.Roteiro.chave;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  let toastTimer = 0;
  function aviso(msg) {
    $toast.textContent = msg;
    $toast.classList.add('mostra');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $toast.classList.remove('mostra'); }, 2600);
  }
  function copiarTexto(t) {
    function velho() {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      aviso(ok ? 'Copiado!' : 'Não consegui copiar.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { aviso('Copiado!'); }, velho);
    } else velho();
  }

  /* ---------- tela acesa ---------- */
  const Tela = {
    lock: null, quer: false,
    pedir: function () {
      Tela.quer = true;
      if (!('wakeLock' in navigator) || Tela.lock) return;
      navigator.wakeLock.request('screen').then(function (l) {
        Tela.lock = l;
        l.addEventListener('release', function () { Tela.lock = null; window.dispatchEvent(new Event('tela-solta')); });
      }).catch(function () {});
    },
    soltar: function () {
      Tela.quer = false;
      if (Tela.lock) { Tela.lock.release().catch(function () {}); Tela.lock = null; }
    }
  };
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && Tela.quer) Tela.pedir();
  });

  /* ---------- dados ---------- */
  const S = {
    locais: [],
    prefs: { speedLevel: 3, fontSize: 36, mirror: false, video: { res: '4k', fps: 30, mbps: 50, v2: true } },
    persistente: null,
    semBanco: false,
    ui: { editando: null, rascunho: {}, confirma: null, areaNova: 'externa', importacao: null, restauracao: null }
  };

  function salvarLocal(l) {
    l.updatedAt = Date.now();
    if (S.semBanco) return;
    DB.salvar('locais', l).catch(function () { aviso('Erro ao salvar no aparelho!'); });
  }
  function salvarPrefs() {
    if (S.semBanco) return;
    DB.salvar('kv', S.prefs, 'prefs').catch(function () {});
  }
  function apagarLocal(id) {
    S.locais = S.locais.filter(function (l) { return l.id !== id; });
    if (!S.semBanco) DB.apagar('locais', id).catch(function () {});
  }
  function acharLocal(id) {
    for (let i = 0; i < S.locais.length; i++) if (S.locais[i].id === id) return S.locais[i];
    return null;
  }
  function progresso(l) {
    return {
      falasFeitas: l.falas.filter(function (f) { return f.done; }).length,
      falas: l.falas.length,
      takesFeitos: l.takes.filter(function (t) { return t.done; }).length,
      takes: l.takes.length
    };
  }
  function novaFala(f) {
    return { id: uid(), label: f.label, img: f.img || '', text: f.text || '', attempts: 0, best: null, done: false };
  }
  function novoLocal(p) {
    const agora = Date.now();
    return {
      id: uid(), name: p.name, rules: p.rules.slice(), info: p.info.map(function (i) { return { label: i.label, value: i.value }; }),
      falas: p.falas.map(novaFala),
      takes: p.takes.map(function (t) { return { id: uid(), area: t.area, text: t.text, done: false }; }),
      notes: '', createdAt: agora, updatedAt: agora
    };
  }
  // substitui o texto mantendo o progresso das falas de mesmo rótulo
  function substituirLocal(antigo, p) {
    const usadas = {};
    antigo.falas = p.falas.map(function (f) {
      const k = chave(f.label);
      const o = antigo.falas.find(function (x) { return !usadas[x.id] && chave(x.label) === k; });
      if (o) usadas[o.id] = true;
      const n = novaFala(f);
      if (o) { n.id = o.id; n.attempts = o.attempts; n.best = o.best; n.done = o.done; }
      return n;
    });
    const usadosT = {};
    antigo.takes = p.takes.map(function (t) {
      const o = antigo.takes.find(function (x) { return !usadosT[x.id] && x.area === t.area && chave(x.text) === chave(t.text); });
      if (o) usadosT[o.id] = true;
      return { id: o ? o.id : uid(), area: t.area, text: t.text, done: o ? o.done : false };
    });
    antigo.rules = p.rules.slice();
    antigo.info = p.info.map(function (i) { return { label: i.label, value: i.value }; });
    return antigo;
  }
  function nomeLivre(nome) {
    const existe = function (n) { return S.locais.some(function (l) { return chave(l.name) === chave(n); }); };
    let n = nome + ' (cópia)', i = 2;
    while (existe(n)) n = nome + ' (cópia ' + (i++) + ')';
    return n;
  }

  const EXEMPLO = [
    '# Praça Exemplo',
    '> Grave na horizontal só os takes de paisagem; falas na vertical.',
    '> Evite o sol de frente para a câmera.',
    '> Fale devagar e sorria no começo de cada fala.',
    '= Endereço: Rua Fictícia, 123 – Centro',
    '= Horário: todos os dias, das 6h às 22h',
    '= Preço: gratuito',
    '= Como chegar: ônibus 000 até o ponto Praça Exemplo',
    '',
    '## Abertura | você na frente do chafariz',
    'Oi, gente! Hoje eu vim conhecer a Praça Exemplo,',
    'um lugar inventado só para testar este app.',
    '',
    '## O chafariz | close na água',
    'Esse chafariz é o coração da praça.',
    'Repare como a luz da tarde deixa tudo dourado.',
    '',
    '## Dica final | você caminhando',
    'Se vier, chegue cedo e traga água.',
    'Me conta nos comentários se você conhece um lugar assim!',
    '',
    '- [externa] plano aberto da praça',
    '- [externa] chafariz em câmera lenta',
    '- [externa] bancos e árvores',
    '- [interna] quiosque de café por dentro',
    '- [interna] detalhe do cardápio'
  ].join('\n');

  /* ---------- rotas (#hash) ---------- */
  function rota() {
    const h = (location.hash || '#inicio').slice(1);
    const p = h.split('/').map(decodeURIComponent);
    return { nome: p[0] || 'inicio', id: p[1] || null, extra: p[2] || null, hash: '#' + h };
  }
  function ir(hash) {
    history.pushState({ app: true, pai: location.hash || '#inicio' }, '', hash);
    render();
  }
  function trocar(hash) {
    const st = Object.assign({}, history.state || {}, { app: true });
    history.replaceState(st, '', hash);
    render();
  }
  function voltarPara(pai) {
    const st = history.state;
    if (st && st.pai === pai) history.back(); // volta de verdade no histórico
    else trocar(pai);
  }
  window.addEventListener('popstate', function (e) {
    if (e.state && e.state.guarda) {
      // impede que o "voltar" do iPhone saia do app
      history.pushState({ app: true }, '', '#inicio');
    }
    render();
  });
  window.addEventListener('hashchange', function () { if (rota().hash !== ultimaRota) render(); });

  /* ---------- render ---------- */
  let limpeza = null;
  let ultimaRota = null;

  function render() {
    const r = rota();
    if (limpeza) { const f = limpeza; limpeza = null; f(); }
    const mesma = r.hash === ultimaRota;
    const y = window.scrollY;
    if (!mesma) { S.ui.confirma = null; S.ui.editando = null; }
    ultimaRota = r.hash;
    document.body.className = 'tela-' + r.nome;

    if (r.nome === 'local') telaLocal(r);
    else if (r.nome === 'ensaiar') telaPrompter(r, 'ensaiar');
    else if (r.nome === 'gravar') telaGravar(r);
    else if (r.nome === 'carregar') telaCarregar();
    else if (r.nome === 'backup') telaBackup();
    else telaInicio();

    if (r.nome === 'local' || r.nome === 'inicio' || r.nome === 'carregar' || r.nome === 'backup') {
      window.scrollTo(0, mesma ? y : 0);
    }
  }
  function atualizar() { render(); }

  function claquete() {
    return '<div class="claquete" aria-hidden="true"></div>';
  }

  /* ---------- Início ---------- */
  function telaInicio() {
    const standalone = window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    let h = claquete() +
      '<header class="cab-inicio"><div class="logo-rec"><span class="ponto"></span>REC</div>' +
      '<h1>Set de gravação</h1>' + TAG_VERSAO + '</header>' +
      '<div class="fila2">' +
        '<button class="btn amarelo" data-act="ir" data-h="#carregar">+ Carregar roteiro</button>' +
        '<button class="btn" data-act="ir" data-h="#backup">Backup</button>' +
      '</div>';
    if (S.semBanco) h += '<p class="alerta">Este navegador não deixou salvar dados no aparelho. Tudo será perdido ao fechar.</p>';
    if (!S.locais.length) {
      h += '<div class="vazio"><p><strong>Nenhum local ainda.</strong></p>' +
        '<p>Toque em <b>Carregar roteiro</b> para colar o seu texto, ou teste com um exemplo inventado.</p>' +
        '<button class="btn" data-act="exemplo">Carregar exemplo (Praça Exemplo)</button></div>';
    } else {
      h += '<ul class="lista-locais">';
      S.locais.forEach(function (l) {
        const p = progresso(l);
        const total = p.falas + p.takes, feito = p.falasFeitas + p.takesFeitos;
        const pct = total ? Math.round(feito * 100 / total) : 0;
        h += '<li><button class="card-local" data-act="ir" data-h="#local/' + encodeURIComponent(l.id) + '/falas">' +
          '<span class="card-nome">' + esc(l.name) + '</span>' +
          '<span class="card-prog">Falas ' + p.falasFeitas + '/' + p.falas + ' · Takes ' + p.takesFeitos + '/' + p.takes + '</span>' +
          '<span class="barra"><span style="width:' + pct + '%"></span></span>' +
          '</button></li>';
      });
      h += '</ul>';
    }
    h += '<p class="rodape">🔒 Seus roteiros ficam só neste aparelho.</p>';
    h += '<p class="rodape versao">Versão ' + VERSAO_APP + '</p>';
    if (!standalone) h += '<p class="rodape">Dica: no Safari, toque em <b>Compartilhar</b> (quadrado com seta) → <b>Adicionar à Tela de Início</b>.</p>';
    $app.innerHTML = h;
  }

  /* ---------- Local ---------- */
  function telaLocal(r) {
    const l = acharLocal(r.id);
    if (!l) { trocar('#inicio'); return; }
    const aba = ['falas', 'takes', 'info', 'notas'].indexOf(r.extra) >= 0 ? r.extra : 'falas';
    const p = progresso(l);
    const proxima = l.falas.findIndex(function (f) { return !f.done; });
    let h = '<div class="topo-local">' + claquete() +
      '<div class="topo-linha"><button class="btn voltar" data-act="voltar" data-h="#inicio">← Início</button>' + TAG_VERSAO + '</div>' +
      '<h1 class="nome-local">' + esc(l.name) + '</h1>' +
      '<div class="prog-local"><span>Falas gravadas <b>' + p.falasFeitas + '/' + p.falas + '</b></span><span>Takes <b>' + p.takesFeitos + '/' + p.takes + '</b></span></div>' +
      (proxima >= 0
        ? '<button class="btn rec" data-act="ir" data-h="#gravar/' + encodeURIComponent(l.id) + '/' + proxima + '"><span class="ponto"></span> Gravar próxima</button>'
        : '<button class="btn rec" disabled>✔ Todas as falas gravadas</button>') +
      '</div><main class="conteudo-aba">';
    if (aba === 'falas') h += abaFalas(l);
    else if (aba === 'takes') h += abaTakes(l);
    else if (aba === 'info') h += abaInfo(l);
    else h += abaNotas(l);
    h += '</main><nav class="abas">';
    [['falas', 'Falas'], ['takes', 'Takes'], ['info', 'Info'], ['notas', 'Notas']].forEach(function (a) {
      h += '<button class="aba' + (a[0] === aba ? ' ativa' : '') + '" data-act="aba" data-aba="' + a[0] + '">' + a[1] + '</button>';
    });
    h += '</nav>';
    $app.innerHTML = h;
  }

  function abaFalas(l) {
    const idL = encodeURIComponent(l.id);
    let h = '';
    if (!l.falas.length) h += '<p class="vazio-aba">Nenhuma fala ainda. Adicione uma abaixo.</p>';
    l.falas.forEach(function (f, i) {
      const ed = S.ui.editando === f.id;
      h += '<article class="fala' + (f.done ? ' feita' : '') + '">' +
        '<div class="fala-cab"><span class="fala-num">' + (i + 1) + '</span><strong>' + esc(f.label) + '</strong></div>' +
        (f.img ? '<div class="fala-img">🎬 ' + esc(f.img) + '</div>' : '') +
        (ed ? '<textarea class="edita" data-draft="edit-' + f.id + '" rows="6">' + esc(S.ui.rascunho['edit-' + f.id] != null ? S.ui.rascunho['edit-' + f.id] : f.text) + '</textarea>'
            : '<div class="fala-texto">' + esc(f.text) + '</div>') +
        '<div class="fila2">' +
          '<button class="btn" data-act="ir" data-h="#ensaiar/' + idL + '/' + i + '">Ensaiar</button>' +
          '<button class="btn rec" data-act="ir" data-h="#gravar/' + idL + '/' + i + '"><span class="ponto"></span> Gravar</button>' +
        '</div>' +
        '<div class="fila-tent">' +
          '<button class="btn quad" data-act="menos" data-id="' + f.id + '"' + (f.attempts <= 0 ? ' disabled' : '') + ' aria-label="Desfazer uma tentativa">−</button>' +
          '<button class="btn" data-act="mais" data-id="' + f.id + '">+ tentativa</button>' +
          '<span class="feitas"><b>' + f.attempts + '</b> feitas</span>' +
        '</div>' +
        '<div class="fila-estrela">' +
          '<button class="btn estrela' + (f.best && f.best === f.attempts ? ' ativo' : '') + '" data-act="boa" data-id="' + f.id + '"' + (f.attempts <= 0 ? ' disabled' : '') + '>★ ficou boa</button>' +
          '<span class="melhor">' + (f.best ? '★ melhor: nº ' + f.best : '') + '</span>' +
        '</div>' +
        '<div class="fila2">' +
          (ed ? '<button class="btn amarelo" data-act="salvar-texto" data-id="' + f.id + '">Salvar</button>'
              : '<button class="btn" data-act="editar" data-id="' + f.id + '">Editar</button>') +
          '<button class="btn gravado' + (f.done ? ' ativo' : '') + '" data-act="gravado" data-id="' + f.id + '">' + (f.done ? '✔ Gravado' : 'Gravado') + '</button>' +
        '</div>' +
        '</article>';
    });
    const rs = S.ui.rascunho;
    h += '<section class="nova"><h2>Adicionar fala nova</h2>' +
      '<input type="text" data-draft="nf-label" placeholder="Rótulo (ex.: Abertura)" value="' + esc(rs['nf-label'] || '') + '">' +
      '<input type="text" data-draft="nf-img" placeholder="Indicação de imagem (opcional)" value="' + esc(rs['nf-img'] || '') + '">' +
      '<textarea data-draft="nf-text" rows="4" placeholder="Texto da fala">' + esc(rs['nf-text'] || '') + '</textarea>' +
      '<button class="btn amarelo" data-act="add-fala">+ Adicionar fala</button></section>';
    return h;
  }

  function abaTakes(l) {
    let h = '';
    ['externa', 'interna'].forEach(function (area) {
      const lista = l.takes.filter(function (t) { return t.area === area; });
      const feitos = lista.filter(function (t) { return t.done; }).length;
      h += '<section class="takes"><h2>Área ' + area + ' <span class="cont">' + feitos + '/' + lista.length + '</span></h2>';
      if (!lista.length) h += '<p class="vazio-aba">Nenhum take nesta área.</p>';
      else {
        h += '<ul>';
        lista.forEach(function (t) {
          h += '<li class="take' + (t.done ? ' feito' : '') + '">' +
            '<button class="take-marca" data-act="take" data-id="' + t.id + '" aria-label="Marcar take">' +
              '<span class="caixa">' + (t.done ? '✔' : '') + '</span><span class="take-txt">' + esc(t.text) + '</span></button>' +
            '<button class="btn quad take-del" data-act="take-del" data-id="' + t.id + '" aria-label="Remover take">✕</button></li>';
        });
        h += '</ul>';
      }
      h += '</section>';
    });
    h += '<section class="nova"><h2>Adicionar take</h2>' +
      '<input type="text" data-draft="nt-text" placeholder="Descrição do take" value="' + esc(S.ui.rascunho['nt-text'] || '') + '">' +
      '<div class="fila2">' +
        '<button class="btn' + (S.ui.areaNova === 'externa' ? ' ativo-amarelo' : '') + '" data-act="area" data-area="externa">Externa</button>' +
        '<button class="btn' + (S.ui.areaNova === 'interna' ? ' ativo-amarelo' : '') + '" data-act="area" data-area="interna">Interna</button>' +
      '</div>' +
      '<button class="btn amarelo" data-act="add-take">+ Adicionar take</button></section>';
    return h;
  }

  function abaInfo(l) {
    let h = '';
    if (l.rules.length) {
      h += '<section class="regras"><h2>Regras de filmagem</h2><ul>';
      l.rules.forEach(function (r) { h += '<li>' + esc(r) + '</li>'; });
      h += '</ul></section>';
    }
    if (l.info.length) {
      h += '<dl class="info">';
      l.info.forEach(function (i) { h += '<dt>' + esc(i.label) + '</dt><dd>' + esc(i.value) + '</dd>'; });
      h += '</dl>';
    }
    if (!l.rules.length && !l.info.length) h += '<p class="vazio-aba">Sem regras nem informações. No roteiro, use linhas começando com "&gt;" (regra) e "=" (informação).</p>';
    return h;
  }

  function botaoConfirma(chaveC, texto, textoConfirma) {
    const ativo = S.ui.confirma === chaveC;
    return '<button class="btn perigo' + (ativo ? ' confirmar' : '') + '" data-act="confirma" data-c="' + chaveC + '">' + (ativo ? textoConfirma : texto) + '</button>';
  }

  function abaNotas(l) {
    return '<section class="notas"><h2>Notas</h2>' +
      '<textarea class="notas-txt" data-notas="' + l.id + '" rows="10" placeholder="Escreva aqui. Salva sozinho.">' + esc(l.notes || '') + '</textarea>' +
      '<p class="mini" id="notas-status">Salvo automaticamente.</p>' +
      '<button class="btn amarelo" data-act="resumo">Copiar resumo</button>' +
      '<div class="zona-perigo">' +
        botaoConfirma('zerar', 'Zerar progresso', 'Toque de novo para ZERAR') +
        botaoConfirma('apagar', 'Apagar local', 'Toque de novo para APAGAR') +
      '</div></section>';
  }

  function resumo(l) {
    const p = progresso(l);
    let t = l.name + '\n\nFalas gravadas: ' + p.falasFeitas + '/' + p.falas + '\n';
    l.falas.forEach(function (f) {
      t += (f.done ? '✔ ' : '○ ') + f.label + ' — ' + f.attempts + (f.attempts === 1 ? ' tentativa' : ' tentativas') +
        (f.best ? ', melhor nº ' + f.best : '') + '\n';
    });
    const faltam = l.takes.filter(function (x) { return !x.done; });
    t += '\nTakes: ' + p.takesFeitos + '/' + p.takes + '\n';
    if (faltam.length) {
      t += 'Faltam:\n';
      faltam.forEach(function (x) { t += '- [' + x.area + '] ' + x.text + '\n'; });
    } else t += 'Nenhum take faltando.\n';
    if (l.notes && l.notes.trim()) t += '\nNotas:\n' + l.notes.trim() + '\n';
    return t;
  }

  /* ---------- Ensaiar / Gravar (teleprompter) ---------- */
  function telaPrompter(r, modo) {
    const l = acharLocal(r.id);
    const i = parseInt(r.extra, 10) || 0;
    if (!l || !l.falas.length) { trocar('#inicio'); return; }
    const idx = Math.max(0, Math.min(l.falas.length - 1, i));
    const f = l.falas[idx];
    const pai = '#local/' + encodeURIComponent(l.id) + '/falas';
    $app.innerHTML = '';
    Tela.pedir();
    const pr = Prompter.montar($app, {
      text: f.text,
      titulo: f.label + ' (' + (idx + 1) + '/' + l.falas.length + ')',
      temAnterior: idx > 0,
      temProxima: idx < l.falas.length - 1,
      prefs: S.prefs,
      salvarPrefs: salvarPrefs,
      aoSair: function () { voltarPara(pai); },
      aoAnterior: function () { trocar('#' + modo + '/' + encodeURIComponent(l.id) + '/' + (idx - 1)); },
      aoProxima: function () { trocar('#' + modo + '/' + encodeURIComponent(l.id) + '/' + (idx + 1)); },
      copiar: function () { copiarTexto(f.text); },
      centro: 'rolar',
      versao: VERSAO_APP
    });
    limpeza = function () { pr.destruir(); Tela.soltar(); };
  }

  /* ---------- Gravar (câmera frontal + teleprompter) ---------- */
  const RESOLUCOES = { '720': [1280, 720], '1080': [1920, 1080], '4k': [3840, 2160] };
  const NOMES_RES = { '720': '720p', '1080': '1080p', '4k': '4K' };
  const TAXAS = [5, 8, 12, 16, 20, 30, 40, 50];
  const ATALHOS = {
    maximo: { res: '4k', fps: 30, mbps: 50 },
    equilibrado: { res: '1080', fps: 30, mbps: 30 },
    leve: { res: '720', fps: 30, mbps: 8 }
  };
  function qualidade() {
    const v = S.prefs.video || {};
    return {
      res: RESOLUCOES[v.res] ? v.res : '1080',
      fps: 30, // fixo em 30 fps
      mbps: TAXAS.indexOf(v.mbps) >= 0 ? v.mbps : 12,
      codec: v.codec === 'high' ? 'high' : 'auto', // HEVC removido: congelava a imagem no meio da gravação
      ocultar: v.ocultar === 'sim' ? 'sim' : 'nao',
      mostrarFps: v.mostrarFps === 'nao' ? 'nao' : 'sim',
      eco: v.eco === 'qualidade' || v.eco === 'economia' ? v.eco : 'auto'
    };
  }
  function rotuloQualidade() {
    const q = qualidade();
    return NOMES_RES[q.res] + ' · ' + q.fps + ' fps · ' + q.mbps + ' Mbps' + (q.codec === 'high' ? ' · High' : '');
  }
  function rotuloCurto() {
    const q = qualidade();
    return NOMES_RES[q.res] + ' · ' + q.mbps + 'M' + (q.codec === 'high' ? ' · High' : '');
  }
  function decimal(n, c) { return n.toFixed(c).replace('.', ','); }
  const CODECS = {
    high: ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1.640028,mp4a.40.2']
  };
  function codecSuportado(c) {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported || !CODECS[c]) return false;
    return CODECS[c].some(function (t) { return MediaRecorder.isTypeSupported(t); });
  }
  function escolherFormato(codec) {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    const preferidos = CODECS[codec] || [];
    for (let i = 0; i < preferidos.length; i++) if (MediaRecorder.isTypeSupported(preferidos[i])) return preferidos[i];
    const lista = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a',
      'video/mp4;codecs=h264,aac',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (let i = 0; i < lista.length; i++) if (MediaRecorder.isTypeSupported(lista[i])) return lista[i];
    return '';
  }
  function extensao(mime) {
    const m = (mime || '').toLowerCase();
    if (m.indexOf('webm') >= 0) return 'webm';
    if (m.indexOf('quicktime') >= 0) return 'mov';
    return 'mp4';
  }
  function nomeArquivo(s) {
    return s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
  }
  function relogio(seg) {
    const m = Math.floor(seg / 60), s = seg % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function mensagemErroCamera(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
      return '<b>O app não recebeu permissão para usar a câmera ou o microfone.</b>\n\n' +
        'Para liberar no iPhone:\n' +
        '1. Abra o app <b>Ajustes</b> › <b>Safari</b> › <b>Câmera</b> e escolha <b>Permitir</b> (ou Perguntar).\n' +
        '2. Em <b>Ajustes</b> › <b>Safari</b> › <b>Microfone</b>, faça o mesmo.\n' +
        '3. Volte aqui e toque em <b>Tentar de novo</b>.\n\n' +
        'No Safari também dá para tocar em <b>aA</b> (na barra de endereço) › <b>Ajustes do Site</b> › Câmera e Microfone › Permitir.';
    }
    if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') {
      return '<b>Não encontrei a câmera frontal ou o microfone.</b>\n\nToque em Tentar de novo.';
    }
    if (n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError') {
      return '<b>A câmera está sendo usada por outro app</b> (Câmera, FaceTime, ligação…).\n\nFeche o outro app e toque em Tentar de novo.';
    }
    return '<b>Não consegui ligar a câmera</b>' + (n ? ' (' + esc(n) + ')' : '') + '.\n\nToque em Tentar de novo. Se continuar, feche o app e abra de novo.';
  }

  function telaGravar(r) {
    const l = acharLocal(r.id);
    if (!l || !l.falas.length) { trocar('#inicio'); return; }
    const idx = Math.max(0, Math.min(l.falas.length - 1, parseInt(r.extra, 10) || 0));
    const f = l.falas[idx];
    const idL = encodeURIComponent(l.id);
    const pai = '#local/' + idL + '/falas';
    let formato = escolherFormato(qualidade().codec);
    let stream = null, rec = null, pedacos = [], gravando = false, inicio = 0, timer = 0;
    let previa = null, urlPrevia = null, destruido = false;

    const video = document.createElement('video');
    video.className = 'p-camera';
    video.muted = true; video.defaultMuted = true;
    video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.setAttribute('autoplay', '');

    $app.innerHTML = '';
    Tela.pedir();
    const pr = Prompter.montar($app, {
      text: f.text,
      titulo: f.label + ' (' + (idx + 1) + '/' + l.falas.length + ')',
      temAnterior: idx > 0,
      temProxima: idx < l.falas.length - 1,
      prefs: S.prefs,
      salvarPrefs: salvarPrefs,
      aoSair: function () {
        if (gravando) { pararGravacao(); return; }
        voltarPara(pai);
      },
      aoAnterior: function () { if (!gravando) trocar('#gravar/' + idL + '/' + (idx - 1)); },
      aoProxima: function () { if (!gravando) trocar('#gravar/' + idL + '/' + (idx + 1)); },
      copiar: function () { copiarTexto(f.text); },
      centro: 'rec',
      versao: VERSAO_APP,
      fundo: video,
      aoRec: tocarRec,
      aoTocarTexto: tocarTexto
    });
    const el = pr.elemento;
    const palco = el.querySelector('.p-palco');
    palco.insertAdjacentHTML('beforeend', '<div class="g-erro" hidden></div>');
    el.querySelector('.p-controles').insertAdjacentHTML('afterbegin',
      '<div class="g-status">' +
        '<div class="g-tempo"><span class="g-ponto"></span><span class="g-txt">Ligando câmera…</span></div>' +
        '<div class="g-fps" hidden></div>' +
        '<button class="g-qual" data-g="qualidade">⚙ <span class="g-qual-txt"></span></button>' +
      '</div>');
    const $qual = el.querySelector('.g-qual-txt');
    const $fps = el.querySelector('.g-fps');
    $qual.textContent = rotuloCurto();
    el.classList.toggle('sem-imagem', qualidade().ocultar === 'sim');
    let painel = null, ajustes = null, capacidades = null, fpsFirme = true;

    const $tempo = el.querySelector('.g-txt');
    const $erro = palco.querySelector('.g-erro');
    const $rec = el.querySelector('[data-p="rec"]');
    const btAnt = el.querySelector('[data-p="anterior"]');
    const btProx = el.querySelector('[data-p="proxima"]');
    let infoCamera = '';

    function mostrarErro(html) {
      $erro.innerHTML = '<div class="g-erro-txt">' + html + '</div><button class="btn amarelo" data-g="tentar">Tentar de novo</button>';
      $erro.hidden = false;
      $tempo.textContent = 'Câmera desligada';
    }
    function pararCamera() {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
      video.srcObject = null;
    }
    function ligarCamera() {
      $erro.hidden = true;
      $tempo.textContent = 'Ligando câmera…';
      if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        mostrarErro('<b>Este navegador não liberou a câmera.</b>\n\nAbra o app pelo Safari (endereço com https) ou pelo ícone na Tela de Início.');
        return;
      }
      pararCamera();
      const q = qualidade();
      const wh = RESOLUCOES[q.res];
      const audio = { echoCancellation: true, noiseSuppression: true };
      function vid(extra) {
        const v = Object.assign({ facingMode: 'user' }, extra);
        if (q.eco !== 'auto') v.powerEfficient = q.eco === 'economia';
        return v;
      }
      // cada pedido: [restrições, fps garantido?]
      const pedidos = [];
      if (q.res === '4k') {
        pedidos.push([{ video: vid({ width: { min: 3000, ideal: wh[0] }, frameRate: { min: q.fps, ideal: q.fps, max: q.fps } }), audio: audio }, true]);
        pedidos.push([{ video: vid({ height: { min: 3000, ideal: wh[0] }, frameRate: { min: q.fps, ideal: q.fps, max: q.fps } }), audio: audio }, true]);
      }
      pedidos.push([{ video: vid({ width: { ideal: wh[0] }, height: { ideal: wh[1] }, frameRate: { min: q.fps, ideal: q.fps, max: q.fps } }), audio: audio }, true]);
      pedidos.push([{ video: vid({ width: { ideal: wh[0] }, height: { ideal: wh[1] }, frameRate: { ideal: q.fps } }), audio: audio }, false]);
      pedidos.push([{ video: { facingMode: 'user' }, audio: true }, false]);
      let nivel = 0;
      function tentar() {
        return navigator.mediaDevices.getUserMedia(pedidos[nivel][0]).catch(function (e) {
          const n = e && e.name;
          if (n === 'NotAllowedError' || n === 'SecurityError' || nivel >= pedidos.length - 1) throw e;
          nivel++;
          return tentar();
        });
      }
      tentar().then(function (s) {
        fpsFirme = pedidos[nivel][1];
        if (destruido) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s;
        s.getTracks().forEach(function (t) {
          const nomeT = t.kind === 'video' ? 'câmera' : 'microfone';
          t.addEventListener('mute', function () { marca(nomeT + ' pausou (o iPhone interrompeu)'); });
          t.addEventListener('unmute', function () { marca(nomeT + ' voltou'); });
          t.addEventListener('ended', function () { marca(nomeT + ' desligou'); });
        });
        video.srcObject = s;
        const p = video.play(); if (p && p.catch) p.catch(function () {});
        const tr = s.getVideoTracks()[0];
        const st = tr.getSettings ? tr.getSettings() : {};
        ajustes = st;
        try { capacidades = tr.getCapabilities ? tr.getCapabilities() : null; } catch (e) { capacidades = null; }
        if (st.whiteBalanceMode === 'manual' && tr.applyConstraints) {
          tr.applyConstraints({ whiteBalanceMode: 'continuous' }).catch(function () {});
        }
        infoCamera = (st.width && st.height ? st.width + '×' + st.height : 'Câmera') + ' · ' +
          (window.MediaRecorder ? extensao(formato).toUpperCase() : 'sem gravador') +
          (fpsFirme ? '' : ' · fps não garantido');
        if (!gravando) $tempo.textContent = infoCamera;
        if (!window.MediaRecorder) mostrarErro('<b>Este iPhone não consegue gravar vídeo pelo navegador.</b>\n\nAtualize o iOS em Ajustes › Geral › Atualização de Software.');
      }).catch(function (e) {
        if (!destruido) mostrarErro(mensagemErroCamera(e));
      });
    }

    /* medidor de quadros por segundo da câmera (o que chega de verdade) */
    let quadros = 0, t0Fps = performance.now(), timerFps = 0, baixos = 0, geracaoFps = 0;
    function pararFps() {
      geracaoFps++;
      clearInterval(timerFps); timerFps = 0;
      $fps.hidden = true;
    }
    /* relatório da gravação: anota o que aconteceu e em que segundo */
    let eventos = [], fpsGrav = [], imagemParada = false, infoInicio = '';
    function marca(msg) {
      if (!gravando) return;
      eventos.push({ t: (Date.now() - inicio) / 1000, msg: msg });
    }
    function aoSoltarTela() { marca('a tela pôde apagar (trava de tela acesa foi solta)'); }
    window.addEventListener('tela-solta', aoSoltarTela);
    function montarRelatorio(dur) {
      const linhas = ['Relatório da gravação — Set de gravação v' + VERSAO_APP];
      linhas.push('Configuração: ' + infoInicio);
      linhas.push('Duração: ' + relogio(Math.round(dur)));
      let problema = eventos.length > 0;
      if (fpsGrav.length) {
        const min = Math.min.apply(null, fpsGrav);
        const med = fpsGrav.reduce(function (a, b) { return a + b; }, 0) / fpsGrav.length;
        linhas.push('fps da câmera durante a gravação: mínimo ' + Math.round(min) + ', média ' + Math.round(med));
        if (min < 20) problema = true;
      } else linhas.push('fps da câmera: não medido (imagem escondida durante a gravação)');
      if (eventos.length) {
        linhas.push('Acontecimentos:');
        eventos.forEach(function (e) { linhas.push('  ' + relogio(Math.floor(e.t)) + ' — ' + e.msg); });
      } else linhas.push('Acontecimentos: nenhum (câmera, microfone e tela ficaram normais).');
      let curto;
      if (eventos.length) curto = '⚠ ' + relogio(Math.floor(eventos[0].t)) + ' — ' + eventos[0].msg + (eventos.length > 1 ? ' (+' + (eventos.length - 1) + ')' : '');
      else if (problema) curto = '⚠ A câmera entregou poucos quadros (mínimo ' + Math.round(Math.min.apply(null, fpsGrav)) + ' fps)';
      else curto = '✔ O app não viu nenhum problema durante a gravação';
      return { texto: linhas.join('\n'), curto: curto, problema: problema };
    }

    function ajustarFps() {
      pararFps();
      if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return;
      const g = geracaoFps;
      quadros = 0; t0Fps = performance.now(); baixos = 0;
      const cbFps = function () { if (destruido || g !== geracaoFps) return; quadros++; video.requestVideoFrameCallback(cbFps); };
      video.requestVideoFrameCallback(cbFps);
      timerFps = setInterval(function () {
        const agora = performance.now();
        const fps = quadros * 1000 / (agora - t0Fps);
        quadros = 0; t0Fps = agora;
        // sem câmera, ou imagem escondida durante a gravação: não dá para medir
        if (!stream || (gravando && qualidade().ocultar === 'sim')) { $fps.hidden = true; return; }
        if (gravando) {
          fpsGrav.push(fps);
          if (fps < 10 && !imagemParada) { imagemParada = true; marca('imagem quase parada (' + Math.round(fps) + ' fps)'); }
          else if (fps >= 20 && imagemParada) { imagemParada = false; marca('imagem voltou (' + Math.round(fps) + ' fps)'); }
        }
        if (qualidade().mostrarFps !== 'sim') { $fps.hidden = true; return; }
        const alvo = qualidade().fps;
        $fps.hidden = false;
        $fps.className = 'g-fps ' + (fps >= alvo - 2 ? 'bom' : fps >= alvo * 0.8 ? 'medio' : 'ruim');
        baixos = fps < alvo * 0.8 ? baixos + 1 : 0;
        $fps.textContent = Math.round(fps) + ' fps' + (baixos >= 2 ? ' · pouca luz?' : '');
      }, 1000);
    }
    ajustarFps();

    function abrirPainel() {
      if (painel || gravando || previa) return;
      const antes = JSON.stringify(qualidade());
      painel = document.createElement('div');
      painel.className = 'g-painel';
      $app.appendChild(painel);
      function grupo(titulo, chaveQ, opcoes) {
        const atual = qualidade()[chaveQ];
        return '<h3>' + titulo + '</h3><div class="g-opcoes">' + opcoes.map(function (o) {
          return '<button class="btn' + (String(atual) === String(o[0]) ? ' ativo-amarelo' : '') + '" data-q="' + chaveQ + '" data-v="' + o[0] + '">' + o[1] + '</button>';
        }).join('') + '</div>';
      }
      function desenha() {
        const q = qualidade();
        const mbMin = Math.round(q.mbps * 60 / 8);
        painel.innerHTML = '<div class="g-painel-in">' +
          '<h2>Qualidade do vídeo ' + TAG_VERSAO + '</h2>' +
          '<h3>Atalhos</h3><div class="g-opcoes">' +
            '<button class="btn" data-q="atalho" data-v="maximo">Máximo<br><small>4K · 30 · 50</small></button>' +
            '<button class="btn" data-q="atalho" data-v="equilibrado">Equilibrado<br><small>1080p · 30 · 30</small></button>' +
            '<button class="btn" data-q="atalho" data-v="leve">Leve<br><small>720p · 30 · 8</small></button>' +
          '</div>' +
          grupo('Resolução', 'res', [['720', '720p'], ['1080', '1080p'], ['4k', '4K (teste)']]) +
          grupo('Qualidade da imagem (taxa de bits)', 'mbps', TAXAS.map(function (t) { return [t, t + ' Mbps']; })) +
          '<p class="mini">Cerca de <b>' + mbMin + ' MB por minuto</b> de vídeo. Mais Mbps = menos borrão, arquivo maior.</p>' +
          grupo('Formato do arquivo', 'codec', [['auto', 'Automático']].concat(
            codecSuportado('high') ? [['high', 'H.264 High']] : [])) +
          '<p class="mini"><b>H.264 High</b> guarda mais detalhe com os mesmos Mbps. Se a imagem congelar, volte para Automático. (HEVC foi retirado: congelava a imagem no meio da gravação.)</p>' +
          grupo('Mostrar fps ao vivo', 'mostrarFps', [['sim', 'Mostrar'], ['nao', 'Esconder']]) +
          grupo('Imagem durante a gravação', 'ocultar', [['nao', 'Mostrar'], ['sim', 'Esconder (mais leve)']]) +
          '<p class="mini"><b>Esconder</b>: enquanto grava, a tela mostra só o texto. O iPhone não precisa desenhar a imagem da câmera e sobra força para gravar. Ajuste o enquadramento antes de tocar no REC.</p>' +
          (capacidades && capacidades.powerEfficient
            ? grupo('Energia da câmera', 'eco', [['auto', 'Automático'], ['qualidade', 'Máxima qualidade'], ['economia', 'Econômico']]) +
              '<p class="mini"><b>Econômico</b> esquenta menos o iPhone (bom para muitas gravações seguidas). <b>Máxima qualidade</b> usa o melhor modo da câmera.</p>'
            : '') +
          '<p class="mini">Sempre 30 fps. Cores e exposição ficam no automático do iPhone. Se travar, teste Equilibrado ou Leve. As opções "(teste)" podem não funcionar em todo iPhone.</p>' +
          '<h3>O que a câmera informou</h3><pre class="g-diag">' + esc(diagnostico()) + '</pre>' +
          '<div class="fila2"><button class="btn" data-q="copiar">Copiar diagnóstico</button>' +
          '<button class="btn amarelo" data-q="pronto">Pronto</button></div>' +
          '</div>';
      }
      desenha();
      painel.addEventListener('click', function (e) {
        const b = e.target.closest('[data-q]');
        if (!b) return;
        const k = b.getAttribute('data-q');
        if (k === 'copiar') { copiarTexto(diagnostico()); return; }
        if (k === 'pronto') {
          fecharPainel();
          if (JSON.stringify(qualidade()) !== antes) { ligarCamera(); aviso('Qualidade: ' + rotuloQualidade()); }
          return;
        }
        const v = b.getAttribute('data-v');
        S.prefs.video = Object.assign({}, S.prefs.video || {}, qualidade());
        if (k === 'atalho') Object.assign(S.prefs.video, ATALHOS[v]);
        else S.prefs.video[k] = (k === 'fps' || k === 'mbps') ? parseInt(v, 10) : v;
        formato = escolherFormato(qualidade().codec);
        el.classList.toggle('sem-imagem', qualidade().ocultar === 'sim');
        if (k === 'mostrarFps') ajustarFps();
        salvarPrefs();
        $qual.textContent = rotuloCurto();
        desenha();
      });
    }
    function fecharPainel() { if (painel) { painel.remove(); painel = null; } }

    function diagnostico() {
      const linhas = [];
      linhas.push('Pedido: ' + rotuloQualidade());
      if (ajustes) {
        linhas.push('Recebido: ' + (ajustes.width || '?') + '×' + (ajustes.height || '?') + ' · ' + (ajustes.frameRate ? decimal(ajustes.frameRate, 1) : '?') + ' fps' +
          (fpsFirme ? ' (fps mínimo aceito)' : ' (o iPhone não aceitou travar o fps; usei o modo flexível)'));
        if (qualidade().res === '4k' && Math.max(ajustes.width || 0, ajustes.height || 0) < 3000) {
          linhas.push('4K não está disponível pelo Safari neste iPhone; usando a maior resolução que ele entregou.');
        }
        if (ajustes.whiteBalanceMode) linhas.push('Cores: ' + (ajustes.whiteBalanceMode === 'manual' ? 'travadas' : 'automáticas'));
        if (ajustes.powerEfficient !== undefined) linhas.push('Modo econômico: ' + (ajustes.powerEfficient ? 'ligado' : 'desligado'));
      } else linhas.push('Câmera ainda não ligada.');
      if (capacidades) {
        const c = capacidades;
        if (c.width && c.height) linhas.push('Máximo da câmera: ' + c.width.max + '×' + c.height.max);
        if (c.frameRate) linhas.push('Quadros: ' + decimal(c.frameRate.min || 0, 0) + ' a ' + decimal(c.frameRate.max || 0, 0) + ' fps');
        const outros = Object.keys(c).filter(function (k) { return ['width', 'height', 'frameRate', 'aspectRatio', 'deviceId', 'groupId', 'facingMode', 'resizeMode'].indexOf(k) < 0; });
        linhas.push('Outros controles: ' + (outros.length ? outros.map(function (k) {
          const v = c[k]; return k + (Array.isArray(v) ? '=' + v.join('/') : '');
        }).join(', ') : 'nenhum'));
      } else linhas.push('A câmera não informou os limites.');
      linhas.push('Formato: ' + (formato || 'padrão do aparelho'));
      linhas.push('Sistema: ' + navigator.userAgent.replace(/^Mozilla\/5\.0 /, ''));
      return linhas.join('\n');
    }

    function tick() {
      $tempo.textContent = 'REC ' + relogio(Math.floor((Date.now() - inicio) / 1000)) +
        (qualidade().ocultar === 'sim' ? ' · imagem escondida' : '');
    }
    function setas(bloquear) {
      btAnt.disabled = bloquear || idx <= 0;
      btProx.disabled = bloquear || idx >= l.falas.length - 1;
    }

    function tocarRec() {
      if (previa) return;
      if (gravando) { pararGravacao(); return; }
      if (pr.estado() === 'contagem') { pr.pausar(); setas(false); return; }
      if (!stream || stream.getVideoTracks()[0].readyState === 'ended') { ligarCamera(); aviso('Ligando a câmera… toque no REC de novo.'); return; }
      if (!window.MediaRecorder) { aviso('Este aparelho não grava pelo navegador.'); return; }
      pr.inicio();
      setas(true);
      pr.contar(comecarGravacao);
    }

    function comecarGravacao() {
      if (destruido || !stream) { setas(false); return; }
      pedacos = [];
      try {
        const opc = { videoBitsPerSecond: qualidade().mbps * 1000000, audioBitsPerSecond: 128000 };
        if (formato) opc.mimeType = formato;
        rec = new MediaRecorder(stream, opc);
      } catch (e) {
        try { rec = new MediaRecorder(stream); } catch (e2) {
          rec = null; pr.pausar(); setas(false);
          mostrarErro('<b>Não consegui começar a gravar</b> (' + esc(e2.name || 'erro') + ').\n\nToque em Tentar de novo.');
          return;
        }
      }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) pedacos.push(e.data); };
      rec.onstop = aoParar;
      rec.onerror = function (ev) {
        const n = ev && ev.error && ev.error.name;
        marca('erro do gravador' + (n ? ' (' + n + ')' : ''));
        aviso('Erro na gravação' + (n ? ' (' + n + ')' : ''));
        if (qualidade().codec !== 'auto') mostrarErro('<b>A gravação falhou com o formato escolhido.</b>\n\nToque no ⚙ e escolha <b>Formato do arquivo: Automático</b>.');
      };
      try { rec.start(); } catch (e) {
        rec = null; pr.pausar(); setas(false);
        mostrarErro('<b>Não consegui começar a gravar</b> (' + esc(e.name || 'erro') + ').');
        return;
      }
      gravando = true;
      inicio = Date.now();
      eventos = []; fpsGrav = []; imagemParada = false;
      const mic = stream.getAudioTracks()[0];
      infoInicio = rotuloQualidade() + (qualidade().ocultar === 'sim' ? ' · imagem escondida' : '') +
        ' · tela acesa: ' + (Tela.lock ? 'sim' : ('wakeLock' in navigator ? 'NÃO' : 'sem suporte')) +
        ' · microfone: ' + (mic ? (mic.label || 'sim') : 'nenhum') +
        (ajustes ? ' · câmera ' + (ajustes.width || '?') + '×' + (ajustes.height || '?') : '');
      el.classList.add('gravando');
      $rec.setAttribute('aria-label', 'Parar gravação');
      tick();
      timer = setInterval(tick, 250);
      pr.comecarRolagem();
    }

    function pararGravacao() {
      if (!gravando) return;
      gravando = false;
      clearInterval(timer); timer = 0;
      el.classList.remove('gravando');
      $rec.setAttribute('aria-label', 'Gravar');
      pr.pausar();
      setas(false);
      $tempo.textContent = infoCamera;
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) { /* nada */ }
    }

    function aoParar() {
      const r2 = rec; rec = null;
      if (destruido) { pedacos = []; return; }
      const mime = (r2 && r2.mimeType) || formato || (pedacos[0] && pedacos[0].type) || 'video/mp4';
      const blob = new Blob(pedacos, { type: mime });
      pedacos = [];
      if (!blob.size) { aviso('A gravação ficou vazia. Tente de novo.'); return; }
      f.attempts++;
      salvarLocal(l);
      const durG = Math.max(1, (Date.now() - inicio) / 1000);
      mostrarPrevia(blob, mime, f.attempts, durG, montarRelatorio(durG));
    }

    function tocarTexto() {
      const est = pr.estado();
      if (gravando) {
        if (est === 'rolando') pr.pausar();
        else if (est === 'parado') pr.comecarRolagem();
      } else if (est === 'contagem') { pr.pausar(); setas(false); }
      else if (est === 'rolando') pr.pausar();
    }

    function mostrarPrevia(blob, mime, n, dur, rel) {
      const base = mime.split(';')[0] || 'video/mp4';
      const nome = nomeArquivo(l.name + ' - ' + f.label + ' - tentativa ' + n) + '.' + extensao(base);
      const arquivo = new File([blob], nome, { type: base });
      urlPrevia = URL.createObjectURL(blob);
      let salvo = false, confirmar = false;
      previa = document.createElement('div');
      previa.className = 'g-previa';
      previa.innerHTML =
        '<div class="g-previa-cab"><b>Tentativa ' + n + '</b> · ' + esc(f.label) + ' <span class="mini">(' + relogio(Math.round(dur)) + ')</span>' + TAG_VERSAO + '</div>' +
        '<div class="g-previa-info mini"></div>' +
        '<button class="g-relatorio ' + (rel.problema ? 'ruim' : 'ok') + '" data-g="relatorio">' + esc(rel.curto) + ' <span>· copiar relatório</span></button>' +
        '<video class="g-previa-video" src="' + urlPrevia + '" controls playsinline></video>' +
        '<div class="g-previa-botoes">' +
          '<button class="btn amarelo" data-g="salvar">⬇ Salvar no Fotos</button>' +
          '<div class="g-link"></div>' +
          '<div class="fila2">' +
            '<button class="btn estrela" data-g="boa">★ Ficou boa</button>' +
            '<button class="btn gravado" data-g="feita">Fala gravada</button>' +
          '</div>' +
          '<button class="btn perigo" data-g="descartar">Descartar</button>' +
        '</div>';
      $app.appendChild(previa);
      const $boa = previa.querySelector('[data-g="boa"]');
      const $feita = previa.querySelector('[data-g="feita"]');
      const $desc = previa.querySelector('[data-g="descartar"]');
      // informações técnicas do arquivo gravado
      const pv = previa.querySelector('video');
      const $inf = previa.querySelector('.g-previa-info');
      const mb = blob.size / 1048576;
      const taxa = blob.size * 8 / dur / 1000000;
      let dims = '', fpsArq = null;
      function info() {
        $inf.textContent = (dims ? dims + ' · ' : '') + decimal(mb, 1) + ' MB · ' + decimal(taxa, 1) + ' Mbps · ' +
          (fpsArq ? '≈ ' + decimal(fpsArq, 1) + ' fps' : 'dê play para medir os fps');
        $inf.className = 'g-previa-info mini' + (fpsArq && fpsArq < qualidade().fps * 0.85 ? ' ruim' : '');
      }
      pv.addEventListener('loadedmetadata', function () { if (pv.videoWidth) dims = pv.videoWidth + '×' + pv.videoHeight; info(); });
      if ('requestVideoFrameCallback' in pv) {
        let f0 = null, m0 = 0;
        const cb = function (agora, md) {
          if (!previa) return;
          if (f0 === null || md.mediaTime < m0) { f0 = md.presentedFrames; m0 = md.mediaTime; }
          else if (md.mediaTime - m0 >= 1) { fpsArq = (md.presentedFrames - f0) / (md.mediaTime - m0); info(); }
          pv.requestVideoFrameCallback(cb);
        };
        pv.requestVideoFrameCallback(cb);
      }
      info();
      function pinta() {
        $boa.classList.toggle('ativo', f.best === n);
        $boa.textContent = f.best === n ? '★ Melhor: nº ' + n : '★ Ficou boa';
        $feita.classList.toggle('ativo', !!f.done);
        $feita.textContent = f.done ? '✔ Fala gravada' : 'Fala gravada';
        $desc.textContent = salvo ? 'Fechar' : (confirmar ? 'Toque de novo para descartar' : 'Descartar');
        $desc.classList.toggle('confirmar', confirmar && !salvo);
      }
      pinta();
      function baixar() {
        previa.querySelector('.g-link').innerHTML =
          '<a class="btn" href="' + urlPrevia + '" download="' + esc(nome) + '">Baixar o vídeo</a>' +
          '<p class="mini">Depois de baixar, abra o app Arquivos › Downloads, toque no vídeo › Compartilhar › Salvar Vídeo.</p>';
      }
      previa.addEventListener('click', function (e) {
        const b = e.target.closest('[data-g]');
        if (!b) return;
        const g = b.getAttribute('data-g');
        if (g === 'relatorio') {
          copiarTexto(rel.texto + '\nArquivo: ' + previa.querySelector('.g-previa-info').textContent);
          return;
        }
        if (g === 'salvar') {
          if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
            navigator.share({ files: [arquivo] }).then(function () {
              salvo = true; confirmar = false; pinta(); aviso('Vídeo enviado!');
            }, function (err) {
              if (!err || err.name !== 'AbortError') baixar();
            });
          } else baixar();
        } else if (g === 'boa') {
          f.best = f.best === n ? null : n; salvarLocal(l); pinta();
        } else if (g === 'feita') {
          f.done = !f.done; salvarLocal(l); pinta();
        } else if (g === 'descartar') {
          if (salvo || confirmar) { fecharPrevia(); return; }
          confirmar = true; pinta();
          setTimeout(function () { if (previa && confirmar) { confirmar = false; pinta(); } }, 4000);
        }
      });
    }

    function fecharPrevia() {
      if (previa) { const v = previa.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } previa.remove(); }
      previa = null;
      if (urlPrevia) { URL.revokeObjectURL(urlPrevia); urlPrevia = null; }
    }

    function cliqueErro(e) {
      if (e.target.closest('[data-g="tentar"]')) ligarCamera();
      else if (e.target.closest('[data-g="qualidade"]')) abrirPainel();
    }
    el.addEventListener('click', cliqueErro);

    function visivel() {
      if (destruido) return;
      if (document.visibilityState === 'hidden') {
        if (gravando) { marca('o app saiu da tela (bloqueio, notificação ou troca de app)'); pararGravacao(); }
      } else if (!stream || stream.getVideoTracks()[0].readyState === 'ended') ligarCamera();
      else { const p = video.play(); if (p && p.catch) p.catch(function () {}); }
    }
    document.addEventListener('visibilitychange', visivel);

    ligarCamera();

    limpeza = function () {
      destruido = true;
      document.removeEventListener('visibilitychange', visivel);
      clearInterval(timer);
      pararFps();
      window.removeEventListener('tela-solta', aoSoltarTela);
      fecharPainel();
      if (rec) { rec.onstop = null; try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { /* nada */ } rec = null; }
      gravando = false;
      pararCamera();
      fecharPrevia();
      pr.destruir();
      Tela.soltar();
    };
  }

  /* ---------- Carregar roteiro ---------- */
  function telaCarregar() {
    const rs = S.ui.rascunho;
    let h = '<div class="pagina">' + claquete() +
      '<div class="topo-linha"><button class="btn voltar" data-act="voltar" data-h="#inicio">← Voltar</button>' + TAG_VERSAO + '</div>' +
      '<h1>Carregar roteiro</h1>' +
      '<label class="btn amarelo arquivo">📄 Escolher arquivo .txt<input type="file" id="arq-roteiro" accept=".txt,text/plain"></label>' +
      '<p class="mini centro">ou cole o texto abaixo</p>' +
      '<textarea class="colar" data-draft="importar" rows="10" placeholder="# Nome do local&#10;## Abertura | você na entrada&#10;Texto da fala...">' + esc(rs.importar || '') + '</textarea>' +
      '<button class="btn" data-act="previa">Ver prévia</button>' +
      '<div id="previa">' + htmlPrevia() + '</div>' +
      '<details class="ajuda"><summary>Como escrever o roteiro</summary>' +
      '<pre># Nome do local\n&gt; Regra de filmagem\n= Rótulo: valor\n## Rótulo da fala | indicação de imagem\nTexto da fala (uma ou mais linhas)\n- [externa] descrição do take\n- [interna] descrição do take</pre>' +
      '<p>Um mesmo texto pode ter vários locais: cada um começa com "# ".</p></details>' +
      '</div>';
    $app.innerHTML = h;
  }

  function htmlPrevia() {
    const imp = S.ui.importacao;
    if (!imp) return '';
    const res = imp.res;
    if (res.erros.length) {
      let h = '<div class="erros"><h2>Encontrei ' + res.erros.length + (res.erros.length === 1 ? ' problema' : ' problemas') + '</h2><ul>';
      res.erros.forEach(function (e) { h += '<li><b>Linha ' + e.linha + ':</b> ' + esc(e.msg) + '</li>'; });
      return h + '</ul><p class="mini">Corrija e toque em "Ver prévia" de novo.</p></div>';
    }
    let nf = 0, nt = 0;
    res.locais.forEach(function (l) { nf += l.falas.length; nt += l.takes.length; });
    let h = '<div class="ok-previa"><h2>' + res.locais.length + (res.locais.length === 1 ? ' local, ' : ' locais, ') + nf + (nf === 1 ? ' fala, ' : ' falas, ') + nt + (nt === 1 ? ' take' : ' takes') + '</h2><ul>';
    res.locais.forEach(function (l, i) {
      const existe = S.locais.some(function (x) { return chave(x.name) === chave(l.name); });
      h += '<li><b>' + esc(l.name) + '</b> — ' + l.falas.length + (l.falas.length === 1 ? ' fala, ' : ' falas, ') + l.takes.length + (l.takes.length === 1 ? ' take' : ' takes');
      if (existe) {
        const e = imp.escolhas[i] || 'substituir';
        h += '<div class="conflito"><p>Esse local já existe. O que fazer?</p><div class="fila2">' +
          '<button class="btn' + (e === 'substituir' ? ' ativo-amarelo' : '') + '" data-act="escolha" data-i="' + i + '" data-v="substituir">Substituir texto (mantém progresso)</button>' +
          '<button class="btn' + (e === 'copia' ? ' ativo-amarelo' : '') + '" data-act="escolha" data-i="' + i + '" data-v="copia">Criar cópia</button>' +
          '</div></div>';
      }
      h += '</li>';
    });
    return h + '</ul><button class="btn rec" data-act="importar">Salvar no aparelho</button></div>';
  }

  function fazerPrevia(texto) {
    S.ui.importacao = { res: Roteiro.parse(texto), escolhas: {} };
    const el = document.getElementById('previa');
    if (el) { el.innerHTML = htmlPrevia(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  function importar() {
    const imp = S.ui.importacao;
    if (!imp || imp.res.erros.length) return;
    let n = 0;
    imp.res.locais.forEach(function (p, i) {
      const antigo = S.locais.find(function (x) { return chave(x.name) === chave(p.name); });
      const e = imp.escolhas[i] || 'substituir';
      if (antigo && e === 'substituir') salvarLocal(substituirLocal(antigo, p));
      else {
        const novo = novoLocal(p);
        if (antigo) novo.name = nomeLivre(p.name);
        S.locais.push(novo);
        salvarLocal(novo);
      }
      n++;
    });
    S.ui.importacao = null;
    S.ui.rascunho.importar = '';
    aviso(n === 1 ? '1 local salvo!' : n + ' locais salvos!');
    voltarPara('#inicio');
  }

  /* ---------- Backup ---------- */
  function telaBackup() {
    const rr = S.ui.restauracao;
    let h = '<div class="pagina">' + claquete() +
      '<div class="topo-linha"><button class="btn voltar" data-act="voltar" data-h="#inicio">← Voltar</button>' + TAG_VERSAO + '</div>' +
      '<h1>Backup</h1>' +
      '<p>Seus roteiros, progresso e notas ficam só neste iPhone. Faça um backup de vez em quando e guarde no <b>Arquivos</b> ou <b>iCloud Drive</b>.</p>' +
      '<button class="btn amarelo" data-act="exportar">⬆ Exportar backup</button>' +
      '<div id="link-backup"></div>' +
      '<label class="btn arquivo">⬇ Restaurar backup<input type="file" id="arq-backup"></label>';
    if (rr) {
      if (rr.erro) h += '<div class="erros"><p>' + esc(rr.erro) + '</p></div>';
      else {
        h += '<div class="ok-previa"><h2>Backup com ' + rr.dados.locais.length + (rr.dados.locais.length === 1 ? ' local' : ' locais') + '</h2>' +
          (rr.dados.exportedAt ? '<p class="mini">Feito em ' + esc(new Date(rr.dados.exportedAt).toLocaleString('pt-BR')) + '</p>' : '') +
          '<button class="btn" data-act="restaurar-juntar">Juntar com os atuais</button>' +
          botaoConfirma('substituir-tudo', 'Substituir tudo', 'Toque de novo: APAGA os atuais') +
          '</div>';
      }
    }
    h += '<p class="mini">Armazenamento protegido pelo sistema: <b>' + (S.persistente === true ? 'sim' : S.persistente === false ? 'não (adicione o app à Tela de Início)' : '—') + '</b></p>';
    h += '</div>';
    $app.innerHTML = h;
  }

  function exportar() {
    const dados = { app: 'set-de-gravacao', versao: 1, exportedAt: new Date().toISOString(), locais: S.locais, prefs: S.prefs };
    const json = JSON.stringify(dados, null, 2);
    const d = new Date();
    const nome = 'set-de-gravacao-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
    const arquivo = new File([json], nome, { type: 'application/json' });
    function baixar() {
      const url = URL.createObjectURL(arquivo);
      const box = document.getElementById('link-backup');
      if (box) box.innerHTML = '<a class="btn" href="' + url + '" download="' + esc(nome) + '">Baixar ' + esc(nome) + '</a>';
    }
    if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
      navigator.share({ files: [arquivo], title: nome }).then(function () { aviso('Backup pronto!'); }, function (e) {
        if (!e || e.name !== 'AbortError') baixar();
      });
    } else baixar();
  }

  function lerBackup(arquivo) {
    arquivo.text().then(function (t) {
      let d;
      try { d = JSON.parse(t); } catch (e) { d = null; }
      if (!d || d.app !== 'set-de-gravacao' || !Array.isArray(d.locais)) {
        S.ui.restauracao = { erro: 'Esse arquivo não é um backup do Set de gravação.' };
      } else S.ui.restauracao = { dados: d };
      atualizar();
    });
  }

  function normalizaLocal(l) {
    l.rules = Array.isArray(l.rules) ? l.rules : [];
    l.info = Array.isArray(l.info) ? l.info : [];
    l.falas = (Array.isArray(l.falas) ? l.falas : []).map(function (f) {
      return { id: f.id || uid(), label: f.label || 'Fala', img: f.img || '', text: f.text || '', attempts: f.attempts | 0, best: f.best || null, done: !!f.done };
    });
    l.takes = (Array.isArray(l.takes) ? l.takes : []).map(function (t) {
      return { id: t.id || uid(), area: t.area === 'interna' ? 'interna' : 'externa', text: t.text || '', done: !!t.done };
    });
    l.notes = l.notes || '';
    l.id = l.id || uid();
    l.name = l.name || 'Local';
    l.createdAt = l.createdAt || Date.now();
    return l;
  }

  function restaurar(substituir) {
    const d = S.ui.restauracao && S.ui.restauracao.dados;
    if (!d) return;
    const novos = d.locais.map(normalizaLocal);
    if (substituir) {
      S.locais.slice().forEach(function (l) { apagarLocal(l.id); });
      S.locais = [];
    }
    novos.forEach(function (n) {
      const i = S.locais.findIndex(function (x) { return x.id === n.id; });
      if (i >= 0) S.locais[i] = n; else S.locais.push(n);
      salvarLocal(n);
    });
    if (d.prefs) { Object.assign(S.prefs, d.prefs); salvarPrefs(); }
    S.ui.restauracao = null;
    aviso('Backup restaurado!');
    voltarPara('#inicio');
  }

  /* ---------- ações (toques) ---------- */
  function localAtual() { const r = rota(); return r.nome === 'local' ? acharLocal(r.id) : null; }
  function falaPorId(l, id) { return l.falas.find(function (f) { return f.id === id; }); }

  document.addEventListener('click', function (e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.getAttribute('data-act');
    const id = b.getAttribute('data-id');
    const l = localAtual();
    let f;

    switch (act) {
      case 'ir': ir(b.getAttribute('data-h')); return;
      case 'voltar': voltarPara(b.getAttribute('data-h')); return;
      case 'aba': {
        const r = rota();
        trocar('#local/' + encodeURIComponent(r.id) + '/' + b.getAttribute('data-aba'));
        return;
      }
      case 'exemplo': {
        const res = Roteiro.parse(EXEMPLO);
        const n = novoLocal(res.locais[0]);
        S.locais.push(n); salvarLocal(n);
        aviso('Exemplo carregado!');
        atualizar();
        return;
      }
      case 'mais':
        f = falaPorId(l, id); f.attempts++; salvarLocal(l); atualizar(); return;
      case 'menos':
        f = falaPorId(l, id);
        if (f.attempts > 0) f.attempts--;
        if (f.best && f.best > f.attempts) f.best = null;
        salvarLocal(l); atualizar(); return;
      case 'boa':
        f = falaPorId(l, id);
        if (f.attempts > 0) f.best = (f.best === f.attempts) ? null : f.attempts;
        salvarLocal(l); atualizar(); return;
      case 'gravado':
        f = falaPorId(l, id); f.done = !f.done; salvarLocal(l); atualizar(); return;
      case 'editar':
        S.ui.editando = id; delete S.ui.rascunho['edit-' + id]; atualizar(); return;
      case 'salvar-texto': {
        f = falaPorId(l, id);
        const v = S.ui.rascunho['edit-' + id];
        if (v != null) f.text = v.trim();
        delete S.ui.rascunho['edit-' + id];
        S.ui.editando = null; salvarLocal(l); aviso('Texto salvo'); atualizar(); return;
      }
      case 'add-fala': {
        const rs = S.ui.rascunho;
        const label = (rs['nf-label'] || '').trim();
        const text = (rs['nf-text'] || '').trim();
        if (!label) { aviso('Escreva o rótulo da fala.'); return; }
        if (!text) { aviso('Escreva o texto da fala.'); return; }
        l.falas.push(novaFala({ label: label, img: (rs['nf-img'] || '').trim(), text: text }));
        rs['nf-label'] = rs['nf-img'] = rs['nf-text'] = '';
        salvarLocal(l); aviso('Fala adicionada'); atualizar(); return;
      }
      case 'take': {
        const t = l.takes.find(function (x) { return x.id === id; });
        t.done = !t.done; salvarLocal(l); atualizar(); return;
      }
      case 'take-del':
        l.takes = l.takes.filter(function (x) { return x.id !== id; });
        salvarLocal(l); aviso('Take removido'); atualizar(); return;
      case 'area':
        S.ui.areaNova = b.getAttribute('data-area'); atualizar(); return;
      case 'add-take': {
        const txt = (S.ui.rascunho['nt-text'] || '').trim();
        if (!txt) { aviso('Escreva a descrição do take.'); return; }
        l.takes.push({ id: uid(), area: S.ui.areaNova, text: txt, done: false });
        S.ui.rascunho['nt-text'] = '';
        salvarLocal(l); aviso('Take adicionado'); atualizar(); return;
      }
      case 'resumo': copiarTexto(resumo(l)); return;
      case 'confirma': {
        const c = b.getAttribute('data-c');
        if (S.ui.confirma !== c) {
          S.ui.confirma = c;
          atualizar();
          setTimeout(function () { if (S.ui.confirma === c) { S.ui.confirma = null; atualizar(); } }, 4000);
          return;
        }
        S.ui.confirma = null;
        if (c === 'zerar') {
          l.falas.forEach(function (x) { x.attempts = 0; x.best = null; x.done = false; });
          l.takes.forEach(function (x) { x.done = false; });
          salvarLocal(l); aviso('Progresso zerado'); atualizar();
        } else if (c === 'apagar') {
          apagarLocal(l.id); aviso('Local apagado'); trocar('#inicio');
        } else if (c === 'substituir-tudo') {
          restaurar(true);
        }
        return;
      }
      case 'previa': fazerPrevia(S.ui.rascunho.importar || ''); return;
      case 'escolha':
        S.ui.importacao.escolhas[b.getAttribute('data-i')] = b.getAttribute('data-v');
        document.getElementById('previa').innerHTML = htmlPrevia();
        return;
      case 'importar': importar(); return;
      case 'exportar': exportar(); return;
      case 'restaurar-juntar': restaurar(false); return;
    }
  });

  let notasTimer = 0;
  document.addEventListener('input', function (e) {
    const t = e.target;
    const dr = t.getAttribute && t.getAttribute('data-draft');
    if (dr) {
      S.ui.rascunho[dr] = t.value;
      if (dr === 'importar' && S.ui.importacao) {
        S.ui.importacao = null;
        const p = document.getElementById('previa'); if (p) p.innerHTML = '';
      }
      return;
    }
    const nid = t.getAttribute && t.getAttribute('data-notas');
    if (nid) {
      const l = acharLocal(nid);
      if (!l) return;
      l.notes = t.value;
      const st = document.getElementById('notas-status');
      if (st) st.textContent = 'Salvando…';
      clearTimeout(notasTimer);
      notasTimer = setTimeout(function () {
        salvarLocal(l);
        const st2 = document.getElementById('notas-status');
        if (st2) st2.textContent = 'Salvo automaticamente.';
      }, 500);
    }
  });

  document.addEventListener('change', function (e) {
    const t = e.target;
    if (t.id === 'arq-roteiro' && t.files && t.files[0]) {
      t.files[0].text().then(function (txt) {
        S.ui.rascunho.importar = txt;
        const ta = document.querySelector('[data-draft="importar"]');
        if (ta) ta.value = txt;
        fazerPrevia(txt);
      });
      t.value = '';
    } else if (t.id === 'arq-backup' && t.files && t.files[0]) {
      lerBackup(t.files[0]);
      t.value = '';
    }
  });

  /* ---------- início do app ---------- */
  function iniciar() {
    const alvo = location.hash && location.hash !== '#inicio' ? location.hash : null;
    history.replaceState({ app: true, guarda: true }, '', '#inicio');
    history.pushState({ app: true }, '', '#inicio');
    if (alvo) history.pushState({ app: true, pai: '#inicio' }, '', alvo);
    render();
  }

  DB.abrir().then(function () {
    return Promise.all([DB.todos('locais'), DB.pegar('kv', 'prefs')]);
  }).then(function (r) {
    S.locais = (r[0] || []).map(normalizaLocal).sort(function (a, b) { return a.createdAt - b.createdAt; });
    if (r[1]) Object.assign(S.prefs, r[1]);
    // atualização: passa a usar o máximo do iPhone (4K · 50 Mbps), uma única vez
    if (!S.prefs.video || !S.prefs.video.v2) {
      S.prefs.video = Object.assign({}, S.prefs.video || {}, { res: '4k', fps: 30, mbps: 50, v2: true });
      salvarPrefs();
    }
  }).catch(function () {
    S.semBanco = true;
  }).then(function () {
    iniciar();
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then(function (p) {
        if (p) return true;
        return navigator.storage.persist();
      }).then(function (p) { S.persistente = !!p; }).catch(function () {});
    }
  });

  /* atualização: procura versão nova ao abrir e ao voltar para o app */
  if ('serviceWorker' in navigator) {
    let recarregar = false;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') reg.update().catch(function () {});
        });
      }).catch(function () {});
    });
    // quando a versão nova assume, recarrega (mas nunca no meio de ensaio/gravação)
    const tinhaControle = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!tinhaControle) return;
      const r = rota().nome;
      if (r === 'gravar' || r === 'ensaiar') { recarregar = true; return; }
      location.reload();
    });
    window.addEventListener('popstate', function () {
      if (recarregar && rota().nome !== 'gravar' && rota().nome !== 'ensaiar') location.reload();
    });
    window.addEventListener('hashchange', function () {
      if (recarregar && rota().nome !== 'gravar' && rota().nome !== 'ensaiar') location.reload();
    });
  }

  // usado na etapa 2 (tela Gravar)
  window.SetApp = { S: S, acharLocal: acharLocal, salvarLocal: salvarLocal, salvarPrefs: salvarPrefs, aviso: aviso, voltarPara: voltarPara, trocar: trocar, Tela: Tela, copiarTexto: copiarTexto };
})();
