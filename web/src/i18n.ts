// Lightweight bilingual (zh / en) UI dictionary and reactive language state.
import { reactive } from 'vue';

export type Lang = 'zh' | 'en';

const LANG_KEY = 'pipedraw-lang';

function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    /* ignore storage errors */
  }
  if (typeof navigator !== 'undefined' && navigator.language && !navigator.language.toLowerCase().startsWith('zh')) {
    return 'en';
  }
  return 'zh';
}

export const i18n = reactive<{ lang: Lang }>({ lang: detectLang() });

export function setLang(lang: Lang) {
  i18n.lang = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  }
}

export function toggleLang() {
  setLang(i18n.lang === 'zh' ? 'en' : 'zh');
}

if (typeof document !== 'undefined') {
  document.documentElement.lang = i18n.lang === 'zh' ? 'zh-CN' : 'en';
}

const EN: Record<string, string> = {
  // ── App shell ──
  'Jenkins Pipeline 可视化编排': 'Jenkins Pipeline Visual IDE',
  '流水线名称': 'Pipeline name',
  '未保存': 'Unsaved',
  '流水线设置（也可点击画布空白处打开）': 'Pipeline settings (or click blank canvas)',
  '流水线': 'Pipeline',
  '打开已有文档…': 'Open document…',
  '新建': 'New',
  '校验': 'Validate',
  '保存': 'Save',
  '主题色': 'Theme color',
  '蓝色': 'Blue',
  '红色': 'Red',
  '橙色': 'Orange',
  '紫色': 'Purple',
  '绿色': 'Green',
  '节点属性': 'Node properties',
  '脚本模式只读': 'Read-only in script mode',
  '关闭（Esc）': 'Close (Esc)',
  '流水线设置': 'Pipeline settings',
  '有未保存的修改': 'Unsaved changes',
  '已保存': 'Saved',
  '● 未保存': '● Unsaved',
  '✓ 已保存': '✓ Saved',
  '阶段 / 步骤 / 组件统计': 'Stages / steps / components',
  '{stages} 阶段 · {steps} 步骤 · {components} 组件': '{stages} stages · {steps} steps · {components} components',
  '关闭 Jenkinsfile 脚本面板': 'Close Jenkinsfile panel',
  '显示 Jenkinsfile 脚本面板': 'Show Jenkinsfile panel',
  'Jenkins Linter 不可达，校验降级为本地解析': 'Jenkins Linter unreachable, validation falls back to local parser',
  'Jenkins Linter 校验可用': 'Jenkins Linter available',
  'Linter 降级': 'Linter degraded',
  'Jenkins 已连接': 'Jenkins connected',
  '切换到英文': 'Switch to English',
  'Switch to Chinese': 'Switch to Chinese',

  // ── store / notifications / defaults ──
  '未命名流水线': 'Untitled Pipeline',
  '构建': 'Build',
  '新阶段': 'New Stage',
  '阶段 {n}': 'Stage {n}',
  '分支 1': 'Branch 1',
  '分支 2': 'Branch 2',
  '分支 {n}': 'Branch {n}',
  '子阶段 1': 'Sub-stage 1',
  '子阶段 2': 'Sub-stage 2',
  '子阶段 {n}': 'Sub-stage {n}',
  '请先创建一个阶段': 'Create a stage first',
  '阶段「{name}」的主体是 {kind}，请选择顺序步骤阶段的节点添加步骤': 'Stage "{name}" uses {kind}; add steps to a stage with sequential steps',
  '并行': 'parallel branches',
  '矩阵': 'matrix',
  '子阶段': 'nested stages',
  '并行/嵌套/矩阵主体不能直接添加步骤，请选择其中的步骤阶段': 'Cannot add steps directly to parallel/nested/matrix bodies; select a sequential steps stage inside',
  '解析失败：{msg}{line}': 'Parse failed: {msg}{line}',
  '解析失败：{msg}': 'Parse failed: {msg}',
  '（第 {line} 行）': ' (line {line})',
  '未知错误': 'Unknown error',
  '解析失败': 'Parse failed',
  '导入的流水线': 'Imported Pipeline',
  '导入成功：包含不可视化编辑的原样保留片段': 'Imported: includes preserved non-visual fragments',
  '导入成功：已渲染为可视化画布': 'Imported: rendered to canvas',
  '校验通过（含 Jenkins 官方 Linter）': 'Validation passed (including Jenkins official Linter)',
  '本地校验通过（Jenkins Linter 不可达，仅本地解析）': 'Local validation passed (Jenkins Linter unreachable, local parser only)',
  '校验未通过，请查看详情': 'Validation failed, check details',
  '校验失败：{msg}': 'Validation failed: {msg}',
  '内容无变化，未创建新版本（仍为版本 {v}）': 'No changes; no new version created (still version {v})',
  '已保存（版本 {v}）': 'Saved (version {v})',
  '已保存「{name}」（版本 {v}）': 'Saved "{name}" (version {v})',
  '保存失败：{msg}': 'Save failed: {msg}',
  '生成 Jenkinsfile 失败：{msg}': 'Failed to generate Jenkinsfile: {msg}',
  '已导出 {filename}': 'Exported {filename}',
  '已加载「{name}」': 'Loaded "{name}"',
  '加载失败：{msg}': 'Load failed: {msg}',

  // ── Canvas ──
  '脚本编辑模式 · 画布只读，随脚本实时渲染': 'Script mode · canvas read-only, live rendered from script',
  '开始': 'Start',
  '执行节点': 'Agent',
  'any（任意节点）': 'any (any agent)',
  'none（无执行器）': 'none (no executor)',
  'none（无节点，仅指令）': 'none (no agent, directives only)',
  'label（标签）': 'label (by label)',
  'label（按标签）': 'label (by label)',
  'node（指定节点）': 'node (specific node)',
  'docker（容器）': 'docker (container)',
  'docker（容器执行）': 'docker (container)',
  'dockerfile（构建镜像执行）': 'dockerfile (build image)',
  'kubernetes（Pod 模板）': 'kubernetes (Pod template)',
  '参数在属性面板编辑': 'Edit parameters in the property panel',
  '添加阶段': 'Add stage',
  '结束': 'End',
  '缩小': 'Zoom out',
  '重置缩放': 'Reset zoom',
  '重置': 'Reset',
  '放大': 'Zoom in',

  // ── Stage card ──
  '添加步骤': 'Add step',
  '转为并行分支': 'Convert to parallel branches',
  '转为嵌套子阶段': 'Convert to nested stages',
  '条件执行 when': 'Conditional when',
  '添加 post 动作': 'Add post action',
  '删除阶段': 'Delete stage',
  '并行×{n}': 'Parallel ×{n}',
  '嵌套×{n}': 'Nested ×{n}',
  '（{n} 个子条件）': ' ({n} sub-conditions)',
  '点击选择组件插入': 'Click to choose a component',
  '保留': 'Preserved',
  '块': 'Block',
  '上移': 'Move up',
  '下移': 'Move down',
  '删除': 'Delete',
  '添加步骤（追加到末尾）': 'Add step (append to end)',
  '并行分支 ×{n}': 'Parallel branches ×{n}',
  '+ 分支': '+ Branch',
  '+ 子阶段': '+ Sub-stage',
  '｜子阶段 {n} 个（选中阶段后在属性面板编辑）': ' | {n} sub-stages (select a stage to edit in the property panel)',

  // ── Script panel ──
  '收起为细条': 'Collapse to strip',
  '展开面板': 'Expand panel',
  '脚本实时同步到画布': 'Script synced live to canvas',
  '实时同步': 'Live sync',
  '生成失败': 'Generation failed',
  '已同步': 'Synced',
  '语法高亮主题': 'Syntax theme',
  '导出 Jenkinsfile 为 .groovy 文件': 'Export Jenkinsfile as .groovy file',
  '导入 Jenkinsfile 解析到画布': 'Import Jenkinsfile to canvas',
  '切换脚本 / 图形界面位置': 'Swap script / canvas position',
  '校验（本地 + Jenkins 官方 Linter）': 'Validate (local parser + Jenkins Linter)',
  '保存（Ctrl+S）': 'Save (Ctrl+S)',
  '✓ 本地结构解析通过': '✓ Local structure parse passed',
  '✓ Jenkins 官方 Linter 校验通过': '✓ Jenkins official Linter passed',
  'Jenkins Linter 不可达（本地解析结果仍有效）': 'Jenkins Linter unreachable (local parse result is still valid)',
  '本地错误': 'Local error',
  '本地警告': 'Local warning',
  '粘贴 Jenkinsfile，解析后渲染为可视化画布（支持 Declarative 子集；未知步骤 / Scripted 语法将原样保留为不可编辑节点）': 'Paste a Jenkinsfile to parse and render as a visual canvas (supports the Declarative subset; unknown steps / Scripted syntax are preserved as non-editable nodes)',
  '解析中…': 'Parsing…',
  '解析并渲染到画布': 'Parse and render to canvas',
  '取消': 'Cancel',

  // ── Editor themes ──
  '经典浅色': 'Classic Light',
  '经典深色': 'Classic Dark',
  '暗色 · 高饱和': 'Dark · vibrant',
  '浅色 · 清爽': 'Light · clean',
  '暗色 · 紫调': 'Dark · purple',

  // ── Component picker ──
  '追加到末尾': 'append to end',
  '插入到第 {n} 步之前': 'insert before step {n}',
  '搜索组件（名称 / 函数 / 描述）…': 'Search components (name / function / description)…',
  '组件加载中…': 'Loading components…',
  '无匹配组件': 'No matching components',
  '其它': 'Other',

  // ── Property panel ──
  '选中画布中的阶段或步骤节点': 'Select a stage or step node on the canvas',
  '在此编辑属性': 'to edit its properties here',
  '阶段': 'Stage',
  '名称': 'Name',
  '移除': 'Remove',
  '添加': 'Add',
  'allOf（全部满足）': 'allOf (all match)',
  'anyOf（任一满足）': 'anyOf (any match)',
  'not（取反）': 'not (negate)',
  '分支名称 branch': 'Branch name (branch)',
  '环境变量名': 'Environment variable',
  '期望值': 'Expected value',
  'expected（期望）': 'expected',
  'actual（实际）': 'actual',
  'Groovy 表达式': 'Groovy expression',
  '参数（如分支名）': 'Argument (e.g. branch name)',
  '+ 子条件': '+ Sub-condition',
  '阶段环境变量': 'Stage environment',
  'post 动作': 'post actions',
  '步骤（每行一条，如 echo \'done\'）': 'Steps (one per line, e.g. echo \'done\')',
  'post 内步骤在画布上编辑': 'Steps inside post are edited on the canvas',
  '矩阵 axes': 'Matrix axes',
  '原样保留片段': 'Preserved fragment',
  'Groovy 代码（{detail}）': 'Groovy code ({detail})',
  '不可视化结构化编辑，原样保留': 'not visually editable, preserved as-is',
  'script 块内容': 'script block content',
  '该步骤未在组件库中注册（jenkins-discovered），按通用步骤编辑：': 'This step is not registered in the component library (jenkins-discovered); edit it as a generic step:',
  '位置参数': 'positional argument',
  '（未设置）': '(not set)',
  '块内步骤（{n} 个，在画布上编辑）': 'Steps in block ({n}, edit on canvas)',

  // ── Pipeline settings ──
  '共享库 libraries': 'Shared libraries',
  '+ 添加': '+ Add',
  '库名': 'Library name',
  '版本（可选，如 master）': 'Version (optional, e.g. master)',
  '未引用共享库': 'No shared libraries',
  '节点标签': 'Node label',
  '节点名': 'Node name',
  '镜像 image': 'Image',
  '如 maven:3.9-eclipse-temurin-17': 'e.g. maven:3.9-eclipse-temurin-17',
  '运行参数 args（可选）': 'Args (optional)',
  '如 -v /tmp:/tmp -u root': 'e.g. -v /tmp:/tmp -u root',
  '标签 label（可选）': 'Label (optional)',
  'Dockerfile 文件名（可选）': 'Dockerfile name (optional)',
  '默认 Dockerfile': 'Default Dockerfile',
  '目录 dir（可选）': 'Directory dir (optional)',
  'Pod YAML（可选，留空使用默认模板）': 'Pod YAML (optional; leave blank to use the default template)',
  '全局环境变量': 'Global environment',
  '尚未定义': 'Not defined',
  '构建参数 parameters': 'Build parameters',
  '构建时在 Jenkins 页面人工输入，脚本中用 params.参数名 引用': 'Entered manually on the Jenkins build page; reference as params.<name> in scripts',
  '参数名 NAME': 'Parameter name',
  '默认值': 'Default value',
  '选项': 'Choices',
  '逗号分隔，如 dev, test, prod': 'Comma separated, e.g. dev, test, prod',
  '默认选中第一项': 'First option is selected by default',
  'password 类型仅支持名称与描述（无默认值）': 'password type supports name and description only (no default value)',
  '描述': 'Description',
  '显示在构建页面': 'Shown on the build page',
  '尚未定义构建参数': 'No build parameters yet',
  '构建选项 options': 'Build options',
  'disableConcurrentBuilds（禁止并行构建）': 'disableConcurrentBuilds (forbid concurrent builds)',
  'timestamps（日志时间戳）': 'timestamps (log timestamps)',
  'skipDefaultCheckout（跳过默认 checkout）': 'skipDefaultCheckout (skip default checkout)',
  '+ timeout 超时': '+ timeout',
  '秒': 'sec',
  '分': 'min',
  '时': 'hour',
  '天': 'day',
  '+ quietPeriod 静默期': '+ quietPeriod',
  '触发器 triggers': 'Triggers',
  'cron 表达式 / SCM 轮询表达式': 'cron expression / SCM poll spec',
  '尚未配置触发器': 'No triggers configured',
  '构建工具 tools': 'Tools',
  '工具版本（需与 Jenkins 工具配置名称一致）': 'Tool version (must match Jenkins tool configuration)',
  '尚未声明工具': 'No tools declared',

  // ── Built-in component metadata (from server) ──
  '打印日志': 'Echo message',
  '基础操作': 'Basics',
  '日志内容': 'Message',
  '终止构建': 'Abort build',
  '错误信息': 'Error message',
  '等待': 'Sleep',
  '等待时长': 'Duration',
  '单位': 'Unit',
  'Shell 执行': 'Shell',
  '执行脚本': 'Script',
  '返回状态码': 'Return status',
  '返回标准输出': 'Return stdout',
  '步骤标签': 'Step label',
  'Batch 执行': 'Batch script',
  'PowerShell 执行': 'PowerShell script',
  '检出代码': 'Checkout',
  '代码管理': 'Source control',
  'SCM 来源': 'SCM source',
  '通常填 scm；留空则使用当前 Job 默认 SCM': 'Usually scm; leave blank to use the job default SCM',
  'Git 拉取': 'Git',
  '仓库地址': 'Repository URL',
  '分支': 'Branch',
  '凭据 ID': 'Credentials ID',
  '收集测试结果': 'JUnit results',
  '测试与制品': 'Test & artifacts',
  '测试报告路径': 'Test report path',
  '允许为空': 'Allow empty',
  '归档制品': 'Archive artifacts',
  '制品路径': 'Artifact pattern',
  '指纹记录': 'Fingerprint',
  'Stash 暂存': 'Stash',
  '包含文件': 'Includes',
  'Unstash 恢复': 'Unstash',
  '超时控制': 'Timeout',
  '流程控制': 'Flow control',
  '超时时长': 'Timeout duration',
  '仅统计无活动时间': 'Activity only',
  '重试': 'Retry',
  '重试次数': 'Retries',
  '切换目录': 'Working directory',
  '目录路径': 'Directory path',
  '绑定凭据': 'Bind credentials',
  '凭据绑定': 'Credential bindings',
  '如 [string(credentialsId: \'token\', variable: \'TOKEN\')]，仅使用凭据 ID，不存储凭据内容': 'e.g. [string(credentialsId: \'token\', variable: \'TOKEN\')]; only credential IDs are stored',
  '注入环境变量': 'Inject environment',
  '变量列表': 'Variables list',
  '如 ["KEY=value"]': 'e.g. ["KEY=value"]',
  '捕获错误': 'Catch error',
  '构建结果': 'Build result',
  '阶段结果': 'Stage result',
  'Groovy 脚本': 'Groovy script',
  'Groovy 代码': 'Groovy code',
  '复杂 Groovy 逻辑原样保留，不做结构化转换': 'Complex Groovy is preserved verbatim without structural conversion',
  '脚本': 'Script',
  '环境变量': 'Environment',
  '相等判断': 'Equals',
  '是 Tag 构建': 'Building tag',
  '变更请求': 'Change request',
  '变更集': 'Changeset',
  '且 (allOf)': 'All of (allOf)',
  '或 (anyOf)': 'Any of (anyOf)',
  '非 (not)': 'Not (not)',
};

/** Translate a Chinese UI string to the current language. */
export function t(zh: string): string {
  return i18n.lang === 'zh' ? zh : (EN[zh] ?? zh);
}

/** Translate a template string with `{name}` placeholders. */
export function tf(zh: string, vars: Record<string, string | number>): string {
  let s = t(zh);
  for (const [k, v] of Object.entries(vars)) {
    s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}
