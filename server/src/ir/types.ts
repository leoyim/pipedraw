// Pipeline IR 类型定义 —— 严格对齐 jenkins-ci-visual-spec 1.0.0 pipeline-ir.schema.json
export type IRId = string;

export type IRQuote = 'single' | 'double' | 'triple-single' | 'triple-double' | 'auto';

export type IRValue =
  | { kind: 'string'; value: string; quote?: IRQuote; interpolated?: boolean }
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'variable'; expression: string; namespace?: 'env' | 'params' | 'currentBuild' | 'binding' | 'unknown' }
  | { kind: 'groovy-expression'; code: string; expectedType?: string }
  | { kind: 'list'; items: IRValue[] }
  | { kind: 'map'; entries: { key: string; value: IRValue }[] }
  | { kind: 'credentials-ref'; credentialsId: string; credentialsType?: string }
  | { kind: 'null' };

export interface IRNamedArg { name: string; value: IRValue }

export interface IRArguments {
  positional?: IRValue[];
  named?: IRNamedArg[];
}

export interface IRCall {
  functionName: string;
  arguments: IRArguments;
}

export interface IRSourceSpan {
  startLine?: number; startColumn?: number; endLine?: number; endColumn?: number;
  startOffset?: number; endOffset?: number;
}

export interface IRSourceRef {
  fileName?: string;
  sourceHash?: string;
  fragmentHash?: string;
  span?: IRSourceSpan;
  locationPrecision?: 'exact' | 'line-column' | 'approximate';
  synthetic?: boolean;
}

export interface IRNodeMeta {
  displayName?: string;
  description?: string;
  tags?: string[];
  readOnly?: boolean;
}

export type IRRecognition =
  | 'registered' | 'jenkins-discovered' | 'unknown'
  | 'plugin-unavailable' | 'shared-library-unresolved';

export type IRAgentMode =
  | 'any' | 'none' | 'label' | 'node' | 'docker' | 'dockerfile' | 'kubernetes' | 'custom';

export interface IRAgent {
  id: IRId;
  mode: IRAgentMode;
  arguments?: IRArguments;
  options?: IRCall[];
  rawDsl?: string;
  source?: IRSourceRef;
}

export interface IREnvironmentEntry {
  id: IRId;
  name: string;
  value: IRValue;
  source?: IRSourceRef;
}

export interface IRParameterDefinition {
  id: IRId;
  parameterType: string;
  name: string;
  arguments: IRArguments;
  description?: string;
  source?: IRSourceRef;
}

export interface IRToolDefinition {
  id: IRId;
  toolType: string;
  version: IRValue;
  source?: IRSourceRef;
}

export interface IRCallDirective {
  id: IRId;
  call: IRCall;
  source?: IRSourceRef;
}

export type IRConditionType =
  | 'allOf' | 'anyOf' | 'not' | 'branch' | 'buildingTag' | 'changeRequest' | 'changelog'
  | 'changeset' | 'environment' | 'equals' | 'expression' | 'tag' | 'triggeredBy' | 'custom';

export interface IRCondition {
  id: IRId;
  conditionType: IRConditionType;
  arguments?: IRArguments;
  children?: IRCondition[];
  expressionCode?: string;
  source?: IRSourceRef;
}

export type IRPostCondition =
  | 'always' | 'changed' | 'fixed' | 'regression' | 'aborted' | 'failure'
  | 'success' | 'unstable' | 'unsuccessful' | 'cleanup' | 'notBuilt';

export interface IRPostAction {
  id: IRId;
  condition: IRPostCondition;
  steps: IRStepsBody;
  source?: IRSourceRef;
}

export interface IRWhenDirective {
  id: IRId;
  beforeAgent?: boolean;
  beforeInput?: boolean;
  beforeOptions?: boolean;
  condition: IRCondition;
  source?: IRSourceRef;
}

export interface IRStepsBody {
  kind: 'steps';
  items: IRStepNode[];
  source?: IRSourceRef;
}

export interface IRMatrixAxis { id: IRId; name: string; values: string[] }
export interface IRMatrixExclude { axes?: { name: string; values: string[] }[] }

export interface IRMatrixBody {
  kind: 'matrix';
  axes: IRMatrixAxis[];
  excludes?: IRMatrixExclude[];
  stages: IRStage[];
  source?: IRSourceRef;
}

export type IRStageBody =
  | IRStepsBody
  | { kind: 'stages'; stages: IRStage[]; source?: IRSourceRef }
  | { kind: 'parallel'; failFast?: boolean; branches: IRStage[]; source?: IRSourceRef }
  | IRMatrixBody;

export interface IRStage {
  id: IRId;
  kind: 'stage';
  name: string;
  agent?: IRAgent;
  when?: IRWhenDirective;
  environment?: IREnvironmentEntry[];
  options?: IRCallDirective[];
  input?: IRCallDirective;
  tools?: IRToolDefinition[];
  post?: IRPostAction[];
  body: IRStageBody;
  source?: IRSourceRef;
  meta?: IRNodeMeta;
}

export interface IRBaseStep {
  id: IRId;
  source?: IRSourceRef;
  meta?: IRNodeMeta;
  recognition?: IRRecognition;
  componentId?: string;
  rawCode?: string;
}

export interface IRStepCall extends IRBaseStep {
  kind: 'step-call';
  functionName: string;
  arguments: IRArguments;
}

export interface IRBlockStep extends IRBaseStep {
  kind: 'block-step';
  functionName: string;
  arguments: IRArguments;
  body: IRStepNode[];
}

export interface IRScriptBlock extends IRBaseStep {
  kind: 'script-block';
  code: string;
}

export interface IROpaqueCode extends IRBaseStep {
  kind: 'opaque-code';
  language: 'groovy' | 'jenkins-dsl';
  rawCode: string;
  reason?: string;
  preservation: { safeToMove: boolean; safeToDelete: boolean; safeToEdit?: boolean };
}

export type IRStepNode = IRStepCall | IRBlockStep | IRScriptBlock | IROpaqueCode;

export interface IRLibraryEntry {
  id: IRId;
  name: string;
  version?: string;
  retriever?: IRValue;
}

export interface IRPipelineRoot {
  id: IRId;
  kind: 'pipeline';
  agent: IRAgent;
  environment?: IREnvironmentEntry[];
  options?: IRCallDirective[];
  parameters?: IRParameterDefinition[];
  triggers?: IRCallDirective[];
  tools?: IRToolDefinition[];
  libraries?: IRLibraryEntry[];
  stages: IRStage[];
  post?: IRPostAction[];
  source?: IRSourceRef;
  meta?: IRNodeMeta;
}

export type IRPipeline = IRPipelineRoot;

export interface IRDocumentInfo {
  id: IRId;
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  labels?: string[];
}

export interface IRDocumentSource {
  kind?: 'created' | 'imported' | 'generated' | 'git';
  fileName?: string;
  sha256?: string;
  jenkinsCoreVersion?: string;
  pipelineModelDefinitionVersion?: string;
  importedAt?: string;
}

export interface IRUiState {
  canvasDirection?: 'vertical' | 'horizontal';
  collapsedNodeIds?: IRId[];
  positions?: Record<string, { x: number; y: number }>;
}

export interface IRDocument {
  schemaVersion: '1.0.0';
  document: IRDocumentInfo;
  pipeline: IRPipelineRoot;
  source?: IRDocumentSource;
  ui?: IRUiState;
  extensions?: Record<string, unknown>;
}

export interface IRDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  line?: number;
  column?: number;
  nodeId?: string;
}

export type IRClassification = 'declarative' | 'scripted' | 'mixed' | 'unknown';
export type IRParseStatus = 'success' | 'partial' | 'invalid' | 'unsupported';

export interface IRParseResult {
  classification: IRClassification;
  parseStatus: IRParseStatus;
  ir: IRDocument | null;
  diagnostics: IRDiagnostic[];
  hasOpaque: boolean;
}

let idCounter = 0;
export function newId(prefix = 'node'): string {
  idCounter += 1;
  const t = Date.now().toString(36);
  return `${prefix}-${t}-${idCounter.toString(36)}`;
}
export function resetIdCounter(n = 0): void { idCounter = n; }
