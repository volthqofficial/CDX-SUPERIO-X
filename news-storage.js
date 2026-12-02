/* SUPERIO-X — persistencia en localStorage. */
window.App = window.App || {};

window.App.Storage = {
  loadCacheFromStorage() {
    const state = window.App.state;
    try {
      const saved = localStorage.getItem('nexus_source_cache');
      if (saved) {
        const parsed = JSON.parse(saved);
        Object.keys(parsed).forEach(key => {
          if (parsed[key] && parsed[key].articles) {
            state.sourceCache.set(key, parsed[key]);
          }
        });
      }
    } catch (e) {}
  },
  
  saveCacheToStorage() {
    const state = window.App.state;
    try {
      const obj = {};
      state.sourceCache.forEach((value, key) => { obj[key] = value; });
      localStorage.setItem('nexus_source_cache', JSON.stringify(obj));
    } catch (e) {}
  },
  
  loadCustomConfig() {
    const SOURCE_DEFS = window.App.config.SOURCE_DEFS;
    const defaultSources = SOURCE_DEFS.map(s => s.id);
    try {
      const raw = localStorage.getItem('nexus_custom_config');
      if (!raw) return { sources: defaultSources, modes: ['pictures'] };
      const parsed = JSON.parse(raw);
      return {
        sources: Array.isArray(parsed.sources) && parsed.sources.length ? parsed.sources : defaultSources,
        modes: Array.isArray(parsed.modes) && parsed.modes.length ? parsed.modes : ['pictures']
      };
    } catch {
      return { sources: defaultSources, modes: ['pictures'] };
    }
  },
  
  saveCustomConfig() {
    try {
      localStorage.setItem('nexus_custom_config', JSON.stringify(window.App.state.custom));
    } catch (e) {}
  }
};