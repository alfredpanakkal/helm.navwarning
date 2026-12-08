/**
 * Load the optional voyage-planning feature only when a visitor opens it.
 *
 * The public map and warning data remain independent of this module. Once the
 * feature is loaded, replay the first click so the feature's own listener opens
 * the planner without duplicating its UI behavior here.
 */
const toggleButton = document.getElementById('btnVoyagePlanner');

if (toggleButton) {
  let loadPromise: Promise<void> | null = null;
  let stylesheetPromise: Promise<void> | null = null;
  let loaded = false;

  function loadStylesheet(): Promise<void> {
    if (stylesheetPromise) return stylesheetPromise;

    stylesheetPromise = new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/assets/css/voyage-planner.css';
      link.dataset.voyagePlannerStyles = 'true';
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        stylesheetPromise = null;
        reject(new Error('Voyage Planner styles could not be loaded.'));
      };
      document.head.appendChild(link);
    });

    return stylesheetPromise;
  }

  toggleButton.addEventListener('click', () => {
    if (loaded || loadPromise) return;

    toggleButton.setAttribute('aria-busy', 'true');
    loadPromise = loadStylesheet()
      .then(() => import('./public-entry'))
      .then(() => {
        loaded = true;
        toggleButton.removeAttribute('aria-busy');
        toggleButton.click();
      })
      .catch((error: unknown) => {
        loadPromise = null;
        toggleButton.removeAttribute('aria-busy');
        console.error('Voyage Planner could not be loaded.', error);
      });
  });
}
