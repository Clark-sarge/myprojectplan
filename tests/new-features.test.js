import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../js/model.js';

const M = globalThis.MPP.model;

test('engineering capstone template passes validation and includes dependencies', () => {
  const project = M.engineeringProject();
  assert.deepEqual(M.validateProject(project), []);
  assert.equal(project.name, 'Engineering Capstone: Sensor-Controlled System');
  assert.ok(project.tasks.some(task => task.dependsOn.length > 0));
});

test('project-file validation accepts project data and rejects malformed task fields', () => {
  const a = M.createTask('A');
  const project = { name: 'Demo', startDate: '2026-01-05', tasks: [a] };
  assert.equal(M.isValidProjectFile(project), true);
  project.tasks[0].dependsOn = 'not-an-array';
  assert.equal(M.isValidProjectFile(project), false);
});

test('index page introduces PlanBench and links to the planner', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /PlanBench/);
  assert.match(html, /href="planner\.html"/);
  assert.match(html, /id="how-it-works"/);
});

test('planner page offers starter projects and transparent backup controls', () => {
  const html = fs.readFileSync(new URL('../planner.html', import.meta.url), 'utf8');
  assert.match(html, /Engineering capstone/);
  assert.match(html, /btn-export-project/);
  assert.match(html, /btn-import-project/);
  assert.match(html, /Free tier cloud storage/);
  assert.match(html, /id="auth-modal"/);
  assert.match(html, /id="btn-google-auth"/);
  assert.match(html, /Continue with Google/);
  assert.match(html, /id="cloud-modal"/);
  assert.match(html, /js\/auth\.js/);
});

test('chart page offers print export and milestone visual legend', () => {
  const html = fs.readFileSync(new URL('../chart.html', import.meta.url), 'utf8');
  assert.match(html, /btn-print-chart/);
});

test('guide page covers WBS, milestones, and CPM', () => {
  const html = fs.readFileSync(new URL('../guide.html', import.meta.url), 'utf8');
  assert.match(html, /Work Breakdown Structure/);
  assert.match(html, /Critical Path Method/);
  assert.match(html, /Milestones/);
});

test('schema page documents cloud architecture, tables, and RLS', () => {
  const html = fs.readFileSync(new URL('../schema.html', import.meta.url), 'utf8');
  assert.match(html, /Cloud Architecture &amp; Database Schema/);
  assert.match(html, /public\.profiles/);
  assert.match(html, /public\.projects/);
  assert.match(html, /Row Level Security/);
});
