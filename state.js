/* state.js — estado global de la vista activa */
(function(global) {
  'use strict';
  
  var VIEWS = ['overview', 'experiments', 'search', 'marketplace', 'you'];
  var STORAGE_KEY = 'superio-x-benchmark:view';
  
  function readStored() {
    try {
      var v = global.localStorage.getItem(STORAGE_KEY);
      return VIEWS.indexOf(v) !== -1 ? v : 'overview';
    } catch (_e) { return 'overview'; }
  }
  
  var S = {
    VIEWS: VIEWS.slice(),
    STORAGE_KEY: STORAGE_KEY,
    currentView: readStored(),
    setView: function(view) {
      if (VIEWS.indexOf(view) === -1) return false;
      S.currentView = view;
      try { global.localStorage.setItem(STORAGE_KEY, view); } catch (_e) {}
      return true;
    }
  };
  
  global.SuperioState = S;
  if (!global.S) global.S = S;
})(typeof window !== 'undefined' ? window : globalThis);