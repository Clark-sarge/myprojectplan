import { test } from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage for node environment
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) || null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
};

import '../js/model.js';
import '../js/auth.js';

const M = globalThis.MPP.model;
const A = globalThis.MPP.auth;

test('auth: visitors initially have no account and cannot export or download', () => {
  globalThis.localStorage.clear();
  assert.equal(A.getCurrentUser(), null);
  assert.equal(A.canExportOrDownload(), false);
});

test('auth: creating an account succeeds and sets free tier with max 3 cloud plans', () => {
  globalThis.localStorage.clear();
  const res = A.createAccount({ email: 'student@pct.edu', displayName: 'Clark' });
  assert.equal(res.ok, true);
  assert.equal(res.user.email, 'student@pct.edu');
  assert.equal(res.user.subscriptionTier, 'free');
  assert.equal(res.user.maxCloudProjects, 3);
  assert.equal(A.canExportOrDownload(), true);

  // Verifies usage event logged
  const events = A.getUsageEvents(res.user.id);
  assert.ok(events.some(e => e.eventName === 'account_created'));
});

test('auth: invalid email is rejected during account creation', () => {
  const bad = A.createAccount({ email: 'not-an-email' });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /valid email/i);
});

test('auth: signing in or creating account with Google links account properly', () => {
  globalThis.localStorage.clear();
  const res = A.loginWithGoogle({
    email: 'clark@google.com',
    displayName: 'Clark Sarge',
    picture: 'https://example.com/photo.jpg',
    sub: 'google-sub-12345'
  });
  assert.equal(res.ok, true);
  assert.equal(res.user.email, 'clark@google.com');
  assert.equal(res.user.displayName, 'Clark Sarge');
  assert.equal(res.user.authProvider, 'google');
  assert.equal(res.user.subscriptionTier, 'free');
  assert.equal(res.user.maxCloudProjects, 3);
  assert.equal(A.canExportOrDownload(), true);

  // Check usage event
  const events = A.getUsageEvents(res.user.id);
  assert.ok(events.some(e => e.eventName === 'google_login'));

  // Invalid email from Google is rejected
  const badGoogle = A.loginWithGoogle({ email: 'bad-email' });
  assert.equal(badGoogle.ok, false);
  assert.match(badGoogle.error, /valid email/i);
});

test('auth: saving cloud project requires an account', () => {
  globalThis.localStorage.clear();
  const p = M.createProject('Test Project', '2026-01-01');
  const res = A.saveCloudProject(p);
  assert.equal(res.ok, false);
  assert.equal(res.requireAccount, true);
});

test('auth: free tier allows saving up to 3 cloud plans and enforces quota on 4th', () => {
  globalThis.localStorage.clear();
  const acc = A.createAccount({ email: 'user@example.com' });
  assert.equal(acc.ok, true);

  const p1 = M.createProject('Plan 1', '2026-01-01');
  p1.id = 'p1';
  const p2 = M.createProject('Plan 2', '2026-01-01');
  p2.id = 'p2';
  const p3 = M.createProject('Plan 3', '2026-01-01');
  p3.id = 'p3';
  const p4 = M.createProject('Plan 4', '2026-01-01');
  p4.id = 'p4';

  const res1 = A.saveCloudProject(p1);
  assert.equal(res1.ok, true);
  assert.equal(res1.userProjectsCount, 1);

  const res2 = A.saveCloudProject(p2);
  assert.equal(res2.ok, true);
  assert.equal(res2.userProjectsCount, 2);

  const res3 = A.saveCloudProject(p3);
  assert.equal(res3.ok, true);
  assert.equal(res3.userProjectsCount, 3);

  // 4th plan should be blocked by free tier quota
  const res4 = A.saveCloudProject(p4);
  assert.equal(res4.ok, false);
  assert.equal(res4.quotaExceeded, true);
  assert.match(res4.error, /Free tier limit reached/);

  // Updating an existing plan within the 3 should succeed
  p2.name = 'Plan 2 Updated';
  const updateRes = A.saveCloudProject(p2);
  assert.equal(updateRes.ok, true);

  // Deleting one plan allows adding another
  const delRes = A.deleteCloudProject('p1');
  assert.equal(delRes.ok, true);
  assert.equal(delRes.remaining, 2);

  const res4AfterDelete = A.saveCloudProject(p4);
  assert.equal(res4AfterDelete.ok, true);
  assert.equal(res4AfterDelete.userProjectsCount, 3);
});
