/**
 * Pure filtering and sorting utilities for Products and Projects catalogs.
 */
(function (global) {
  'use strict';

  function filterProducts(products, criteria) {
    const list = Array.isArray(products) ? products.slice() : [];
    const query = String(criteria.query || '').trim().toLowerCase();
    const category = criteria.category || 'All';
    const status = criteria.status || 'All';
    const sort = criteria.sort || 'featured';

    const filtered = list.filter(function (item) {
      if (category !== 'All' && item.category !== category) return false;
      if (status !== 'All' && String(item.status || '').toLowerCase() !== status) return false;
      if (query) {
        const haystack = [
          item.name,
          item.shortDescription,
          item.fullDescription,
          item.category,
          item.fileFormat,
          Array.isArray(item.supportedOS) ? item.supportedOS.join(' ') : ''
        ].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    filtered.sort(function (a, b) {
      if (sort === 'newest') {
        return String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''));
      }
      if (sort === 'name-asc') {
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      if (sort === 'name-desc') {
        return String(b.name || '').localeCompare(String(a.name || ''));
      }
      // Featured default: featured first, then newest release
      const fDiff = (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      if (fDiff !== 0) return fDiff;
      return String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''));
    });

    return filtered;
  }

  function filterProjects(projects, criteria) {
    const list = Array.isArray(projects) ? projects.slice() : [];
    const query = String(criteria.query || '').trim().toLowerCase();
    const status = criteria.status || 'All';
    const category = criteria.category || 'All';

    return list.filter(function (item) {
      if (status !== 'All' && String(item.status || '').toLowerCase() !== status.toLowerCase()) {
        return false;
      }
      if (category !== 'All' && item.category !== category) {
        return false;
      }
      if (query) {
        const haystack = [
          item.name,
          item.description,
          item.category,
          Array.isArray(item.technologies) ? item.technologies.join(' ') : ''
        ].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  global.StudioFilters = {
    filterProducts: filterProducts,
    filterProjects: filterProjects
  };
})(window);
