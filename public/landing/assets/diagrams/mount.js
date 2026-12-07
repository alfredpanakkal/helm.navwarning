const nodes = [...document.querySelectorAll('[data-diagram]')];

if (nodes.length) {
  let started = false;

  const loadDiagram = async () => {
    if (started) return;
    started = true;

    try {
      const { default: diagram } = await import('./diagram.js');
      await diagram.auto(document);
    } catch (error) {
      console.error('[Helm.Warning] Diagram failed to load', error);
      for (const node of nodes) {
        if (!node.textContent.trim()) {
          const fallback = document.createElement('p');
          fallback.className = 'dg__fallback';
          fallback.textContent =
            'Coordinator feeds from UKHO, IHM Spain, NGA, INHD, AMSA and JCG flow through ingestion into the live map.';
          node.replaceChildren(fallback);
        }
      }
    }
  };

  if (!('IntersectionObserver' in window)) {
    void loadDiagram();
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void loadDiagram();
        }
      },
      { rootMargin: '480px 0px' }
    );

    nodes.forEach((node) => observer.observe(node));
  }
}
