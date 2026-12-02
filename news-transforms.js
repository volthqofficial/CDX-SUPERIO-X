/* SUPERIO-X — transformación de artículos → items renderizables. */
window.App = window.App || {};

window.App.Transforms = {
  buildDecoratedItem(article, sourceId, mode) {
    const U = window.App.Utils;
    const sourceName = U.sourceNameFromId(sourceId);
    const image = article.imageUrl || article.image_url || article.urlToImage || '';
    const title = U.buildLegalTitle(article, sourceName);
    const desc = U.buildLegalDescription(article, sourceName);
    const media = U.getSourceMedia(sourceId, mode);

    let mediaType = 'image';
    let embed = '';
    let watchUrl = article.url || article.link || '#';

    if (mode === 'live' && media.embed) { mediaType = 'live'; embed = media.embed; }
    else if (mode === 'videos' && media.embed) { mediaType = 'video'; embed = media.embed; }

    return {
      sourceId, sourceName, title, desc, image, watchUrl,
      badge: mode === 'live' ? 'LIVE' : mode === 'videos' ? 'VIDEO' : 'NEWS',
      mode, mediaType, embed, article
    };
  },

  buildCarouselItems() {
    const U = window.App.Utils;
    const state = window.App.state;
    const sourceIds = U.getSelectedSources();
    const modes = U.getSelectedModes();
    const items = [];

    sourceIds.forEach(sourceId => {
      const articles = U.getSourceArticles(sourceId);
      if (!articles.length) return;

      if (state.activeFilter === 'ALL' || modes.includes('all')) {
        const bestPicture = U.chooseArticleForMode(articles, 'pictures');
        const bestVideo = U.chooseArticleForMode(articles, 'videos');
        const bestLive = U.chooseArticleForMode(articles, 'live');
        if (bestPicture) items.push(this.buildDecoratedItem(bestPicture, sourceId, 'pictures'));
        if (bestVideo) items.push(this.buildDecoratedItem(bestVideo, sourceId, 'videos'));
        if (bestLive) items.push(this.buildDecoratedItem(bestLive, sourceId, 'live'));
        return;
      }

      modes.forEach(mode => {
        const best = U.chooseArticleForMode(articles, mode);
        if (best) items.push(this.buildDecoratedItem(best, sourceId, mode));
      });
    });

    const unique = [];
    const seen = new Set();
    items.forEach(item => {
      const key = `${item.sourceId}::${item.mode}::${item.watchUrl || item.title}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    });
    return unique.slice(0, 20);
  },

  buildBottomItemsForSource(sourceId) {
    const U = window.App.Utils;
    const state = window.App.state;
    const articles = U.sortByDateDesc(U.getSourceArticles(sourceId));
    const modes = U.getSelectedModes();
    const active = state.activeFilter;
    if (!articles.length) return [];

    if (active === 'ALL' || modes.includes('all')) {
      const picture = U.chooseArticleForMode(articles, 'pictures');
      const video = U.chooseArticleForMode(articles, 'videos');
      const live = U.chooseArticleForMode(articles, 'live');
      return [picture, video, live].filter(Boolean).map(a =>
        this.buildDecoratedItem(a, sourceId, a === live ? 'live' : a === video ? 'videos' : 'pictures')
      );
    }
    if (active === 'PICTURES' || modes.includes('pictures')) {
      return articles.filter(a => U.isImageArticle(a)).slice(0, 6).map(a =>
        this.buildDecoratedItem(a, sourceId, 'pictures')
      );
    }
    if (active === 'VIDEOS' || modes.includes('videos')) {
      const mediaItem = U.chooseArticleForMode(articles, 'videos');
      return mediaItem ? [this.buildDecoratedItem(mediaItem, sourceId, 'videos')] : [];
    }
    if (active === 'LIVE' || modes.includes('live')) {
      const mediaItem = U.chooseArticleForMode(articles, 'live');
      return mediaItem ? [this.buildDecoratedItem(mediaItem, sourceId, 'live')] : [];
    }
    return articles.slice(0, 6).map(a => this.buildDecoratedItem(a, sourceId, 'pictures'));
  }
};