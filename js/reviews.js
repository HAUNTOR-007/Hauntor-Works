/**
 * Static product reviews renderer (average rating, 5-star distribution, sorting)
 * and Report-a-Problem pre-filled dispatch workflow (Google Form / mailto / clipboard).
 */
(function (global) {
  'use strict';

  const ISSUE_CATEGORIES = [
    'Installation Problem',
    'Download Problem',
    'Application Crash',
    'Performance Issue',
    'Feature Not Working',
    'UI/UX Problem',
    'Security Concern',
    'Other'
  ];

  function computeRatingStats(reviews) {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    reviews.forEach(function (r) {
      const rating = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 0)));
      counts[rating] += 1;
      sum += rating;
    });
    const total = reviews.length;
    const average = total > 0 ? (sum / total) : 0;
    return { total: total, average: average, counts: counts };
  }

  function sortReviews(reviews, sortBy) {
    const copy = reviews.slice();
    copy.sort(function (a, b) {
      if (sortBy === 'oldest') {
        return String(a.date || '').localeCompare(String(b.date || ''));
      }
      if (sortBy === 'highest') {
        const diff = (Number(b.rating) || 0) - (Number(a.rating) || 0);
        if (diff !== 0) return diff;
        return String(b.date || '').localeCompare(String(a.date || ''));
      }
      // newest default
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    return copy;
  }

  function buildPrefilledFormUrl(baseUrl, paramsMap) {
    const U = global.StudioUtils;
    const cleanBase = U.sanitizeUrl(baseUrl);
    if (!cleanBase || !/^https?:\/\//i.test(cleanBase)) return '';
    try {
      const urlObj = new URL(cleanBase);
      Object.keys(paramsMap).forEach(function (key) {
        if (key && paramsMap[key]) {
          urlObj.searchParams.set(key, paramsMap[key]);
        }
      });
      return urlObj.toString();
    } catch (_) {
      return cleanBase;
    }
  }

  function getStorageKey(productId) {
    return 'hauntor_reviews_' + String(productId || 'default');
  }

  function loadBrowserReviews(productId) {
    try {
      const raw = window.localStorage.getItem(getStorageKey(productId));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveBrowserReview(productId, review) {
    try {
      const existing = loadBrowserReviews(productId);
      existing.unshift(review);
      window.localStorage.setItem(getStorageKey(productId), JSON.stringify(existing.slice(0, 50)));
    } catch (_) {
      // Ignore storage quota/privacy mode restrictions
    }
  }

  function buildRatingBarsHtml(stats, U) {
    let barsHtml = '';
    [5, 4, 3, 2, 1].forEach(function (star) {
      const count = stats.counts[star] || 0;
      const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
      barsHtml += (
        '<div class="rating-bar-row">' +
          '<span>' + star + ' ★</span>' +
          '<div class="rating-bar-track" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + star + ' star percentage">' +
            '<div class="rating-bar-fill" style="width:' + pct + '%"></div>' +
          '</div>' +
          '<span style="text-align:right">' + count + '</span>' +
        '</div>'
      );
    });
    return barsHtml;
  }

  function renderReviewsSection(container, product, allReviews, feedbackConfig) {
    const U = global.StudioUtils;
    if (!container) return;

    const baseReviews = (Array.isArray(allReviews) ? allReviews : []).filter(function (r) {
      return r.productId === product.id;
    });
    const browserReviews = loadBrowserReviews(product.id);
    const productReviews = browserReviews.concat(baseReviews);

    const formUrl = feedbackConfig && feedbackConfig.reviewGoogleFormUrl
      ? buildPrefilledFormUrl(feedbackConfig.reviewGoogleFormUrl, (function () {
          const map = {};
          if (feedbackConfig.reviewFormProductField) {
            map[feedbackConfig.reviewFormProductField] = product.name;
          }
          return map;
        })())
      : '';

    const submissionHtml = formUrl
      ? '<a class="btn btn--secondary btn--sm" href="' + U.escapeHtml(formUrl) + '" target="_blank" rel="noopener noreferrer">' + U.getIconSvg('external') + '<span>Google Form</span></a>'
      : '';

    container.innerHTML =
      '<div class="section-header" style="margin-bottom:1.5rem;">' +
        '<div>' +
          '<div class="section-eyebrow">User Feedback</div>' +
          '<h2 class="section-title" style="font-size:1.75rem;">Ratings &amp; User Comments</h2>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">' +
          '<label for="review-sort-select" class="sr-only">Sort reviews</label>' +
          '<select id="review-sort-select" class="select-control" style="width:auto;min-width:170px;">' +
            '<option value="newest">Sort: Newest</option>' +
            '<option value="oldest">Sort: Oldest</option>' +
            '<option value="highest">Sort: Highest Rated</option>' +
          '</select>' +
          submissionHtml +
        '</div>' +
      '</div>' +
      '<div class="reviews-layout">' +
        '<aside class="glass-panel rating-summary-card">' +
          '<div class="rating-score">' +
            '<span id="rating-summary-score" class="rating-score__num">—</span>' +
            '<div>' +
              '<div id="rating-summary-stars"></div>' +
              '<div id="rating-summary-count" class="form-hint" style="margin-top:0.3rem;">0 reviews</div>' +
            '</div>' +
          '</div>' +
          '<div id="rating-summary-bars" class="rating-bars"></div>' +
          '<div class="form-hint">Share your star rating and review directly for ' + U.escapeHtml(product.name) + '.</div>' +
        '</aside>' +
        '<div style="display:grid;gap:1.25rem;">' +
          '<div id="review-compose-card" class="glass-panel" style="padding:1.35rem;">' +
            '<h3 style="margin:0 0 0.35rem;font-family:var(--font-display);font-size:1.15rem;">Rate &amp; Comment</h3>' +
            '<p style="margin:0 0 1rem;font-size:0.86rem;color:var(--text-secondary);">Select a star rating and share your review for <strong>' + U.escapeHtml(product.name) + '</strong>.</p>' +
            '<form id="review-compose-form" class="form-grid" novalidate>' +
              '<div class="form-field form-field--full">' +
                '<span class="form-label">Your Star Rating</span>' +
                '<div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">' +
                  '<div id="review-star-picker" class="star-picker" role="group" aria-label="Select rating from 1 to 5 stars">' +
                    [1, 2, 3, 4, 5].map(function (n) {
                      return '<button type="button" class="star-picker__btn is-selected" data-star-value="' + n + '" aria-label="Rate ' + n + ' out of 5 stars" aria-pressed="true">' + U.getIconSvg('starFilled') + '</button>';
                    }).join('') +
                  '</div>' +
                  '<span id="review-star-readout" class="mono" style="font-size:0.82rem;color:var(--accent);">5 / 5 Stars</span>' +
                '</div>' +
                '<input type="hidden" id="review-input-rating" value="5">' +
              '</div>' +
              '<div class="form-field">' +
                '<label class="form-label" for="review-input-name">Your Name *</label>' +
                '<input id="review-input-name" class="input-control" type="text" required maxlength="80" placeholder="Display name">' +
              '</div>' +
              '<div class="form-field">' +
                '<label class="form-label" for="review-input-title">Comment Title</label>' +
                '<input id="review-input-title" class="input-control" type="text" maxlength="120" placeholder="Short summary (optional)">' +
              '</div>' +
              '<div class="form-field form-field--full">' +
                '<label class="form-label" for="review-input-comment">Your Comment *</label>' +
                '<textarea id="review-input-comment" class="textarea-control" rows="3" required placeholder="Share your experience, device model, or feedback..."></textarea>' +
              '</div>' +
              '<div class="form-field form-field--full">' +
                '<button type="submit" id="review-post-btn" class="btn btn--primary btn--sm">' + U.getIconSvg('starFilled') + '<span>Post Review</span></button>' +
              '</div>' +
            '</form>' +
          '</div>' +
          '<div id="review-cards-list" class="review-list"></div>' +
        '</div>' +
      '</div>';

    const listEl = document.getElementById('review-cards-list');
    const sortEl = document.getElementById('review-sort-select');
    const scoreEl = document.getElementById('rating-summary-score');
    const starsEl = document.getElementById('rating-summary-stars');
    const countEl = document.getElementById('rating-summary-count');
    const barsEl = document.getElementById('rating-summary-bars');

    function updateSummaryUi() {
      const stats = computeRatingStats(productReviews);
      if (scoreEl) scoreEl.textContent = stats.total > 0 ? stats.average.toFixed(1) : '—';
      if (starsEl) starsEl.innerHTML = U.renderStars(stats.average);
      if (countEl) countEl.textContent = stats.total + ' ' + (stats.total === 1 ? 'review' : 'reviews');
      if (barsEl) barsEl.innerHTML = buildRatingBarsHtml(stats, U);
    }

    function drawList() {
      const sorted = sortReviews(productReviews, sortEl ? sortEl.value : 'newest');
      if (!sorted.length) {
        listEl.innerHTML =
          '<div class="empty-state">' +
            '<p style="margin:0 0 0.5rem;color:var(--text-primary);font-weight:500;">No reviews yet for ' + U.escapeHtml(product.name) + '.</p>' +
            '<p style="margin:0;font-size:0.88rem;">Be the first to share a rating and review above.</p>' +
          '</div>';
        return;
      }
      listEl.innerHTML = sorted.map(function (rev) {
        return (
          '<article class="surface-card review-card">' +
            '<div class="review-card__top">' +
              '<div>' +
                '<span class="review-card__author">' + U.escapeHtml(rev.reviewerName) + '</span>' +
                (rev.isTemplatePlaceholder ? ' <span class="badge badge--template" style="margin-left:0.4rem;">Sample Template</span>' : '') +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:0.75rem;">' +
                U.renderStars(rev.rating) +
                '<span class="review-card__date">' + U.formatDate(rev.date) + '</span>' +
              '</div>' +
            '</div>' +
            '<h3 class="review-card__title">' + U.escapeHtml(rev.title) + '</h3>' +
            '<p class="review-card__body">' + U.escapeHtml(rev.description) + '</p>' +
            (rev.adminReply
              ? '<div class="review-reply">' +
                  '<div class="review-reply__header">' +
                    '<span class="review-reply__author">' + U.escapeHtml(rev.adminReplyAuthor || 'HAUNTOR WORKS') + '</span>' +
                    '<span class="badge">Reply</span>' +
                    (rev.adminReplyDate ? '<span class="review-card__date">' + U.formatDate(rev.adminReplyDate) + '</span>' : '') +
                  '</div>' +
                  '<p class="review-reply__body">' + U.escapeHtml(rev.adminReply) + '</p>' +
                '</div>'
              : '') +
          '</article>'
        );
      }).join('');
    }

    updateSummaryUi();
    drawList();
    if (sortEl) {
      sortEl.addEventListener('change', drawList);
    }

    // Interactive 1-5 star picker & direct comment posting
    const starPicker = document.getElementById('review-star-picker');
    const ratingInput = document.getElementById('review-input-rating');
    const ratingReadout = document.getElementById('review-star-readout');

    function setStarRating(val) {
      const clamped = Math.max(1, Math.min(5, Number(val) || 5));
      if (ratingInput) ratingInput.value = String(clamped);
      if (ratingReadout) ratingReadout.textContent = clamped + ' / 5 Stars';
      if (starPicker) {
        starPicker.querySelectorAll('[data-star-value]').forEach(function (btn) {
          const n = Number(btn.getAttribute('data-star-value'));
          const active = n <= clamped;
          btn.classList.toggle('is-selected', active);
          btn.setAttribute('aria-pressed', String(n === clamped));
        });
      }
    }

    if (starPicker) {
      starPicker.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-star-value]');
        if (btn) setStarRating(btn.getAttribute('data-star-value'));
      });
    }

    const composeForm = document.getElementById('review-compose-form');
    if (composeForm) {
      composeForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const nameEl = document.getElementById('review-input-name');
        const titleEl = document.getElementById('review-input-title');
        const commentEl = document.getElementById('review-input-comment');
        const rating = Number((ratingInput && ratingInput.value) || 5);
        const name = (nameEl.value || '').trim();
        const title = (titleEl.value || '').trim();
        const comment = (commentEl.value || '').trim();

        if (!name || !comment) {
          U.showToast('Please enter your name and comment');
          return;
        }

        const newReview = {
          id: 'rev-' + Date.now(),
          productId: product.id,
          reviewerName: name,
          rating: rating,
          title: title || (rating + ' / 5 Review'),
          description: comment,
          date: new Date().toISOString().slice(0, 10)
        };

        productReviews.unshift(newReview);
        saveBrowserReview(product.id, newReview);
        updateSummaryUi();
        drawList();

        nameEl.value = '';
        titleEl.value = '';
        commentEl.value = '';
        setStarRating(5);
        U.showToast('Review posted');
      });
    }
  }

  function renderReportProblemSection(container, product, feedbackConfig) {
    const U = global.StudioUtils;
    if (!container) return;

    const categoryOptions = ISSUE_CATEGORIES.map(function (cat) {
      return '<option value="' + U.escapeHtml(cat) + '">' + U.escapeHtml(cat) + '</option>';
    }).join('');

    container.innerHTML =
      '<div class="section-header" style="margin-bottom:1.5rem;">' +
        '<div>' +
          '<div class="section-eyebrow">Diagnostics &amp; Bug Reports</div>' +
          '<h2 class="section-title" style="font-size:1.75rem;">Report a Problem</h2>' +
          '<p class="section-subtitle">Encountered a bug, crash, or download issue? Submit a structured issue report via pre-filled email or your configured external report form.</p>' +
        '</div>' +
      '</div>' +
      '<div class="glass-panel" style="padding:1.5rem;">' +
        '<form id="problem-report-form" class="form-grid" novalidate>' +
          '<div class="form-field">' +
            '<label class="form-label" for="report-product">Product Name</label>' +
            '<input class="input-control" id="report-product" name="productName" type="text" readonly value="' + U.escapeHtml(product.name) + '">' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="report-category">Issue Category</label>' +
            '<select class="select-control" id="report-category" name="category" required>' +
              categoryOptions +
            '</select>' +
          '</div>' +
          '<div class="form-field form-field--full">' +
            '<label class="form-label" for="report-title">Problem Title</label>' +
            '<input class="input-control" id="report-title" name="title" type="text" required maxlength="140" placeholder="Concise summary of the issue">' +
          '</div>' +
          '<div class="form-field form-field--full">' +
            '<label class="form-label" for="report-description">Detailed Description</label>' +
            '<textarea class="textarea-control" id="report-description" name="description" rows="4" required placeholder="Include OS version, steps to reproduce, and observed behavior..."></textarea>' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="report-email">Optional Email Address</label>' +
            '<input class="input-control" id="report-email" name="email" type="email" placeholder="Only if you want a follow-up reply">' +
            '<span class="form-hint">Never stored on this static website or displayed publicly.</span>' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="report-attachment">Optional Screenshot / Attachment Note</label>' +
            '<input class="input-control" id="report-attachment" name="attachment" type="file" accept="image/*,.log,.txt">' +
            '<span class="form-hint" id="report-attachment-hint">Attach screenshots directly in your email client or external Google Form upload field.</span>' +
          '</div>' +
          '<div class="form-field form-field--full" style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:0.4rem;">' +
            '<button type="submit" class="btn btn--primary">' + U.getIconSvg('mail') + '<span>Prepare &amp; Submit Report</span></button>' +
            '<button type="button" id="copy-report-btn" class="btn btn--secondary">' + U.getIconSvg('copy') + '<span>Copy Formatted Report</span></button>' +
          '</div>' +
        '</form>' +
        '<div id="report-confirmation" class="notice-banner notice-banner--success" style="display:none;margin-top:1.25rem;" role="status" aria-live="polite"></div>' +
        '<p class="form-hint" style="margin:1rem 0 0;">Zero-Database Guarantee: Problem reports are never saved in a website database. Your submission prepares a pre-filled dispatch strictly to the external channel you choose.</p>' +
      '</div>';

    const form = document.getElementById('problem-report-form');
    const copyBtn = document.getElementById('copy-report-btn');
    const confirmBox = document.getElementById('report-confirmation');
    const fileInput = document.getElementById('report-attachment');
    const fileHint = document.getElementById('report-attachment-hint');

    if (fileInput && fileHint) {
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files[0]) {
          fileHint.textContent = 'Selected file "' + fileInput.files[0].name + '" — please attach this file directly when your email client or Google Form opens (static sites do not upload binaries automatically).';
        }
      });
    }

    function collectReportPayload() {
      const title = document.getElementById('report-title').value.trim();
      const category = document.getElementById('report-category').value;
      const description = document.getElementById('report-description').value.trim();
      const email = document.getElementById('report-email').value.trim();
      const file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0].name : '';
      return {
        productName: product.name,
        version: product.version || 'N/A',
        category: category,
        title: title,
        description: description,
        email: email,
        attachmentName: file
      };
    }

    function formatReportText(payload) {
      return [
        'Product: ' + payload.productName + ' (' + payload.version + ')',
        'Issue Category: ' + payload.category,
        'Title: ' + payload.title,
        'Reply Email (optional): ' + (payload.email || 'Not provided'),
        'Attachment Note: ' + (payload.attachmentName ? payload.attachmentName + ' (attach manually)' : 'None'),
        '',
        'Detailed Description:',
        payload.description
      ].join('\n');
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        const payload = collectReportPayload();
        if (!payload.title || !payload.description) {
          U.showToast('Please enter a problem title and description first');
          return;
        }
        U.copyToClipboard(formatReportText(payload), 'Issue report');
      });
    }

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const payload = collectReportPayload();
        if (!payload.title || !payload.description) {
          U.showToast('Please fill in the problem title and description');
          return;
        }

        const issueFormUrl = feedbackConfig && feedbackConfig.issueGoogleFormUrl
          ? buildPrefilledFormUrl(feedbackConfig.issueGoogleFormUrl, (function () {
              const map = {};
              if (feedbackConfig.issueFormProductField) map[feedbackConfig.issueFormProductField] = payload.productName;
              if (feedbackConfig.issueFormCategoryField) map[feedbackConfig.issueFormCategoryField] = payload.category;
              return map;
            })())
          : '';

        const recipient = (feedbackConfig && feedbackConfig.issueEmailRecipient) || 'support-placeholder@example.com';
        const mailtoHref = 'mailto:' + encodeURIComponent(recipient) +
          '?subject=' + encodeURIComponent('[' + payload.category + '] ' + payload.productName + ': ' + payload.title) +
          '&body=' + encodeURIComponent(formatReportText(payload));

        confirmBox.style.display = 'flex';
        confirmBox.innerHTML =
          '<div>' +
            '<strong>Report Prepared — Ready to Send</strong>' +
            '<p style="margin:0.35rem 0 0.75rem;">No data was stored in a database. Choose your external submission method below' +
            (payload.attachmentName ? ' (remember to attach <code>' + U.escapeHtml(payload.attachmentName) + '</code>)' : '') + ':</p>' +
            '<div style="display:flex;flex-wrap:wrap;gap:0.65rem;">' +
              '<a class="btn btn--primary btn--sm" href="' + U.escapeHtml(mailtoHref) + '">' + U.getIconSvg('mail') + '<span>Open Email Client</span></a>' +
              (issueFormUrl ? '<a class="btn btn--secondary btn--sm" href="' + U.escapeHtml(issueFormUrl) + '" target="_blank" rel="noopener noreferrer">' + U.getIconSvg('external') + '<span>Open Google Form</span></a>' : '') +
            '</div>' +
          '</div>';
      });
    }
  }

  global.StudioReviews = {
    ISSUE_CATEGORIES: ISSUE_CATEGORIES,
    computeRatingStats: computeRatingStats,
    sortReviews: sortReviews,
    renderReviewsSection: renderReviewsSection,
    renderReportProblemSection: renderReportProblemSection
  };
})(window);
