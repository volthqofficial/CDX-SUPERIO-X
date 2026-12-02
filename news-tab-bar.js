/* SUPERIO-X — tab bar inferior. */
window.App = window.App || {};

window.App.TabBar = {
  setActiveTab(el) {
    if (!el) return;
    
    document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    
    // Sincronizar el indicador deslizante vertical
    const indicator = document.querySelector('.tab-indicator');
    const bar = document.querySelector('.tab-bar');
    
    if (indicator && bar) {
      const elRect = el.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      
      // Calculamos la posición y el tamaño basándonos en la altura real
      const top = elRect.top - barRect.top;
      const height = elRect.height;
      
      indicator.style.opacity = '1';
      indicator.style.transform = `translateY(${top}px)`;
      indicator.style.height = `${height}px`;
    }
    
    if (window.navigator.vibrate) window.navigator.vibrate(10);
  },
  
  init() {
    document.querySelectorAll('.tab-item').forEach(tab => {
      tab.addEventListener('click', () => {
        this.setActiveTab(tab);
      });
    });
    
    // Inicializar el indicador en la opción activa al cargar
    const activeTab = document.querySelector('.tab-item.active');
    if (activeTab) {
      // Pequeño delay para garantizar que el DOM esté renderizado con sus dimensiones finales
      setTimeout(() => this.setActiveTab(activeTab), 100);
    }
  }
};