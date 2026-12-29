/**
 * Products Catalog page & Dedicated Product Detail page controller.
 */
(function (global) {
  'use strict';

  function renderHighlightGrid(containerId, items, emptyMessage, immediateReveal) {
    const U = global.StudioUtils;
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!items.length) {
      el.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">' + U.escapeHtml(emptyMessage) + '</div>';
      return;
    }
    el.innerHTML = items.map(function (item) {
      return U.buildProductCardHtml(item);
    }).join('');
    U.initRevealObserver({ immediate: Boolean(immediateReveal) });
  }

  async function initCatalogPage() {
    const U = global.StudioUtils;
    const F = global.StudioFilters;
    const catalogGrid = document.getElementById('catalog-products-grid');
    if (!catalogGrid) return;

    try {
      const data = await U.fetchJson('data/products.json');
      const products = Array.isArray(data.products) ? data.products : [];
      const categories = Array.isArray(data.categories) ? data.categories : [];

      const searchInput = document.getElementById('product-search');
      const statusSelect = document.getElementById('product-status-filter');
      const sortSelect = document.getElementById('product-sort-select');
      const chipsWrap = document.getElementById('product-category-chips');
      const countBadge = document.getElementById('catalog-result-count');
      const highlightsWrapper = document.getElementById('catalog-highlights-wrapper');

      let activeCategory = 'All';

      if (chipsWrap) {
        const chipList = ['All'].concat(categories);
        chipsWrap.innerHTML = chipList.map(function (cat) {
          return '<button type="button" class="chip-btn' + (cat === 'All' ? ' is-active' : '') + '" data-category="' + U.escapeHtml(cat) + '">' + U.escapeHtml(cat) + '</button>';
        }).join('');

        chipsWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-category]');
          if (!btn) return;
          activeCategory = btn.getAttribute('data-category');
          chipsWrap.querySelectorAll('.chip-btn').forEach(function (b) {
            b.classList.toggle('is-active', b === btn);
          });
          applyFilters();
        });
      }

      // Render Featured, New Releases, Coming Soon sections
      renderHighlightGrid(
        'featured-products-grid',
        products.filter(function (p) { return p.featured; }).slice(0, 3),
        'No featured products marked yet.'
      );
      renderHighlightGrid(
        'new-releases-grid',
        products.filter(function (p) { return p.newRelease && p.status !== 'coming-soon'; }).slice(0, 3),
        'No recent releases listed.'
      );
      renderHighlightGrid(
        'coming-soon-grid',
        products.filter(function (p) { return p.status === 'coming-soon'; }),
        'No upcoming software announced right now.'
      );

      let hasRenderedCatalog = false;
      function applyFilters() {
        const query = searchInput ? searchInput.value : '';
        const status = statusSelect ? statusSelect.value : 'All';
        const sort = sortSelect ? sortSelect.value : 'featured';

        const isUnfiltered = !query.trim() && activeCategory === 'All' && status === 'All';
        if (highlightsWrapper) {
          highlightsWrapper.style.display = isUnfiltered ? '' : 'none';
        }

        const filtered = F.filterProducts(products, {
          query: query,
          category: activeCategory,
          status: status,
          sort: sort
        });

        if (countBadge) {
          countBadge.textContent = filtered.length + ' ' + (filtered.length === 1 ? 'application' : 'applications');
        }

        renderHighlightGrid(
          'catalog-products-grid',
          filtered,
          'No applications matched your search or selected category.',
          hasRenderedCatalog
        );
        hasRenderedCatalog = true;
      }

      // Check optional URL category query param
      const params = new URLSearchParams(window.location.search);
      const urlCat = params.get('category');
      if (urlCat && categories.indexOf(urlCat) !== -1 && chipsWrap) {
        activeCategory = urlCat;
        chipsWrap.querySelectorAll('.chip-btn').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-category') === urlCat);
        });
      }

      applyFilters();
      if (searchInput) searchInput.addEventListener('input', U.debounce(applyFilters, 90));
      if (statusSelect) statusSelect.addEventListener('change', applyFilters);
      if (sortSelect) sortSelect.addEventListener('change', applyFilters);
    } catch (err) {
      catalogGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Unable to load product catalog: ' + U.escapeHtml(err.message) + '</div>';
    }
  }

  function initScreenshotLightbox(screenshots) {
    const U = global.StudioUtils;
    const modal = document.getElementById('screenshot-lightbox');
    if (!modal || !screenshots.length) return;

    const imgEl = document.getElementById('lightbox-img');
    const captionEl = document.getElementById('lightbox-caption');
    const closeBtn = document.getElementById('lightbox-close');
    const prevBtn = document.getElementById('lightbox-prev');
    const nextBtn = document.getElementById('lightbox-next');
    let currentIdx = 0;
    let lastFocusedEl = null;

    if (prevBtn) prevBtn.hidden = screenshots.length <= 1;
    if (nextBtn) nextBtn.hidden = screenshots.length <= 1;

    function show(index, opener) {
      if (opener) lastFocusedEl = opener;
      currentIdx = (index + screenshots.length) % screenshots.length;
      const item = screenshots[currentIdx];
      imgEl.src = U.sanitizeUrl(item.src);
      imgEl.alt = item.caption || 'Application screenshot';
      captionEl.textContent = (item.caption || 'Screenshot') + ' (' + (currentIdx + 1) + ' / ' + screenshots.length + ')';
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      if (closeBtn) closeBtn.focus();
    }

    function hide() {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
        lastFocusedEl.focus();
        lastFocusedEl = null;
      }
    }

    document.querySelectorAll('[data-screenshot-index]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        show(Number(btn.getAttribute('data-screenshot-index')) || 0, btn);
      });
    });

    if (closeBtn) closeBtn.addEventListener('click', hide);
    if (prevBtn) prevBtn.addEventListener('click', function () { show(currentIdx - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { show(currentIdx + 1); });

    modal.addEventListener('click', function (e) {
      if (e.target === modal) hide();
    });

    document.addEventListener('keydown', function (e) {
      if (!modal.classList.contains('is-open')) return;
      if (e.key === 'Escape') hide();
      if (screenshots.length > 1 && e.key === 'ArrowLeft') show(currentIdx - 1);
      if (screenshots.length > 1 && e.key === 'ArrowRight') show(currentIdx + 1);
    });
  }

  async function initDetailPage() {
    const U = global.StudioUtils;
    const root = document.getElementById('product-detail-root');
    if (!root) return;

    try {
      const params = new URLSearchParams(window.location.search);
      const id = params.get('id') || (window.location.hash ? window.location.hash.slice(1) : '');

      const results = await Promise.all([
        U.fetchJson('data/products.json'),
        U.fetchJson('data/reviews.json'),
        U.fetchJson('data/studio.json')
      ]);
      const products = results[0].products || [];
      const reviews = results[1].reviews || [];
      const studioData = results[2] || {};

      const product = products.find(function (p) { return p.id === id; });

      if (!product) {
        root.innerHTML =
          '<section class="section"><div class="container"><div class="empty-state">' +
            '<h1 style="margin:0 0 0.75rem;color:var(--text-primary);">Application Not Found</h1>' +
            '<p style="margin:0 0 1.5rem;">The requested application could not be found.</p>' +
            '<a class="btn btn--primary" href="products.html">Browse All Applications</a>' +
          '</div></div></section>';
        return;
      }

      // Dynamic SEO title & description update
      document.title = product.name + ' — ' + ((studioData.studio && studioData.studio.name) || 'HAUNTOR WORKS');
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc && product.shortDescription) metaDesc.setAttribute('content', product.shortDescription);

      const status = U.getStatusMeta(product.status);
      const logoSrc = U.sanitizeUrl(product.logo) || U.resolvePath('assets/products/product-desktop-template.svg');
      const downloadUrl = U.sanitizeUrl(product.downloadUrl);
      const githubUrl = U.sanitizeUrl(product.githubUrl);
      const docsUrl = U.sanitizeUrl(product.documentationUrl);
      const isDownloadable = Boolean(downloadUrl) && product.status !== 'coming-soon';
      const dlAttr = /^https?:\/\//i.test(downloadUrl) ? ' target="_blank" rel="noopener noreferrer"' : ' download';

      const screenshots = Array.isArray(product.screenshots) ? product.screenshots : [];
      const features = Array.isArray(product.features) ? product.features : [];
      const osList = Array.isArray(product.supportedOS) ? product.supportedOS : [];
      const installSteps = Array.isArray(product.installationInstructions) ? product.installationInstructions : [];
      const changelog = Array.isArray(product.changelog) ? product.changelog : [];
      const reqMin = (product.systemRequirements && product.systemRequirements.minimum) || [];
      const reqRec = (product.systemRequirements && product.systemRequirements.recommended) || [];

      const downloadCtaHtml = isDownloadable
        ? '<a id="primary-download-btn" class="btn btn--primary btn--lg" style="width:100%;" href="' + U.escapeHtml(downloadUrl) + '"' + dlAttr + '>' +
            U.getIconSvg('download') +
            '<span>Download ' + U.escapeHtml(product.fileFormat || 'Package') + (product.fileSize ? ' (' + U.escapeHtml(product.fileSize) + ')' : '') + '</span>' +
          '</a>'
        : '<button type="button" class="btn btn--secondary btn--lg" style="width:100%;" disabled aria-disabled="true">Release Coming Soon</button>';

      root.innerHTML =
        '<section class="page-hero">' +
          '<div class="container">' +
            '<nav class="breadcrumb" aria-label="Breadcrumb">' +
              '<a href="../index.html">Home</a><span>/</span>' +
              '<a href="products.html">Products</a><span>/</span>' +
              '<span style="color:var(--text-primary);">' + U.escapeHtml(product.name) + '</span>' +
            '</nav>' +
            (product.isTemplatePlaceholder
              ? '<div class="notice-banner" style="margin-bottom:1.5rem;">' + U.getIconSvg('layers') + '<div><strong>Sample Entry:</strong> Update this placeholder entry before publishing.</div></div>'
              : '') +
            '<div class="detail-hero-grid">' +
              '<div>' +
                '<div class="detail-header-card">' +
                  '<img class="detail-logo" src="' + U.escapeHtml(logoSrc) + '" alt="' + U.escapeHtml(product.name) + ' logo" width="76" height="76" decoding="async">' +
                  '<div>' +
                    '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:0.6rem;">' +
                      '<span class="badge ' + status.badgeClass + '"><span class="badge__dot"></span>' + U.escapeHtml(status.label) + '</span>' +
                      '<span class="badge">' + U.escapeHtml(product.category || 'Software') + '</span>' +
                      '<span class="badge mono">v' + U.escapeHtml(product.version || '1.0.0') + '</span>' +
                    '</div>' +
                    '<h1 class="page-hero__title" style="font-size:clamp(1.85rem,3.4vw,2.65rem);">' + U.escapeHtml(product.name) + '</h1>' +
                  '</div>' +
                '</div>' +
                '<p style="font-size:1.05rem;color:var(--text-secondary);margin:0 0 1.25rem;">' + U.escapeHtml(product.fullDescription || product.shortDescription) + '</p>' +
                '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;">' +
                  osList.map(function (os) { return '<span class="pill">' + U.escapeHtml(os) + '</span>'; }).join('') +
                '</div>' +
              '</div>' +
              '<aside class="glass-panel detail-download-panel" aria-label="Download and release specifications">' +
                downloadCtaHtml +
                '<div class="spec-table">' +
                  '<div class="spec-row"><span class="spec-row__key">VERSION</span><span class="spec-row__val mono">' + U.escapeHtml(product.version || '1.0.0') + '</span></div>' +
                  '<div class="spec-row"><span class="spec-row__key">FILE SIZE</span><span class="spec-row__val mono">' + U.escapeHtml(product.fileSize || 'TBA') + '</span></div>' +
                  '<div class="spec-row"><span class="spec-row__key">FORMAT</span><span class="spec-row__val mono">' + U.escapeHtml(product.fileFormat || 'Archive') + '</span></div>' +
                  '<div class="spec-row"><span class="spec-row__key">RELEASE DATE</span><span class="spec-row__val mono">' + U.formatDate(product.releaseDate) + '</span></div>' +
                  '<div class="spec-row"><span class="spec-row__key">SUPPORTED OS</span><span class="spec-row__val">' + U.escapeHtml(osList.join(', ') || 'Cross-Platform') + '</span></div>' +
                '</div>' +
                (docsUrl ? '<div style="display:flex;flex-wrap:wrap;gap:0.65rem;margin-top:1.1rem;"><a class="btn btn--secondary btn--sm" style="flex:1;" href="' + U.escapeHtml(docsUrl) + '" target="_blank" rel="noopener noreferrer">' + U.getIconSvg('external') + '<span>Documentation</span></a></div>' : '') +
              '</aside>' +
            '</div>' +
          '</div>' +
        '</section>' +

        // Screenshots
        '<section class="section">' +
          '<div class="container">' +
            '<div class="section-header"><div><div class="section-eyebrow">Visual Inspection</div><h2 class="section-title" style="font-size:1.75rem;">Product Screenshots</h2></div></div>' +
            (screenshots.length
              ? '<div class="screenshot-grid">' + screenshots.map(function (shot, idx) {
                  return '<button type="button" class="screenshot-thumb" data-screenshot-index="' + idx + '">' +
                    '<img src="' + U.escapeHtml(U.sanitizeUrl(shot.src)) + '" alt="' + U.escapeHtml(shot.caption || product.name + ' screenshot') + '" loading="lazy" decoding="async">' +
                    '<div class="screenshot-thumb__caption">' + U.escapeHtml(shot.caption || 'Click to inspect full resolution') + '</div>' +
                  '</button>';
                }).join('') + '</div>'
              : '<div class="empty-state">No screenshots uploaded yet for this entry.</div>') +
          '</div>' +
        '</section>' +

        // Main Features
        '<section class="section section--bordered section--alt">' +
          '<div class="container">' +
            '<div class="section-header"><div><div class="section-eyebrow">Capabilities</div><h2 class="section-title" style="font-size:1.75rem;">Main Features</h2></div></div>' +
            '<div class="grid-3">' +
              features.map(function (feat) {
                return '<article class="surface-card" style="padding:1.35rem;"><h3 style="margin:0 0 0.5rem;font-family:var(--font-display);font-size:1.08rem;">' + U.escapeHtml(feat.title) + '</h3><p style="margin:0;font-size:0.9rem;color:var(--text-secondary);">' + U.escapeHtml(feat.description) + '</p></article>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>' +

        // System Requirements & Installation Instructions
        '<section class="section section--bordered">' +
          '<div class="container">' +
            '<div class="grid-2">' +
              '<article class="surface-card" style="padding:1.5rem;">' +
                '<div class="section-eyebrow">Hardware &amp; Environment</div>' +
                '<h2 class="section-title" style="font-size:1.5rem;margin-bottom:1.15rem;">System Requirements</h2>' +
                '<h3 style="margin:0 0 0.5rem;font-size:0.92rem;color:var(--accent);font-family:var(--font-mono);text-transform:uppercase;">Minimum</h3>' +
                '<ul class="service-card__list" style="margin-bottom:1.25rem;">' + reqMin.map(function (r) { return '<li>' + U.escapeHtml(r) + '</li>'; }).join('') + '</ul>' +
                '<h3 style="margin:0 0 0.5rem;font-size:0.92rem;color:var(--accent);font-family:var(--font-mono);text-transform:uppercase;">Recommended</h3>' +
                '<ul class="service-card__list">' + reqRec.map(function (r) { return '<li>' + U.escapeHtml(r) + '</li>'; }).join('') + '</ul>' +
              '</article>' +
              '<article class="surface-card" style="padding:1.5rem;">' +
                '<div class="section-eyebrow">Setup Guide</div>' +
                '<h2 class="section-title" style="font-size:1.5rem;margin-bottom:1.15rem;">Installation Instructions</h2>' +
                '<ol style="margin:0;padding-left:1.25rem;display:grid;gap:0.75rem;color:var(--text-secondary);font-size:0.94rem;">' +
                  installSteps.map(function (step) { return '<li>' + U.escapeHtml(step) + '</li>'; }).join('') +
                '</ol>' +
              '</article>' +
            '</div>' +
          '</div>' +
        '</section>' +

        // Changelog
        '<section class="section section--bordered section--alt">' +
          '<div class="container">' +
            '<div class="section-header"><div><div class="section-eyebrow">Release History</div><h2 class="section-title" style="font-size:1.75rem;">Changelog</h2></div></div>' +
            '<div style="display:grid;gap:1rem;">' +
              changelog.map(function (rel) {
                const notes = Array.isArray(rel.changes) ? rel.changes : [];
                return '<article class="surface-card" style="padding:1.35rem;">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-bottom:0.65rem;">' +
                    '<span class="badge badge--available mono">v' + U.escapeHtml(rel.version) + '</span>' +
                    '<span class="mono" style="font-size:0.8rem;color:var(--text-accessible-dim);">' + U.formatDate(rel.date) + '</span>' +
                  '</div>' +
                  '<ul class="service-card__list">' + notes.map(function (c) { return '<li>' + U.escapeHtml(c) + '</li>'; }).join('') + '</ul>' +
                '</article>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>' +

        // Product Reviews Section
        '<section class="section section--bordered" id="product-reviews-section">' +
          '<div class="container" id="reviews-container"></div>' +
        '</section>' +

        // Report a Problem Section (directly below product reviews)
        '<section class="section section--bordered section--alt" id="report-problem-section">' +
          '<div class="container" id="report-problem-container"></div>' +
        '</section>';

      initScreenshotLightbox(screenshots);

      if (global.StudioReviews) {
        global.StudioReviews.renderReviewsSection(
          document.getElementById('reviews-container'),
          product,
          reviews,
          studioData.feedback || {}
        );
        global.StudioReviews.renderReportProblemSection(
          document.getElementById('report-problem-container'),
          product,
          studioData.feedback || {}
        );
      }
    } catch (err) {
      root.innerHTML = '<section class="section"><div class="container"><div class="empty-state">Error loading application details: ' + U.escapeHtml(err.message) + '</div></div></section>';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initCatalogPage();
    initDetailPage();
  });
})(window);
