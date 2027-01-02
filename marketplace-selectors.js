/* marketplace-selectors.js — independent AI and APPS selectors.
   ALL / NONE / CUSTOM, persisted under a Marketplace-only key.
   Settings storage keys are never read or written here. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.selectors) return;

  var STORAGE_KEY = 'cdx-marketplace:selectors-v1';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function defaultSide(categories) {
    return {
      mode: 'all',
      custom: categories.map(function (c) { return c.id; })
    };
  }

  function defaults(data) {
    return {
      ai: defaultSide(data.aiCategories),
      apps: defaultSide(data.appsCategories)
    };
  }

  function sanitizeSide(raw, categories) {
    var ids = categories.map(function (c) { return c.id; });
    var mode = raw && (raw.mode === 'all' || raw.mode === 'none' || raw.mode === 'custom') ? raw.mode : 'all';
    var custom = Array.isArray(raw && raw.custom) ? raw.custom.filter(function (id) { return ids.indexOf(id) !== -1; }) : ids.slice();
    return { mode: mode, custom: custom };
  }

  function load(data) {
    var base = defaults(data);
    try {
      var parsed = JSON.parse(global.localStorage.getItem(STORAGE_KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return base;
      return {
        ai: sanitizeSide(parsed.ai, data.aiCategories),
        apps: sanitizeSide(parsed.apps, data.appsCategories)
      };
    } catch (_e) {
      return base;
    }
  }

  function save(state) {
    try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_e) {}
  }

  function selectedIds(side, categories) {
    if (!side || side.mode === 'none') return [];
    if (side.mode === 'all') return categories.map(function (c) { return c.id; });
    return (side.custom || []).slice();
  }

  function expandIds(ids, data) {
    var out = {};
    ids.forEach(function (id) {
      out[id] = true;
      if (id === 'ai-models') out['frontier-models'] = true;
      if (id === 'tools') { out['developer-tools'] = true; out.automation = true; }
      if (id === 'digital-products') out.datasets = true;
      if (id === 'ai-apis') out.apis = true;
      if (id === 'apis') out['ai-apis'] = true;
    });
    return out;
  }

  function activeCategoryMap(state, data) {
    var ai = selectedIds(state.ai, data.aiCategories);
    var apps = selectedIds(state.apps, data.appsCategories);
    return {
      ai: ai,
      apps: apps,
      empty: ai.length === 0 && apps.length === 0,
      map: expandIds(ai.concat(apps), data)
    };
  }

  function productVisible(product, state, data) {
    var active = activeCategoryMap(state, data);
    if (active.empty) return false;
    return (product.categories || []).some(function (id) { return active.map[id] || active.map[data.aliasCategory(id)]; });
  }

  function filterProducts(products, state, data) {
    var seen = {};
    var out = [];
    products.forEach(function (product) {
      if (seen[product.id]) return;
      if (!productVisible(product, state, data)) return;
      seen[product.id] = true;
      out.push(product);
    });
    return out;
  }

  function createSide(opts) {
    var wrap = el('div', 'mp-selector');
    wrap.dataset.selector = opts.id;
    var head = el('div', 'mp-selector-head');
    head.appendChild(el('p', 'mp-selector-kicker', opts.title));
    var modes = el('div', 'mp-selector-modes');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', opts.title + ' selection mode');
    var buttons = ['all', 'none', 'custom'].map(function (mode) {
      var btn = el('button', 'mp-selector-mode', mode.toUpperCase());
      btn.type = 'button';
      btn.dataset.mode = mode;
      btn.addEventListener('click', function () { opts.onMode(mode); });
      modes.appendChild(btn);
      return btn;
    });
    head.appendChild(modes);
    wrap.appendChild(head);

    var chips = el('div', 'mp-selector-chips');
    chips.hidden = true;
    var chipButtons = opts.categories.map(function (cat) {
      var chip = el('button', 'mp-chip', cat.label.replace(/^AI /, ''));
      chip.type = 'button';
      chip.dataset.categoryId = cat.id;
      chip.addEventListener('click', function () { opts.onToggle(cat.id); });
      chips.appendChild(chip);
      return chip;
    });
    wrap.appendChild(chips);

    function render(side) {
      buttons.forEach(function (btn) {
        var on = btn.dataset.mode === side.mode;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      chips.hidden = side.mode !== 'custom';
      chipButtons.forEach(function (chip) {
        var on = side.mode === 'all' || (side.custom || []).indexOf(chip.dataset.categoryId) !== -1;
        if (side.mode === 'none') on = false;
        chip.classList.toggle('is-selected', on && side.mode === 'custom');
        chip.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    return { element: wrap, render: render };
  }

  function createDualSelectors(opts) {
    var data = opts.data;
    var state = load(data);
    var wrap = el('div', 'mp-selectors');
    wrap.setAttribute('aria-label', 'AI and APPS discovery selectors');

    function emit() {
      save(state);
      aiUi.render(state.ai);
      appsUi.render(state.apps);
      if (opts.onChange) opts.onChange(clone(state));
    }

    var aiUi = createSide({
      id: 'ai',
      title: 'AI',
      categories: data.aiCategories,
      onMode: function (mode) {
        state.ai.mode = mode;
        if (mode === 'all') state.ai.custom = data.aiCategories.map(function (c) { return c.id; });
        if (mode === 'none') state.ai.custom = [];
        if (mode === 'custom' && !state.ai.custom.length) state.ai.custom = data.aiCategories.map(function (c) { return c.id; });
        emit();
      },
      onToggle: function (id) {
        state.ai.mode = 'custom';
        var i = state.ai.custom.indexOf(id);
        if (i === -1) state.ai.custom.push(id);
        else state.ai.custom.splice(i, 1);
        emit();
      }
    });
    var appsUi = createSide({
      id: 'apps',
      title: 'APPS',
      categories: data.appsCategories,
      onMode: function (mode) {
        state.apps.mode = mode;
        if (mode === 'all') state.apps.custom = data.appsCategories.map(function (c) { return c.id; });
        if (mode === 'none') state.apps.custom = [];
        if (mode === 'custom' && !state.apps.custom.length) state.apps.custom = data.appsCategories.map(function (c) { return c.id; });
        emit();
      },
      onToggle: function (id) {
        state.apps.mode = 'custom';
        var i = state.apps.custom.indexOf(id);
        if (i === -1) state.apps.custom.push(id);
        else state.apps.custom.splice(i, 1);
        emit();
      }
    });

    wrap.appendChild(aiUi.element);
    wrap.appendChild(appsUi.element);
    aiUi.render(state.ai);
    appsUi.render(state.apps);

    return {
      element: wrap,
      getState: function () { return clone(state); },
      setState: function (next) {
        state = {
          ai: sanitizeSide(next.ai, data.aiCategories),
          apps: sanitizeSide(next.apps, data.appsCategories)
        };
        emit();
      },
      reload: function () {
        state = load(data);
        aiUi.render(state.ai);
        appsUi.render(state.apps);
        return clone(state);
      }
    };
  }

  NS.selectors = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    defaults: defaults,
    selectedIds: selectedIds,
    activeCategoryMap: activeCategoryMap,
    productVisible: productVisible,
    filterProducts: filterProducts,
    createDualSelectors: createDualSelectors
  };
})(typeof window !== 'undefined' ? window : globalThis);
