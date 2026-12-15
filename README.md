<div align="center">
  <img src="assets/logo.png" alt="PipeDraw" width="220" />

  # PipeDraw

  **让 Jenkins Declarative Pipeline 在「图形画布 ⇄ Jenkinsfile」之间双向实时同步的可视化 IDE。**

  [English](./README.en.md) · 简体中文

  [![License: MIT](https://img.shields.io/badge/license-MIT-4338CA.svg)](./LICENSE)
  [![Node.js](https://img.shields.io/badge/node-%3E%3D20-0D9488.svg)](https://nodejs.org/)
  [![Vue 3](https://img.shields.io/badge/vue-3-42b883.svg)](https://vuejs.org/)
  [![TypeScript](https://img.shields.io/badge/typescript-5-3178c6.svg)](https://www.typescriptlang.org/)
  [![PRs Welcome](https://img.shields.io/badge/PRs-welcome-F59E0B.svg)](./README.md#贡献指南)
</div>

---

## 项目简介

**PipeDraw** 是一个面向 Jenkins **Declarative Pipeline** 的开源可视化编排工具。它把「画布拖拽 / 表单编辑」与「手写 Jenkinsfile」统一到同一份 Pipeline IR 上：

- **图形为主（画布视角）**：可视化编排 stage / step / 分支 / 矩阵 / when / post / 全局配置，实时生成 Jenkinsfile。
- **脚本为主（脚本视角）**：Jenkinsfile 切换到左侧即可直接编辑，300ms 防抖实时解析并渲染图形界面；此时画布只读，而流水线配置（共享库、执行节点、环境变量、参数、选项、触发器、工具）仍可随时修改并同步回脚本。
- **不丢代码**：未知步骤、`script { }` 与 Scripted/Groovy 片段原样保留为 `opaque-code` / `script-block` 节点，绝不静默改写。
- **画布 ⇄ 脚本联动**：滚动画布时，脚本面板同步定位到当前可见阶段对应的 Jenkinsfile 代码位置，改动一目了然。

## 界面预览

> 以下演示与截图均来自实际运行的 PipeDraw 界面（当前为中文界面；点击右上角 `EN / 中文` 可切换英文）。

### 演示：从零配置 Jenkins 发版流水线

![PipeDraw 发版流水线演示](documentation/assets/hero.gif)

> 约 100 秒：先展开 Jenkinsfile 脚本面板，再配置流水线设置（共享库 / agent / 环境变量 / 参数 / 选项 / 触发器 / 工具）→ 以 PipeDraw 自身的构建、测试、部署为例编排阶段与步骤 → `when` / 并行 / `post` → 脚本视角 → 本地解析与 Jenkins 官方 Linter 双重校验均通过。字幕使用霞鹜文楷。

### 图形为主视角

![PipeDraw 图形为主视角](documentation/assets/screenshot-canvas.png)

### 脚本为主视角（Jenkinsfile 在左，可编辑）

![PipeDraw 脚本为主视角](documentation/assets/screenshot-script-mode.png)

### 流水线设置

![PipeDraw 流水线设置](documentation/assets/screenshot-settings.png)

### 双重校验（本地解析 + Jenkins 官方 Linter）

![PipeDraw 双重校验](documentation/assets/screenshot-validation.png)

## 功能特性

### 可视化编排（IR → Jenkinsfile）
- **结构编排**：顺序 `steps`、`parallel`（含 `failFast`）、嵌套 `stages`、`matrix`（axes 编辑）
- **生命周期与条件**：stage / pipeline 级 `environment`、`post`（8 种条件）、`when` 条件（branch、environment、equals、expression、tag、changeRequest、changeset 等及 `allOf/anyOf/not` 组合）
- **全局配置**：共享库 `libraries`、执行节点 `agent`（any / none / label / docker / dockerfile / kubernetes）、`parameters`、`options`、`triggers`、`tools`
- **19 个内置组件**：`echo`、`error`、`sleep`、`sh`、`bat`、`powershell`、`checkout`、`git`、`junit`、`archiveArtifacts`、`stash`、`unstash`、`timeout`、`retry`、`dir`、`withCredentials`、`withEnv`、`catchError`、`script`，由组件注册中心驱动、可扩展
- **属性面板**：按组件定义动态渲染参数表单（文本 / 数字 / 布尔 / 枚举 / 表达式 / 凭据引用等）

### 脚本能力（Jenkinsfile → IR / 实时编辑）
- **自定义 Jenkinsfile / Groovy 语法高亮**：注册 Monarch 词法（注释、GString 插值、三引号字符串、Jenkins DSL 关键字与步骤等）
- **5 个经典高亮主题**：经典浅色（VS Light）、经典深色（VS Dark）、Monokai、GitHub、Dracula；选择通过 `localStorage` 持久化
- **脚本模式双向同步**：Jenkinsfile 在左侧时可直接编辑，实时解析更新画布与配置；解析失败保留最后一次有效画布并显示错误信息
- **脚本面板体验**：默认隐藏，底部状态栏 `Jenkinsfile` 图标随时开关；支持折叠为细条、固定驻留、导入解析、直接导出 `.groovy` 文件（`名称-版本-时间.groovy`）

### 校验与持久化
- **双重校验**：本地递归下降解析（毫秒级）+ Jenkins 官方 Declarative Linter（`pipeline-model-converter/validate`，可选；不可达时自动降级）
- **文档与版本**：MySQL 持久化文档与版本历史（每次有效保存自动递增 revision）；无数据库时服务以降级模式运行（组件 / 转换 / 校验接口可用）
- **宽松保留**：未知 step 标记为未知组件并保留 `rawCode`；Scripted 片段与复杂 Groovy 原样保留为不可静默删除的节点

### 界面与工程
- Vue 3 + TypeScript + Vite + Monaco Editor，无重量级 UI 组件库
- 5 套界面主题色（蓝 / 红 / 橙 / 紫 / 绿）与明暗语法主题独立组合
- 界面支持中英文双语切换（顶部语言按钮，偏好持久化）
- 根目录统一脚本：开发、生产构建、清理、测试、发布打包
- 支持本地开发、单进程生产部署、Docker / Docker Compose 部署
- 中英文 README 与中英文技术文档

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | Vue 3、Vite 6、TypeScript、Monaco Editor |
| 后端 | Node.js（≥ 20）、TypeScript、Express 4、mysql2 |
| 转换引擎 | 自研 Jenkinsfile tokenizer / 递归下降解析器 / IR 生成器 |
| 数据存储 | MySQL 8（`pipeline_document` / `pipeline_revision` / `component_definition`） |
| 测试 | Vitest（18 个 round-trip 用例） |
| 部署 | 单进程静态托管、Docker 多阶段构建、Docker Compose |

## 快速开始

### 环境要求

- **Node.js ≥ 20**（推荐 22 LTS）与 npm ≥ 10
- **MySQL 8**（可选：不配置时使用降级模式，仅转换 / 组件 / 校验可用，文档保存不可用）
- **Jenkins Controller**（可选：用于官方 Declarative Linter 校验；不配置时降级为本地校验）
- **Docker + Docker Compose**（可选，用于容器化部署）

### 1. 获取代码并安装依赖

```bash
git clone https://github.com/leoyim/pipedraw.git
cd pipedraw
npm run setup
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

按需编辑 `.env`（完整变量说明见 [技术文档 · 配置](./documentation/zh/TECHNICAL.md#配置)）：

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

使用 MySQL 时先创建数据库（表结构会在服务启动时自动创建并幂等写入内置组件）：

```sql
CREATE DATABASE jenkins_ci_visual CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 3. 启动开发环境

```bash
npm run dev
```

- 前端（Vite）：<http://localhost:7401>，`/api` 自动代理到后端
- 后端（Express）：<http://localhost:7400>

### 4. 生产构建与运行

```bash
npm run build     # 构建 server/dist 与 web/dist
npm start         # http://localhost:7400 ，同一进程同时托管 API 与前端静态资源
```

### 5. 容器化部署（Docker / Docker Compose）

```bash
cp .env.example .env   # 可选：覆盖端口、数据库与 Jenkins 配置
npm run docker:deploy  # 构建镜像 + 启动 app/MySQL + 等待健康检查
# 打开 http://localhost:7400
```

也可按需单独执行：

```bash
npm run docker:build                 # 构建镜像 pipedraw:local
npm run docker:up                    # 后台启动 app + MySQL（自动先构建）
npm run docker:logs                  # 查看日志
npm run docker -- down -v            # 停止容器并删除 MySQL 数据卷
```

`docker-compose.yml` 会同时启动 MySQL 8 与应用服务；容器内数据库主机由 `COMPOSE_DB_HOST` 控制（默认 `mysql`），本地非容器运行仍使用 `.env` 中的 `DB_HOST`。Jenkins Linter 地址可通过 `JENKINS_URL` 指向宿主机或外部实例。

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run setup` | 安装 `server` 与 `web` 依赖 |
| `npm run dev` | 并行启动后端（watch）与前端（Vite） |
| `npm run dev:server` / `npm run dev:web` | 单独启动某一端 |
| `npm run build` | 生产构建：`server/dist` + `web/dist` |
| `npm start` | 以生产模式启动后端并托管前端（需先 `npm run build`） |
| `npm test` | 运行转换引擎 18 个 round-trip 测试 |
| `npm run check` | 仓库质量检查：JSON/资源引用/占位符/凭据默认值/忽略路径 |
| `npm run check:types` | 后端 TypeScript `--noEmit` 类型检查 |
| `npm run check:all` | 质量检查 + 类型检查 + 测试 + 构建 |
| `npm run clean` | 清理构建产物与 `release/` |
| `npm run release` | 本地发布打包（测试 + 构建 + 生成部署包与 tar.gz，**不会自动推送**） |
| `npm run docker:build` | 构建 Docker 镜像 `pipedraw:local` |
| `npm run docker:up` / `npm run docker:down` | 后台启动 / 停止 app + MySQL |
| `npm run docker:logs` / `npm run docker:ps` | 查看日志 / 容器状态 |
| `npm run docker:deploy` | 构建 + 启动 + 等待健康检查 |

## 使用示例

### 示例一：可视化编排并生成 Jenkinsfile

1. 打开页面，脚本面板默认隐藏；点击底部状态栏右侧的 **Jenkinsfile** 图标可打开脚本面板。
2. 在画布中点击 **添加阶段** 创建 `构建` 阶段，通过步骤区的 **+** 选择组件，例如添加 `sh`、`junit`。
3. 顶部左侧「流水线」按钮打开 **流水线设置**：配置共享库、执行节点、全局环境变量、构建参数、选项、触发器与工具。
4. 画布每次修改后，脚本面板会自动生成对应的 Jenkinsfile，可导出为 `名称-版本-时间.groovy`。

生成的 Jenkinsfile 示例：

```groovy
pipeline {
    agent any
    environment {
        APP_ENV = 'production'
    }
    stages {
        stage('构建') {
            steps {
                sh 'mvn -B clean package'
                junit 'target/surefire-reports/*.xml'
            }
        }
        stage('发布') {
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

### 示例二：Jenkinsfile 在左侧时直接编辑（脚本模式）

1. 点击脚本面板头部的 **双向箭头** 图标，将 Jenkinsfile 切换到左侧。
2. 此时编辑器可直接编辑；保存后 300ms 内自动解析并刷新右侧只读画布与配置（例如新增一个 `stage` 会立即出现在画布中）。
3. 画布区域显示「脚本编辑模式 · 画布只读」且不可操作；**流水线设置** 仍可随时修改，修改后会重新生成并回写脚本。
4. 若脚本存在语法错误，画布保留最后一次有效结果，面板头部显示「解析失败」及错误行/信息。

### 示例三：导入、校验、保存与导出

- **导入**：脚本面板头部点击上传图标，粘贴 Jenkinsfile → 「解析并渲染到画布」；无法可视化的片段会保留并标记。
- **校验**：点击量杯图标触发本地解析 + Jenkins 官方 Linter 双重校验，结果展示在脚本面板顶部诊断区。
- **保存与版本**：顶部「保存」（`Ctrl+S`）写入 MySQL 并生成新 revision；再次保存无实际变化时不会产生冗余版本。
- **导出**：脚本面板头部下载图标直接导出当前 Jenkinsfile，文件名格式 `名称-v版本-YYYYMMDD-HHmmss.groovy`。

### 示例四：调用转换 API

```bash
curl -X POST http://localhost:7400/api/convert/parse \
  -H 'Content-Type: application/json' \
  -d '{"jenkinsfile":"pipeline {\n    agent any\n    stages {\n        stage(\"Build\") { steps { echo \"hello\" } }\n    }\n}"}'
```

完整接口定义见 [技术文档 · API](./documentation/zh/TECHNICAL.md#api-参考)。

## 目录结构

```text
pipedraw/
├── README.md / README.en.md        # 中英文 README
├── LICENSE                         # MIT License
├── package.json                    # 根脚本：setup / dev / build / start / test / clean / release / docker
├── scripts/                        # 跨平台 Node 构建与部署脚本
│   ├── setup.mjs                   # 安装依赖
│   ├── dev.mjs                     # 并行启动前后端开发服务
│   ├── build.mjs                   # 生产构建（server + web）
│   ├── clean.mjs                   # 清理构建与发布产物
│   ├── release.mjs                 # 测试 + 构建 + 发布包暂存与 tar.gz 打包
│   └── docker.mjs                  # Docker 构建 / 启动 / 日志 / 停止 / 部署
├── server/                         # 后端：Conversion API + 持久化 + Linter 代理
│   ├── src/
│   │   ├── server.ts               # Express 入口（API + 生产静态托管）
│   │   ├── env.ts                  # 零依赖 .env 加载器
│   │   ├── ir/                     # IR 类型与 normalize
│   │   ├── parser/                 # Jenkinsfile tokenizer + 递归下降解析器
│   │   ├── generator/              # IR → Jenkinsfile 生成器
│   │   ├── components/             # 19 个内置组件定义（组件注册中心）
│   │   ├── routes/                 # /api/documents /api/convert /api/components /api/validate
│   │   ├── db/                     # MySQL 连接池、建表与组件 seed
│   │   └── jenkins/                # Jenkins 官方 Linter 代理
│   └── test/roundtrip.test.ts      # 18 个双向转换 round-trip 测试
├── web/                            # 前端：Vue 3 + Monaco 可视化 IDE
│   ├── src/
│   │   ├── App.vue                 # 布局、顶栏、状态栏、抽屉
│   │   ├── store.ts                # 全局状态与操作（IR 为唯一事实源）
│   │   ├── api.ts                  # 后端 API 封装
│   │   ├── editorThemes.ts         # Jenkinsfile 词法 + 5 个高亮主题
│   │   ├── ir/types.ts             # 前端 IR 类型定义
│   │   └── components/             # CanvasTree / StageCard / CodePanel / PropertyPanel / PipelineSettings 等
│   └── public/logo.png             # 站点图标（PipeDraw Logo）
├── documentation/                  # 公开文档（随仓库提交）
│   ├── README.md                   # 文档索引
│   ├── zh/TECHNICAL.md             # 中文技术文档
│   ├── en/TECHNICAL.md             # English technical guide
│   ├── zh/BRANDING.md              # 中文品牌与 Logo 方案
│   ├── en/BRANDING.md              # English brand & logo guide
│   └── assets/                     # 截图 / GIF 放置目录
├── assets/                         # 品牌资产（logo.png）
├── Dockerfile / docker-compose.yml / .dockerignore
├── .env.example
└── .github/workflows/ci.yml        # GitHub Actions：质量检查 + 类型检查 + 测试 + 构建 + Docker
```

## 文档导航

- 🇨🇳 **中文**
  - [技术文档（架构 / 模块 / 配置 / API / 部署）](./documentation/zh/TECHNICAL.md)
  - [品牌与 Logo 方案](./documentation/zh/BRANDING.md)
- 🇬🇧 **English**
  - [Technical Guide (Architecture / Modules / Configuration / API / Deployment)](./documentation/en/TECHNICAL.md)
  - [Brand & Logo Guide](./documentation/en/BRANDING.md)

## 贡献指南

欢迎任何形式的贡献：Bug 反馈、组件补充、解析器语法覆盖、文档与翻译改进、UI 优化等。

1. **先搜索 / 讨论**：提交 Issue 前请确认没有重复问题；较大的改动建议先开 Issue 说明方案。
2. **Fork 并创建分支**：
   ```bash
   git checkout -b feat/add-new-step
   ```
3. **本地验证**：
   ```bash
   npm run setup   # 首次
   npm test        # 转换引擎 round-trip 测试必须通过
   npm run build   # 确保前后端均可构建
   ```
4. **提交规范**：推荐使用简洁的 Conventional Commits 风格，例如 `feat(parser): support matrix excludes`、`fix(web): keep script panel visible`。
5. **Pull Request 检查清单**：
   - [ ] 描述变更动机与实现方式，关联相关 Issue
   - [ ] `npm test` 与 `npm run build` 通过
   - [ ] 新增解析 / 生成能力时同步补充 round-trip 测试用例
   - [ ] 改动配置、脚本或 API 时同步更新中英文文档
   - [ ] 不提交 `.env`、本地数据库凭据或构建产物
6. **代码风格**：沿用现有 TypeScript 严格模式与组件风格；相对路径导入，变量命名清晰；避免引入不必要的重型依赖。

### 可参与的方向

- 更多 Jenkins Declarative 指令 / 组件的可视化表单（如 stage 级 `agent` / `input` UI、matrix excludes）
- Shared Library 自定义步骤发现与参数扩展
- 解析器对更多边界语法的覆盖与测试用例扩展
- 英文界面国际化（i18n）
- 文档、示例流水线与截图 / GIF 补全

## 许可证

本项目基于 [MIT License](./LICENSE) 开源发布。

Copyright © 2026 PipeDraw Contributors
