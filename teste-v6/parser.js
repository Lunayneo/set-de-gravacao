/* Leitor do roteiro em texto simples.
   Formato:
   # Nome do local
   > Regra de filmagem
   = Rótulo: valor
   ## Rótulo da fala | indicação de imagem
   Texto da fala...
   - [externa] descrição do take
   - [interna] descrição do take
*/
(function () {
  'use strict';

  function semAcento(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function chave(s) {
    return semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function limpa(s) {
    return String(s).replace(/\s+/g, ' ').trim();
  }

  function parseRoteiro(texto) {
    const linhas = String(texto || '').replace(/^﻿/, '').split(/\r\n|\r|\n/);
    const locais = [];
    const erros = [];
    let local = null;
    let fala = null;

    function fechaFala() {
      if (!fala) return;
      // junta linhas, mantém parágrafos (no máximo 1 linha em branco seguida)
      const t = fala._linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      fala.text = t;
      if (!t) erros.push({ linha: fala._linha, msg: 'A fala "' + fala.label + '" está sem texto.' });
      delete fala._linhas; delete fala._linha;
      fala = null;
    }

    for (let i = 0; i < linhas.length; i++) {
      const n = i + 1;
      const t = linhas[i].replace(/[ \t]/g, ' ').trim();
      let m;

      if ((m = t.match(/^#{2,}\s*(.*)$/))) {
        fechaFala();
        if (!local) { erros.push({ linha: n, msg: 'Fala antes de qualquer local. Escreva "# Nome do local" antes.' }); continue; }
        const partes = m[1].split('|');
        const label = limpa(partes.shift() || '');
        const img = limpa(partes.join('|'));
        if (!label) { erros.push({ linha: n, msg: 'Fala sem rótulo. Use "## Rótulo | imagem".' }); continue; }
        fala = { label: label, img: img, text: '', _linhas: [], _linha: n };
        local.falas.push(fala);
        continue;
      }
      if ((m = t.match(/^#\s*(.*)$/))) {
        fechaFala();
        const nome = limpa(m[1]);
        if (!nome) { erros.push({ linha: n, msg: 'Local sem nome. Use "# Nome do local".' }); local = null; continue; }
        local = { name: nome, rules: [], info: [], falas: [], takes: [], _linha: n };
        locais.push(local);
        continue;
      }
      if ((m = t.match(/^>\s*(.*)$/))) {
        fechaFala();
        if (!local) { erros.push({ linha: n, msg: 'Regra antes de qualquer local. Escreva "# Nome do local" antes.' }); continue; }
        const r = limpa(m[1]);
        if (r) local.rules.push(r);
        continue;
      }
      if ((m = t.match(/^=\s*(.*)$/))) {
        fechaFala();
        if (!local) { erros.push({ linha: n, msg: 'Informação antes de qualquer local. Escreva "# Nome do local" antes.' }); continue; }
        const corpo = m[1];
        const p = corpo.indexOf(':');
        if (p < 0) { erros.push({ linha: n, msg: 'Informação sem ":". Use "= Rótulo: valor".' }); continue; }
        const label = limpa(corpo.slice(0, p));
        const value = limpa(corpo.slice(p + 1));
        if (!label) { erros.push({ linha: n, msg: 'Informação sem rótulo antes do ":".' }); continue; }
        local.info.push({ label: label, value: value });
        continue;
      }
      if ((m = t.match(/^[-–—•*]\s*\[([^\]]*)\]\s*(.*)$/))) {
        fechaFala();
        if (!local) { erros.push({ linha: n, msg: 'Take antes de qualquer local. Escreva "# Nome do local" antes.' }); continue; }
        const a = chave(m[1]);
        let area = null;
        if (a.indexOf('ext') >= 0) area = 'externa';
        else if (a.indexOf('int') >= 0) area = 'interna';
        if (!area) { erros.push({ linha: n, msg: 'Área "[' + m[1] + ']" desconhecida. Use [externa] ou [interna].' }); continue; }
        const desc = limpa(m[2]);
        if (!desc) { erros.push({ linha: n, msg: 'Take sem descrição.' }); continue; }
        local.takes.push({ area: area, text: desc });
        continue;
      }
      if (t === '') {
        if (fala) fala._linhas.push('');
        continue;
      }
      // texto comum
      if (fala) { fala._linhas.push(t); continue; }
      if (!local) erros.push({ linha: n, msg: 'Texto antes do primeiro local. Comece com "# Nome do local".' });
      else erros.push({ linha: n, msg: 'Texto solto fora de uma fala. Comece a fala com "## Rótulo | imagem".' });
    }
    fechaFala();

    locais.forEach(function (l) {
      if (!l.falas.length && !l.takes.length && !l.rules.length && !l.info.length) {
        erros.push({ linha: l._linha, msg: 'O local "' + l.name + '" está vazio.' });
      }
      delete l._linha;
    });
    if (!locais.length && !erros.length) erros.push({ linha: 1, msg: 'Nenhum local encontrado. Comece com "# Nome do local".' });

    erros.sort(function (a, b) { return a.linha - b.linha; });
    return { locais: locais, erros: erros };
  }

  window.Roteiro = { parse: parseRoteiro, chave: chave };
})();
