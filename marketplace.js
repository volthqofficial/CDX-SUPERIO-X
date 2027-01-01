/* marketplace.js — Marketplace Home controller.
   Structure (exact order): header, category selector, provider bar,
   Spotlight carousel, universal search, discovery rows, TOP 10.
   Component implementations live in marketplace-*.js modules. */
(function (global) {
  'use strict';

  if (global.SuperioMarketplace && global.SuperioMarketplace.__home) return;

  var NS = global.CDXMarketplace || {};
  var root = null;
  var mounted = false;
  var observing = false;

  var state = {
    categoryId: 'frontier-models', /* default, per spec */
    providerId: null,
    rankingCategoryId: 'all',
    spotlightIndex: 0,
    expandedRows: {}
  };

  var els = {};
  var categorySelector = null;
  var rankingSelector = null;
  var cartDrawer = null;
  var spotlightTimer = null;
  var sheetLastFocus = null;
  var articleLastFocus = null;
  var articleProduct = null;
  var SAVE_KEY = 'superio-x-benchmark:marketplace-saved';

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
      renderRows();
    });
    bar.appendChild(all);

    NS.data.providersForCategory(state.categoryId).forEach(function (provider) {
      bar.appendChild(NS.cards.createProviderButton(provider, {
        selected: state.providerId === provider.id,
        onSelect: function (selected) {
          state.providerId = selected.id;
          renderProviders();
          renderRows();
          openProvider(selected);
        }
      }));
    });
  }

  /* ── Spotlight carousel (editorial only, never ads) ─────────────── */
  function spotlightSlides() {
    var slides = NS.data.spotlight.filter(function (slide) {
      return slide.categories.indexOf(state.categoryId) !== -1;
    });
    return slides.length ? slides : NS.data.spotlight.slice(0, 3);
  }

  function renderSpotlight() {
    var slides = spotlightSlides();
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
          setCategory(slide.categoryId);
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
    var inRow = NS.data.products.filter(function (product) {
      return NS.filters.matchesRow(product, row.match);
    });
    /* Cross-category rows (e.g. APIs under Frontier Models) ignore the
       category filter but still respect the selected provider. */
    if (row.crossCategory) {
      return inRow.filter(function (product) {
        return !state.providerId || product.providerId === state.providerId;
      });
    }
    return NS.filters.filterProducts(inRow, state);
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

  function renderRows() {
    var container = els.rows;
    container.textContent = '';
    var rendered = 0;
    var seen = {}; /* each card appears once per Home, never repeated across rows */

    NS.data.rows.forEach(function (row) {
      if (row.showInCategories && row.showInCategories.indexOf(state.categoryId) === -1) return;
      var products = rowProducts(row).filter(function (p) { return !seen[p.id]; });
      if (products.length < 2) return; /* curated: thin rows never render */
      products.forEach(function (p) { seen[p.id] = true; });
      container.appendChild(buildRow(row, products));
      rendered++;
    });

    /* Anything in this category no row claimed still gets discovered. */
    var leftover = NS.filters.filterProducts(NS.data.products, state)
      .filter(function (p) { return !seen[p.id]; });
    if (leftover.length && (rendered || leftover.length >= 2)) {
      container.appendChild(buildRow(
          { id: 'row-more', title: 'More to explore', description: '' }, leftover));
      rendered++;
    }

    if (!rendered) {
      var category = NS.data.categoryById(state.categoryId);
      var products = NS.filters.filterProducts(NS.data.products, state);
      if (products.length && category) {
        container.appendChild(buildRow(
          { id: 'row-category', title: prettyLabel(category.label), description: '' }, products));
      } else {
        var empty = el('div', 'mp-empty');
        empty.appendChild(el('p', 'mp-empty-title', 'Nothing here yet'));
        empty.appendChild(el('p', 'mp-empty-sub',
          state.providerId
            ? 'This provider has no listings in this category yet.'
            : 'Listings for this category are being curated.'));
        container.appendChild(empty);
      }
    }
  }

  /* ── TOP 10 ─────────────────────────────────────────────────────── */
  function renderRankings() {
    var container = els.rankingList;
    container.textContent = '';

    var entries = NS.data.rankings.filter(function (entry) {
      return state.rankingCategoryId === 'all' || entry.categoryId === state.rankingCategoryId;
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

  function listingTypeLabel(product) {
    var raw = product && (product.listingType || product.offerType || product.saleType);
    if (!raw) return '';
    var key = String(raw).toLowerCase().replace(/[_ ]+/g, '-');
    var labels = {
      finished: 'Finished product',
      'finished-product': 'Finished product',
      product: 'Finished product',
      source: 'Source code',
      'source-code': 'Source code',
      software: 'Source code',
      both: 'Finished product and source code',
      component: 'Component',
      components: 'Component',
      license: 'License',
      licence: 'License'
    };
    return labels[key] || String(raw);
  }

  function readSaved() {
    try {
      var parsed = JSON.parse(global.localStorage.getItem(SAVE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) { return []; }
  }

  function isSaved(id) {
    return readSaved().indexOf(id) !== -1;
  }

  function toggleSaved(id) {
    var ids = readSaved();
    var at = ids.indexOf(id);
    if (at === -1) ids.push(id);
    else ids.splice(at, 1);
    try { global.localStorage.setItem(SAVE_KEY, JSON.stringify(ids)); } catch (_e) {}
    return at === -1;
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

  function shareProduct(product, provider) {
    var title = product.name + (provider ? ' · ' + provider.name : '');
    var text = product.description || title;
    if (global.navigator && typeof global.navigator.share === 'function') {
      global.navigator.share({ title: title, text: text }).catch(function () {});
      return;
    }
    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(title).catch(function () {});
    }
  }

  function openProduct(product) {
    var provider = NS.data.providerById(product.providerId);
    articleLastFocus = document.activeElement;
    articleProduct = product;
    var page = els.article;
    page.textContent = '';
    page.dataset.mpTheme = root && root.dataset.mpTheme ? root.dataset.mpTheme : 'dark';

    var hero = el('div', 'mp-article-hero');
    var cover = product.cover || product.image || product.hero || product.artwork;
    if (cover) {
      var img = document.createElement('img');
      img.className = 'mp-article-hero-image';
      img.src = cover;
      img.alt = '';
      hero.appendChild(img);
    } else {
      hero.style.setProperty('--mp-hue', String((provider && provider.hue) || 220));
    }
    var mark = el('span', 'mp-article-hero-mark', provider ? provider.initials : 'CDX');
    mark.setAttribute('aria-hidden', 'true');
    hero.appendChild(mark);

    var top = el('div', 'mp-article-topbar');
    var back = el('button', 'mp-article-back');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back');
    back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg><span>Back</span>';
    back.addEventListener('click', closeArticle);
    var logo = el('span', 'mp-article-logo');
    logo.setAttribute('aria-hidden', 'true');
    if (global.SuperioX && global.SuperioX.cdxLogo && typeof global.SuperioX.cdxLogo.svg === 'function') {
      logo.innerHTML = global.SuperioX.cdxLogo.svg('mp-article-logo-svg');
    } else {
      logo.textContent = 'CDX';
    }
    var searchBtn = el('button', 'mp-article-search');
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

    var body = el('article', 'mp-article-body');
    var listing = listingTypeLabel(product);
    if (listing) body.appendChild(el('p', 'mp-article-kicker', listing));
    else if (product.kind) body.appendChild(el('p', 'mp-article-kicker', product.kind));
    body.appendChild(el('h1', 'mp-article-title', product.name));
    var subtitle = product.tagline || product.subtitle || '';
    if (!subtitle && product.kind) subtitle = product.kind;
    if (subtitle) body.appendChild(el('p', 'mp-article-subtitle', subtitle));

    if (provider) {
      var by = el('p', 'mp-article-by');
      by.appendChild(document.createTextNode('By '));
      var providerLink = el('button', 'mp-article-link', provider.name);
      providerLink.type = 'button';
      providerLink.addEventListener('click', function () { openProvider(provider); });
      by.appendChild(providerLink);
      body.appendChild(by);
    }

    if (product.description) {
      var overview = el('section', 'mp-article-section');
      overview.appendChild(el('h2', 'mp-article-heading', 'Overview'));
      overview.appendChild(el('p', 'mp-article-copy', product.description));
      body.appendChild(overview);
    }

    if (product.meta && product.meta.length) {
      var gets = el('section', 'mp-article-section');
      gets.appendChild(el('h2', 'mp-article-heading', 'What you get'));
      var list = el('ul', 'mp-article-list');
      product.meta.forEach(function (item) {
        list.appendChild(el('li', null, item));
      });
      gets.appendChild(list);
      body.appendChild(gets);
    }

    var licenseText = product.license || product.licence || product.licenseTerms;
    if (licenseText) {
      var license = el('section', 'mp-article-section');
      license.appendChild(el('h2', 'mp-article-heading', 'License terms'));
      license.appendChild(el('p', 'mp-article-copy', licenseText));
      body.appendChild(license);
    }

    if (product.rating != null || product.ratingCount != null) {
      var ratings = el('section', 'mp-article-section');
      ratings.appendChild(el('h2', 'mp-article-heading', 'Ratings'));
      var ratingLine = [];
      if (product.rating != null) ratingLine.push(String(product.rating));
      if (product.ratingCount != null) ratingLine.push(product.ratingCount + ' ratings');
      ratings.appendChild(el('p', 'mp-article-copy', ratingLine.join(' · ')));
      body.appendChild(ratings);
    }

    var facts = [];
    if (product.priceLabel || product.pricingModel) facts.push(['Pricing', product.priceLabel || product.pricingModel]);
    if (product.availability) facts.push(['Availability', product.availability]);
    if (product.categories && product.categories.length) {
      facts.push(['Category', product.categories.map(function (id) {
        var cat = NS.data.categoryById(id);
        return cat ? cat.label : id;
      }).join(' · ')]);
    }
    if (facts.length) {
      var detail = el('section', 'mp-article-section');
      detail.appendChild(el('h2', 'mp-article-heading', 'Details'));
      var dl = el('dl', 'mp-article-facts');
      facts.forEach(function (pair) {
        var row = el('div', 'mp-article-fact');
        row.appendChild(el('dt', null, pair[0]));
        row.appendChild(el('dd', null, pair[1]));
        dl.appendChild(row);
      });
      detail.appendChild(dl);
      body.appendChild(detail);
    }

    var media = product.media || product.galleryImage;
    if (media) {
      var figure = el('figure', 'mp-article-media');
      var mediaImg = document.createElement('img');
      mediaImg.src = media;
      mediaImg.alt = '';
      figure.appendChild(mediaImg);
      body.appendChild(figure);
    }

    body.appendChild(el('p', 'mp-article-note',
      'Preview listing. Final pricing, access and provisioning are confirmed at launch.'));
    page.appendChild(body);

    var bar = el('div', 'mp-article-bar');
    var buy = el('button', 'mp-article-buy', 'Add to cart');
    buy.type = 'button';
    buy.addEventListener('click', function () {
      addToCart(product, buy);
      if (cartDrawer) (syncTheme(), cartDrawer.open());
    });
    var save = el('button', 'mp-article-icon' + (isSaved(product.id) ? ' is-on' : ''));
    save.type = 'button';
    save.setAttribute('aria-label', isSaved(product.id) ? 'Saved' : 'Save');
    save.setAttribute('aria-pressed', isSaved(product.id) ? 'true' : 'false');
    save.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M7 4h10v16l-5-3-5 3V4z"/></svg>';
    save.addEventListener('click', function () {
      var on = toggleSaved(product.id);
      save.classList.toggle('is-on', on);
      save.setAttribute('aria-pressed', on ? 'true' : 'false');
      save.setAttribute('aria-label', on ? 'Saved' : 'Save');
    });
    var share = el('button', 'mp-article-icon');
    share.type = 'button';
    share.setAttribute('aria-label', 'Share');
    share.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
    share.addEventListener('click', function () { shareProduct(product, provider); });
    var more = el('button', 'mp-article-icon');
    more.type = 'button';
    more.setAttribute('aria-label', 'More');
    more.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>';
    more.addEventListener('click', function () {
      if (provider) openProvider(provider);
      else if (cartDrawer) (syncTheme(), cartDrawer.open());
    });
    bar.appendChild(buy);
    bar.appendChild(save);
    bar.appendChild(share);
    bar.appendChild(more);
    page.appendChild(bar);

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
        provider.verified ? 'VERIFIED PROVIDER' : 'PROVIDER PROFILE · NOT CLAIMED'));
      if (!provider.verified) {
        body.appendChild(el('p', 'mp-sheet-note',
          'Independent listing profile. ' + provider.name +
          ' has not claimed or verified this profile, and does not operate it.'));
      }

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
    if (state.categoryId === categoryId) return;
    state.categoryId = categoryId;
    state.providerId = null;
    state.spotlightIndex = 0;
    state.expandedRows = {};
    if (categorySelector) categorySelector.setValue(categoryId);
    syncTheme();
    renderProviders();
    renderSpotlight();
    restartSpotlightTimer();
    renderRows();
  }

  /* ── Build ──────────────────────────────────────────────────────── */
  function build() {
    root = root || document.getElementById('view-marketplace');
    if (!root || mounted) return !!root;

    if (!NS.data || !NS.cards || !NS.search || !NS.filters || !NS.cart) {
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

    /* 2. Category selector */
    categorySelector = NS.filters.createCategorySelector({
      categories: NS.data.categories,
      value: state.categoryId,
      onChange: setCategory
    });
    shell.appendChild(categorySelector.element);

    /* 3. Provider bar */
    els.providerBar = el('nav', 'mp-provider-bar');
    els.providerBar.setAttribute('aria-label', 'Providers');
    shell.appendChild(els.providerBar);

    /* 4. Spotlight */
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

    /* 5. Universal search */
    var search = NS.search.createSearch({
      data: NS.data,
      onOpenProduct: openProduct,
      onOpenProvider: openProvider
    });
    shell.appendChild(search.element);

    /* 6. Discovery rows */
    els.rowsSection = el('div', 'mp-rows');
    els.rows = els.rowsSection;
    shell.appendChild(els.rowsSection);

    /* 7. TOP 10 */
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
    renderSpotlight();
    restartSpotlightTimer();
    renderRows();
    renderRankings();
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
