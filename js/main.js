/**
 * Page-level controllers for Home, Services, About Me, and Contact.
 */
(function (global) {
  'use strict';

  async function initHomePage() {
    const U = global.StudioUtils;
    const featuredContainer = document.getElementById('home-featured-products');
    if (!featuredContainer) return;

    try {
      const results = await Promise.all([
        U.fetchJson('data/studio.json'),
        U.fetchJson('data/products.json'),
        U.fetchJson('data/skills.json'),
        U.fetchJson('data/projects.json')
      ]);

      const studioData = results[0];
      const products = (results[1] && results[1].products) || [];
      const skillGroups = (results[2] && results[2].groups) || [];
      const projects = (results[3] && results[3].projects) || [];

      const heroSubEl = document.querySelector('.hero__supporting');
      if (heroSubEl && studioData.studio && studioData.studio.heroSubheadline) {
        heroSubEl.textContent = studioData.studio.heroSubheadline;
      }

      // Hero showcase panel (live products from products.json)
      const showcaseList = document.getElementById('hero-showcase-list');
      if (showcaseList) {
        const highlightApps = products.slice(0, 3);
        showcaseList.innerHTML = highlightApps.length
          ? highlightApps.map(function (app) {
              const status = U.getStatusMeta(app.status);
              return (
                '<a class="showcase-row" href="' + U.escapeHtml(U.resolvePath('pages/product-details.html?id=' + encodeURIComponent(app.id))) + '">' +
                  '<img class="showcase-row__icon" src="' + U.escapeHtml(U.sanitizeUrl(app.logo)) + '" alt="" width="40" height="40" decoding="async">' +
                  '<div class="showcase-row__body">' +
                    '<div class="showcase-row__title">' + U.escapeHtml(app.name) + '</div>' +
                    '<div class="showcase-row__sub">' + U.escapeHtml(app.category) + ' · v' + U.escapeHtml(app.version) + '</div>' +
                  '</div>' +
                  '<span class="badge ' + status.badgeClass + '"><span class="badge__dot"></span>' + U.escapeHtml(status.label) + '</span>' +
                '</a>'
              );
            }).join('')
          : '<div class="showcase-row"><div class="showcase-row__body"><div class="showcase-row__title">No applications published yet</div><div class="showcase-row__sub">New software releases will appear here once published</div></div></div>';
      }

      // Featured Products
      const featured = products.filter(function (p) { return p.featured; }).slice(0, 3);
      featuredContainer.innerHTML = featured.length
        ? featured.map(function (p) { return U.buildProductCardHtml(p); }).join('')
        : '<div class="empty-state" style="grid-column:1/-1;">No applications published yet.</div>';

      // Technology Stack
      const techEl = document.getElementById('home-tech-stack');
      if (techEl) {
        techEl.innerHTML = skillGroups.map(function (group) {
          return (
            '<article class="surface-card skill-group" data-reveal>' +
              '<h3 class="skill-group__title">' + U.escapeHtml(group.category) + '</h3>' +
              '<div class="tag-list" style="margin-top:0.85rem;">' +
                group.items.map(function (item) {
                  return '<span class="pill">' + U.escapeHtml(item.name) + '</span>';
                }).join('') +
              '</div>' +
            '</article>'
          );
        }).join('');
      }

      // Selected Projects
      const projectsEl = document.getElementById('home-selected-projects');
      if (projectsEl) {
        const selected = projects.slice(0, 3);
        projectsEl.innerHTML = selected.length
          ? selected.map(function (proj) {
              const isOngoing = String(proj.status).toLowerCase() === 'ongoing';
              const demo = U.sanitizeUrl(proj.liveDemoUrl);
              const demoAttr = /^https?:\/\//i.test(demo) ? ' target="_blank" rel="noopener noreferrer"' : '';
              return (
                '<article class="surface-card surface-card--interactive illuminated-border project-card" data-reveal>' +
                  '<img class="project-card__thumb" src="' + U.escapeHtml(U.sanitizeUrl(proj.thumbnail)) + '" alt="' + U.escapeHtml(proj.name) + ' preview" width="1600" height="900" loading="lazy" decoding="async">' +
                  '<div class="project-card__body">' +
                    '<div class="project-card__header">' +
                      '<span class="product-card__category" style="margin:0;">' + U.escapeHtml(proj.category) + '</span>' +
                      '<span class="badge ' + (isOngoing ? 'badge--beta' : 'badge--available') + '"><span class="badge__dot"></span>' + U.escapeHtml(proj.status) + '</span>' +
                    '</div>' +
                    '<h3 class="project-card__title">' + U.escapeHtml(proj.name) + '</h3>' +
                    '<p class="project-card__desc">' + U.escapeHtml(proj.description) + '</p>' +
                    (demo ? '<div class="project-card__actions"><a class="btn btn--primary btn--sm" href="' + U.escapeHtml(demo) + '"' + demoAttr + '>' + U.getIconSvg('external') + '<span>Visit Live</span></a><a class="btn btn--secondary btn--sm" href="pages/projects.html">Details</a></div>' : '') +
                  '</div>' +
                '</article>'
              );
            }).join('')
          : '<div class="empty-state" style="grid-column:1/-1;">No projects published yet.</div>';
      }

      // About Preview
      const aboutTextEl = document.getElementById('home-about-text');
      const aboutRoleEl = document.getElementById('home-about-role');
      if (aboutTextEl && studioData.studio) {
        aboutTextEl.textContent = studioData.studio.aboutPreviewText || studioData.about.intro;
      }
      if (aboutRoleEl && studioData.studio) {
        aboutRoleEl.textContent = studioData.studio.founderName + ' — ' + studioData.studio.founderRole;
      }

      U.initRevealObserver();
    } catch (err) {
      featuredContainer.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Unable to load studio data: ' + U.escapeHtml(err.message) + '</div>';
    }
  }

  function setParagraphText(id, text) {
    const el = document.getElementById(id);
    if (!el) return;
    const val = String(text || '').trim();
    el.textContent = val;
    el.hidden = !val;
  }

  function renderMetaList(id, items) {
    const el = document.getElementById(id);
    if (!el) return;
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    el.innerHTML = list.map(function (item) {
      return '<li>' + global.StudioUtils.escapeHtml(item) + '</li>';
    }).join('');
  }

  async function initAboutPage() {
    const U = global.StudioUtils;
    const root = document.getElementById('about-dynamic-root');
    if (!root) return;

    try {
      const results = await Promise.all([
        U.fetchJson('data/studio.json'),
        U.fetchJson('data/skills.json')
      ]);
      const data = results[0];
      const skillsData = results[1];
      const studio = data.studio || {};
      const about = data.about || {};

      const founderName = studio.founderName || '[Your Name]';
      const heroSubtitle = about.heroSubtitle || ((studio.legalLabel || studio.name || '') + (studio.tagline ? ' — ' + studio.tagline : ''));

      setParagraphText('about-hero-subtitle', heroSubtitle);
      document.getElementById('about-founder-name').textContent = founderName;
      const cardNameEl = document.getElementById('about-card-name');
      if (cardNameEl) cardNameEl.textContent = founderName;
      document.getElementById('about-founder-role').textContent = studio.founderRole || '';
      setParagraphText('about-founder-location', studio.location || '');

      setParagraphText('about-intro', about.intro);
      setParagraphText('about-background', about.background);
      setParagraphText('about-journey', about.journey);
      setParagraphText('about-mission', about.mission || about.vision);

      const specializations = Array.isArray(about.specializations) && about.specializations.length
        ? about.specializations
        : (Array.isArray(about.interests) ? about.interests.slice(0, 3) : []);
      const focusAreas = Array.isArray(about.focusAreas) && about.focusAreas.length
        ? about.focusAreas
        : [];
      renderMetaList('about-specializations', specializations);
      renderMetaList('about-focus-areas', focusAreas);

      const photo = document.getElementById('about-profile-photo');
      const avatarFallback = document.getElementById('about-avatar-fallback');
      const rawPhoto = String(studio.profilePhoto || '').trim();
      const hasCustomPhoto = Boolean(rawPhoto) && !/profile-placeholder\.svg$/i.test(rawPhoto);
      if (photo && avatarFallback && hasCustomPhoto) {
        photo.src = U.sanitizeUrl(rawPhoto);
        photo.hidden = false;
        avatarFallback.hidden = true;
        photo.onerror = function () {
          photo.hidden = true;
          avatarFallback.hidden = false;
        };
      } else if (photo && avatarFallback) {
        photo.hidden = true;
        avatarFallback.hidden = false;
      }

      const interestsEl = document.getElementById('about-interests');
      if (interestsEl && Array.isArray(about.interests)) {
        interestsEl.innerHTML = about.interests.map(function (item) {
          return '<span class="pill">' + U.escapeHtml(item) + '</span>';
        }).join('');
      }

      const defaultIcons = ['target', 'award', 'globe'];
      const philEl = document.getElementById('about-philosophy');
      if (philEl && Array.isArray(about.philosophy)) {
        philEl.innerHTML = about.philosophy.map(function (p, idx) {
          const iconName = p.icon || defaultIcons[idx % defaultIcons.length];
          return (
            '<article class="surface-card surface-card--interactive illuminated-border about-value-card" data-reveal>' +
              '<div class="about-value-card__icon" aria-hidden="true">' + U.getIconSvg(iconName) + '</div>' +
              '<h3 class="about-value-card__title">' + U.escapeHtml(p.title) + '</h3>' +
              '<p class="about-value-card__desc">' + U.escapeHtml(p.description) + '</p>' +
            '</article>'
          );
        }).join('');
      }

      const storyEl = document.getElementById('about-story-grid');
      if (storyEl) {
        const storyParas = Array.isArray(about.story) && about.story.length
          ? about.story.filter(Boolean)
          : [about.background, about.journey].filter(Boolean);
        const mid = Math.ceil(storyParas.length / 2);
        const leftCol = storyParas.slice(0, mid);
        const rightCol = storyParas.slice(mid);
        storyEl.innerHTML =
          '<div class="about-story-col">' +
            leftCol.map(function (para) { return '<p>' + U.escapeHtml(para) + '</p>'; }).join('') +
          '</div>' +
          '<div class="about-story-col">' +
            rightCol.map(function (para) { return '<p>' + U.escapeHtml(para) + '</p>'; }).join('') +
          '</div>';
      }

      const skillsEl = document.getElementById('about-skills-grid');
      if (skillsEl && Array.isArray(skillsData.groups)) {
        skillsEl.innerHTML = skillsData.groups.map(function (grp) {
          return (
            '<article class="surface-card skill-group" data-reveal>' +
              '<h3 class="skill-group__title">' + U.escapeHtml(grp.category) + '</h3>' +
              '<p class="skill-group__desc">' + U.escapeHtml(grp.description) + '</p>' +
              '<div class="skill-items">' +
                grp.items.map(function (skill) {
                  return (
                    '<div class="skill-item">' +
                      '<div>' +
                        '<div class="skill-item__name">' + U.escapeHtml(skill.name) + '</div>' +
                        (skill.note ? '<div class="skill-item__note">' + U.escapeHtml(skill.note) + '</div>' : '') +
                      '</div>' +
                      '<span class="badge">' + U.escapeHtml(skill.focus || 'Skill') + '</span>' +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
            '</article>'
          );
        }).join('');
      }

      const eduEl = document.getElementById('about-education-list');
      if (eduEl && Array.isArray(about.education)) {
        eduEl.innerHTML = about.education.map(function (ed) {
          return (
            '<article class="surface-card" style="padding:1.35rem;">' +
              '<div style="display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:0.4rem;">' +
                '<h3 style="margin:0;font-size:1.06rem;">' + U.escapeHtml(ed.degree) + '</h3>' +
                '<span class="badge mono">' + U.escapeHtml(ed.period) + '</span>' +
              '</div>' +
              '<div style="color:var(--accent);font-size:0.9rem;margin-bottom:0.4rem;">' + U.escapeHtml(ed.institution) + '</div>' +
              '<p style="margin:0;color:var(--text-secondary);font-size:0.9rem;">' + U.escapeHtml(ed.details) + '</p>' +
            '</article>'
          );
        }).join('');
      }

      const achEl = document.getElementById('about-achievements-list');
      if (achEl && Array.isArray(about.achievements)) {
        achEl.innerHTML = about.achievements.map(function (ach) {
          return (
            '<article class="surface-card" style="padding:1.35rem;">' +
              '<div style="display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:0.4rem;">' +
                '<h3 style="margin:0;font-size:1.06rem;">' + U.escapeHtml(ach.title) + '</h3>' +
                '<span class="badge mono">' + U.escapeHtml(ach.year) + '</span>' +
              '</div>' +
              '<div style="color:var(--accent);font-size:0.9rem;margin-bottom:0.4rem;">' + U.escapeHtml(ach.issuer) + '</div>' +
              '<p style="margin:0;color:var(--text-secondary);font-size:0.9rem;">' + U.escapeHtml(ach.description) + '</p>' +
            '</article>'
          );
        }).join('');
      }

      U.initRevealObserver();
    } catch (_) {
      const introEl = document.getElementById('about-intro');
      if (introEl && !introEl.textContent.trim()) {
        introEl.textContent = 'Just an IT developer passionate about building things that matter. Exploring code, creating applications, and experimenting with technology. Always curious.';
      }
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initHomePage();
    initAboutPage();
  });
})(window);
