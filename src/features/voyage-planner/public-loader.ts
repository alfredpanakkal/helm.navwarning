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
  let loaded = false;

  toggleButton.addEventListener('click', () => {
    if (loaded || loadPromise) return;

    toggleButton.setAttribute('aria-busy', 'true');
    loadPromise = import('./public-entry')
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
