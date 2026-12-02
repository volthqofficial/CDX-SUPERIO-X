/* SUPERIO-X — estado global compartido por referencia entre módulos. */
window.App = window.App || {};

window.App.state = {
  activeFilter: 'PICTURES',
  custom: null, // se rellena en main.js desde storage
  sourceCache: new Map(),
  carouselCurrentIndex: 1,
  carouselItems: [],
  originalCarouselItems: [],
  allCarouselItems: [],
  autoScrollTimer: null,
  newsRefreshTimer: null,
  carouselListenersBound: false,
  lastSuccessfulUpdate: Date.now()
};