/**
 * overview-compare.js — Lógica de la vista COMPARE.
 */
export function renderCompareView(container) {
  container.innerHTML = `
    <div class="overview-view-content is-active">
      <div class="overview-empty-state">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="#86868b" stroke-width="1.5">
          <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>
        </svg>
        <h2 style="margin-top:16px; font-weight:600;">Compare Engine</h2>
        <p style="color:#86868b;">Select models to run a side-by-side compatibility analysis.</p>
      </div>
    </div>
  `;
}