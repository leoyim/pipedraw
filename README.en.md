<div align="center">
  <img src="assets/logo.png" alt="PipeDraw" width="220" />

  # PipeDraw

  **A bidirectional visual IDE for Jenkins Declarative Pipelines — canvas and Jenkinsfile, always in sync.**

  English · [简体中文](./README.md)

  [![License: MIT](https://img.shields.io/badge/license-MIT-4338CA.svg)](./LICENSE)
  [![Node.js](https://img.shields.io/badge/node-%3E%3D20-0D9488.svg)](https://nodejs.org/)
  [![Vue 3](https://img.shields.io/badge/vue-3-42b883.svg)](https://vuejs.org/)
  [![TypeScript](https://img.shields.io/badge/typescript-5-3178c6.svg)](https://www.typescriptlang.org/)
  [![PRs Welcome](https://img.shields.io/badge/PRs-welcome-F59E0B.svg)](./README.en.md#contributing)
</div>

---

## Introduction

**PipeDraw** is an open-source visual authoring tool for Jenkins **Declarative Pipelines**. It unifies drag-and-drop/form-based editing with hand-written Jenkinsfiles on a single Pipeline IR:

- **Canvas-first (canvas perspective)**: visually compose stages, steps, parallel branches, nested stages, matrices, `when`, `post`, and pipeline-level configuration while PipeDraw generates the Jenkinsfile in real time.
- **Script-first (script perspective)**: move the Jenkinsfile panel to the left and edit it directly. Changes are parsed with a 300ms debounce and render the graph live. The canvas becomes read-only, while pipeline configuration (shared libraries, agent, environment, parameters, options, triggers, tools) stays editable and is synced back into the script.
- **Nothing is silently lost**: unknown steps, `script { }` blocks, and Scripted/Groovy fragments are preserved verbatim as `opaque-code` / `script-block` nodes.
- **Canvas ⇄ script sync**: scrolling the canvas moves the script panel to the Jenkinsfile code of the stage currently in view, so changes are easy to follow.

## Preview

> The demo and screenshots come from the running PipeDraw app (UI shown in Chinese; use the `EN / 中文` toggle in the top-right corner to switch to English).

### Demo: Configure a Jenkins release pipeline from scratch

![PipeDraw release pipeline demo](documentation/assets/hero.gif)

> ~100 seconds: open the Jenkinsfile panel first, then configure pipeline settings (libraries / agent / environment / parameters / options / triggers / tools) → author stages and steps for PipeDraw's own build, test and deploy flow → `when` / parallel / `post` → script perspective → both the local parser and the official Jenkins Linter pass. Subtitles use LXGW WenKai.

### Canvas perspective

![PipeDraw canvas perspective](documentation/assets/screenshot-canvas.png)

### Script perspective (editable Jenkinsfile on the left)

![PipeDraw script perspective](documentation/assets/screenshot-script-mode.png)

### Pipeline settings

![PipeDraw pipeline settings](documentation/assets/screenshot-settings.png)

### Dual validation (local parser + Jenkins official Linter)

![PipeDraw dual validation](documentation/assets/screenshot-validation.png)

## Features

### Visual authoring (IR → Jenkinsfile)
- **Structure**: sequential `steps`, `parallel` (with `failFast`), nested `stages`, and `matrix` (axis editing)
- **Lifecycle & conditions**: stage/pipeline `environment`, `post` (8 conditions), `when` conditions (branch, environment, equals, expression, tag, changeRequest, changeset, etc. plus `allOf/anyOf/not` composition)
- **Pipeline configuration**: shared libraries `libraries`, `agent` (any/none/label/docker/dockerfile/kubernetes), `parameters`, `options`, `triggers`, `tools`
- **19 built-in components**: `echo`, `error`, `sleep`, `sh`, `bat`, `powershell`, `checkout`, `git`, `junit`, `archiveArtifacts`, `stash`, `unstash`, `timeout`, `retry`, `dir`, `withCredentials`, `withEnv`, `catchError`, `script` — driven by an extensible component registry
- **Property panel**: parameter forms rendered dynamically from component definitions (text / number / boolean / enum / expression / credentials reference, etc.)

### Script capabilities (Jenkinsfile → IR / live editing)
- **Custom Jenkinsfile / Groovy syntax highlighting** via a registered Monarch tokenizer (comments, GString interpolation, triple-quoted strings, Jenkins DSL keywords & steps, etc.)
- **5 classic color themes**: Classic Light (VS Light), Classic Dark (VS Dark), Monokai, GitHub, Dracula — persisted in `localStorage`
- **Two-way sync in script mode**: edit the Jenkinsfile on the left; the graph and configuration re-render live. If parsing fails, the last valid canvas is preserved and the error is displayed
- **Script panel UX**: hidden by default; toggled from the `Jenkinsfile` icon in the bottom status bar; collapsible into a thin strip, permanently docked, supports import parsing, and exports `.groovy` files directly (`name-version-timestamp.groovy`)

### Validation & persistence
- **Dual validation**: local recursive-descent parser (millisecond feedback) + Jenkins official Declarative Linter (`pipeline-model-converter/validate`, optional, with graceful degradation)
- **Documents & versions**: MySQL-backed document CRUD and revision history (each effective save increments the revision); without a database, the server runs in degraded mode (components/convert/validate APIs remain available)
- **Lossless preservation**: unknown steps are recorded with their raw code; Scripted fragments and complex Groovy are preserved as non-silently-deletable nodes

### UI & engineering
- Vue 3 + TypeScript + Vite + Monaco Editor without heavyweight UI frameworks
- 5 UI accent themes (blue/red/orange/purple/green) combined independently with syntax themes
- Bilingual UI (Chinese / English) with a top-bar language toggle and persisted preference
- Unified root scripts for development, production build, cleanup, tests, and release packaging
- Local development, single-process production deployment, and Docker / Docker Compose deployment
- Chinese & English READMEs and technical documentation

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Vue 3, Vite 6, TypeScript, Monaco Editor |
| Backend | Node.js (≥ 20), TypeScript, Express 4, mysql2 |
| Conversion engine | Custom Jenkinsfile tokenizer / recursive-descent parser / IR generator |
| Storage | MySQL 8 (`pipeline_document` / `pipeline_revision` / `component_definition`) |
| Testing | Vitest (18 round-trip test cases) |
| Deployment | Built-in static hosting, Docker multi-stage build, Docker Compose |

## Quick Start

### Prerequisites

- **Node.js ≥ 20** (22 LTS recommended) and npm ≥ 10
- **MySQL 8** (optional: the server starts in degraded mode without it; convert/component/validate APIs stay available, document saving is disabled)
- **Jenkins Controller** (optional: enables official Declarative Linter validation; falls back to local validation when unreachable)
- **Docker + Docker Compose** (optional, for containerized deployment)

### 1. Clone and install dependencies

```bash
git clone https://github.com/leoyim/pipedraw.git
cd pipedraw
npm run setup
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` as needed (full variable reference: [Technical Guide · Configuration](./documentation/en/TECHNICAL.md#configuration)):

```dotenv
PORT=7400
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=jenkins_ci_visual
JENKINS_URL=http://localhost:8080
# JENKINS_USER=admin
# JENKINS_TOKEN=your-jenkins-api-token
```

When using MySQL, create the database first (tables and built-in component seed data are created automatically and idempotently at startup):

```sql
CREATE DATABASE jenkins_ci_visual CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 3. Start the development environment

```bash
npm run dev
```

- Web (Vite): <http://localhost:7401>, with `/api` proxied to the backend
- API (Express): <http://localhost:7400>

### 4. Production build & run

```bash
npm run build     # builds server/dist and web/dist
npm start         # http://localhost:7400 — one process serves both the API and the web UI
```

### 5. Containerized deployment (Docker / Docker Compose)

```bash
cp .env.example .env   # optional: override port, database, and Jenkins settings
npm run docker:deploy  # build image + start app/MySQL + wait for health
# open http://localhost:7400
```

Or run the steps individually:

```bash
npm run docker:build                 # build image pipedraw:local
npm run docker:up                    # start app + MySQL in background (builds first)
npm run docker:logs                  # follow container logs
npm run docker -- down -v            # stop containers and remove the MySQL volume
```

`docker-compose.yml` starts MySQL 8 together with the app. The database host inside containers is controlled by `COMPOSE_DB_HOST` (default `mysql`); local non-container runs still use `DB_HOST` from `.env`. Point `JENKINS_URL` at your Jenkins instance (host or remote) to enable the official Linter.

### Common scripts

| Command | Description |
| --- | --- |
| `npm run setup` | Install dependencies for `server` and `web` |
| `npm run dev` | Start backend (watch) and frontend (Vite) concurrently |
| `npm run dev:server` / `npm run dev:web` | Start one side only |
| `npm run build` | Production build: `server/dist` + `web/dist` |
| `npm start` | Start the production server and serve the built web UI (requires `npm run build`) |
| `npm test` | Run the 18 conversion round-trip tests |
| `npm run check` | Repository checks: JSON, asset refs, placeholders, DB defaults, ignored paths |
| `npm run check:types` | Backend TypeScript `--noEmit` type check |
| `npm run check:all` | Quality checks + type check + tests + build |
| `npm run clean` | Remove build outputs and `release/` |
| `npm run release` | Local release packaging (tests + build + bundle + tar.gz; **never pushes automatically**) |
| `npm run docker:build` | Build the `pipedraw:local` Docker image |
| `npm run docker:up` / `npm run docker:down` | Start / stop app + MySQL in the background |
| `npm run docker:logs` / `npm run docker:ps` | Follow logs / show container status |
| `npm run docker:deploy` | Build + start + wait for health check |

## Usage Examples

### Example 1: Visual authoring → Jenkinsfile

1. Open the app. The script panel is hidden by default; click the **Jenkinsfile** icon on the right of the status bar to open it.
2. Click **Add stage** on the canvas, then use the **+** picker to insert components such as `sh` and `junit`.
3. Click the **Pipeline** button (top-left, next to the pipeline name) to open **Pipeline settings**: configure shared libraries, agent, environment, parameters, options, triggers, and tools.
4. Every canvas change regenerates the Jenkinsfile in the script panel; it can be exported as `name-version-timestamp.groovy`.

Generated Jenkinsfile example:

```groovy
pipeline {
    agent any
    environment {
        APP_ENV = 'production'
    }
    stages {
        stage('Build') {
            steps {
                sh 'mvn -B clean package'
                junit 'target/surefire-reports/*.xml'
            }
        }
        stage('Deploy') {
            when {
                branch 'main'
            }
            steps {
                echo 'deploying...'
            }
        }
    }
    post {
        always {
            archiveArtifacts 'target/*.jar'
        }
    }
}
```

### Example 2: Edit Jenkinsfile on the left (script mode)

1. Click the **swap** icon in the script panel header to move the Jenkinsfile to the left.
2. The editor becomes editable; within 300ms the script is parsed and the read-only canvas and configuration update live (e.g. adding a `stage` appears immediately on the canvas).
3. The canvas shows a “canvas read-only in script mode” badge and ignores edits; **Pipeline settings** remain editable at any time and regenerate/sync the script after changes.
4. If the script has a syntax error, the canvas keeps the last valid result while the panel header shows “Parse failed” with line/message details.

### Example 3: Import, validate, save, and export

- **Import**: click the upload icon in the script panel header, paste a Jenkinsfile and click parse to render it on the canvas. Non-visualizable fragments are preserved and flagged.
- **Validate**: click the measuring-cup icon to run local parsing + the official Jenkins Linter; diagnostics appear in the panel's diagnostics area.
- **Save & versions**: click **Save** (or `Ctrl+S`) to persist to MySQL and bump the revision; saving without effective changes does not create redundant versions.
- **Export**: click the download icon to export the current Jenkinsfile as `name-vRevision-YYYYMMDD-HHmmss.groovy`.

### Example 4: Call the conversion API

```bash
curl -X POST http://localhost:7400/api/convert/parse \
  -H 'Content-Type: application/json' \
  -d '{"jenkinsfile":"pipeline {\n    agent any\n    stages {\n        stage(\"Build\") { steps { echo \"hello\" } }\n    }\n}"}'
```

See [Technical Guide · API](./documentation/en/TECHNICAL.md#api-reference) for the full reference.

## Directory Structure

```text
pipedraw/
├── README.md / README.en.md        # Chinese / English READMEs
├── LICENSE                         # MIT License
├── package.json                    # Root scripts: setup / dev / build / start / test / clean / release / docker
├── scripts/                        # Cross-platform Node build & deployment scripts
│   ├── setup.mjs                   # Install dependencies
│   ├── dev.mjs                     # Run server + web in dev mode
│   ├── build.mjs                   # Production build (server + web)
│   ├── clean.mjs                   # Clean build and release artifacts
│   ├── release.mjs                 # Tests + build + release bundle + tar.gz
│   └── docker.mjs                  # Docker build / up / logs / down / deploy
├── server/                         # Backend: conversion API + persistence + Linter proxy
│   ├── src/
│   │   ├── server.ts               # Express entry (API + production static hosting)
│   │   ├── env.ts                  # Zero-dependency .env loader
│   │   ├── ir/                     # IR types and normalize
│   │   ├── parser/                 # Jenkinsfile tokenizer + recursive-descent parser
│   │   ├── generator/              # IR → Jenkinsfile generator
│   │   ├── components/             # 19 built-in component definitions
│   │   ├── routes/                 # /api/documents /api/convert /api/components /api/validate
│   │   ├── db/                     # MySQL pool, schema bootstrap, component seed
│   │   └── jenkins/                # Jenkins official Linter proxy
│   └── test/roundtrip.test.ts      # 18 round-trip conversion tests
├── web/                            # Frontend: Vue 3 + Monaco visual IDE
│   ├── src/
│   │   ├── App.vue                 # Layout, top bar, status bar, drawers
│   │   ├── store.ts                # Global state and actions (IR as single source of truth)
│   │   ├── api.ts                  # Backend API client
│   │   ├── editorThemes.ts         # Jenkinsfile tokenizer + 5 syntax themes
│   │   ├── ir/types.ts             # Frontend IR types
│   │   └── components/             # CanvasTree / StageCard / CodePanel / PropertyPanel / PipelineSettings, etc.
│   └── public/logo.png             # Site favicon (PipeDraw logo)
├── documentation/                  # Public docs (committed)
│   ├── README.md                   # Documentation index
│   ├── zh/TECHNICAL.md             # Chinese technical guide
│   ├── en/TECHNICAL.md             # English technical guide
│   ├── zh/BRANDING.md              # Chinese brand & logo guide
│   ├── en/BRANDING.md              # English brand & logo guide
│   └── assets/                     # Screenshot / GIF drop folder
├── assets/                         # Brand assets (logo.png)
├── Dockerfile / docker-compose.yml / .dockerignore
├── .env.example
└── .github/workflows/ci.yml        # GitHub Actions: quality + types + tests + build + Docker
```

## Documentation

- 🇨🇳 **Chinese**
  - [Technical Guide (architecture / modules / configuration / API / deployment)](./documentation/zh/TECHNICAL.md)
  - [Brand & Logo Guide](./documentation/zh/BRANDING.md)
- 🇬🇧 **English**
  - [Technical Guide (architecture / modules / configuration / API / deployment)](./documentation/en/TECHNICAL.md)
  - [Brand & Logo Guide](./documentation/en/BRANDING.md)

## Contributing

All contributions are welcome: bug reports, new components, parser grammar coverage, docs & translations, UI polish, and more.

1. **Search / discuss first**: check for existing issues; for significant changes, open an issue to align on the approach.
2. **Fork and create a branch**:
   ```bash
   git checkout -b feat/add-new-step
   ```
3. **Verify locally**:
   ```bash
   npm run setup   # first time only
   npm test        # conversion round-trip tests must pass
   npm run build   # both server and web must build
   ```
4. **Commit style**: concise Conventional Commits such as `feat(parser): support matrix excludes`, `fix(web): keep script panel visible`.
5. **Pull request checklist**:
   - [ ] Describe the motivation and implementation; link related issues
   - [ ] `npm test` and `npm run build` pass
   - [ ] Add or update round-trip tests for parser/generator changes
   - [ ] Update both Chinese and English docs when configuration, scripts, or APIs change
   - [ ] Do not commit `.env`, local credentials, or build artifacts
6. **Code style**: follow the existing strict TypeScript setup and component conventions; use relative imports and clear naming; avoid unnecessary heavyweight dependencies.

### Good first areas to contribute

- Visual forms for more Jenkins Declarative directives/components (stage-level `agent` / `input` UI, matrix excludes)
- Shared Library custom step discovery and parameter extensions
- Broader parser edge-case coverage and test fixtures
- Internationalization (i18n) of the web UI
- Docs, sample pipelines, screenshots, and GIFs

## License

Released under the [MIT License](./LICENSE).

Copyright © 2026 PipeDraw Contributors
