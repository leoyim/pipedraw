// 内置组件注册中心 —— 遵循 component-definition.schema.json 1.0.0
export interface ComponentDefinition {
  protocolVersion: '1.0.0';
  id: string;
  version: string;
  displayName: string;
  description?: string;
  category: string[];
  kind: 'root-directive' | 'stage' | 'stage-body' | 'step' | 'block-step' | 'condition' | 'value-editor' | 'opaque';
  dsl: {
    dialect: 'declarative' | 'scripted' | 'shared-library' | 'tool-internal';
    invocation: 'directive' | 'step-call' | 'block-call' | 'condition-call' | 'special-form' | 'opaque';
    functionName: string;
    aliases?: string[];
    blockArgument?: 'none' | 'implicit' | 'explicit';
  };
  parameters: {
    name: string;
    label: string;
    description?: string;
    valueType: 'string' | 'text' | 'integer' | 'number' | 'boolean' | 'enum' | 'list' | 'map' | 'credentials-ref' | 'expression' | 'variable' | 'path' | 'duration' | 'agent' | 'custom';
    required: boolean;
    defaultValue?: unknown;
    enumValues?: { label: string; value: unknown }[];
    ui?: { control?: string; placeholder?: string; helpText?: string; rows?: number; order?: number; advanced?: boolean };
  }[];
  placement: { allowedParentKinds: string[] };
  parser: { strategy: 'MODEL_AST_DIRECTIVE' | 'MODEL_AST_STEP' | 'STEP_DESCRIPTOR' | 'CUSTOM_ADAPTER' | 'OPAQUE' | 'NONE'; roundTrip: 'lossless' | 'semantic' | 'partial' | 'none' };
  generator: { strategy: 'MODEL_AST' | 'STEP_CALL' | 'BLOCK_CALL' | 'DIRECTIVE' | 'CUSTOM_ADAPTER' | 'OPAQUE_PASSTHROUGH' | 'NONE'; defaultQuote?: string };
  support: { discoverable: boolean; visualEditable: boolean; parse: boolean; generate: boolean; notes?: string };
  ui?: { colorToken?: string; group?: string; sortOrder?: number; badge?: string };
}

const step = (
  id: string, displayName: string, group: string, functionName: string,
  parameters: ComponentDefinition['parameters'], opts: Partial<ComponentDefinition> = {},
): ComponentDefinition => ({
  protocolVersion: '1.0.0',
  id,
  version: '1.0.0',
  displayName,
  category: [group],
  kind: 'step',
  dsl: { dialect: 'declarative', invocation: 'step-call', functionName },
  parameters,
  placement: { allowedParentKinds: ['steps', 'block-step', 'post'] },
  parser: { strategy: 'MODEL_AST_STEP', roundTrip: 'lossless' },
  generator: { strategy: 'STEP_CALL' },
  support: { discoverable: true, visualEditable: true, parse: true, generate: true },
  ui: { group, sortOrder: 0 },
  ...opts,
});

const blockStep = (
  id: string, displayName: string, group: string, functionName: string,
  parameters: ComponentDefinition['parameters'], opts: Partial<ComponentDefinition> = {},
): ComponentDefinition => ({
  ...step(id, displayName, group, functionName, parameters, opts),
  kind: 'block-step',
  dsl: { dialect: 'declarative', invocation: 'block-call', functionName, blockArgument: 'implicit' },
  placement: { allowedParentKinds: ['steps', 'block-step', 'post'] },
  generator: { strategy: 'BLOCK_CALL' },
  ...opts,
});

export const builtinComponents: ComponentDefinition[] = [
  // —— 基础操作 ——
  step('jenkins.step.echo', '打印日志', '基础操作', 'echo', [
    { name: 'message', label: '日志内容', valueType: 'text', required: true, ui: { control: 'textarea', rows: 2, order: 1, placeholder: 'hello world' } },
  ], { ui: { group: '基础操作', sortOrder: 1 } }),
  step('jenkins.step.error', '终止构建', '基础操作', 'error', [
    { name: 'message', label: '错误信息', valueType: 'text', required: true, ui: { control: 'input', order: 1 } },
  ], { ui: { group: '基础操作', sortOrder: 2 } }),
  step('jenkins.step.sleep', '等待', '基础操作', 'sleep', [
    { name: 'time', label: '等待时长', valueType: 'number', required: true, defaultValue: 10, ui: { control: 'number', order: 1 } },
    { name: 'unit', label: '单位', valueType: 'enum', required: false, defaultValue: 'SECONDS', enumValues: [
      { label: '秒', value: 'SECONDS' }, { label: '分', value: 'MINUTES' }, { label: '时', value: 'HOURS' },
    ], ui: { control: 'select', order: 2 } },
  ], { ui: { group: '基础操作', sortOrder: 3 } }),

  // —— Shell 执行 ——
  step('jenkins.step.sh', 'Shell 执行', 'Shell', 'sh', [
    { name: 'script', label: '执行脚本', valueType: 'text', required: true, ui: { control: 'textarea', rows: 4, order: 1, placeholder: 'mvn -B clean package' } },
    { name: 'returnStatus', label: '返回状态码', valueType: 'boolean', required: false, defaultValue: false, ui: { control: 'switch', order: 2, advanced: true } },
    { name: 'returnStdout', label: '返回标准输出', valueType: 'boolean', required: false, defaultValue: false, ui: { control: 'switch', order: 3, advanced: true } },
    { name: 'label', label: '步骤标签', valueType: 'string', required: false, ui: { control: 'input', order: 4, advanced: true } },
  ], { ui: { group: 'Shell', sortOrder: 1 } }),
  step('jenkins.step.bat', 'Batch 执行', 'Shell', 'bat', [
    { name: 'script', label: '执行脚本', valueType: 'text', required: true, ui: { control: 'textarea', rows: 4, order: 1 } },
  ], { ui: { group: 'Shell', sortOrder: 2 } }),
  step('jenkins.step.powershell', 'PowerShell 执行', 'Shell', 'powershell', [
    { name: 'script', label: '执行脚本', valueType: 'text', required: true, ui: { control: 'textarea', rows: 4, order: 1 } },
  ], { ui: { group: 'Shell', sortOrder: 3 } }),

  // —— 代码管理 ——
  step('jenkins.step.checkout', '检出代码', '代码管理', 'checkout', [
    { name: 'scm', label: 'SCM 来源', valueType: 'variable', required: false, defaultValue: 'scm', ui: { control: 'input', order: 1, helpText: '通常填 scm；留空则使用当前 Job 默认 SCM' } },
  ], { ui: { group: '代码管理', sortOrder: 1 } }),
  step('jenkins.step.git', 'Git 拉取', '代码管理', 'git', [
    { name: 'url', label: '仓库地址', valueType: 'string', required: true, ui: { control: 'input', order: 1, placeholder: 'https://github.com/user/repo.git' } },
    { name: 'branch', label: '分支', valueType: 'string', required: false, defaultValue: 'main', ui: { control: 'input', order: 2 } },
    { name: 'credentialsId', label: '凭据 ID', valueType: 'credentials-ref', required: false, ui: { control: 'credential-picker', order: 3, advanced: true } },
  ], { ui: { group: '代码管理', sortOrder: 2 } }),

  // —— 测试与制品 ——
  step('jenkins.step.junit', '收集测试结果', '测试与制品', 'junit', [
    { name: 'testResults', label: '测试报告路径', valueType: 'string', required: true, ui: { control: 'input', order: 1, placeholder: 'target/surefire-reports/*.xml' } },
    { name: 'allowEmptyResults', label: '允许为空', valueType: 'boolean', required: false, defaultValue: false, ui: { control: 'switch', order: 2, advanced: true } },
  ], { ui: { group: '测试与制品', sortOrder: 1 } }),
  step('jenkins.step.archiveArtifacts', '归档制品', '测试与制品', 'archiveArtifacts', [
    { name: 'artifacts', label: '制品路径', valueType: 'string', required: true, ui: { control: 'input', order: 1, placeholder: 'target/*.jar' } },
    { name: 'fingerprint', label: '指纹记录', valueType: 'boolean', required: false, defaultValue: false, ui: { control: 'switch', order: 2, advanced: true } },
  ], { ui: { group: '测试与制品', sortOrder: 2 } }),
  step('jenkins.step.stash', 'Stash 暂存', '测试与制品', 'stash', [
    { name: 'name', label: '名称', valueType: 'string', required: true, ui: { control: 'input', order: 1 } },
    { name: 'includes', label: '包含文件', valueType: 'string', required: false, ui: { control: 'input', order: 2, placeholder: '**/*.jar' } },
  ], { ui: { group: '测试与制品', sortOrder: 3 } }),
  step('jenkins.step.unstash', 'Unstash 恢复', '测试与制品', 'unstash', [
    { name: 'name', label: '名称', valueType: 'string', required: true, ui: { control: 'input', order: 1 } },
  ], { ui: { group: '测试与制品', sortOrder: 4 } }),

  // —— 流程控制（容器型） ——
  blockStep('jenkins.step.timeout', '超时控制', '流程控制', 'timeout', [
    { name: 'time', label: '超时时长', valueType: 'number', required: true, defaultValue: 30, ui: { control: 'number', order: 1 } },
    { name: 'unit', label: '单位', valueType: 'enum', required: false, defaultValue: 'MINUTES', enumValues: [
      { label: '秒', value: 'SECONDS' }, { label: '分', value: 'MINUTES' }, { label: '时', value: 'HOURS' }, { label: '天', value: 'DAYS' },
    ], ui: { control: 'select', order: 2 } },
    { name: 'activity', label: '仅统计无活动时间', valueType: 'boolean', required: false, defaultValue: false, ui: { control: 'switch', order: 3, advanced: true } },
  ], { ui: { group: '流程控制', sortOrder: 1 } }),
  blockStep('jenkins.step.retry', '重试', '流程控制', 'retry', [
    { name: 'count', label: '重试次数', valueType: 'number', required: true, defaultValue: 3, ui: { control: 'number', order: 1 } },
  ], { ui: { group: '流程控制', sortOrder: 2 } }),
  blockStep('jenkins.step.dir', '切换目录', '流程控制', 'dir', [
    { name: 'path', label: '目录路径', valueType: 'path', required: true, ui: { control: 'input', order: 1, placeholder: 'submodule' } },
  ], { ui: { group: '流程控制', sortOrder: 3 } }),
  blockStep('jenkins.step.withCredentials', '绑定凭据', '流程控制', 'withCredentials', [
    { name: 'bindings', label: '凭据绑定', valueType: 'custom', required: true, ui: { control: 'code-editor', order: 1, helpText: '如 [string(credentialsId: \'token\', variable: \'TOKEN\')]，仅使用凭据 ID，不存储凭据内容' } },
  ], { parser: { strategy: 'MODEL_AST_STEP', roundTrip: 'semantic' }, ui: { group: '流程控制', sortOrder: 4 } }),
  blockStep('jenkins.step.withEnv', '注入环境变量', '流程控制', 'withEnv', [
    { name: 'values', label: '变量列表', valueType: 'list', required: true, ui: { control: 'code-editor', order: 1, helpText: '如 ["KEY=value"]' } },
  ], { ui: { group: '流程控制', sortOrder: 5 } }),
  blockStep('jenkins.step.catchError', '捕获错误', '流程控制', 'catchError', [
    { name: 'buildResult', label: '构建结果', valueType: 'enum', required: false, defaultValue: 'FAILURE', enumValues: [
      { label: 'SUCCESS', value: 'SUCCESS' }, { label: 'UNSTABLE', value: 'UNSTABLE' }, { label: 'FAILURE', value: 'FAILURE' },
    ], ui: { control: 'select', order: 1, advanced: true } },
    { name: 'stageResult', label: '阶段结果', valueType: 'enum', required: false, enumValues: [
      { label: 'SUCCESS', value: 'SUCCESS' }, { label: 'UNSTABLE', value: 'UNSTABLE' }, { label: 'FAILURE', value: 'FAILURE' },
    ], ui: { control: 'select', order: 2, advanced: true } },
  ], { ui: { group: '流程控制', sortOrder: 6 } }),

  // —— 脚本逃逸 ——
  {
    ...step('jenkins.step.script', 'Groovy 脚本', '流程控制', 'script', [
      { name: 'code', label: 'Groovy 代码', valueType: 'expression', required: true, ui: { control: 'code-editor', order: 1, helpText: '复杂 Groovy 逻辑原样保留，不做结构化转换' } },
    ], {
      kind: 'opaque',
      dsl: { dialect: 'declarative', invocation: 'special-form', functionName: 'script' },
      parser: { strategy: 'OPAQUE', roundTrip: 'semantic' },
      generator: { strategy: 'OPAQUE_PASSTHROUGH' },
      ui: { group: '流程控制', sortOrder: 99, badge: '脚本' },
    }),
  },
];

export const componentMap = new Map(builtinComponents.map((c) => [c.dsl.functionName, c]));

export function getComponentByFunctionName(functionName: string): ComponentDefinition | undefined {
  return componentMap.get(functionName);
}

export const whenConditions = [
  { value: 'branch', label: '分支', args: 'positional:string' },
  { value: 'environment', label: '环境变量', args: 'named:name,value' },
  { value: 'equals', label: '相等判断', args: 'named:expected,actual' },
  { value: 'expression', label: 'Groovy 表达式', args: 'code' },
  { value: 'tag', label: 'Tag', args: 'named:pattern,comparator' },
  { value: 'buildingTag', label: '是 Tag 构建', args: 'none' },
  { value: 'changeRequest', label: '变更请求', args: 'none' },
  { value: 'changeset', label: '变更集', args: 'named:pattern' },
  { value: 'allOf', label: '且 (allOf)', args: 'children' },
  { value: 'anyOf', label: '或 (anyOf)', args: 'children' },
  { value: 'not', label: '非 (not)', args: 'children' },
] as const;

export const postConditions = [
  'always', 'changed', 'fixed', 'regression', 'aborted', 'failure',
  'success', 'unstable', 'unsuccessful', 'cleanup', 'notBuilt',
] as const;
