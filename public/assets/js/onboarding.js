/* First-visit guide for the public NAVAREA portal. No framework or dependencies. */
(function () {
  'use strict';

  var STORAGE_KEY = 'hw-navarea-onboarding-v1';
  var steps = [
    {
      eyebrow: 'START HERE',
      title: 'Warnings in one place',
      body: 'HELM.WARNING collects public NAVAREA warning information in one map and searchable register. Use it to review the warnings held across the 21 regions.',
      note: 'This is a supplementary review tool, not an official Maritime Safety Information service.',
      manualLink: true,
      manualHref: '/manual#quick-start'
    },
    {
      eyebrow: 'CHOOSE A REGION',
      title: 'Focus on a NAVAREA',
      body: 'Use the NAVAREA selector above the map to choose one of the 21 regions. Select All NAVAREAs to return to the global view. The Data Bank also has a directory of regional pages.',
      note: 'Region selection filters the warnings shown. It does not confirm that the source data is complete.',
      manualLink: true,
      manualHref: '/manual#regions'
    },
    {
      eyebrow: 'READ THE MAP',
      title: 'Open a warning',
      body: 'Marker shape indicates the main hazard category; marker colour indicates severity. A warning may be shown as a point, circle, line or shaded area. Select a marker to open its details.',
      note: 'The plotted shape is an interpretation of available warning data. Some warnings have no usable geometry and will not appear as map markers.',
      manualLink: true,
      manualHref: '/manual#symbols'
    },
    {
      eyebrow: 'SEARCH THE REGISTER',
      title: 'Use the Data Bank',
      body: 'Open Data Bank from the main navigation. Search by warning number, place or bulletin text, then filter by NAVAREA, severity or category. Select a record to inspect its details.',
      note: 'A warning can appear in the register without a map shape. Bulletin text may also be incomplete while it is being retrieved.',
      manualLink: true,
      manualHref: '/manual#data-bank'
    },
    {
      eyebrow: 'VERIFY BEFORE USE',
      title: 'Check the original warning',
      body: 'Check the warning number, issuing coordinator, issue and validity information, status, coordinates and complete original bulletin. Confirm the latest version through the official broadcasts and onboard sources used by your vessel.',
      note: 'HELM.WARNING does not replace NAVTEX, SafetyNET, ECDIS, approved publications or the Master\'s judgment.',
      manualLink: true,
      manualHref: '/manual#safety'
    }
  ];

  function init() {
    if (document.documentElement.classList.contains('map-embed')) return;

    var modal = document.getElementById('navareaOnboarding');
    if (!modal) return;

    var title = modal.querySelector('#navareaOnboardingTitle');
    var eyebrow = modal.querySelector('#navareaOnboardingEyebrow');
    var body = modal.querySelector('#navareaOnboardingBody');
    var note = modal.querySelector('#navareaOnboardingNote');
    var manualLink = modal.querySelector('#navareaOnboardingManualLink');
    var count = modal.querySelector('#navareaOnboardingCount');
    var progress = modal.querySelector('#navareaOnboardingProgress');
    var back = modal.querySelector('[data-onboarding-back]');
    var next = modal.querySelector('[data-onboarding-next]');
    var skip = modal.querySelector('[data-onboarding-skip]');
    var close = modal.querySelector('[data-onboarding-close]');
    var dots = Array.prototype.slice.call(modal.querySelectorAll('[data-onboarding-step]'));
    var current = 0;
    var returnFocus = null;
    var previousOverflow = '';
    var isOpen = false;

    function hasCompleted() {
      try { return window.localStorage.getItem(STORAGE_KEY) === 'complete'; }
      catch (err) { return false; }
    }

    function markCompleted() {
      try { window.localStorage.setItem(STORAGE_KEY, 'complete'); }
      catch (err) { /* Storage may be unavailable; the guide remains usable this visit. */ }
    }

    function render() {
      var step = steps[current];
      eyebrow.textContent = step.eyebrow;
      title.textContent = step.title;
      body.textContent = step.body;
      note.textContent = step.note;
      if (manualLink) {
        manualLink.hidden = !step.manualLink;
        manualLink.href = step.manualHref || '/manual';
        manualLink.textContent = step.manualLink ? 'Read this step in the User Manual →' : 'Read the User Manual →';
      }
      count.textContent = (current + 1) + ' of ' + steps.length;
      progress.style.width = (((current + 1) / steps.length) * 100) + '%';
      var progressTrack = progress.parentNode;
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(current + 1));
      back.disabled = current === 0;
      next.textContent = current === steps.length - 1 ? 'Finish' : 'Next';
      dots.forEach(function (dot, index) {
        dot.setAttribute('aria-current', index === current ? 'step' : 'false');
      });
    }

    function focusables() {
      return Array.prototype.slice.call(modal.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
        .filter(function (el) { return !el.hidden && el.getAttribute('aria-hidden') !== 'true'; });
    }

    function open() {
      if (isOpen) return;
      returnFocus = document.activeElement;
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      current = 0;
      render();
      modal.hidden = false;
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      isOpen = true;
      close.focus();
    }

    function closeGuide(completed) {
      if (!isOpen) return;
      if (completed) markCompleted();
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      modal.hidden = true;
      document.body.style.overflow = previousOverflow;
      isOpen = false;
      if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
    }

    function advance() {
      if (current < steps.length - 1) {
        current += 1;
        render();
        title.focus();
      } else {
        closeGuide(true);
      }
    }

    function retreat() {
      if (current > 0) {
        current -= 1;
        render();
        next.focus();
      }
    }

    next.addEventListener('click', advance);
    back.addEventListener('click', retreat);
    skip.addEventListener('click', function () { closeGuide(true); });
    close.addEventListener('click', function () { closeGuide(false); });
    if (manualLink) manualLink.addEventListener('click', function () { closeGuide(true); });

    dots.forEach(function (dot) {
      dot.addEventListener('click', function () {
        var index = Number(dot.getAttribute('data-onboarding-step'));
        if (!Number.isInteger(index) || index < 0 || index >= steps.length) return;
        current = index;
        render();
        next.focus();
      });
    });

    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeGuide(false);
    });

    document.addEventListener('keydown', function (event) {
      if (!isOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeGuide(false);
        return;
      }
      if (event.key === 'Tab') {
        var items = focusables();
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
      if (event.key === 'ArrowRight' && !event.altKey && !event.ctrlKey && !event.metaKey) advance();
      if (event.key === 'ArrowLeft' && !event.altKey && !event.ctrlKey && !event.metaKey) retreat();
    });

    var quickGuide = document.getElementById('openNavareaGuide');
    if (quickGuide) quickGuide.addEventListener('click', function () {
      if (typeof window.toggleMoreMenu === 'function') window.toggleMoreMenu(false);
      open();
    });

    if (!hasCompleted()) open();
  }

  function scheduleInit() {
    // Keep the first-visit guide, but let the map/data startup reach an idle
    // opportunity first so the modal setup does not compete with first paint.
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(init, { timeout: 1200 });
    } else {
      window.setTimeout(init, 250);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleInit);
  else scheduleInit();
})();
