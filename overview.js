import { OverviewState } from './overview-state.js';
import { fetchOverviewData } from './overview-data.js';
import { createSegmentedControl, createSkeletonCard } from './overview-components.js';
import { renderYouView } from './overview-you.js';
import { renderWorldView } from './overview-world.js';

export function init({ root }) {
  root.innerHTML = `
    <div class="overview-shell">
      <header class="overview-header">
        <div id="overview-nav-mount"></div>
      </header>
      <main id="overview-content-mount" class="overview-main">
        <div class="overview-swipe-container" id="overview-swipe" data-active="you">
          <div class="overview-swipe-track" id="overview-track">
            <div class="overview-panel" data-mode="you" id="overview-panel-you"></div>
            <div class="overview-panel" data-mode="world" id="overview-panel-world"></div>
          </div>
        </div>
      </main>
    </div>
  `;
  
  const navMount         = root.querySelector('#overview-nav-mount');
  const contentMount     = root.querySelector('#overview-content-mount');
  const swipeContainer   = root.querySelector('#overview-swipe');
  const track            = root.querySelector('#overview-track');
  const panelYou         = root.querySelector('#overview-panel-you');
  const panelWorld       = root.querySelector('#overview-panel-world');
  const panelEl          = { you: panelYou, world: panelWorld };
  
  let segmentedPill      = null;
  
  const dataCache        = { you: null, world: null };
  const loadingPromises  = { you: null, world: null };
  
  // NUEVO: Guarda qué vista está renderizada en cada panel para no re-renderizar sin necesidad
  const renderedViews    = { you: null, world: null };
  
  // Skeleton inicial
  panelYou.innerHTML   = createSkeletonCard();
  panelWorld.innerHTML = createSkeletonCard();
  
  const renderPanel = (mode, data, activeView) => {
    // Si ya está renderizado con esta vista, no hacemos nada (previene el jank)
    if (renderedViews[mode] === activeView) return;
    
    if (mode === 'you') {
      renderYouView(panelEl.you, data, activeView);
    } else {
      renderWorldView(panelEl.world, data, activeView);
    }
    renderedViews[mode] = activeView;
  };
  
  const ensurePanelLoaded = async (mode, activeView) => {
    if (!dataCache[mode]) {
      if (!loadingPromises[mode]) {
        loadingPromises[mode] = fetchOverviewData(mode)
          .then(data => { 
            dataCache[mode] = data; 
            renderPanel(mode, data, activeView); 
          })
          .finally(() => { loadingPromises[mode] = null; });
      }
    } else {
      renderPanel(mode, dataCache[mode], activeView);
    }
  };
  
  const renderCurrentView = (state) => {
    if (!navMount.querySelector('.overview-segmented-control')) {
      navMount.innerHTML = createSegmentedControl(state.activeMode);
    } else {
      navMount.querySelectorAll('.overview-segment').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mode === state.activeMode);
      });
    }
    
    segmentedPill = navMount.querySelector('.overview-segmented-pill');
    
    // 1. Actualizamos el atributo que mueve el carrusel (La animación CSS empieza YA)
    swipeContainer.setAttribute('data-active', state.activeMode);
    
    // 2. Cargamos los datos en segundo plano SIN bloquear la animación
    ensurePanelLoaded(state.activeMode, state.activeView);
    
    const otherMode = state.activeMode === 'you' ? 'world' : 'you';
    if (dataCache[otherMode]) {
      renderPanel(otherMode, dataCache[otherMode], state.activeView);
    }
  };
  
  navMount.addEventListener('click', (e) => {
    const btn = e.target.closest('.overview-segment');
    if (!btn) return;
    OverviewState.setMode(btn.getAttribute('data-mode'));
  });
  
  contentMount.addEventListener('change', (e) => {
    if (e.target.id === 'view-selector') {
      OverviewState.setView(e.target.value);
    }
  });
  
  /* ==========================================
     SWIPE FOLLOW-FINGER + PILL ANIMATION
     ========================================== */
  let touchStartX = 0;
  let touchStartY = 0;
  let baseTranslate = 0;       
  let isDragging = false;
  let directionDecided = null; 
  
  const getBaseTranslate = () =>
    OverviewState.getState().activeMode === 'you' ? 0 : -swipeContainer.offsetWidth;
  
  const applyTranslate = (px) => {
    track.style.transform = `translateX(${px}px)`;
  };
  
  const clearTranslate = () => {
    track.style.transform = '';
  };
  
  swipeContainer.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
    baseTranslate = getBaseTranslate();
    isDragging = false;
    directionDecided = null;
  }, { passive: true });
  
  swipeContainer.addEventListener('touchmove', (e) => {
    const deltaX = e.changedTouches[0].screenX - touchStartX;
    const deltaY = e.changedTouches[0].screenY - touchStartY;
    
    if (!directionDecided) {
      if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        directionDecided = 'vertical';
        return;
      }
      
      directionDecided = 'horizontal';
      isDragging = true;
      swipeContainer.classList.add('is-dragging');
      
      const activeMode = OverviewState.getState().activeMode;
      const targetMode = deltaX < 0 ? 'world' : 'you';
      if (targetMode !== activeMode && !dataCache[targetMode]) {
        ensurePanelLoaded(targetMode, OverviewState.getState().activeView);
      }
    }
    
    if (directionDecided !== 'horizontal') return;
    
    let translate = baseTranslate + deltaX;
    const width = swipeContainer.offsetWidth;
    
    if (translate > 0) {
      translate *= 0.3;
    } else if (translate < -width) {
      const overflow = translate + width;
      translate = -width + overflow * 0.3;
    }
    
    applyTranslate(translate);
    
    if (segmentedPill) {
      const activeMode = OverviewState.getState().activeMode;
      let progress = 0;
      
      if (activeMode === 'you') {
        progress = Math.min(1, Math.max(0, -deltaX / width));
      } else {
        progress = Math.min(1, Math.max(0, 1 - (deltaX / width)));
      }
      
      segmentedPill.style.transition = 'none';
      segmentedPill.style.transform = `translateX(${progress * 100}%)`;
    }
  }, { passive: true });
  
  const endSwipe = (deltaX) => {
    if (!isDragging) return;
    
    const threshold = swipeContainer.offsetWidth * 0.25;
    const activeMode = OverviewState.getState().activeMode;
    
    let commit = false;
    let targetMode = activeMode;
    
    if (activeMode === 'you'   && deltaX < -threshold) { commit = true; targetMode = 'world'; }
    if (activeMode === 'world' && deltaX >  threshold) { commit = true; targetMode = 'you';   }
    
    if (commit) {
      OverviewState.setMode(targetMode);
    }
    
    swipeContainer.classList.remove('is-dragging');
    clearTranslate();
    
    if (segmentedPill) {
      segmentedPill.style.transition = '';
      segmentedPill.style.transform = '';
    }
    
    isDragging = false;
    directionDecided = null;
  };
  
  swipeContainer.addEventListener('touchend', (e) => {
    endSwipe(e.changedTouches[0].screenX - touchStartX);
  }, { passive: true });
  
  swipeContainer.addEventListener('touchcancel', () => {
    if (isDragging) {
      swipeContainer.classList.remove('is-dragging');
      clearTranslate();
      
      if (segmentedPill) {
        segmentedPill.style.transition = '';
        segmentedPill.style.transform = '';
      }
    }
    isDragging = false;
    directionDecided = null;
  }, { passive: true });
  
  OverviewState.subscribe(renderCurrentView);
  renderCurrentView(OverviewState.getState());
}