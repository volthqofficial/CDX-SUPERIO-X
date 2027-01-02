/* marketplace-cart.js — unified cart, frontend stage only.
   Persists with the existing CDX convention (superio-x-benchmark:*).
   No payment is taken and no purchase is ever claimed. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.cart) return;

  var STORAGE_KEY = 'superio-x-benchmark:marketplace-cart';
  var listeners = [];
  var state = load();

  function load() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && Array.isArray(parsed.items)) {
        return {
          items: parsed.items.filter(function (i) { return i && i.id && i.qty > 0; }),
          tipPercent: typeof parsed.tipPercent === 'number' ? parsed.tipPercent : 0
        };
      }
    } catch (_e) { /* storage unavailable: cart still works in memory */ }
    return { items: [], tipPercent: 0 };
  }

  function save() {
    try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_e) {}
    listeners.forEach(function (fn) { try { fn(api); } catch (_e) {} });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  var api = {
    items: function () { return state.items.slice(); },
    count: function () {
      return state.items.reduce(function (sum, i) { return sum + i.qty; }, 0);
    },
    add: function (productId) {
      var found = state.items.filter(function (i) { return i.id === productId; })[0];
      if (found) found.qty += 1;
      else state.items.push({ id: productId, qty: 1 });
      save();
    },
    remove: function (productId) {
      state.items = state.items.filter(function (i) { return i.id !== productId; });
      save();
    },
    setQty: function (productId, qty) {
      if (qty <= 0) { api.remove(productId); return; }
      var found = state.items.filter(function (i) { return i.id === productId; })[0];
      if (found) { found.qty = qty; save(); }
    },
    setTipPercent: function (percent) {
      state.tipPercent = Math.max(0, Math.min(100, Number(percent) || 0));
      save();
    },
    tipPercent: function () { return state.tipPercent; },
    /* Null when any price is unknown: never show a fake subtotal. */
    subtotal: function (data) {
      var total = 0;
      for (var i = 0; i < state.items.length; i++) {
        var product = data.productById(state.items[i].id);
        if (!product || typeof product.price !== 'number') return null;
        total += product.price * state.items[i].qty;
      }
      return total;
    },
    onChange: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
    }
  };

  /* Drawer UI. opts: { data, onOpenProduct(product) } */
  function createCartDrawer(opts) {
    var data = opts.data;
    var lastFocus = null;

    var backdrop = el('div', 'mp-backdrop');
    backdrop.hidden = true;
    var drawer = el('aside', 'mp-drawer');
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', 'Shopping cart');
    backdrop.appendChild(drawer);

    function close() {
      function done() {
        if (lastFocus && lastFocus.focus) lastFocus.focus();
      }
      if (global.SuperioMotion && typeof global.SuperioMotion.sheetLeave === 'function') {
        global.SuperioMotion.sheetLeave(backdrop, done);
      } else {
        backdrop.hidden = true;
        backdrop.classList.remove('is-in', 'is-leaving');
        done();
      }
    }
    function open() {
      lastFocus = document.activeElement;
      render();
      if (global.SuperioMotion && typeof global.SuperioMotion.sheetEnter === 'function') {
        global.SuperioMotion.sheetEnter(backdrop);
      } else {
        backdrop.hidden = false;
        backdrop.classList.add('is-in');
      }
      var closeBtn = drawer.querySelector('.mp-sheet-close');
      if (closeBtn) closeBtn.focus();
    }

    backdrop.addEventListener('pointerdown', function (event) {
      if (event.target === backdrop) close();
    });
    backdrop.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') close();
    });

    function render() {
      drawer.textContent = '';

      var head = el('div', 'mp-sheet-head');
      head.appendChild(el('h2', 'mp-sheet-title', 'Cart'));
      var closeBtn = el('button', 'mp-sheet-close', '×');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Close cart');
      closeBtn.addEventListener('click', close);
      head.appendChild(closeBtn);
      drawer.appendChild(head);

      if (!state.items.length) {
        var empty = el('div', 'mp-cart-empty');
        empty.appendChild(el('p', 'mp-cart-empty-title', 'Your cart is empty'));
        empty.appendChild(el('p', 'mp-cart-empty-sub', 'Models, APIs, software and credits will live here, across every provider.'));
        drawer.appendChild(empty);
        return;
      }

      var list = el('div', 'mp-cart-list');
      state.items.forEach(function (item) {
        var product = data.productById(item.id);
        if (!product) return;
        var provider = data.providerById(product.providerId);

        var row = el('div', 'mp-cart-row');
        var info = el('button', 'mp-cart-info');
        info.type = 'button';
        info.appendChild(el('span', 'mp-cart-name', product.name));
        var type = product.listingType && data.listingTypeById ? data.listingTypeById(product.listingType) : null;
        info.appendChild(el('span', 'mp-cart-sub',
          [provider ? provider.name : null, type ? type.label : null, product.pricingModel].filter(Boolean).join(' · ')));
        info.addEventListener('click', function () {
          close();
          if (opts.onOpenProduct) opts.onOpenProduct(product);
        });
        row.appendChild(info);

        var qty = el('div', 'mp-qty');
        var minus = el('button', 'mp-qty-btn', '−');
        minus.type = 'button';
        minus.setAttribute('aria-label', 'Decrease quantity of ' + product.name);
        minus.addEventListener('click', function () { api.setQty(item.id, item.qty - 1); });
        var amount = el('span', 'mp-qty-value', String(item.qty));
        amount.setAttribute('aria-label', 'Quantity ' + item.qty);
        var plus = el('button', 'mp-qty-btn', '+');
        plus.type = 'button';
        plus.setAttribute('aria-label', 'Increase quantity of ' + product.name);
        plus.addEventListener('click', function () { api.setQty(item.id, item.qty + 1); });
        qty.appendChild(minus); qty.appendChild(amount); qty.appendChild(plus);
        row.appendChild(qty);

        var remove = el('button', 'mp-cart-remove', 'Remove');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove ' + product.name + ' from cart');
        remove.addEventListener('click', function () { api.remove(item.id); });
        row.appendChild(remove);

        list.appendChild(row);
      });
      drawer.appendChild(list);

      /* Optional, transparent tip. Amount only exists with a real subtotal. */
      var tip = el('div', 'mp-tip');
      tip.appendChild(el('p', 'mp-tip-label', 'Tip creators (optional)'));
      var tipRow = el('div', 'mp-tip-row');
      [0, 5, 10, 15].forEach(function (percent) {
        var btn = el('button', 'mp-chip' + (state.tipPercent === percent ? ' is-selected' : ''),
          percent === 0 ? 'No tip' : percent + '%');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', state.tipPercent === percent ? 'true' : 'false');
        btn.addEventListener('click', function () { api.setTipPercent(percent); });
        tipRow.appendChild(btn);
      });
      tip.appendChild(tipRow);
      drawer.appendChild(tip);

      var foot = el('div', 'mp-cart-foot');
      var subtotal = api.subtotal(data);
      var line = el('div', 'mp-cart-line');
      line.appendChild(el('span', null, 'Subtotal'));
      line.appendChild(el('span', 'mp-cart-subtotal',
        subtotal == null ? 'Calculated at checkout' : '$' + subtotal.toFixed(2)));
      foot.appendChild(line);
      foot.appendChild(el('p', 'mp-cart-note',
        'Preview cart. Pricing, access and provisioning are confirmed at launch. Nothing is charged.'));
      var checkout = el('button', 'mp-primary-button', 'CHECKOUT COMING SOON');
      checkout.type = 'button';
      checkout.disabled = true;
      foot.appendChild(checkout);
      drawer.appendChild(foot);
    }

    api.onChange(function () { if (!backdrop.hidden) render(); });
    return { element: backdrop, open: open, close: close, render: render };
  }

  NS.cart = api;
  NS.cart.createCartDrawer = createCartDrawer;
})(typeof window !== 'undefined' ? window : globalThis);
