/* Teleprompter: linha de leitura no meio da tela, controles embaixo. */
(function () {
  'use strict';
  const VELOCIDADES = [6, 10, 15, 21, 28, 36, 45, 55]; // px por segundo
  const FONTE_MIN = 22, FONTE_MAX = 140, FONTE_PASSO = 4; // letra grande para tablet
  const MARGEM_MIN = 0, MARGEM_MAX = 30, MARGEM_PASSO = 3, MARGEM_PADRAO = 3; // % da largura, em cada lado

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* opts: {
       text, titulo, temAnterior, temProxima,
       prefs {speedLevel, fontSize, mirror}, salvarPrefs(),
       aoSair(), aoAnterior(), aoProxima(), copiar(texto),
       centro: 'rolar' | 'rec',     // botão grande do meio
       aoRec(),                     // modo gravar: toque no REC
       fundo: HTMLElement opcional  // camada atrás do texto (câmera)
     } */
  function montar(raiz, opts) {
    const prefs = opts.prefs;
    let pos = 0;           // posição em pixels (decimal)
    let estado = 'parado'; // parado | contagem | rolando | fim
    let raf = 0, ultimo = 0, timerContagem = 0;
    let maxPos = 0;

    raiz.innerHTML =
      '<div class="prompter' + (opts.centro === 'rec' ? ' gravar' : '') + '">' +
        '<div class="p-palco">' +
          '<div class="p-faixa"></div>' +
          '<div class="p-conteudo"><div class="p-texto"></div></div>' +
          '<div class="p-linha"></div>' +
          '<div class="p-contagem" hidden></div>' +
          '<div class="p-tecla" hidden></div>' +
        '</div>' +
        '<div class="p-controles">' +
          '<div class="p-linha1">' +
            '<button class="p-btn p-sair" data-p="sair">← Sair</button>' +
            '<button class="p-btn p-seta" data-p="anterior" aria-label="Fala anterior">◀</button>' +
            '<div class="p-nome"></div>' +
            '<button class="p-btn p-seta" data-p="proxima" aria-label="Próxima fala">▶</button>' +
          '</div>' +
          '<div class="p-linha2">' +
            '<button class="p-btn p-mais" data-p="devagar" aria-label="Mais devagar">−</button>' +
            (opts.centro === 'rec'
              ? '<div class="p-rec-caixa"><button class="p-rec" data-p="rec" aria-label="Gravar"><span class="p-rec-icone"></span></button><span class="p-sub p-vel"></span></div>'
              : '<button class="p-btn p-rolar" data-p="rolar"><span class="p-rolar-txt"></span><span class="p-sub p-vel"></span></button>') +
            '<button class="p-btn p-mais" data-p="rapido" aria-label="Mais rápido">+</button>' +
          '</div>' +
          '<div class="p-linha3">' +
            '<button class="p-btn" data-p="menor">A−</button>' +
            '<button class="p-btn" data-p="maior">A+</button>' +
            '<button class="p-btn" data-p="copiar">Copiar</button>' +
            '<button class="p-btn" data-p="espelhar">Espelhar</button>' +
          '</div>' +
          '<div class="p-linha4">' +
            '<button class="p-btn" data-p="margem-menos" aria-label="Diminuir margens">Margem −</button>' +
            '<div class="p-margem"></div>' +
            '<button class="p-btn" data-p="margem-mais" aria-label="Aumentar margens">Margem +</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    const el = raiz.querySelector('.prompter');
    const palco = el.querySelector('.p-palco');
    const conteudo = el.querySelector('.p-conteudo');
    const texto = el.querySelector('.p-texto');
    const linha = el.querySelector('.p-linha');
    const faixa = el.querySelector('.p-faixa');
    const contagem = el.querySelector('.p-contagem');
    if (opts.fundo) el.insertBefore(opts.fundo, el.firstChild);

    function q(p) { return el.querySelector('[data-p="' + p + '"]'); }

    function setTexto(t, titulo, temAnt, temProx) {
      texto.innerHTML = esc(t).replace(/\n/g, '<br>');
      el.querySelector('.p-nome').innerHTML = esc(titulo) + (opts.versao ? ' <span class="p-versao">v' + esc(opts.versao) + '</span>' : '');
      q('anterior').disabled = !temAnt;
      q('proxima').disabled = !temProx;
      parar();
      pos = 0;
      estado = 'parado';
      medir();
      atualiza();
    }

    function medir() {
      const rodava = estado === 'rolando';
      if (rodava) pararAnim();
      const h = palco.clientHeight;
      const linhaY = Math.round(h * 0.5); // linha de leitura no meio da tela
      linha.style.top = linhaY + 'px';
      faixa.style.top = '0px';
      conteudo.style.paddingTop = (linhaY + 6) + 'px';
      conteudo.style.fontSize = prefs.fontSize + 'px';
      aplicaMargem();
      faixa.style.height = Math.min(h, linhaY + prefs.fontSize * 1.35 * 4 + 30) + 'px';
      maxPos = texto.offsetHeight + 6 + prefs.fontSize * 0.4;
      if (pos > maxPos) pos = maxPos;
      aplica();
      if (rodava) iniciarAnim();
    }

    function transf(p) {
      return 'translate3d(0,' + (-p).toFixed(2) + 'px,0)' + (prefs.mirror ? ' scaleX(-1)' : '');
    }
    function aplica() {
      conteudo.style.transform = transf(pos);
    }

    /* Rolagem feita pela placa de vídeo (Web Animations): o texto anda sozinho,
       sem o JavaScript mexer a cada quadro. A posição é calculada pelo tempo. */
    let anim = null, animPos0 = 0, animVel = 0;
    const temAnimacao = typeof conteudo.animate === 'function';
    function velAtual() { return VELOCIDADES[prefs.speedLevel - 1]; }
    function iniciarAnim() {
      pararAnim();
      const restante = maxPos - pos;
      if (restante <= 0.5) { chegouFim(); return; }
      if (!temAnimacao) { ultimo = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(quadro); return; }
      animPos0 = pos; animVel = velAtual();
      anim = conteudo.animate([{ transform: transf(pos) }, { transform: transf(maxPos) }],
        { duration: restante / animVel * 1000, easing: 'linear', fill: 'forwards' });
      anim.onfinish = function () {
        if (!anim) return;
        const a = anim;
        anim = null; pos = maxPos; aplica();
        a.cancel(); // solta o "fill" da animação para o estilo valer de novo
        chegouFim();
      };
    }
    function pararAnim() {
      cancelAnimationFrame(raf); raf = 0;
      if (!anim) return;
      const a = anim; anim = null;
      const t = typeof a.currentTime === 'number' ? a.currentTime : 0;
      pos = Math.min(maxPos, animPos0 + animVel * t / 1000);
      a.onfinish = null;
      aplica();
      a.cancel();
    }
    function chegouFim() {
      if (estado !== 'rolando') return;
      estado = 'fim';
      atualiza();
      if (opts.aoFim) opts.aoFim();
    }

    function atualiza() {
      const vel = el.querySelector('.p-vel');
      vel.textContent = 'Velocidade ' + prefs.speedLevel + ' de 8';
      const rolar = q('rolar');
      if (rolar) {
        const t = rolar.querySelector('.p-rolar-txt');
        if (estado === 'rolando' || estado === 'contagem') t.textContent = '❚❚ Pausar';
        else if (estado === 'fim') t.textContent = '↺ Do início';
        else t.textContent = '▲ Rolar texto';
      }
      q('devagar').disabled = prefs.speedLevel <= 1;
      q('rapido').disabled = prefs.speedLevel >= 8;
      q('menor').disabled = prefs.fontSize <= FONTE_MIN;
      q('maior').disabled = prefs.fontSize >= FONTE_MAX;
      q('espelhar').classList.toggle('ativo', !!prefs.mirror);
      q('margem-menos').disabled = margem() <= MARGEM_MIN;
      q('margem-mais').disabled = margem() >= MARGEM_MAX;
      el.querySelector('.p-margem').textContent = margem() + '%';
      el.classList.toggle('rodando', estado === 'rolando' || estado === 'contagem');
    }

    function quadro(t) {
      if (estado !== 'rolando') return;
      const dt = Math.min(0.5, Math.max(0, (t - ultimo) / 1000));
      ultimo = t;
      pos += VELOCIDADES[prefs.speedLevel - 1] * dt;
      if (pos >= maxPos) {
        pos = maxPos;
        aplica();
        chegouFim();
        return;
      }
      aplica();
      raf = requestAnimationFrame(quadro);
    }

    function comecarRolagem() {
      estado = 'rolando';
      atualiza();
      iniciarAnim();
    }

    // contagem 3-2-1; ao terminar chama depois()
    function contar(depois) {
      parar();
      if (estado === 'fim' || pos >= maxPos) { pos = 0; aplica(); }
      estado = 'contagem';
      atualiza();
      let n = 3;
      contagem.hidden = false;
      contagem.textContent = n;
      timerContagem = setInterval(function () {
        n--;
        if (n > 0) { contagem.textContent = n; return; }
        clearInterval(timerContagem); timerContagem = 0;
        contagem.hidden = true;
        depois();
      }, 1000);
    }

    function parar() {
      pararAnim();
      if (timerContagem) { clearInterval(timerContagem); timerContagem = 0; }
      contagem.hidden = true;
      if (estado === 'rolando' || estado === 'contagem') estado = 'parado';
    }

    function pausar() { parar(); atualiza(); }

    function margem() {
      const m = typeof prefs.margem === 'number' ? prefs.margem : MARGEM_PADRAO;
      return Math.max(MARGEM_MIN, Math.min(MARGEM_MAX, m));
    }
    // margens laterais iguais dos dois lados: o texto fica centralizado numa coluna mais estreita
    function aplicaMargem() {
      const m = margem();
      conteudo.style.paddingLeft = 'calc(14px + env(safe-area-inset-left, 0px) + ' + m + '%)';
      conteudo.style.paddingRight = 'calc(14px + env(safe-area-inset-right, 0px) + ' + m + '%)';
    }
    function mudaMargem(d) {
      const rodava = estado === 'rolando';
      if (rodava) pararAnim();
      const antigo = texto.offsetHeight || 1;
      prefs.margem = Math.max(MARGEM_MIN, Math.min(MARGEM_MAX, margem() + d));
      aplicaMargem();
      pos = pos * (texto.offsetHeight / antigo);
      if (rodava) estado = 'parado';
      medir();
      if (rodava) { estado = 'rolando'; iniciarAnim(); }
      opts.salvarPrefs();
      atualiza();
    }

    function mudaFonte(d) {
      const rodava = estado === 'rolando';
      if (rodava) pararAnim();
      const antigo = texto.offsetHeight || 1;
      prefs.fontSize = Math.max(FONTE_MIN, Math.min(FONTE_MAX, prefs.fontSize + d));
      conteudo.style.fontSize = prefs.fontSize + 'px';
      pos = pos * (texto.offsetHeight / antigo);
      if (rodava) estado = 'parado';
      medir();
      if (rodava) { estado = 'rolando'; iniciarAnim(); }
      opts.salvarPrefs();
      atualiza();
    }

    function clique(e) {
      const b = e.target.closest('[data-p]');
      if (!b || b.disabled) return;
      const p = b.getAttribute('data-p');
      if (b.blur) b.blur();
      if (p === 'sair') opts.aoSair();
      else if (p === 'anterior') opts.aoAnterior();
      else if (p === 'proxima') opts.aoProxima();
      else if (p === 'devagar' || p === 'rapido') {
        const rodava = estado === 'rolando';
        if (rodava) pararAnim();
        prefs.speedLevel = Math.max(1, Math.min(8, prefs.speedLevel + (p === 'rapido' ? 1 : -1)));
        if (rodava) iniciarAnim();
        opts.salvarPrefs(); atualiza();
      }
      else if (p === 'rolar') {
        if (estado === 'rolando' || estado === 'contagem') pausar();
        else contar(comecarRolagem);
      }
      else if (p === 'rec') { if (opts.aoRec) opts.aoRec(); }
      else if (p === 'menor') mudaFonte(-FONTE_PASSO);
      else if (p === 'maior') mudaFonte(FONTE_PASSO);
      else if (p === 'margem-menos') mudaMargem(-MARGEM_PASSO);
      else if (p === 'margem-mais') mudaMargem(MARGEM_PASSO);
      else if (p === 'copiar') opts.copiar(texto.innerText);
      else if (p === 'espelhar') {
        const rodava = estado === 'rolando';
        if (rodava) pararAnim();
        prefs.mirror = !prefs.mirror; opts.salvarPrefs(); aplica();
        if (rodava) iniciarAnim();
        atualiza();
      }
    }
    el.addEventListener('click', clique);

    /* Controle remoto Bluetooth / teclado: o controle manda "teclas".
       Cada tecla aperta o botão correspondente da tela.
       Tecla desconhecida: o app mostra botões para "aprender" o que ela faz (fica guardado). */
    const TECLAS = {
      ' ': 'rolar', 'Spacebar': 'rolar', 'Enter': 'rolar', 'MediaPlayPause': 'rolar', 'MediaPlay': 'rolar', 'MediaPause': 'rolar', 'k': 'rolar', 'K': 'rolar',
      // nomes comuns do botão OK/centro de controles remotos
      'Select': 'rolar', 'Accept': 'rolar', 'OK': 'rolar', 'Ok': 'rolar', 'MediaSelect': 'rolar', 'Execute': 'rolar', 'Return': 'rolar',
      'ArrowRight': 'proxima', 'PageDown': 'proxima', 'MediaTrackNext': 'proxima',
      'ArrowLeft': 'anterior', 'PageUp': 'anterior', 'MediaTrackPrevious': 'anterior',
      'ArrowUp': 'rapido', 'ArrowDown': 'devagar',
      '+': 'maior', '=': 'maior', '-': 'menor', '_': 'menor',
      'Escape': 'sair', 'Esc': 'sair'
    };
    const TECLAS_CODIGO = { 'NumpadEnter': 'rolar', 'Enter': 'rolar', 'Space': 'rolar' };
    const TECLAS_NUMERO = { 13: 'rolar', 32: 'rolar', 23: 'rolar', 66: 'rolar' };
    const NOMES_ACAO = {
      rolar: 'rolar / pausar', proxima: 'próxima fala', anterior: 'fala anterior',
      rapido: 'mais rápido', devagar: 'mais devagar', maior: 'letra maior', menor: 'letra menor', sair: 'sair'
    };
    const NOMES_TECLA = {
      ' ': 'Espaço', 'Spacebar': 'Espaço', 'Enter': 'Enter', 'ArrowRight': '→', 'ArrowLeft': '←', 'ArrowUp': '↑', 'ArrowDown': '↓',
      'PageDown': 'Page Down', 'PageUp': 'Page Up', 'Escape': 'Esc', 'MediaPlayPause': 'Play/Pausa'
    };
    function idTecla(e) {
      if (e.key && e.key !== 'Unidentified' && e.key !== 'Dead') return 'k:' + e.key;
      if (e.code) return 'c:' + e.code;
      return 'n:' + (e.keyCode || e.which || 0);
    }
    function nomeTecla(e) {
      if (NOMES_TECLA[e.key]) return NOMES_TECLA[e.key];
      if (e.key && e.key !== 'Unidentified' && e.key !== 'Dead') return e.key;
      if (e.code) return e.code;
      return 'código ' + (e.keyCode || e.which || '?');
    }
    function acaoDaTecla(e) {
      const aprendidas = prefs.teclas || {};
      return aprendidas[idTecla(e)] || TECLAS[e.key] || TECLAS_CODIGO[e.code] || TECLAS_NUMERO[e.keyCode || e.which] || null;
    }

    const $tecla = el.querySelector('.p-tecla');
    let timerTecla = 0;
    function mostraTecla(txt) {
      $tecla.textContent = txt;
      $tecla.hidden = false;
      clearTimeout(timerTecla);
      timerTecla = setTimeout(function () { $tecla.hidden = true; }, 1800);
    }

    // painel para "aprender" uma tecla nova
    palco.insertAdjacentHTML('beforeend',
      '<div class="p-aprender" hidden>' +
        '<div class="p-aprender-txt"></div>' +
        '<div class="p-aprender-bts">' +
          '<button class="p-btn" data-aprender="rolar">▶ Rolar/Pausar</button>' +
          '<button class="p-btn" data-aprender="proxima">Próxima fala</button>' +
          '<button class="p-btn" data-aprender="anterior">Fala anterior</button>' +
          '<button class="p-btn" data-aprender="">Fechar</button>' +
        '</div>' +
      '</div>');
    const $aprender = palco.querySelector('.p-aprender');
    let teclaPendente = null, timerAprender = 0;
    function oferecerAprender(e) {
      teclaPendente = { id: idTecla(e), nome: nomeTecla(e) };
      $aprender.querySelector('.p-aprender-txt').textContent = '🎮 O controle mandou "' + teclaPendente.nome + '". Usar esse botão para:';
      $aprender.hidden = false;
      $tecla.hidden = true;
      clearTimeout(timerAprender);
      timerAprender = setTimeout(fecharAprender, 10000);
    }
    function fecharAprender() { $aprender.hidden = true; teclaPendente = null; clearTimeout(timerAprender); }
    $aprender.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    $aprender.addEventListener('pointerup', function (e) { e.stopPropagation(); });
    $aprender.addEventListener('click', function (e) {
      const b = e.target.closest('[data-aprender]');
      if (!b) return;
      e.stopPropagation();
      const acao = b.getAttribute('data-aprender');
      if (acao && teclaPendente) {
        prefs.teclas = Object.assign({}, prefs.teclas || {});
        prefs.teclas[teclaPendente.id] = acao;
        opts.salvarPrefs();
        const nome = teclaPendente.nome;
        fecharAprender();
        mostraTecla('✔ "' + nome + '" agora faz: ' + NOMES_ACAO[acao]);
      } else fecharAprender();
    });

    function tecla(e) {
      const alvo = e.target;
      if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA')) return;
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].indexOf(e.key) >= 0) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return; // atalhos do sistema (⌘R etc.) ficam livres
      const acao = acaoDaTecla(e);
      const nome = nomeTecla(e);
      e.preventDefault();
      if (!acao) { if (!e.repeat) oferecerAprender(e); return; }
      if (e.repeat && (acao === 'rolar' || acao === 'sair' || acao === 'proxima' || acao === 'anterior')) return; // segurar não repete
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (!$aprender.hidden) fecharAprender();
      const b = q(acao);
      mostraTecla('🎮 ' + nome + ' → ' + NOMES_ACAO[acao] + (b && b.disabled ? ' (indisponível)' : ''));
      if (b && !b.disabled) b.click();
    }
    document.addEventListener('keydown', tecla);

    // toque no texto: pausa; arrastar (parado) move o texto
    let toqueY = null, moveu = false;
    function inicioToque(e) {
      toqueY = e.clientY; moveu = false;
    }
    function moveToque(e) {
      if (toqueY === null) return;
      const dy = e.clientY - toqueY;
      if (!moveu && Math.abs(dy) < 8) return;
      if (estado === 'rolando' || estado === 'contagem') return;
      if (opts.travarArraste && opts.travarArraste()) return;
      moveu = true;
      pos = Math.max(0, Math.min(maxPos, pos - dy));
      toqueY = e.clientY;
      if (estado === 'fim' && pos < maxPos) estado = 'parado';
      aplica(); atualiza();
    }
    function fimToque() {
      if (toqueY === null) return;
      toqueY = null;
      if (moveu) return;
      if (opts.aoTocarTexto) opts.aoTocarTexto();
      else if (estado === 'rolando' || estado === 'contagem') pausar();
    }
    palco.addEventListener('pointerdown', inicioToque);
    palco.addEventListener('pointermove', moveToque);
    palco.addEventListener('pointerup', fimToque);
    palco.addEventListener('pointercancel', function () { toqueY = null; });

    let ro = null;
    if ('ResizeObserver' in window) { ro = new ResizeObserver(medir); ro.observe(palco); }
    else window.addEventListener('resize', medir);

    setTexto(opts.text, opts.titulo, opts.temAnterior, opts.temProxima);

    return {
      setTexto: setTexto,
      contar: contar,
      comecarRolagem: comecarRolagem,
      pausar: pausar,
      inicio: function () { parar(); pos = 0; estado = 'parado'; aplica(); atualiza(); },
      estado: function () { return estado; },
      posicao: function () { return anim ? Math.min(maxPos, animPos0 + animVel * (anim.currentTime || 0) / 1000) : pos; },
      elemento: el,
      destruir: function () {
        parar();
        if (ro) ro.disconnect(); else window.removeEventListener('resize', medir);
        el.removeEventListener('click', clique);
        document.removeEventListener('keydown', tecla);
        clearTimeout(timerTecla);
        clearTimeout(timerAprender);
        raiz.innerHTML = '';
      }
    };
  }

  window.Prompter = { montar: montar, VELOCIDADES: VELOCIDADES };
})();
