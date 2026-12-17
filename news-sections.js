/* SUPERIO-X — renderizado de chips circulares y squares horizontales. */
window.App = window.App || {};

window.App.Sections = {
  makeSourceChip(item, rank) {
    const U = window.App.Utils;
    const SOURCE_BY_ID = window.App.config.SOURCE_BY_ID;
    const div = document.createElement('div');
    div.className = 'pfp-item top-ranked-item';
    
    const source = SOURCE_BY_ID[item.sourceId];
    const logoUrl = source ? source.logo : null;
    
    if (logoUrl) {
      div.innerHTML = `<span class="rank-badge">${rank}</span><img src="${logoUrl}" alt="${U.escapeHtml(item.sourceName)}" style="width:100%; height:100%; object-fit:contain; border-radius:50%; background:#fff; padding:10px;">`;
    } else if (item.image) {
      div.innerHTML = `<span class="rank-badge">${rank}</span><img src="${item.image}" alt="${U.escapeHtml(item.title)}" class="media-thumb" style="border-radius:50%; object-fit:cover;">`;
    } else {
      const initials = (item.sourceName || item.title)
        .split(/\s+/).map(w => w[0]).join('')
        .replace(/[^A-Z]/gi, '')
        .slice(0, 2).toUpperCase();
      div.innerHTML = `<span class="rank-badge">${rank}</span><div class="pfp-placeholder">${U.escapeHtml(initials || 'NEWS')}</div>`;
    }
    
    div.onclick = (e) => {
      e.stopImmediatePropagation();
      window.App.DetailOverlay.show(item);
    };
    return div;
  },
  
  makeSquare(item, rank) {
    const U = window.App.Utils;
    const sq = document.createElement('div');
    sq.className = 'apple-square top-ranked-item';
    
    if (item.image) {
      sq.style.backgroundImage = `url('${item.image}')`;
      sq.style.backgroundSize = 'cover';
      sq.style.backgroundPosition = 'center';
      sq.innerHTML = `<span class="rank-badge">${rank}</span><div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.18) 60%, transparent 100%); display:flex; align-items:flex-end; padding:10px;"><div style="width:100%;"><div class="square-title">${U.escapeHtml(item.title)}</div><div class="square-desc">${U.escapeHtml(item.desc || '')}</div></div></div>`;
    } else {
      sq.innerHTML = `<span class="rank-badge">${rank}</span><div class="apple-square-placeholder" style="text-align:left;"><div style="color:#fff;font-size:10px;line-height:1.25;font-weight:800;">${U.escapeHtml(item.title)}</div><div style="color:rgba(255,255,255,0.8);font-size:9px;line-height:1.2;">${U.escapeHtml(item.desc || '')}</div></div>`;
    }
    
    sq.onclick = () => window.App.DetailOverlay.show(item);
    return sq;
  },

  makeSkeleton(kind) {
    const el = document.createElement('div');
    el.className = kind === 'chip' ? 'pfp-item news-skeleton' : 'apple-square news-skeleton';
    el.setAttribute('aria-hidden', 'true');
    return el;
  },

  skeletonTileCount() {
    const U = window.App.Utils;
    const active = window.App.state.activeFilter;
    const modes = U.getSelectedModes();
    if (active === 'ALL' || modes.includes('all')) return 3;
    if (active === 'PICTURES' || modes.includes('pictures')) return 6;
    if (active === 'VIDEOS' || modes.includes('videos')) return 1;
    if (active === 'LIVE' || modes.includes('live')) return 1;
    return 6;
  },

  fillSkeletons(container, count, kind) {
    container.innerHTML = '';
    container.setAttribute('aria-busy', 'true');
    for (let i = 0; i < count; i++) container.appendChild(this.makeSkeleton(kind));
  },
  
  renderTopCollections(items) {
    const pfpContainer = document.getElementById('pfpContainer');
    const mostViewedContainer = document.getElementById('mostViewedContainer');
    const top20RectanglesContainer = document.getElementById('top20RectanglesContainer');
    
    if (!items || !items.length) {
      this.fillSkeletons(pfpContainer, 12, 'chip');
      this.fillSkeletons(mostViewedContainer, 12, 'chip');
      this.fillSkeletons(top20RectanglesContainer, 12, 'square');
      return;
    }

    pfpContainer.setAttribute('aria-busy', 'false');
    mostViewedContainer.setAttribute('aria-busy', 'false');
    top20RectanglesContainer.setAttribute('aria-busy', 'false');
    pfpContainer.innerHTML = '';
    mostViewedContainer.innerHTML = '';
    top20RectanglesContainer.innerHTML = '';
    
    const chipItems = items.length ?
      [...items, ...items.slice(0, 6)].slice(0, 12) :
      [];
    
    chipItems.forEach((item, idx) => pfpContainer.appendChild(this.makeSourceChip(item, idx + 1)));
    chipItems.forEach((item, idx) => mostViewedContainer.appendChild(this.makeSourceChip(item, idx + 1)));
    chipItems.forEach((item, idx) => top20RectanglesContainer.appendChild(this.makeSquare(item, idx + 1)));
  },
  
  renderSiteBlocks() {
    const U = window.App.Utils;
    const SOURCE_BY_ID = window.App.config.SOURCE_BY_ID;
    const state = window.App.state;
    const sitesContainer = document.getElementById('newsSitesContainer');
    
    sitesContainer.innerHTML = '';
    const selectedSources = U.getSelectedSources();
    
    selectedSources.forEach(sourceId => {
      const site = SOURCE_BY_ID[sourceId];
      if (!site) return;
      
      const block = document.createElement('div');
      block.className = 'news-site-block';
      
      const header = document.createElement('div');
      header.className = 'site-header';
      
      const headerLeft = document.createElement('div');
      headerLeft.className = 'site-header-left';
      
      const logo = document.createElement('div');
      logo.className = 'site-logo';
      logo.innerHTML = site.logo ?
        `<img src="${site.logo}" alt="${site.name}" style="width:100%;height:100%;object-fit:cover;">` :
        `<span>${U.escapeHtml(site.name.split(/\s+/).map(w => w[0]).join('').replace(/[^A-Z]/gi, '').slice(0, 2).toUpperCase())}</span>`;
      
      const meta = document.createElement('div');
      meta.className = 'site-meta';
      
      const titleRow = document.createElement('div');
      titleRow.className = 'site-title-row';
      
      const name = document.createElement('h4');
      name.className = 'site-name';
      name.textContent = site.name;
      
      const modeTag = document.createElement('span');
      modeTag.className = 'mini-tag';
      modeTag.textContent = state.activeFilter;
      
      titleRow.appendChild(name);
      titleRow.appendChild(modeTag);
      
      const updated = document.createElement('span');
      updated.className = 'site-updated';
      const cache = state.sourceCache.get(sourceId);
      const timeStr = cache && cache.updatedAt ?
        new Date(cache.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) :
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updated.textContent = `Updated ${timeStr}`;
      
      meta.appendChild(titleRow);
      meta.appendChild(updated);
      
      headerLeft.appendChild(logo);
      headerLeft.appendChild(meta);
      header.appendChild(headerLeft);
      block.appendChild(header);
      
      const scrollBlock = document.createElement('div');
      scrollBlock.className = 'apple-squares-scroll';
      
      const items = window.App.Transforms.buildBottomItemsForSource(sourceId);
      if (!items.length) {
        scrollBlock.setAttribute('aria-busy', 'true');
        const count = this.skeletonTileCount();
        for (let i = 0; i < count; i++) scrollBlock.appendChild(this.makeSkeleton('square'));
      } else {
        scrollBlock.setAttribute('aria-busy', 'false');
        items.forEach((item, idx) => scrollBlock.appendChild(this.makeSquare(item, idx + 1)));
      }
      
      block.appendChild(scrollBlock);
      sitesContainer.appendChild(block);
    });
  }
};