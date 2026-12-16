/**
 * code/workspace/hybrid-layout.js — draggable split between the editor and agents.
 */
(function (global) {
  'use strict';

  function mount(stage) {
    const handle = stage.querySelector('[data-handle="hybrid"]');
    if (!handle) return;
    let startY = 0;
    let startRatio = 0.58;
    function ratioFrom(event) {
      const bounds = stage.getBoundingClientRect();
      const y = event.clientY || (event.touches && event.touches[0].clientY) || 0;
      const next = (y - bounds.top) / Math.max(bounds.height, 1);
      return Math.max(0.18, Math.min(0.82, next));
    }
    function move(event) {
      const ratio = ratioFrom(event);
      apply(ratio);
    }
    function end() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      const project = global.SuperioX.wsStore.get().project;
      if (project) global.SuperioX.wsLayout.saveLayout(project.id, global.SuperioX.wsStore.get());
      global.SuperioX.wsEditor.layout();
    }
    handle.addEventListener('pointerdown', function (event) {
      if (global.SuperioX.wsStore.get().mode !== 'hybrid') return;
      if (event.target.closest && event.target.closest('[data-hybrid]')) return;
      startY = event.clientY;
      startRatio = global.SuperioX.wsStore.get().hybridRatio || 0.58;
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      event.preventDefault();
    });
    handle.addEventListener('dblclick', function () { apply(0.58); });
    const buttons = handle.querySelectorAll('[data-hybrid]');
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        const action = btn.getAttribute('data-hybrid');
        if (action === 'editor') apply(0.82);
        else if (action === 'agents') apply(0.22);
        else apply(0.58);
      });
    });
    function apply(ratio) {
      global.SuperioX.wsStore.patch({ hybridRatio: ratio });
      stage.style.setProperty('--ws-hybrid', String(ratio));
    }
    stage._wsApplyHybrid = apply;
  }

  function sync(stage, state) {
    if (!stage) return;
    const ratio = state.hybridRatio || 0.58;
    stage.style.setProperty('--ws-hybrid', String(ratio));
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsHybrid = { mount: mount, sync: sync };
})(typeof window !== 'undefined' ? window : globalThis);
