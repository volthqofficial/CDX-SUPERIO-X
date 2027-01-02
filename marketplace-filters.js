/* marketplace-filters.js — category selector, ranking selector, filtering.
   State lives in the controller; this module only renders controls and
   reports changes, so category and ranking never drift out of sync. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.filters) return;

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
      .replace(/\bApi\b/g, 'APIs');
  }

  /* Premium lightweight popover. Keyboard: arrows, Home/End, Enter, Esc. */
  function createCategorySelector(opts) {
    var categories = opts.categories;
    var value = opts.value;
    var open = false;

    var wrap = el('div', 'mp-category');
    var button = el('button', 'mp-category-button');
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    var label = el('span', 'mp-category-label');
    var chevron = el('span', 'mp-category-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    chevron.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.2 8 10l4-3.8"/></svg>';
    button.appendChild(label);
    button.appendChild(chevron);

    var menu = el('div', 'mp-category-menu');
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'Marketplace category');
    menu.hidden = true;

    var options = categories.map(function (cat) {
      var opt = el('button', 'mp-category-option');
      opt.type = 'button';
      opt.setAttribute('role', 'option');
      opt.dataset.categoryId = cat.id;
      opt.appendChild(el('span', null, prettyLabel(cat.label)));
      opt.appendChild(el('span', 'mp-category-check', '✓'));
      opt.addEventListener('click', function () { select(cat.id, true); });
      menu.appendChild(opt);
      return opt;
    });

    function sync() {
      var current = categories.filter(function (c) { return c.id === value; })[0];
      label.textContent = prettyLabel(current ? current.label : value);
      button.setAttribute('aria-label', 'Category: ' + label.textContent + '. Change category');
      options.forEach(function (opt) {
        var selected = opt.dataset.categoryId === value;
        opt.classList.toggle('is-selected', selected);
        opt.setAttribute('aria-selected', selected ? 'true' : 'false');
      });
    }

    function setOpen(next, focusSelected) {
      open = next;
      wrap.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        menu.hidden = false;
        menu.classList.remove('is-leaving');
        menu.classList.add('cdx-pop');
        if (global.SuperioMotion && typeof global.SuperioMotion.popEnter === 'function') {
          global.SuperioMotion.popEnter(menu);
        } else {
          menu.classList.add('is-in');
        }
      } else if (!menu.hidden) {
        var hide = function () { menu.hidden = true; menu.classList.remove('is-in', 'is-leaving'); };
        if (global.SuperioMotion && typeof global.SuperioMotion.popLeave === 'function') {
          global.SuperioMotion.popLeave(menu, hide);
        } else {
          hide();
        }
      }
      if (open && focusSelected) {
        var target = options.filter(function (o) { return o.dataset.categoryId === value; })[0] || options[0];
        if (target) target.focus();
      }
    }

    function select(id, notify) {
      var changed = id !== value;
      value = id;
      sync();
      setOpen(false);
      button.focus();
      if (notify && changed && opts.onChange) opts.onChange(id);
    }

    button.addEventListener('click', function () { setOpen(!open, false); });

    menu.addEventListener('keydown', function (event) {
      var index = options.indexOf(document.activeElement);
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); button.focus(); }
      else if (event.key === 'ArrowDown') { event.preventDefault(); (options[index + 1] || options[0]).focus(); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); (options[index - 1] || options[options.length - 1]).focus(); }
      else if (event.key === 'Home') { event.preventDefault(); options[0].focus(); }
      else if (event.key === 'End') { event.preventDefault(); options[options.length - 1].focus(); }
    });
    button.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true, true); }
      if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); }
    });

    /* One document listener per selector instance, closes on outside tap. */
    document.addEventListener('pointerdown', function (event) {
      if (open && !wrap.contains(event.target)) setOpen(false);
    });

    wrap.appendChild(button);
    wrap.appendChild(menu);
    sync();

    return {
      element: wrap,
      setValue: function (id) { value = id; sync(); },
      getValue: function () { return value; }
    };
  }

  /* TOP 10 category chips. */
  function createRankingSelector(opts) {
    var value = opts.value;
    var wrap = el('div', 'mp-ranking-selector');
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Ranking category');

    var chips = opts.categories.map(function (cat) {
      var chip = el('button', 'mp-chip', prettyLabel(cat.label));
      chip.type = 'button';
      chip.dataset.categoryId = cat.id;
      chip.addEventListener('click', function () {
        if (value === cat.id) return;
        value = cat.id;
        sync();
        if (opts.onChange) opts.onChange(cat.id);
      });
      wrap.appendChild(chip);
      return chip;
    });

    function sync() {
      chips.forEach(function (chip) {
        var selected = chip.dataset.categoryId === value;
        chip.classList.toggle('is-selected', selected);
        chip.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    }
    sync();

    return {
      element: wrap,
      setValue: function (id) { value = id; sync(); },
      getValue: function () { return value; }
    };
  }

  function matchesRow(product, match) {
    if (!match) return true;
    if (match.categories && !match.categories.some(function (c) { return product.categories.indexOf(c) !== -1; })) return false;
    if (match.tags && !match.tags.some(function (t) { return (product.tags || []).indexOf(t) !== -1; })) return false;
    if (match.pricingIncludes && !match.pricingIncludes.some(function (p) {
      return (product.pricingModel || '').indexOf(p) !== -1;
    })) return false;
    if (match.staffPick && !product.staffPick) return false;
    if (match.independent) {
      var provider = NS.data && NS.data.providerById(product.providerId);
      if (!provider || (provider.kind !== 'creator' && provider.kind !== 'organization')) return false;
    }
    if (match.previewSlice === 'trending') return true;
    if (match.previewSlice === 'new') return true;
    if (match.previewSlice === 'used') return true;
    return true;
  }

  /* Category + provider filter applied on top of a row query. */
  function filterProducts(products, state) {
    return products.filter(function (product) {
      if (state.categoryId && product.categories.indexOf(state.categoryId) === -1) return false;
      if (state.providerId && product.providerId !== state.providerId) return false;
      return true;
    });
  }

  NS.filters = {
    createCategorySelector: createCategorySelector,
    createRankingSelector: createRankingSelector,
    matchesRow: matchesRow,
    filterProducts: filterProducts
  };
})(typeof window !== 'undefined' ? window : globalThis);
