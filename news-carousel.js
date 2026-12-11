/* SUPERIO-X — carrusel principal con clones para scroll infinito. */
window.App = window.App || {};

window.App.Carousel = {
  _refs: {},
  
  _getRefs() {
    if (!this._refs.scrollWrapper) {
      this._refs.scrollWrapper = document.getElementById('scrollWrapper');
      this._refs.track = document.getElementById('carouselTrack');
      this._refs.indicators = document.getElementById('indicators');
    }
  },
  
  makeSlide(item) {
    const U = window.App.Utils;
    const slide = document.createElement('div');
    slide.className = 'carousel-item';
    const media = document.createElement('div');
    media.className = 'carousel-media';
    
    if ((item.mediaType === 'video' || item.mediaType === 'live') && item.embed) {
      const iframe = document.createElement('iframe');
      iframe.className = 'media-frame';
      iframe.src = item.embed;
      iframe.title = item.title;
      iframe.loading = 'lazy';
      iframe.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      media.appendChild(iframe);
    } else if (item.image) {
      const img = document.createElement('img');
      img.className = 'media-thumb';
      img.loading = 'lazy';
      img.src = item.image;
      img.alt = item.title;
      media.appendChild(img);
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = 'apple-square-placeholder';
      placeholder.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;background:rgba(0,0,0,0.55);text-align:center;';
      placeholder.innerHTML = `<div><div style="font-size:12px;font-weight:900;letter-spacing:1px;">${U.escapeHtml(item.sourceName)}</div><div style="font-size:10px;opacity:.85;margin-top:6px;">${U.escapeHtml(item.title)}</div></div>`;
      media.appendChild(placeholder);
    }
    
    const overlayDiv = document.createElement('div');
    overlayDiv.className = 'hero-overlay';
    const content = document.createElement('div');
    content.className = 'hero-content';
    content.innerHTML = `
      <div class="hero-kicker">${item.sourceName} • ${item.mode.toUpperCase()}</div>
      <h2 class="hero-title">${U.escapeHtml(item.title)}</h2>
      <p class="hero-desc">${U.escapeHtml(item.desc)}</p>
      <button class="hero-btn">${item.badge === 'LIVE' ? 'WATCH LIVE' : item.badge === 'VIDEO' ? 'PLAY VIDEO' : 'LEER COMPLETO'}</button>
    `;
    content.querySelector('.hero-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      window.App.DetailOverlay.show(item);
    });
    
    slide.appendChild(media);
    slide.appendChild(overlayDiv);
    slide.appendChild(content);
    slide.addEventListener('click', () => window.App.DetailOverlay.show(item));
    return slide;
  },

  makeSkeletonSlide() {
    const slide = document.createElement('div');
    slide.className = 'carousel-item active-item news-skeleton';
    slide.setAttribute('aria-hidden', 'true');
    slide.innerHTML = `
      <div class="news-skeleton-hero-copy">
        <div class="news-skeleton-line news-skeleton-kicker"></div>
        <div class="news-skeleton-line news-skeleton-title"></div>
        <div class="news-skeleton-line news-skeleton-title news-skeleton-title-short"></div>
        <div class="news-skeleton-line news-skeleton-desc"></div>
        <div class="news-skeleton-line news-skeleton-btn"></div>
      </div>`;
    return slide;
  },
  
  render() {
    this._getRefs();
    const state = window.App.state;
    const items = window.App.Transforms.buildCarouselItems();
    state.carouselItems = items;
    this._refs.track.innerHTML = '';
    this._refs.indicators.innerHTML = '';
    
    if (!items.length) {
      state.originalCarouselItems = [];
      state.allCarouselItems = [];
      state.carouselCurrentIndex = 0;
      clearInterval(state.autoScrollTimer);
      state.autoScrollTimer = null;
      this._refs.track.appendChild(this.makeSkeletonSlide());
      return;
    }
    
    items.forEach(item => this._refs.track.appendChild(this.makeSlide(item)));
    items.forEach(() => {
      const dot = document.createElement('div');
      dot.classList.add('dot');
      this._refs.indicators.appendChild(dot);
    });
    
    const originalItems = Array.from(document.querySelectorAll('.carousel-item'));
    if (!originalItems.length) return;
    
    const firstClone = originalItems[0].cloneNode(true);
    const lastClone = originalItems[originalItems.length - 1].cloneNode(true);
    this._refs.track.appendChild(firstClone);
    this._refs.track.insertBefore(lastClone, originalItems[0]);
    
    state.originalCarouselItems = originalItems;
    state.allCarouselItems = Array.from(document.querySelectorAll('.carousel-item'));
    state.carouselCurrentIndex = 1;
    
    this._refs.scrollWrapper.style.scrollSnapType = 'none';
    this._refs.scrollWrapper.scrollLeft = this._refs.scrollWrapper.clientWidth;
    requestAnimationFrame(() => {
      this._refs.scrollWrapper.style.scrollSnapType = 'x mandatory';
    });
    
    this.updateVisuals(state.carouselCurrentIndex);
    this.restartAutoScroll();
  },
  
  updateVisuals(index) {
    const state = window.App.state;
    const allItems = state.allCarouselItems;
    const originalItems = state.originalCarouselItems;
    const dots = document.querySelectorAll('.dot');
    if (!allItems.length || !originalItems.length) return;
    
    allItems.forEach(i => i.classList.remove('active-item'));
    
    let realIndex = index - 1;
    if (realIndex < 0) realIndex = originalItems.length - 1;
    if (realIndex >= originalItems.length) realIndex = 0;
    
    if (allItems[index]) allItems[index].classList.add('active-item');
    
    if (index === allItems.length - 1) allItems[1]?.classList.add('active-item');
    else if (index === 0) allItems[allItems.length - 2]?.classList.add('active-item');
    else if (index === 1) allItems[allItems.length - 1]?.classList.add('active-item');
    else if (index === allItems.length - 2) allItems[0]?.classList.add('active-item');
    
    dots.forEach(d => d.classList.remove('active'));
    if (dots[realIndex]) dots[realIndex].classList.add('active');
  },
  
  restartAutoScroll() {
    this._getRefs();
    const state = window.App.state;
    const SCROLL_INTERVAL = window.App.config.SCROLL_INTERVAL;
    
    clearInterval(state.autoScrollTimer);
    if (!state.allCarouselItems.length) return;
    
    state.autoScrollTimer = setInterval(() => {
      let nextIndex = state.carouselCurrentIndex + 1;
      this._refs.scrollWrapper.style.scrollSnapType = 'none';
      this._refs.scrollWrapper.scrollTo({
        left: nextIndex * this._refs.scrollWrapper.clientWidth,
        behavior: 'smooth'
      });
    }, SCROLL_INTERVAL);
  },
  
  startAutoScroll() {
    this.restartAutoScroll();
  },
  
  bindListenersOnce() {
    this._getRefs();
    const state = window.App.state;
    if (state.carouselListenersBound) return;
    state.carouselListenersBound = true;
    
    const sw = this._refs.scrollWrapper;
    let isScrolling;
    
    sw.addEventListener('scroll', () => {
      const itemWidth = sw.clientWidth;
      const scrollPosition = sw.scrollLeft;
      let newIndex = Math.round(scrollPosition / itemWidth);
      
      if (newIndex !== state.carouselCurrentIndex &&
        newIndex >= 0 &&
        newIndex < state.allCarouselItems.length) {
        state.carouselCurrentIndex = newIndex;
        this.updateVisuals(state.carouselCurrentIndex);
        this.restartAutoScroll();
      }
      
      clearTimeout(isScrolling);
      isScrolling = setTimeout(() => {
        sw.style.scrollSnapType = 'x mandatory';
        
        if (state.carouselCurrentIndex === state.allCarouselItems.length - 1) {
          sw.style.scrollSnapType = 'none';
          sw.scrollLeft = itemWidth;
          state.carouselCurrentIndex = 1;
          requestAnimationFrame(() => { sw.style.scrollSnapType = 'x mandatory'; });
        } else if (state.carouselCurrentIndex === 0) {
          sw.style.scrollSnapType = 'none';
          sw.scrollLeft = (state.allCarouselItems.length - 2) * itemWidth;
          state.carouselCurrentIndex = state.allCarouselItems.length - 2;
          requestAnimationFrame(() => { sw.style.scrollSnapType = 'x mandatory'; });
        }
      }, 150);
    }, { passive: true });
    
    sw.addEventListener('touchstart', () => clearInterval(state.autoScrollTimer), { passive: true });
    sw.addEventListener('mouseenter', () => clearInterval(state.autoScrollTimer));
    sw.addEventListener('mouseleave', () => this.restartAutoScroll());
  }
};