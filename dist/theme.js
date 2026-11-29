(() => {
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let preference;
  try { preference = localStorage.getItem('sol-theme'); } catch {}
  if (!['light', 'dark'].includes(preference)) preference = null;
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101b20' : '#f7f8f4');
    const button = document.getElementById('theme-toggle');
    if (button) {
      button.textContent = theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối';
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      button.setAttribute('aria-label', 'Chế độ tối');
    }
  }
  apply(preference || (system.matches ? 'dark' : 'light'));
  system.addEventListener('change', event => {
    if (!preference) apply(event.matches ? 'dark' : 'light');
  });
  document.addEventListener('DOMContentLoaded', () => {
    apply(document.documentElement.dataset.theme);
    document.getElementById('theme-toggle').addEventListener('click', () => {
      preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('sol-theme', preference); } catch {}
      apply(preference);
    });
  });
})();

(() => {
  const key = 'sol-share-activity';
  function enabled() {
    try { return localStorage.getItem(key) === 'yes'; } catch { return false; }
  }
  globalThis.recordSolarActivity = (event, coords) => {
    if (!enabled()) return;
    const data = { event };
    if (coords) {
      data.latitude = Number(coords.latitude.toFixed(2));
      data.longitude = Number(coords.longitude.toFixed(2));
    }
    fetch('/api/activity', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data) }).catch(() => {});
  };
})();
