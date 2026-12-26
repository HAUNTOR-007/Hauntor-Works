/**
 * Sticky frosted navigation behavior, active state indicator, mobile drawer,
 * and dynamic brand/footer hydration from studio.json.
 */
(function (global) {
  'use strict';

  function initHeaderScroll(header) {
    if (!header) return;
    function update() {
      header.classList.toggle('is-scrolled', window.scrollY > 12);
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  function initMobileMenu() {
    const toggle = document.getElementById('mobile-menu-toggle');
    const drawer = document.getElementById('mobile-nav-drawer');
    if (!toggle || !drawer) return;

    function setOpen(open) {
      drawer.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      drawer.setAttribute('aria-hidden', String(!open));
      document.body.style.overflow = open ? 'hidden' : '';
    }

    toggle.addEventListener('click', function () {
      const isOpen = drawer.classList.contains('is-open');
      setOpen(!isOpen);
    });

    drawer.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    const desktopMq = window.matchMedia('(min-width: 861px)');
    const handleResize = function (e) {
      if (e.matches && drawer.classList.contains('is-open')) {
        setOpen(false);
      }
    };
    if (typeof desktopMq.addEventListener === 'function') {
      desktopMq.addEventListener('change', handleResize);
    }
  }

  async function hydrateBrandAndSocials() {
    const U = global.StudioUtils;
    if (!U) return;
    try {
      const studioData = await U.fetchJson('data/studio.json');
      const studio = studioData.studio || {};
      const contact = studioData.contact || {};

      document.querySelectorAll('[data-studio-name]').forEach(function (el) {
        if (studio.name) el.textContent = studio.name;
      });
      document.querySelectorAll('[data-studio-sub]').forEach(function (el) {
        if (studio.subLabel) el.textContent = studio.subLabel;
      });
      document.querySelectorAll('[data-studio-tagline]').forEach(function (el) {
        if (studio.tagline) el.textContent = studio.tagline;
      });
      document.querySelectorAll('[data-studio-year]').forEach(function (el) {
        if (studio.copyrightYear) el.textContent = studio.copyrightYear;
      });
      document.querySelectorAll('[data-nav-github]').forEach(function (el) {
        const safe = U.sanitizeUrl(contact.github);
        if (safe) el.setAttribute('href', safe);
      });
      document.querySelectorAll('[data-nav-email]').forEach(function (el) {
        if (contact.email) el.setAttribute('href', 'mailto:' + contact.email);
      });
    } catch (_) {
      // Static markup fallbacks remain intact if offline/unavailable
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initHeaderScroll(document.querySelector('.site-header'));
    initMobileMenu();
    hydrateBrandAndSocials();
    if (global.StudioUtils) {
      global.StudioUtils.initRevealObserver();
    }
  });
})(window);
