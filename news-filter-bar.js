/* SUPERIO-X — filter bar (PICTURES/VIDEOS/LIVE/ALL/CUSTOM) + pill líquido. */
window.App = window.App || {};

window.App.FilterBar = {
  _refs: {},
  
  init() {
    this._refs.bar = document.getElementById('liquid-filter-bar');
    this._refs.items = document.querySelectorAll('.filter-item');
    this._refs.pill = document.querySelector('.sliding-pill');
    
    this._refs.items.forEach(item => {
      item.addEventListener('click', () => {
        const nextFilter = item.dataset.filter;
        if (nextFilter === 'CUSTOM') {
          window.App.CustomModal.open();
          return;
        }
        this.setActiveFilter(nextFilter);
        const scrollPos = item.offsetLeft - (this._refs.bar.clientWidth / 2) + (item.clientWidth / 2);
        this._refs.bar.scrollTo({ left: scrollPos, behavior: 'smooth' });
      });
    });
    
    // Pill inicial
    setTimeout(() => {
      const activeItem = document.querySelector('.filter-item.active');
      if (activeItem) this._updatePill(activeItem);
    }, 150);
  },
  
  _updatePill(activeItem) {
    const pill = this._refs.pill || document.querySelector('.sliding-pill');
    if (pill && activeItem) {
      pill.style.width = `${activeItem.offsetWidth}px`;
      pill.style.transform = `translate3d(${activeItem.offsetLeft}px, 0, 0)`;
    }
  },
  
  setActiveFilter(filterName) {
    const state = window.App.state;
    state.activeFilter = filterName;
    
    const items = this._refs.items || document.querySelectorAll('.filter-item');
    items.forEach(el => el.classList.remove('active'));
    
    const btn = document.querySelector(`.filter-item[data-filter="${filterName}"]`);
    if (btn) btn.classList.add('active');
    
    this._updatePill(btn);
    
    if (window.App.rerenderEverything) window.App.rerenderEverything();
    
    if (window.navigator.vibrate) window.navigator.vibrate(10);
  }
};