(function (global) {
  'use strict';

  var USER_KEY = 'planbench.auth.user.v1';
  var CLOUD_PROJECTS_KEY = 'planbench.cloud.projects.v1';
  var USAGE_EVENTS_KEY = 'planbench.usage.events.v1';
  var MAX_FREE_PROJECTS = Infinity;

  function nowIso() {
    return new Date().toISOString();
  }

  function generateUuid(prefix) {
    return (prefix || 'usr') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function sanitizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitizeEmail(email));
  }

  function getCurrentUser() {
    try {
      var raw = global.localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setCurrentUser(user) {
    try {
      if (!user) {
        global.localStorage.removeItem(USER_KEY);
      } else {
        global.localStorage.setItem(USER_KEY, JSON.stringify(user));
      }
      return true;
    } catch {
      return false;
    }
  }

  function logUsageEvent(eventName, metadata) {
    try {
      var user = getCurrentUser();
      var raw = global.localStorage.getItem(USAGE_EVENTS_KEY);
      var events = raw ? JSON.parse(raw) : [];
      var event = {
        id: 'evt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
        userId: user ? user.id : null,
        userEmail: user ? user.email : null,
        eventName: eventName,
        metadata: metadata || {},
        createdAt: nowIso()
      };
      events.push(event);
      if (events.length > 500) events = events.slice(events.length - 500);
      global.localStorage.setItem(USAGE_EVENTS_KEY, JSON.stringify(events));
      return event;
    } catch {
      return null;
    }
  }

  function getUsageEvents(userId) {
    try {
      var raw = global.localStorage.getItem(USAGE_EVENTS_KEY);
      var events = raw ? JSON.parse(raw) : [];
      if (!userId) return events;
      return events.filter(function (e) { return e.userId === userId; });
    } catch {
      return [];
    }
  }

  function createAccount(opts) {
    opts = opts || {};
    var email = sanitizeEmail(opts.email);
    if (!isValidEmail(email)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }

    var displayName = String(opts.displayName || '').trim();
    if (!displayName) {
      displayName = email.split('@')[0];
    }

    var user = {
      id: generateUuid('usr'),
      email: email,
      displayName: displayName,
      subscriptionTier: 'free',
      authProvider: 'email',
      maxCloudProjects: MAX_FREE_PROJECTS,
      createdAt: nowIso(),
      lastActiveAt: nowIso()
    };

    setCurrentUser(user);
    logUsageEvent('account_created', { email: user.email, tier: user.subscriptionTier });
    return { ok: true, user: user };
  }

  function login(opts) {
    opts = opts || {};
    var email = sanitizeEmail(opts.email);
    if (!isValidEmail(email)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }

    var existing = getCurrentUser();
    var user;
    if (existing && existing.email === email) {
      user = existing;
      user.lastActiveAt = nowIso();
    } else {
      user = {
        id: generateUuid('usr'),
        email: email,
        displayName: opts.displayName || email.split('@')[0],
        subscriptionTier: 'free',
        authProvider: 'email',
        maxCloudProjects: MAX_FREE_PROJECTS,
        createdAt: nowIso(),
        lastActiveAt: nowIso()
      };
    }

    setCurrentUser(user);
    logUsageEvent('user_login', { email: user.email });
    return { ok: true, user: user };
  }

  function loginWithGoogle(googleProfile) {
    googleProfile = googleProfile || {};
    var email = sanitizeEmail(googleProfile.email);
    if (!isValidEmail(email)) {
      return { ok: false, error: 'A valid email from Google is required.' };
    }

    var existing = getCurrentUser();
    var user;
    if (existing && existing.email === email) {
      user = existing;
      user.lastActiveAt = nowIso();
      user.authProvider = user.authProvider || 'google';
      if (googleProfile.displayName && (!user.displayName || user.displayName === email.split('@')[0])) {
        user.displayName = googleProfile.displayName;
      }
      if (googleProfile.avatarUrl) {
        user.avatarUrl = googleProfile.avatarUrl;
      }
    } else {
      user = {
        id: generateUuid('usr-g'),
        email: email,
        displayName: googleProfile.displayName || googleProfile.name || email.split('@')[0],
        avatarUrl: googleProfile.avatarUrl || googleProfile.picture || null,
        googleId: googleProfile.sub || googleProfile.googleId || null,
        subscriptionTier: 'free',
        authProvider: 'google',
        maxCloudProjects: MAX_FREE_PROJECTS,
        createdAt: nowIso(),
        lastActiveAt: nowIso()
      };
    }

    setCurrentUser(user);
    logUsageEvent('google_login', { email: user.email, provider: 'google' });
    return { ok: true, user: user };
  }

  function logout() {
    var user = getCurrentUser();
    if (user) {
      logUsageEvent('user_logout', { email: user.email });
    }
    setCurrentUser(null);
    return { ok: true };
  }

  function getAllCloudProjects() {
    try {
      var raw = global.localStorage.getItem(CLOUD_PROJECTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function setAllCloudProjects(list) {
    try {
      global.localStorage.setItem(CLOUD_PROJECTS_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }

  function listUserProjects(userId) {
    if (!userId) {
      var user = getCurrentUser();
      if (!user) return [];
      userId = user.id;
    }
    var all = getAllCloudProjects();
    return all.filter(function (p) { return p.userId === userId && !p.isArchived; });
  }

  function saveCloudProject(projectData, customName) {
    var user = getCurrentUser();
    if (!user) {
      return {
        ok: false,
        requireAccount: true,
        error: 'Please create a free account or sign in to save your plan to the cloud.'
      };
    }

    if (!projectData || typeof projectData !== 'object') {
      return { ok: false, error: 'Invalid project data.' };
    }

    var userProjects = listUserProjects(user.id);
    var projectId = projectData.id;
    var existingIndex = -1;
    var all = getAllCloudProjects();

    for (var i = 0; i < all.length; i++) {
      if (all[i].id === projectId && all[i].userId === user.id) {
        existingIndex = i;
        break;
      }
    }

    // If user has a numerical maxCloudProjects quota set and exceeded, enforce it
    if (existingIndex === -1 && typeof user.maxCloudProjects === 'number' && isFinite(user.maxCloudProjects) && userProjects.length >= user.maxCloudProjects) {
      return {
        ok: false,
        quotaExceeded: true,
        maxAllowed: user.maxCloudProjects,
        currentCount: userProjects.length,
        error: 'Storage limit reached: you can store up to ' + user.maxCloudProjects + ' cloud plans. Delete an old plan to make room.'
      };
    }

    var tasks = Array.isArray(projectData.tasks) ? projectData.tasks : [];
    var milestoneCount = 0;
    for (var t = 0; t < tasks.length; t++) {
      if (Number(tasks[t].durationDays) === 0) milestoneCount++;
    }

    var record = {
      id: projectId || generateUuid('prj'),
      userId: user.id,
      name: customName || projectData.name || 'Untitled Project',
      startDate: projectData.startDate || (new Date().toISOString().slice(0, 10)),
      projectData: JSON.parse(JSON.stringify(projectData)),
      taskCount: tasks.length,
      milestoneCount: milestoneCount,
      isArchived: false,
      updatedAt: nowIso(),
      createdAt: existingIndex !== -1 ? all[existingIndex].createdAt : nowIso()
    };

    if (existingIndex !== -1) {
      all[existingIndex] = record;
    } else {
      all.push(record);
    }

    setAllCloudProjects(all);
    logUsageEvent('save_cloud_project', { projectId: record.id, name: record.name, taskCount: tasks.length });

    return {
      ok: true,
      project: record,
      userProjectsCount: listUserProjects(user.id).length,
      maxAllowed: user.maxCloudProjects
    };
  }

  function deleteCloudProject(projectId) {
    var user = getCurrentUser();
    if (!user) return { ok: false, error: 'Authentication required.' };
    var all = getAllCloudProjects();
    var found = false;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === projectId && all[i].userId === user.id) {
        all.splice(i, 1);
        found = true;
        break;
      }
    }
    if (found) {
      setAllCloudProjects(all);
      logUsageEvent('delete_cloud_project', { projectId: projectId });
      return { ok: true, remaining: listUserProjects(user.id).length };
    }
    return { ok: false, error: 'Project not found.' };
  }

  function canExportOrDownload() {
    var user = getCurrentUser();
    return !!user;
  }

  global.MPP = global.MPP || {};
  global.MPP.auth = {
    USER_KEY: USER_KEY,
    CLOUD_PROJECTS_KEY: CLOUD_PROJECTS_KEY,
    USAGE_EVENTS_KEY: USAGE_EVENTS_KEY,
    MAX_FREE_PROJECTS: MAX_FREE_PROJECTS,
    getCurrentUser: getCurrentUser,
    setCurrentUser: setCurrentUser,
    createAccount: createAccount,
    login: login,
    loginWithGoogle: loginWithGoogle,
    logout: logout,
    isValidEmail: isValidEmail,
    listUserProjects: listUserProjects,
    saveCloudProject: saveCloudProject,
    deleteCloudProject: deleteCloudProject,
    canExportOrDownload: canExportOrDownload,
    logUsageEvent: logUsageEvent,
    getUsageEvents: getUsageEvents
  };

})(typeof window !== 'undefined' ? window : globalThis);
