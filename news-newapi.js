/* SUPERIO-X — capa de fetch de noticias. */
window.App = window.App || {};

window.App.NewsAPI = {
  applyCacheToState(site, articles) {
    const state = window.App.state;
    state.sourceCache.set(site.id, { site, articles: articles || [], updatedAt: Date.now() });
    window.App.Storage.saveCacheToStorage();
    state.lastSuccessfulUpdate = Date.now();
  },
  
  fetchFallback(site) {
    const U = window.App.Utils;
    const NEWS_DATA_KEY = window.App.config.NEWS_DATA_KEY;
    const ndUrl = `https://newsdata.io/api/1/news?apikey=${NEWS_DATA_KEY}&q=${encodeURIComponent(site.name)}&language=en`;
    return fetch(ndUrl, { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        if (data.status === "success" && data.results && data.results.length > 0) {
          const normalized = data.results.map(article => ({
            title: article.title,
            description: article.description || article.content || '',
            url: article.link,
            imageUrl: article.image_url,
            source: { name: article.source_id || site.name },
            publishedAt: article.pubDate || ''
          }));
          this.applyCacheToState(site, normalized);
          return normalized;
        }
        return U.getSourceArticles(site.id);
      })
      .catch(() => U.getSourceArticles(site.id));
  },
  
  fetchNewsApi(site) {
    const U = window.App.Utils;
    const NEWS_API_KEY = window.App.config.NEWS_API_KEY;
    const url = `https://newsapi.org/v2/top-headlines?sources=${encodeURIComponent(site.id)}&pageSize=20&apiKey=${NEWS_API_KEY}`;
    return fetch(url, { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        if (data.status === "ok" && Array.isArray(data.articles) && data.articles.length > 0) {
          const normalized = data.articles.map(article => ({
            title: article.title,
            description: article.description || article.content || '',
            url: article.url,
            imageUrl: article.urlToImage,
            source: article.source || { name: site.name },
            publishedAt: article.publishedAt || ''
          }));
          this.applyCacheToState(site, normalized);
          return normalized;
        }
        return this.fetchFallback(site);
      })
      .catch(() => this.fetchFallback(site));
  },
  
  async refreshAllSources() {
    const SOURCE_DEFS = window.App.config.SOURCE_DEFS;
    const paint = () => {
      if (!window.App.rerenderEverything) return;
      try { window.App.rerenderEverything(); }
      catch (e) { console.warn('Error rerendering news after a source settled', e); }
    };
    // Paint each section as that source settles. A slow or failed source must
    // not hold the hero, channel rows, or the other site rows empty.
    const tasks = SOURCE_DEFS.map(site => this.fetchNewsApi(site).finally(paint));
    await Promise.all(tasks);
  },
  
  startAutoRefresh() {
    const state = window.App.state;
    const NEWS_REFRESH_INTERVAL = window.App.config.NEWS_REFRESH_INTERVAL;
    
    const run = () => this.refreshAllSources().catch(() => {
      console.log('%c[API] Error o límite alcanzado. Usando datos anteriores (caché persistente).', 'color:#ffcc00');
    });
    
    run();
    clearInterval(state.newsRefreshTimer);
    state.newsRefreshTimer = setInterval(run, NEWS_REFRESH_INTERVAL);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  }
};