/* SUPERIO-X — modal CUSTOM (fuentes + modos). */
window.App = window.App || {};

window.App.CustomModal = {
  _refs: {},
  
  init() {
    this._refs.overlay = document.getElementById('customModalOverlay');
    this._refs.sourceGrid = document.getElementById('sourceCheckboxGrid');
    this._refs.modeRow = document.getElementById('modePillRow');
    this._refs.closeBtn = document.getElementById('closeCustomModalBtn');
    this._refs.resetBtn = document.getElementById('resetCustomBtn');
    this._refs.saveBtn = document.getElementById('saveCustomBtn');
    this._refs.customTopBtn = document.getElementById('customTopButton');
    this._refs.customSquaresBtn = document.getElementById('customSquaresButton');
    
    this._refs.closeBtn.addEventListener('click', () => this.close());
    this._refs.overlay.addEventListener('click', (e) => {
      if (e.target === this._refs.overlay) this.close();
    });
    this._refs.resetBtn.addEventListener('click', () => {
      const SOURCE_DEFS = window.App.config.SOURCE_DEFS;
      window.App.state.custom = { sources: SOURCE_DEFS.map(s => s.id), modes: ['pictures'] };
      window.App.Storage.saveCustomConfig();
      this.open();
    });
    this._refs.saveBtn.addEventListener('click', () => {
      const sources = this._getSelectedSources();
      const modes = this._getSelectedModes();
      if (!sources.length || !modes.length) {
        alert('Selecciona al menos un sitio y un modo.');
        return;
      }
      window.App.state.custom = { sources, modes };
      window.App.Storage.saveCustomConfig();
      this.close();
      window.App.FilterBar.setActiveFilter('CUSTOM');
    });
    this._refs.customTopBtn.addEventListener('click', () => this.open());
    this._refs.customSquaresBtn.addEventListener('click', () => this.open());
  },
  
  open() {
    const SOURCE_DEFS = window.App.config.SOURCE_DEFS;
    const U = window.App.Utils;
    const state = window.App.state;
    
    this._refs.sourceGrid.innerHTML = '';
    this._refs.modeRow.innerHTML = '';
    
    const selectedSources = new Set((state.custom && state.custom.sources) || []);
    const selectedModes = new Set(
      ((state.custom && state.custom.modes) || []).map(m => U.normalizeFilter(m))
    );
    
    SOURCE_DEFS.forEach(site => {
      const card = document.createElement('label');
      card.className = 'check-card';
      card.innerHTML = `
        <img src="${site.logo}" style="width:28px;height:28px;border-radius:50%;object-fit:contain;background:#fff;flex-shrink:0;padding:2px;" alt="${site.name}">
        <input type="checkbox" value="${site.id}" ${selectedSources.has(site.id) ? 'checked' : ''}>
        <span class="check-label">${site.name}</span>
      `;
      this._refs.sourceGrid.appendChild(card);
    });
    
    ['pictures', 'videos', 'live', 'all'].forEach(mode => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-pill' + (selectedModes.has(mode) ? ' active' : '');
      btn.textContent = mode.toUpperCase();
      btn.addEventListener('click', () => btn.classList.toggle('active'));
      this._refs.modeRow.appendChild(btn);
    });
    
    this._refs.overlay.style.display = 'flex';
    this._refs.overlay.setAttribute('aria-hidden', 'false');
  },
  
  close() {
    this._refs.overlay.style.display = 'none';
    this._refs.overlay.setAttribute('aria-hidden', 'true');
  },
  
  _getSelectedSources() {
    return Array.from(
      this._refs.sourceGrid.querySelectorAll('input[type="checkbox"]:checked')
    ).map(i => i.value);
  },
  
  _getSelectedModes() {
    return Array.from(
      this._refs.modeRow.querySelectorAll('.mode-pill.active')
    ).map(b => window.App.Utils.normalizeFilter(b.textContent));
  }
};