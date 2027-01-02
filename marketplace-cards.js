/* marketplace-cards.js — product + provider cards.
   Cards adapt to the data they are given: a field that does not exist
   is not rendered. No ratings, usage or prices are ever invented. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.cards) return;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function artwork(product, provider) {
    var art = el('div', 'mp-art');
    art.setAttribute('aria-hidden', 'true');
    if (provider) art.style.setProperty('--mp-hue', String(provider.hue || 220));
    art.appendChild(el('span', 'mp-art-mark', provider ? provider.initials : 'CDX'));
    art.appendChild(el('span', 'mp-art-kind', product.kind || ''));
    if (product.listingType) {
      var type = NS.data && NS.data.listingTypeById ? NS.data.listingTypeById(product.listingType) : null;
      art.appendChild(el('span', 'mp-art-offer', type ? type.label : product.listingType));
    }
    if (product.sample) art.appendChild(el('span', 'mp-art-sample', 'SAMPLE'));
    return art;
  }

  /* opts: { onOpen(product), onAdd(product) } */
  function createProductCard(product, provider, opts) {
    opts = opts || {};
    var card = el('article', 'mp-card' + (opts.layout === 'compact' ? ' mp-card-compact' : ''));
    card.setAttribute('role', 'listitem');
    card.dataset.productId = product.id;
    if (product.listingType) card.dataset.listingType = product.listingType;

    var main = el('button', 'mp-card-main');
    main.type = 'button';
    main.setAttribute('aria-label', product.name + (provider ? ' by ' + provider.name : '') + '. View details');
    main.appendChild(artwork(product, provider));

    var body = el('div', 'mp-card-body');
    body.appendChild(el('h3', 'mp-card-name', product.name));
    if (provider) body.appendChild(el('p', 'mp-card-provider', provider.name));
    if (product.description) body.appendChild(el('p', 'mp-card-desc', product.description));

    /* Category-specific technical line: max 2 indicators, never a spec sheet. */
    if (product.meta && product.meta.length) {
      var meta = el('p', 'mp-card-meta');
      product.meta.slice(0, 2).forEach(function (item, i) {
        if (i) meta.appendChild(el('span', 'mp-card-meta-dot', '·'));
        meta.appendChild(el('span', null, item));
      });
      body.appendChild(meta);
    }
    main.appendChild(body);
    main.addEventListener('click', function () { if (opts.onOpen) opts.onOpen(product); });
    card.appendChild(main);

    var foot = el('div', 'mp-card-foot');
    var pricing = el('div', 'mp-card-pricing');
    if (product.priceLabel) pricing.appendChild(el('span', 'mp-card-price', product.priceLabel));
    else if (product.pricingModel) pricing.appendChild(el('span', 'mp-card-price', product.pricingModel));
    if (product.availability) pricing.appendChild(el('span', 'mp-card-availability', product.availability));
    foot.appendChild(pricing);

    if (opts.onAdd) {
      var add = el('button', 'mp-card-add', '+');
      add.type = 'button';
      add.setAttribute('aria-label', 'Add ' + product.name + ' to cart');
      add.addEventListener('click', function () { opts.onAdd(product, add); });
      foot.appendChild(add);
    }
    card.appendChild(foot);
    return card;
  }

  /* opts: { selected, onSelect(provider) } */
  function createProviderButton(provider, opts) {
    opts = opts || {};
    var btn = el('button', 'mp-provider' + (opts.selected ? ' is-selected' : ''));
    btn.type = 'button';
    btn.dataset.providerId = provider.id;
    btn.setAttribute('aria-pressed', opts.selected ? 'true' : 'false');
    btn.setAttribute('aria-label', provider.name + ' provider profile');

    var mark = el('span', 'mp-provider-mark', provider.initials);
    mark.setAttribute('aria-hidden', 'true');
    mark.style.setProperty('--mp-hue', String(provider.hue || 220));
    btn.appendChild(mark);
    btn.appendChild(el('span', 'mp-provider-name', provider.name));
    btn.addEventListener('click', function () { if (opts.onSelect) opts.onSelect(provider); });
    return btn;
  }

  NS.cards = {
    createProductCard: createProductCard,
    createProviderButton: createProviderButton,
    artwork: artwork,
    el: el
  };
})(typeof window !== 'undefined' ? window : globalThis);
