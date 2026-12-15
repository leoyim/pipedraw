// 全局状态：IR 文档为唯一事实源，代码面板由 IR 生成，导入解析后替换 IR
import { reactive } from 'vue';
import type {
  IRDocument, IRStage, IRStepNode, IRValue, IRArguments, IRCondition, IRWhenDirective,
  IRAgent, IREnvironmentEntry, IRPostAction, IRConditionType, IRPostCondition,
} from './ir/types';
import { newId } from './ir/types';
import { api, type ComponentDefinition } from './api';
import { EDITOR_THEMES, DEFAULT_EDITOR_THEME } from './editorThemes';
import { t, tf } from './i18n';

export interface Toast { kind: 'ok' | 'err' | 'info'; text: string; at: number }

let idSeq = 0;
const nid = (p: string) => `${p}-w${++idSeq}-${Date.now().toString(36)}`;

function emptyValue(kind: string, def?: unknown): IRValue {
  switch (kind) {
    case 'boolean': return { kind: 'boolean', value: (def as boolean) ?? false };
    case 'integer': case 'number': return { kind: 'number', value: Number(def ?? 0) };
    case 'expression': return { kind: 'groovy-expression', code: String(def ?? '') };
    case 'variable': return { kind: 'variable', expression: String(def ?? '') };
    case 'credentials-ref': return { kind: 'credentials-ref', credentialsId: String(def ?? '') };
    case 'list': return { kind: 'list', items: [] };
    case 'map': return { kind: 'map', entries: [] };
    default: return { kind: 'string', value: String(def ?? ''), quote: 'single', interpolated: false };
  }
}

export function defaultValueFor(valueType: string, def?: unknown): IRValue {
  return emptyValue(valueType, def);
}

export function emptyDoc(): IRDocument {
  return {
    schemaVersion: '1.0.0',
    document: { id: nid('doc'), name: t('未命名流水线') },
    pipeline: {
      id: nid('p'), kind: 'pipeline',
      agent: { id: nid('agent'), mode: 'any' },
      stages: [emptyStage(t('构建'))],
    },
    source: { kind: 'created' },
  };
}

export function emptyStage(name = t('新阶段')): IRStage {
  return {
    id: nid('stage'), kind: 'stage', name,
    body: { kind: 'steps', items: [] },
    environment: [], options: [], post: [],
  };
}

export function emptyStep(functionName: string, args: IRArguments): IRStepNode {
  return { id: nid('step'), kind: 'step-call', functionName, arguments: args, recognition: 'registered' };
}

interface Store {
  components: ComponentDefinition[];
  doc: IRDocument;
  selectedId: string | null;
  code: string;
  genError: string;
  validateResult: null | { valid: boolean; local: { parseable: boolean; errors: { line?: number; message: string }[]; warnings: { line?: number; message: string }[] }; jenkins: { executed: boolean; valid: boolean | null; errors: { line?: number; message: string }[]; warnings: { line?: number; message: string }[] } };
  docId: string | null;
  docName: string;
  revision: number | null;
  dirty: boolean;
  /** 最近一次保存/加载时的 Jenkinsfile 快照，用于保存前判断内容是否有实际变化 */
  savedCode: string;
  toasts: Toast[];
  importing: boolean;
  /** 视角：canvas=图形为主（脚本为辅），script=脚本为主（图形为辅） */
  perspective: 'canvas' | 'script';
  /** 脚本面板是否显示（默认隐藏，由底部状态栏 Jenkinsfile 图标切换） */
  codeVisible: boolean;
  /** 脚本面板展开状态：false=折叠为右侧细条（固定驻留，不再自动收起） */
  codeExpanded: boolean;
  /** 组件选择器（Dify 式弹出列表）：targetStageId + 插入下标 + 弹出锚点坐标 */
  picker: { stageId: string; index: number | null; x: number; y: number } | null;
  /** 流水线设置抽屉（agent/environment/parameters/options/triggers/tools/libraries） */
  pipelineSettingsOpen: boolean;
  /** 界面主题色（localStorage 持久化） */
  theme: string;
  /** Jenkinsfile 语法高亮主题 key（localStorage 持久化） */
  editorTheme: string;
  /** 脚本实时解析写回 IR 的递增标记，用于区分 IR 变化来源（脚本 / 画布配置） */
  scriptSyncTick: number;
}

/** 主题预设（key 对应 styles.css 的 data-theme） */
export const THEMES: { key: string; name: string; color: string; ref: string }[] = [
  { key: 'default', name: '蓝色', color: '#155eef', ref: 'Blue' },
  { key: 'jenkins', name: '红色', color: '#d3382c', ref: 'Red' },
  { key: 'grafana', name: '橙色', color: '#f97316', ref: 'Orange' },
  { key: 'datadog', name: '紫色', color: '#632ca6', ref: 'Purple' },
  { key: 'terminal', name: '绿色', color: '#0e9f6e', ref: 'Green' },
];

const THEME_KEY = 'jcv-theme';

export function setTheme(key: string) {
  store.theme = key;
  if (key === 'default') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = key;
  try { localStorage.setItem(THEME_KEY, key); } catch { /* 隐私模式忽略 */ }
}

const EDITOR_THEME_KEY = 'jcv-editor-theme';

/** 切换 Jenkinsfile 语法高亮主题（localStorage 持久化） */
export function setEditorTheme(key: string) {
  store.editorTheme = key;
  try { localStorage.setItem(EDITOR_THEME_KEY, key); } catch { /* 隐私模式忽略 */ }
}

export const store = reactive<Store>({
  components: [],
  doc: emptyDoc(),
  selectedId: null,
  code: '',
  genError: '',
  validateResult: null,
  docId: null,
  docName: t('未命名流水线'),
  revision: null,
  dirty: true,
  savedCode: '',
  toasts: [],
  importing: false,
  perspective: 'canvas',
  codeVisible: false,
  codeExpanded: true,
  picker: null,
  pipelineSettingsOpen: false,
  theme: (() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved && THEMES.some((t) => t.key === saved)) {
        if (saved !== 'default') document.documentElement.dataset.theme = saved;
        return saved;
      }
    } catch { /* 忽略 */ }
    return 'default';
  })(),
  editorTheme: (() => {
    try {
      const saved = localStorage.getItem(EDITOR_THEME_KEY);
      if (saved && EDITOR_THEMES.some((t) => t.key === saved)) return saved;
    } catch { /* 忽略 */ }
    return DEFAULT_EDITOR_THEME;
  })(),
  scriptSyncTick: 0,
});

export function toast(kind: Toast['kind'], text: string) {
  store.toasts.push({ kind, text, at: Date.now() });
  setTimeout(() => { store.toasts = store.toasts.filter((t) => t.text !== text); }, 5000);
}

// ---------- 树遍历工具 ----------
export function walkStages(stages: IRStage[], fn: (s: IRStage) => void) {
  for (const s of stages) {
    fn(s);
    if (s.body.kind === 'stages') walkStages(s.body.stages, fn);
    if (s.body.kind === 'parallel') walkStages(s.body.branches, fn);
    if (s.body.kind === 'matrix') walkStages(s.body.stages, fn);
  }
}

function allStages(): IRStage[] {
  return store.doc.pipeline.stages;
}

export function findStage(id: string): IRStage | undefined {
  let found: IRStage | undefined;
  walkStages(allStages(), (s) => { if (s.id === id) found = s; });
  return found;
}

// 找到 step 所在的容器（stage.steps / block-step.body / post.steps）与下标
export function findStepLocation(stepId: string): { items: IRStepNode[]; index: number } | null {
  const visit = (items: IRStepNode[]): { items: IRStepNode[]; index: number } | null => {
    const idx = items.findIndex((s) => s.id === stepId);
    if (idx >= 0) return { items, index: idx };
    for (const s of items) {
      if (s.kind === 'block-step') {
        const r = visit(s.body);
        if (r) return r;
      }
    }
    return null;
  };
  for (const st of allStages()) {
    let r: { items: IRStepNode[]; index: number } | null = null;
    if (st.body.kind === 'steps') r = visit(st.body.items);
    if (st.body.kind === 'parallel') {
      for (const b of st.body.branches) {
        if (b.body.kind === 'steps') { r = visit(b.body.items); if (r) break; }
      }
    }
    if (st.body.kind === 'stages') {
      for (const sub of st.body.stages) {
        if (sub.body.kind === 'steps') { r = visit(sub.body.items); if (r) break; }
      }
    }
    if (st.body.kind === 'matrix') {
      for (const sub of st.body.stages) {
        if (sub.body.kind === 'steps') { r = visit(sub.body.items); if (r) break; }
      }
    }
    if (r) return r;
    for (const p of st.post ?? []) { const pr = visit(p.steps.items); if (pr) return pr; }
  }
  return null;
}

// ---------- 文档操作 ----------
export function markDirty() { store.dirty = true; }

export function addStep(def: ComponentDefinition, targetStageId?: string, insertIndex?: number) {
  const stage = targetStageId ? findStage(targetStageId) : (store.selectedId ? findStage(store.selectedId) : allStages()[0]);
  if (!stage) { toast('err', t('请先创建一个阶段')); return; }
  if (stage.body.kind !== 'steps') {
    const kind = stage.body.kind === 'parallel' ? t('并行') : stage.body.kind === 'matrix' ? t('矩阵') : t('子阶段');
    toast('err', tf('阶段「{name}」的主体是 {kind}，请选择顺序步骤阶段的节点添加步骤', { name: stage.name, kind }));
    return;
  }
  let step: IRStepNode;
  if (def.kind === 'opaque' && def.dsl.functionName === 'script') {
    // script 组件必须生成 script-block，不能当成普通 step-call 输出 `script code: ...`
    const codeParam = def.parameters.find((p) => p.name === 'code' || p.valueType === 'expression');
    const code = typeof codeParam?.defaultValue === 'string' ? codeParam.defaultValue : '';
    step = { id: nid('step'), kind: 'script-block', code };
  } else {
    const args: IRArguments = { positional: [], named: [] };
    for (const p of def.parameters) {
      const v = emptyValue(p.valueType, p.defaultValue);
      if (p.name) (args.named ??= []).push({ name: p.name, value: v });
      else (args.positional ??= []).push(v);
    }
    // 必填参数值预填默认值，未给出的置为空串便于用户填写
    step = emptyStep(def.dsl.functionName, args);
  }
  if (insertIndex !== undefined) stage.body.items.splice(insertIndex, 0, step);
  else stage.body.items.push(step);
  store.selectedId = step.id;
  markDirty();
}

export function addStepRaw(functionName: string, args: IRArguments, targetStageId?: string) {
  const stage = targetStageId ? findStage(targetStageId) : allStages()[0];
  if (!stage) return;
  if (stage.body.kind !== 'steps') return;
  const step = emptyStep(functionName, args);
  stage.body.items.push(step);
  store.selectedId = step.id;
  markDirty();
}

export function addStage() {
  allStages().push(emptyStage(tf('阶段 {n}', { n: allStages().length + 1 })));
  markDirty();
}

export function addParallelBranch(stageId: string) {
  const s = findStage(stageId);
  if (!s) return;
  if (s.body.kind !== 'parallel') {
    s.body = { kind: 'parallel', branches: [emptyStage(t('分支 1')), emptyStage(t('分支 2'))] };
  } else {
    s.body.branches.push(emptyStage(tf('分支 {n}', { n: s.body.branches.length + 1 })));
  }
  markDirty();
}

export function addSubStages(stageId: string) {
  const s = findStage(stageId);
  if (!s) return;
  s.body = { kind: 'stages', stages: [emptyStage(t('子阶段 1')), emptyStage(t('子阶段 2'))] };
  markDirty();
}

export function deleteStage(stageId: string) {
  const remove = (arr: IRStage[]) => {
    const i = arr.findIndex((s) => s.id === stageId);
    if (i >= 0) { arr.splice(i, 1); return true; }
    for (const s of arr) {
      if (s.body.kind === 'stages' && remove(s.body.stages)) return true;
      if (s.body.kind === 'parallel' && remove(s.body.branches)) return true;
      if (s.body.kind === 'matrix' && remove(s.body.stages)) return true;
    }
    return false;
  };
  remove(allStages());
  if (allStages().length === 0) allStages().push(emptyStage(t('构建')));
  if (store.selectedId === stageId) store.selectedId = null;
  markDirty();
}

export function deleteStep(stepId: string) {
  const loc = findStepLocation(stepId);
  if (loc) {
    loc.items.splice(loc.index, 1);
    if (store.selectedId === stepId) store.selectedId = null;
    markDirty();
  }
}

export function moveStep(stepId: string, dir: -1 | 1) {
  const loc = findStepLocation(stepId);
  if (!loc) return;
  const ni = loc.index + dir;
  if (ni < 0 || ni >= loc.items.length) return;
  const [it] = loc.items.splice(loc.index, 1);
  loc.items.splice(ni, 0, it);
  markDirty();
}

// ---------- Stage 拖拽排序 ----------
/** 进行中的 stage 拖拽（非响应式，仅供拖拽事件链共享） */
export const dragState = { stageId: '' };

/** 深度查找 stage 所在的数组与下标（顶层 / parallel 分支 / 嵌套子阶段 / matrix 子阶段） */
export function findStageSlot(id: string): { list: IRStage[]; index: number } | null {
  const walk = (list: IRStage[]): { list: IRStage[]; index: number } | null => {
    const i = list.findIndex((s) => s.id === id);
    if (i >= 0) return { list, index: i };
    for (const s of list) {
      if (s.body.kind === 'parallel') { const r = walk(s.body.branches); if (r) return r; }
      else if (s.body.kind === 'stages') { const r = walk(s.body.stages); if (r) return r; }
      else if (s.body.kind === 'matrix') { const r = walk(s.body.stages); if (r) return r; }
    }
    return null;
  };
  return walk(allStages());
}

/**
 * 同层重排：把 dragId 的 stage 移动到 targetId 之前。
 * 仅当两者位于同一个容器数组（同一嵌套层级）时生效，跨层拖拽直接拒绝。
 */
export function reorderStage(dragId: string, targetId: string): boolean {
  if (dragId === targetId) return false;
  const src = findStageSlot(dragId);
  const dst = findStageSlot(targetId);
  if (!src || !dst || src.list !== dst.list) return false;
  const [it] = src.list.splice(src.index, 1);
  const ti = dst.list.findIndex((s) => s.id === targetId);
  dst.list.splice(ti < 0 ? dst.list.length : ti, 0, it);
  markDirty();
  return true;
}

export function select(id: string | null) {
  store.selectedId = id;
  // 流水线设置抽屉不在此关闭：选中节点 / 选择器打开时它自动隐藏，取消选中后自动恢复
  // 脚本面板固定驻留：取消选中不再自动收起，收起仅由面板头部折叠按钮控制
}

// ---------- 流水线设置抽屉（pipeline 级指令） ----------
export function openPipelineSettings() {
  select(null);
  store.pipelineSettingsOpen = true;
}

export function closePipelineSettings() {
  store.pipelineSettingsOpen = false;
}

// ---------- 组件选择器（替代左侧拖拽库） ----------
export function openPicker(stageId: string, index: number | null, e?: MouseEvent) {
  const stage = findStage(stageId);
  if (!stage) return;
  if (stage.body.kind !== 'steps') { toast('err', t('并行/嵌套/矩阵主体不能直接添加步骤，请选择其中的步骤阶段')); return; }
  store.picker = {
    stageId,
    index,
    x: e?.clientX ?? window.innerWidth / 2 - 170,
    y: e?.clientY ?? window.innerHeight / 2 - 220,
  };
}

export function closePicker() { store.picker = null; }

export function pickComponent(def: ComponentDefinition) {
  if (!store.picker) return;
  addStep(def, store.picker.stageId, store.picker.index ?? undefined);
  closePicker();
}

// ---------- 状态栏：视角与脚本面板控制 ----------
export function togglePerspective() {
  if (store.perspective === 'canvas') {
    store.perspective = 'script';
    store.codeVisible = true;
    store.codeExpanded = true;
    // 脚本编辑模式：关闭图形编辑浮层，画布转为只读实时预览
    store.selectedId = null;
    store.picker = null;
  } else {
    store.perspective = 'canvas';
  }
}

export function toggleCodeVisible() {
  // 底部状态栏 Jenkinsfile 图标：打开/关闭脚本面板（打开后图标保持显示，可再次点击关闭）
  // 脚本为主时关闭 = 回到图形为主且隐藏脚本，避免出现只剩辅助画布的空布局
  if (store.perspective === 'script' && store.codeVisible) {
    store.perspective = 'canvas';
    store.codeVisible = false;
    return;
  }
  store.codeVisible = !store.codeVisible;
  if (store.codeVisible) store.codeExpanded = true;
}

export function toggleCodeExpand() {
  store.codeExpanded = !store.codeExpanded;
}

// ---------- when / post / environment / agent ----------
export function setWhen(stageId: string, condition: IRCondition | null, modifiers?: { beforeAgent?: boolean; beforeInput?: boolean; beforeOptions?: boolean }) {
  const s = findStage(stageId);
  if (!s) return;
  if (!condition) { delete s.when; }
  else {
    const w: IRWhenDirective = { id: s.when?.id ?? nid('when'), condition, ...modifiers };
    if (modifiers?.beforeAgent) w.beforeAgent = true;
    if (modifiers?.beforeInput) w.beforeInput = true;
    if (modifiers?.beforeOptions) w.beforeOptions = true;
    s.when = w;
  }
  markDirty();
}

export function makeCondition(type: IRConditionType): IRCondition {
  const c: IRCondition = { id: nid('cond'), conditionType: type, arguments: { positional: [], named: [] } };
  if (type === 'allOf' || type === 'anyOf') { c.children = [makeCondition('branch'), makeCondition('branch')]; }
  return c;
}

export function addPost(stageId: string, condition: IRPostCondition = 'always') {
  const s = findStage(stageId);
  if (!s) return;
  (s.post ??= []).push({ id: nid('post'), condition, steps: { kind: 'steps', items: [emptyStep('echo', { positional: [{ kind: 'string', value: 'post action', quote: 'single' }] })] } });
  markDirty();
}

export function deletePost(stageId: string, postId: string) {
  const s = findStage(stageId);
  if (!s) return;
  s.post = (s.post ?? []).filter((p) => p.id !== postId);
  markDirty();
}

export function addEnvEntry(stageId: string | 'pipeline') {
  const entry: IREnvironmentEntry = { id: nid('env'), name: 'VAR_NAME', value: { kind: 'string', value: 'value', quote: 'single' } };
  if (stageId === 'pipeline') { (store.doc.pipeline.environment ??= []).push(entry); }
  else {
    const s = findStage(stageId);
    (s!.environment ??= []).push(entry);
  }
  markDirty();
}

export function deleteEnvEntry(stageId: string | 'pipeline', entryId: string) {
  const holder = stageId === 'pipeline' ? store.doc.pipeline : findStage(stageId);
  if (holder?.environment) holder.environment = holder.environment.filter((e) => e.id !== entryId);
  markDirty();
}

export function setAgent(mode: IRAgent['mode']) {
  store.doc.pipeline.agent = { id: store.doc.pipeline.agent.id ?? nid('agent'), mode };
  markDirty();
}

// ---------- IR ↔ 代码 ----------
export async function regenerate() {
  try {
    const r = await api.generate(store.doc);
    store.code = r.jenkinsfile;
    store.genError = '';
  } catch (e) {
    store.genError = (e as Error).message;
  }
}

function parseErrorDetail(first: { message?: string; line?: number } | undefined): string {
  const msg = first?.message ?? t('未知错误');
  const line = first?.line ? tf('（第 {line} 行）', { line: first.line }) : '';
  return `${msg}${line}`;
}

export async function importJenkinsfile(jenkinsfile: string) {
  store.importing = true;
  try {
    const r = await api.parse(jenkinsfile);
    if (!r.ir) {
      const first = r.diagnostics.find((d) => d.severity === 'error');
      toast('err', tf('解析失败：{msg}', { msg: parseErrorDetail(first) }));
      return false;
    }
    store.doc = r.ir as IRDocument;
    store.docName = store.doc.document.name || t('导入的流水线');
    store.selectedId = null;
    store.dirty = true;
    await regenerate();
    const opaque = r.hasOpaque || JSON.stringify(store.doc).includes('opaque-code');
    toast(opaque ? 'info' : 'ok', t(opaque ? '导入成功：包含不可视化编辑的原样保留片段' : '导入成功：已渲染为可视化画布'));
    return true;
  } catch (e) {
    toast('err', tf('解析失败：{msg}', { msg: (e as Error).message }));
    return false;
  } finally {
    store.importing = false;
  }
}

let scriptSyncSeq = 0;

/** 使进行中的脚本实时解析结果失效（配置修改优先时调用） */
export function invalidateScriptSync() { scriptSyncSeq += 1; }

/**
 * 脚本编辑模式：把编辑器里的 Jenkinsfile 实时解析回 IR（只更新数据源，不反向生成脚本）。
 * 解析失败时保留上一份有效 IR，并返回错误信息供界面提示。
 */
export async function syncDocFromScript(jenkinsfile: string): Promise<{ ok: boolean; stale?: boolean; error?: string }> {
  const seq = ++scriptSyncSeq;
  try {
    const r = await api.parse(jenkinsfile);
    if (seq !== scriptSyncSeq) return { ok: true, stale: true }; // 有更新的编辑请求，丢弃过期结果
    if (!r.ir) {
      const first = r.diagnostics.find((d) => d.severity === 'error') ?? r.diagnostics[0];
      return { ok: false, error: parseErrorDetail(first ?? { message: t('解析失败') }) };
    }
    const parsed = r.ir as IRDocument;
    // 保留当前文档标识与名称（Jenkinsfile 本身不携带文档名）
    parsed.document = { ...parsed.document, id: store.doc.document.id, name: store.doc.document.name };
    store.scriptSyncTick += 1; // 标记本次 IR 变化来自脚本解析
    store.doc = parsed;
    store.selectedId = null;
    store.dirty = true;
    return { ok: true };
  } catch (e) {
    if (seq !== scriptSyncSeq) return { ok: true, stale: true };
    return { ok: false, error: (e as Error).message };
  }
}

export async function validateCode() {
  try {
    store.validateResult = await api.validate(store.code);
    if (!store.validateResult.valid) { store.codeVisible = true; store.codeExpanded = true; }
    toast(store.validateResult.valid ? 'ok' : 'err', store.validateResult.valid
      ? t(store.validateResult.jenkins.executed ? '校验通过（含 Jenkins 官方 Linter）' : '本地校验通过（Jenkins Linter 不可达，仅本地解析）')
      : t('校验未通过，请查看详情'));
  } catch (e) {
    toast('err', tf('校验失败：{msg}', { msg: (e as Error).message }));
  }
}

export async function saveDocument(comment?: string) {
  try {
    await regenerate(); // 确保与最新画布状态一致后再比较
    if (store.docId) {
      // 前端预检：与最近保存的 Jenkinsfile 快照逐字比较，无实际差异则不请求、不加版本
      if (store.code === store.savedCode) {
        store.dirty = false;
        toast('info', tf('内容无变化，未创建新版本（仍为版本 {v}）', { v: store.revision ?? '?' }));
        return;
      }
      const r = await api.updateDocument(store.docId, { name: store.docName, ir: store.doc, comment });
      store.revision = r.revision;
      store.savedCode = r.jenkinsfile ?? store.code;
      store.dirty = false;
      // 后端兜底校验（并发场景下他人已保存过相同内容等）：无差异也不算新版本
      if (r.changed === false) toast('info', tf('内容无变化，未创建新版本（仍为版本 {v}）', { v: r.revision }));
      else toast('ok', tf('已保存（版本 {v}）', { v: r.revision }));
    } else {
      const r = await api.createDocument(store.docName, store.doc);
      store.docId = r.id;
      store.revision = r.revision;
      store.savedCode = r.jenkinsfile ?? store.code;
      store.dirty = false;
      toast('ok', tf('已保存「{name}」（版本 {v}）', { name: r.name, v: r.revision }));
    }
  } catch (e) {
    toast('err', tf('保存失败：{msg}', { msg: (e as Error).message }));
  }
}

/** 直接导出当前 Jenkinsfile 为 .groovy 文件：名称-版本-时间（秒级） */
export async function exportJenkinsfile() {
  // 图形模式先按画布重新生成；脚本编辑模式直接导出编辑器中的当前脚本
  if (store.perspective !== 'script') {
    await regenerate();
    if (store.genError) {
      toast('err', tf('生成 Jenkinsfile 失败：{msg}', { msg: store.genError }));
      return;
    }
  }
  const name = (store.docName || 'Jenkinsfile').replace(/[\\/:*?"<>|]/g, '_').trim() || 'Jenkinsfile';
  const version = store.revision == null ? 'draft' : `v${store.revision}`;
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const filename = `${name}-${version}-${time}.groovy`;
  const blob = new Blob([store.code], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('ok', tf('已导出 {filename}', { filename }));
}

export async function loadDocument(id: string) {
  try {
    const r = await api.getDocument(id);
    store.doc = r.ir as IRDocument;
    store.docName = r.name;
    store.docId = r.id;
    store.revision = r.revision;
    store.savedCode = r.jenkinsfile ?? '';
    store.selectedId = null;
    store.dirty = false;
    await regenerate();
    toast('ok', tf('已加载「{name}」', { name: r.name }));
  } catch (e) {
    toast('err', tf('加载失败：{msg}', { msg: (e as Error).message }));
  }
}

export function newDocument() {
  store.doc = emptyDoc();
  store.docName = t('未命名流水线');
  store.docId = null;
  store.revision = null;
  store.savedCode = '';
  store.selectedId = null;
  store.validateResult = null;
  store.dirty = true;
  regenerate();
}

export async function initStore() {
  store.components = (await api.components()).components;
  await regenerate();
}
