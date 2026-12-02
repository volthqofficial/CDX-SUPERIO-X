/**
 * overview-state.js — Estado centralizado de la sección Overview.
 */

const state = {
  activeMode: 'you', // 'you' | 'world'
  activeView: 'overview', // 'overview' | 'performance' | 'cost' | 'models'
  isLoading: false,
  filters: {
    timeRange: '30d',
    provider: 'all'
  }
};

const listeners = new Set();

export const OverviewState = {
  getState: () => ({ ...state }),
  
  setMode: (mode) => {
    if (state.activeMode === mode) return;
    state.activeMode = mode;
    // ELIMINADO: state.activeView = 'overview'; 
    // Mantenemos la vista actual para no forzar un re-renderizado brusco al deslizar.
    emitChange();
  },
  
  setView: (view) => {
    if (state.activeView === view) return;
    state.activeView = view;
    emitChange();
  },
  
  setLoading: (isLoading) => {
    state.isLoading = isLoading;
    emitChange();
  },
  
  subscribe: (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
};

function emitChange() {
  const snapshot = OverviewState.getState();
  listeners.forEach(fn => fn(snapshot));
}