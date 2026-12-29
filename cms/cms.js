/**
 * Zoryxa-Style App Publishing Studio Engine
 * Real Git-backed publishing via GitHub Repository + GitHub Releases API
 * and direct Local Repository Folder synchronization (File System Access API).
 * Zero hardcoded credentials; authentication happens strictly at runtime.
 */
(function (global) {
  'use strict';

  const ALLOWED_BIN_EXT = ['.exe', '.msi', '.apk', '.zip', '.pdf', '.doc', '.docx', '.txt', '.md'];
  const DOCUMENT_EXT = ['.pdf', '.doc', '.docx', '.txt', '.md'];
  const ALLOWED_IMG_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];

  const state = {
    mode: null, // 'github' | 'local'
    gh: { owner: '', repo: '', branch: 'main', token: '' },
    dirHandle: null,
    data: {
      products: { categories: [], products: [] },
      projects: { projects: [] },
      reviews: { note: '', reviews: [] },
      skills: { categories: [], groups: [] },
      studio: {}
    },
    wizard: {
      editingId: null,
      step: 1,
      stagedLogo: null,       // { file, ext, previewUrl }
      stagedThumb: null,      // { file, ext, previewUrl }
      stagedScreenshots: [],  // [{ src, caption, file?, ext? }]
      stagedBinary: null      // { file, filename, ext, sizeText, sha256 }
    },
    projectDraft: {
      editingId: null,
      stagedThumb: null,      // { file, ext, previewUrl }
      stagedScreenshots: []   // [{ src, file?, ext?, previewUrl? }]
    },
    reviewEditingIdx: null
  };

  function U() { return global.StudioUtils; }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled-app';
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    const units = ['KB', 'MB', 'GB'];
    let val = bytes / 1024;
    let idx = 0;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx += 1;
    }
    return val.toFixed(val >= 10 ? 1 : 2) + ' ' + units[idx];
  }

  async function computeSha256(file) {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map(function (b) { return b.toString(16).padStart(2, '0'); })
      .join('');
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function utf8ToBase64(text) {
    const encoder = new TextEncoder();
    return arrayBufferToBase64(encoder.encode(text).buffer);
  }

  function base64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  /* ========================================================================
     PERSISTENCE ADAPTERS (GITHUB API & LOCAL FILE SYSTEM ACCESS)
     ======================================================================== */

  async function ghRequest(path, options) {
    const opts = options || {};
    const url = path.startsWith('http') ? path : 'https://api.github.com' + path;
    const headers = Object.assign({
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + state.gh.token,
      'X-GitHub-Api-Version': '2022-11-28'
    }, opts.headers || {});
    const res = await fetch(url, Object.assign({}, opts, { headers: headers }));
    if (!res.ok) {
      let msg = 'GitHub API error (' + res.status + ')';
      try {
        const errJson = await res.json();
        if (errJson && errJson.message) msg = errJson.message;
      } catch (_) {}
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async function readRepoFile(relPath) {
    if (state.mode === 'github') {
      const data = await ghRequest(
        '/repos/' + encodeURIComponent(state.gh.owner) + '/' + encodeURIComponent(state.gh.repo) +
        '/contents/' + relPath + '?ref=' + encodeURIComponent(state.gh.branch)
      );
      return JSON.parse(base64ToUtf8(data.content));
    }
    if (state.mode === 'local') {
      const parts = relPath.split('/').filter(Boolean);
      let handle = state.dirHandle;
      for (let i = 0; i < parts.length - 1; i += 1) {
        handle = await handle.getDirectoryHandle(parts[i]);
      }
      const fileHandle = await handle.getFileHandle(parts[parts.length - 1]);
      const file = await fileHandle.getFile();
      return JSON.parse(await file.text());
    }
    throw new Error('No publishing adapter connected.');
  }

  async function writeLocalFile(relPath, content) {
    const parts = relPath.split('/').filter(Boolean);
    let handle = state.dirHandle;
    for (let i = 0; i < parts.length - 1; i += 1) {
      handle = await handle.getDirectoryHandle(parts[i], { create: true });
    }
    const fileHandle = await handle.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async function commitFilesToGitHub(fileEntries, commitMessage) {
    const base = '/repos/' + encodeURIComponent(state.gh.owner) + '/' + encodeURIComponent(state.gh.repo);
    const refData = await ghRequest(base + '/git/ref/heads/' + encodeURIComponent(state.gh.branch));
    const latestCommitSha = refData.object.sha;
    const commitData = await ghRequest(base + '/git/commits/' + latestCommitSha);
    const baseTreeSha = commitData.tree.sha;

    const treeItems = [];
    for (let i = 0; i < fileEntries.length; i += 1) {
      const entry = fileEntries[i];
      const b64 = typeof entry.content === 'string'
        ? utf8ToBase64(entry.content)
        : arrayBufferToBase64(await entry.content.arrayBuffer());
      const blob = await ghRequest(base + '/git/blobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: b64, encoding: 'base64' })
      });
      treeItems.push({
        path: entry.path,
        mode: '100644',
        type: 'blob',
        sha: blob.sha
      });
    }

    const treeRes = await ghRequest(base + '/git/trees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
    });

    const newCommit = await ghRequest(base + '/git/commits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: commitMessage,
        tree: treeRes.sha,
        parents: [latestCommitSha]
      })
    });

    await ghRequest(base + '/git/refs/heads/' + encodeURIComponent(state.gh.branch), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sha: newCommit.sha })
    });

    return newCommit.sha;
  }

  async function uploadReleaseBinaryToGitHub(appName, version, status, fileObj, changelogLines) {
    const base = '/repos/' + encodeURIComponent(state.gh.owner) + '/' + encodeURIComponent(state.gh.repo);
    const tag = 'v' + String(version || '1.0.0').replace(/^v/i, '');
    let release;

    try {
      release = await ghRequest(base + '/releases/tags/' + encodeURIComponent(tag));
    } catch (err) {
      if (err.status !== 404) throw err;
      release = await ghRequest(base + '/releases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tag_name: tag,
          target_commitish: state.gh.branch,
          name: appName + ' ' + tag,
          body: (changelogLines || []).join('\n') || 'Release ' + tag,
          prerelease: status === 'beta'
        })
      });
    }

    // Replace asset if filename already exists on tag
    const existingAsset = (release.assets || []).find(function (a) { return a.name === fileObj.name; });
    if (existingAsset) {
      await ghRequest(base + '/releases/assets/' + existingAsset.id, { method: 'DELETE' });
    }

    const uploadBase = String(release.upload_url).replace(/\{.*$/, '');
    const uploadRes = await fetch(uploadBase + '?name=' + encodeURIComponent(fileObj.name), {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + state.gh.token,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/octet-stream'
      },
      body: fileObj
    });

    if (!uploadRes.ok) {
      throw new Error('GitHub Release upload failed (' + uploadRes.status + ')');
    }
    const asset = await uploadRes.json();
    return asset.browser_download_url;
  }

  async function persistBundle(files, message) {
    if (state.mode === 'github') {
      return commitFilesToGitHub(files, message);
    }
    if (state.mode === 'local') {
      for (let i = 0; i < files.length; i += 1) {
        await writeLocalFile(files[i].path, files[i].content);
      }
      return 'local-disk';
    }
    throw new Error('Not connected.');
  }

  async function loadAllCollections() {
    const results = await Promise.all([
      readRepoFile('data/products.json'),
      readRepoFile('data/projects.json'),
      readRepoFile('data/reviews.json'),
      readRepoFile('data/skills.json'),
      readRepoFile('data/studio.json')
    ]);
    state.data.products = results[0];
    state.data.projects = results[1];
    state.data.reviews = results[2];
    state.data.skills = results[3];
    state.data.studio = results[4];
  }

  /* ========================================================================
     UI RENDERING & EVENT HANDLERS
     ======================================================================== */

  function showAuthError(msg) {
    const el = document.getElementById('cms-auth-status');
    el.style.display = 'flex';
    el.textContent = msg;
  }

  function unlockWorkspace(label, modeBadge) {
    document.getElementById('cms-auth-gate').style.display = 'none';
    document.getElementById('cms-workspace').style.display = 'block';
    document.getElementById('cms-lock-btn').style.display = 'inline-flex';
    document.getElementById('cms-connection-label').textContent = label;
    document.getElementById('cms-mode-indicator').textContent = modeBadge;
    renderAppsTable();
    renderProjectsTab();
    renderReviewsTab();
    renderStudioAndSkillsTab();
  }

  function switchTab(tabName) {
    document.querySelectorAll('[data-cms-tab]').forEach(function (btn) {
      const active = btn.getAttribute('data-cms-tab') === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    ['apps', 'wizard', 'projects', 'reviews', 'skills'].forEach(function (name) {
      const pane = document.getElementById('tab-' + name);
      if (pane) pane.style.display = name === tabName ? 'block' : 'none';
    });
  }

  function gotoWizardStep(stepNum) {
    state.wizard.step = stepNum;
    document.querySelectorAll('.cms-step-btn').forEach(function (btn) {
      const n = Number(btn.getAttribute('data-step'));
      btn.classList.toggle('is-active', n === stepNum);
      btn.classList.toggle('is-done', n < stepNum);
    });
    for (let i = 1; i <= 5; i += 1) {
      const pane = document.getElementById('wizard-step-' + i);
      if (pane) pane.style.display = i === stepNum ? 'block' : 'none';
    }
    if (stepNum === 4) renderWizardPreview();
    if (stepNum === 5) renderPublishSummary();
  }

  function getSelectedOS() {
    const checked = Array.from(document.querySelectorAll('#os-checkboxes input:checked')).map(function (cb) {
      return cb.value;
    });
    const custom = document.getElementById('app-custom-os').value
      .split(',')
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
    return Array.from(new Set(checked.concat(custom)));
  }

  function collectDraftApp() {
    const name = document.getElementById('app-name').value.trim();
    const id = slugify(document.getElementById('app-id').value.trim() || name);
    const version = document.getElementById('app-version').value.trim() || '1.0.0';
    const status = document.getElementById('app-status').value;
    const category = document.getElementById('app-category').value;

    const featureLines = document.getElementById('app-features').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    const features = featureLines.map(function (line) {
      const parts = line.split('|');
      return {
        title: (parts[0] || '').trim(),
        description: (parts[1] || parts[0] || '').trim()
      };
    });

    const installSteps = document.getElementById('app-install').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    const reqMin = document.getElementById('app-req-min').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    const reqRec = document.getElementById('app-req-rec').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    const changelogItems = document.getElementById('app-changelog').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    const releaseDate = document.getElementById('app-release-date').value || new Date().toISOString().slice(0, 10);

    const existing = (state.data.products.products || []).find(function (p) { return p.id === state.wizard.editingId; });
    let changelog = existing && Array.isArray(existing.changelog) ? existing.changelog.slice() : [];
    if (changelogItems.length) {
      const sameVerIdx = changelog.findIndex(function (c) { return c.version === version; });
      const newEntry = { version: version, date: releaseDate, changes: changelogItems };
      if (sameVerIdx !== -1) changelog[sameVerIdx] = newEntry;
      else changelog.unshift(newEntry);
    }

    const logoPath = state.wizard.stagedLogo
      ? 'assets/products/' + id + '-logo' + state.wizard.stagedLogo.ext
      : (document.getElementById('app-logo-url').value.trim() || 'assets/products/product-desktop-template.svg');

    const thumbPath = state.wizard.stagedThumb
      ? 'assets/screenshots/' + id + '-thumb' + state.wizard.stagedThumb.ext
      : (document.getElementById('app-thumb-url').value.trim() || '');

    const screenshots = state.wizard.stagedScreenshots.map(function (shot, idx) {
      const finalSrc = shot.file
        ? 'assets/screenshots/' + id + '-screen-' + (idx + 1) + shot.ext
        : shot.src;
      return { src: finalSrc, caption: shot.caption || '' };
    });

    const previewScreenshots = state.wizard.stagedScreenshots.map(function (shot) {
      return { src: shot.previewUrl || shot.src, caption: shot.caption || '' };
    });

    const draft = {
      id: id,
      name: name || 'Untitled Application',
      shortDescription: document.getElementById('app-short-desc').value.trim(),
      fullDescription: document.getElementById('app-full-desc').value.trim(),
      category: category,
      version: version,
      fileSize: document.getElementById('app-file-size').value.trim() || (state.wizard.stagedBinary ? state.wizard.stagedBinary.sizeText : 'TBA'),
      fileFormat: document.getElementById('app-file-format').value,
      sha256: document.getElementById('app-sha256').value.trim(),
      supportedOS: getSelectedOS(),
      releaseDate: releaseDate,
      status: status,
      featured: document.getElementById('app-featured').checked,
      newRelease: document.getElementById('app-new-release').checked,
      isTemplatePlaceholder: false,
      logo: logoPath,
      thumbnail: thumbPath || (screenshots[0] ? screenshots[0].src : ''),
      screenshots: screenshots,
      features: features,
      systemRequirements: { minimum: reqMin, recommended: reqRec },
      installationInstructions: installSteps,
      changelog: changelog,
      downloadUrl: document.getElementById('app-download-url').value.trim(),
      githubUrl: document.getElementById('app-github').value.trim(),
      documentationUrl: document.getElementById('app-docs').value.trim()
    };

    const previewCopy = Object.assign({}, draft, {
      logo: state.wizard.stagedLogo ? state.wizard.stagedLogo.previewUrl : draft.logo,
      screenshots: previewScreenshots
    });

    return { draft: draft, previewCopy: previewCopy };
  }

  function renderWizardPreview() {
    const res = collectDraftApp();
    document.getElementById('wizard-card-preview').innerHTML = U().buildProductCardHtml(res.previewCopy, { previewMode: true });
    document.getElementById('wizard-detail-summary').innerHTML =
      '<div class="spec-table">' +
        '<div class="spec-row"><span class="spec-row__key">SLUG ID</span><span class="spec-row__val mono">' + U().escapeHtml(res.draft.id) + '</span></div>' +
        '<div class="spec-row"><span class="spec-row__key">CATEGORY</span><span class="spec-row__val">' + U().escapeHtml(res.draft.category) + '</span></div>' +
        '<div class="spec-row"><span class="spec-row__key">VERSION</span><span class="spec-row__val mono">' + U().escapeHtml(res.draft.version) + '</span></div>' +
        '<div class="spec-row"><span class="spec-row__key">FORMAT &amp; SIZE</span><span class="spec-row__val mono">' + U().escapeHtml(res.draft.fileFormat + ' · ' + res.draft.fileSize) + '</span></div>' +
        '<div class="spec-row"><span class="spec-row__key">OS TARGETS</span><span class="spec-row__val">' + U().escapeHtml(res.draft.supportedOS.join(', ') || 'None selected') + '</span></div>' +
        '<div class="spec-row"><span class="spec-row__key">SCREENSHOTS</span><span class="spec-row__val">' + res.draft.screenshots.length + ' attached</span></div>' +
      '</div>';
  }

  function renderPublishSummary() {
    const res = collectDraftApp();
    const isEdit = Boolean(state.wizard.editingId);
    const items = [
      '<strong>Action:</strong> ' + (isEdit ? 'Update existing application' : 'Publish new application') + ' (<code>' + U().escapeHtml(res.draft.id) + '</code>)',
      '<strong>Target:</strong> ' + (state.mode === 'github' ? U().escapeHtml(state.gh.owner + '/' + state.gh.repo + '@' + state.gh.branch) : 'Local repository folder'),
      '<strong>Staged Media:</strong> ' + (state.wizard.stagedLogo ? 'Logo + ' : '') + (state.wizard.stagedThumb ? 'Thumbnail + ' : '') + state.wizard.stagedScreenshots.filter(function (s) { return s.file; }).length + ' uploaded screenshots',
      '<strong>Release File:</strong> ' + (state.wizard.stagedBinary ? U().escapeHtml(state.wizard.stagedBinary.filename) + ' (' + U().escapeHtml(state.wizard.stagedBinary.sizeText) + ')' : (res.draft.downloadUrl ? 'External/Existing URL' : 'None (Coming Soon / Metadata only)'))
    ];
    document.getElementById('wizard-publish-summary').innerHTML = '<div>' + items.join('<br>') + '</div>';
  }

  function renderStagedScreenshots() {
    const wrap = document.getElementById('staged-screenshots-list');
    wrap.innerHTML = state.wizard.stagedScreenshots.map(function (shot, idx) {
      const imgSrc = shot.previewUrl || U().sanitizeUrl(shot.src);
      return (
        '<div class="cms-shot-item">' +
          '<img src="' + U().escapeHtml(imgSrc) + '" alt="Screenshot ' + (idx + 1) + '">' +
          '<input type="text" class="input-control" data-shot-caption="' + idx + '" value="' + U().escapeHtml(shot.caption || '') + '" placeholder="Caption (optional)">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-remove-shot="' + idx + '">Remove</button>' +
        '</div>'
      );
    }).join('');
  }

  function resetWizard(appToEdit) {
    state.wizard = {
      editingId: appToEdit ? appToEdit.id : null,
      step: 1,
      stagedLogo: null,
      stagedThumb: null,
      stagedScreenshots: [],
      stagedBinary: null
    };

    const app = appToEdit || {};
    document.getElementById('wizard-heading').textContent = appToEdit
      ? 'Editing Application: ' + appToEdit.name
      : 'Step 1: Add New Application';

    document.getElementById('app-name').value = app.name || '';
    document.getElementById('app-id').value = app.id || '';
    document.getElementById('app-category').value = app.category || 'Windows Applications';
    document.getElementById('app-status').value = app.status || 'available';
    document.getElementById('app-version').value = app.version || '1.0.0';
    document.getElementById('app-release-date').value = app.releaseDate || new Date().toISOString().slice(0, 10);
    document.getElementById('app-short-desc').value = app.shortDescription || '';
    document.getElementById('app-full-desc').value = app.fullDescription || '';

    const knownOs = new Set();
    document.querySelectorAll('#os-checkboxes input').forEach(function (cb) {
      knownOs.add(cb.value);
      cb.checked = Array.isArray(app.supportedOS) && app.supportedOS.indexOf(cb.value) !== -1;
    });
    const customOs = (app.supportedOS || []).filter(function (os) { return !knownOs.has(os); });
    document.getElementById('app-custom-os').value = customOs.join(', ');

    document.getElementById('app-features').value = (app.features || []).map(function (f) {
      return f.title + ' | ' + f.description;
    }).join('\n');
    document.getElementById('app-req-min').value = ((app.systemRequirements && app.systemRequirements.minimum) || []).join('\n');
    document.getElementById('app-req-rec').value = ((app.systemRequirements && app.systemRequirements.recommended) || []).join('\n');
    document.getElementById('app-install').value = (app.installationInstructions || []).join('\n');
    const latestChangelog = Array.isArray(app.changelog) && app.changelog[0] ? app.changelog[0].changes : [];
    document.getElementById('app-changelog').value = (latestChangelog || []).join('\n');

    document.getElementById('app-github').value = app.githubUrl || '';
    document.getElementById('app-docs').value = app.documentationUrl || '';
    document.getElementById('app-featured').checked = Boolean(app.featured);
    document.getElementById('app-new-release').checked = appToEdit ? Boolean(app.newRelease) : true;

    document.getElementById('app-logo-url').value = app.logo || '';
    document.getElementById('app-thumb-url').value = app.thumbnail || '';
    state.wizard.stagedScreenshots = (app.screenshots || []).map(function (s) {
      return { src: s.src, previewUrl: U().resolvePath(s.src), caption: s.caption || '' };
    });
    renderStagedScreenshots();

    document.getElementById('app-download-url').value = app.downloadUrl || '';
    document.getElementById('app-file-size').value = app.fileSize || '';
    document.getElementById('app-file-format').value = app.fileFormat || 'EXE';
    document.getElementById('app-sha256').value = app.sha256 || '';
    document.getElementById('binary-staged-info').textContent = '';
    document.getElementById('wizard-publish-log').style.display = 'none';
    document.getElementById('wizard-publish-log').textContent = '';

    gotoWizardStep(1);
    switchTab('wizard');
  }

  function renderAppsTable() {
    const tbody = document.getElementById('cms-apps-tbody');
    const query = (document.getElementById('cms-app-search').value || '').trim().toLowerCase();
    const list = (state.data.products.products || []).filter(function (p) {
      return !query || p.name.toLowerCase().includes(query) || p.category.toLowerCase().includes(query);
    });

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);">No applications found.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (app) {
      return (
        '<tr>' +
          '<td><strong>' + U().escapeHtml(app.name) + '</strong><br><small class="mono" style="color:var(--text-accessible-dim);">' + U().escapeHtml(app.id) + '</small></td>' +
          '<td>' + U().escapeHtml(app.category) + '</td>' +
          '<td class="mono">' + U().escapeHtml(app.version) + '</td>' +
          '<td>' +
            '<select class="select-control" style="padding:0.35rem 0.5rem;width:auto;" data-quick-status="' + U().escapeHtml(app.id) + '">' +
              ['available', 'beta', 'coming-soon', 'archived'].map(function (st) {
                return '<option value="' + st + '"' + (app.status === st ? ' selected' : '') + '>' + st + '</option>';
              }).join('') +
            '</select>' +
          '</td>' +
          '<td><button type="button" class="chip-btn' + (app.featured ? ' is-active' : '') + '" data-toggle-featured="' + U().escapeHtml(app.id) + '">' + (app.featured ? 'Featured' : 'Standard') + '</button></td>' +
          '<td>' +
            '<div style="display:flex;gap:0.4rem;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn--secondary btn--sm" data-edit-app="' + U().escapeHtml(app.id) + '">Edit</button>' +
              '<a class="btn btn--ghost btn--sm" href="../pages/product-details.html?id=' + encodeURIComponent(app.id) + '" target="_blank">View</a>' +
              '<button type="button" class="btn btn--ghost btn--sm" data-delete-app="' + U().escapeHtml(app.id) + '">Remove</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  async function publishWizardApplication() {
    const logEl = document.getElementById('wizard-publish-log');
    const btn = document.getElementById('wizard-publish-btn');
    const appendLog = function (line) {
      logEl.style.display = 'block';
      logEl.textContent += line + '\n';
    };

    logEl.textContent = '';
    btn.disabled = true;

    try {
      const collected = collectDraftApp();
      const draft = collected.draft;
      if (!draft.name || !draft.shortDescription) {
        throw new Error('Application name and short description are required.');
      }

      // 1. Handle binary release upload if a local file was staged
      if (state.wizard.stagedBinary) {
        const bin = state.wizard.stagedBinary;
        if (state.mode === 'github') {
          appendLog('Uploading binary "' + bin.filename + '" to GitHub Release v' + draft.version + '...');
          draft.downloadUrl = await uploadReleaseBinaryToGitHub(
            draft.name,
            draft.version,
            draft.status,
            bin.file,
            draft.changelog && draft.changelog[0] ? draft.changelog[0].changes : []
          );
          appendLog('GitHub Release asset URL ready: ' + draft.downloadUrl);
        } else {
          const binFolder = DOCUMENT_EXT.indexOf(bin.ext) !== -1 ? 'assets/documents/' : 'assets/apps/';
          const localBinPath = binFolder + draft.id + '-' + bin.filename.replace(/[^a-zA-Z0-9._-]/g, '-');
          appendLog('Saving file to ' + localBinPath + '...');
          await writeLocalFile(localBinPath, bin.file);
          draft.downloadUrl = localBinPath;
        }
      }

      // 2. Stage image uploads + updated products.json
      const commitFiles = [];
      if (state.wizard.stagedLogo) {
        commitFiles.push({ path: draft.logo, content: state.wizard.stagedLogo.file });
      }
      if (state.wizard.stagedThumb) {
        commitFiles.push({ path: draft.thumbnail, content: state.wizard.stagedThumb.file });
      }
      state.wizard.stagedScreenshots.forEach(function (shot, idx) {
        if (shot.file && draft.screenshots[idx]) {
          commitFiles.push({ path: draft.screenshots[idx].src, content: shot.file });
        }
      });

      const list = Array.isArray(state.data.products.products) ? state.data.products.products.slice() : [];
      const existingIdx = list.findIndex(function (p) { return p.id === (state.wizard.editingId || draft.id); });
      if (existingIdx !== -1) {
        list[existingIdx] = draft;
      } else {
        list.unshift(draft);
      }
      state.data.products.products = list;

      commitFiles.push({
        path: 'data/products.json',
        content: JSON.stringify(state.data.products, null, 2) + '\n'
      });

      appendLog('Committing ' + commitFiles.length + ' file(s) to static repository...');
      const commitRef = await persistBundle(commitFiles, (existingIdx !== -1 ? 'Update' : 'Publish') + ' app: ' + draft.name + ' v' + draft.version);
      appendLog('Success! Published (' + commitRef + ').');
      appendLog('Public page: ../pages/product-details.html?id=' + encodeURIComponent(draft.id));

      U().showToast('Published "' + draft.name + '"');
      renderAppsTable();
      renderReviewsTab();
    } catch (err) {
      appendLog('ERROR: ' + err.message);
      U().showToast('Publish failed: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  /* ========================================================================
     SECONDARY TABS (PROJECTS, REVIEWS, STUDIO PROFILE & SKILLS)
     ======================================================================== */

  function renderProjStagedShots() {
    const wrap = document.getElementById('proj-staged-shots');
    if (!wrap) return;
    wrap.innerHTML = state.projectDraft.stagedScreenshots.map(function (shot, idx) {
      const imgSrc = shot.previewUrl || U().sanitizeUrl(shot.src);
      return (
        '<div class="cms-shot-item">' +
          '<img src="' + U().escapeHtml(imgSrc) + '" alt="Project screenshot ' + (idx + 1) + '">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-remove-proj-shot="' + idx + '">Remove</button>' +
        '</div>'
      );
    }).join('');
  }

  function resetProjectForm(projToEdit) {
    state.projectDraft = {
      editingId: projToEdit ? projToEdit.id : null,
      stagedThumb: null,
      stagedScreenshots: []
    };
    const p = projToEdit || {};
    document.getElementById('proj-form-heading').textContent = projToEdit ? 'Edit Project: ' + projToEdit.name : 'Add or Edit Portfolio Project';
    document.getElementById('proj-name').value = p.name || '';
    document.getElementById('proj-id').value = p.id || '';
    document.getElementById('proj-category').value = p.category || '';
    document.getElementById('proj-status').value = p.status || 'Completed';
    document.getElementById('proj-tech').value = Array.isArray(p.technologies) ? p.technologies.join(', ') : '';
    document.getElementById('proj-desc').value = p.description || '';
    document.getElementById('proj-thumb-url').value = p.thumbnail || '';
    document.getElementById('proj-github').value = p.githubUrl || '';
    document.getElementById('proj-demo').value = p.liveDemoUrl || '';
    document.getElementById('proj-featured').checked = projToEdit ? Boolean(p.featured) : true;
    document.getElementById('proj-thumb-file').value = '';
    document.getElementById('proj-screenshots-file').value = '';
    state.projectDraft.stagedScreenshots = (p.screenshots || []).map(function (src) {
      return { src: src, previewUrl: U().resolvePath(src) };
    });
    renderProjStagedShots();
  }

  function renderProjectsTab() {
    const listEl = document.getElementById('cms-projects-list');
    const projects = state.data.projects.projects || [];
    listEl.innerHTML = projects.map(function (p, idx) {
      return (
        '<div class="surface-card" style="padding:0.9rem;display:flex;justify-content:space-between;align-items:center;gap:0.75rem;">' +
          '<div><strong>' + U().escapeHtml(p.name) + '</strong><br><small class="mono" style="color:var(--text-accessible-dim);">' + U().escapeHtml(p.status + ' · ' + p.category) + '</small></div>' +
          '<div style="display:flex;gap:0.4rem;">' +
            '<button type="button" class="btn btn--secondary btn--sm" data-edit-project="' + idx + '">Edit</button>' +
            '<button type="button" class="btn btn--ghost btn--sm" data-del-project="' + idx + '">Remove</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function collectBrowserDeviceReviews() {
    const items = [];
    try {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key || key.indexOf('hauntor_reviews_') !== 0) continue;
        const parsed = JSON.parse(window.localStorage.getItem(key) || '[]');
        if (Array.isArray(parsed)) {
          parsed.forEach(function (rev, idx) {
            items.push({ storageKey: key, localIdx: idx, review: rev });
          });
        }
      }
    } catch (_) {
      // Ignore storage access errors
    }
    return items;
  }

  function resetReviewForm(revToEdit, idx) {
    state.reviewEditingIdx = Number.isInteger(idx) ? idx : null;
    const form = document.getElementById('cms-review-form');
    if (form && !revToEdit) form.reset();
    if (revToEdit) {
      document.getElementById('rev-product').value = revToEdit.productId || '';
      document.getElementById('rev-rating').value = String(revToEdit.rating || 5);
      document.getElementById('rev-author').value = revToEdit.reviewerName || '';
      document.getElementById('rev-date').value = revToEdit.date || new Date().toISOString().slice(0, 10);
      document.getElementById('rev-title').value = revToEdit.title || '';
      document.getElementById('rev-body').value = revToEdit.description || '';
      document.getElementById('rev-reply').value = revToEdit.adminReply || '';
    } else {
      document.getElementById('rev-reply').value = '';
    }
    const submitBtn = document.getElementById('rev-submit-btn');
    const resetBtn = document.getElementById('rev-reset-btn');
    if (submitBtn) submitBtn.textContent = revToEdit ? 'Save Review & Reply' : 'Publish Review Entry';
    if (resetBtn) resetBtn.style.display = revToEdit ? 'inline-flex' : 'none';
  }

  function renderReviewsTab() {
    const selectEl = document.getElementById('rev-product');
    const listEl = document.getElementById('cms-reviews-list');
    const localWrap = document.getElementById('cms-local-reviews-wrap');
    const products = state.data.products.products || [];
    selectEl.innerHTML = products.map(function (p) {
      return '<option value="' + U().escapeHtml(p.id) + '">' + U().escapeHtml(p.name) + '</option>';
    }).join('');

    const reviews = state.data.reviews.reviews || [];
    listEl.innerHTML = reviews.length
      ? reviews.map(function (r, idx) {
          return (
            '<div class="surface-card" style="padding:0.95rem;display:grid;gap:0.55rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;">' +
                '<div>' +
                  '<strong>' + U().escapeHtml(r.title) + '</strong> (' + r.rating + '★)' +
                  (r.adminReply ? ' <span class="badge">Replied</span>' : '') +
                  '<br><small class="mono" style="color:var(--text-accessible-dim);">' + U().escapeHtml(r.productId + ' · ' + r.reviewerName + ' · ' + (r.date || '')) + '</small>' +
                '</div>' +
                '<div style="display:flex;gap:0.4rem;">' +
                  '<button type="button" class="btn btn--secondary btn--sm" data-edit-review="' + idx + '">' + (r.adminReply ? 'Edit' : 'Reply / Edit') + '</button>' +
                  '<button type="button" class="btn btn--ghost btn--sm" data-del-review="' + idx + '">Remove</button>' +
                '</div>' +
              '</div>' +
              '<p style="margin:0;font-size:0.86rem;color:var(--text-secondary);">' + U().escapeHtml(r.description) + '</p>' +
              (r.adminReply
                ? '<div class="review-reply" style="margin-top:0.2rem;"><div class="review-reply__header"><span class="review-reply__author">' + U().escapeHtml(r.adminReplyAuthor || 'HAUNTOR WORKS') + '</span></div><p class="review-reply__body">' + U().escapeHtml(r.adminReply) + '</p></div>'
                : '') +
            '</div>'
          );
        }).join('')
      : '<div class="empty-state">No published reviews yet.</div>';

    if (localWrap) {
      const localItems = collectBrowserDeviceReviews();
      localWrap.innerHTML = localItems.length
        ? '<div class="section-eyebrow" style="margin:0.5rem 0 0;">Saved On This Browser</div>' +
          localItems.map(function (item) {
            const r = item.review;
            const ref = encodeURIComponent(item.storageKey) + ':' + item.localIdx;
            return (
              '<div class="surface-card" style="padding:0.85rem;display:grid;gap:0.45rem;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">' +
                  '<div><strong>' + U().escapeHtml(r.title || 'User Review') + '</strong> (' + Number(r.rating || 5) + '★)<br><small class="mono" style="color:var(--text-accessible-dim);">' + U().escapeHtml((r.productId || '') + ' · ' + (r.reviewerName || '')) + '</small></div>' +
                  '<div style="display:flex;gap:0.4rem;">' +
                    '<button type="button" class="btn btn--secondary btn--sm" data-promote-local="' + ref + '">Publish</button>' +
                    '<button type="button" class="btn btn--ghost btn--sm" data-discard-local="' + ref + '">Discard</button>' +
                  '</div>' +
                '</div>' +
                '<p style="margin:0;font-size:0.84rem;color:var(--text-secondary);">' + U().escapeHtml(r.description || '') + '</p>' +
              '</div>'
            );
          }).join('')
        : '';
    }
  }

  function renderStudioAndSkillsTab() {
    const st = state.data.studio || {};
    document.getElementById('st-name').value = (st.studio && st.studio.name) || '';
    document.getElementById('st-founder').value = (st.studio && st.studio.founderName) || '';
    document.getElementById('st-email').value = (st.contact && st.contact.email) || '';
    document.getElementById('st-github').value = (st.contact && st.contact.github) || '';
    document.getElementById('st-review-form').value = (st.feedback && st.feedback.reviewGoogleFormUrl) || '';
    document.getElementById('st-issue-form').value = (st.feedback && st.feedback.issueGoogleFormUrl) || '';
  }

  /* ========================================================================
     BOOTSTRAP & EVENT LISTENERS
     ======================================================================== */

  document.addEventListener('DOMContentLoaded', async function () {
    // Pre-fill GitHub config from non-secret publishing-config.json if available
    try {
      const cfg = await U().fetchJson('cms/publishing-config.json');
      if (cfg && cfg.github) {
        if (cfg.github.owner) document.getElementById('gh-owner').value = cfg.github.owner;
        if (cfg.github.repo) document.getElementById('gh-repo').value = cfg.github.repo;
        if (cfg.github.branch) document.getElementById('gh-branch').value = cfg.github.branch;
      }
    } catch (_) {}

    // GitHub Connect
    document.getElementById('github-connect-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const owner = document.getElementById('gh-owner').value.trim();
      const repo = document.getElementById('gh-repo').value.trim();
      const branch = document.getElementById('gh-branch').value.trim() || 'main';
      const token = document.getElementById('gh-token').value.trim();
      if (!owner || !repo || !token) {
        showAuthError('Enter repository owner, repo name, and a runtime GitHub Personal Access Token.');
        return;
      }
      const btn = document.getElementById('gh-connect-submit');
      btn.disabled = true;
      btn.textContent = 'Verifying with GitHub...';
      try {
        state.gh = { owner: owner, repo: repo, branch: branch, token: token };
        const repoInfo = await ghRequest('/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo));
        if (!repoInfo.permissions || !repoInfo.permissions.push) {
          throw new Error('Token does not have write/push permissions on ' + owner + '/' + repo + '.');
        }
        state.mode = 'github';
        document.getElementById('gh-token').value = '';
        await loadAllCollections();
        unlockWorkspace(owner + '/' + repo + ' (' + branch + ')', 'GitHub + Releases API');
      } catch (err) {
        state.gh.token = '';
        showAuthError('Authentication failed: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Verify & Unlock GitHub Publisher';
      }
    });

    // Local Folder Connect
    document.getElementById('local-folder-connect-btn').addEventListener('click', async function () {
      if (!('showDirectoryPicker' in window)) {
        showAuthError('File System Access API is not supported in this browser. Use Chromium (Chrome/Edge) or connect via GitHub Repository.');
        return;
      }
      try {
        const dir = await window.showDirectoryPicker({ mode: 'readwrite' });
        state.dirHandle = dir;
        state.mode = 'local';
        await loadAllCollections();
        unlockWorkspace('Local Folder: ' + dir.name, 'Direct Disk Sync');
      } catch (err) {
        if (err.name !== 'AbortError') {
          showAuthError('Could not open local studio folder (ensure it contains data/products.json): ' + err.message);
        }
      }
    });

    // Lock / Disconnect
    document.getElementById('cms-lock-btn').addEventListener('click', function () {
      state.mode = null;
      state.gh.token = '';
      state.dirHandle = null;
      document.getElementById('cms-workspace').style.display = 'none';
      document.getElementById('cms-auth-gate').style.display = 'block';
      document.getElementById('cms-lock-btn').style.display = 'none';
      U().showToast('Studio session locked');
    });

    // Tabs & Stepper
    document.querySelectorAll('[data-cms-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-cms-tab'));
      });
    });

    document.querySelectorAll('[data-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        gotoWizardStep(Number(btn.getAttribute('data-step')));
      });
    });

    document.querySelectorAll('[data-goto-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        gotoWizardStep(Number(btn.getAttribute('data-goto-step')));
      });
    });

    document.getElementById('cms-new-app-btn').addEventListener('click', function () {
      resetWizard(null);
    });

    // Auto-slugify name when adding new app
    document.getElementById('app-name').addEventListener('input', function () {
      if (!state.wizard.editingId) {
        document.getElementById('app-id').value = slugify(this.value);
      }
    });

    // Apps table search & actions
    document.getElementById('cms-app-search').addEventListener('input', renderAppsTable);
    document.getElementById('cms-apps-tbody').addEventListener('click', async function (e) {
      const editBtn = e.target.closest('[data-edit-app]');
      if (editBtn) {
        const app = state.data.products.products.find(function (p) { return p.id === editBtn.getAttribute('data-edit-app'); });
        if (app) resetWizard(app);
        return;
      }

      const featBtn = e.target.closest('[data-toggle-featured]');
      if (featBtn) {
        const id = featBtn.getAttribute('data-toggle-featured');
        const app = state.data.products.products.find(function (p) { return p.id === id; });
        if (!app) return;
        app.featured = !app.featured;
        await persistBundle([{ path: 'data/products.json', content: JSON.stringify(state.data.products, null, 2) + '\n' }], 'Toggle featured: ' + app.name);
        renderAppsTable();
        U().showToast('Updated featured status');
        return;
      }

      const delBtn = e.target.closest('[data-delete-app]');
      if (delBtn) {
        const id = delBtn.getAttribute('data-delete-app');
        if (!window.confirm('Remove "' + id + '" from data/products.json?')) return;
        state.data.products.products = state.data.products.products.filter(function (p) { return p.id !== id; });
        await persistBundle([{ path: 'data/products.json', content: JSON.stringify(state.data.products, null, 2) + '\n' }], 'Remove app: ' + id);
        renderAppsTable();
        U().showToast('Application removed');
      }
    });

    document.getElementById('cms-apps-tbody').addEventListener('change', async function (e) {
      const statusSel = e.target.closest('[data-quick-status]');
      if (!statusSel) return;
      const id = statusSel.getAttribute('data-quick-status');
      const app = state.data.products.products.find(function (p) { return p.id === id; });
      if (!app) return;
      app.status = statusSel.value;
      await persistBundle([{ path: 'data/products.json', content: JSON.stringify(state.data.products, null, 2) + '\n' }], 'Update status for ' + app.name + ' to ' + app.status);
      U().showToast('Status saved');
    });

    // Logo & Thumb file staging
    function bindImagePicker(inputId, targetKey) {
      document.getElementById(inputId).addEventListener('change', function () {
        const file = this.files && this.files[0];
        if (!file) return;
        const extMatch = file.name.toLowerCase().match(/\.[a-z0-9]+$/);
        const ext = extMatch ? extMatch[0] : '.png';
        if (ALLOWED_IMG_EXT.indexOf(ext) === -1) {
          U().showToast('Unsupported image type: ' + ext);
          return;
        }
        state.wizard[targetKey] = {
          file: file,
          ext: ext,
          previewUrl: URL.createObjectURL(file)
        };
        U().showToast('Staged ' + file.name);
      });
    }
    bindImagePicker('app-logo-file', 'stagedLogo');
    bindImagePicker('app-thumb-file', 'stagedThumb');

    // Screenshots file & dropzone
    function stageScreenshotFiles(fileList) {
      Array.from(fileList).forEach(function (file) {
        const extMatch = file.name.toLowerCase().match(/\.[a-z0-9]+$/);
        const ext = extMatch ? extMatch[0] : '.png';
        if (ALLOWED_IMG_EXT.indexOf(ext) === -1) return;
        state.wizard.stagedScreenshots.push({
          file: file,
          ext: ext,
          previewUrl: URL.createObjectURL(file),
          caption: file.name.replace(/\.[^.]+$/, '')
        });
      });
      renderStagedScreenshots();
    }

    document.getElementById('app-screenshots-file').addEventListener('change', function () {
      stageScreenshotFiles(this.files);
    });

    const shotDrop = document.getElementById('screenshots-dropzone');
    shotDrop.addEventListener('dragover', function (e) { e.preventDefault(); shotDrop.classList.add('is-dragover'); });
    shotDrop.addEventListener('dragleave', function () { shotDrop.classList.remove('is-dragover'); });
    shotDrop.addEventListener('drop', function (e) {
      e.preventDefault();
      shotDrop.classList.remove('is-dragover');
      if (e.dataTransfer.files) stageScreenshotFiles(e.dataTransfer.files);
    });

    document.getElementById('add-screenshot-url-btn').addEventListener('click', function () {
      const val = document.getElementById('app-screenshot-add-url').value.trim();
      if (!val) return;
      state.wizard.stagedScreenshots.push({ src: val, previewUrl: U().resolvePath(val), caption: '' });
      document.getElementById('app-screenshot-add-url').value = '';
      renderStagedScreenshots();
    });

    document.getElementById('staged-screenshots-list').addEventListener('click', function (e) {
      const rem = e.target.closest('[data-remove-shot]');
      if (!rem) return;
      state.wizard.stagedScreenshots.splice(Number(rem.getAttribute('data-remove-shot')), 1);
      renderStagedScreenshots();
    });

    document.getElementById('staged-screenshots-list').addEventListener('input', function (e) {
      const cap = e.target.closest('[data-shot-caption]');
      if (!cap) return;
      const idx = Number(cap.getAttribute('data-shot-caption'));
      if (state.wizard.stagedScreenshots[idx]) {
        state.wizard.stagedScreenshots[idx].caption = cap.value;
      }
    });

    // Binary file staging (.exe, .msi, .apk, .zip, .pdf)
    async function stageBinaryFile(file) {
      if (!file) return;
      const extMatch = file.name.toLowerCase().match(/\.[a-z0-9]+$/);
      const ext = extMatch ? extMatch[0] : '';
      if (ALLOWED_BIN_EXT.indexOf(ext) === -1) {
        U().showToast('Allowed formats: EXE, MSI, APK, ZIP, PDF, DOC, DOCX, TXT, MD');
        return;
      }
      const sizeText = formatBytes(file.size);
      const infoEl = document.getElementById('binary-staged-info');
      infoEl.textContent = 'Computing SHA-256 checksum for ' + file.name + '...';
      const sha = await computeSha256(file);
      state.wizard.stagedBinary = {
        file: file,
        filename: file.name,
        ext: ext,
        sizeText: sizeText,
        sha256: sha
      };
      document.getElementById('app-file-size').value = sizeText;
      document.getElementById('app-file-format').value = ext.slice(1).toUpperCase();
      document.getElementById('app-sha256').value = sha;
      infoEl.textContent = 'Staged: ' + file.name + ' (' + sizeText + ') · SHA-256 computed';
    }

    document.getElementById('app-binary-file').addEventListener('change', function () {
      if (this.files && this.files[0]) stageBinaryFile(this.files[0]);
    });

    const binDrop = document.getElementById('binary-dropzone');
    binDrop.addEventListener('dragover', function (e) { e.preventDefault(); binDrop.classList.add('is-dragover'); });
    binDrop.addEventListener('dragleave', function () { binDrop.classList.remove('is-dragover'); });
    binDrop.addEventListener('drop', function (e) {
      e.preventDefault();
      binDrop.classList.remove('is-dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) stageBinaryFile(e.dataTransfer.files[0]);
    });

    document.getElementById('wizard-publish-btn').addEventListener('click', publishWizardApplication);

    // Projects Zoryxa-style form, image staging, edit & delete
    document.getElementById('proj-name').addEventListener('input', function () {
      if (!state.projectDraft.editingId) {
        document.getElementById('proj-id').value = 'proj-' + slugify(this.value);
      }
    });

    document.getElementById('proj-reset-btn').addEventListener('click', function () {
      resetProjectForm(null);
    });

    document.getElementById('proj-thumb-file').addEventListener('change', function () {
      const file = this.files && this.files[0];
      if (!file) return;
      const extMatch = file.name.toLowerCase().match(/\.[a-z0-9]+$/);
      const ext = extMatch ? extMatch[0] : '.png';
      if (ALLOWED_IMG_EXT.indexOf(ext) === -1) {
        U().showToast('Unsupported image type: ' + ext);
        return;
      }
      state.projectDraft.stagedThumb = { file: file, ext: ext, previewUrl: URL.createObjectURL(file) };
      U().showToast('Staged project thumbnail');
    });

    document.getElementById('proj-screenshots-file').addEventListener('change', function () {
      Array.from(this.files || []).forEach(function (file) {
        const extMatch = file.name.toLowerCase().match(/\.[a-z0-9]+$/);
        const ext = extMatch ? extMatch[0] : '.png';
        if (ALLOWED_IMG_EXT.indexOf(ext) === -1) return;
        state.projectDraft.stagedScreenshots.push({ file: file, ext: ext, previewUrl: URL.createObjectURL(file) });
      });
      renderProjStagedShots();
    });

    document.getElementById('proj-staged-shots').addEventListener('click', function (e) {
      const rem = e.target.closest('[data-remove-proj-shot]');
      if (!rem) return;
      state.projectDraft.stagedScreenshots.splice(Number(rem.getAttribute('data-remove-proj-shot')), 1);
      renderProjStagedShots();
    });

    document.getElementById('cms-project-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const name = document.getElementById('proj-name').value.trim();
      if (!name) return;
      const id = slugify(document.getElementById('proj-id').value.trim() || ('proj-' + name));
      const thumbPath = state.projectDraft.stagedThumb
        ? 'assets/screenshots/' + id + '-thumb' + state.projectDraft.stagedThumb.ext
        : (document.getElementById('proj-thumb-url').value.trim() || 'assets/screenshots/project-showcase-1.svg');

      const commitFiles = [];
      if (state.projectDraft.stagedThumb) {
        commitFiles.push({ path: thumbPath, content: state.projectDraft.stagedThumb.file });
      }
      const screenshots = state.projectDraft.stagedScreenshots.map(function (shot, idx) {
        if (shot.file) {
          const shotPath = 'assets/screenshots/' + id + '-shot-' + (idx + 1) + shot.ext;
          commitFiles.push({ path: shotPath, content: shot.file });
          return shotPath;
        }
        return shot.src;
      });

      const proj = {
        id: id,
        name: name,
        description: document.getElementById('proj-desc').value.trim(),
        category: document.getElementById('proj-category').value.trim() || 'Software',
        technologies: document.getElementById('proj-tech').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
        status: document.getElementById('proj-status').value,
        featured: document.getElementById('proj-featured').checked,
        isTemplatePlaceholder: false,
        thumbnail: thumbPath,
        screenshots: screenshots.length ? screenshots : [thumbPath],
        githubUrl: document.getElementById('proj-github').value.trim(),
        liveDemoUrl: document.getElementById('proj-demo').value.trim()
      };

      const list = state.data.projects.projects || [];
      const existingIdx = list.findIndex(function (p) { return p.id === (state.projectDraft.editingId || id); });
      if (existingIdx !== -1) list[existingIdx] = proj;
      else list.unshift(proj);

      commitFiles.push({ path: 'data/projects.json', content: JSON.stringify(state.data.projects, null, 2) + '\n' });
      await persistBundle(commitFiles, (existingIdx !== -1 ? 'Update' : 'Publish') + ' project: ' + proj.name);
      resetProjectForm(null);
      renderProjectsTab();
      U().showToast('Project published');
    });

    document.getElementById('cms-projects-list').addEventListener('click', async function (e) {
      const editBtn = e.target.closest('[data-edit-project]');
      if (editBtn) {
        const proj = state.data.projects.projects[Number(editBtn.getAttribute('data-edit-project'))];
        if (proj) resetProjectForm(proj);
        return;
      }
      const btn = e.target.closest('[data-del-project]');
      if (!btn) return;
      state.data.projects.projects.splice(Number(btn.getAttribute('data-del-project')), 1);
      await persistBundle([{ path: 'data/projects.json', content: JSON.stringify(state.data.projects, null, 2) + '\n' }], 'Remove project entry');
      renderProjectsTab();
      U().showToast('Project removed');
    });

    // Reviews form, edit/reply & delete
    document.getElementById('rev-reset-btn').addEventListener('click', function () {
      resetReviewForm(null, null);
    });

    document.getElementById('cms-review-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const replyText = document.getElementById('rev-reply').value.trim();
      const studioName = (state.data.studio && state.data.studio.studio && state.data.studio.studio.name) || 'HAUNTOR WORKS';
      const existing = Number.isInteger(state.reviewEditingIdx) ? state.data.reviews.reviews[state.reviewEditingIdx] : null;
      const review = {
        id: (existing && existing.id) || ('rev-' + Date.now()),
        productId: document.getElementById('rev-product').value,
        reviewerName: document.getElementById('rev-author').value.trim(),
        rating: Number(document.getElementById('rev-rating').value),
        title: document.getElementById('rev-title').value.trim(),
        description: document.getElementById('rev-body').value.trim(),
        date: document.getElementById('rev-date').value || new Date().toISOString().slice(0, 10)
      };
      if (!review.reviewerName || !review.title || !review.description) return;
      if (replyText) {
        review.adminReply = replyText;
        review.adminReplyAuthor = studioName;
        review.adminReplyDate = (existing && existing.adminReply === replyText && existing.adminReplyDate)
          ? existing.adminReplyDate
          : new Date().toISOString().slice(0, 10);
      }

      if (existing) {
        state.data.reviews.reviews[state.reviewEditingIdx] = review;
      } else {
        state.data.reviews.reviews.unshift(review);
      }

      await persistBundle([{ path: 'data/reviews.json', content: JSON.stringify(state.data.reviews, null, 2) + '\n' }], (existing ? 'Update/reply review for ' : 'Add review for ') + review.productId);
      resetReviewForm(null, null);
      renderReviewsTab();
      U().showToast(existing ? 'Review updated' : 'Review added');
    });

    document.getElementById('cms-reviews-list').addEventListener('click', async function (e) {
      const editBtn = e.target.closest('[data-edit-review]');
      if (editBtn) {
        const idx = Number(editBtn.getAttribute('data-edit-review'));
        const rev = state.data.reviews.reviews[idx];
        if (rev) resetReviewForm(rev, idx);
        return;
      }
      const btn = e.target.closest('[data-del-review]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-del-review'));
      state.data.reviews.reviews.splice(idx, 1);
      if (state.reviewEditingIdx === idx) resetReviewForm(null, null);
      await persistBundle([{ path: 'data/reviews.json', content: JSON.stringify(state.data.reviews, null, 2) + '\n' }], 'Remove review entry');
      renderReviewsTab();
      U().showToast('Review removed');
    });

    document.getElementById('cms-local-reviews-wrap').addEventListener('click', async function (e) {
      const promoteBtn = e.target.closest('[data-promote-local]');
      const discardBtn = e.target.closest('[data-discard-local]');
      const target = promoteBtn || discardBtn;
      if (!target) return;
      const raw = target.getAttribute(promoteBtn ? 'data-promote-local' : 'data-discard-local');
      const parts = raw.split(':');
      const storageKey = decodeURIComponent(parts[0]);
      const localIdx = Number(parts[1]);
      const arr = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
      const item = arr[localIdx];
      if (!item) return;

      if (promoteBtn) {
        state.data.reviews.reviews.unshift(item);
        await persistBundle([{ path: 'data/reviews.json', content: JSON.stringify(state.data.reviews, null, 2) + '\n' }], 'Publish browser review for ' + item.productId);
      }
      arr.splice(localIdx, 1);
      if (arr.length) window.localStorage.setItem(storageKey, JSON.stringify(arr));
      else window.localStorage.removeItem(storageKey);

      renderReviewsTab();
      U().showToast(promoteBtn ? 'Review published to site' : 'Local review discarded');
    });

    // Studio config & Skills forms
    document.getElementById('cms-studio-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const st = state.data.studio;
      st.studio.name = document.getElementById('st-name').value.trim();
      st.studio.founderName = document.getElementById('st-founder').value.trim();
      st.contact.email = document.getElementById('st-email').value.trim();
      st.contact.github = document.getElementById('st-github').value.trim();
      st.feedback.reviewGoogleFormUrl = document.getElementById('st-review-form').value.trim();
      st.feedback.issueGoogleFormUrl = document.getElementById('st-issue-form').value.trim();
      await persistBundle([{ path: 'data/studio.json', content: JSON.stringify(st, null, 2) + '\n' }], 'Update studio settings');
      U().showToast('Studio settings saved');
    });

    document.getElementById('cms-skill-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const cat = document.getElementById('sk-group').value;
      const name = document.getElementById('sk-name').value.trim();
      const focus = document.getElementById('sk-focus').value.trim();
      const note = document.getElementById('sk-note').value.trim();
      if (!name) return;
      const grp = (state.data.skills.groups || []).find(function (g) { return g.category === cat; });
      if (grp) {
        grp.items.push({ name: name, focus: focus, note: note });
        await persistBundle([{ path: 'data/skills.json', content: JSON.stringify(state.data.skills, null, 2) + '\n' }], 'Add skill: ' + name);
        this.reset();
        U().showToast('Added skill "' + name + '"');
      }
    });
  });
})(window);
