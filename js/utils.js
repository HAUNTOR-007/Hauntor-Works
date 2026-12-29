/**
 * Shared utilities, sanitization, icon SVGs, and unified card builders.
 */
(function (global) {
  'use strict';

  function getSiteRoot() {
    const meta = document.querySelector('meta[name="site-root"]');
    return meta ? meta.getAttribute('content').replace(/\/+$/, '') : '.';
  }

  function resolvePath(path) {
    if (!path) return '';
    const trimmed = String(path).trim();
    if (/^(https?:\/\/|mailto:|tel:|data:image\/|blob:)/i.test(trimmed)) {
      return trimmed;
    }
    const clean = trimmed.replace(/^(\.\/|\/)+/, '');
    const root = getSiteRoot();
    return root === '.' ? './' + clean : root + '/' + clean;
  }

  function sanitizeUrl(url) {
    if (!url) return '';
    const trimmed = String(url).trim();
    if (/^(javascript|vbscript|data:text\/html):/i.test(trimmed)) {
      return '';
    }
    if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
      return trimmed;
    }
    // Relative safe paths
    if (/^[a-zA-Z0-9._\-\/?=&#%+]+$/.test(trimmed)) {
      return resolvePath(trimmed);
    }
    return '';
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const jsonPromiseCache = Object.create(null);

  function fetchJson(relPath, options) {
    const cleanKey = String(relPath || '').replace(/^(\.\/|\/)+/, '');
    const opts = options || {};
    const fallbackStore = global.__STUDIO_DATA__ || null;

    if (window.location.protocol === 'file:' && fallbackStore && Object.prototype.hasOwnProperty.call(fallbackStore, cleanKey)) {
      return Promise.resolve(JSON.parse(JSON.stringify(fallbackStore[cleanKey])));
    }

    if (!opts.fresh && jsonPromiseCache[cleanKey]) {
      return jsonPromiseCache[cleanKey];
    }

    const url = resolvePath(relPath);
    const reqPromise = (async function () {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error('Failed to load ' + relPath + ' (' + res.status + ')');
        }
        return await res.json();
      } catch (err) {
        delete jsonPromiseCache[cleanKey];
        if (fallbackStore && Object.prototype.hasOwnProperty.call(fallbackStore, cleanKey)) {
          return JSON.parse(JSON.stringify(fallbackStore[cleanKey]));
        }
        throw err;
      }
    })();

    if (!opts.fresh) {
      jsonPromiseCache[cleanKey] = reqPromise;
    }
    return reqPromise;
  }

  function debounce(fn, waitMs) {
    let timer = null;
    const delay = Number(waitMs) || 100;
    return function () {
      const ctx = this;
      const args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(ctx, args);
      }, delay);
    };
  }

  function formatDate(isoStr) {
    if (!isoStr) return 'TBA';
    const parsed = new Date(isoStr + (isoStr.length === 10 ? 'T00:00:00' : ''));
    if (Number.isNaN(parsed.getTime())) return escapeHtml(isoStr);
    return parsed.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  function getStatusMeta(status) {
    const norm = String(status || 'available').toLowerCase();
    if (norm === 'beta') return { label: 'Beta', badgeClass: 'badge--beta' };
    if (norm === 'coming-soon') return { label: 'Coming Soon', badgeClass: 'badge--coming-soon' };
    if (norm === 'archived') return { label: 'Archived', badgeClass: 'badge--coming-soon' };
    return { label: 'Available', badgeClass: 'badge--available' };
  }

  const ICONS = {
    download: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    arrowRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>',
    external: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    github: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0.5C5.37 0.5 0 5.87 0 12.5C0 17.81 3.44 22.3 8.21 23.89C8.81 24 9.03 23.63 9.03 23.31C9.03 23.02 9.02 22.07 9.01 21.05C5.67 21.78 4.97 19.63 4.97 19.63C4.42 18.25 3.64 17.88 3.64 17.88C2.55 17.14 3.72 17.15 3.72 17.15C4.92 17.24 5.56 18.38 5.56 18.38C6.63 20.21 8.37 19.68 9.06 19.37C9.17 18.6 9.48 18.07 9.82 17.77C7.15 17.47 4.35 16.44 4.35 11.84C4.35 10.53 4.82 9.46 5.59 8.62C5.46 8.32 5.05 7.09 5.71 5.42C5.71 5.42 6.72 5.1 9.01 6.65C9.97 6.38 11 6.25 12.02 6.24C13.04 6.25 14.07 6.38 15.03 6.65C17.32 5.1 18.33 5.42 18.33 5.42C18.99 7.09 18.58 8.32 18.45 8.62C19.22 9.46 19.69 10.53 19.69 11.84C19.69 16.45 16.88 17.46 14.2 17.76C14.63 18.13 15.01 18.86 15.01 19.99C15.01 21.6 15 22.9 15 23.31C15 23.63 15.22 24.01 15.83 23.89C20.58 22.3 24 17.81 24 12.5C24 5.87 18.63 0.5 12 0.5Z"/></svg>',
    layers: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    globe: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    smartphone: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
    monitor: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    database: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
    compass: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
    zap: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    terminal: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    starFilled: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    starEmpty: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    mail: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
    shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    target: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
    award: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>',
    user: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    code: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>'
  };

  function getIconSvg(name) {
    return ICONS[name] || ICONS.layers;
  }

  function renderStars(rating) {
    const clamped = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    let html = '<span class="stars-row" aria-label="' + clamped + ' out of 5 stars">';
    for (let i = 1; i <= 5; i += 1) {
      html += i <= clamped ? ICONS.starFilled : ICONS.starEmpty;
    }
    html += '</span>';
    return html;
  }

  let toastTimer = null;
  function showToast(message) {
    let el = document.getElementById('studio-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'studio-toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2800);
  }

  async function copyToClipboard(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast((label || 'Copied') + ' copied to clipboard');
      return true;
    } catch (_) {
      showToast('Copy failed — please copy manually');
      return false;
    }
  }

  let sharedRevealObserver = null;

  function initRevealObserver(options) {
    const opts = options || {};
    const targets = document.querySelectorAll('[data-reveal]:not(.is-revealed)');
    if (!targets.length) return;
    if (opts.immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      targets.forEach(function (el) { el.classList.add('is-revealed'); });
      return;
    }
    document.documentElement.classList.add('reveal-ready');
    if (!sharedRevealObserver) {
      sharedRevealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            sharedRevealObserver.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -40px 0px', threshold: 0.06 });
    }

    targets.forEach(function (el) {
      if (el.getAttribute('data-reveal-bound')) return;
      el.setAttribute('data-reveal-bound', '1');
      sharedRevealObserver.observe(el);
    });
  }

  /**
   * Unified Product Card renderer shared across Home, Catalog, and CMS Preview.
   */
  function buildProductCardHtml(product, options) {
    const opts = options || {};
    const status = getStatusMeta(product.status);
    const detailUrl = opts.previewMode
      ? '#preview-detail'
      : resolvePath('pages/product-details.html?id=' + encodeURIComponent(product.id));
    const downloadUrl = sanitizeUrl(product.downloadUrl);
    const logoSrc = sanitizeUrl(product.logo) || resolvePath('assets/products/product-desktop-template.svg');
    const osText = Array.isArray(product.supportedOS) && product.supportedOS.length
      ? product.supportedOS.slice(0, 2).join(', ')
      : 'Cross-Platform';
    const isDownloadable = Boolean(downloadUrl) && product.status !== 'coming-soon';

    const downloadAttr = /^https?:\/\//i.test(downloadUrl) ? ' target="_blank" rel="noopener noreferrer"' : ' download';
    const downloadBtn = isDownloadable
      ? '<a class="btn btn--primary btn--sm" href="' + escapeHtml(downloadUrl) + '"' + downloadAttr + '>' + getIconSvg('download') + '<span>Download</span></a>'
      : '<button type="button" class="btn btn--secondary btn--sm" disabled aria-disabled="true">Coming Soon</button>';

    return (
      '<article class="surface-card surface-card--interactive illuminated-border product-card" data-reveal>' +
        '<div class="product-card__top">' +
          '<img class="product-card__logo" src="' + escapeHtml(logoSrc) + '" alt="' + escapeHtml(product.name) + ' icon" width="52" height="52" loading="lazy" decoding="async">' +
          '<div class="product-card__badges">' +
            '<span class="badge ' + status.badgeClass + '"><span class="badge__dot"></span>' + escapeHtml(status.label) + '</span>' +
            (product.isTemplatePlaceholder ? '<span class="badge badge--template">Sample</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="product-card__category">' + escapeHtml(product.category || 'Software') + '</div>' +
        '<h3 class="product-card__title">' + escapeHtml(product.name) + '</h3>' +
        '<p class="product-card__desc">' + escapeHtml(product.shortDescription) + '</p>' +
        '<div class="product-card__meta">' +
          '<div><span class="product-card__meta-label">Version</span><span class="product-card__meta-val mono">' + escapeHtml(product.version || '1.0.0') + '</span></div>' +
          '<div><span class="product-card__meta-label">Platform</span><span class="product-card__meta-val">' + escapeHtml(osText) + '</span></div>' +
        '</div>' +
        '<div class="product-card__actions">' +
          (opts.hideDownload ? '' : downloadBtn) +
          '<a class="btn btn--secondary btn--sm" href="' + escapeHtml(detailUrl) + '"><span>View Details</span>' + getIconSvg('arrowRight') + '</a>' +
        '</div>' +
      '</article>'
    );
  }

  global.StudioUtils = {
    getSiteRoot: getSiteRoot,
    resolvePath: resolvePath,
    sanitizeUrl: sanitizeUrl,
    escapeHtml: escapeHtml,
    fetchJson: fetchJson,
    debounce: debounce,
    formatDate: formatDate,
    getStatusMeta: getStatusMeta,
    getIconSvg: getIconSvg,
    renderStars: renderStars,
    showToast: showToast,
    copyToClipboard: copyToClipboard,
    initRevealObserver: initRevealObserver,
    buildProductCardHtml: buildProductCardHtml
  };
})(window);
