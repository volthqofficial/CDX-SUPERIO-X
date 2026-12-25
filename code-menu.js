/**
 * code-menu.js — reusable context menu for CODE.
 *
 * Creates a single menu element appended to <body>, positioned near an
 * anchor, clamped to the viewport, and dismissed on outside click,
 * Escape, scroll, resize, or blur. Actions are wired via a callback.
 */
(function (global) {
  'use strict';

  let menuEl = null;
  let activeCleanup = null;

  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div');
    menuEl.className = 'code-menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.hidden = true;
    document.body.appendChild(menuEl);
    return menuEl;
  }

  function positionMenu(menu, anchorRect) {
    menu.style.left = '0px';
    menu.style.top = '0px';
    // Reset max widths for measurement
    menu.style.maxWidth = '';

    const rect = menu.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;

    let left = anchorRect.right - rect.width;
    if (left < pad) left = anchorRect.left;
    if (left + rect.width > vw - pad) left = vw - rect.width - pad;
    if (left < pad) left = pad;

    let top = anchorRect.bottom + 6;
    if (top + rect.height > vh - pad) {
      top = anchorRect.top - rect.height - 6;
    }
    if (top < pad) top = pad;
    if (top + rect.height > vh - pad) {
      menu.style.maxHeight = (vh - 2 * pad) + 'px';
      menu.style.overflowY = 'auto';
      top = pad;
    }

    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
  }

  function closeMenu() {
    if (activeCleanup) {
      try { activeCleanup(); } catch (_e) { /* noop */ }
      activeCleanup = null;
    }
    if (menuEl) {
      const node = menuEl;
      node.classList.remove('code-menu--open', 'is-in');
      node.classList.add('is-leaving');
      const hide = () => {
        node.hidden = true;
        node.innerHTML = '';
        node.classList.remove('is-leaving', 'cdx-pop');
      };
      if (window.SuperioMotion && typeof window.SuperioMotion.popLeave === 'function' && window.SuperioMotion.enabled()) {
        window.SuperioMotion.popLeave(node, hide);
      } else {
        hide();
      }
    }
  }

  /**
   * Open the context menu.
   * @param {Object} options
   * @param {HTMLElement} options.anchor  element to position near
   * @param {Array<{id:string,label:string,danger?:boolean,disabled?:boolean}>} options.items
   * @param {(id:string)=>void} options.onSelect
   */
  function openMenu(options) {
    options = options || {};
    if (!options.anchor || !Array.isArray(options.items)) return closeMenu();

    closeMenu();
    const menu = ensureMenu();
    menu.innerHTML = '';

    const frag = document.createDocumentFragment();
    for (const item of options.items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-menu__item' + (item.danger ? ' code-menu__item--danger' : '');
      btn.setAttribute('role', 'menuitem');
      btn.textContent = item.label;
      if (item.disabled) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
      } else {
        btn.addEventListener('click', () => {
          closeMenu();
          try { options.onSelect && options.onSelect(item.id); } catch (err) {
            if (global.console) console.error('[code-menu] onSelect failed', err);
          }
        });
      }
      frag.appendChild(btn);
    }
    menu.appendChild(frag);

    menu.hidden = false;
    menu.classList.remove('is-leaving', 'code-menu--open', 'is-in');
    menu.classList.add('cdx-pop');
    positionMenu(menu, options.anchor.getBoundingClientRect());
    if (window.SuperioMotion && typeof window.SuperioMotion.popEnter === 'function') {
      window.SuperioMotion.popEnter(menu);
    } else {
      menu.classList.add('code-menu--open', 'is-in');
    }

    const first = menu.querySelector('.code-menu__item:not([disabled])');
    if (first) first.focus({ preventScroll: true });

    const onDocClick = (e) => {
      if (!menu.contains(e.target)) closeMenu();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
      if (e.key === 'Tab') { closeMenu(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = Array.from(menu.querySelectorAll('.code-menu__item:not([disabled])'));
        if (!items.length) return;
        const idx = items.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown'
          ? (idx + 1) % items.length
          : (idx - 1 + items.length) % items.length;
        items[next].focus({ preventScroll: true });
      }
    };
    const onScrollOrResize = () => closeMenu();
    const onWindowBlur = () => closeMenu();

    setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('blur', onWindowBlur);

    activeCleanup = () => {
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('blur', onWindowBlur);
    };
  }

  const API = { open: openMenu, close: closeMenu };

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.CodeMenu = API;
})(typeof window !== 'undefined' ? window : globalThis);