<script setup lang="ts">
// 流水线级设置抽屉：agent / environment / parameters / options / triggers / tools / libraries
// 直接编辑 store.doc.pipeline（IR 为唯一事实源，deep watch 自动再生成代码）
import { computed } from 'vue';
import UiIcon from './UiIcon.vue';
import {
  store, markDirty, addEnvEntry, deleteEnvEntry, closePipelineSettings,
} from '../store';
import { newId } from '../ir/types';
import { t } from '../i18n';
import type {
  IRAgent, IREnvironmentEntry, IRParameterDefinition, IRCallDirective,
  IRToolDefinition, IRLibraryEntry, IRValue, IRArguments,
} from '../ir/types';

// computed 保证切换/导入文档后始终指向当前 pipeline
const P = computed(() => store.doc.pipeline);

// ---------- IRArguments 通用读写 ----------
function namedOf(args: IRArguments) { return (args.named ??= []); }
function getArg(args: IRArguments | undefined, name: string): string {
  const v = args?.named?.find((n) => n.name === name)?.value;
  if (!v) return '';
  if (v.kind === 'string') return v.value;
  if (v.kind === 'number') return String(v.value);
  if (v.kind === 'boolean') return String(v.value);
  if (v.kind === 'groovy-expression') return v.code;
  return '';
}
function setArgStr(args: IRArguments, name: string, raw: string) {
  const named = namedOf(args);
  const item = named.find((n) => n.name === name);
  const v: IRValue = { kind: 'string', value: raw, quote: 'single', interpolated: false };
  if (item) item.value = v;
  else named.push({ name, value: v });
  markDirty();
}
function removeArg(args: IRArguments, name: string) {
  if (!args.named) return;
  args.named = args.named.filter((n) => n.name !== name);
  markDirty();
}

// ---------- agent ----------
const agent = computed(() => P.value.agent);
const AGENT_MODES: { value: IRAgent['mode']; label: string }[] = [
  { value: 'any', label: 'any（任意节点）' },
  { value: 'none', label: 'none（无节点，仅指令）' },
  { value: 'label', label: 'label（按标签）' },
  { value: 'node', label: 'node（指定节点）' },
  { value: 'docker', label: 'docker（容器执行）' },
  { value: 'dockerfile', label: 'dockerfile（构建镜像执行）' },
  { value: 'kubernetes', label: 'kubernetes（Pod 模板）' },
];
function onAgentMode(e: Event) {
  const mode = (e.target as HTMLSelectElement).value as IRAgent['mode'];
  P.value.agent = { id: P.value.agent.id ?? newId('agent'), mode, arguments: { positional: [], named: [] } };
  markDirty();
}
function agentArgs(): IRArguments { return (P.value.agent.arguments ??= { positional: [], named: [] }); }

// ---------- parameters ----------
const PARAM_TYPES = ['string', 'text', 'booleanParam', 'choice', 'password'];
function addPipelineParameter() {
  (P.value.parameters ??= []).push({
    id: newId('param'), parameterType: 'string', name: 'PARAM',
    arguments: { positional: [], named: [
      { name: 'defaultValue', value: { kind: 'string', value: '', quote: 'single' } },
      { name: 'description', value: { kind: 'string', value: '', quote: 'single' } },
    ] },
  } satisfies IRParameterDefinition);
  markDirty();
}
/** choice 默认选中 choices[0]、password 无 defaultValue —— 两者均不允许 defaultValue（Jenkins 限定），切换类型时移除 */
function onParamType(p: IRParameterDefinition, e: Event) {
  p.parameterType = (e.target as HTMLSelectElement).value;
  if (p.parameterType === 'password' || p.parameterType === 'choice') {
    const named = p.arguments?.named;
    if (named) p.arguments!.named = named.filter((n) => n.name !== 'defaultValue');
  }
  markDirty();
}
function deletePipelineParameter(id: string) {
  P.value.parameters = (P.value.parameters ?? []).filter((p) => p.id !== id);
  markDirty();
}
function paramArgs(p: IRParameterDefinition): IRArguments { return (p.arguments ??= { positional: [], named: [] }); }
function setParamDefault(p: IRParameterDefinition, raw: string) {
  const v: IRValue = p.parameterType === 'booleanParam'
    ? { kind: 'boolean', value: raw === 'true' }
    : { kind: 'string', value: raw, quote: 'single', interpolated: false };
  const named = namedOf(paramArgs(p));
  const item = named.find((n) => n.name === 'defaultValue');
  if (item) item.value = v; else named.push({ name: 'defaultValue', value: v });
  markDirty();
}
function paramDefault(p: IRParameterDefinition): string {
  const v = p.arguments?.named?.find((n) => n.name === 'defaultValue')?.value;
  if (!v) return '';
  return v.kind === 'boolean' ? String(v.value) : v.kind === 'string' ? v.value : '';
}
function setParamChoices(p: IRParameterDefinition, raw: string) {
  const items = raw.split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => ({ kind: 'string' as const, value: s, quote: 'single' as const }));
  const named = namedOf(paramArgs(p));
  const item = named.find((n) => n.name === 'choices');
  const v: IRValue = { kind: 'list', items };
  if (item) item.value = v; else named.push({ name: 'choices', value: v });
  markDirty();
}
function paramChoices(p: IRParameterDefinition): string {
  const v = p.arguments?.named?.find((n) => n.name === 'choices')?.value;
  return v && v.kind === 'list' ? v.items.map((i) => (i.kind === 'string' ? i.value : '')).join(', ') : '';
}

// ---------- options ----------
const BOOL_OPTIONS = [
  { fn: 'disableConcurrentBuilds', label: 'disableConcurrentBuilds（禁止并行构建）' },
  { fn: 'timestamps', label: 'timestamps（日志时间戳）' },
  { fn: 'skipDefaultCheckout', label: 'skipDefaultCheckout（跳过默认 checkout）' },
];
function findOption(fn: string): IRCallDirective | undefined {
  return P.value.options?.find((d) => d.call.functionName === fn);
}
function toggleBoolOption(fn: string, on: boolean) {
  if (on) {
    (P.value.options ??= []).push({ id: newId('opt'), call: { functionName: fn, arguments: { positional: [], named: [] } } });
  } else {
    P.value.options = (P.value.options ?? []).filter((d) => d.call.functionName !== fn);
  }
  markDirty();
}
function setOptionNumber(fn: string, argName: string, raw: string, extra?: { name: string; value: IRValue }) {
  const d = findOption(fn);
  if (!d) return;
  const named = namedOf(d.call.arguments);
  const item = named.find((n) => n.name === argName);
  const v: IRValue = { kind: 'number', value: Number(raw) || 0 };
  if (item) item.value = v; else named.push({ name: argName, value: v });
  if (extra) {
    const ex = named.find((n) => n.name === extra.name);
    if (ex) ex.value = extra.value; else named.push({ name: extra.name, value: extra.value });
  }
  markDirty();
}
function optionNum(fn: string, argName: string): number {
  const v = findOption(fn)?.call.arguments.named?.find((n) => n.name === argName)?.value;
  return v && v.kind === 'number' ? v.value : 0;
}
function optionStr(fn: string, argName: string): string {
  return getArg(findOption(fn)?.call.arguments, argName);
}
function onTimeoutUnit(e: Event) {
  const unit = (e.target as HTMLSelectElement).value;
  setOptionNumber('timeout', 'time', String(optionNum('timeout', 'time') || 30), { name: 'unit', value: { kind: 'string', value: unit, quote: 'single' } });
}
function addTimeout() {
  (P.value.options ??= []).push({ id: newId('opt'), call: { functionName: 'timeout', arguments: { positional: [], named: [
    { name: 'time', value: { kind: 'number', value: 30 } },
    { name: 'unit', value: { kind: 'string', value: 'MINUTES', quote: 'single' } },
  ] } } });
  markDirty();
}
function addQuietPeriod() {
  (P.value.options ??= []).push({ id: newId('opt'), call: { functionName: 'quietPeriod', arguments: { positional: [], named: [
    { name: 'time', value: { kind: 'number', value: 5 } },
  ] } } });
  markDirty();
}
function removeOption(fn: string) {
  P.value.options = (P.value.options ?? []).filter((d) => d.call.functionName !== fn);
  markDirty();
}

// ---------- triggers ----------
function addTrigger(type: string) {
  (P.value.triggers ??= []).push({ id: newId('trg'), call: { functionName: type, arguments: { positional: [
    { kind: 'string', value: type === 'cron' ? 'H/5 * * * *' : '* * * * *', quote: 'single' },
  ], named: [] } } });
  markDirty();
}
function deleteTrigger(id: string) {
  P.value.triggers = (P.value.triggers ?? []).filter((d) => d.id !== id);
  markDirty();
}
function triggerSpec(d: IRCallDirective): string {
  const v = d.call.arguments.positional?.[0];
  return v && v.kind === 'string' ? v.value : '';
}
function setTriggerSpec(d: IRCallDirective, raw: string) {
  ((d.call.arguments.positional ??= []))[0] = { kind: 'string', value: raw, quote: 'single', interpolated: false };
  markDirty();
}

// ---------- tools ----------
const TOOL_TYPES = ['maven', 'jdk', 'gradle', 'ant', 'nodejs'];
function addTool() {
  (P.value.tools ??= []).push({ id: newId('tool'), toolType: 'maven', version: { kind: 'string', value: '3.9', quote: 'single' } } satisfies IRToolDefinition);
  markDirty();
}
function deleteTool(id: string) {
  P.value.tools = (P.value.tools ?? []).filter((t) => t.id !== id);
  markDirty();
}
function toolVersionStr(t: IRToolDefinition): string {
  const v = t.version;
  return v && v.kind === 'string' ? v.value : '';
}
function setToolVersion(t: IRToolDefinition, raw: string) {
  t.version = { kind: 'string', value: raw, quote: 'single', interpolated: false };
  markDirty();
}

// ---------- libraries ----------
function addLibrary() {
  (P.value.libraries ??= []).push({ id: newId('lib'), name: 'my-shared-library' } satisfies IRLibraryEntry);
  markDirty();
}
function deleteLibrary(id: string) {
  P.value.libraries = (P.value.libraries ?? []).filter((l) => l.id !== id);
  markDirty();
}

// ---------- environment ----------
function envValStr(e: IREnvironmentEntry): string {
  const v = e.value;
  if (v.kind === 'string') return v.value;
  if (v.kind === 'groovy-expression') return v.code;
  if (v.kind === 'variable') return v.expression;
  return '';
}
function setEnvVal(e: IREnvironmentEntry, raw: string) {
  e.value = raw.includes('${')
    ? { kind: 'groovy-expression', code: raw }
    : { kind: 'string', value: raw, quote: 'single', interpolated: false };
  markDirty();
}
</script>

<template>
  <div class="prop-panel">
    <!-- 共享库（置于执行节点前） -->
    <div class="section first">
      <div class="section-title">
        {{ t('共享库 libraries') }}
        <button class="btn small" @click="addLibrary">{{ t('+ 添加') }}</button>
      </div>
      <div v-for="l in P.libraries ?? []" :key="l.id" class="env-row">
        <input type="text" style="width:150px" :placeholder="t('库名')" :value="l.name"
               @change="l.name = ($event.target as HTMLInputElement).value.trim(); markDirty()" />
        <input type="text" :placeholder="t('版本（可选，如 master）')" :value="l.version ?? ''"
               @change="l.version = ($event.target as HTMLInputElement).value.trim() || undefined; markDirty()" />
        <button class="btn small danger" @click="deleteLibrary(l.id)">×</button>
      </div>
      <div v-if="!(P.libraries ?? []).length" class="row-empty">{{ t('未引用共享库') }}</div>
    </div>

    <!-- 执行节点 agent -->
    <div class="prop-title">{{ t('执行节点') }} <span class="kind">agent</span></div>
    <div class="field">
      <select :value="agent.mode" @change="onAgentMode">
        <option v-for="m in AGENT_MODES" :key="m.value" :value="m.value">{{ t(m.label) }}</option>
      </select>
    </div>
    <template v-if="agent.mode === 'label' || agent.mode === 'node'">
      <div class="field">
        <label>{{ agent.mode === 'label' ? t('节点标签') : t('节点名') }}</label>
        <input type="text" :value="getArg(agent.arguments, 'label')"
               @change="setArgStr(agentArgs(), 'label', ($event.target as HTMLInputElement).value)" />
      </div>
    </template>
    <template v-else-if="agent.mode === 'docker'">
      <div class="field">
        <label>{{ t('镜像 image') }}</label>
        <input type="text" :placeholder="t('如 maven:3.9-eclipse-temurin-17')"
               :value="agent.arguments?.positional?.[0]?.kind === 'string' ? agent.arguments.positional[0].value : ''"
               @change="((agentArgs().positional ??= [])[0] = { kind: 'string', value: ($event.target as HTMLInputElement).value, quote: 'single' }); markDirty()" />
      </div>
      <div class="field">
        <label>{{ t('运行参数 args（可选）') }}</label>
        <input type="text" :placeholder="t('如 -v /tmp:/tmp -u root')"
               :value="getArg(agent.arguments, 'args')"
               @change="($event.target as HTMLInputElement).value ? setArgStr(agentArgs(), 'args', ($event.target as HTMLInputElement).value) : removeArg(agentArgs(), 'args')" />
      </div>
      <div class="field">
        <label>{{ t('标签 label（可选）') }}</label>
        <input type="text" :value="getArg(agent.arguments, 'label')"
               @change="($event.target as HTMLInputElement).value ? setArgStr(agentArgs(), 'label', ($event.target as HTMLInputElement).value) : removeArg(agentArgs(), 'label')" />
      </div>
    </template>
    <template v-else-if="agent.mode === 'dockerfile'">
      <div class="field">
        <label>{{ t('Dockerfile 文件名（可选）') }}</label>
        <input type="text" :placeholder="t('默认 Dockerfile')"
               :value="getArg(agent.arguments, 'filename')"
               @change="($event.target as HTMLInputElement).value ? setArgStr(agentArgs(), 'filename', ($event.target as HTMLInputElement).value) : removeArg(agentArgs(), 'filename')" />
      </div>
      <div class="field">
        <label>{{ t('目录 dir（可选）') }}</label>
        <input type="text" :value="getArg(agent.arguments, 'dir')"
               @change="($event.target as HTMLInputElement).value ? setArgStr(agentArgs(), 'dir', ($event.target as HTMLInputElement).value) : removeArg(agentArgs(), 'dir')" />
      </div>
      <div class="field">
        <label>{{ t('标签 label（可选）') }}</label>
        <input type="text" :value="getArg(agent.arguments, 'label')"
               @change="($event.target as HTMLInputElement).value ? setArgStr(agentArgs(), 'label', ($event.target as HTMLInputElement).value) : removeArg(agentArgs(), 'label')" />
      </div>
    </template>
    <template v-else-if="agent.mode === 'kubernetes'">
      <div class="field">
        <label>{{ t('Pod YAML（可选，留空使用默认模板）') }}</label>
        <textarea rows="5" :value="getArg(agent.arguments, 'yaml')"
                  @change="setArgStr(agentArgs(), 'yaml', ($event.target as HTMLTextAreaElement).value)" />
      </div>
    </template>

    <!-- 全局环境变量 -->
    <div class="section">
      <div class="section-title">
        {{ t('全局环境变量') }}
        <button class="btn small" @click="addEnvEntry('pipeline')">{{ t('+ 添加') }}</button>
      </div>
      <div v-for="e in P.environment ?? []" :key="e.id" class="env-row">
        <input type="text" style="width:110px" :value="e.name"
               @change="e.name = ($event.target as HTMLInputElement).value; markDirty()" />
        <input type="text" :value="envValStr(e)" @change="setEnvVal(e, ($event.target as HTMLInputElement).value)" />
        <button class="btn small danger" @click="deleteEnvEntry('pipeline', e.id)">×</button>
      </div>
      <div v-if="!(P.environment ?? []).length" class="row-empty">{{ t('尚未定义') }}</div>
    </div>

    <!-- 构建参数 -->
    <div class="section">
      <div class="section-title">
        {{ t('构建参数 parameters') }}
        <button class="btn small" @click="addPipelineParameter">{{ t('+ 添加') }}</button>
      </div>
      <p class="sec-tip">{{ t('构建时在 Jenkins 页面人工输入，脚本中用 params.参数名 引用') }}</p>
      <div v-for="p in P.parameters ?? []" :key="p.id" class="param-card">
        <div class="field-row" style="margin-bottom: 6px">
          <select style="width:150px" :value="p.parameterType" @change="onParamType(p, $event)">
            <option v-for="pt in PARAM_TYPES" :key="pt" :value="pt">{{ pt }}</option>
          </select>
          <input type="text" :placeholder="t('参数名 NAME')" :value="p.name"
                 @change="p.name = ($event.target as HTMLInputElement).value.trim(); markDirty()" />
          <button class="btn small danger" @click="deletePipelineParameter(p.id)">×</button>
        </div>
        <div class="field-row" style="margin-bottom: 6px">
          <template v-if="p.parameterType === 'booleanParam'">
            <label class="inline-label">{{ t('默认值') }}</label>
            <select style="width:80px" :value="paramDefault(p)" @change="setParamDefault(p, ($event.target as HTMLSelectElement).value)">
              <option value="true">true</option>
              <option value="false">false</option>
            </select>
          </template>
          <template v-else-if="p.parameterType === 'choice'">
            <label class="inline-label">{{ t('选项') }}</label>
            <input type="text" :placeholder="t('逗号分隔，如 dev, test, prod')" :value="paramChoices(p)"
                   @change="setParamChoices(p, ($event.target as HTMLInputElement).value)" />
            <span class="sec-tip" style="margin:0">{{ t('默认选中第一项') }}</span>
          </template>
          <template v-else-if="p.parameterType === 'password'">
            <span class="sec-tip" style="margin:0">{{ t('password 类型仅支持名称与描述（无默认值）') }}</span>
          </template>
          <template v-else>
            <label class="inline-label">{{ t('默认值') }}</label>
            <input type="text" :value="paramDefault(p)" @change="setParamDefault(p, ($event.target as HTMLInputElement).value)" />
          </template>
        </div>
        <div class="field-row">
          <label class="inline-label">{{ t('描述') }}</label>
          <input type="text" :placeholder="t('显示在构建页面')"
                 :value="getArg(p.arguments, 'description')"
                 @change="setArgStr(paramArgs(p), 'description', ($event.target as HTMLInputElement).value)" />
        </div>
      </div>
      <div v-if="!(P.parameters ?? []).length" class="row-empty">{{ t('尚未定义构建参数') }}</div>
    </div>

    <!-- 构建选项 -->
    <div class="section">
      <div class="section-title">{{ t('构建选项 options') }}</div>
      <div v-for="o in BOOL_OPTIONS" :key="o.fn" class="opt-check">
        <input
          type="checkbox" :id="`opt-${o.fn}`" :checked="!!findOption(o.fn)"
          @change="toggleBoolOption(o.fn, ($event.target as HTMLInputElement).checked)" />
        <label :for="`opt-${o.fn}`">{{ t(o.label) }}</label>
      </div>
      <!-- timeout -->
      <div class="opt-param">
        <template v-if="findOption('timeout')">
          <span class="opt-name">timeout</span>
          <input type="number" style="width:70px" :value="optionNum('timeout', 'time') || 30"
                 @change="setOptionNumber('timeout', 'time', ($event.target as HTMLInputElement).value)" />
          <select style="width:100px" :value="optionStr('timeout', 'unit') || 'MINUTES'" @change="onTimeoutUnit">
            <option value="SECONDS">SECONDS</option><option value="MINUTES">MINUTES</option><option value="HOURS">HOURS</option>
          </select>
          <button class="btn small danger" @click="removeOption('timeout')">×</button>
        </template>
        <button v-else class="btn small" @click="addTimeout">{{ t('+ timeout 超时') }}</button>
      </div>
      <!-- quietPeriod -->
      <div class="opt-param">
        <template v-if="findOption('quietPeriod')">
          <span class="opt-name">quietPeriod</span>
          <input type="number" style="width:70px" :value="optionNum('quietPeriod', 'time') || 5"
                 @change="setOptionNumber('quietPeriod', 'time', ($event.target as HTMLInputElement).value)" />
          <span class="opt-unit">{{ t('秒') }}</span>
          <button class="btn small danger" @click="removeOption('quietPeriod')">×</button>
        </template>
        <button v-else class="btn small" @click="addQuietPeriod">{{ t('+ quietPeriod 静默期') }}</button>
      </div>
    </div>

    <!-- 触发器 -->
    <div class="section">
      <div class="section-title">
        {{ t('触发器 triggers') }}
        <span class="title-actions">
          <button class="btn small" @click="addTrigger('cron')">+ cron</button>
          <button class="btn small" @click="addTrigger('pollSCM')">+ pollSCM</button>
        </span>
      </div>
      <div v-for="d in P.triggers ?? []" :key="d.id" class="env-row">
        <span class="opt-name" style="width:70px">{{ d.call.functionName }}</span>
        <input type="text" :value="triggerSpec(d)" :placeholder="t('cron 表达式 / SCM 轮询表达式')"
               @change="setTriggerSpec(d, ($event.target as HTMLInputElement).value)" />
        <button class="btn small danger" @click="deleteTrigger(d.id)">×</button>
      </div>
      <div v-if="!(P.triggers ?? []).length" class="row-empty">{{ t('尚未配置触发器') }}</div>
    </div>

    <!-- 工具 -->
    <div class="section">
      <div class="section-title">
        {{ t('构建工具 tools') }}
        <button class="btn small" @click="addTool">{{ t('+ 添加') }}</button>
      </div>
      <div v-for="tool in P.tools ?? []" :key="tool.id" class="env-row">
        <select style="width:90px" v-model="tool.toolType" @change="markDirty()">
          <option v-for="tt in TOOL_TYPES" :key="tt" :value="tt">{{ tt }}</option>
        </select>
        <input type="text" :placeholder="t('工具版本（需与 Jenkins 工具配置名称一致）')" :value="toolVersionStr(tool)"
               @change="setToolVersion(tool, ($event.target as HTMLInputElement).value)" />
        <button class="btn small danger" @click="deleteTool(tool.id)">×</button>
      </div>
      <div v-if="!(P.tools ?? []).length" class="row-empty">{{ t('尚未声明工具') }}</div>
    </div>
  </div>
</template>

<style scoped>
.sec-tip { font-size: 10.5px; color: var(--text-faint); margin: 2px 0 8px; line-height: 1.5; }
.row-empty { font-size: 11px; color: var(--text-faint); padding: 4px 0; }
.param-card {
  border: 1px solid var(--border); border-radius: 6px;
  padding: 8px 9px; margin-bottom: 8px; background: var(--bg);
}
.inline-label { font-size: 11px; color: var(--text-sub); white-space: nowrap; width: auto; margin: 0 4px 0 0; }
.opt-check { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
.opt-check label { font-size: 12px; cursor: pointer; color: var(--text); }
.opt-param { display: flex; align-items: center; gap: 6px; margin: 8px 0; }
.opt-name { font-family: var(--mono); font-size: 11.5px; color: var(--primary); }
.opt-unit { font-size: 11px; color: var(--text-faint); }
.title-actions { display: inline-flex; gap: 4px; margin-left: auto; }
</style>
