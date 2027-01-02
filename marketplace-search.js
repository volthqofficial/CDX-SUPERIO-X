/* marketplace-search.js — universal search over the shared data module.
   Searches products and providers. No separate hardcoded list exists. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.search) return;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function normalize(value) {
    return String(value || '').toLowerCase().trim();
  }

  function score(haystacks, query) {
    var best = 0;
    haystacks.forEach(function (text, i) {
      var value = normalize(text);
      if (!value) return;
      var weight = i === 0 ? 3 : 1; /* name matches outrank everything */
      if (value === query) best = Math.max(best, 100 * weight);
      else if (value.indexOf(query) === 0) best = Math.max(best, 60 * weight);
      else if (value.indexOf(query) !== -1) best = Math.max(best, 30 * weight);
    });
    return best;
  }

  function searchCatalog(data, rawQuery, selectorState) {
    var query = normalize(rawQuery);
    if (!query) return { query: query, products: [], providers: [] };

    var pool = data.products;
    if (selectorState && NS.selectors) pool = NS.selectors.filterProducts(pool, selectorState, data);

    var products = pool.map(function (product) {
      var provider = data.providerById(product.providerId);
      return {
        product: product,
        score: score([
          product.name,
          provider ? provider.name : '',
          product.kind,
          (product.tags || []).join(' '),
          product.description,
          product.categories.join(' ')
        ], query)
      };
    }).filter(function (r) { return r.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .map(function (r) { return r.product; });

    var providers = data.providers.map(function (provider) {
      return { provider: provider, score: score([provider.name, provider.kind], query) };
    }).filter(function (r) { return r.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .map(function (r) { return r.provider; });

    return { query: query, products: products, providers: providers };
  }

  /* opts: { data, onOpenProduct(product), onOpenProvider(provider) } */
  function createSearch(opts) {
    var data = opts.data;
    var wrap = el('div', 'mp-search');

    var form = el('form', 'mp-search-form');
    form.setAttribute('role', 'search');
    var icon = el('span', 'mp-search-icon', '⌕');
    icon.setAttribute('aria-hidden', 'true');

    var input = el('input', 'mp-search-input');
    input.type = 'search';
    input.placeholder = 'Search models, APIs, software…';
    input.setAttribute('aria-label', 'Search Marketplace');
    input.setAttribute('aria-expanded', 'false');
    input.autocomplete = 'off';
    input.enterKeyHint = 'search';

    var clear = el('button', 'mp-search-clear', '×');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'Clear search');
    clear.hidden = true;

    form.appendChild(icon);
    form.appendChild(input);
    form.appendChild(clear);

    var panel = el('div', 'mp-search-panel');
    panel.hidden = true;

    var status = el('p', 'mp-visually-hidden');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    function closePanel() {
      input.setAttribute('aria-expanded', 'false');
      if (panel.hidden) return;
      var hide = function () { panel.hidden = true; panel.classList.remove('is-in', 'is-leaving'); };
      if (global.SuperioMotion && typeof global.SuperioMotion.popLeave === 'function') {
        global.SuperioMotion.popLeave(panel, hide);
      } else {
        hide();
      }
    }

    function resultButton(title, subtitle, action) {
      var btn = el('button', 'mp-search-result');
      btn.type = 'button';
      var text = el('span', 'mp-search-result-text');
      text.appendChild(el('span', 'mp-search-result-title', title));
      if (subtitle) text.appendChild(el('span', 'mp-search-result-sub', subtitle));
      btn.appendChild(text);
      btn.appendChild(el('span', 'mp-search-result-arrow', '›'));
      btn.addEventListener('click', function () { closePanel(); action(); });
      return btn;
    }

    function render() {
      var query = input.value;
      clear.hidden = !query;
      if (!normalize(query)) { closePanel(); status.textContent = ''; return; }

      var results = searchCatalog(data, query, opts.getSelectorState ? opts.getSelectorState() : null);
      if (opts.onQuery) opts.onQuery(query);
      panel.textContent = '';

      if (!results.products.length && !results.providers.length) {
        var empty = el('div', 'mp-search-empty');
        empty.appendChild(el('p', 'mp-search-empty-title', 'No results for “' + query.trim() + '”'));
        empty.appendChild(el('p', 'mp-search-empty-sub', 'Try a model, API, company or creator name.'));
        panel.appendChild(empty);
        status.textContent = 'No results';
      } else {
        results.providers.slice(0, 3).forEach(function (provider) {
          panel.appendChild(resultButton(provider.name, 'Provider', function () {
            if (opts.onOpenProvider) opts.onOpenProvider(provider);
          }));
        });
        results.products.slice(0, 8).forEach(function (product) {
          var provider = data.providerById(product.providerId);
          panel.appendChild(resultButton(
            product.name,
            [provider ? provider.name : null, product.kind].filter(Boolean).join(' · '),
            function () { if (opts.onOpenProduct) opts.onOpenProduct(product); }
          ));
        });
        status.textContent = results.products.length + results.providers.length + ' results';
      }

      panel.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (global.SuperioMotion && typeof global.SuperioMotion.popEnter === 'function') {
        global.SuperioMotion.popEnter(panel);
      } else {
        panel.classList.add('is-in');
      }
    }

    input.addEventListener('input', render);
    input.addEventListener('focus', function () { if (normalize(input.value)) render(); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (input.value) { input.value = ''; render(); }
        else closePanel();
      }
      if (event.key === 'ArrowDown' && !panel.hidden) {
        var first = panel.querySelector('.mp-search-result');
        if (first) { event.preventDefault(); first.focus(); }
      }
    });
    panel.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { closePanel(); input.focus(); }
    });
    clear.addEventListener('click', function () {
      input.value = '';
      render();
      input.focus();
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      render();
      var first = panel.querySelector('.mp-search-result');
      if (first) first.focus();
    });
    document.addEventListener('pointerdown', function (event) {
      if (!wrap.contains(event.target)) closePanel();
    });

    wrap.appendChild(form);
    wrap.appendChild(panel);
    wrap.appendChild(status);
    return { element: wrap, input: input, close: closePanel };
  }

  NS.search = { createSearch: createSearch, searchCatalog: searchCatalog };
})(typeof window !== 'undefined' ? window : globalThis);
