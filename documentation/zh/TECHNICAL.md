# PipeDraw 技术文档

> 适用版本：v1.0.0 · 对应仓库根目录 `package.json` 版本
> 本文档覆盖架构、模块、配置、HTTP 接口与部署方式。快速上手与功能示例见 [README](../../README.md)。

## 目录

- [1. 设计目标与原则](#1-设计目标与原则)
- [2. 系统架构](#2-系统架构)
- [3. 仓库与模块](#3-仓库与模块)
- [4. Pipeline IR 数据模型](#4-pipeline-ir-数据模型)
- [5. 转换引擎与组件注册中心](#5-转换引擎与组件注册中心)
- [6. 前端架构](#6-前端架构)
- [7. 后端架构](#7-后端架构)
- [8. 配置](#配置)
- [9. API 参考](#api-参考)
- [10. 构建、开发与发布脚本](#10-构建开发与发布脚本)
- [11. 部署](#11-部署)
- [12. 测试与质量](#12-测试与质量)
- [13. 已知边界与路线图](#13-已知边界与路线图)

---

## 1. 设计目标与原则

PipeDraw 面向 **Jenkins Declarative Pipeline**，定位是「可视化编排 ⇄ Pipeline IR ⇄ Jenkinsfile」双向一致的开发工具，而不是 Groovy 字符串拖动拼装机。

核心原则：

1. **IR 为唯一事实源**：画布、脚本面板、流水线设置、持久化与 API 都以同一份 Pipeline IR 为中心模型；IR 与 Jenkinsfile 之间可双向转换。
2. **不静默改写不可识别代码**：未知步骤、`script { }` 与 Scripted/Groovy 片段以 `opaque-code` / `script-block` 原样保留。
3. **双向转换可控**：自研词法 + 递归下降解析器与生成器，生成风格统一（4 空格缩进、引号与括号规则稳定），满足 `normalize(parse(generate(IR))) == normalize(IR)` 与 `generate(parse(code))` 语义等价。
4. **离线可用、优雅降级**：不依赖 Jenkins 运行时即可解析/生成/编辑；MySQL 不可用时服务进入降级模式；Jenkins Linter 不可达时降级为本地校验。
5. **单语言栈**：前后端均使用 TypeScript；解析、生成与 API 均为纯数据处理，无需额外语言运行时。

## 2. 系统架构

```text
┌───────────────────────────────────────────────────────────────────────┐
│                          Browser (Vue 3 SPA)                          │
│                                                                       │
│  CanvasTree / StageCard  ──edit──┐        ┌── CodePanel (Monaco)      │
│  PropertyPanel / PipelineSettings┼─ IR ───┼─ 画布模式：只读代码面板    │
│                                   │  ▲     │  脚本模式：左侧可编辑      │
│                                   ▼  │     └──────────┬───────────────┘
│                         Pinia-less reactive store      │               │
│                         store.ts（唯一前端状态）       │               │
└───────────────────────────────┬────────┴───────────────┴───────────────┘
                                │ HTTP /api (JSON)
                                ▼
┌───────────────────────────────────────────────────────────────────────┐
│                     Node.js + Express (server)                        │
│                                                                       │
│  /api/components ──► components（19 个内置组件）+ MySQL component 表  │
│  /api/convert/generate ──► generator（IR → Jenkinsfile）              │
│  /api/convert/parse    ──► tokenizer + parser（Jenkinsfile → IR）     │
│  /api/validate         ──► 本地 parser + jenkins/client（官方 Linter）│
│  /api/documents        ──► MySQL 文档 CRUD + 版本快照                 │
│                                                                       │
│  生产模式：express.static(web/dist) + SPA fallback                    │
└───────────────────────────────────────────────────────────────────────┘
```

### 2.1 数据流与同步策略

| 操作 | 流程 |
| --- | --- |
| 画布 / 属性面板 / 流水线设置编辑 | 直接修改 `store.doc`（IR）→ 400ms 防抖调用 `POST /api/convert/generate` → 更新 `store.code` → Monaco 展示 |
| 脚本模式（Jenkinsfile 在左）编辑 | Monaco 内容变化 → 同步 `store.code` 与 `dirty` → 300ms 防抖调用 `POST /api/convert/parse` → 更新 `store.doc` → 画布与配置实时渲染；**不反向生成脚本**，避免打断输入 |
| 脚本模式下修改流水线设置 | `store.doc` 变化且来源不是脚本解析（`scriptSyncTick` 区分）→ 取消未完成解析并使在途结果失效 → 400ms 防抖重新生成脚本并回写编辑器 |
| 导入 Jenkinsfile | `POST /api/convert/parse` → 成功则整份替换 `store.doc` 并重新生成标准化脚本；失败保留当前画布 |
| 校验 | `POST /api/validate` → 本地解析结果 + Jenkins Linter 结果；不通过时自动展开脚本面板 |
| 保存 | 先 `regenerate()` 确保脚本与 IR 一致 → `POST/PUT /api/documents`；与上次保存快照无差异则不产生新版本 |
| 导出 | 画布模式先重新生成；脚本模式直接导出当前脚本内容 → 浏览器下载 `名称-v版本-YYYYMMDD-HHmmss.groovy` |

### 2.2 视角与只读规则

| 视角 | 布局 | 画布 | 脚本编辑器 | 流水线设置 |
| --- | --- | --- | --- | --- |
| `canvas`（图形为主） | 画布在左、脚本面板在右（各占 50%；脚本面板默认隐藏） | 可编辑 | 只读 | 可编辑 |
| `script`（脚本为主 / Jenkinsfile 在左） | 脚本编辑器在左、画布在右（各占剩余区域 50%） | **只读**（`inert` + 禁止指针事件，仅实时渲染） | **可编辑** | **可编辑** |

补充规则：
- 脚本面板固定驻留，通过头部折叠按钮可折叠为 44px 竖条；底部状态栏 `Jenkinsfile` 图标始终显示，用于打开/关闭面板。
- 打开流水线设置抽屉时，主工作区让出抽屉宽度（`--drawer-w: 420px`），剩余区域内画布与脚本面板各占一半（脚本折叠状态保持不变）。
- 节点属性抽屉在脚本模式下保持只读；画布选中节点/组件选择器打开时流水线设置抽屉自动隐藏，关闭后恢复。
- 画布滚动联动：滚动 `.canvas-wrap` 时，取视口顶部最近的 stage 名称，调用脚本面板暴露的 `scrollToStage()`（`CodePanel.vue` → `editor.setScrollTop`），使脚本同步定位到 `stage('...')` 所在行；IR 变化重生成脚本后同样重新定位。

## 3. 仓库与模块

Monorepo（无 npm workspace，根脚本通过 `npm --prefix` 调度）结构：

```text
pipedraw/
├── package.json                 # 根脚本入口（setup/dev/build/start/test/clean/release/docker）
├── scripts/                     # 跨平台 Node 脚本（ESM，含 docker.mjs）
├── server/
│   ├── src/
│   │   ├── server.ts            # Express 入口、路由挂载、生产静态托管
│   │   ├── env.ts               # 零依赖 .env 加载（不覆盖已有环境变量）
│   │   ├── ir/                  # types.ts（IR 类型）、normalize.ts（规范化比较）
│   │   ├── parser/              # tokenizer.ts + parser.ts（Declarative 子集递归下降）
│   │   ├── generator/           # generate.ts（IR → Jenkinsfile，4 空格缩进）
│   │   ├── components/          # builtin.ts（19 个内置组件 + when 条件定义）
│   │   ├── routes/              # documents.ts / convert.ts / components.ts
│   │   ├── db/                  # index.ts（连接池/建表/seed）、schema.sql
│   │   └── jenkins/             # client.ts（官方 Linter 代理 + crumb + 状态探测）
│   └── test/roundtrip.test.ts   # 18 个 Vitest round-trip 用例
├── web/
│   ├── src/
│   │   ├── main.ts / App.vue    # 入口、整体布局（顶栏/工作台/状态栏/抽屉/Toast）
│   │   ├── store.ts             # reactive 全局状态与全部业务动作
│   │   ├── api.ts               # fetch 封装（components/generate/parse/validate/documents）
│   │   ├── editorThemes.ts      # Jenkinsfile Monarch 词法 + 5 个 Monaco 主题
│   │   ├── ir/types.ts          # 前端 IR 类型（与后端保持同步的副本）
│   │   ├── styles.css           # 设计令牌、主题色、布局与组件样式
│   │   └── components/
│   │       ├── CanvasTree.vue       # 画布流：开始/agent/阶段列表/添加阶段/缩放
│   │       ├── StageCard.vue        # 阶段卡片：步骤、并行、嵌套、矩阵、when、post
│   │       ├── ComponentPicker.vue  # 组件选择器弹层（搜索 + 分组）
│   │       ├── PropertyPanel.vue    # 节点属性动态表单
│   │       ├── PipelineSettings.vue # 流水线级设置（共享库置于最上方）
│   │       ├── CodePanel.vue        # Monaco 脚本面板、导入、主题、导出、实时解析
│   │       └── UiIcon.vue           # 内置线条图标集（无外部图标库）
│   └── public/logo.png          # 站点图标（PipeDraw Logo）
├── documentation/                        # 技术文档与品牌文档（zh/、en/、assets/）
├── assets/                      # 品牌 Logo 源文件
├── Dockerfile / docker-compose.yml / .dockerignore
├── .env.example / .gitignore / LICENSE
└── .github/workflows/ci.yml     # GitHub Actions（质量检查 + 类型检查 + 测试 + 构建 + Docker）
```

### 模块职责速览

| 模块 | 职责 |
| --- | --- |
| `server/src/parser` | 词法分析（字符串/注释/数字/标识符/标点，记录行号）→ 递归下降解析 `pipeline` / `agent` / `stages` / `stage` / 指令 / `steps` / `when` / `post`；未知步骤与 Scripted/Groovy 片段保留原文并产生诊断 |
| `server/src/generator` | 由 IR 生成统一风味的 Declarative Jenkinsfile（4 空格缩进、字符串引号与 GString 规则、可选括号参数风格、block-step 与 matrix 等） |
| `server/src/ir` | 定义 IR 类型（`IRDocument` / `IRPipeline` / `IRStage` / `IRStepNode` / `IRValue` 等）与归一化比较（重写 id 以比较语义） |
| `server/src/components` | 19 个内置组件（`step` / `blockStep` / `opaque` 三类）与 `when` 条件元数据，采用 `component-definition` 1.0.0 风格定义；随 DB 初始化幂等写入 |
| `server/src/jenkins` | 调用 Jenkins `POST /pipeline-model-converter/validate`（multipart、Basic Auth、crumb、15s 超时），解析纯文本/HTML 两种响应；`GET /api/health` 用 `/api/json?tree=version` 探测可达性（5s 超时） |
| `server/src/db` | mysql2 连接池；启动时 `CREATE TABLE IF NOT EXISTS` 三张表并 upsert 内置组件 |
| `web/src/store.ts` | 状态：doc/code/validateResult/docId/docName/revision/dirty/savedCode/perspective/codeVisible/codeExpanded/picker/pipelineSettingsOpen/theme/editorTheme/scriptSyncTick 等；动作：IR 编辑、视角与面板控制、导入/导出/校验/保存/加载/实时解析同步 |
| `web/src/editorThemes.ts` | 注册 `jenkinsfile` 语言（Monarch：Groovy 关键字、Jenkins DSL 关键字与步骤、单/双/三引号字符串、GString `${}` / `$var`、注解、数字、运算符、注释）与 5 个主题定义 |
| `web/src/components/CodePanel.vue` | Monaco 生命周期；只读/编辑模式切换；300ms 防抖实时解析；主题选择下拉；导入/导出/校验/保存按钮；诊断展示 |
| `web/src/components/CanvasTree.vue` / `StageCard.vue` | 画布渲染与编辑；脚本模式下 `inert` + 只读提示条，隐藏编辑按钮 |
| `web/src/components/PipelineSettings.vue` | 流水线级配置编辑：共享库 libraries、执行节点 agent、全局环境变量、构建参数、构建选项、触发器、工具 |

## 4. Pipeline IR 数据模型

`IRDocument` envelope：

```ts
interface IRDocument {
  schemaVersion: '1.0.0';
  document: { id: string; name: string };
  pipeline: IRPipeline;
  source?: { kind: string; [k: string]: unknown };
}
```

`IRPipeline` 关键字段（均可省略/为空）：

| 字段 | 说明 |
| --- | --- |
| `agent` | 执行节点：`mode: any / none / label / node / docker / dockerfile / kubernetes` + 参数 |
| `environment` | 全局环境变量（`{ name, value: IRValue }`） |
| `options` / `triggers` | 指令调用列表（`{ id, call: { functionName, arguments } }`） |
| `parameters` | 构建参数（`parameterType` + `name` + `arguments`） |
| `tools` | 构建工具（`toolType` + `version: IRValue`） |
| `libraries` | 共享库列表（`{ id, name, version? }`） |
| `stages` | 阶段树（`IRStage[]`） |
| `post` | pipeline 级 post 动作（条件 + steps） |

`IRStage`：
- `id` / `name` / 可选 `agent`、`when`、`environment`、`tools`、`options`、`input`、`post`
- `body` 为互斥联合之一：
  - `{ kind: 'steps'; items: IRStepNode[] }`
  - `{ kind: 'parallel'; branches: IRStage[]; failFast? }`
  - `{ kind: 'stages'; stages: IRStage[] }`
  - `{ kind: 'matrix'; axes: { name, values }[]; excludes?; stages: IRStage[] }`

`IRStepNode` 联合：
- `step-call`：普通步骤（`functionName`、`arguments`、`recognition: registered | unknown | jenkins-discovered` 等）
- `block-step`：块体步骤（`functionName`、`arguments`、`body: IRStepNode[]`）
- `script-block`：`script { ... }` 原文保留
- `opaque-code`：未支持语法 `rawCode` 原样保留

`IRValue` 判别联合：`string`（含 `quote` 与 `interpolated`）、`number`、`boolean`、`null`、`variable`、`groovy-expression`、`credentials-ref`、`list`、`map`。生成器对含 `${}` 的字符串模板自动输出 GString 双引号，对多行字符串输出三引号。

## 5. 转换引擎与组件注册中心

### 5.1 解析（Jenkinsfile → IR）

- `tokenizer.ts`：识别单/双/三引号字符串、注释、数字、标识符与标点，保留行号用于诊断。
- `parser.ts`：仅静态分析、不执行任何 Groovy。递归下降解析 Declarative 子集；支持 `pipeline`、`agent`、`stages`、`stage`、`steps`、`parallel`、嵌套 `stages`、`matrix`、`when` 组合、`post`、`environment`、`options`、`parameters`、`triggers`、`tools`、`libraries`。
- 值判定：`${` 检测插值字符串、点路径判为 `variable`、无法建模的退回 `groovy-expression`；未知步骤登记为未识别 step 并保留 rawCode；Scripted / 无法结构化的语句保留为 `opaque-code`，`script { }` 保留为 `script-block`。
- 解析结果包含 `diagnostics`（`severity: error | warning`、`message`、`line?`）与 `hasOpaque`。

### 5.2 生成（IR → Jenkinsfile）

- 统一 4 空格缩进；`pipeline { ... }` 内按 agent → environment → tools → options → parameters → triggers → libraries → stages → post 顺序输出（空字段省略）。
- stage 内部按 agent → when → environment → tools → options → input → post → body 输出。
- 单参数调用省略括号（如 `sh 'mvn package'`），多参数使用 `f(a, b: 1)`；`block-step` 输出 `timeout(time: 30, unit: 'MINUTES') { ... }`；matrix 输出 `axis` / `excludes` / `stages`。
- 默认字符串使用单引号；含插值或 double 引号时使用双引号并转义；多行字符串使用三引号。

### 5.3 组件注册中心

`server/src/components/builtin.ts` 提供 19 个内置组件：

| 分组 | 组件（functionName） |
| --- | --- |
| 基础操作 | `echo`、`error`、`sleep` |
| Shell | `sh`、`bat`、`powershell` |
| 代码管理 | `checkout`、`git` |
| 测试与制品 | `junit`、`archiveArtifacts`、`stash`、`unstash` |
| 流程控制（block-step） | `timeout`、`retry`、`dir`、`withCredentials`、`withEnv`、`catchError` |
| 脚本逃逸 | `script`（opaque，原文保留） |

每个组件定义包含：`id`、`version`、`kind`、`displayName`、`category`、`dsl`（dialect/invocation/functionName）、参数定义（`valueType`、`required`、`defaultValue`、`enumValues`、`ui` 提示）、`placement`、`parser` / `generator` 策略、`support` 能力标记。前端属性面板与 `ComponentPicker` 完全由这些定义驱动。

组件持久化：服务启动时建表并将内置组件幂等 upsert 到 `component_definition`；`GET /api/components` 始终以内存中的内置组件为准，并合并数据库中已启用的其它来源组件（`origin` 字段）。新增内置组件只需扩展 `builtin.ts`（必要时同步前端类型/图标或参数控件）。

### 5.4 往返测试

`server/test/roundtrip.test.ts` 包含 18 个用例，验证：
- `normalize(parse(generate(IR))) == normalize(IR)`
- `parse(code) → generate → parse` 语义一致
- 覆盖 agent 变体、environment/options/parameters/triggers/tools、嵌套 stages、parallel + failFast、when 组合、post、块步骤、凭据、GString、boolean/number/list/map 类型、未知 step 保留、script 块与 opaque-code 保留、Scripted 分类为 unsupported、非法 Declarative 报错、完整 CI fixture。

运行：`npm test`（等价于 `npm --prefix server test`）。

## 6. 前端架构

- **框架**：Vue 3 `<script setup>` + TypeScript + Vite 6；无 Vuex/Pinia，使用 `reactive` 单例 `store`（`web/src/store.ts`）与模块级函数作为 actions。
- **编辑器**：Monaco Editor，通过 `monaco-editor/esm/vs/editor/editor.worker?worker` 配置本地 worker；语言 `jenkinsfile` 与主题在 `editorThemes.ts` 中注册（创建编辑器前调用 `registerJenkinsfileLanguage` / `defineEditorThemes`）。
- **语法主题**（`store.editorTheme`，`localStorage` key `jcv-editor-theme`）：`jcv-light`（经典浅色）、`jcv-dark`（经典深色）、`monokai`、`github`、`dracula`；通过 `monaco.editor.setTheme` 即时切换。
- **界面主题色**（`store.theme`，`localStorage` key `jcv-theme`）：`default`（蓝）、`jenkins`（红）、`grafana`（橙）、`datadog`（紫）、`terminal`（绿），通过 `document.documentElement.dataset.theme` 切换 CSS 变量。
- **布局**：顶栏（品牌 + 流水线名称/状态 + 流水线设置按钮 + 文档/新建/校验/保存/主题）、工作台（主区 + 右侧节点属性抽屉 + 左侧流水线设置抽屉）、底部状态栏（保存状态、阶段/步骤/组件统计、`Declarative`、Jenkinsfile 开关、Jenkins 连接状态）。
- **脚本面板**：默认隐藏（`codeVisible=false`），底部状态栏图标切换；`codeExpanded` 控制折叠细条；无自动收起，固定驻留。头部按钮从右往左为：保存、校验（量杯图标）、切换视角（双向箭头）、导入、导出、语法主题。
- **实时脚本编辑**：`editable = perspective === 'script'`；编辑器 `onDidChangeModelContent`（忽略程序写入标记）→ 更新 `store.code` / `dirty` → 300ms 防抖 `syncDocFromScript` → 成功后替换 `store.doc` 并递增 `scriptSyncTick`，失败返回带行号的错误信息并保留最后有效 IR。`watch(store.doc)` 根据 `scriptSyncTick` 区分来源：脚本解析写回不回写脚本；画布/配置修改则防抖 `regenerate()` 回写编辑器。
- **导出**：`exportJenkinsfile()` 生成 `名称-v版本-YYYYMMDD-HHmmss.groovy`（未保存文档版本为 `draft`，非法文件名字符替换为 `_`），通过 Blob + `<a download>` 下载。
- **提示信息**：Toast 固定显示在右下角（状态栏上方）。

前端 API 封装见 `web/src/api.ts`，开发环境下 Vite 将 `/api` 代理到 `http://localhost:7400`（`web/vite.config.ts`）。

## 7. 后端架构

- **入口** `server/src/server.ts`：
  1. 首先加载 `./env.js`（零依赖 `.env` 加载，环境变量优先级最高）。
  2. `cors()` + `express.json({ limit: '8mb' })`。
  3. 挂载 `/api/health`、`/api/documents`、`/api/convert`、`/api/components`、`POST /api/validate`。
  4. 若存在 `web/dist`（或 `WEB_DIST_DIR`）则启用静态托管与 SPA fallback（排除 `/api`）；否则打印提示并以 API-only 模式运行。
  5. 启动时尝试 `initDb()`：建表 + 幂等 seed 内置组件；MySQL 不可用时降级启动（组件/转换/校验接口可用，文档接口返回 500）。
  6. 监听 `PORT`（默认 7400）；收到 SIGINT/SIGTERM 时关闭连接池。

- **API 层**：
  - `routes/convert.ts`：`POST /generate`（IR → Jenkinsfile）、`POST /parse`（Jenkinsfile → IR，返回 `ir`、`normalized`、`diagnostics`、`hasOpaque`）、`POST /validate`（本地 parser + Jenkins Linter 双重校验）。兼容请求体为完整 IR 文档 `{document, pipeline}` 或仅 pipeline 节点。
  - `routes/documents.ts`：文档 CRUD 与版本快照；保存时由后端根据 IR 生成 Jenkinsfile，并与库中现有 Jenkinsfile 逐字比较决定是否新增 revision。
  - `routes/components.ts`：组件列表与单个组件定义；DB 不可用时降级返回内置组件并带 `degraded` 字段。
  - `jenkins/client.ts`：`validateWithLinter()` 以 multipart 调用 `${JENKINS_URL}/pipeline-model-converter/validate`，支持 Basic Auth（`JENKINS_USER` + `JENKINS_TOKEN`）与 crumb（`/crumbIssuer/api/json`），15s 超时；响应兼容纯文本与旧版 HTML；`getJenkinsStatus()` 5s 超时探测 `/api/json?tree=version`。

- **数据库**（schema 见 `server/src/db/schema.sql`，MySQL 8 / utf8mb4）：
  - `pipeline_document`：文档当前态（`id`、`name`、`description`、`ir_json`、`jenkinsfile`、`revision`、`source_hash`、时间戳）
  - `pipeline_revision`：版本历史（`document_id` 外键级联删除、`revision`、`ir_json`、`jenkinsfile`、`comment`、`created_at`）
  - `component_definition`：组件定义（`id`、`version`、`kind`、`display_name`、`category`、`origin`、`definition_json`、`enabled`）

## 8. 配置

### 8.1 环境变量

配置可通过系统环境变量或 `.env` 文件提供。`.env` 加载顺序（`server/src/env.ts`）：`<cwd>/.env` → `server/.env` → 仓库根目录 `.env`；所有已有 `process.env` 值优先，不被覆盖。每次启动只加载已存在的文件，重复读取无副作用。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `7400` | 后端 HTTP 端口（生产模式下同时托管前端） |
| `WEB_DIST_DIR` | `<repo>/web/dist` | 生产静态托管的前端构建目录（相对编译后 `server/dist` 解析，可设为绝对路径） |
| `DB_HOST` | `localhost` | MySQL 主机 |
| `DB_PORT` | `3306` | MySQL 端口 |
| `DB_USER` | `root` | MySQL 用户 |
| `DB_PASSWORD` | 空 | MySQL 密码 |
| `DB_NAME` | `jenkins_ci_visual` | 数据库名（需预先创建） |
| `JENKINS_URL` | `http://localhost:8080` | Jenkins Controller 地址 |
| `JENKINS_USER` | 空 | Jenkins 用户名（与 Token 同时设置时启用 Basic Auth） |
| `JENKINS_TOKEN` | 空 | Jenkins API Token |
| `MYSQL_ROOT_PASSWORD` | `pipedraw-root` | 仅 `docker-compose.yml`：MySQL root 密码 |
| `MYSQL_PORT` | `3306` | 仅 `docker-compose.yml`：宿主机映射端口 |
| `COMPOSE_DB_HOST` | `mysql` | 仅 `docker-compose.yml`：容器内数据库主机（`DB_HOST` 用于本地非容器运行） |
| `PIPEDRAW_IMAGE` | `pipedraw:local` | 仅 Docker 脚本 / Compose：镜像标签 |

### 8.2 前端开发配置

- Vite 开发端口固定为 `7401`（`web/package.json` 中 `vite --port 7401`）。
- `/api` 代理目标写死在 `web/vite.config.ts` 的 `server.proxy['/api'].target = http://localhost:7400`；如修改后端端口需同步修改该文件。
- 前端无运行时环境变量；主题偏好保存在浏览器 `localStorage`（`jcv-theme`、`jcv-editor-theme`）。

### 8.3 数据库初始化

创建数据库后无需手动建表：

```sql
CREATE DATABASE jenkins_ci_visual CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

连接用户需具备该库的建表、读写权限。服务每次启动自动执行幂等建表与内置组件 seed。若不需要文档持久化，可跳过 MySQL（降级模式）。

## 9. API 参考

- Base URL：本地 `http://localhost:7400`；所有接口位于 `/api` 前缀下。
- 请求/响应均为 JSON（`Content-Type: application/json`），请求体上限 8 MB（用于导入大型 Jenkinsfile）。
- 错误响应统一为 `{ "error": "message" }`，常见状态码：`400` 参数错误、`404` 资源不存在、`422` IR 生成失败、`500` 服务端/数据库错误。

### 9.1 健康检查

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

`jenkins.reachable=false` 表示 Jenkins 不可达（`version` 为 `null`）；在前端状态栏显示「Linter 降级 / Jenkins 已连接」。

### 9.2 组件

#### `GET /api/components`

返回内存内置组件与数据库启用组件的合并列表（内置优先）。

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

DB 不可用时仍返回内置组件，并附带 `degraded` 错误说明字段。

#### `GET /api/components/:id`

返回单个组件定义（如 `jenkins.step.sh`）；不存在返回 404。

### 9.3 转换

#### `POST /api/convert/generate`

请求体（IR 可为完整文档或仅 `pipeline` 节点）：

```json
{
  "ir": {
    "schemaVersion": "1.0.0",
    "document": { "id": "doc-1", "name": "demo" },
    "pipeline": { "kind": "pipeline", "agent": { "mode": "any" }, "stages": [] }
  }
}
```

响应：

```json
{ "jenkinsfile": "pipeline {\n    agent any\n    stages {\n    }\n}\n", "diagnostics": [] }
```

校验失败返回 `400`（请求格式错误）或 `422`（生成失败）。

#### `POST /api/convert/parse`

请求体：

```json
{ "jenkinsfile": "pipeline {\n    agent any\n    stages {\n        stage('Build') {\n            steps { echo 'hello' }\n        }\n    }\n}\n" }
```

响应：

```json
{
  "ir": { "schemaVersion": "1.0.0", "document": { "id": "doc-...", "name": "imported-pipeline" }, "pipeline": { ... } },
  "normalized": { ... },
  "diagnostics": [{ "severity": "warning", "message": "...", "line": 3 }],
  "hasOpaque": false
}
```

无法解析时 `ir=null`，`diagnostics` 中包含错误与行号。解析仅做静态分析，绝不执行 Groovy。

#### `POST /api/validate`

请求体：`{ "jenkinsfile": "..." }`

响应：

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

判定规则：`valid = 本地 ir 非空 && 本地无 error && (jenkins.valid === true || jenkins.valid === null)`；Jenkins 不可达时 `jenkins.executed=false`、`valid=null`，仍按本地结果返回；错误消息带 `line?`。

### 9.4 文档与版本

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

请求体：`{ "name": "demo", "description"?: "...", "ir": { ... } }`（`name` 必填；`ir` 为完整 IR 文档或 `pipeline` 节点）。服务端据此生成 Jenkinsfile，创建 revision 1。响应 `201`，包含 `id`、`name`、`description`、`revision`、`createdAt`、`updatedAt`、`ir`、`jenkinsfile`。

#### `GET /api/documents/:id`

返回文档详情：`{ id, name, description, revision, createdAt, updatedAt, ir: { schemaVersion, document, pipeline }, jenkinsfile }`。

#### `PUT /api/documents/:id`

请求体：`{ "name"?: "...", "description"?: "...", "ir"?: { ... }, "comment"?: "..." }`。

- 若传入 `ir`：重新生成 Jenkinsfile，与数据库中现有 `jenkinsfile` 逐字比较；有差异才创建新 revision（`changed=true`），无差异不递增。
- 响应为文档详情并附加 `"changed": boolean`。

#### `DELETE /api/documents/:id`

响应：`{ "deleted": true }`（级联删除该文档的 revision）。

#### `GET /api/documents/:id/revisions`

按版本号倒序返回 `{ revisions: [{ revision, comment, jenkinsfile, created_at }] }`。

#### `GET /api/documents/:id/revisions/:rev`

返回指定版本快照：`{ ir, jenkinsfile, comment, createdAt }`；不存在返回 404。

## 10. 构建、开发与发布脚本

根目录 `package.json` 提供统一入口，具体逻辑位于 `scripts/*.mjs`（纯 Node ESM，无额外依赖，兼容 Windows / macOS / Linux）：

| 脚本 | 作用 | 实现要点 |
| --- | --- | --- |
| `npm run setup` | 安装 `server` 与 `web` 依赖 | `scripts/setup.mjs` 依次执行 `npm install --prefix server`、`npm install --prefix web` |
| `npm run dev` | 并行启动后端（`tsx watch src/server.ts`）与前端（`vite --port 7401`） | `scripts/dev.mjs` 检查依赖是否存在；子进程退出时联动关闭（Windows 使用 `taskkill /t /f`） |
| `npm run build` | 生产构建 | `scripts/build.mjs` 依次执行 `server` 的 `tsc -p tsconfig.json`（输出 `server/dist`）与 `web` 的 `vite build`（输出 `web/dist`） |
| `npm start` | 启动生产服务 | `node server/dist/server.js`，同进程托管 API 与 `web/dist` |
| `npm test` | 运行转换引擎测试 | `npm --prefix server test` → `vitest run`（18 个 round-trip 用例） |
| `npm run check` | 仓库质量检查 | `scripts/check-quality.mjs`：JSON 解析、README 图片引用、占位符、旧 Logo、DB 默认值、忽略路径 |
| `npm run check:types` | 后端类型检查 | `tsc --noEmit -p server/tsconfig.json` |
| `npm run check:all` | 本地完整校验 | 质量检查 → 类型检查 → 测试 → 构建 |
| `npm run clean` | 清理产物 | 删除 `server/dist`、`web/dist`、`release/` |
| `npm run release` | 本地发布打包 | `scripts/release.mjs`：测试 → 构建 → 暂存部署包 → 生成 tar.gz 与 sha256；**不执行任何 git push / GitHub 发布** |
| `npm run docker:build` | 构建 Docker 镜像 | `scripts/docker.mjs build`：调用 `docker build -t pipedraw:local .` |
| `npm run docker:up` / `docker:down` | 启动 / 停止容器 | `scripts/docker.mjs up/down`：`docker compose up -d --build` / `docker compose down` |
| `npm run docker:logs` / `docker:ps` | 日志 / 状态 | `scripts/docker.mjs logs/ps`：`docker compose logs -f` / `docker compose ps` |
| `npm run docker:deploy` | 一键容器化部署 | 构建镜像 → 启动容器 → 轮询 `/api/health` 直到健康或超时 |

### 发布流程

1. 更新根 `package.json` 的 `version`（语义化版本，如 `1.0.1`），确认 `README` 与文档中的变更说明。
2. 本地或 CI 通过：`npm run check`、`npm run check:types`、`npm test`、`npm run build`。
3. 执行 `npm run release`（可选参数：`--skip-tests`、`--skip-build`、`--skip-checks`、`--no-archive`）。
   - 产物目录：`release/pipedraw-v<version>/`
     - `server/dist`、`server/package.json`、`server/package-lock.json`
     - `web/dist`
     - `documentation/`、`assets/`、`README.md`、`README.en.md`、`LICENSE`、`.env.example`、`Dockerfile`、`docker-compose.yml`
     - `RELEASE.md`（运行说明）
   - 压缩包：`release/pipedraw-v<version>.tar.gz` 及 `.sha256`
4. 确认无误后再手动推送与创建 GitHub Release（脚本会打印建议命令）：

   ```bash
   git add -A && git commit -m "release: v1.0.0"
   git tag -a v1.0.0 -m "PipeDraw v1.0.0"
   git push origin main --tags
   gh release create v1.0.0 release/pipedraw-v1.0.0.tar.gz --title "PipeDraw v1.0.0" --generate-notes
   ```

### CI

`.github/workflows/ci.yml` 在 push 到 `main` 与 Pull Request 时并行执行两个 job：

- `quality-and-build`：Node 22、依赖安装、仓库质量检查（`npm run check`）、后端类型检查（`npm run check:types`）、18 个 round-trip 测试（`npm test`）、生产构建（`npm run build`）。
- `docker`：校验 `docker compose config -q` 并试构建 `pipedraw:ci` 镜像，确保容器化配置不回归。

## 11. 部署

### 11.1 本地开发

见 [README 快速开始](../../README.md#快速开始)。关键点：前端 `:7401`、后端 `:7400`，`/api` 由 Vite 代理；MySQL 与 Jenkins 均为可选。

### 11.2 单进程生产部署

```bash
npm run setup
npm run build
npm start
```

- 默认监听 `PORT=7400`，`server/dist/server.js` 自动发现 `<repo>/web/dist` 并托管静态资源；非 `/api` 路由回退到 `index.html`。
- 如前端构建目录不在默认位置，设置 `WEB_DIST_DIR=/abs/path/to/web/dist`。
- 使用进程管理器（systemd / pm2 / supervisor）托管 `node server/dist/server.js`，并配置环境变量文件（`.env` 或进程管理器的 env）。

### 11.3 Docker 与 Docker Compose

```bash
cp .env.example .env   # 可选：覆盖端口、DB、Jenkins 配置
npm run docker:deploy  # 构建 + 启动 + 健康检查
```

也可直接使用等效命令：

```bash
docker build -t pipedraw:local .
docker compose up -d --build
docker compose logs -f
docker compose down
```

- `Dockerfile` 为多阶段构建：`node:22-alpine` 构建阶段安装并编译 server + web；运行阶段仅保留 `server` 生产依赖、`server/dist` 与 `web/dist`，以非 root 用户 `node` 启动，并配置容器健康检查。
- `docker-compose.yml` 启动 `mysql:8.0`（带健康检查与命名卷 `mysql-data`）与应用服务；容器内数据库主机为 `COMPOSE_DB_HOST`（默认 `mysql`），本地非容器运行时使用 `DB_HOST`。
- `JENKINS_URL` 默认指向 `host.docker.internal:8080`（已配置 `host-gateway`），也可指向外部 Jenkins。
- 访问 `http://localhost:7400`；MySQL 映射端口默认为 `3306`。

### 11.4 反向代理与 HTTPS

若使用 Nginx / Caddy 等反向代理：

- 直接代理 `http://127.0.0.1:7400` 即可（后端已托管前端静态资源）。
- 若采用前后端分离托管（如 Nginx 直接提供 `web/dist`），将 `/api/` 反向代理到后端端口，并为 SPA 配置 `try_files $uri $uri/ /index.html;`。
- 生产环境建议启用 TLS，并通过环境变量提供数据库与 Jenkins 凭据，不要写入版本库。

### 11.5 生产检查清单

- [ ] 数据库已创建并配置独立账号（避免使用 root / 空密码）
- [ ] `JENKINS_USER` + `JENKINS_TOKEN` 使用最小权限账号（仅需只读校验能力与 crumb）
- [ ] 反向代理已启用 HTTPS 与访问控制（当前版本无内置鉴权）
- [ ] 已备份 MySQL 数据卷
- [ ] 已通过 `npm test` 与 `npm run build`

## 12. 测试与质量

- **自动化测试**：`npm test` 运行 `server/test/roundtrip.test.ts` 的 18 个 Vitest 用例，覆盖 IR 往返与代码往返语义等价、未知/不可识别代码保留、非法输入诊断等。
- **类型检查**：服务端 `npm --prefix server run build`（`tsc` 严格模式）即完成类型检查；前端由 Vite 构建，`web/src/**/*.ts` 可用 `npx --prefix web tsc --noEmit` 检查（`.vue` 文件类型需配合 IDE/Volar 或后续引入 vue-tsc）。
- **CI**：GitHub Actions 在 PR 与 main 推送时执行质量检查、后端类型检查、测试、构建与 Docker 镜像试构建。
- **手工验证建议**：画布添加阶段/步骤 → 生成脚本；切换到脚本模式编辑 → 画布实时更新与错误提示；打开流水线设置修改共享库并确认脚本同步；导入/校验/导出/保存版本。

## 13. 已知边界与路线图

当前版本（v1.0）边界：
- Scripted Pipeline 仅原样保留（`opaque-code` / 不支持分类），不做结构化可视化编辑。
- Shared Library 自定义步骤仅登记/保留原文，不自动生成参数表单。
- `matrix` 仅提供 axes 展示与子阶段编辑，`excludes` 暂无专用编辑器。
- `input`（stage 级审批）与部分插件化参数类型暂无专用 UI。
- 无内置鉴权/多用户协作；定位为个人或内网团队工具。
- 前端界面语言为中文；英文 UI 国际化待补充。

后续方向：
- 更多 Declarative 指令与组件表单（stage 级 agent / input、matrix excludes）
- Shared Library 元数据扩展与组件发现
- 解析器边界语法与更多测试 fixtures
- 前端 i18n、版本差异视图与截图/演示素材完善
