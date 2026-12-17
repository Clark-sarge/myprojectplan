(function (global) {
  'use strict';

  var M = global.MPP.model;

  var state = M.loadProject() || M.createProject('', M.todayIso());
  var query = new URLSearchParams(global.location.search);
  var actionStatus = document.getElementById('action-status');

  var els = {
    name: document.getElementById('project-name'),
    start: document.getElementById('project-start'),
    list: document.getElementById('task-list'),
    empty: document.getElementById('tasks-empty'),
    errors: document.getElementById('error-panel'),
    build: document.getElementById('btn-build'),
    exportCsv: document.getElementById('btn-export-csv'),
    addTask: document.getElementById('btn-add-task'),
    sample: document.getElementById('btn-sample'),
    clear: document.getElementById('btn-clear'),
    template: document.getElementById('template-select'),
    exportProject: document.getElementById('btn-export-project'),
    importProject: document.getElementById('btn-import-project'),
    projectFile: document.getElementById('project-file'),
    authStatusContainer: document.getElementById('auth-status-container'),
    userDisplay: document.getElementById('user-display'),
    btnCloudPlans: document.getElementById('btn-cloud-plans'),
    cloudCount: document.getElementById('cloud-count'),
    btnAuthAction: document.getElementById('btn-auth-action'),
    btnGoogleAuth: document.getElementById('btn-google-auth'),
    authModal: document.getElementById('auth-modal'),
    authModalDesc: document.getElementById('auth-modal-desc'),
    authForm: document.getElementById('auth-form'),
    authEmail: document.getElementById('auth-email'),
    authName: document.getElementById('auth-name'),
    authErrorMsg: document.getElementById('auth-error-msg'),
    btnCloseAuthModal: document.getElementById('btn-close-auth-modal'),
    cloudModal: document.getElementById('cloud-modal'),
    cloudModalCount: document.getElementById('cloud-modal-count'),
    cloudProjectsList: document.getElementById('cloud-projects-list'),
    btnSaveCurrentCloud: document.getElementById('btn-save-current-cloud'),
    btnCloseCloudModal: document.getElementById('btn-close-cloud-modal')
  };

  /* ---------- helpers ---------- */

  function save() { M.saveProject(state); }

  function findTask(id) { return state.tasks.find(function (t) { return t.id === id; }); }
  function topLevels() { return state.tasks.filter(function (t) { return t.parentId == null; }); }
  function childrenOf(id) { return state.tasks.filter(function (t) { return t.parentId === id; }); }
  function hasChildren(id) { return childrenOf(id).length > 0; }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function depCandidates(task) {
    return state.tasks.filter(function (t) {
      return t.id !== task.id && t.id !== task.parentId && t.parentId !== task.id;
    });
  }

  /* ---------- structural operations ----------
     The flat tasks array always keeps a parent directly followed by its children. */

  function blockRange(task) {
    var s = state.tasks.indexOf(task);
    var e = s;
    while (e + 1 < state.tasks.length && state.tasks[e + 1].parentId === task.id) e++;
    return { start: s, end: e };
  }

  function canMoveUp(task) {
    if (task.parentId == null) return topLevels().indexOf(task) > 0;
    return childrenOf(task.parentId).indexOf(task) > 0;
  }

  function canMoveDown(task) {
    var list = task.parentId == null ? topLevels() : childrenOf(task.parentId);
    var i = list.indexOf(task);
    return i !== -1 && i < list.length - 1;
  }

  function canIndent(task) {
    return task.parentId == null && !hasChildren(task.id) && topLevels().indexOf(task) > 0;
  }

  function swapBlocks(task, other) {
    var r1 = blockRange(task), r2 = blockRange(other);
    var lo = Math.min(r1.start, r2.start), hi = Math.max(r1.end, r2.end);
    var taskBlock = state.tasks.slice(r1.start, r1.end + 1);
    var otherBlock = state.tasks.slice(r2.start, r2.end + 1);
    var middle = r1.start < r2.start ? otherBlock.concat(taskBlock) : taskBlock.concat(otherBlock);
    state.tasks = state.tasks.slice(0, lo).concat(middle, state.tasks.slice(hi + 1));
  }

  function moveUp(task) {
    if (task.parentId == null) {
      var tops = topLevels();
      var i = tops.indexOf(task);
      if (i > 0) swapBlocks(task, tops[i - 1]);
    } else {
      moveSibling(task, -1);
    }
  }

  function moveDown(task) {
    if (task.parentId == null) {
      var tops = topLevels();
      var i = tops.indexOf(task);
      if (i !== -1 && i < tops.length - 1) swapBlocks(task, tops[i + 1]);
    } else {
      moveSibling(task, 1);
    }
  }

  function moveSibling(task, dir) {
    var sibs = childrenOf(task.parentId);
    var i = sibs.indexOf(task);
    var j = i + dir;
    if (i === -1 || j < 0 || j >= sibs.length) return;
    var other = sibs[j];
    var a = state.tasks.indexOf(task);
    var b = state.tasks.indexOf(other);
    state.tasks[a] = other;
    state.tasks[b] = task;
  }

  function indent(task) {
    if (!canIndent(task)) return;
    var tops = topLevels();
    var newParent = tops[tops.indexOf(task) - 1];
    // A task cannot keep dependencies on its new parent.
    task.dependsOn = (task.dependsOn || []).filter(function (d) { return d !== newParent.id; });
    // The new parent becomes a summary row, which cannot carry dependencies.
    if (!hasChildren(newParent.id)) newParent.dependsOn = [];
    var idx = state.tasks.indexOf(task);
    state.tasks.splice(idx, 1);
    state.tasks.splice(blockRange(newParent).end + 1, 0, task);
    task.parentId = newParent.id;
  }

  function outdent(task) {
    if (task.parentId == null) return;
    var formerParent = findTask(task.parentId);
    var idx = state.tasks.indexOf(task);
    state.tasks.splice(idx, 1);
    task.parentId = null;
    if (formerParent) {
      state.tasks.splice(blockRange(formerParent).end + 1, 0, task);
    } else {
      state.tasks.splice(idx, 0, task);
    }
  }

  function addSubtask(parent) {
    if (parent.parentId != null) return; // only one nesting level
    if (!hasChildren(parent.id)) parent.dependsOn = []; // summary rows carry no dependencies
    var child = M.createTask('', { parentId: parent.id, durationDays: 1 });
    state.tasks.splice(blockRange(parent).end + 1, 0, child);
  }

  function deleteTask(task) {
    var kids = childrenOf(task.id);
    if (kids.length > 0) {
      if (!global.confirm('Delete "' + (task.name || 'this task') + '" and its ' + kids.length + ' subtask(s)?')) return;
    }
    var removed = {};
    removed[task.id] = true;
    kids.forEach(function (k) { removed[k.id] = true; });
    state.tasks = state.tasks.filter(function (t) { return !removed[t.id]; });
    state.tasks.forEach(function (t) {
      t.dependsOn = (t.dependsOn || []).filter(function (d) { return !removed[d]; });
    });
  }

  /* ---------- rendering ---------- */

  function render() {
    els.name.value = state.name || '';
    els.start.value = state.startDate || '';
    renderTasks();
  }

  function renderTasks() {
    els.list.innerHTML = '';
    els.empty.style.display = state.tasks.length ? 'none' : '';
    topLevels().forEach(function (t, i) {
      els.list.appendChild(renderRow(t, String(i + 1), 0));
      childrenOf(t.id).forEach(function (c, j) {
        els.list.appendChild(renderRow(c, (i + 1) + '.' + (j + 1), 1));
      });
    });
  }

  function renderRow(task, wbs, level) {
    var row = document.createElement('div');
    row.className = 'task-row' + (level ? ' sub' : '');
    row.dataset.taskId = task.id;

    var isSummary = hasChildren(task.id);
    var deps = task.dependsOn || [];

    var chipsHtml = deps.map(function (did) {
      var d = findTask(did);
      return '<span class="chip">' + escapeHtml(d ? d.name : '(missing)') +
        '<button type="button" data-action="remove-dep" data-dep-id="' + did + '" title="Remove dependency">&times;</button></span>';
    }).join('');

    var depSelect = '';
    if (!isSummary) {
      var options = depCandidates(task)
        .filter(function (t) { return deps.indexOf(t.id) === -1 && String(t.name || '').trim() !== ''; })
        .map(function (t) { return '<option value="' + t.id + '">' + escapeHtml(t.name) + '</option>'; })
        .join('');
      depSelect = '<select data-field="dep" class="dep-select"' + (options ? '' : ' disabled') + '>' +
        '<option value="">+ add dependency&hellip;</option>' + options + '</select>';
    }

    var durCell = isSummary
      ? '<span class="auto-badge" title="Calculated from subtasks">auto</span>'
      : '<input type="number" min="0" step="1" data-field="durationDays" value="' + escapeHtml(task.durationDays) + '" aria-label="Duration in days (0 for milestone)">';

    var startCell = isSummary
      ? ''
      : '<input type="number" min="0" step="1" data-field="startDay" value="' +
        (task.startDay == null ? '' : escapeHtml(task.startDay)) +
        '" placeholder="auto" title="Cannot start before this day (day 0 = project start date)" aria-label="Earliest start day">';

    var depsCell = isSummary ? '<span class="hint">set on subtasks</span>' : chipsHtml + depSelect;

    row.innerHTML =
      '<div class="row-num">' + wbs + '</div>' +
      '<div class="row-controls">' +
        '<button type="button" data-action="up" title="Move up"' + (canMoveUp(task) ? '' : ' disabled') + '>&#9650;</button>' +
        '<button type="button" data-action="down" title="Move down"' + (canMoveDown(task) ? '' : ' disabled') + '>&#9660;</button>' +
      '</div>' +
      '<input class="t-name" type="text" data-field="name" value="' + escapeHtml(task.name) + '" placeholder="Task name">' +
      '<div class="cell dur">' + durCell + '</div>' +
      '<div class="cell start">' + startCell + '</div>' +
      '<div class="cell deps">' + depsCell + '</div>' +
      '<div class="row-actions">' +
        (level === 0
          ? '<button type="button" data-action="indent" title="Make subtask of the task above"' + (canIndent(task) ? '' : ' disabled') + '>&#8594;</button>'
          : '<button type="button" data-action="outdent" title="Move to top level">&#8592;</button>') +
        (level === 0 ? '<button type="button" data-action="add-sub" title="Add subtask">+ sub</button>' : '') +
        '<button type="button" data-action="delete" class="danger" title="Delete task">&times;</button>' +
      '</div>';
    return row;
  }

  /* ---------- events ---------- */

  els.name.addEventListener('input', function () { state.name = els.name.value; save(); });
  els.start.addEventListener('change', function () { state.startDate = els.start.value; save(); });

  els.list.addEventListener('input', function (e) {
    var rowEl = e.target.closest('.task-row');
    if (!rowEl) return;
    var task = findTask(rowEl.dataset.taskId);
    if (!task) return;
    var field = e.target.dataset.field;
    if (field === 'name') { task.name = e.target.value; save(); }
    else if (field === 'durationDays') { task.durationDays = e.target.value === '' ? '' : Number(e.target.value); save(); }
    else if (field === 'startDay') { task.startDay = e.target.value === '' ? null : Number(e.target.value); save(); }
  });

  els.list.addEventListener('change', function (e) {
    var rowEl = e.target.closest('.task-row');
    if (!rowEl) return;
    var task = findTask(rowEl.dataset.taskId);
    if (!task) return;
    var field = e.target.dataset.field;
    if (field === 'dep') {
      var depId = e.target.value;
      if (depId && (task.dependsOn || []).indexOf(depId) === -1) {
        task.dependsOn = (task.dependsOn || []).concat([depId]);
        save();
      }
      renderTasks();
    } else if (field === 'name' || field === 'durationDays' || field === 'startDay') {
      renderTasks();
    }
  });

  els.list.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;
    var rowEl = e.target.closest('.task-row');
    var task = rowEl && findTask(rowEl.dataset.taskId);
    if (!task) return;
    switch (btn.dataset.action) {
      case 'up': moveUp(task); break;
      case 'down': moveDown(task); break;
      case 'indent': indent(task); break;
      case 'outdent': outdent(task); break;
      case 'add-sub': addSubtask(task); break;
      case 'delete': deleteTask(task); break;
      case 'remove-dep':
        var depId = btn.dataset.depId;
        task.dependsOn = (task.dependsOn || []).filter(function (d) { return d !== depId; });
        break;
    }
    save();
    renderTasks();
  });

  els.addTask.addEventListener('click', function () {
    state.tasks.push(M.createTask('', { durationDays: 1 }));
    save();
    renderTasks();
    focusLastRowName();
  });

  function focusLastRowName() {
    var rows = els.list.querySelectorAll('.task-row');
    if (rows.length) {
      var input = rows[rows.length - 1].querySelector('.t-name');
      if (input) input.focus();
    }
  }

  if (els.sample) {
    els.sample.addEventListener('click', function () {
      if (state.tasks.length && !global.confirm('Replace your current tasks with the website launch sample?')) return;
      loadTemplate('website');
    });
  }

  function loadTemplate(kind) {
    var project = kind === 'engineering' ? M.engineeringProject() : M.sampleProject();
    state.name = project.name;
    state.startDate = project.startDate;
    state.tasks = project.tasks;
    save();
    render();
    if (els.template) els.template.value = kind;
    if (actionStatus) actionStatus.textContent = (kind === 'engineering' ? 'Engineering capstone' : 'Website launch') + ' starter loaded. Review and edit the assumptions.';
  }

  if (els.template) {
    els.template.addEventListener('change', function () {
      if (!els.template.value) return;
      if (state.tasks.length && !global.confirm('Replace your current project with this starter?')) {
        els.template.value = '';
        return;
      }
      loadTemplate(els.template.value);
    });
  }

  if (query.get('template') === 'engineering' && state.tasks.length === 0) loadTemplate('engineering');

  els.clear.addEventListener('click', function () {
    if (!global.confirm('Clear the whole project? This cannot be undone.')) return;
    state.name = '';
    state.startDate = M.todayIso();
    state.tasks = [];
    save();
    render();
    if (els.template) els.template.value = '';
    if (actionStatus) actionStatus.textContent = 'Project cleared.';
  });

  function downloadProject() {
    if (global.MPP.auth && !global.MPP.auth.canExportOrDownload()) {
      if (typeof showAuthModal === 'function') {
        showAuthModal('Create a free account or sign in to save and download project files.');
      } else if (actionStatus) {
        actionStatus.textContent = 'Account required: Please create a free account or sign in to download project files.';
      }
      return;
    }
    state.name = els.name.value.trim();
    var payload = JSON.stringify({ format: 'PlanBench project', version: 1, project: state }, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var slug = (state.name || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
    a.href = url;
    a.download = slug + '-planbench.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    if (actionStatus) actionStatus.textContent = 'Project backup downloaded. Keep it somewhere safe.';
  }

  function importProject(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(reader.result);
        var project = parsed && parsed.project ? parsed.project : parsed;
        if (!M.isValidProjectFile(project)) throw new Error('This file does not look like a PlanBench project.');
        var errors = M.validateProject(project);
        if (errors.length) throw new Error(errors.join(' '));
        var schedule = global.MPP.scheduler.scheduleProject(project);
        if (!schedule.ok) throw new Error(schedule.errors.join(' '));
        state = project;
        save();
        render();
        if (actionStatus) actionStatus.textContent = 'Project opened and saved in this browser.';
      } catch (error) {
        if (actionStatus) actionStatus.textContent = 'Could not open project: ' + error.message;
      }
      els.projectFile.value = '';
    };
    reader.onerror = function () {
      if (actionStatus) actionStatus.textContent = 'The selected file could not be read.';
      els.projectFile.value = '';
    };
    reader.readAsText(file);
  }

  if (els.exportProject) els.exportProject.addEventListener('click', downloadProject);
  if (els.importProject && els.projectFile) {
    els.importProject.addEventListener('click', function () { els.projectFile.click(); });
    els.projectFile.addEventListener('change', function () {
      if (els.projectFile.files && els.projectFile.files[0]) importProject(els.projectFile.files[0]);
    });
  }


  /* ---------- validation + build ---------- */

  function showErrors(list) {
    els.errors.innerHTML = '<h2>Please fix the following:</h2><ul>' +
      list.map(function (e) { return '<li>' + escapeHtml(e) + '</li>'; }).join('') + '</ul>';
    els.errors.classList.remove('hidden');
    els.errors.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function hideErrors() { els.errors.classList.add('hidden'); }

  function validateAndSchedule() {
    state.name = els.name.value.trim();
    state.startDate = els.start.value;
    save();
    var errors = M.validateProject(state);
    if (errors.length) { showErrors(errors); return null; }
    var sched = global.MPP.scheduler.scheduleProject(state);
    if (!sched.ok) { showErrors(sched.errors); return null; }
    hideErrors();
    return sched;
  }

  els.build.addEventListener('click', function () {
    if (validateAndSchedule()) global.location.href = 'chart.html';
  });

  els.exportCsv.addEventListener('click', function () {
    if (global.MPP.auth && !global.MPP.auth.canExportOrDownload()) {
      if (typeof showAuthModal === 'function') {
        showAuthModal('Create a free account or sign in to export CSV.');
      } else if (actionStatus) {
        actionStatus.textContent = 'Account required: Please create a free account or sign in to export CSV.';
      }
      return;
    }
    var sched = validateAndSchedule();
    if (sched) global.MPP.csv.exportProjectCsv(state, sched);
  });

  /* ---------- Authentication & Cloud Plans UI ---------- */

  function showAuthModal(message) {
    if (!els.authModal) return;
    if (message && els.authModalDesc) {
      els.authModalDesc.textContent = message;
    } else if (els.authModalDesc) {
      els.authModalDesc.textContent = 'Register for free to save unlimited plans to the cloud, access your projects anywhere, and export CSVs and project backups.';
    }
    if (els.authErrorMsg) els.authErrorMsg.style.display = 'none';
    els.authModal.classList.remove('hidden');
    if (els.authEmail) els.authEmail.focus();
  }

  function hideAuthModal() {
    if (els.authModal) els.authModal.classList.add('hidden');
  }

  function showCloudModal() {
    if (!els.cloudModal) return;
    renderCloudProjectsList();
    els.cloudModal.classList.remove('hidden');
  }

  function hideCloudModal() {
    if (els.cloudModal) els.cloudModal.classList.add('hidden');
  }

  function updateAuthUI() {
    if (!global.MPP.auth) return;
    var user = global.MPP.auth.getCurrentUser();
    if (user) {
      var projects = global.MPP.auth.listUserProjects(user.id);
      if (els.userDisplay) {
        els.userDisplay.style.display = 'inline-flex';
        var providerBadge = user.authProvider === 'google'
          ? '<span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:4px; font-weight:600;">Google</span> '
          : '';
        els.userDisplay.innerHTML = providerBadge + '<strong>' + escapeHtml(user.displayName || user.email) + '</strong> <span class="tier-tag">' + escapeHtml(user.subscriptionTier || 'free') + '</span>';
      }
      if (els.btnCloudPlans) {
        els.btnCloudPlans.style.display = 'inline-block';
        if (els.cloudCount) els.cloudCount.textContent = String(projects.length);
      }
      if (els.btnAuthAction) {
        els.btnAuthAction.textContent = 'Sign out';
        els.btnAuthAction.className = 'btn ghost';
      }
    } else {
      if (els.userDisplay) els.userDisplay.style.display = 'none';
      if (els.btnCloudPlans) els.btnCloudPlans.style.display = 'none';
      if (els.btnAuthAction) {
        els.btnAuthAction.textContent = 'Sign in / Sign up';
        els.btnAuthAction.className = 'btn primary';
      }
    }
  }

  function renderCloudProjectsList() {
    if (!els.cloudProjectsList || !global.MPP.auth) return;
    var user = global.MPP.auth.getCurrentUser();
    if (!user) return;
    var projects = global.MPP.auth.listUserProjects(user.id);
    if (els.cloudModalCount) els.cloudModalCount.textContent = String(projects.length);

    if (projects.length === 0) {
      els.cloudProjectsList.innerHTML = '<p class="empty" style="padding:12px 0;">No plans saved to the cloud yet. Click "Save current plan" above.</p>';
      return;
    }

    var html = '';
    for (var i = 0; i < projects.length; i++) {
      var p = projects[i];
      html += '<div class="cloud-project-item">' +
        '<div class="cloud-project-meta">' +
          '<strong>' + escapeHtml(p.name) + '</strong>' +
          '<span>' + escapeHtml(p.taskCount) + ' tasks &middot; Updated ' + (p.updatedAt ? p.updatedAt.slice(0, 10) : '') + '</span>' +
        '</div>' +
        '<div class="cloud-project-actions">' +
          '<button type="button" class="btn ghost small btn-load-cloud" data-id="' + escapeHtml(p.id) + '">Load</button>' +
          '<button type="button" class="btn ghost danger small btn-del-cloud" data-id="' + escapeHtml(p.id) + '">Delete</button>' +
        '</div>' +
      '</div>';
    }
    els.cloudProjectsList.innerHTML = html;

    var loadBtns = els.cloudProjectsList.querySelectorAll('.btn-load-cloud');
    for (var j = 0; j < loadBtns.length; j++) {
      loadBtns[j].addEventListener('click', function () {
        var pid = this.getAttribute('data-id');
        loadCloudProjectById(pid);
      });
    }

    var delBtns = els.cloudProjectsList.querySelectorAll('.btn-del-cloud');
    for (var k = 0; k < delBtns.length; k++) {
      delBtns[k].addEventListener('click', function () {
        var pid = this.getAttribute('data-id');
        deleteCloudProjectById(pid);
      });
    }
  }

  function loadCloudProjectById(projectId) {
    if (!global.MPP.auth) return;
    var user = global.MPP.auth.getCurrentUser();
    if (!user) return;
    var projects = global.MPP.auth.listUserProjects(user.id);
    var found = projects.find(function (p) { return p.id === projectId; });
    if (!found || !found.projectData) return;
    state = found.projectData;
    save();
    render();
    hideCloudModal();
    if (actionStatus) actionStatus.textContent = 'Loaded cloud plan: ' + found.name;
  }

  function deleteCloudProjectById(projectId) {
    if (!global.confirm('Delete this plan from your cloud storage?')) return;
    var res = global.MPP.auth.deleteCloudProject(projectId);
    if (res.ok) {
      renderCloudProjectsList();
      updateAuthUI();
      if (actionStatus) actionStatus.textContent = 'Plan removed from cloud.';
    } else {
      global.alert(res.error || 'Could not delete project.');
    }
  }

  function saveCurrentToCloud() {
    if (!global.MPP.auth) return;
    var user = global.MPP.auth.getCurrentUser();
    if (!user) {
      showAuthModal('Please create an account or sign in to save your plan to the cloud.');
      return;
    }
    state.name = els.name.value.trim() || 'Untitled Project';
    state.startDate = els.start.value;
    var res = global.MPP.auth.saveCloudProject(state, state.name);
    if (res.ok) {
      state.id = res.project.id;
      save();
      updateAuthUI();
      renderCloudProjectsList();
      if (actionStatus) actionStatus.textContent = 'Plan saved to your cloud account (' + res.userProjectsCount + ' saved).';
    } else {
      if (res.quotaExceeded) {
        global.alert(res.error);
      } else {
        global.alert(res.error || 'Failed to save to cloud.');
      }
    }
  }

  if (els.btnAuthAction) {
    els.btnAuthAction.addEventListener('click', function () {
      var user = global.MPP.auth ? global.MPP.auth.getCurrentUser() : null;
      if (user) {
        if (global.confirm('Sign out of ' + (user.email || 'your account') + '?')) {
          global.MPP.auth.logout();
          updateAuthUI();
          if (actionStatus) actionStatus.textContent = 'Signed out.';
        }
      } else {
        showAuthModal();
      }
    });
  }

  if (els.btnGoogleAuth) {
    els.btnGoogleAuth.addEventListener('click', function () {
      // In production with client ID, Google Identity Services triggers here.
      // If running standalone or offline demo, prompt or simulate seamlessly:
      var promptEmail = global.prompt ? global.prompt('Sign in with Google Account email:', 'user@gmail.com') : 'user@gmail.com';
      if (!promptEmail) return;
      var clean = promptEmail.trim();
      var defaultName = clean.split('@')[0];
      var displayName = defaultName.charAt(0).toUpperCase() + defaultName.slice(1);
      var res = global.MPP.auth.loginWithGoogle({
        email: clean,
        displayName: displayName
      });
      if (!res.ok) {
        if (els.authErrorMsg) {
          els.authErrorMsg.textContent = res.error || 'Google sign-in failed.';
          els.authErrorMsg.style.display = 'block';
        }
        return;
      }
      hideAuthModal();
      updateAuthUI();
      if (actionStatus) actionStatus.textContent = 'Signed in with Google as ' + (res.user.displayName || res.user.email) + '! Free tier active.';
    });
  }

  if (els.btnCloseAuthModal) {
    els.btnCloseAuthModal.addEventListener('click', hideAuthModal);
  }

  if (els.authForm) {
    els.authForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = (els.authEmail ? els.authEmail.value : '').trim();
      var name = (els.authName ? els.authName.value : '').trim();
      if (!email) return;

      var res = global.MPP.auth.createAccount({ email: email, displayName: name });
      if (!res.ok) {
        if (els.authErrorMsg) {
          els.authErrorMsg.textContent = res.error || 'Could not create account.';
          els.authErrorMsg.style.display = 'block';
        }
        return;
      }

      hideAuthModal();
      updateAuthUI();
      if (actionStatus) actionStatus.textContent = 'Welcome, ' + (res.user.displayName || res.user.email) + '! Free account active (unlimited cloud plans).';
    });
  }

  if (els.btnCloudPlans) {
    els.btnCloudPlans.addEventListener('click', showCloudModal);
  }

  if (els.btnCloseCloudModal) {
    els.btnCloseCloudModal.addEventListener('click', hideCloudModal);
  }

  if (els.btnSaveCurrentCloud) {
    els.btnSaveCurrentCloud.addEventListener('click', saveCurrentToCloud);
  }

  updateAuthUI();

  render();
})(typeof window !== 'undefined' ? window : globalThis);
