/**
 * code-masonry.js — deterministic two-column masonry for CODE Home.
 *
 * Shortest column placement (tie → left), initial right offset, re-layouts
 * on resize, and stable layout (no reorder of the source array).
 *
 * The right column starts at 28px down (initial asymmetrical offset). Cards
 * are placed by comparing each column's *current* measured height.
 */
(function (global) {
  'use strict';

  const INITIAL_OFFSET_PX = 28;
  const VERTICAL_GAP_PX = 16;

  class Masonry {
    constructor(container, options) {
      if (!container) throw new Error('Masonry requires a container element.');
      options = options || {};
      this.container = container;
      this.vGap = options.vGap != null ? options.vGap : VERTICAL_GAP_PX;
      this.initialOffset = options.initialOffset != null ? options.initialOffset : INITIAL_OFFSET_PX;
      this.leftCol = null;
      this.rightCol = null;
      this._raf = null;
      this._resizeObs = null;
      this._cardsRef = null;
      this._build();
    }

    _build() {
      this.container.classList.add('code-masonry');
      this.container.innerHTML = '';

      const left = document.createElement('div');
      left.className = 'code-masonry__column code-masonry__column--left';
      const right = document.createElement('div');
      right.className = 'code-masonry__column code-masonry__column--right';
      right.style.paddingTop = this.initialOffset + 'px';

      this.container.appendChild(left);
      this.container.appendChild(right);
      this.leftCol = left;
      this.rightCol = right;
    }

    /**
     * Lay out cards into columns.
     * Cards are appended in order. A card is placed in the currently shorter
     * column; ties go to the left column. Cards are measured once by
     * temporarily appending to the left column (both columns share width).
     */
    layout(cards) {
      if (!Array.isArray(cards)) return;
      this._cardsRef = cards;

      this.leftCol.innerHTML = '';
      this.rightCol.innerHTML = '';

      let leftH = 0;
      // Right column starts at the CSS padding-top offset.
      let rightH = this.initialOffset;

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (!card) continue;

        // Measure: append to left column first (equal widths → equal height).
        this.leftCol.appendChild(card);
        const h = card.getBoundingClientRect().height;

        if (leftH <= rightH) {
          // Keep in left column.
          leftH += h + this.vGap;
        } else {
          // Move to right column.
          this.rightCol.appendChild(card);
          rightH += h + this.vGap;
        }
      }

      // Remove trailing margins visually via CSS; nothing else to do here.
    }

    scheduleLayout(cards) {
      if (cards) this._cardsRef = cards;
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = requestAnimationFrame(() => {
        this._raf = null;
        this.layout(this._cardsRef || []);
      });
    }

    observeResize() {
      if (this._resizeObs) return;
      if (typeof ResizeObserver === 'undefined') return;
      this._resizeObs = new ResizeObserver(() => {
        this.scheduleLayout(this._cardsRef);
      });
      try { this._resizeObs.observe(this.container); } catch (_e) { /* noop */ }
    }

    clear() {
      this.leftCol.innerHTML = '';
      this.rightCol.innerHTML = '';
      this._cardsRef = null;
    }

    destroy() {
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
      if (this._resizeObs) { this._resizeObs.disconnect(); this._resizeObs = null; }
      this.clear();
    }
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.CodeMasonry = Masonry;
})(typeof window !== 'undefined' ? window : globalThis);