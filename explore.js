/**
 * explore.js — SUPERIO-X-BENCHMARK / CDX CODE
 * Explore UI: X-style bars (Explore, Trending, Software, AI,
 * Accounts, YOU). The SVG is hidden until its option is
 * selected, then it appears beside the name while the underline /
 * thumb slides and the bar moves the option to center. YOU =
 * only your posts, Explore = everyone. Swipe between sections,
 * area options per section (Finance, Dev...), infinite scroll.
 *
 * Load order: explore-icons.js, explore-data.js, explore.js, search.js
 * search.js mounts this into #search-explore and passes context
 * (own creations + open actions). Standalone mount also works.
 */
(function () {
  'use strict';
  var D = window.SuperioExploreData;
  var ICONS = window.SuperioExploreIcons || {};
  if (!D) return;

  var PAGE_SIZE = 12;
  var REMOTE_LIMIT = 24;
  var TTL_MS = 30000;
  var HIDDEN_KEY = 'superio:explore:hidden';
  var FOLLOW_KEY = 'superio:explore:following';

  var root = null, sectionEl = null, shellEl = null, ctx = {};
  var tabsEl = null, panelEl = null, observer = null;
  var suppressClickUntil = 0;
  var underlineGeom = null, segmentedGeom = null;
  var underlineAnim = 0, segmentedAnim = 0, chipAnim = 0;

  var state = {
    section: 'explore',
    sub: { explore: 'all', trending: 'all', ai: 'ai', accounts: 'all', you: 'all' },
    area: { explore: 'all', trending: 'all', software: 'all', ai: 'all', accounts: 'all', you: 'all' },
    ownLoaded: false,
    items: [], byId: {},
    loading: false, loadingMore: false, loadedAt: 0, promise: null,
    override: (window.SuperioX && window.SuperioX.__pendingExploreFeed) || null,
    paginated: false, external: false,
    cursorByKey: {}, hasMoreByKey: {}, loadedKeys: {},
    feedItems: [], visibleCount: 0, feedKind: 'cards', rankOffset: 0, renderedIds: {},
    scrollBySection: {}, searching: false
  };

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* noop */ } }
  function hiddenIds() {
    try { var a = JSON.parse(lsGet(HIDDEN_KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function followingIds() {
    try { var a = JSON.parse(lsGet(FOLLOW_KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function icon(name) { return ICONS[name] || ''; }
  function sectionIndex(key) {
    for (var i = 0; i < D.SECTIONS.length; i++) if (D.SECTIONS[i].key === key) return i;
    return 0;
  }
  function currentSub() { return state.sub[state.section] || 'all'; }
  function currentArea() { return state.area[state.section] || 'all'; }
  function filterKey() {
    return [state.section, currentSub(), currentArea()].join('|');
  }
  function currentOpts() {
    return {
      section: state.section,
      subType: currentSub(),
      area: currentArea(),
      accountType: state.section === 'accounts' ? currentSub() : 'all',
      hiddenIds: hiddenIds(),
      preserveOrder: state.paginated
    };
  }
  function remoteParams(cursor) {
    var type = 'all';
    if (state.section === 'software') type = 'software';
    else if (state.section === 'ai') type = currentSub();
    else if (state.section === 'accounts') type = 'account';
    else if (state.section === 'trending') type = currentSub();
    else if (state.section === 'you') type = currentSub();
    else if (state.section === 'explore') type = currentSub();
    return {
      section: state.section, type: type, area: currentArea(),
      accountType: state.section === 'accounts' ? currentSub() : 'all',
      ownOnly: state.section === 'you' ||
        ((state.section === 'trending' || state.section === 'explore') &&
          currentSub() === 'you'),
      cursor: cursor || null, limit: REMOTE_LIMIT
    };
  }
  function rebuildById() {
    state.byId = {};
    state.items.forEach(function (item) { state.byId[item.id] = item; });
  }
  function mergeItems(items) {
    var before = state.items.length;
    state.items = D.dedupe(state.items.concat(items || []));
    rebuildById();
    return state.items.length - before;
  }

  /* ---------- Loading: worldwide feed + your real creations ---------- */
  function fetchOwnItems() {
    if (!ctx.getOwnItems) return Promise.resolve([]);
    return Promise.resolve()
      .then(function () { return ctx.getOwnItems(); })
      .then(function (raw) { return D.flatten(raw || [], []); })
      .catch(function () { return []; });
  }
  function load(force) {
    if (!root) return Promise.resolve(state.items);
    if (state.promise) return state.promise;
    if (!force && state.items.length && Date.now() - state.loadedAt < TTL_MS &&
        (state.ownLoaded || !ctx.getOwnItems)) {
      if (!(panelEl && panelEl.querySelector('[data-explore-body]'))) render();
      return Promise.resolve(state.items);
    }
    state.loading = true;
    render();
    var key = filterKey();
    state.promise = Promise.all([
        D.fetchPage(remoteParams(null), state.override),
        fetchOwnItems()
      ])
      .then(function (results) {
        var page = results[0], own = results[1];
        state.paginated = !!page.paginated;
        state.external = !!page.external;
        state.ownLoaded = !!ctx.getOwnItems;
        /* Explore is everyone including you, YOU is only yours:
           your creations always merge with the worldwide feed. */
        state.items = D.dedupe(page.items.concat(own));
        rebuildById();
        if (page.items.length) {
          state.loadedKeys[key] = true;
          state.cursorByKey[key] = page.nextCursor;
          state.hasMoreByKey[key] = !!page.hasMore;
        }
        return null;
      })
      .catch(function () { if (!state.items.length) state.items = []; })
      .then(function () {
        state.loading = false;
        state.loadedAt = Date.now();
        state.promise = null;
        render();
        return ensureRemoteForFilter().then(function () { return state.items; });
      });
    return state.promise;
  }
  function ensureRemoteForFilter() {
    if (!state.paginated || state.loading) return Promise.resolve(false);
    var key = filterKey();
    if (state.loadedKeys[key]) return Promise.resolve(false);
    state.loadingMore = true;
    renderPanel();
    return D.fetchPage(remoteParams(null), state.override).then(function (page) {
      mergeItems(page.items);
      state.loadedKeys[key] = true;
      state.cursorByKey[key] = page.nextCursor;
      state.hasMoreByKey[key] = !!page.hasMore;
      state.loadingMore = false;
      renderPanel();
      return true;
    }).catch(function () {
      state.loadingMore = false;
      state.loadedKeys[key] = true;
      renderPanel();
      return false;
    });
  }
  function loadMore() {
    if (state.loading || state.loadingMore || state.searching) return;
    if (unrendered().length) {
      appendBatch();
      return;
    }
    var key = filterKey();
    if (!state.paginated || !state.hasMoreByKey[key]) { showEnd(); return; }
    state.loadingMore = true;
    showLoadingMore(true);
    D.fetchPage(remoteParams(state.cursorByKey[key]), state.override).then(function (page) {
      var added = mergeItems(page.items);
      state.cursorByKey[key] = page.nextCursor;
      state.hasMoreByKey[key] = !!page.hasMore && !!page.nextCursor;
      state.loadingMore = false;
      showLoadingMore(false);
      recomputeFeed();
      if (unrendered().length) appendBatch();
      else if (state.hasMoreByKey[key] && added > 0) loadMore();
      else showEnd();
    }).catch(function () {
      state.loadingMore = false;
      showLoadingMore(false);
      showEnd();
    });
  }

  /* ---------- Card / rank / skeleton HTML ---------- */
  function iconHtml(item, cls) {
    var ic = item.icon || '';
    if (/^(https?:|data:|blob:|\/)/.test(String(ic))) {
      return '<span class="' + cls + '"><img src="' + esc(ic) + '" alt="" loading="lazy" ' +
        'onerror="this.remove();"></span>';
    }
    var text = ic && String(ic).length <= 3 ? String(ic)
      : String(item.title || '?').trim().charAt(0).toUpperCase();
    return '<span class="' + cls + '">' + esc(text) + '</span>';
  }
  function relativeDate(value) {
    var t = Date.parse(value || '');
    if (!isFinite(t)) return '';
    var days = Math.floor((Date.now() - t) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 30) return days + 'd ago';
    try { return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
    catch (e) { return ''; }
  }
  function metricsHtml(item) {
    var m = item.metrics, parts = [];
    if (item.live && m.viewers > 0) parts.push('<span><strong>' + D.formatCount(m.viewers) + '</strong> watching</span>');
    if (item.live && m.chat > 0) parts.push('<span><strong>' + D.formatCount(m.chat) + '</strong> in live chat</span>');
    if (item.kind === 'person' && m.followers > 0) parts.push('<span><strong>' + D.formatCount(m.followers) + '</strong> followers</span>');
    if (m.installs > 0) parts.push('<span><strong>' + D.formatCount(m.installs) + '</strong> installs</span>');
    if (m.runs > 0) parts.push('<span><strong>' + D.formatCount(m.runs) + '</strong> runs</span>');
    if (m.searches > 0) parts.push('<span><strong>' + D.formatCount(m.searches) + '</strong> searches</span>');
    if (m.rating > 0) parts.push('<span><strong>' + (Math.round(m.rating * 10) / 10) + '</strong> rating</span>');
    if (m.reviews > 0) parts.push('<span><strong>' + D.formatCount(m.reviews) + '</strong> reviews</span>');
    if (m.views > 0 && !item.live) parts.push('<span><strong>' + D.formatCount(m.views) + '</strong> views</span>');
    item.customMetrics.forEach(function (x) {
      parts.push('<span><strong>' + esc(x.value) + '</strong> ' + esc(x.label) + '</span>');
    });
    return parts.length ? '<div class="defs-card__metrics">' + parts.join('') + '</div>' : '';
  }
  function cardHtml(item) {
    var following = followingIds().indexOf(item.id) !== -1;
    var label = '', labelCls = '';
    if (item.live && item.featured) { label = 'Live · Featured'; labelCls = ' defs-card__pill--live'; }
    else if (item.live && item.sponsored) { label = 'Live · Sponsored'; labelCls = ' defs-card__pill--live'; }
    else if (item.live) { label = '● Live'; labelCls = ' defs-card__pill--live'; }
    else if (item.featured) { label = 'Featured'; labelCls = ' defs-card__pill--featured'; }
    else if (item.sponsored) { label = 'Sponsored'; }
    else if (item.own) { label = 'Yours'; }
    var metaParts = [];
    if (item.creatorName) metaParts.push(item.creatorName + (item.creatorHandle ? ' ' + item.creatorHandle : ''));
    if (item.category) metaParts.push(item.category);
    var when = relativeDate(item.launchedAt || item.updatedAt);
    if (when && !item.own) metaParts.push(when);
    if (item.status && item.own) metaParts.push(item.status);
    var mainBtn;
    if (item.kind === 'person' && item.followable && !item.own) {
      mainBtn = '<button type="button" class="defs-card__btn" data-explore-follow="' + esc(item.id) + '">' +
        (following ? 'Following' : 'Follow') + '</button>';
    } else {
      var cta = item.cta || (item.sponsored ? 'Open' : item.kind === 'person' ? 'Open' : 'Try');
      mainBtn = '<button type="button" class="defs-card__btn" data-explore-open="' + esc(item.id) + '">' +
        esc(cta) + '</button>';
    }
    var paidTools = (item.sponsored || item.featured)
      ? '<button type="button" class="defs-card__btn defs-card__btn--ghost" data-explore-why="' + esc(item.id) + '">Why</button>' +
        '<button type="button" class="defs-card__btn defs-card__btn--ghost" data-explore-hide="' + esc(item.id) + '">Hide</button>'
      : '';
    var whyText = item.why || (item.featured
      ? 'Featured: the creator paid to boost this creation to the top. Its ranking and metrics are still earned.'
      : 'Sponsored: this is paid advertising. Its ranking and metrics are still earned.');
    var area = D.areaByKey(item.area);
    var pillText = item.kind === 'person'
      ? (item.accountType === 'company' ? 'Company' : item.accountType === 'developer' ? 'Developer' : 'Creator')
      : (area ? area.label : item.category);
    var pillIcon = item.kind === 'person' ? icon(item.accountType || 'creator') : icon(item.area);
    return (
      '<article class="defs-card' + (item.kind === 'person' ? ' defs-card--person' : '') + '" ' +
        'data-explore-card="' + esc(item.id) + '" tabindex="0" role="button" aria-label="' + esc(item.title) + '">' +
        '<div class="defs-card__top">' + iconHtml(item, 'defs-card__icon') +
          '<div><h3 class="defs-card__title">' + esc(item.title) + '</h3>' +
          '<div class="defs-card__meta">' + esc(metaParts.join(' · ')) + '</div></div>' +
          (label ? '<span class="defs-card__pill' + labelCls + '">' + esc(label) + '</span>' : '<span></span>') +
        '</div>' +
        (item.description ? '<p class="defs-card__desc">' + esc(item.description) + '</p>' : '') +
        (item.media && /^(https?:|data:|blob:|\/)/.test(String(item.media))
          ? '<div class="defs-card__media"><img src="' + esc(item.media) + '" alt="" loading="lazy" onerror="this.parentNode.remove();"></div>'
          : '') +
        metricsHtml(item) +
        '<div class="defs-card__foot">' +
          '<span class="defs-card__category">' + pillIcon + esc(pillText) + '</span>' +
          '<span class="defs-card__actions">' + paidTools + mainBtn + '</span>' +
        '</div>' +
        ((item.sponsored || item.featured)
          ? '<div class="defs-card__why" data-explore-why-text hidden>' + esc(whyText) + '</div>' : '') +
      '</article>'
    );
  }
  function rankRowsHtml(items, start) {
    return items.map(function (item, idx) {
      var m = item.metrics;
      var metric = m.installs > 0 ? D.formatCount(m.installs) + ' installs'
        : m.runs > 0 ? D.formatCount(m.runs) + ' runs'
        : D.formatCount(m.searches) + ' searches';
      var area = D.areaByKey(item.area);
      var meta = [item.creatorName, item.category, area && area.key !== 'all' ? area.label : '']
        .filter(Boolean).join(' · ');
      return (
        '<button type="button" class="defs-rank__row" data-explore-card="' + esc(item.id) + '">' +
          '<span class="defs-rank__num">' + (start + idx + 1) + '</span>' +
          iconHtml(item, 'defs-rank__icon') +
          '<span><span class="defs-rank__title">' + esc(item.title) + '</span><br>' +
          '<span class="defs-rank__meta">' + esc(meta) + '</span></span>' +
          '<span class="defs-rank__metric">' + esc(metric) + '</span>' +
        '</button>'
      );
    }).join('');
  }
  function skeletonHtml(count) {
    var card =
      '<div class="defs-card defs-skeleton" aria-hidden="true">' +
        '<div class="defs-card__top"><span class="defs-skel defs-skel--icon"></span>' +
        '<span><span class="defs-skel defs-skel--title" style="display:block"></span>' +
        '<span class="defs-skel defs-skel--meta" style="display:block"></span></span>' +
        '<span class="defs-skel defs-skel--pill"></span></div>' +
        '<div class="defs-skel defs-skel--line"></div>' +
        '<div class="defs-skel defs-skel--line-short"></div>' +
        '<div class="defs-skel defs-skel--media"></div>' +
        '<div class="defs-card__foot"><span class="defs-skel defs-skel--pill"></span>' +
        '<span class="defs-skel defs-skel--btn"></span></div>' +
      '</div>';
    var out = '';
    for (var i = 0; i < (count || 3); i++) out += card;
    return out;
  }
  function emptyHtml(title, sub) {
    return '<div class="defs-explore__empty">' + icon('empty') +
      '<div class="defs-explore__empty-title">' + esc(title) + '</div>' +
      '<p class="defs-explore__empty-sub">' + esc(sub) + '</p></div>';
  }

  /* ---------- Controls: segmented + area chips ---------- */
  function segmentedHtml(options, active, attr) {
    return '<div class="defs-explore__segmented" role="group">' +
      '<span class="defs-explore__segmented-thumb" aria-hidden="true"></span>' +
      options.map(function (o) {
        return '<button type="button" class="defs-explore__segment' +
          (active === o.key ? ' is-active' : '') + '" ' + attr + '="' + esc(o.key) + '" ' +
          'aria-pressed="' + (active === o.key) + '">' + icon(o.icon || o.key) + esc(o.label) + '</button>';
      }).join('') + '</div>';
  }
  function areaChipsHtml() {
    var counts = D.areaCounts(state.items, currentOpts());
    return '<div class="defs-explore__chips" role="group" aria-label="Area">' +
      D.AREAS.map(function (a) {
        var count = counts[a.key] || 0;
        return '<button type="button" class="defs-explore__chip' +
          (currentArea() === a.key ? ' is-active' : '') + '" data-explore-area="' + a.key + '" ' +
          'aria-pressed="' + (currentArea() === a.key) + '">' + icon(a.key) + esc(a.label) +
          (count > 0 ? '<span class="defs-explore__chip-count">' + D.formatCount(count) + '</span>' : '') +
          '</button>';
      }).join('') + '</div>';
  }
  function controlsHtml() {
    if (state.section === 'explore') {
      /* Master ALL: same 2 bars as the others, all combined.
         Type bar on top, area bar below it, always both. */
      var opts = D.EXPLORE_TYPES.slice();
      if (state.items.some(function (i) { return i.live; })) {
        opts.push({ key: 'live', label: 'Live', icon: 'live' });
      }
      if (state.items.some(function (i) { return D.isLaunch(i); })) {
        opts.push({ key: 'launches', label: 'Launches', icon: 'launches' });
      }
      return segmentedHtml(opts, currentSub(), 'data-explore-sub') + areaChipsHtml();
    }
    if (state.section === 'trending') {
      return segmentedHtml(D.TRENDING_TYPES, currentSub(), 'data-explore-sub') + areaChipsHtml();
    }
    if (state.section === 'software') return areaChipsHtml();
    if (state.section === 'ai') {
      return segmentedHtml(D.AI_TYPES, currentSub(), 'data-explore-sub') + areaChipsHtml();
    }
    if (state.section === 'accounts') {
      return segmentedHtml(D.ACCOUNT_TYPES, currentSub(), 'data-explore-sub') + areaChipsHtml();
    }
    if (state.section === 'you') {
      return segmentedHtml(D.YOU_TYPES, currentSub(), 'data-explore-sub') + areaChipsHtml();
    }
    return '';
  }

  /* ---------- Feed computation + infinite batches ---------- */
  function recomputeFeed() {
    var opts = currentOpts();
    var filtered = D.filterItems(state.items, opts);
    var featured = D.featuredTop(state.items, opts);
    state._featured = featured;
    state._previewHtml = '';
    state.feedKind = 'cards';
    state.rankOffset = 0;
    if (state.section === 'trending') {
      state.feedItems = filtered;
      state.feedKind = 'rank';
      return filtered;
    }
    if (state.section === 'explore' && currentSub() === 'all' && currentArea() === 'all') {
      var shown = {};
      if (featured) shown[featured.id] = true;
      var live = filtered.filter(function (i) { return i.live && !shown[i.id]; }).slice(0, 3);
      live.forEach(function (i) { shown[i.id] = true; });
      var ranked = D.filterItems(state.items, {
        section: 'trending', subType: 'all', area: 'all', hiddenIds: hiddenIds()
      }).filter(function (i) { return !shown[i.id]; });
      var preview = ranked.length >= 3 ? ranked.slice(0, 5) : [];
      preview.forEach(function (i) { shown[i.id] = true; });
      var html = '';
      if (live.length) {
        html += '<h2 class="defs-explore__heading">' + icon('live') + 'Live now</h2>' +
          live.map(cardHtml).join('');
      }
      if (preview.length) {
        html += '<h2 class="defs-explore__heading">' + icon('trending') + 'Trending today</h2>' +
          '<div class="defs-card defs-rank">' + rankRowsHtml(preview, 0) + '</div>';
      }
      state._previewHtml = html;
      state.feedItems = D.composeFeed(
        filtered.filter(function (i) { return !shown[i.id]; }),
        { excludeId: featured && featured.id }
      );
      return filtered;
    }
    var showFeatured = featured && filtered.some(function (i) { return i.id === featured.id; });
    if (!showFeatured) state._featured = null;
    state.feedItems = D.composeFeed(filtered, {
      excludeId: showFeatured ? featured.id : null
    });
    return filtered;
  }
  function batchHtml(items, start) {
    return state.feedKind === 'rank'
      ? rankRowsHtml(items, start)
      : items.map(cardHtml).join('');
  }
  function unrendered() {
    return state.feedItems.filter(function (i) { return !state.renderedIds[i.id]; });
  }
  function appendBatch() {
    var feedEl = panelEl && panelEl.querySelector('[data-explore-feed]');
    if (!feedEl) return;
    var start = state.visibleCount;
    var slice = unrendered().slice(0, PAGE_SIZE);
    if (!slice.length) { showEnd(); return; }
    feedEl.insertAdjacentHTML('beforeend', batchHtml(slice, start));
    slice.forEach(function (i) { state.renderedIds[i.id] = true; });
    state.visibleCount += slice.length;
    if (!unrendered().length &&
        !(state.paginated && state.hasMoreByKey[filterKey()])) showEnd();
    else maybeLoadMoreIfSentinelNear();
  }
  function maybeLoadMoreIfSentinelNear() {
    var sentinel = panelEl && panelEl.querySelector('[data-explore-sentinel]');
    if (!sentinel || state.searching) return;
    var rect = sentinel.getBoundingClientRect();
    if (rect.top < window.innerHeight + 700) {
      setTimeout(loadMore, 60);
    }
  }
  function showLoadingMore(on) {
    var el = panelEl && panelEl.querySelector('[data-explore-loading-more]');
    if (!el) return;
    el.innerHTML = on ? skeletonHtml(2) : '';
  }
  function showEnd() {
    var el = panelEl && panelEl.querySelector('[data-explore-end]');
    if (!el) return;
    el.textContent = state.feedItems.length >= PAGE_SIZE ? "You're all caught up" : '';
  }
  function observeSentinel() {
    if (observer) observer.disconnect();
    var sentinel = panelEl && panelEl.querySelector('[data-explore-sentinel]');
    if (!sentinel || !('IntersectionObserver' in window)) return;
    observer = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) loadMore();
    }, { root: null, rootMargin: '700px 0px' });
    observer.observe(sentinel);
  }

  /* ---------- Rendering ---------- */
  function tabsHtml() {
    return '<div class="defs-explore__tabs"><div class="defs-explore__tabs-track" role="tablist" aria-label="Explore sections">' +
      D.SECTIONS.map(function (s) {
        return '<button type="button" role="tab" class="defs-explore__tab' +
          (state.section === s.key ? ' is-active' : '') + '" data-explore-section="' + s.key + '" ' +
          'aria-selected="' + (state.section === s.key) + '">' + icon(s.key) + esc(s.label) + '</button>';
      }).join('') +
      '<span class="defs-explore__underline" aria-hidden="true"></span>' +
      '</div></div>';
  }
  /* X-style indicator motion: the SVG expands/collapses, so the
     indicator interpolates toward the moving target every frame
     and the bar scrolls the selected option to center. */
  function reducedMotion() {
    return !!(window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function runFollow(duration, frame) {
    if (reducedMotion() || !window.requestAnimationFrame) { frame(1, 1); return; }
    var start = null;
    function step(ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / duration);
      frame(1 - Math.pow(1 - t, 3), t);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function centerScrollTarget(container, el) {
    var c = container.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    var target = r.left - c.left + container.scrollLeft -
      (container.clientWidth - el.offsetWidth) / 2;
    return Math.max(0, Math.min(target,
      Math.max(0, container.scrollWidth - container.clientWidth)));
  }
  function positionUnderline(center, animate) {
    if (!tabsEl) return;
    var active = tabsEl.querySelector('.defs-explore__tab.is-active');
    var line = tabsEl.querySelector('.defs-explore__underline');
    var track = tabsEl.querySelector('.defs-explore__tabs-track');
    if (!active || !line) return;
    function targetGeom() {
      var width = Math.max(30, active.offsetWidth - 30);
      return {
        x: active.offsetLeft + (active.offsetWidth - width) / 2,
        width: width
      };
    }
    function place(geom) {
      line.style.width = geom.width + 'px';
      line.style.transform = 'translateX(' + geom.x + 'px)';
      underlineGeom = geom;
    }
    if (!animate || !underlineGeom) {
      underlineAnim++;
      line.style.transition = '';
      place(targetGeom());
      if (center && track) track.scrollLeft = centerScrollTarget(track, active);
      return;
    }
    var token = ++underlineAnim;
    var from = underlineGeom;
    var fromScroll = track ? track.scrollLeft : 0;
    line.style.transition = 'none';
    runFollow(420, function (e, t) {
      if (token !== underlineAnim) return;
      var target = targetGeom();
      place({
        x: from.x + (target.x - from.x) * e,
        width: from.width + (target.width - from.width) * e
      });
      if (center && track) {
        var ts = centerScrollTarget(track, active);
        track.scrollLeft = fromScroll + (ts - fromScroll) * e;
      }
      if (t >= 1) { line.style.transition = ''; place(targetGeom()); }
    });
  }
  /* Second bar: behaves exactly like the top bar. */
  function positionSegmented(center, animate) {
    var seg = panelEl && panelEl.querySelector('.defs-explore__segmented');
    if (!seg) { segmentedGeom = null; return; }
    var thumb = seg.querySelector('.defs-explore__segmented-thumb');
    var active = seg.querySelector('.defs-explore__segment.is-active');
    if (!thumb || !active) return;
    function targetGeom() {
      return { x: active.offsetLeft, width: active.offsetWidth };
    }
    function place(geom) {
      thumb.style.width = geom.width + 'px';
      thumb.style.transform = 'translateX(' + geom.x + 'px)';
      segmentedGeom = geom;
    }
    if (!animate || !segmentedGeom) {
      segmentedAnim++;
      thumb.style.transition = '';
      place(targetGeom());
      if (center) seg.scrollLeft = centerScrollTarget(seg, active);
      return;
    }
    var token = ++segmentedAnim;
    var from = segmentedGeom;
    var fromScroll = seg.scrollLeft;
    thumb.style.transition = 'none';
    runFollow(420, function (e, t) {
      if (token !== segmentedAnim) return;
      var target = targetGeom();
      place({
        x: from.x + (target.x - from.x) * e,
        width: from.width + (target.width - from.width) * e
      });
      if (center) {
        var ts = centerScrollTarget(seg, active);
        seg.scrollLeft = fromScroll + (ts - fromScroll) * e;
      }
      if (t >= 1) { thumb.style.transition = ''; place(targetGeom()); }
    });
  }
  /* Area chips: selected chip moves to center, SVG appears. */
  function centerChips(animate) {
    var chips = panelEl && panelEl.querySelector('.defs-explore__chips');
    if (!chips) return;
    var active = chips.querySelector('.defs-explore__chip.is-active');
    if (!active) return;
    if (!animate) {
      chipAnim++;
      chips.scrollLeft = centerScrollTarget(chips, active);
      return;
    }
    var token = ++chipAnim;
    var fromScroll = chips.scrollLeft;
    runFollow(420, function (e) {
      if (token !== chipAnim) return;
      var ts = centerScrollTarget(chips, active);
      chips.scrollLeft = fromScroll + (ts - fromScroll) * e;
    });
  }
  function headingFor() {
    var area = D.areaByKey(currentArea());
    var areaLabel = area && area.key !== 'all' ? ' · ' + area.label : '';
    if (state.section === 'software') {
      return { icon: 'software', title: 'Software' + areaLabel,
        sub: 'Apps, code and tools from creators everywhere.' };
    }
    if (state.section === 'ai') {
      return currentSub() === 'agent'
        ? { icon: 'agent', title: 'AI Agents' + areaLabel, sub: 'Agents that do the work, area by area.' }
        : { icon: 'ai', title: 'AI' + areaLabel, sub: 'Models and AI creations, area by area.' };
    }
    if (state.section === 'accounts') {
      return { icon: 'accounts', title: 'Accounts' + areaLabel,
        sub: 'Creators, developers and companies to follow.' };
    }
    if (state.section === 'you') {
      return { icon: 'you', title: 'YOU' + areaLabel,
        sub: 'Only what you posted. Explore is everyone.' };
    }
    return null;
  }
  /* Bars stay mounted on option switches so their SVGs and
     indicators animate in place, exactly like the top bar.
     Only the body below them slides. */
  function updateControlsInPlace() {
    panelEl.querySelectorAll('[data-explore-sub]').forEach(function (btn) {
      var active = btn.getAttribute('data-explore-sub') === currentSub();
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    var counts = D.areaCounts(state.items, currentOpts());
    panelEl.querySelectorAll('[data-explore-area]').forEach(function (btn) {
      var key = btn.getAttribute('data-explore-area');
      var active = key === currentArea();
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      var count = counts[key] || 0;
      var badge = btn.querySelector('.defs-explore__chip-count');
      if (count > 0 && !badge) {
        badge = document.createElement('span');
        badge.className = 'defs-explore__chip-count';
        btn.appendChild(badge);
      }
      if (badge) {
        if (count > 0) badge.textContent = D.formatCount(count);
        else badge.remove();
      }
    });
  }
  function panelBodyHtml() {
    var filtered = recomputeFeed();
    var html = '';
    var featured = state._featured;
    if (state.section === 'trending') {
      var youTrending = currentSub() === 'you';
      html += '<div class="defs-trending-hero"><h2 class="defs-trending-hero__title">' +
        icon(youTrending ? 'you' : 'trending') +
        (youTrending ? 'YOU Trending' : 'Global Trending') + '</h2>' +
        '<p class="defs-trending-hero__sub">' +
        (youTrending
          ? 'Only your software, AI and agents, ranked by real installs, runs and searches.'
          : 'Software, AI, agents and accounts moving now, ranked by real installs, runs and searches.') +
        '</p></div>';
      if (featured) html += cardHtml(featured);
      if (state.feedItems.length) {
        html += '<h2 class="defs-explore__heading">' + icon('trending') + 'Trending today</h2>';
      }
    } else if (state.section === 'explore') {
      if (featured) html += '<div style="height:14px"></div>' + cardHtml(featured);
      html += state._previewHtml || '';
      if (state.feedItems.length) {
        var sub = currentSub();
        var area = D.areaByKey(currentArea());
        var title = sub === 'live' ? 'Live now'
          : sub === 'launches' ? 'Launches'
          : sub === 'you' ? 'YOU'
          : sub === 'software' ? 'Software'
          : sub === 'ai' ? 'AI'
          : sub === 'agent' ? 'AI Agents'
          : sub === 'account' ? 'Accounts' : 'Explore';
        var titleIcon = sub === 'account' ? 'accounts'
          : (sub === 'all' || sub === 'foryou') ? 'explore' : sub;
        if (area && area.key !== 'all') title += ' \u00b7 ' + area.label;
        html += '<h2 class="defs-explore__heading">' + icon(titleIcon) + esc(title) + '</h2>';
      }
    } else {
      var h = headingFor();
      if (h) {
        html += '<h2 class="defs-explore__heading">' + icon(h.icon) + esc(h.title) + '</h2>' +
          '<p class="defs-explore__heading-sub">' + esc(h.sub) + '</p>';
      }
      if (featured) html += cardHtml(featured);
    }
    if (!state.feedItems.length && !featured && !state._previewHtml) {
      var area = D.areaByKey(currentArea());
      var what = state.section === 'you' ? 'posts from you'
        : state.section === 'trending'
          ? (currentSub() === 'you' ? 'trending from you' : 'trending here')
        : state.section === 'software' ? 'software'
        : state.section === 'ai' ? (currentSub() === 'agent' ? 'AI agents' : 'AI')
        : state.section === 'accounts' ? 'accounts'
        : state.section === 'explore' && currentSub() === 'you' ? 'posts from you'
        : state.section === 'explore' && currentSub() === 'software' ? 'software'
        : state.section === 'explore' && currentSub() === 'ai' ? 'AI'
        : state.section === 'explore' && currentSub() === 'agent' ? 'AI agents'
        : state.section === 'explore' && currentSub() === 'account' ? 'accounts'
        : state.section === 'explore' && currentSub() === 'live' ? 'live creations'
        : state.section === 'explore' && currentSub() === 'launches' ? 'launches'
        : 'creations';
      html += emptyHtml(
        'No ' + what + (area && area.key !== 'all' ? ' in ' + area.label : '') + ' yet',
        state.section === 'you'
          ? 'Your software, AI, agents and account will appear here. Explore is everyone.'
          : state.section === 'trending'
            ? 'Trending appears when creations earn real installs, runs and searches. Nothing is faked.'
            : 'When creators publish here, it will show up in this feed automatically.'
      );
    } else if (state.feedItems.length) {
      state.visibleCount = Math.min(PAGE_SIZE, state.feedItems.length);
      state.renderedIds = {};
      var first = state.feedItems.slice(0, state.visibleCount);
      first.forEach(function (i) { state.renderedIds[i.id] = true; });
      html += state.feedKind === 'rank'
        ? '<div class="defs-card defs-rank" data-explore-feed>' + batchHtml(first, 0) + '</div>'
        : '<div data-explore-feed>' + batchHtml(first, 0) + '</div>';
    } else {
      state.visibleCount = 0;
      state.renderedIds = {};
    }
    html += '<div class="defs-explore__loading-more" data-explore-loading-more>' +
      (state.loadingMore ? skeletonHtml(2) : '') + '</div>' +
      '<div class="defs-explore__sentinel" data-explore-sentinel></div>' +
      '<div class="defs-explore__end" data-explore-end></div>';
    void filtered;
    return html;
  }
  function renderPanel(opts) {
    if (!panelEl) return;
    opts = opts || {};
    if (state.loading && !state.items.length) {
      panelEl.innerHTML = '<div role="status" aria-label="Loading explore" aria-busy="true">' +
        skeletonHtml(3) + '</div>';
      return;
    }
    var controlsEl = panelEl.querySelector('[data-explore-controls]');
    var bodyEl = panelEl.querySelector('[data-explore-body]');
    if (opts.keepControls && controlsEl && bodyEl) {
      updateControlsInPlace();
      bodyEl.innerHTML = panelBodyHtml();
    } else {
      panelEl.innerHTML =
        '<div data-explore-controls>' + controlsHtml() + '</div>' +
        '<div class="defs-explore__body" data-explore-body>' + panelBodyHtml() + '</div>';
      positionSegmented(true, false);
      centerChips(false);
    }
    if (opts.animateSegment) positionSegmented(true, true);
    if (opts.animateChips) centerChips(true);
    observeSentinel();
    if (!unrendered().length &&
        !(state.paginated && state.hasMoreByKey[filterKey()])) showEnd();
    else maybeLoadMoreIfSentinelNear();
  }
  function render(prevSection) {
    if (!root) return;
    root.hidden = state.searching;
    var created = !tabsEl || !panelEl;
    if (created) {
      root.innerHTML = tabsHtml() + '<div class="defs-explore__panel" data-explore-panel></div>';
      tabsEl = root.querySelector('.defs-explore__tabs');
      panelEl = root.querySelector('[data-explore-panel]');
    }
    tabsEl.querySelectorAll('.defs-explore__tab').forEach(function (tab) {
      var active = tab.getAttribute('data-explore-section') === state.section;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    var center = created || (!!prevSection && prevSection !== state.section);
    requestAnimationFrame(function () { positionUnderline(center, true); });
    renderPanel();
  }
  function animatePanel(direction) {
    if (!panelEl || !direction || !panelEl.animate || reducedMotion()) return;
    panelEl.animate([
      { transform: 'translateX(' + (direction * 36) + 'px)', opacity: 0.45 },
      { transform: 'translateX(0)', opacity: 1 }
    ], { duration: 450, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }
  /* Feed below the bars slides, the bars themselves stay solid. */
  function animateBody(direction) {
    var bodyEl = panelEl && panelEl.querySelector('[data-explore-body]');
    if (!bodyEl || !direction || !bodyEl.animate || reducedMotion()) return;
    bodyEl.animate([
      { transform: 'translateX(' + (direction * 28) + 'px)', opacity: 0.45 },
      { transform: 'translateX(0)', opacity: 1 }
    ], { duration: 430, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }
  function optionIndex(attr, key) {
    var btns = panelEl ? panelEl.querySelectorAll('[' + attr + ']') : [];
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].getAttribute(attr) === key) return i;
    }
    return 0;
  }

  /* ---------- Section switching (X style) ---------- */
  function switchSection(key, direction) {
    if (key === state.section) {
      if (sectionEl) sectionEl.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (sectionEl) state.scrollBySection[state.section] = sectionEl.scrollTop;
    var prev = state.section;
    var dir = direction || (sectionIndex(key) > sectionIndex(prev) ? 1 : -1);
    state.section = key;
    render(prev);
    animatePanel(dir);
    if (sectionEl) sectionEl.scrollTop = state.scrollBySection[key] || 0;
    ensureRemoteForFilter();
  }
  function switchSub(key) {
    var prev = currentSub();
    if (prev === key) return;
    var dir = optionIndex('data-explore-sub', key) >
      optionIndex('data-explore-sub', prev) ? 1 : -1;
    state.sub[state.section] = key;
    renderPanel({ keepControls: true, animateSegment: true });
    animateBody(dir);
    ensureRemoteForFilter();
  }
  function switchArea(key) {
    var prev = currentArea();
    if (prev === key) return;
    var dir = optionIndex('data-explore-area', key) >
      optionIndex('data-explore-area', prev) ? 1 : -1;
    state.area[state.section] = key;
    renderPanel({ keepControls: true, animateChips: true });
    animateBody(dir);
    ensureRemoteForFilter();
  }

  /* ---------- Open / follow / hide ---------- */
  function openItem(item, source) {
    if (!item) return;
    try {
      document.dispatchEvent(new CustomEvent('superio:explore-open', {
        detail: { item: item, source: source || 'feed' }
      }));
    } catch (e) { /* noop */ }
    var sx = window.SuperioX || {};
    var handler = (sx.exploreFeed && sx.exploreFeed.onOpen) ||
      (sx.launchpad && sx.launchpad.onOpen) || null;
    if (typeof handler === 'function') { handler(item, source || 'feed'); return; }
    if (item.url) { window.open(item.url, '_blank', 'noopener,noreferrer'); return; }
    if (item.action && ctx.openAction) ctx.openAction(item.action, item);
  }

  function bind() {
    if (!root || root.dataset.exploreBound === '1') return;
    root.dataset.exploreBound = '1';
    root.addEventListener('click', function (e) {
      if (Date.now() < suppressClickUntil) return;
      var tab = e.target.closest('[data-explore-section]');
      if (tab) { switchSection(tab.getAttribute('data-explore-section')); return; }
      var seg = e.target.closest('[data-explore-sub]');
      if (seg) { switchSub(seg.getAttribute('data-explore-sub')); return; }
      var chip = e.target.closest('[data-explore-area]');
      if (chip) { switchArea(chip.getAttribute('data-explore-area')); return; }
      var hide = e.target.closest('[data-explore-hide]');
      if (hide) {
        var hidden = hiddenIds();
        var hideId = hide.getAttribute('data-explore-hide');
        if (hidden.indexOf(hideId) === -1) hidden.push(hideId);
        lsSet(HIDDEN_KEY, JSON.stringify(hidden));
        var card = hide.closest('[data-explore-card]');
        if (card) card.remove();
        return;
      }
      var why = e.target.closest('[data-explore-why]');
      if (why) {
        var whyCard = why.closest('[data-explore-card]');
        var whyText = whyCard && whyCard.querySelector('[data-explore-why-text]');
        if (whyText) whyText.hidden = !whyText.hidden;
        return;
      }
      var follow = e.target.closest('[data-explore-follow]');
      if (follow) {
        var followId = follow.getAttribute('data-explore-follow');
        var following = followingIds();
        var idx = following.indexOf(followId);
        if (idx === -1) following.push(followId); else following.splice(idx, 1);
        lsSet(FOLLOW_KEY, JSON.stringify(following));
        follow.textContent = idx === -1 ? 'Following' : 'Follow';
        return;
      }
      var openBtn = e.target.closest('[data-explore-open]');
      if (openBtn) {
        openItem(state.byId[openBtn.getAttribute('data-explore-open')], 'card-button');
        return;
      }
      var cardEl = e.target.closest('[data-explore-card]');
      if (cardEl) openItem(state.byId[cardEl.getAttribute('data-explore-card')], 'card');
    });
    root.addEventListener('keydown', function (e) {
      var tab = e.target.closest && e.target.closest('[data-explore-section]');
      if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        var next = sectionIndex(state.section) + (e.key === 'ArrowRight' ? 1 : -1);
        if (next >= 0 && next < D.SECTIONS.length) {
          switchSection(D.SECTIONS[next].key, e.key === 'ArrowRight' ? 1 : -1);
          var nextTab = root.querySelector('[data-explore-section="' + D.SECTIONS[next].key + '"]');
          if (nextTab) nextTab.focus();
        }
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var cardEl = e.target.closest && e.target.closest('[data-explore-card]');
      if (!cardEl || e.target.closest('button')) return;
      e.preventDefault();
      openItem(state.byId[cardEl.getAttribute('data-explore-card')], 'keyboard');
    });

    /* Swipe between sections, like X. Chips/segmented keep their scroll. */
    var drag = null;
    root.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('button, a, input, .defs-explore__chips, .defs-explore__segmented, .defs-explore__tabs')) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, active: false };
    });
    root.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id || !panelEl) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.active && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        drag.active = true;
        panelEl.classList.add('is-dragging');
      }
      if (drag.active) {
        drag.dx = dx;
        panelEl.style.transform = 'translateX(' + (dx * 0.55) + 'px)';
        panelEl.style.opacity = String(1 - Math.min(0.3, Math.abs(dx) / 700));
      }
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var wasActive = drag.active, dx = drag.dx;
      drag = null;
      if (!panelEl) return;
      panelEl.classList.remove('is-dragging');
      panelEl.style.transform = '';
      panelEl.style.opacity = '';
      if (!wasActive) return;
      suppressClickUntil = Date.now() + 350;
      if (Math.abs(dx) > 64) {
        var next = sectionIndex(state.section) + (dx < 0 ? 1 : -1);
        if (next >= 0 && next < D.SECTIONS.length) {
          switchSection(D.SECTIONS[next].key, dx < 0 ? 1 : -1);
          return;
        }
      }
      if (panelEl.animate) {
        panelEl.animate([
          { transform: 'translateX(' + (dx * 0.55) + 'px)' },
          { transform: 'translateX(0)' }
        ], { duration: 400, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      }
    }
    root.addEventListener('pointerup', endDrag);
    root.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', function () {
      positionUnderline(false, false);
      positionSegmented(false, false);
    });
  }

  /* ---------- Public surface ---------- */
  function mount(opts) {
    opts = opts || {};
    if (opts.container) root = opts.container;
    if (opts.section) sectionEl = opts.section;
    if (opts.shell) shellEl = opts.shell;
    if (opts.context) ctx = Object.assign({}, ctx, opts.context);
    if (!root) root = document.getElementById('search-explore');
    if (!root) return Promise.resolve([]);
    if (!sectionEl) sectionEl = root.closest('section') || document.getElementById('view-search');
    bind();
    if (!(root.querySelector('[data-explore-panel]') && panelEl && panelEl.querySelector('[data-explore-body]'))) {
      render();
    }
    return load(false);
  }

  window.SuperioExplore = {
    mount: mount,
    refresh: function () {
      state.loadedAt = 0;
      state.ownLoaded = false;
      state.loadedKeys = {};
      state.cursorByKey = {};
      state.hasMoreByKey = {};
      return load(true);
    },
    setFeed: function (data) {
      state.override = data;
      state.loadedAt = 0;
      state.ownLoaded = false;
      state.loadedKeys = {};
      state.cursorByKey = {};
      state.hasMoreByKey = {};
      state.items = [];
      return load(true);
    },
    setSearching: function (searching) {
      state.searching = !!searching;
      if (root) root.hidden = state.searching;
    },
    searchMatch: function (query) {
      return D.searchMatch(state.items, query, hiddenIds());
    },
    openById: function (id, source) { openItem(state.byId[id], source || 'search'); },
    iconHtml: iconHtml,
    switchSection: switchSection,
    getState: function () {
      return {
        section: state.section, sub: currentSub(), area: currentArea(),
        items: state.items, paginated: state.paginated, external: state.external
      };
    }
  };

  try {
    document.dispatchEvent(new CustomEvent('superio:explore-ready'));
  } catch (e) { /* noop */ }

  /* Standalone: if the container already exists and search.js has not
     mounted us yet, mount with no context. search.js mount() later
     only adds context and reuses this state. */
  function autoMount() {
    var el = document.getElementById('search-explore');
    if (el && !root) mount({ container: el });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoMount);
  } else {
    autoMount();
  }
  void shellEl;
})();
