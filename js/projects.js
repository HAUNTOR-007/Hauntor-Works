/**
 * Projects / Portfolio showcase page controller with status/category filters & preview modal.
 */
(function (global) {
  'use strict';

  async function initProjectsPage() {
    const U = global.StudioUtils;
    const F = global.StudioFilters;
    const grid = document.getElementById('projects-grid');
    if (!grid) return;

    try {
      const data = await U.fetchJson('data/projects.json');
      const projects = Array.isArray(data.projects) ? data.projects : [];
      const searchInput = document.getElementById('project-search');
      const statusTabs = document.getElementById('project-status-tabs');
      const categorySelect = document.getElementById('project-category-select');
      let activeStatus = 'All';

      if (categorySelect) {
        const categories = Array.from(new Set(projects.map(function (p) { return p.category; }).filter(Boolean)));
        categories.forEach(function (cat) {
          const opt = document.createElement('option');
          opt.value = cat;
          opt.textContent = 'Category: ' + cat;
          categorySelect.appendChild(opt);
        });
      }

      let lastProjectOpener = null;
      let hasRenderedProjects = false;

      function renderModal(project, opener) {
        const modal = document.getElementById('project-preview-modal');
        if (!modal) return;
        if (opener) lastProjectOpener = opener;
        const body = document.getElementById('project-modal-body');
        const title = document.getElementById('project-modal-title');
        title.textContent = project.name;
        const shots = Array.isArray(project.screenshots) ? project.screenshots : [];
        const gh = U.sanitizeUrl(project.githubUrl);
        const demo = U.sanitizeUrl(project.liveDemoUrl);

        const isExtDemo = /^https?:\/\//i.test(demo);
        const demoAttr = isExtDemo ? ' target="_blank" rel="noopener noreferrer"' : '';

        body.innerHTML =
          '<p style="margin:0 0 1rem;color:var(--text-secondary);">' + U.escapeHtml(project.description) + '</p>' +
          '<div class="tag-list" style="margin-bottom:1.25rem;">' +
            (project.technologies || []).map(function (t) { return '<span class="pill">' + U.escapeHtml(t) + '</span>'; }).join('') +
          '</div>' +
          '<div style="display:grid;gap:1rem;margin-bottom:1.25rem;">' +
            shots.map(function (s) {
              return '<img src="' + U.escapeHtml(U.sanitizeUrl(s)) + '" alt="' + U.escapeHtml(project.name) + ' screenshot" width="1600" height="900" style="width:100%;height:auto;border-radius:var(--radius-sm);border:1px solid var(--border);" loading="lazy" decoding="async">';
            }).join('') +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:0.75rem;">' +
            (gh ? '<a class="btn btn--secondary btn--sm" href="' + U.escapeHtml(gh) + '" target="_blank" rel="noopener noreferrer">' + U.getIconSvg('github') + '<span>GitHub Repository</span></a>' : '') +
            (demo ? '<a class="btn btn--primary btn--sm" href="' + U.escapeHtml(demo) + '"' + demoAttr + '>' + U.getIconSvg('external') + '<span>Open Live Site</span></a>' : '') +
          '</div>';

        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        const closeBtnEl = document.getElementById('project-modal-close');
        if (closeBtnEl) closeBtnEl.focus();
      }

      function draw() {
        const filtered = F.filterProjects(projects, {
          query: searchInput ? searchInput.value : '',
          status: activeStatus,
          category: categorySelect ? categorySelect.value : 'All'
        });

        if (!filtered.length) {
          grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">' +
            (projects.length ? 'No projects matched the selected status or filter criteria.' : 'No projects published yet.') +
            '</div>';
          return;
        }

        grid.innerHTML = filtered.map(function (proj) {
          const isOngoing = String(proj.status).toLowerCase() === 'ongoing';
          const gh = U.sanitizeUrl(proj.githubUrl);
          const demo = U.sanitizeUrl(proj.liveDemoUrl);
          const isExtDemo = /^https?:\/\//i.test(demo);
          const demoAttr = isExtDemo ? ' target="_blank" rel="noopener noreferrer"' : '';
          const thumb = U.sanitizeUrl(proj.thumbnail) || U.resolvePath('assets/screenshots/project-showcase-1.svg');

          return (
            '<article class="surface-card surface-card--interactive illuminated-border project-card" data-reveal>' +
              '<img class="project-card__thumb" src="' + U.escapeHtml(thumb) + '" alt="' + U.escapeHtml(proj.name) + ' preview" width="1600" height="900" loading="lazy" decoding="async">' +
              '<div class="project-card__body">' +
                '<div class="project-card__header">' +
                  '<span class="product-card__category" style="margin:0;">' + U.escapeHtml(proj.category) + '</span>' +
                  '<span class="badge ' + (isOngoing ? 'badge--beta' : 'badge--available') + '"><span class="badge__dot"></span>' + U.escapeHtml(proj.status) + '</span>' +
                '</div>' +
                '<h2 class="project-card__title">' + U.escapeHtml(proj.name) + '</h2>' +
                '<p class="project-card__desc">' + U.escapeHtml(proj.description) + '</p>' +
                '<div class="tag-list">' +
                  (proj.technologies || []).map(function (tech) { return '<span class="pill">' + U.escapeHtml(tech) + '</span>'; }).join('') +
                '</div>' +
                '<div class="project-card__actions">' +
                  '<button type="button" class="btn btn--secondary btn--sm" data-open-project="' + U.escapeHtml(proj.id) + '">Screenshots &amp; Info</button>' +
                  (gh ? '<a class="btn btn--ghost btn--sm" href="' + U.escapeHtml(gh) + '" target="_blank" rel="noopener noreferrer">' + U.getIconSvg('github') + '<span>GitHub</span></a>' : '') +
                  (demo ? '<a class="btn btn--primary btn--sm" href="' + U.escapeHtml(demo) + '"' + demoAttr + '>' + U.getIconSvg('external') + '<span>Visit Live</span></a>' : '') +
                '</div>' +
              '</div>' +
            '</article>'
          );
        }).join('');

        U.initRevealObserver({ immediate: hasRenderedProjects });
        hasRenderedProjects = true;
      }

      if (statusTabs) {
        statusTabs.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-status]');
          if (!btn) return;
          activeStatus = btn.getAttribute('data-status');
          statusTabs.querySelectorAll('.chip-btn').forEach(function (b) {
            b.classList.toggle('is-active', b === btn);
          });
          draw();
        });
      }

      grid.addEventListener('click', function (e) {
        const trigger = e.target.closest('[data-open-project]');
        if (!trigger) return;
        const proj = projects.find(function (p) { return p.id === trigger.getAttribute('data-open-project'); });
        if (proj) renderModal(proj, trigger);
      });

      const modal = document.getElementById('project-preview-modal');
      const closeBtn = document.getElementById('project-modal-close');
      if (modal && closeBtn) {
        const closeModal = function () {
          modal.classList.remove('is-open');
          modal.setAttribute('aria-hidden', 'true');
          document.body.style.overflow = '';
          if (lastProjectOpener && typeof lastProjectOpener.focus === 'function') {
            lastProjectOpener.focus();
            lastProjectOpener = null;
          }
        };
        closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', function (e) {
          if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
        });
      }

      draw();
      if (searchInput) searchInput.addEventListener('input', U.debounce(draw, 90));
      if (categorySelect) categorySelect.addEventListener('change', draw);
    } catch (err) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Unable to load projects: ' + U.escapeHtml(err.message) + '</div>';
    }
  }

  document.addEventListener('DOMContentLoaded', initProjectsPage);
})(window);
