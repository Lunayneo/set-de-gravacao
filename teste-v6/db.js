/* Armazenamento local no aparelho (IndexedDB). Nada sai do iPhone. */
(function () {
  'use strict';
  const NOME = 'set-de-gravacao';
  let db = null;

  function abrir() {
    return new Promise(function (res, rej) {
      if (!('indexedDB' in window)) { rej(new Error('Sem IndexedDB')); return; }
      const r = indexedDB.open(NOME, 1);
      r.onupgradeneeded = function () {
        const d = r.result;
        if (!d.objectStoreNames.contains('locais')) d.createObjectStore('locais', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      r.onsuccess = function () { db = r.result; res(); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function tx(store, modo, fn) {
    return new Promise(function (res, rej) {
      const t = db.transaction(store, modo);
      const s = t.objectStore(store);
      let out;
      const req = fn(s);
      if (req) req.onsuccess = function () { out = req.result; };
      t.oncomplete = function () { res(out); };
      t.onerror = function () { rej(t.error); };
      t.onabort = function () { rej(t.error); };
    });
  }

  window.DB = {
    abrir: abrir,
    todos: function (store) { return tx(store, 'readonly', function (s) { return s.getAll(); }); },
    pegar: function (store, key) { return tx(store, 'readonly', function (s) { return s.get(key); }); },
    salvar: function (store, val, key) {
      // grava uma cópia "limpa" (sem referências estranhas)
      const v = JSON.parse(JSON.stringify(val));
      return tx(store, 'readwrite', function (s) { return key === undefined ? s.put(v) : s.put(v, key); });
    },
    apagar: function (store, key) { return tx(store, 'readwrite', function (s) { return s.delete(key); }); },
    limpar: function (store) { return tx(store, 'readwrite', function (s) { return s.clear(); }); }
  };
})();
