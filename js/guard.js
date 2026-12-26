/**
 * Client-side preview hardening: deters casual context-menu Inspect,
 * DevTools/view-source keyboard shortcuts, and direct image dragging.
 * Note: Browser-delivered static assets remain accessible via network/curl by browser design.
 */
(function () {
  'use strict';

  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  document.addEventListener('dragstart', function (e) {
    if (e.target && e.target.tagName === 'IMG') {
      e.preventDefault();
    }
  });

  document.addEventListener('keydown', function (e) {
    const key = String(e.key || '').toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    // F12
    if (e.key === 'F12' || e.keyCode === 123) {
      e.preventDefault();
      return false;
    }
    // Ctrl/Cmd + Shift + I / J / C / K / E (DevTools, Inspector & Network)
    if (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K' || key === 'E')) {
      e.preventDefault();
      return false;
    }
    // Mac Option + Cmd + I / J / C
    if (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C')) {
      e.preventDefault();
      return false;
    }
    // Ctrl/Cmd + U (View Source) or Ctrl/Cmd + S (Save Page)
    if (ctrlOrMeta && (key === 'U' || key === 'S')) {
      e.preventDefault();
      return false;
    }
  });
})();
