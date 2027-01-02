/* marketplace.js — Marketplace Home controller.
   Structure: header, AI/APPS selectors, search, provider bar, spotlight,
   FRONTIER MODELS, FRONTIER LABS, discovery rows, BOOST, TOP 10, feed.
   Component implementations live in marketplace-*.js modules. */
(function (global) {
  'use strict';

  if (global.SuperioMarketplace && global.SuperioMarketplace.__home) return;

  var NS = global.CDXMarketplace || {};
  var root = null;
  var mounted = false;
  var observing = false;

  var state = {
    categoryId: 'frontier-models',
    providerId: null,
    rankingCategoryId: 'all',
    spotlightIndex: 0,
    expandedRows: {},
    selectors: null
  };

  var els = {};
  var dualSelectors = null;
  var rankingSelector = null;
  var feed = null;
  var cartDrawer = null;
  var spotlightTimer = null;
  var sheetLastFocus = null;
  var articleLastFocus = null;
  var articleProduct = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function prettyLabel(label) {
    var raw = String(label || '');
    if (!raw) return raw;
    var probe = raw.replace(/APIs/g, 'API');
    if (/[a-z]/.test(probe)) return raw;
    return raw.replace(/APIs/g, 'API').toLowerCase()
      .replace(/(^|[\s/&+-])([a-z])/g, function (_m, sep, ch) { return sep + ch.toUpperCase(); })
      .replace(/\bAi\b/g, 'AI')
      .replace(/\bApi\b/g, 'API')
      .replace(/\bCdx\b/g, 'CDX')
      .replace(/\bAPI\b/g, 'API');
  }

  /* Glass must match the app as rendered, whatever settings-appearance
     does internally: read the actual page background luminance. */
  function syncTheme() {
    var theme = 'dark';
    try {
      var bg = global.getComputedStyle(document.body).backgroundColor;
      var parts = String(bg).match(/[\d.]+/g);
      if (parts && parts.length >= 3 && Number(parts[3] === undefined ? 1 : parts[3]) > 0) {
        var lum = (0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]) / 255;
        theme = lum < 0.5 ? 'dark' : 'light';
      } else if (global.matchMedia) {
        theme = global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
    } catch (e) { /* keep dark: CDX default */ }
    if (root) root.dataset.mpTheme = theme;
    var overlays = document.querySelectorAll('.mp-overlay-root');
    for (var i = 0; i < overlays.length; i++) overlays[i].dataset.mpTheme = theme;
    return theme;
  }

  function reducedMotion() {
    if (document.documentElement && document.documentElement.getAttribute('data-motion') === 'off') return true;
    if (global.SuperioMotion && typeof global.SuperioMotion.enabled === 'function') {
      return !global.SuperioMotion.enabled();
    }
    return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ── Header ─────────────────────────────────────────────────────── */
  function buildHeader() {
    var header = el('header', 'mp-header');
    var titles = el('div', 'mp-header-titles');
    titles.appendChild(el('p', 'mp-eyebrow', 'CDX Marketplace'));
    var title = el('h1', 'mp-title', 'Marketplace');
    title.id = 'view-marketplace-title'; /* matches aria-labelledby in index.html */
    titles.appendChild(title);
    header.appendChild(titles);

    var actions = el('div', 'mp-header-actions');
    actions.appendChild(el('span', 'mp-preview-pill', 'PREVIEW'));

    var cartBtn = el('button', 'mp-icon-button');
    cartBtn.type = 'button';
    cartBtn.setAttribute('aria-label', 'Open cart');
    cartBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/></svg>';
    var badge = el('span', 'mp-cart-badge');
    badge.hidden = true;
    cartBtn.appendChild(badge);
    cartBtn.addEventListener('click', function () { if (cartDrawer) (syncTheme(), cartDrawer.open()); });
    actions.appendChild(cartBtn);
    els.cartBadge = badge;
    els.cartButton = cartBtn;

    /* Account access already exists in CDX navigation: reuse it, never duplicate it. */
    var accountBtn = el('button', 'mp-account-button', 'SX');
    accountBtn.type = 'button';
    accountBtn.setAttribute('aria-label', 'Open your profile');
    accountBtn.addEventListener('click', function () {
      var you = document.querySelector('.bottom-nav-item[data-view="you"]');
      if (you) you.click();
    });
    actions.appendChild(accountBtn);

    header.appendChild(actions);
    return header;
  }

  function syncCartBadge() {
    if (!els.cartBadge || !NS.cart) return;
    var count = NS.cart.count();
    els.cartBadge.hidden = count === 0;
    els.cartBadge.textContent = count > 99 ? '99+' : String(count);
    els.cartButton.setAttribute('aria-label', count ? 'Open cart, ' + count + ' items' : 'Open cart');
  }

  function selectorState() {
    return state.selectors || (NS.selectors ? NS.selectors.load(NS.data) : { ai: { mode: 'all', custom: [] }, apps: { mode: 'all', custom: [] } });
  }

  function visibleProducts() {
    var list = NS.selectors ? NS.selectors.filterProducts(NS.data.products, selectorState(), NS.data) : NS.data.products.slice();
    if (state.providerId) list = list.filter(function (p) { return p.providerId === state.providerId; });
    return list;
  }

  function selectorsEmpty() {
    return NS.selectors && NS.selectors.activeCategoryMap(selectorState(), NS.data).empty;
  }

  /* ── Provider bar ───────────────────────────────────────────────── */
  function renderProviders() {
    var bar = els.providerBar;
    bar.textContent = '';

    var all = el('button', 'mp-provider mp-provider-all' + (!state.providerId ? ' is-selected' : ''));
    all.type = 'button';
    all.setAttribute('aria-pressed', !state.providerId ? 'true' : 'false');
    all.setAttribute('aria-label', 'All providers');
    var allMark = el('span', 'mp-provider-mark mp-provider-mark-all', 'All');
    allMark.setAttribute('aria-hidden', 'true');
    all.appendChild(allMark);
    all.appendChild(el('span', 'mp-provider-name', 'All'));
    all.addEventListener('click', function () {
      state.providerId = null;
      renderProviders();
      renderDiscovery();
    });
    bar.appendChild(all);

    var visibleIds = {};
    visibleProducts().forEach(function (p) { visibleIds[p.providerId] = true; });
    NS.data.providers.forEach(function (provider) {
      if (!visibleIds[provider.id]) return;
      bar.appendChild(NS.cards.createProviderButton(provider, {
        selected: state.providerId === provider.id,
        onSelect: function (selected) {
          state.providerId = selected.id;
          renderProviders();
          renderDiscovery();
          openProvider(selected);
        }
      }));
    });
  }

  /* ── Spotlight carousel (editorial only, never ads) ─────────────── */
  function spotlightSlides() {
    if (selectorsEmpty()) return [];
    var active = NS.selectors.activeCategoryMap(selectorState(), NS.data).map;
    var slides = NS.data.spotlight.filter(function (slide) {
      return (slide.categories || []).some(function (id) { return active[id]; });
    });
    return slides.length ? slides : NS.data.spotlight.slice(0, 3);
  }

  function renderSpotlight() {
    var slides = spotlightSlides();
    if (els.spotlight) els.spotlight.hidden = !slides.length;
    if (!slides.length) return;
    if (state.spotlightIndex >= slides.length) state.spotlightIndex = 0;
    var track = els.spotlightTrack;
    track.textContent = '';

    slides.forEach(function (slide, i) {
      var article = el('article', 'mp-slide');
      article.setAttribute('aria-roledescription', 'slide');
      article.setAttribute('aria-label', (i + 1) + ' of ' + slides.length + ': ' + slide.headline);
      article.style.setProperty('--mp-hue', String(slide.hue || 222));

      var art = el('div', 'mp-slide-art');
      art.setAttribute('aria-hidden', 'true');
      art.appendChild(el('span', 'mp-slide-mark', slide.art));
      article.appendChild(art);

      var copy = el('div', 'mp-slide-copy');
      copy.appendChild(el('p', 'mp-slide-eyebrow', prettyLabel(slide.eyebrow)));
      copy.appendChild(el('h2', 'mp-slide-headline', slide.headline));
      copy.appendChild(el('p', 'mp-slide-desc', slide.description));
      var cta = el('button', 'mp-slide-cta', prettyLabel(slide.cta));
      cta.type = 'button';
      cta.addEventListener('click', function () {
        if (slide.productId) {
          var product = NS.data.productById(slide.productId);
          if (product) openProduct(product);
        } else if (slide.categoryId) {
          els.rowsSection.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
        }
      });
      copy.appendChild(cta);
      article.appendChild(copy);
      track.appendChild(article);
    });

    var dots = els.spotlightDots;
    dots.textContent = '';
    slides.forEach(function (slide, i) {
      var dot = el('button', 'mp-dot' + (i === state.spotlightIndex ? ' is-selected' : ''));
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Go to slide ' + (i + 1) + ': ' + slide.headline);
      dot.addEventListener('click', function () { goToSlide(i); restartSpotlightTimer(); });
      dots.appendChild(dot);
    });

    els.spotlightPrev.disabled = slides.length < 2;
    els.spotlightNext.disabled = slides.length < 2;
    applySpotlightPosition();
  }

  function applySpotlightPosition() {
    els.spotlightTrack.style.transform = 'translateX(-' + state.spotlightIndex * 100 + '%)';
    Array.prototype.forEach.call(els.spotlightDots.children, function (dot, i) {
      dot.classList.toggle('is-selected', i === state.spotlightIndex);
    });
  }

  function goToSlide(index) {
    var total = spotlightSlides().length;
    state.spotlightIndex = ((index % total) + total) % total;
    applySpotlightPosition();
  }

  function restartSpotlightTimer() {
    if (spotlightTimer) global.clearInterval(spotlightTimer);
    spotlightTimer = null;
    if (reducedMotion()) return;
    spotlightTimer = global.setInterval(function () {
      if (!root || root.hidden || document.hidden) return;
      if (els.spotlight.contains(document.activeElement)) return;
      goToSlide(state.spotlightIndex + 1);
    }, 6500);
  }

  /* ── Discovery rows ─────────────────────────────────────────────── */
  function rowProducts(row) {
    var pool = visibleProducts();
    var inRow = pool.filter(function (product) {
      return NS.filters.matchesRow(product, row.match);
    });
    if (row.match && row.match.previewSlice === 'new') inRow = inRow.slice().reverse();
    if (row.match && row.match.previewSlice === 'trending') inRow = inRow.slice(0, 8);
    if (row.match && row.match.previewSlice === 'used') inRow = inRow.slice(0, 8);
    return inRow;
  }

  function buildRow(row, products) {
    var section = el('section', 'mp-row');
    section.setAttribute('aria-label', row.title);

    var head = el('div', 'mp-row-head');
    var titles = el('div', 'mp-row-titles');
    titles.appendChild(el('h2', 'mp-row-title', prettyLabel(row.title)));
    if (row.description) titles.appendChild(el('p', 'mp-row-desc', row.description));
    head.appendChild(titles);

    var controls = el('div', 'mp-row-controls');
    var prev = el('button', 'mp-row-nav', '‹');
    prev.type = 'button';
    prev.setAttribute('aria-label', 'Scroll ' + row.title + ' back');
    var next = el('button', 'mp-row-nav', '›');
    next.type = 'button';
    next.setAttribute('aria-label', 'Scroll ' + row.title + ' forward');
    var viewAll = el('button', 'mp-view-all', state.expandedRows[row.id] ? 'Show less' : 'View all');
    viewAll.type = 'button';
    viewAll.setAttribute('aria-expanded', state.expandedRows[row.id] ? 'true' : 'false');
    controls.appendChild(prev);
    controls.appendChild(next);
    controls.appendChild(viewAll);
    head.appendChild(controls);
    section.appendChild(head);

    var track = el('div', 'mp-row-track' + (state.expandedRows[row.id] ? ' is-expanded' : ''));
    track.setAttribute('role', 'list');
    products.forEach(function (product) {
      track.appendChild(NS.cards.createProductCard(product, NS.data.providerById(product.providerId), {
        onOpen: openProduct,
        onAdd: addToCart
      }));
    });
    section.appendChild(track);

    function scrollByPage(direction) {
      track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    prev.addEventListener('click', function () { scrollByPage(-1); });
    next.addEventListener('click', function () { scrollByPage(1); });
    viewAll.addEventListener('click', function () {
      state.expandedRows[row.id] = !state.expandedRows[row.id];
      renderRows();
    });
    return section;
  }

  function renderLabs() {
    var bar = els.labsBar;
    if (!bar) return;
    bar.textContent = '';
    if (els.labsSection) els.labsSection.hidden = selectorsEmpty();
    if (selectorsEmpty()) return;
    NS.data.frontierLabs.forEach(function (id) {
      var provider = NS.data.providerById(id);
      if (!provider) return;
      bar.appendChild(NS.cards.createProviderButton(provider, {
        selected: state.providerId === provider.id,
        onSelect: function (selected) { openProvider(selected); }
      }));
    });
  }

  function renderBoosts() {
    var box = els.boostSection;
    if (!box) return;
    box.textContent = '';
    if (selectorsEmpty()) return;
    var head = el('div', 'mp-row-head');
    var titles = el('div', 'mp-row-titles');
    titles.appendChild(el('h2', 'mp-row-title', 'Boost placements'));
    titles.appendChild(el('p', 'mp-row-desc', 'Paid preview slots. Always labeled. Never mixed into FRONTIER MODELS or TOP 10.'));
    head.appendChild(titles);
    box.appendChild(head);
    var track = el('div', 'mp-row-track');
    NS.data.boosts.forEach(function (boost) {
      var product = NS.data.productById(boost.productId);
      if (!product || !NS.selectors.productVisible(product, selectorState(), NS.data)) return;
      var card = NS.cards.createProductCard(product, NS.data.providerById(product.providerId), {
        onOpen: openProduct,
        onAdd: addToCart
      });
      var badge = el('span', 'mp-boost-badge', boost.label);
      card.appendChild(badge);
      track.appendChild(card);
    });
    if (track.children.length) box.appendChild(track);
    else box.appendChild(el('p', 'mp-row-desc', 'No BOOST placements match the current selectors.'));
  }

  function renderDiscovery() {
    renderSpotlight();
    restartSpotlightTimer();
    renderLabs();
    renderRows();
    renderBoosts();
    renderRankings();
    if (feed) feed.reset(selectorState());
  }

  function renderRows() {
    var container = els.rows;
    container.textContent = '';
    if (els.providerBar) els.providerBar.hidden = selectorsEmpty();
    if (selectorsEmpty()) {
      var emptySel = el('div', 'mp-empty');
      emptySel.appendChild(el('p', 'mp-empty-title', 'Choose categories to discover'));
      emptySel.appendChild(el('p', 'mp-empty-sub', 'AI and APPS are both NONE. Pick ALL or CUSTOM on either selector.'));
      container.appendChild(emptySel);
      return;
    }
    var rendered = 0;

    NS.data.rows.forEach(function (row) {
      var products = rowProducts(row);
      if (row.id === 'row-frontier') {
        products = visibleProducts().filter(function (p) {
          return p.categories.indexOf('frontier-models') !== -1 || p.categories.indexOf('ai-models') !== -1;
        });
      }
      if (products.length < 1) return;
      if (products.length < 2 && row.id !== 'row-staff' && row.id !== 'row-frontier') return;
      container.appendChild(buildRow(row, products));
      rendered++;
    });

    if (!rendered) {
      var empty = el('div', 'mp-empty');
      empty.appendChild(el('p', 'mp-empty-title', 'Nothing here yet'));
      empty.appendChild(el('p', 'mp-empty-sub',
        state.providerId
          ? 'This provider has no listings for the current selectors.'
          : 'No preview listings match the current selectors.'));
      container.appendChild(empty);
    }
  }

  /* ── TOP 10 ─────────────────────────────────────────────────────── */
  function renderRankings() {
    var container = els.rankingList;
    container.textContent = '';

    var entries = NS.data.rankings.filter(function (entry) {
      if (state.rankingCategoryId !== 'all' && entry.categoryId !== state.rankingCategoryId) return false;
      var product = NS.data.productById(entry.productId);
      return product && NS.selectors.productVisible(product, selectorState(), NS.data);
    }).slice(0, 10);

    if (!entries.length) {
      var empty = el('div', 'mp-empty mp-ranking-empty');
      empty.appendChild(el('p', 'mp-empty-title', 'Rankings need real signal'));
      empty.appendChild(el('p', 'mp-empty-sub',
        'TOP 10 appears when CDX has measured adoption, quality and activity. We do not invent rankings.'));
      container.appendChild(empty);
      return;
    }

    var list = el('ol', 'mp-ranking-list');
    entries.forEach(function (entry, i) {
      var product = NS.data.productById(entry.productId);
      if (!product) return;
      var provider = NS.data.providerById(product.providerId);
      var item = el('li', 'mp-ranking-item');
      var btn = el('button', 'mp-ranking-button');
      btn.type = 'button';
      btn.appendChild(el('span', 'mp-ranking-position', String(i + 1)));
      var text = el('span', 'mp-ranking-text');
      text.appendChild(el('span', 'mp-ranking-name', product.name));
      text.appendChild(el('span', 'mp-ranking-sub',
        [provider ? provider.name : null, product.kind, entry.note].filter(Boolean).join(' · ')));
      btn.appendChild(text);
      btn.appendChild(el('span', 'mp-search-result-arrow', '›'));
      btn.addEventListener('click', function () { openProduct(product); });
      item.appendChild(btn);
      list.appendChild(item);
    });
    container.appendChild(list);
  }

  /* ── Detail sheet: product + provider ───────────────────────────── */
  function openSheet(buildContent) {
    syncTheme();
    sheetLastFocus = document.activeElement;
    els.sheet.textContent = '';
    var closeBtn = el('button', 'mp-sheet-close mp-sheet-close-float', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', closeSheet);
    els.sheet.appendChild(closeBtn);
    buildContent(els.sheet);
    if (global.SuperioMotion && typeof global.SuperioMotion.sheetEnter === 'function') {
      global.SuperioMotion.sheetEnter(els.sheetBackdrop);
    } else {
      els.sheetBackdrop.hidden = false;
      els.sheetBackdrop.classList.add('is-in');
    }
    closeBtn.focus();
  }

  function closeSheet() {
    function done() {
      if (sheetLastFocus && sheetLastFocus.focus) sheetLastFocus.focus();
    }
    if (global.SuperioMotion && typeof global.SuperioMotion.sheetLeave === 'function') {
      global.SuperioMotion.sheetLeave(els.sheetBackdrop, done);
    } else {
      els.sheetBackdrop.hidden = true;
      els.sheetBackdrop.classList.remove('is-in', 'is-leaving');
      done();
    }
  }

  function addToCart(product, button) {
    NS.cart.add(product.id);
    syncCartBadge();
    if (button) {
      var original = button.textContent;
      button.textContent = '✓';
      button.classList.add('is-added');
      global.setTimeout(function () {
        button.textContent = original;
        button.classList.remove('is-added');
      }, 1100);
    }
  }

  function articleMotionMs() {
    if (reducedMotion()) return 0;
    if (global.SuperioMotion && typeof global.SuperioMotion.durationMs === 'function') {
      return global.SuperioMotion.durationMs('--cdx-duration-screen', 650);
    }
    return 650;
  }

  function closeArticle() {
    var page = els.article;
    if (!page || page.hidden) return;
    var done = function () {
      page.hidden = true;
      page.classList.remove('is-in', 'is-leaving');
      page.setAttribute('aria-hidden', 'true');
      articleProduct = null;
      if (articleLastFocus && articleLastFocus.focus) {
        try { articleLastFocus.focus({ preventScroll: true }); } catch (_e) { articleLastFocus.focus(); }
      }
    };
    var ms = articleMotionMs();
    if (!ms) {
      done();
      return;
    }
    page.classList.remove('is-in');
    page.classList.add('is-leaving');
    global.setTimeout(done, ms + 40);
  }

  function openArticleShell() {
    syncTheme();
    var page = els.article;
    page.hidden = false;
    page.setAttribute('aria-hidden', 'false');
    page.classList.remove('is-leaving');
    if (!articleMotionMs()) {
      page.classList.add('is-in');
      return;
    }
    page.classList.remove('is-in');
    void page.offsetWidth;
    global.requestAnimationFrame(function () {
      global.requestAnimationFrame(function () {
        if (!page.hidden) page.classList.add('is-in');
      });
    });
  }

  function openProduct(product) {
    var provider = NS.data.providerById(product.providerId);
    articleLastFocus = document.activeElement;
    articleProduct = product;
    var page = els.article;
    page.textContent = '';
    page.dataset.mpTheme = root && root.dataset.mpTheme ? root.dataset.mpTheme : 'dark';

    var hero = el('div', 'mp-product-hero');
    var cover = product.cover || product.image || product.hero || product.artwork;
    if (cover) {
      var img = document.createElement('img');
      img.className = 'mp-product-hero-image';
      img.src = cover;
      img.alt = '';
      hero.appendChild(img);
    } else {
      hero.style.setProperty('--mp-hue', String((provider && provider.hue) || 220));
    }
    var mark = el('span', 'mp-product-hero-mark', provider ? provider.initials : 'CDX');
    mark.setAttribute('aria-hidden', 'true');
    hero.appendChild(mark);

    var fade = el('div', 'mp-product-hero-fade');
    fade.setAttribute('aria-hidden', 'true');
    fade.appendChild(el('div', 'mp-product-hero-blur'));
    fade.appendChild(el('div', 'mp-product-hero-wash'));
    hero.appendChild(fade);

    var top = el('div', 'mp-product-topbar');
    var back = el('button', 'mp-product-back');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back');
    back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg><span>Back</span>';
    back.addEventListener('click', closeArticle);
    var logo = el('span', 'mp-product-logo');
    logo.setAttribute('aria-hidden', 'true');
    if (global.SuperioX && global.SuperioX.cdxLogo && typeof global.SuperioX.cdxLogo.svg === 'function') {
      logo.innerHTML = global.SuperioX.cdxLogo.svg('mp-product-logo-svg');
    } else {
      logo.textContent = 'CDX';
    }
    var searchBtn = el('button', 'mp-product-search');
    searchBtn.type = 'button';
    searchBtn.setAttribute('aria-label', 'Search Marketplace');
    searchBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/></svg>';
    searchBtn.addEventListener('click', function () {
      closeArticle();
      var input = root && root.querySelector('.mp-search-input');
      if (input) {
        global.setTimeout(function () {
          try { input.focus({ preventScroll: true }); } catch (_e) { input.focus(); }
        }, articleMotionMs() + 50);
      }
    });
    top.appendChild(back);
    top.appendChild(logo);
    top.appendChild(searchBtn);
    hero.appendChild(top);
    page.appendChild(hero);

    var body = el('div', 'mp-sheet-body');
    body.appendChild(el('p', 'mp-sheet-eyebrow', product.kind.toUpperCase()));
    body.appendChild(el('h2', 'mp-sheet-name', product.name));
    if (provider) {
      var providerBtn = el('button', 'mp-sheet-provider', provider.name + ' ›');
      providerBtn.type = 'button';
      providerBtn.addEventListener('click', function () { openProvider(provider); });
      body.appendChild(providerBtn);
    }
    if (product.description) body.appendChild(el('p', 'mp-sheet-desc', product.description));

    var facts = el('dl', 'mp-facts');
    function fact(term, value) {
      if (!value) return;
      var row = el('div', 'mp-fact');
      row.appendChild(el('dt', null, term));
      row.appendChild(el('dd', null, value));
      facts.appendChild(row);
    }
    var listingType = NS.data.listingTypeById(product.listingType || 'finished');
    fact('You are buying', listingType ? listingType.label : product.listingType);
    fact('What that means', listingType ? listingType.buyer : '');
    fact('Pricing', product.priceLabel || product.pricingModel);
    fact('Availability', product.availability);
    fact('Category', product.categories.map(function (id) {
      var cat = NS.data.categoryById(id);
      return cat ? cat.label : id;
    }).join(' · '));
    if (product.meta && product.meta.length) fact('Highlights', product.meta.join(' · '));
    body.appendChild(facts);

    var license = product.license || NS.data.defaultLicense;
    body.appendChild(el('h3', 'mp-sheet-section-title', 'License and terms'));
    var terms = el('dl', 'mp-facts');
    [['License', license.name], ['Ownership', license.ownership], ['Redistribution', license.redistribution], ['Updates', license.updates], ['Commercial use', license.commercialUse]].forEach(function (pair) {
      var row = el('div', 'mp-fact');
      row.appendChild(el('dt', null, pair[0]));
      row.appendChild(el('dd', null, pair[1]));
      terms.appendChild(row);
    });
    body.appendChild(terms);

    var verify = NS.services.verify.status(product);
    body.appendChild(el('h3', 'mp-sheet-section-title', 'Verification'));
    body.appendChild(el('p', 'mp-sheet-note',
      'Security: ' + verify.security + '. CDX Quality Score: not scored. ' + verify.note));

    body.appendChild(el('h3', 'mp-sheet-section-title', 'Ratings and reviews'));
    body.appendChild(el('p', 'mp-sheet-note',
      product.sample
        ? 'Sample listing. No ratings are shown, because this preview does not invent scores.'
        : 'No ratings yet. CDX will show measured ratings and reviews here. Ratings matter more than likes.'));

    if (NS.feed) NS.feed.recordOpen(product.id);

    body.appendChild(el('p', 'mp-sheet-note',
      'Preview listing. Final pricing, access and provisioning are confirmed at launch.'));

    var add = el('button', 'mp-primary-button', 'ADD TO CART');
    add.type = 'button';
    add.addEventListener('click', function () {
      addToCart(product);
      closeArticle();
      if (cartDrawer) (syncTheme(), cartDrawer.open());
    });
    body.appendChild(add);
    page.appendChild(body);

    openArticleShell();
    back.focus();
  }

  function openProvider(provider) {
    var listings = NS.data.productsForProvider(provider.id);
    openSheet(function (sheet) {
      var body = el('div', 'mp-sheet-body mp-provider-profile');
      var mark = el('span', 'mp-provider-mark mp-provider-mark-large', provider.initials);
      mark.setAttribute('aria-hidden', 'true');
      mark.style.setProperty('--mp-hue', String(provider.hue || 220));
      body.appendChild(mark);
      body.appendChild(el('h2', 'mp-sheet-name', provider.name));
      body.appendChild(el('p', 'mp-sheet-eyebrow',
        provider.verified ? 'VERIFIED PROVIDER' : (provider.kind === 'company' ? 'COMPANY PROFILE · NOT CLAIMED' : 'CREATOR PROFILE · PREVIEW')));
      var stats = el('div', 'mp-profile-stats');
      [['Following', '—'], ['Followers', '—'], ['Avg rating', '—'], ['Projects', String(listings.length)], ['Subscribers', '—']].forEach(function (pair) {
        var cell = el('div', 'mp-profile-stat');
        cell.appendChild(el('span', 'mp-profile-stat-value', pair[1]));
        cell.appendChild(el('span', 'mp-profile-stat-label', pair[0]));
        stats.appendChild(cell);
      });
      body.appendChild(stats);
      body.appendChild(el('p', 'mp-sheet-note',
        'Banner, video banner, followers and ratings stay empty until accounts and measured reviews exist. Counts are not invented.'));
      if (!provider.verified) {
        body.appendChild(el('p', 'mp-sheet-note',
          provider.name + ' has not claimed or verified this profile, and does not operate it.'));
      }
      var claim = el('button', 'mp-view-all', provider.kind === 'company' ? 'Claim company profile' : 'Follow');
      claim.type = 'button';
      claim.addEventListener('click', function () {
        var result = provider.kind === 'company' ? NS.services.profiles.claim() : NS.services.profiles.follow();
        openPreviewSheet(provider.kind === 'company' ? 'Company claim' : 'Follow', result.message);
      });
      body.appendChild(claim);

      if (listings.length) {
        body.appendChild(el('h3', 'mp-sheet-section-title', 'Listings'));
        var list = el('div', 'mp-provider-listings');
        listings.forEach(function (product) {
          var btn = el('button', 'mp-search-result');
          btn.type = 'button';
          var text = el('span', 'mp-search-result-text');
          text.appendChild(el('span', 'mp-search-result-title', product.name));
          text.appendChild(el('span', 'mp-search-result-sub',
            [product.kind, product.pricingModel].filter(Boolean).join(' · ')));
          btn.appendChild(text);
          btn.appendChild(el('span', 'mp-search-result-arrow', '›'));
          btn.addEventListener('click', function () { openProduct(product); });
          list.appendChild(btn);
        });
        body.appendChild(list);
      }
      sheet.appendChild(body);
    });
  }

  /* ── Category ───────────────────────────────────────────────────── */
  function setCategory(categoryId) {
    state.categoryId = categoryId;
    state.providerId = null;
    state.spotlightIndex = 0;
    state.expandedRows = {};
    syncTheme();
    renderProviders();
    renderDiscovery();
  }

  function openPreviewSheet(title, message) {
    openSheet(function (sheet) {
      var body = el('div', 'mp-sheet-body');
      body.appendChild(el('p', 'mp-sheet-eyebrow', 'PREVIEW · NEEDS BACKEND'));
      body.appendChild(el('h2', 'mp-sheet-name', title));
      body.appendChild(el('p', 'mp-sheet-desc', message));
      sheet.appendChild(body);
    });
  }

  function buildCommerceBar() {
    var bar = el('div', 'mp-commerce-bar');
    [
      ['API tokens', function () {
        var shop = NS.services.api.tokenShop();
        openPreviewSheet('API Token Shopping', shop.note + ' Providers in preview: ' + shop.providers.join(', ') + '.');
      }],
      ['GitHub import', function () { openPreviewSheet('GitHub import', NS.services.github.importRepo().message); }],
      ['Membership', function () {
        var tiers = NS.services.billing.tiers();
        openPreviewSheet('FREE · DEV · CEO', tiers.note + ' ' + tiers.tiers.map(function (t) { return t.id + ': ' + t.capabilities.join(', '); }).join(' · '));
      }],
      ['BOOST', function () { openPreviewSheet('BOOST placements', NS.services.boost.purchase().message); }]
    ].forEach(function (item) {
      var btn = el('button', 'mp-chip', item[0]);
      btn.type = 'button';
      btn.addEventListener('click', item[1]);
      bar.appendChild(btn);
    });
    return bar;
  }

  /* ── Build ──────────────────────────────────────────────────────── */
  function build() {
    root = root || document.getElementById('view-marketplace');
    if (!root || mounted) return !!root;

    if (!NS.data || !NS.cards || !NS.search || !NS.filters || !NS.cart || !NS.selectors || !NS.feed || !NS.services) {
      root.textContent = '';
      var error = el('div', 'mp-empty');
      error.appendChild(el('p', 'mp-empty-title', 'Marketplace could not load'));
      error.appendChild(el('p', 'mp-empty-sub', 'A Marketplace module is missing. Check the script order in index.html.'));
      root.appendChild(error);
      if (global.console) console.error('[marketplace] missing module', NS);
      return false;
    }
    mounted = true;
    root.textContent = '';

    var shell = el('div', 'mp-shell');

    /* 1. Header */
    shell.appendChild(buildHeader());

    /* 2. AI & APPS dual selectors */
    dualSelectors = NS.selectors.createDualSelectors({
      data: NS.data,
      onChange: function (next) {
        state.selectors = next;
        state.providerId = null;
        state.spotlightIndex = 0;
        renderProviders();
        renderDiscovery();
      }
    });
    state.selectors = dualSelectors.getState();
    shell.appendChild(dualSelectors.element);

    /* 3. Universal search */
    var search = NS.search.createSearch({
      data: NS.data,
      getSelectorState: selectorState,
      onQuery: function (query) { if (NS.feed) NS.feed.recordSearch(query); },
      onOpenProduct: openProduct,
      onOpenProvider: openProvider
    });
    shell.appendChild(search.element);
    shell.appendChild(buildCommerceBar());

    /* 4. Provider bar */
    els.providerBar = el('nav', 'mp-provider-bar');
    els.providerBar.setAttribute('aria-label', 'Providers');
    shell.appendChild(els.providerBar);

    /* 5. Spotlight */
    els.spotlight = el('section', 'mp-spotlight');
    els.spotlight.setAttribute('aria-roledescription', 'carousel');
    els.spotlight.setAttribute('aria-label', 'Featured spotlight');
    var viewport = el('div', 'mp-spotlight-viewport');
    els.spotlightTrack = el('div', 'mp-spotlight-track');
    viewport.appendChild(els.spotlightTrack);
    els.spotlight.appendChild(viewport);
    var spotlightControls = el('div', 'mp-spotlight-controls');
    els.spotlightPrev = el('button', 'mp-row-nav', '‹');
    els.spotlightPrev.type = 'button';
    els.spotlightPrev.setAttribute('aria-label', 'Previous spotlight slide');
    els.spotlightPrev.addEventListener('click', function () { goToSlide(state.spotlightIndex - 1); restartSpotlightTimer(); });
    els.spotlightDots = el('div', 'mp-dots');
    els.spotlightNext = el('button', 'mp-row-nav', '›');
    els.spotlightNext.type = 'button';
    els.spotlightNext.setAttribute('aria-label', 'Next spotlight slide');
    els.spotlightNext.addEventListener('click', function () { goToSlide(state.spotlightIndex + 1); restartSpotlightTimer(); });
    spotlightControls.appendChild(els.spotlightPrev);
    spotlightControls.appendChild(els.spotlightDots);
    spotlightControls.appendChild(els.spotlightNext);
    els.spotlight.appendChild(spotlightControls);
    shell.appendChild(els.spotlight);

    /* 6. FRONTIER LABS */
    var labs = el('section', 'mp-labs');
    els.labsSection = labs;
    labs.setAttribute('aria-label', 'Frontier Labs');
    var labsHead = el('div', 'mp-row-head');
    var labsTitles = el('div', 'mp-row-titles');
    labsTitles.appendChild(el('h2', 'mp-row-title', 'Frontier Labs'));
    labsTitles.appendChild(el('p', 'mp-row-desc', 'Labs, companies and independent teams. Editorial, not paid.'));
    labsHead.appendChild(labsTitles);
    labs.appendChild(labsHead);
    els.labsBar = el('nav', 'mp-provider-bar');
    els.labsBar.setAttribute('aria-label', 'Frontier Labs');
    labs.appendChild(els.labsBar);
    shell.appendChild(labs);

    /* 7. Discovery rows, including FRONTIER MODELS */
    els.rowsSection = el('div', 'mp-rows');
    els.rows = els.rowsSection;
    shell.appendChild(els.rowsSection);

    els.boostSection = el('section', 'mp-boost');
    els.boostSection.setAttribute('aria-label', 'Boost placements');
    shell.appendChild(els.boostSection);

    /* 8. TOP 10 */
    var ranking = el('section', 'mp-ranking');
    ranking.setAttribute('aria-label', 'Top 10 rankings');
    var rankingHead = el('div', 'mp-row-head');
    var rankingTitles = el('div', 'mp-row-titles');
    rankingTitles.appendChild(el('h2', 'mp-row-title', 'Top 10'));
    rankingTitles.appendChild(el('p', 'mp-row-desc', 'Ranked by adoption, quality and activity. Never by sales alone.'));
    rankingHead.appendChild(rankingTitles);
    ranking.appendChild(rankingHead);
    rankingSelector = NS.filters.createRankingSelector({
      categories: NS.data.rankingCategories,
      value: state.rankingCategoryId,
      onChange: function (id) { state.rankingCategoryId = id; renderRankings(); }
    });
    ranking.appendChild(rankingSelector.element);
    els.rankingList = el('div', 'mp-ranking-body');
    ranking.appendChild(els.rankingList);
    shell.appendChild(ranking);

    feed = NS.feed.createFeed({
      data: NS.data,
      scrollRoot: root,
      onOpen: openProduct,
      onAdd: addToCart
    });
    shell.appendChild(feed.element);

    root.appendChild(shell);
    if (!reducedMotion()) shell.classList.add('is-enter');
    syncTheme();

    /* Overlays */
    els.sheetBackdrop = el('div', 'mp-backdrop mp-overlay-root');
    els.sheetBackdrop.hidden = true;
    els.sheet = el('div', 'mp-sheet');
    els.sheet.setAttribute('role', 'dialog');
    els.sheet.setAttribute('aria-modal', 'true');
    els.sheetBackdrop.appendChild(els.sheet);
    els.sheetBackdrop.addEventListener('pointerdown', function (event) {
      if (event.target === els.sheetBackdrop) closeSheet();
    });
    els.sheetBackdrop.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeSheet();
    });
    document.body.appendChild(els.sheetBackdrop); /* body-level: general bar stays under sheets */

    els.article = el('div', 'mp-article mp-overlay-root');
    els.article.hidden = true;
    els.article.setAttribute('role', 'dialog');
    els.article.setAttribute('aria-modal', 'true');
    els.article.setAttribute('aria-label', 'Product');
    els.article.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeArticle();
    });
    document.body.appendChild(els.article);

    cartDrawer = NS.cart.createCartDrawer({ data: NS.data, onOpenProduct: openProduct });
    cartDrawer.element.classList.add('mp-overlay-root');
    document.body.appendChild(cartDrawer.element);
    NS.cart.onChange(syncCartBadge);

    renderProviders();
    renderDiscovery();
    syncCartBadge();
    if (shell.classList.contains('is-enter')) {
      var settleMs = 900;
      if (global.SuperioMotion && typeof global.SuperioMotion.durationMs === 'function') {
        settleMs = global.SuperioMotion.durationMs('--cdx-duration-pop', 575) + 280;
      }
      global.setTimeout(function () {
        shell.classList.add('is-settled');
        shell.classList.remove('is-enter');
      }, settleMs);
    } else {
      shell.classList.add('is-settled');
    }
    return true;
  }

  function isActive() {
    root = root || document.getElementById('view-marketplace');
    if (!root) return false;
    if (!root.hidden) return true;
    return !!(global.SuperioState && global.SuperioState.currentView === 'marketplace');
  }

  function maybeInit() { if (isActive()) build(); }

  function onViewChange(event) {
    var detail = (event && event.detail) || {};
    var view = detail.view || detail.id || detail.currentView;
    if (view === 'marketplace') build();
    else maybeInit();
  }

  function setup() {
    root = document.getElementById('view-marketplace');
    if (!root) return;
    if (!observing && typeof MutationObserver !== 'undefined') {
      observing = true;
      new MutationObserver(maybeInit).observe(root, {
        attributes: true,
        attributeFilter: ['hidden']
      });
      var themeObserver = new MutationObserver(syncTheme);
      themeObserver.observe(document.documentElement, {
        attributes: true, attributeFilter: ['class', 'style', 'data-theme']
      });
      if (document.body) themeObserver.observe(document.body, {
        attributes: true, attributeFilter: ['class', 'style', 'data-theme']
      });
    }
    maybeInit();
  }

  document.addEventListener('superio:view-change', onViewChange);
  global.addEventListener('superio:view-change', onViewChange);

  global.SuperioMarketplace = {
    __home: true,
    init: build,
    setCategory: setCategory,
    openProduct: function (id) {
      var product = NS.data && NS.data.productById(id);
      if (product && build()) openProduct(product);
    },
    openCart: function () { if (build() && cartDrawer) (syncTheme(), cartDrawer.open()); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
})(typeof window !== 'undefined' ? window : globalThis);
