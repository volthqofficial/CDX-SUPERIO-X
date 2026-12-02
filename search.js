/**
 * search.js — SUPERIO-X-BENCHMARK
 * Controlador de la vista de búsqueda.
 *
 * Cambios aplicados:
 *  - Búsqueda multi-token (AND) con scoring: títulos, descripciones,
 *    canales/fuentes, categorías, runs y navegación.
 *  - La barra SIEMPRE está centrada (no salta al top al hacer focus).
 *  - Cada ítem tiene thumbnail (imagen real o emoji de fallback).
 *  - Atajos de navegación buscables: Overview, Code, News, Settings.
 *  - Sugerencias SOLO al tipear ≥ 1 carácter.
 *  - Glassmorphism + stagger definidos en search.css.
 */
(function () {
  'use strict';

  var VIEW_ID = 'search';
  var DEBOUNCE_MS = 140;

  var section = null;
  var shellEl = null;
  var inputEl = null;
  var suggestionsEl = null;
  var clearBtn = null;

  var state = { query: '', timer: null };

  var ICONS = {
    search:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/></svg>'
  };

  var CATEGORY_IMAGES = {
    reasoning: '🧠',
    language: '💬',
    factual_accuracy: '✓',
    instruction_following: '🎯',
    tool_use: '🔧',
    retrieval: '🔍',
    verification: '🛡️',
    efficiency: '⚡',
    uncategorized: '📦'
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function getCategoryVisual(cat) {
    return CATEGORY_IMAGES[cat] || CATEGORY_IMAGES.uncategorized;
  }

  function pickImage(article) {
    return (article && (article.imageUrl || article.urlToImage || article.image_url)) || null;
  }

  function getState() {
    var candidates = [
      window.SuperioX && window.SuperioX.state,
      window.SuperioXBench && window.SuperioXBench.state,
      window.SuperioState
    ];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && typeof candidates[i] === 'object') return candidates[i];
    }
    return {};
  }

  function buildText(parts) {
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p == null || p === '') continue;
      out.push(String(p).toLowerCase());
    }
    return out.join(' ');
  }

  /* ==========================================================
   * Data collection
   * ========================================================== */
  function getData() {
    var exps = [];
    var cats = [];
    var news = [];
    var codes = [];
    var st = getState();

    // --- Navegación (siempre buscable) ---
    var views = [
      { id: 'overview',    name: 'Overview', subtitle: 'View', image: '📊', isEmoji: true,
        type: 'view', view: 'overview',    searchText: 'overview dashboard home inicio' },
      { id: 'experiments', name: 'Code',     subtitle: 'View', image: '💻', isEmoji: true,
        type: 'view', view: 'experiments', searchText: 'code experiments runs codigo' },
      { id: 'news',        name: 'News',     subtitle: 'View', image: '📰', isEmoji: true,
        type: 'view', view: 'news',        searchText: 'news headlines noticias prensa' },
      { id: 'you',         name: 'Settings', subtitle: 'View', image: '⚙️', isEmoji: true,
        type: 'view', view: 'you',         searchText: 'settings profile account you ajustes' }
    ];

    // --- Experiments ---
    if (Array.isArray(st.experiments)) {
      exps = st.experiments.map(function (e) {
        var cat = String(e.category || 'uncategorized');
        return {
          id: String(e.id || ''),
          name: e.name || e.id || 'unnamed',
          subtitle: cat + (e.status ? ' · ' + e.status : ''),
          image: e.image || getCategoryVisual(cat),
          isEmoji: !e.image,
          type: 'experiment',
          searchText: buildText([e.name, e.id, e.category, e.status, 'experiment overview'])
        };
      });
    }

    // --- Categories ---
    var tax = st.taxonomy && st.taxonomy.categories;
    if (tax && typeof tax === 'object') {
      cats = Object.keys(tax).map(function (k) {
        var meta = tax[k];
        var name = typeof meta === 'string' ? meta : (meta && meta.label) || k;
        return {
          id: k,
          name: name,
          subtitle: 'Category',
          image: getCategoryVisual(k),
          isEmoji: true,
          type: 'category',
          searchText: buildText([name, k, 'category categoria'])
        };
      });
    }

    // --- News (título + descripción + canal) ---
    if (window.App && window.App.state && window.App.state.sourceCache &&
        typeof window.App.state.sourceCache.forEach === 'function') {
      try {
        window.App.state.sourceCache.forEach(function (entry, sourceId) {
          if (!entry || !Array.isArray(entry.articles)) return;
          var srcMeta = (window.App.config && window.App.config.SOURCE_BY_ID &&
                         window.App.config.SOURCE_BY_ID[sourceId]) || {};
          entry.articles.slice(0, 25).forEach(function (a) {
            var img = pickImage(a);
            if (!img && srcMeta.logo) img = srcMeta.logo;
            var channel = (a.source && (a.source.name || a.source.id)) ||
                          srcMeta.name || sourceId;
            news.push({
              id: sourceId + ':' + (a.url || a.title || Math.random()),
              name: a.title || '',
              subtitle: 'News · ' + channel,
              image: img,
              isEmoji: !img,
              type: 'news',
              url: a.url || '#',
              searchText: buildText([
                a.title,
                a.description,
                a.content,
                channel,
                sourceId,
                'news article noticia'
              ])
            });
          });
        });
      } catch (e) { /* noop */ }
    }

    // --- History local (runs) ---
    try {
      var raw = localStorage.getItem('superio-x-benchmark-history');
      if (raw) {
        var parsed = JSON.parse(raw);
        (parsed.records || []).slice(0, 20).forEach(function (r) {
          codes.push({
            id: r.id,
            name: r.variant || r.id,
            subtitle: 'Run · ' + (r.status || 'unknown'),
            image: getCategoryVisual(r.variant),
            isEmoji: true,
            type: 'code',
            searchText: buildText([r.variant, r.id, r.status, 'run code ejecucion'])
          });
        });
      }
    } catch (e) { /* noop */ }

    return { exps: exps, cats: cats, news: news, codes: codes, views: views };
  }

  /* ==========================================================
   * Suggestion renderer
   * ========================================================== */
  function renderSuggestion(item) {
    var thumb;
    if (item.image && !item.isEmoji) {
      thumb =
        '<span class="defs-suggestion__thumb">' +
          '<img src="' + esc(item.image) + '" alt="" loading="lazy" ' +
          'onerror="this.parentNode.classList.add(\'defs-suggestion__thumb--fallback\');this.remove();">' +
        '</span>';
    } else {
      thumb =
        '<span class="defs-suggestion__thumb defs-suggestion__thumb--emoji">' +
          esc(item.image || '•') +
        '</span>';
    }

    return (
      '<button type="button" class="defs-suggestion" ' +
              'data-type="' + esc(item.type) + '" ' +
              'data-id="' + esc(item.id) + '"' +
              (item.view ? ' data-view="' + esc(item.view) + '"' : '') +
              (item.url ? ' data-url="' + esc(item.url) + '"' : '') + '>' +
        thumb +
        '<span class="defs-suggestion__body">' +
          '<span class="defs-suggestion__word">' + esc(item.name) + '</span>' +
          '<span class="defs-suggestion__meta">' + esc(item.subtitle) + '</span>' +
        '</span>' +
        '<span class="defs-suggestion__chevron" aria-hidden="true">›</span>' +
      '</button>'
    );
  }

  /* ==========================================================
   * Search (multi-token AND + scoring)
   * ========================================================== */
  function performSearch(q) {
    var data = getData();
    var qLower = q.toLowerCase().trim();
    var tokens = qLower.split(/\s+/).filter(Boolean);
    if (!tokens.length) return { total: 0, html: '' };

    function scoreItem(item) {
      var text = item.searchText || '';
      var s = 0;
      for (var i = 0; i < tokens.length; i++) {
        var idx = text.indexOf(tokens[i]);
        if (idx === -1) return 0;
        var prev = idx > 0 ? text.charAt(idx - 1) : ' ';
        s += /[\s\W_]/.test(prev) ? 3 : 1;
      }
      var nameLower = (item.name || '').toLowerCase();
      if (nameLower.indexOf(qLower) !== -1) s += 10;
      if (nameLower.indexOf(qLower) === 0) s += 5;
      return s;
    }

    var pool = []
      .concat(data.exps)
      .concat(data.codes)
      .concat(data.cats)
      .concat(data.news)
      .concat(data.views);

    var scored = [];
    for (var i = 0; i < pool.length; i++) {
      var s = scoreItem(pool[i]);
      if (s > 0) scored.push({ item: pool[i], score: s });
    }
    scored.sort(function (a, b) { return b.score - a.score; });

    var limits = { experiment: 4, code: 3, category: 3, news: 5, view: 4 };
    var byType = { experiment: [], code: [], category: [], news: [], view: [] };
    for (var j = 0; j < scored.length; j++) {
      var t = scored[j].item.type;
      if (byType[t] && byType[t].length < limits[t]) {
        byType[t].push(scored[j].item);
      }
    }

    var groups = [
      { label: 'Experiments', items: byType.experiment },
      { label: 'Runs',        items: byType.code },
      { label: 'Categories',  items: byType.category },
      { label: 'News',        items: byType.news },
      { label: 'Go to',       items: byType.view }
    ].filter(function (g) { return g.items.length; });

    var total = groups.reduce(function (n, g) { return n + g.items.length; }, 0);
    if (!total) return { total: 0, html: '' };

    var html = groups.map(function (g) {
      return (
        '<div class="defs-suggestions__section-label">' + esc(g.label.toUpperCase()) + '</div>' +
        g.items.map(renderSuggestion).join('')
      );
    }).join('');

    return { total: total, html: html };
  }

  /* ==========================================================
   * Render
   * ========================================================== */
  function render() {
    if (!inputEl) return;
    var q = state.query.trim();
    if (clearBtn) clearBtn.hidden = !q;

    if (!q) {
      suggestionsEl.classList.remove('is-open');
      suggestionsEl.innerHTML = '';
      return;
    }

    var res = performSearch(q);
    if (res.total === 0) {
      suggestionsEl.classList.remove('is-open');
      suggestionsEl.innerHTML = '';
      return;
    }

    suggestionsEl.innerHTML = res.html;
    suggestionsEl.classList.add('is-open');
  }

  /* ==========================================================
   * Init
   * ========================================================== */
  function initView() {
    section = document.getElementById('view-search');
    if (!section) return;
    if (section.querySelector('#search-input')) return;

    section.innerHTML = [
      '<div class="defs-blobs" aria-hidden="true">',
        '<div class="defs-blob defs-blob--blue"></div>',
        '<div class="defs-blob defs-blob--green"></div>',
        '<div class="defs-blob defs-blob--violet"></div>',
        '<div class="defs-blob defs-blob--red"></div>',
      '</div>',
      '<div class="defs-shell" id="search-shell">',
        '<div class="defs-search-anchor">',
          '<div class="defs-header">',
            '<h1 class="defs-header__title">SEARCH</h1>',
            '<p class="defs-header__sub">Overviews, Code, News, Settings and more.</p>',
          '</div>',
          '<div class="defs-search">',
            '<span class="defs-search__icon">' + ICONS.search + '</span>',
            '<input type="search" id="search-input" class="defs-search__input" ' +
                   'placeholder="Search titles, channels, categories…" ' +
                   'autocomplete="off" spellcheck="false" ' +
                   'enterkeyhint="search" aria-label="Search">',
            '<div class="defs-search__actions">',
              '<button type="button" class="defs-search__clear" id="search-clear" ' +
                       'aria-label="Clear search" hidden>×</button>',
            '</div>',
          '</div>',
          '<div class="defs-suggestions" id="search-suggestions"></div>',
        '</div>',
      '</div>'
    ].join('');

    shellEl = section.querySelector('#search-shell');
    inputEl = section.querySelector('#search-input');
    suggestionsEl = section.querySelector('#search-suggestions');
    clearBtn = section.querySelector('#search-clear');

    // --- Input ---
    inputEl.addEventListener('input', function (e) {
      state.query = e.target.value;
      if (state.query.trim()) {
        shellEl.classList.add('is-active');
      } else {
        shellEl.classList.remove('is-active');
      }
      clearTimeout(state.timer);
      state.timer = setTimeout(render, DEBOUNCE_MS);
    });

    inputEl.addEventListener('focus', function () {
      // Solo render si ya hay texto; el shell NO se mueve.
      if (state.query.trim()) {
        shellEl.classList.add('is-active');
        render();
      }
    });

    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        state.query = '';
        inputEl.value = '';
        shellEl.classList.remove('is-active');
        render();
      }
    });

    // --- Click fuera ---
    document.addEventListener('click', function (e) {
      if (e.target.closest('.defs-search-anchor')) return;
      suggestionsEl.classList.remove('is-open');
    });

    // --- Clear ---
    clearBtn.addEventListener('click', function () {
      state.query = '';
      inputEl.value = '';
      shellEl.classList.remove('is-active');
      inputEl.focus();
      render();
    });

    // --- Suggestion click ---
    suggestionsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.defs-suggestion');
      if (!btn) return;

      var type = btn.getAttribute('data-type');
      var view = btn.getAttribute('data-view');
      var url  = btn.getAttribute('data-url');

      if (type === 'view') {
        if (view && window.SuperioNav) window.SuperioNav.setView(view);
        return;
      }
      if (type === 'experiment' || type === 'code' || type === 'category') {
        if (window.SuperioNav) window.SuperioNav.setView('experiments');
        return;
      }
      if (type === 'news') {
        if (url && url !== '#') window.open(url, '_blank', 'noopener');
        else if (window.SuperioNav) window.SuperioNav.setView('news');
      }
    });
  }

  /* ==========================================================
   * Hooks
   * ========================================================== */
  document.addEventListener('superio:view-change', function (e) {
    if (e.detail && e.detail.view === VIEW_ID) {
      initView();
      setTimeout(function () {
        if (inputEl) inputEl.focus();
        // Sin is-active: la barra se queda centrada.
      }, 100);
    } else {
      if (shellEl) shellEl.classList.remove('is-active');
      if (suggestionsEl) suggestionsEl.classList.remove('is-open');
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (window.SuperioNav && window.SuperioNav.getView() === VIEW_ID) initView();
    });
  } else {
    if (window.SuperioNav && window.SuperioNav.getView() === VIEW_ID) initView();
  }
})();