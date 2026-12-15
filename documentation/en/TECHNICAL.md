# PipeDraw Technical Guide

> Applies to v1.0.0 (matches the `version` field of the root `package.json`).
> This guide covers architecture, modules, configuration, HTTP APIs, and deployment. For quick start and usage examples, see the [README](../../README.en.md).

## Table of Contents

- [1. Goals & Design Principles](#1-goals--design-principles)
- [2. System Architecture](#2-system-architecture)
- [3. Repository & Modules](#3-repository--modules)
- [4. Pipeline IR Data Model](#4-pipeline-ir-data-model)
- [5. Conversion Engine & Component Registry](#5-conversion-engine--component-registry)
- [6. Frontend Architecture](#6-frontend-architecture)
- [7. Backend Architecture](#7-backend-architecture)
- [8. Configuration](#configuration)
- [9. API Reference](#api-reference)
- [10. Build, Development & Release Scripts](#10-build-development--release-scripts)
- [11. Deployment](#11-deployment)
- [12. Testing & Quality](#12-testing--quality)
- [13. Known Limitations & Roadmap](#13-known-limitations--roadmap)

---

## 1. Goals & Design Principles

PipeDraw targets **Jenkins Declarative Pipelines** and aims to keep three representations in sync: **visual canvas ⇄ Pipeline IR ⇄ Jenkinsfile**. It is not a Groovy string drag-and-drop wrapper.

Core principles:

1. **IR as the single source of truth**: the canvas, script panel, pipeline settings, persistence layer, and API all revolve around one Pipeline IR; IR ⇄ Jenkinsfile conversion is bidirectional.
2. **Never silently rewrite unrecognized code**: unknown steps, `script { }`, and Scripted/Groovy fragments are preserved verbatim as `opaque-code` / `script-block` nodes.
3. **Controllable bidirectional conversion**: a custom tokenizer + recursive-descent parser and generator with deterministic formatting (4-space indentation, stable quoting/parentheses) satisfies `normalize(parse(generate(IR))) == normalize(IR)` and semantic equivalence for `generate(parse(code))`.
4. **Works offline, degrades gracefully**: parsing/generation/editing work without a Jenkins runtime; the server degrades gracefully without MySQL; the Jenkins Linter falls back to local validation when unreachable.
5. **Single-language stack**: TypeScript on both frontend and backend; parsing, generation, and APIs are pure data processing.

## 2. System Architecture

```text
┌───────────────────────────────────────────────────────────────────────┐
│                          Browser (Vue 3 SPA)                          │
│                                                                       │
│  CanvasTree / StageCard  ──edit──┐        ┌── CodePanel (Monaco)      │
│  PropertyPanel / PipelineSettings┼─ IR ───┼─ canvas mode: read-only   │
│                                   │  ▲     │  script mode: editable    │
│                                   ▼  │     └──────────┬───────────────┘
│                         Reactive store (no Pinia/Vuex)│               │
│                         store.ts (single frontend state)              │
└───────────────────────────────┬────────┴───────────────┴───────────────┘
                                │ HTTP /api (JSON)
                                ▼
┌───────────────────────────────────────────────────────────────────────┐
│                     Node.js + Express (server)                        │
│                                                                       │
│  /api/components ──► components (19 built-ins) + MySQL component table│
│  /api/convert/generate ──► generator (IR → Jenkinsfile)               │
│  /api/convert/parse    ──► tokenizer + parser (Jenkinsfile → IR)      │
│  /api/validate         ──► local parser + jenkins client (Linter)     │
│  /api/documents        ──► MySQL document CRUD + revision snapshots   │
│                                                                       │
│  Production: express.static(web/dist) + SPA fallback                  │
└───────────────────────────────────────────────────────────────────────┘
```

### 2.1 Data Flow & Synchronization

| Action | Flow |
| --- | --- |
| Canvas / property panel / pipeline settings edit | Mutates `store.doc` (IR) → 400ms debounce calls `POST /api/convert/generate` → updates `store.code` → Monaco displays it |
| Script-mode editing (Jenkinsfile on the left) | Monaco change → syncs `store.code` and `dirty` → 300ms debounce calls `POST /api/convert/parse` → updates `store.doc` → canvas and configuration render live; **never regenerates back over the editor** |
| Pipeline settings edit in script mode | `store.doc` changes with a non-script origin (tracked via `scriptSyncTick`) → pending/in-flight parses are cancelled and invalidated → 400ms debounce regenerates the script and writes it back to the editor |
| Import Jenkinsfile | `POST /api/convert/parse` → on success replaces `store.doc` entirely and regenerates canonical code; on failure keeps the current canvas |
| Validate | `POST /api/validate` → local parser result + Jenkins Linter result; opens the script panel automatically on failure |
| Save | Calls `regenerate()` first to keep code and IR aligned → `POST/PUT /api/documents`; no new revision when the generated Jenkinsfile is identical to the last saved snapshot |
| Export | Regenerates first in canvas mode; exports the current editor content directly in script mode → browser download `name-vRevision-YYYYMMDD-HHmmss.groovy` |

### 2.2 Perspectives & Read-Only Rules

| Perspective | Layout | Canvas | Script editor | Pipeline settings |
| --- | --- | --- | --- | --- |
| `canvas` (canvas-first) | Canvas left, script panel right (50/50; script panel hidden by default) | Editable | Read-only | Editable |
| `script` (script-first / Jenkinsfile on the left) | Script editor left, canvas right (50/50 of remaining area) | **Read-only** (`inert` + pointer events disabled, live render only) | **Editable** | **Editable** |

Additional rules:
- The script panel is permanently docked; the collapse button in its header folds it into a 44px strip. The `Jenkinsfile` icon in the bottom status bar is always visible and toggles the panel open/closed.
- When the pipeline settings drawer is open, the main workspace yields the drawer width (`--drawer-w: 420px`); canvas and script panel then split the remaining area 50/50 (a collapsed script strip stays collapsed).
- The node property drawer stays read-only in script mode; the pipeline settings drawer hides while a node is selected or the component picker is open and restores afterwards.
- Canvas ⇄ script scroll sync: scrolling `.canvas-wrap` picks the stage closest to the top of the viewport and calls the script panel's exposed `scrollToStage()` (`CodePanel.vue` → `editor.setScrollTop`), so the script jumps to the matching `stage('...')` line; the same re-alignment runs after the IR regenerates the script.

## 3. Repository & Modules

Monorepo without npm workspaces; root scripts dispatch through `npm --prefix`:

```text
pipedraw/
├── package.json                 # Root scripts (setup/dev/build/start/test/clean/release/docker)
├── scripts/                     # Cross-platform Node ESM scripts (including docker.mjs)
├── server/
│   ├── src/
│   │   ├── server.ts            # Express entry, routes, production static hosting
│   │   ├── env.ts               # Zero-dependency .env loader (never overrides env vars)
│   │   ├── ir/                  # types.ts (IR types), normalize.ts (canonical comparison)
│   │   ├── parser/              # tokenizer.ts + parser.ts (Declarative subset, recursive descent)
│   │   ├── generator/           # generate.ts (IR → Jenkinsfile, 4-space indentation)
│   │   ├── components/          # builtin.ts (19 built-in components + when conditions)
│   │   ├── routes/              # documents.ts / convert.ts / components.ts
│   │   ├── db/                  # index.ts (pool/schema/seed), schema.sql
│   │   └── jenkins/             # client.ts (official Linter proxy + crumb + status probe)
│   └── test/roundtrip.test.ts   # 18 Vitest round-trip cases
├── web/
│   ├── src/
│   │   ├── main.ts / App.vue    # Entry, layout (top bar / workbench / status bar / drawers / toasts)
│   │   ├── store.ts             # Reactive global state and all actions
│   │   ├── api.ts               # fetch client (components/generate/parse/validate/documents)
│   │   ├── editorThemes.ts      # Jenkinsfile Monarch tokenizer + 5 Monaco themes
│   │   ├── ir/types.ts          # Frontend copy of IR types (kept in sync with server)
│   │   ├── styles.css           # Design tokens, themes, layout, component styles
│   │   └── components/
│   │       ├── CanvasTree.vue       # Canvas flow: start / agent / stage list / add stage / zoom
│   │       ├── StageCard.vue        # Stage card: steps, parallel, nested stages, matrix, when, post
│   │       ├── ComponentPicker.vue  # Component picker popover (search + grouping)
│   │       ├── PropertyPanel.vue    # Dynamic node property form
│   │       ├── PipelineSettings.vue # Pipeline-level settings (shared libraries first)
│   │       ├── CodePanel.vue        # Monaco script panel, import, themes, export, live parsing
│   │       └── UiIcon.vue           # Built-in line icon set (no external icon library)
│   └── public/logo.png          # Site favicon (PipeDraw logo)
├── documentation/                        # Technical & brand docs (zh/, en/, assets/)
├── assets/                      # Brand logo sources
├── Dockerfile / docker-compose.yml / .dockerignore
├── .env.example / .gitignore / LICENSE
└── .github/workflows/ci.yml     # GitHub Actions (quality + types + tests + build + Docker)
```

### Module Responsibilities

| Module | Responsibility |
| --- | --- |
| `server/src/parser` | Tokenizer (strings/comments/numbers/identifiers/punctuation with line info) → recursive-descent parsing of `pipeline` / `agent` / `stages` / `stage` / directives / `steps` / `when` / `post`; unknown steps and Scripted/Groovy fragments are preserved with diagnostics |
| `server/src/generator` | Emits deterministic Declarative Jenkinsfile (4-space indentation, string quoting/GString rules, optional parentheses, block-steps, matrix, etc.) |
| `server/src/ir` | IR type definitions (`IRDocument` / `IRPipeline` / `IRStage` / `IRStepNode` / `IRValue`, etc.) and canonical normalization (rewrites ids for semantic comparison) |
| `server/src/components` | 19 built-in components (`step` / `blockStep` / `opaque`) and `when` condition metadata in a `component-definition` 1.0.0 style; seeded idempotently into the DB |
| `server/src/jenkins` | Calls Jenkins `POST /pipeline-model-converter/validate` (multipart, Basic Auth, crumb, 15s timeout) and parses plain-text/HTML responses; `GET /api/health` probes `/api/json?tree=version` (5s timeout) |
| `server/src/db` | mysql2 pool; on startup runs `CREATE TABLE IF NOT EXISTS` for three tables and upserts built-in components |
| `web/src/store.ts` | State: doc/code/validateResult/docId/docName/revision/dirty/savedCode/perspective/codeVisible/codeExpanded/picker/pipelineSettingsOpen/theme/editorTheme/scriptSyncTick; actions: IR editing, perspective/panel control, import/export/validate/save/load, live script sync |
| `web/src/editorThemes.ts` | Registers the `jenkinsfile` language (Monarch: Groovy keywords, Jenkins DSL keywords/steps, single/double/triple-quoted strings, GString `${}` / `$var`, annotations, numbers, operators, comments) and 5 themes |
| `web/src/components/CodePanel.vue` | Monaco lifecycle; read-only/editable switching; 300ms debounced live parsing; syntax theme dropdown; import/export/validate/save buttons; diagnostics |
| `web/src/components/CanvasTree.vue` / `StageCard.vue` | Canvas rendering and editing; in script mode uses `inert` + read-only badge and hides edit controls |
| `web/src/components/PipelineSettings.vue` | Pipeline-level configuration: shared libraries, agent, global environment, parameters, options, triggers, tools |

## 4. Pipeline IR Data Model

`IRDocument` envelope:

```ts
interface IRDocument {
  schemaVersion: '1.0.0';
  document: { id: string; name: string };
  pipeline: IRPipeline;
  source?: { kind: string; [k: string]: unknown };
}
```

Key `IRPipeline` fields (all optional/possibly empty):

| Field | Description |
| --- | --- |
| `agent` | Execution node: `mode: any / none / label / node / docker / dockerfile / kubernetes` + arguments |
| `environment` | Global environment variables (`{ name, value: IRValue }`) |
| `options` / `triggers` | Directive call lists (`{ id, call: { functionName, arguments } }`) |
| `parameters` | Build parameters (`parameterType` + `name` + `arguments`) |
| `tools` | Build tools (`toolType` + `version: IRValue`) |
| `libraries` | Shared libraries (`{ id, name, version? }`) |
| `stages` | Stage tree (`IRStage[]`) |
| `post` | Pipeline-level post actions (conditions + steps) |

`IRStage`:
- `id` / `name` / optional `agent`, `when`, `environment`, `tools`, `options`, `input`, `post`
- `body` is one of four mutually exclusive variants:
  - `{ kind: 'steps'; items: IRStepNode[] }`
  - `{ kind: 'parallel'; branches: IRStage[]; failFast? }`
  - `{ kind: 'stages'; stages: IRStage[] }`
  - `{ kind: 'matrix'; axes: { name, values }[]; excludes?; stages: IRStage[] }`

`IRStepNode` union:
- `step-call`: regular step (`functionName`, `arguments`, `recognition: registered | unknown | jenkins-discovered`, etc.)
- `block-step`: block step (`functionName`, `arguments`, `body: IRStepNode[]`)
- `script-block`: `script { ... }` preserved verbatim
- `opaque-code`: unsupported syntax preserved verbatim as `rawCode`

`IRValue` discriminated union: `string` (with `quote` and `interpolated`), `number`, `boolean`, `null`, `variable`, `groovy-expression`, `credentials-ref`, `list`, `map`. The generator automatically wraps `${}` string templates in GString double quotes and emits triple quotes for multiline strings.

## 5. Conversion Engine & Component Registry

### 5.1 Parsing (Jenkinsfile → IR)

- `tokenizer.ts`: recognizes single/double/triple-quoted strings, comments, numbers, identifiers, and punctuation with line numbers for diagnostics.
- `parser.ts`: static analysis only — never executes Groovy. Recursive-descent parses the Declarative subset: `pipeline`, `agent`, `stages`, `stage`, `steps`, `parallel`, nested `stages`, `matrix`, `when` compositions, `post`, `environment`, `options`, `parameters`, `triggers`, `tools`, `libraries`.
- Value heuristics: `${` detects interpolated strings, dot paths become `variable`, unknown shapes fall back to `groovy-expression`; unknown steps are recorded as unrecognized steps with raw code; Scripted or unstructured statements are preserved as `opaque-code`, and `script { }` as `script-block`.
- Output includes `diagnostics` (`severity: error | warning`, `message`, `line?`) and `hasOpaque`.

### 5.2 Generation (IR → Jenkinsfile)

- Consistent 4-space indentation; inside `pipeline { ... }` the order is agent → environment → tools → options → parameters → triggers → libraries → stages → post (empty directives omitted).
- Inside a stage: agent → when → environment → tools → options → input → post → body.
- Single-argument calls omit parentheses (e.g. `sh 'mvn package'`); multi-argument calls use `f(a, b: 1)`; `block-step` emits `timeout(time: 30, unit: 'MINUTES') { ... }`; matrix emits `axis` / `excludes` / `stages`.
- Strings default to single quotes; interpolation or `double` quote uses double quotes with escaping; multiline strings use triple quotes.

### 5.3 Component Registry

`server/src/components/builtin.ts` provides 19 built-in components:

| Group | Components (`functionName`) |
| --- | --- |
| Basics | `echo`, `error`, `sleep` |
| Shell | `sh`, `bat`, `powershell` |
| Source Control | `checkout`, `git` |
| Test & Artifacts | `junit`, `archiveArtifacts`, `stash`, `unstash` |
| Flow Control (block-step) | `timeout`, `retry`, `dir`, `withCredentials`, `withEnv`, `catchError` |
| Script Escape | `script` (opaque, raw code preserved) |

Each definition contains `id`, `version`, `kind`, `displayName`, `category`, `dsl` (dialect/invocation/functionName), parameter definitions (`valueType`, `required`, `defaultValue`, `enumValues`, `ui` hints), `placement`, `parser` / `generator` strategies, and `support` flags. The frontend property panel and `ComponentPicker` are fully driven by these definitions.

Persistence: on startup the server creates tables and idempotently upserts built-in components into `component_definition`; `GET /api/components` always trusts the in-memory built-ins and merges other enabled DB components (via `origin`). Adding a built-in component only requires extending `builtin.ts` (plus optional frontend parameter controls).

### 5.4 Round-Trip Tests

`server/test/roundtrip.test.ts` contains 18 cases verifying:
- `normalize(parse(generate(IR))) == normalize(IR)`
- semantic equivalence of `parse(code) → generate → parse`
- coverage of agent variants, environment/options/parameters/triggers/tools, nested stages, parallel + failFast, `when` compositions, `post`, block steps, credentials, GString, boolean/number/list/map types, unknown step preservation, `script` and opaque-code preservation, Scripted classified as unsupported, invalid Declarative diagnostics, and a full CI fixture.

Run: `npm test` (equivalent to `npm --prefix server test`).

## 6. Frontend Architecture

- **Stack**: Vue 3 `<script setup>` + TypeScript + Vite 6; no Vuex/Pinia — a singleton `reactive` `store` (`web/src/store.ts`) plus module-level action functions.
- **Editor**: Monaco Editor with a local worker via `monaco-editor/esm/vs/editor/editor.worker?worker`; the `jenkinsfile` language and syntax themes are registered in `editorThemes.ts` before editor creation via `registerJenkinsfileLanguage` / `defineEditorThemes`.
- **Syntax themes** (`store.editorTheme`, `localStorage` key `jcv-editor-theme`): `jcv-light` (Classic Light), `jcv-dark` (Classic Dark), `monokai`, `github`, `dracula`; switched instantly with `monaco.editor.setTheme`.
- **UI accent themes** (`store.theme`, `localStorage` key `jcv-theme`): `default` (blue), `jenkins` (red), `grafana` (orange), `datadog` (purple), `terminal` (green), applied via `document.documentElement.dataset.theme`.
- **Layout**: top bar (brand + pipeline name/status + pipeline settings button + documents/new/validate/save/theme), workbench (main zone + right node property drawer + left pipeline settings drawer), bottom status bar (save status, stage/step/component counts, `Declarative`, Jenkinsfile toggle, Jenkins connection status).
- **Script panel**: hidden by default (`codeVisible=false`); toggled from the bottom status bar icon; `codeExpanded` controls the collapsed strip; no auto-collapse, permanently docked. Header buttons from right to left: Save, Validate (measuring cup), Switch perspective (swap arrows), Import, Export, Syntax theme.
- **Live script editing**: `editable = perspective === 'script'`; editor `onDidChangeModelContent` (ignoring programmatic writes) updates `store.code` / `dirty` → 300ms debounce `syncDocFromScript` → on success replaces `store.doc` and increments `scriptSyncTick`; on failure returns a diagnostic with line info while preserving the last valid IR. `watch(store.doc)` uses `scriptSyncTick` to distinguish origins: script-origin updates never write back to the editor; canvas/config edits debounce `regenerate()` and update the editor.
- **Export**: `exportJenkinsfile()` builds `name-vRevision-YYYYMMDD-HHmmss.groovy` (unsaved docs use `draft`; invalid filename characters become `_`) and downloads via Blob + `<a download>`.
- **Toasts**: fixed at the bottom-right corner, above the status bar.

Frontend API wrapper: `web/src/api.ts`. In dev, Vite proxies `/api` to `http://localhost:7400` (`web/vite.config.ts`).

## 7. Backend Architecture

- **Entry** `server/src/server.ts`:
  1. Loads `./env.js` first (zero-dependency `.env` loader; real environment variables take precedence).
  2. `cors()` + `express.json({ limit: '8mb' })`.
  3. Mounts `/api/health`, `/api/documents`, `/api/convert`, `/api/components`, and `POST /api/validate`.
  4. If `web/dist` (or `WEB_DIST_DIR`) exists, serves static assets and SPA fallback (excluding `/api`); otherwise logs a message and runs API-only.
  5. On startup attempts `initDb()`: schema bootstrap + idempotent built-in component seed; if MySQL is unavailable the server starts in degraded mode (components/convert/validate work; documents return 500).
  6. Listens on `PORT` (default 7400) and closes the pool on SIGINT/SIGTERM.

- **API layer**:
  - `routes/convert.ts`: `POST /generate` (IR → Jenkinsfile), `POST /parse` (Jenkinsfile → IR returning `ir`, `normalized`, `diagnostics`, `hasOpaque`), `POST /validate` (local parser + Jenkins Linter dual validation). Request bodies accept either a full IR document `{document, pipeline}` or a bare pipeline node.
  - `routes/documents.ts`: document CRUD and revision snapshots; on save the server regenerates the Jenkinsfile from IR and compares it verbatim with the stored Jenkinsfile to decide whether to create a new revision.
  - `routes/components.ts`: component list and single definition; if DB is unavailable falls back to built-ins with a `degraded` field.
  - `jenkins/client.ts`: `validateWithLinter()` posts multipart to `${JENKINS_URL}/pipeline-model-converter/validate` with optional Basic Auth (`JENKINS_USER` + `JENKINS_TOKEN`) and crumb (`/crumbIssuer/api/json`), 15s timeout; parses plain-text and legacy HTML responses; `getJenkinsStatus()` probes `/api/json?tree=version` with a 5s timeout.

- **Database** (schema in `server/src/db/schema.sql`, MySQL 8 / utf8mb4):
  - `pipeline_document`: current document state (`id`, `name`, `description`, `ir_json`, `jenkinsfile`, `revision`, `source_hash`, timestamps)
  - `pipeline_revision`: revision history (`document_id` FK cascade, `revision`, `ir_json`, `jenkinsfile`, `comment`, `created_at`)
  - `component_definition`: component definitions (`id`, `version`, `kind`, `display_name`, `category`, `origin`, `definition_json`, `enabled`)

## Configuration

### 8.1 Environment Variables

Configuration can come from OS environment variables or `.env` files. `.env` loading order (`server/src/env.ts`): `<cwd>/.env` → `server/.env` → repository-root `.env`; any existing `process.env` value always wins and is never overridden. Only existing files are read.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `7400` | Backend HTTP port (also serves the frontend in production mode) |
| `WEB_DIST_DIR` | `<repo>/web/dist` | Directory of the built web frontend for production hosting (resolved relative to compiled `server/dist`, may be absolute) |
| `DB_HOST` | `localhost` | MySQL host |
| `DB_PORT` | `3306` | MySQL port |
| `DB_USER` | `root` | MySQL user |
| `DB_PASSWORD` | empty | MySQL password |
| `DB_NAME` | `jenkins_ci_visual` | Database name (must be created beforehand) |
| `JENKINS_URL` | `http://localhost:8080` | Jenkins Controller URL |
| `JENKINS_USER` | empty | Jenkins username (Basic Auth enabled when set together with the token) |
| `JENKINS_TOKEN` | empty | Jenkins API token |
| `MYSQL_ROOT_PASSWORD` | `pipedraw-root` | `docker-compose.yml` only: MySQL root password |
| `MYSQL_PORT` | `3306` | `docker-compose.yml` only: host port mapping |
| `COMPOSE_DB_HOST` | `mysql` | `docker-compose.yml` only: DB host inside containers (`DB_HOST` is for local non-container runs) |
| `PIPEDRAW_IMAGE` | `pipedraw:local` | Docker scripts / Compose only: image tag |

### 8.2 Frontend Development Configuration

- Vite dev port is fixed at `7401` (`vite --port 7401` in `web/package.json`).
- The `/api` proxy target is `http://localhost:7400` in `web/vite.config.ts`; update that file if you change the backend port.
- No frontend runtime environment variables; theme preferences live in browser `localStorage` (`jcv-theme`, `jcv-editor-theme`).

### 8.3 Database Initialization

After creating the database, no manual DDL is required:

```sql
CREATE DATABASE jenkins_ci_visual CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

The DB user needs create/read/write privileges on that database. Tables and built-in component seed data are created idempotently on every startup. MySQL can be skipped entirely for a no-persistence, degraded-mode setup.

## API Reference

- Base URL: `http://localhost:7400` locally; all endpoints are under `/api`.
- Requests/responses are JSON (`Content-Type: application/json`); body limit is 8 MB (for large Jenkinsfile imports).
- Errors use `{ "error": "message" }` with status codes: `400` bad request, `404` not found, `422` IR generation failure, `500` server/database error.

### 9.1 Health

`GET /api/health`

```json
{
  "status": "ok",
  "jenkins": {
    "reachable": true,
    "version": "2.440.1",
    "baseUrl": "http://localhost:8080"
  }
}
```

`jenkins.reachable=false` means Jenkins is unreachable (`version` is `null`); the UI status bar shows “Linter degraded / Jenkins connected”.

### 9.2 Components

#### `GET /api/components`

Returns the merged list of in-memory built-ins and enabled DB components (built-ins take precedence).

```json
{
  "total": 19,
  "components": [
    {
      "protocolVersion": "1.0.0",
      "id": "jenkins.step.sh",
      "version": "1.0.0",
      "displayName": "Shell 执行",
      "category": ["Shell"],
      "kind": "step",
      "dsl": { "dialect": "declarative", "invocation": "step-call", "functionName": "sh" },
      "parameters": [ ... ],
      "placement": { "allowedParentKinds": ["steps", "block-step", "post"] },
      "parser": { "strategy": "MODEL_AST_STEP", "roundTrip": "lossless" },
      "generator": { "strategy": "STEP_CALL" },
      "support": { "discoverable": true, "visualEditable": true, "parse": true, "generate": true },
      "origin": "builtin"
    }
  ]
}
```

When the DB is unavailable, built-ins are still returned with a `degraded` field describing the error.

#### `GET /api/components/:id`

Returns a single component definition (e.g. `jenkins.step.sh`); 404 if missing.

### 9.3 Conversion

#### `POST /api/convert/generate`

Request body (IR may be a full document or a bare `pipeline` node):

```json
{
  "ir": {
    "schemaVersion": "1.0.0",
    "document": { "id": "doc-1", "name": "demo" },
    "pipeline": { "kind": "pipeline", "agent": { "mode": "any" }, "stages": [] }
  }
}
```

Response:

```json
{ "jenkinsfile": "pipeline {\n    agent any\n    stages {\n    }\n}\n", "diagnostics": [] }
```

Returns `400` on malformed input or `422` when generation fails.

#### `POST /api/convert/parse`

Request body:

```json
{ "jenkinsfile": "pipeline {\n    agent any\n    stages {\n        stage('Build') {\n            steps { echo 'hello' }\n        }\n    }\n}\n" }
```

Response:

```json
{
  "ir": { "schemaVersion": "1.0.0", "document": { "id": "doc-...", "name": "imported-pipeline" }, "pipeline": { ... } },
  "normalized": { ... },
  "diagnostics": [{ "severity": "warning", "message": "...", "line": 3 }],
  "hasOpaque": false
}
```

On parse failure `ir=null` and `diagnostics` contains errors with line numbers. Parsing is static analysis only and never executes Groovy.

#### `POST /api/validate`

Request body: `{ "jenkinsfile": "..." }`

Response:

```json
{
  "valid": true,
  "local": {
    "parseable": true,
    "errors": [],
    "warnings": []
  },
  "jenkins": {
    "executed": true,
    "valid": true,
    "errors": [],
    "warnings": []
  }
}
```

Decision rule: `valid = local ir exists && no local errors && (jenkins.valid === true || jenkins.valid === null)`. When Jenkins is unreachable, `jenkins.executed=false` and `valid=null`; the endpoint still returns the local result. Error messages include optional `line`.

### 9.4 Documents & Revisions

#### `GET /api/documents`

```json
{
  "total": 1,
  "documents": [
    { "id": "uuid", "name": "demo", "description": null, "revision": 2, "createdAt": "...", "updatedAt": "..." }
  ]
}
```

#### `POST /api/documents`

Request body: `{ "name": "demo", "description"?: "...", "ir": { ... } }` (`name` required; `ir` is a full IR document or a `pipeline` node). The server generates the Jenkinsfile and creates revision 1. Returns `201` with `id`, `name`, `description`, `revision`, `createdAt`, `updatedAt`, `ir`, and `jenkinsfile`.

#### `GET /api/documents/:id`

Returns document detail: `{ id, name, description, revision, createdAt, updatedAt, ir: { schemaVersion, document, pipeline }, jenkinsfile }`.

#### `PUT /api/documents/:id`

Request body: `{ "name"?: "...", "description"?: "...", "ir"?: { ... }, "comment"?: "..." }`.

- When `ir` is provided: regenerates the Jenkinsfile and compares it verbatim with the stored `jenkinsfile`; a new revision is created only when it differs (`changed=true`), otherwise the revision is unchanged.
- Response is the document detail plus `"changed": boolean`.

#### `DELETE /api/documents/:id`

Response: `{ "deleted": true }` (revisions are deleted via cascade).

#### `GET /api/documents/:id/revisions`

Returns `{ revisions: [{ revision, comment, jenkinsfile, created_at }] }` in descending revision order.

#### `GET /api/documents/:id/revisions/:rev`

Returns the requested snapshot: `{ ir, jenkinsfile, comment, createdAt }`; 404 if not found.

## 10. Build, Development & Release Scripts

The root `package.json` exposes unified entry points implemented in `scripts/*.mjs` (plain Node ESM, zero extra dependencies, works on Windows/macOS/Linux):

| Script | Purpose | Implementation notes |
| --- | --- | --- |
| `npm run setup` | Install `server` and `web` dependencies | `scripts/setup.mjs` runs `npm install --prefix server` and `npm install --prefix web` |
| `npm run dev` | Start backend (`tsx watch src/server.ts`) and frontend (`vite --port 7401`) concurrently | `scripts/dev.mjs` verifies dependencies; shuts both down together when one exits (Windows uses `taskkill /t /f`) |
| `npm run build` | Production build | `scripts/build.mjs` runs server `tsc -p tsconfig.json` (→ `server/dist`) then web `vite build` (→ `web/dist`) |
| `npm start` | Start production server | `node server/dist/server.js` serves both API and `web/dist` in one process |
| `npm test` | Run conversion tests | `npm --prefix server test` → `vitest run` (18 round-trip cases) |
| `npm run check` | Repository quality checks | `scripts/check-quality.mjs`: JSON parsing, README image refs, placeholders, old logos, DB defaults, ignored paths |
| `npm run check:types` | Backend type check | `tsc --noEmit -p server/tsconfig.json` |
| `npm run check:all` | Full local verification | Quality checks → type check → tests → build |
| `npm run clean` | Remove artifacts | Deletes `server/dist`, `web/dist`, `release/` |
| `npm run release` | Local release packaging | `scripts/release.mjs`: tests → build → stage deployment bundle → tar.gz + sha256; **never runs git push or creates a GitHub release** |
| `npm run docker:build` | Build Docker image | `scripts/docker.mjs build`: `docker build -t pipedraw:local .` |
| `npm run docker:up` / `docker:down` | Start / stop containers | `scripts/docker.mjs up/down`: `docker compose up -d --build` / `docker compose down` |
| `npm run docker:logs` / `docker:ps` | Logs / status | `scripts/docker.mjs logs/ps`: `docker compose logs -f` / `docker compose ps` |
| `npm run docker:deploy` | One-command container deployment | Build image → start containers → poll `/api/health` until healthy or timeout |

### Release Flow

1. Bump `version` in the root `package.json` (semver, e.g. `1.0.1`) and prepare release notes/changelog.
2. Ensure `npm run check`, `npm run check:types`, `npm test`, and `npm run build` pass locally or in CI.
3. Run `npm run release` (flags: `--skip-tests`, `--skip-build`, `--skip-checks`, `--no-archive`):
   - Staging directory: `release/pipedraw-v<version>/`
     - `server/dist`, `server/package.json`, `server/package-lock.json`
     - `web/dist`
     - `documentation/`, `assets/`, `README.md`, `README.en.md`, `LICENSE`, `.env.example`, `Dockerfile`, `docker-compose.yml`
     - `RELEASE.md` (run instructions)
   - Archive: `release/pipedraw-v<version>.tar.gz` plus `.sha256`
4. After confirmation, push and create the GitHub Release manually (the script prints suggested commands):

   ```bash
   git add -A && git commit -m "release: v1.0.0"
   git tag -a v1.0.0 -m "PipeDraw v1.0.0"
   git push origin main --tags
   gh release create v1.0.0 release/pipedraw-v1.0.0.tar.gz --title "PipeDraw v1.0.0" --generate-notes
   ```

### CI

`.github/workflows/ci.yml` runs two jobs in parallel on pushes to `main` and on pull requests:

- `quality-and-build`: Node 22, dependency install, repository checks (`npm run check`), backend type check (`npm run check:types`), 18 round-trip tests (`npm test`), and production build (`npm run build`).
- `docker`: validates `docker compose config -q` and smoke-builds the `pipedraw:ci` image so container configuration cannot regress.

## 11. Deployment

### 11.1 Local Development

See [README Quick Start](../../README.en.md#quick-start). Key points: web on `:7401`, API on `:7400`, `/api` proxied by Vite; MySQL and Jenkins are both optional.

### 11.2 Single-Process Production Deployment

```bash
npm run setup
npm run build
npm start
```

- Listens on `PORT=7400` by default; `server/dist/server.js` discovers `<repo>/web/dist` and serves it, with SPA fallback to `index.html` for non-`/api` routes.
- Override the static directory with `WEB_DIST_DIR=/abs/path/to/web/dist` if needed.
- Use a process manager (systemd / pm2 / supervisor) for `node server/dist/server.js` and provide environment variables via `.env` or the manager's environment.

### 11.3 Docker & Docker Compose

```bash
cp .env.example .env   # optional: override port, DB, Jenkins settings
npm run docker:deploy  # build + start + health check
```

Equivalent raw commands:

```bash
docker build -t pipedraw:local .
docker compose up -d --build
docker compose logs -f
docker compose down
```

- Multi-stage `Dockerfile` on `node:22-alpine`: builder installs and compiles server + web; runtime keeps only production server dependencies, `server/dist`, and `web/dist`, runs as non-root `node`, and defines a container healthcheck.
- `docker-compose.yml` starts `mysql:8.0` (healthcheck + named volume `mysql-data`) and the app; the DB host inside containers is `COMPOSE_DB_HOST` (default `mysql`), while local non-container runs use `DB_HOST`.
- `JENKINS_URL` defaults to `host.docker.internal:8080` (with `host-gateway` configured), or point it at an external Jenkins.
- Open `http://localhost:7400`; MySQL is mapped to host port `3306` by default.

### 11.4 Reverse Proxy & HTTPS

Behind Nginx / Caddy:

- Proxy all traffic to `http://127.0.0.1:7400` (the backend already serves the frontend build).
- For split static hosting (e.g. Nginx serving `web/dist` directly), reverse-proxy `/api/` to the backend port and configure `try_files $uri $uri/ /index.html;` for the SPA.
- Enable TLS in production and provide database/Jenkins credentials via environment variables — never commit them.

### 11.5 Production Checklist

- [ ] Database created with a dedicated account (avoid root / empty password)
- [ ] `JENKINS_USER` + `JENKINS_TOKEN` use a least-privilege account (read/validate + crumb only)
- [ ] Reverse proxy enforces HTTPS and access control (v1.0 has no built-in auth)
- [ ] MySQL data volume backed up
- [ ] `npm test` and `npm run build` pass

## 12. Testing & Quality

- **Automated tests**: `npm test` runs 18 Vitest cases in `server/test/roundtrip.test.ts`, covering IR round-trip and semantic code round-trip equivalence, preservation of unknown/unrecognized code, and diagnostics on invalid input.
- **Type checking**: server `npm --prefix server run build` (`tsc` strict mode) performs type checking; the web app builds with Vite, and `web/src/**/*.ts` can be checked via `npx --prefix web tsc --noEmit` (`.vue` type checking needs IDE/Volar or adding vue-tsc).
- **CI**: GitHub Actions runs repository checks, backend type checking, tests, builds, and a Docker smoke build on pull requests and pushes to `main`.
- **Manual checks**: add stage/step on canvas → script regenerates; switch to script mode and edit → live canvas update and error feedback; change shared libraries in pipeline settings → script syncs; import/validate/export/save versions.

## 13. Known Limitations & Roadmap

Current limitations (v1.0):
- Scripted Pipelines are preserved only (`opaque-code` / unsupported classification), with no structured visual editing.
- Shared Library custom steps are preserved/recorded only; no automatic parameter forms.
- `matrix` supports axis display and child stage editing; no dedicated `excludes` editor yet.
- No dedicated UI for `input` (stage approval) or plugin-specific parameter types.
- No built-in auth or multi-user collaboration; intended for personal or trusted internal networks.
- The web UI is currently Chinese-only; English UI i18n is pending.

Roadmap:
- More Declarative directives and component forms (stage-level agent / input, matrix excludes)
- Shared Library metadata extensions and step discovery
- Broader parser grammar coverage and additional test fixtures
- Web i18n, revision diff views, and richer screenshot/demo assets
