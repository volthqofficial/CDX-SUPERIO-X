/* ============================================================
   SUPERIO-X — bootstrap. Solo orquesta; no define lógica de negocio.
   ============================================================ */

window.App = window.App || {};
window.App.rerenderEverything = function() {
  const App = window.App;
  try { App.Carousel.render(); } catch (e) { console.warn('Error renderizando carrusel global', e); }
  
  const itemsForTop = App.state.carouselItems.length ?
    App.state.carouselItems :
    App.Transforms.buildCarouselItems();
  
  try { App.Sections.renderTopCollections(itemsForTop); } catch (e) { console.warn('Error renderizando TopCollections global', e); }
  try { App.Sections.renderSiteBlocks(); } catch (e) { console.warn('Error renderizando SiteBlocks global', e); }
};

document.addEventListener("DOMContentLoaded", () => {
  const App = window.App;
  
  // 1. Persistencia
  App.Storage.loadCacheFromStorage();
  App.state.custom = App.Storage.loadCustomConfig();
  
  // 2. Listeners de UI
  App.TabBar.init();
  App.DetailOverlay.init();
  App.CustomModal.init();
  App.Carousel.bindListenersOnce();
  App.FilterBar.init();
  
  // 3. Primer render (Blindado con try/catch)
  try { App.Carousel.render(); }
  catch (e) { console.warn('Error renderizando carrusel', e); }
  
  try {
    App.Sections.renderTopCollections(App.Transforms.buildCarouselItems());
  } catch (e) {
    console.warn('Error renderizando TopCollections', e);
  }
  
  try { App.Sections.renderSiteBlocks(); }
  catch (e) { console.warn('Error renderizando SiteBlocks', e); }
  
  // 4. Auto-scroll + fetch
  App.Carousel.startAutoScroll();
  App.NewsAPI.startAutoRefresh();
  
  // 5. Resize
  const scrollWrapper = document.getElementById('scrollWrapper');
  window.addEventListener('resize', () => {
    if (App.state.carouselItems.length) {
      scrollWrapper.style.scrollSnapType = 'none';
      scrollWrapper.scrollLeft = scrollWrapper.clientWidth;
      requestAnimationFrame(() => {
        scrollWrapper.style.scrollSnapType = 'x mandatory';
      });
    }
  });
  
  // 6. Exports legacy
  window.setActiveFilter = App.FilterBar.setActiveFilter.bind(App.FilterBar);
  window.showArticleDetail = App.DetailOverlay.show.bind(App.DetailOverlay);
  window.hideArticleDetail = App.DetailOverlay.hide.bind(App.DetailOverlay);
  window.shareArticle = App.DetailOverlay.share.bind(App.DetailOverlay);
  window.setActiveTab = App.TabBar.setActiveTab.bind(App.TabBar);
});

/* ============================================================
   FIX CLAVE PARA CDX: 
   Como CDX oculta esta vista con display:none, el carrusel, los 
   filtros y el indicador miden 0px al cargar. Este listener escucha 
   cuando CDX activa la pestaña y vuelve a renderizar todo con el ancho real.
   ============================================================ */
document.addEventListener('superio:view-change', (e) => {
  if (e.detail && e.detail.view === 'news') {
    if (window.App && window.App.Carousel) {
      // Doble rAF para asegurar que el navegador ya calculó el ancho
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try { window.App.Carousel.render(); }
          catch (err) { console.warn('Error renderizando carrusel en view-change', err); }
          
          if (window.App.FilterBar) {
            const activeItem = document.querySelector('.filter-item.active');
            if (activeItem) window.App.FilterBar._updatePill(activeItem);
          }
          
          // Sincronizar el indicador de la barra lateral al mostrarse
          if (window.App.TabBar) {
            const activeTab = document.querySelector('.tab-item.active');
            if (activeTab) window.App.TabBar.setActiveTab(activeTab);
          }
        });
      });
    }
  }
});