/**
 * code-shell.js — CODE lifecycle integration with CDX.
 * Versión con Diagnóstico Visual Integrado.
 */
(function(global) {
  'use strict';
  
  const VIEW_ID = 'experiments';
  const BODY_CLASS = 'is-code-view';
  
  const state = {
    booted: false,
    mounted: false,
    lastView: null
  };
  
  function getContainer() {
    return document.getElementById('view-experiments');
  }
  
  function setBodyClass(active) {
    if (!document.body) return;
    document.body.classList.toggle(BODY_CLASS, !!active);
  }
  
  // =====================================================================
  // SISTEMA DE DIAGNÓSTICO VISUAL (Previene XSS usando textContent)
  // =====================================================================
  function renderDiagnostic(container, title, message, errorObj) {
    container.innerHTML = ''; // Limpiar contenedor de forma segura
    
    const panel = document.createElement('div');
    panel.style.cssText = 'padding: 20px; margin: 20px; border: 1px solid #ff4444; background: #2a0000; color: #ff4444; font-family: monospace; border-radius: 8px;';
    
    const h2 = document.createElement('h2');
    h2.textContent = title;
    h2.style.marginTop = '0';
    panel.appendChild(h2);
    
    const p = document.createElement('p');
    p.textContent = message;
    panel.appendChild(p);
    
    if (errorObj) {
      const pre = document.createElement('pre');
      pre.style.cssText = 'white-space: pre-wrap; background: #110000; padding: 10px; border-radius: 4px; overflow-x: auto;';
      pre.textContent = errorObj.stack || errorObj.message || String(errorObj);
      panel.appendChild(pre);
    }
    
    container.appendChild(panel);
  }
  
  // =====================================================================
  // LÓGICA DE MONTAJE
  // =====================================================================
  function mountCodeHome() {
    if (state.mounted) return; // Evitar montajes duplicados
    
    const container = getContainer();
    if (!container) {
      if (global.console) console.warn('[code-shell] #view-experiments container missing.');
      return;
    }
    
    const home = global.SuperioX && global.SuperioX.codeHome;
    
    // ESCENARIO A: El archivo no cargó o no se registró
    if (!home || typeof home.mount !== 'function') {
      if (global.console) console.warn('[code-shell] codeHome.mount not available.');
      renderDiagnostic(
        container,
        'CRITICAL ERROR — CODE HOME NOT LOADED',
        'El módulo SuperioX.codeHome no está disponible. Posibles causas: El archivo code-home.js no existe, la ruta en index.html es incorrecta (Error 404), o tiene un error de sintaxis. Revisa la pestaña "Network" (Red) en la consola (F12).'
      );
      return;
    }
    
    // ESCENARIO C: Intento de montaje exitoso
    try {
      home.mount(container);
      state.mounted = true;
      if (global.console) console.log('[code-shell] CODE Home mounted successfully.');
    } catch (err) {
      // ESCENARIO B: Error durante el montaje (ej. IndexedDB bloqueado)
      if (global.console) console.error('[code-shell] mount failed', err);
      renderDiagnostic(
        container,
        'CODE HOME MOUNT ERROR',
        'El módulo se cargó pero falló al inicializar la interfaz. Si estás abriendo el archivo directamente (file:///), el navegador puede estar bloqueando IndexedDB. Usa un servidor local (Live Server).',
        err
      );
    }
  }
  
  function unmountCodeHome() {
    const home = global.SuperioX && global.SuperioX.codeHome;
    if (!home || typeof home.unmount !== 'function') return;
    if (!state.mounted) return;
    try { home.unmount(); } catch (err) {
      if (global.console) console.warn('[code-shell] unmount failed', err);
    }
    state.mounted = false;
  }
  
  function onViewChange(ev) {
    const detail = ev && ev.detail;
    if (!detail) return;
    const next = detail.view;
    
    if (next === VIEW_ID) {
      setBodyClass(true);
      mountCodeHome();
    } else {
      setBodyClass(false);
      const ws = global.SuperioX && global.SuperioX.workspace;
      if (ws && typeof ws.close === 'function') ws.close({ force: true });
    }
    
    state.lastView = next;
  }
  
  function boot() {
    if (state.booted) return;
    state.booted = true;
    
    // 1. Escuchar eventos de navegación
    document.addEventListener('superio:view-change', onViewChange);
    
    // 2. Revisión inicial (Fallback para recargas estando en CODE)
    function initialCheck() {
      let current = null;
      
      // Plan A: Preguntar a navigation.js
      try {
        if (global.SuperioNav && typeof global.SuperioNav.getView === 'function') {
          current = global.SuperioNav.getView();
        }
      } catch (_e) { /* noop */ }
      
      // Plan B: Leer el botón activo del DOM
      if (!current) {
        const activeBtn = document.querySelector('.bottom-nav-item.active');
        if (activeBtn) current = activeBtn.getAttribute('data-view');
      }
      
      if (current === VIEW_ID) {
        setBodyClass(true);
        mountCodeHome();
      } else {
        setBodyClass(false);
      }
    }
    
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => setTimeout(initialCheck, 50), { once: true });
    } else {
      setTimeout(initialCheck, 50);
    }
  }
  
  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeShell = { boot };
  
  boot();
})(typeof window !== 'undefined' ? window : globalThis);