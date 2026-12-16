/**
 * code/workspace/topbar.js — back, project, save state, and workspace actions.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let root = null;
  let handlers = {};

  function button(icon, label, action) {
    const btn = util.el('button', 'ws-icon-btn');
    btn.type = 'button';
    btn.innerHTML = util.icon(icon);
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.addEventListener('click', function () { if (handlers[action]) handlers[action](); });
    return btn;
  }

  function mount(container, api) {
    handlers = api || {};
    root = util.el('header', 'ws-top');
    const left = util.el('div', 'ws-top__side');
    const back = util.el('button', 'ws-back');
    back.type = 'button';
    back.innerHTML = util.icon('back') + '<span>Code</span>';
    back.addEventListener('click', function () { handlers.back && handlers.back(); });
    const ident = util.el('div', 'ws-top__ident');
    ident.appendChild(util.el('span', 'ws-top__mark', 'C'));
    const names = util.el('div', 'ws-top__names');
    names.appendChild(util.el('strong', 'ws-top__name', 'Project'));
    names.appendChild(util.el('span', 'ws-top__save', 'Saved'));
    ident.appendChild(names);
    left.appendChild(back);
    left.appendChild(ident);

    const right = util.el('div', 'ws-top__side ws-top__side--end');
    right.appendChild(button('search', 'Search in project', 'search'));
    right.appendChild(button('command', 'Command palette', 'palette'));
    right.appendChild(button('git', 'Source control', 'git'));
    right.appendChild(button('sidebar', 'Toggle files', 'explorer'));
    right.appendChild(button('panel', 'Toggle panel', 'panel'));
    right.appendChild(button('settings', 'Editor settings', 'settings'));

    root.appendChild(left);
    root.appendChild(right);
    container.appendChild(root);
  }

  function update(state) {
    if (!root) return;
    const name = root.querySelector('.ws-top__name');
    const save = root.querySelector('.ws-top__save');
    const mark = root.querySelector('.ws-top__mark');
    const project = state.project;
    if (name) name.textContent = project ? project.name : 'Project';
    if (mark) mark.textContent = project && project.name ? project.name.trim().charAt(0).toUpperCase() : 'C';
    if (save) {
      const n = global.SuperioX.wsStore.dirtyCount();
      save.textContent = n ? (n === 1 ? 'Unsaved' : n + ' unsaved') : 'Saved';
      save.classList.toggle('is-dirty', n > 0);
    }
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsTopbar = { mount: mount, update: update };
})(typeof window !== 'undefined' ? window : globalThis);
