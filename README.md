# PlanBench

PlanBench is a lightweight project scheduling tool for learning how tasks,
dependencies, and critical paths shape a plan. It is designed for technical
courses, student project work, and instructors teaching project planning.

It currently runs entirely in the browser: no account or server is required,
and projects are stored in that browser's local storage. Download a JSON backup
to move or protect your work; nothing syncs to the cloud yet.

## Features

- **Education-focused entry point** — explain the workflow and start with an
  empty plan or a worked engineering capstone / website launch example.
- **Task planning** — organize tasks and one level of subtasks, set durations in
  calendar days, create finish-to-start dependencies, and set optional earliest
  starts.
- **Gantt chart** — summary bars, dependency arrows, weekend shading, today
  marker, and a highlighted critical path.
- **Critical path** — forward/backward scheduling computes the longest chain and
  per-task slack.
- **Portable project backup** — save and reopen project JSON files; also export
  a schedule CSV with calculated dates and criticality.
- **Local autosave** — your plan stays in your browser. Clearing browser data or
  switching devices can remove it; keep a project-file backup.

## Getting started

**Live demo:** https://clark-sarge.github.io/myprojectplan/ (GitHub Pages; your
project data stays in your own browser)

No installation is required. Open `index.html` for the introduction and `planner.html`
to create a plan, or serve the folder over HTTP:

```
npm install
npm start
```

Then:

1. Start with a blank plan or select an example project.
2. Enter a project name and start date.
3. Add tasks and subtasks, set durations, and choose dependencies.
4. Click **Build Gantt chart** to review the schedule and critical path.
5. Use **Save project file** to back up a portable JSON file; **Open project
   file** restores one. **Export CSV** downloads the scheduled rows.

Durations use calendar days (weekends included). A finish-to-start successor
starts when its prerequisites finish.

## Tests

```
npm test
npm run lint
```

Unit tests (`node:test`, no runtime dependencies) cover validation, templates,
project-file validation, scheduling (including critical path and slack), and
CSV output. GitHub Actions runs tests and lint on every push and pull request.

## How scheduling works

- **Finish-to-start**: a task starts the day its dependencies finish (or later,
  if an earliest-start day is set).
- **Summary rows** (tasks with subtasks) automatically span their subtasks;
  their own duration and dependencies are ignored.
- **Depending on a summary row** means "after all of its subtasks finish".
- **Circular dependencies** are detected and reported with the task names.

## Project structure

```
index.html      Education-focused landing page
planner.html    Project builder
chart.html      Gantt chart page
guide.html      Hands-on planning guide
css/styles.css  Styling
js/model.js     Data model, validation, localStorage persistence
js/scheduler.js Dependency resolution and scheduling engine
js/build.js     Planner logic, templates, project backup/import
js/gantt.js     SVG chart renderer
js/csv.js       CSV export
schema.sql      PostgreSQL database schema & RLS security model
docs/           Architecture documentation & cloud sync design
tests/          Unit tests (node:test)
```

## Product notes

PlanBench is a working name; confirm domain and trademark availability before
making it a permanent identity. The current version is a local-first teaching
prototype, not a multi-user cloud product: there are no accounts, cloud sync,
classroom roster, sharing, or instructor review features.
