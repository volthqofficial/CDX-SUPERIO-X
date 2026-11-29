/* SUPERIO-X — overlay de detalle de artículo. */
window.App = window.App || {};

window.App.DetailOverlay = {
  init() {
    const backBtn = document.querySelector('.detail-back');
    if (backBtn) backBtn.addEventListener('click', () => this.hide());
    
    const shareIcon = document.querySelector('.detail-header-right svg');
    if (shareIcon) shareIcon.addEventListener('click', () => this.share());
  },
  
  show(item) {
    const U = window.App.Utils;
    const overlay = document.getElementById('articleDetail');
    
    document.getElementById('detail-hero-img').src = item.image || 'https://picsum.photos/id/1015/1200/800';
    document.getElementById('detail-kicker-main').textContent = `${item.sourceName} • ${item.mode.toUpperCase()}`;
    document.getElementById('detail-title-main').innerHTML = U.escapeHtml(item.title);
    document.getElementById('detail-date-main').textContent = new Date().toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
    document.getElementById('detail-author-name').textContent = `Por ${item.sourceName}`;
    
    document.getElementById('detail-article').innerHTML = `
      <p>${U.escapeHtml(item.desc)}</p>
      <p>En una conversación exclusiva con SUPERIO-X, ${item.sourceName} habló sin filtros sobre el futuro de la humanidad, la IA, sus empresas y por qué cree que el tiempo se está acabando para tomar decisiones importantes.</p>
      <div class="detail-quote">"${U.escapeHtml(item.desc)}"</div>
      <p>Desde las oficinas de sus empresas, Musk nos recibió entre pruebas de motores y lanzamientos. La charla duró más de dos horas. Esto es lo más importante.</p>
      <h2 class="detail-section-title">IA, el mayor riesgo existencial</h2>
      <p>Para Musk, la inteligencia artificial es el tema más urgente de nuestro tiempo. "La IA es más peligrosa que las armas nucleares. Porque las armas nucleares tienen un límite físico. La IA no."</p>
      <p>Asegura que su empresa xAI, que creó para competir con los modelos de lenguaje más poderosos del mundo, es solo el comienzo.</p>
      <p>Esta es solo una parte de la historia. Los suscriptores de SUPERIO-X pueden leer la entrevista completa sin cortes.</p>
    `;
    
    document.getElementById('detail-resumen').innerHTML = `
      <ul class="resumen-list">
        <li><strong>IA:</strong> el mayor riesgo existencial</li>
        <li><strong>SpaceX:</strong> vamos por Marte</li>
        <li><strong>El futuro no es automático</strong></li>
        <li><strong>${U.escapeHtml(item.sourceName)}:</strong> ${U.escapeHtml(item.title)}</li>
      </ul>
    `;
    
    // FIX XSS: data-href + addEventListener (no onclick con interpolación)
    const relatedEl = document.getElementById('detail-related');
    relatedEl.innerHTML = `
      <div class="related-card" data-href="related-primary">
        <img src="${item.image || 'https://picsum.photos/id/1015/80/80'}" alt="">
        <div class="related-info">
          <h4>${U.escapeHtml(item.title)}</h4>
          <small style="opacity:0.6;">${U.escapeHtml(item.sourceName)} • Hace 2h</small>
        </div>
      </div>
      <div class="related-card" data-href="https://x.com/spacex">
        <img src="https://i.postimg.cc/0y8v8vY8/starship.jpg" alt="">
        <div class="related-info">
          <h4>Starship completa su cuarto vuelo de prueba</h4>
          <small style="opacity:0.6;">SpaceX • 12 de mayo de 2024</small>
        </div>
      </div>
      <div class="related-card" data-href="https://x.com/xai">
        <img src="https://i.postimg.cc/3xK8vL9k/xai-model.jpg" alt="">
        <div class="related-info">
          <h4>xAI: el nuevo modelo que busca entender el universo</h4>
          <small style="opacity:0.6;">Tecnología • 9 de mayo de 2024</small>
        </div>
      </div>
    `;
    relatedEl.querySelectorAll('.related-card').forEach(card => {
      card.addEventListener('click', () => {
        const href = card.getAttribute('data-href');
        const target = href === 'related-primary' ? (item.watchUrl || '#') : href;
        if (target && target !== '#') window.open(target, '_blank', 'noopener');
      });
    });
    
    document.getElementById('detail-tags').innerHTML = `
      <span class="tag">Tecnología</span>
      <span class="tag">Inteligencia Artificial</span>
      <span class="tag">${U.escapeHtml(item.sourceName)}</span>
      <span class="tag">Elon Musk</span>
      <span class="tag">SpaceX</span>
      <span class="tag">xAI</span>
    `;
    
    overlay.style.display = 'block';
    setTimeout(() => overlay.classList.add('show'), 10);
    if (window.navigator.vibrate) window.navigator.vibrate([12, 8, 12]);
  },
  
  hide() {
    const overlay = document.getElementById('articleDetail');
    overlay.classList.remove('show');
    // 500ms coincide con la transition de 0.5s
    setTimeout(() => overlay.style.display = 'none', 500);
  },
  
  share() {
    if (navigator.share) {
      navigator.share({ title: 'SUPERIO-X', text: '¡Mira esta exclusiva!' }).catch(() => {});
    } else {
      alert('¡Artículo compartido en X!');
    }
  }
};