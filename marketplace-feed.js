/* marketplace-feed.js — infinite discovery feed.
   Pages the selector-filtered catalog. Ranking mixes selector match,
   local interest signals, editorial quality, recency and independence.
   It is not a popularity-only ranking, and it never reads BOOST bids. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.feed) return;

  var SIGNAL_KEY = 'cdx-marketplace:signals-v1';
  var PAGE_SIZE = 6;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function loadSignals() {
    try {
      var parsed = JSON.parse(global.localStorage.getItem(SIGNAL_KEY) || 'null');
      if (parsed && typeof parsed === 'object') {
        return {
          opens: parsed.opens || {},
          searches: Array.isArray(parsed.searches) ? parsed.searches.slice(-20) : []
        };
      }
    } catch (_e) {}
    return { opens: {}, searches: [] };
  }

  function saveSignals(signals) {
    try { global.localStorage.setItem(SIGNAL_KEY, JSON.stringify(signals)); } catch (_e) {}
  }

  function recordOpen(productId) {
    var signals = loadSignals();
    signals.opens[productId] = (signals.opens[productId] || 0) + 1;
    saveSignals(signals);
  }

  function recordSearch(query) {
    var q = String(query || '').trim();
    if (!q) return;
    var signals = loadSignals();
    signals.searches.push(q.toLowerCase());
    signals.searches = signals.searches.slice(-20);
    saveSignals(signals);
  }

  function scoreProduct(product, data, signals, index) {
    var provider = data.providerById(product.providerId);
    var score = 10;
    if (product.staffPick) score += 8;
    if (provider && (provider.kind === 'creator' || provider.sample)) score += 6;
    if (product.sample) score += 2;
    score += Math.min(6, signals.opens[product.id] || 0);
    var hay = [product.name, product.description, (product.tags || []).join(' '), (product.categories || []).join(' ')].join(' ').toLowerCase();
    signals.searches.forEach(function (q) {
      if (q && hay.indexOf(q) !== -1) score += 3;
    });
    /* Recency proxy: later catalog entries are newer preview additions. */
    score += Math.max(0, 4 - Math.floor(index / 12));
    /* Stable tie-break so pagination does not reshuffle. */
    score += (product.id.charCodeAt(0) % 5) * 0.01;
    return score;
  }

  function rankedCatalog(data, selectorState) {
    var visible = NS.selectors.filterProducts(data.products, selectorState, data);
    var signals = loadSignals();
    return visible.map(function (product, index) {
      return { product: product, score: scoreProduct(product, data, signals, index) };
    }).sort(function (a, b) { return b.score - a.score; }).map(function (row) { return row.product; });
  }

  function createFeed(opts) {
    var data = opts.data;
    var page = 0;
    var items = [];
    var loading = false;
    var wrap = el('section', 'mp-feed');
    wrap.setAttribute('aria-label', 'Discovery feed');
    var head = el('div', 'mp-row-head');
    var titles = el('div', 'mp-row-titles');
    titles.appendChild(el('h2', 'mp-row-title', 'Discover'));
    titles.appendChild(el('p', 'mp-row-desc', 'Infinite preview feed. Selectors decide what can appear. BOOST stays in its own labeled shelf.'));
    head.appendChild(titles);
    wrap.appendChild(head);
    var list = el('div', 'mp-feed-list');
    wrap.appendChild(list);
    var sentinel = el('div', 'mp-feed-sentinel');
    sentinel.setAttribute('aria-hidden', 'true');
    wrap.appendChild(sentinel);
    var status = el('p', 'mp-feed-status', '');
    wrap.appendChild(status);

    function renderEmpty() {
      list.textContent = '';
      var empty = el('div', 'mp-empty');
      empty.appendChild(el('p', 'mp-empty-title', 'Choose categories to discover'));
      empty.appendChild(el('p', 'mp-empty-sub', 'AI and APPS are both set to NONE. Turn on ALL or CUSTOM on either selector to fill the feed.'));
      list.appendChild(empty);
      status.textContent = '';
    }

    function appendPage() {
      if (loading) return;
      if (page * PAGE_SIZE >= items.length) {
        status.textContent = items.length ? 'You are caught up with this preview catalog.' : '';
        return;
      }
      loading = true;
      var next = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
      next.forEach(function (product) {
        var provider = data.providerById(product.providerId);
        list.appendChild(NS.cards.createProductCard(product, provider, {
          layout: product.listingType === 'component' || product.kind.indexOf('API') !== -1 ? 'compact' : 'standard',
          onOpen: function (p) {
            recordOpen(p.id);
            if (opts.onOpen) opts.onOpen(p);
          },
          onAdd: opts.onAdd
        }));
      });
      page += 1;
      loading = false;
      status.textContent = page * PAGE_SIZE < items.length ? 'Loading more as you scroll…' : 'You are caught up with this preview catalog.';
    }

    function reset(selectorState) {
      page = 0;
      list.textContent = '';
      items = NS.selectors.activeCategoryMap(selectorState, data).empty ? [] : rankedCatalog(data, selectorState);
      if (!items.length) {
        renderEmpty();
        return;
      }
      appendPage();
      appendPage();
    }

    var observer = null;
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) appendPage();
        });
      }, { root: opts.scrollRoot || null, rootMargin: '240px 0px' });
      observer.observe(sentinel);
    }

    return {
      element: wrap,
      reset: reset,
      loadMore: appendPage,
      recordSearch: recordSearch,
      destroy: function () { if (observer) observer.disconnect(); }
    };
  }

  NS.feed = {
    SIGNAL_KEY: SIGNAL_KEY,
    PAGE_SIZE: PAGE_SIZE,
    createFeed: createFeed,
    recordOpen: recordOpen,
    recordSearch: recordSearch,
    rankedCatalog: rankedCatalog
  };
})(typeof window !== 'undefined' ? window : globalThis);
