/* SUPERIO-X — helpers puros y selectores de estado. */
window.App = window.App || {};

window.App.Utils = {
  escapeHtml(input) {
    return String(input ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  },
  
  normalizeText(text, maxLen = 160) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    if (clean.length <= maxLen) return clean;
    return clean.slice(0, maxLen - 1).trimEnd() + '…';
  },
  
  normalizeFilter(mode) {
    return String(mode || '').trim().toLowerCase();
  },
  
  buildLegalTitle(article, siteName) {
    const title = this.normalizeText(article?.title || '', 120);
    return title || `Últimas noticias de ${siteName}`;
  },
  
  buildLegalDescription(article, siteName) {
    const sourceName = article?.source?.name ? this.normalizeText(article.source.name, 40) : siteName;
    return this.normalizeText(article?.description || article?.content || `Cobertura reciente de ${sourceName}.`, 160);
  },
  
  articleSignature(article) {
    return [article?.url || '', article?.title || '', article?.publishedAt || '', article?.description || ''].join('||');
  },
  
  sortByDateDesc(list) {
    return list.slice().sort((a, b) => {
      const da = new Date(a.publishedAt || a.pubDate || 0).getTime() || 0;
      const db = new Date(b.publishedAt || b.pubDate || 0).getTime() || 0;
      return db - da;
    });
  },
  
  isImageArticle(article) {
    return !!(article?.imageUrl || article?.image_url || article?.urlToImage);
  },
  
  chooseArticleForMode(articles, mode) {
    const sorted = this.sortByDateDesc(articles || []);
    if (!sorted.length) return null;
    if (mode === 'pictures') return sorted.find(a => this.isImageArticle(a)) || null;
    return sorted[0] || null;
  },
  
  sourceNameFromId(id) {
    const source = window.App.config.SOURCE_BY_ID[id];
    return source ? source.name : id;
  },
  
  getSourceMedia(sourceId, mode) {
    const media = window.App.config.SOURCE_MEDIA[sourceId] || {};
    if (mode === 'live') return { embed: media.liveEmbed || '', url: media.liveUrl || '', mediaType: 'live' };
    if (mode === 'videos') return { embed: media.videoEmbed || media.liveEmbed || '', url: media.liveUrl || '', mediaType: 'video' };
    return { embed: '', url: '', mediaType: '' };
  },
  
  getSelectedSources() {
    const state = window.App.state;
    if (state.activeFilter === 'CUSTOM') {
      return (state.custom && state.custom.sources) || [];
    }
    return window.App.config.SOURCE_DEFS.map(s => s.id);
  },
  
  getSelectedModes() {
    const state = window.App.state;
    if (state.activeFilter === 'CUSTOM') {
      return ((state.custom && state.custom.modes) || []).map(m => this.normalizeFilter(m)).filter(Boolean);
    }
    if (state.activeFilter === 'ALL') return ['pictures', 'videos', 'live'];
    return [this.normalizeFilter(state.activeFilter)];
  },
  
  getSourceArticles(sourceId) {
    return window.App.state.sourceCache.get(sourceId)?.articles || [];
  }
};