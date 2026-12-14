<script setup lang="ts">
import { computed } from 'vue';
import {
  store, markDirty, findStage, findStepLocation, addEnvEntry, deleteEnvEntry,
  addPost, deletePost, setWhen, makeCondition, markDirty as dirty,
} from '../store';
import type { ComponentDefinition, ComponentParam } from '../api';
import type { IRStage, IRStepNode, IRValue, IRCondition, IRConditionType } from '../ir/types';
import { i18n, t, tf } from '../i18n';

function paramLabel(p: ComponentParam): string {
  const l = i18n.lang === 'zh' ? '（' : ' (';
  const r = i18n.lang === 'zh' ? '）' : ')';
  return `${t(p.label)}${l}${p.name || t('位置参数')}${r}`;
}

// ---------- 选中节点解析 ----------
const selectedStage = computed<IRStage | null>(() => {
  let found: IRStage | null = null;
  const walk = (stages: IRStage[]) => {
    for (const s of stages) {
      if (s.id === store.selectedId) found = s;
      if (s.body.kind === 'stages') walk(s.body.stages);
      if (s.body.kind === 'parallel') walk(s.body.branches);
      if (s.body.kind === 'matrix') walk(s.body.stages);
    }
  };
  walk(store.doc.pipeline.stages);
  return found;
});

const selectedStep = computed<IRStepNode | null>(() => {
  if (!store.selectedId) return null;
  const loc = findStepLocation(store.selectedId);
  return loc ? loc.items[loc.index] : null;
});

const selectedDef = computed<ComponentDefinition | null>(() => {
  const s = selectedStep.value;
  if (!s || s.kind !== 'step-call' && s.kind !== 'block-step') return null;
  return store.components.find(
    (c) => c.id === s.componentId || c.dsl.functionName === s.functionName,
  ) ?? null;
});

// ---------- IRValue 编辑辅助 ----------
function isNumericValueType(t: string) { return t === 'integer' || t === 'number'; }

function setParamValue(param: ComponentParam, current: IRValue | undefined, raw: unknown) {
  // 依据参数 valueType 把输入转换为正确的 IRValue
  const t = param.valueType;
  let v: IRValue;
  if (t === 'boolean') v = { kind: 'boolean', value: !!raw };
  else if (isNumericValueType(t)) v = { kind: 'number', value: Number(raw) };
  else if (t === 'expression') v = { kind: 'groovy-expression', code: String(raw) };
  else if (t === 'credentials-ref') v = { kind: 'credentials-ref', credentialsId: String(raw) };
  else v = { kind: 'string', value: String(raw ?? ''), quote: 'single', interpolated: false };
  if (param.name) {
    const args = (selectedStep.value as { arguments: { named?: { name: string; value: IRValue }[] } }).arguments;
    const item = (args.named ??= []).find((n) => n.name === param.name);
    if (item) item.value = v;
    else (args.named ??= []).push({ name: param.name, value: v });
  } else {
    const idx = selectedDef.value!.parameters.filter((p) => !p.name).indexOf(param);
    const args = (selectedStep.value as { arguments: { positional?: IRValue[] } }).arguments;
    (args.positional ??= [])[idx] = v;
  }
  markDirty();
}

// 取参数当前值（用于表单回显）
function paramValue(param: ComponentParam): string | number | boolean | undefined {
  const s = selectedStep.value;
  if (!s || (s.kind !== 'step-call' && s.kind !== 'block-step')) return undefined;
  const getStr = (v: IRValue | undefined): string | number | boolean | undefined => {
    if (!v) return undefined;
    if (v.kind === 'string') return v.value;
    if (v.kind === 'number') return v.value;
    if (v.kind === 'boolean') return v.value;
    if (v.kind === 'groovy-expression') return v.code;
    if (v.kind === 'credentials-ref') return v.credentialsId;
    return undefined;
  };
  if (param.name) return getStr((s.arguments.named ?? []).find((n) => n.name === param.name)?.value);
  const idx = selectedDef.value!.parameters.filter((p) => !p.name).indexOf(param);
  return getStr((s.arguments.positional ?? [])[idx]);
}

function envValStr(e: { value: IRValue }): string {
  if (e.value.kind === 'string') return e.value.value;
  if (e.value.kind === 'groovy-expression') return e.value.code;
  if (e.value.kind === 'variable') return e.value.expression;
  return JSON.stringify(e.value);
}
function setEnvVal(e: { value: IRValue }, raw: string) {
  e.value = raw.includes('${')
    ? { kind: 'groovy-expression', code: raw }
    : { kind: 'string', value: raw, quote: 'single', interpolated: false };
  markDirty();
}

// ---------- when 条件编辑 ----------
const LEAF_COND_TYPES: IRConditionType[] = ['branch', 'environment', 'equals', 'expression', 'buildingTag', 'changeRequest', 'tag', 'triggeredBy', 'changelog', 'changeset', 'custom'];

function onCondTypeChange(c: IRCondition, e: Event) {
  const t = (e.target as HTMLSelectElement).value as IRConditionType;
  c.conditionType = t;
  c.arguments = { positional: [], named: [] };
  delete c.expressionCode;
  if (t === 'allOf' || t === 'anyOf') c.children = [makeCondition('branch'), makeCondition('branch')];
  else if (t === 'not') c.children = [makeCondition('branch')];
  else delete c.children;
  markDirty();
}
function condArgsOf(c: IRCondition) {
  return (c.arguments ??= { positional: [], named: [] });
}
function setCondNamed(c: IRCondition, name: string, raw: string) {
  const args = condArgsOf(c);
  const item = (args.named ??= []).find((n) => n.name === name);
  const v: IRValue = { kind: 'string', value: raw, quote: 'single', interpolated: false };
  if (item) item.value = v; else (args.named ??= []).push({ name, value: v });
  markDirty();
}
function getCondNamed(c: IRCondition, name: string): string {
  const v = (c.arguments?.named ?? []).find((n) => n.name === name)?.value;
  return v && v.kind === 'string' ? v.value : '';
}
function setCondPositional(c: IRCondition, idx: number, raw: string) {
  const args = condArgsOf(c);
  (args.positional ??= [])[idx] = { kind: 'string', value: raw, quote: 'single', interpolated: false };
  markDirty();
}
function getCondPositional(c: IRCondition, idx: number): string {
  const v = (c.arguments?.positional ?? [])[idx];
  return v && v.kind === 'string' ? v.value : '';
}
</script>

<template>
  <div class="prop-panel">
    <!-- 空态 -->
    <div v-if="!selectedStage && !selectedStep" class="empty-tip">
      {{ t('选中画布中的阶段或步骤节点') }}<br />{{ t('在此编辑属性') }}
    </div>

    <!-- 阶段属性 -->
    <template v-else-if="selectedStage">
      <div class="prop-title">{{ t('阶段') }} <span class="kind">stage</span></div>
      <div class="field">
        <label>{{ t('名称') }}</label>
        <input type="text" :value="selectedStage.name" @change="selectedStage.name = ($event.target as HTMLInputElement).value; markDirty()" />
      </div>

      <!-- when -->
      <div class="section">
        <div class="section-title">
          {{ t('条件执行 when') }}
          <button class="btn small" @click="selectedStage.when ? setWhen(selectedStage.id, null) : setWhen(selectedStage.id, makeCondition('branch'))">
            {{ selectedStage.when ? t('移除') : t('添加') }}
          </button>
        </div>
        <template v-if="selectedStage.when">
          <div class="field-row" style="margin-bottom: 6px">
            <select :value="selectedStage.when.condition.conditionType" @change="onCondTypeChange(selectedStage.when!.condition, $event)">
              <option v-for="ct in LEAF_COND_TYPES" :key="ct" :value="ct">{{ ct }}</option>
              <option value="allOf">{{ t('allOf（全部满足）') }}</option>
              <option value="anyOf">{{ t('anyOf（任一满足）') }}</option>
              <option value="not">{{ t('not（取反）') }}</option>
            </select>
          </div>
          <!-- leaf 条件参数 -->
          <div v-if="selectedStage.when.condition.conditionType === 'branch'" class="field">
            <label>{{ t('分支名称 branch') }}</label>
            <input type="text" :value="getCondNamed(selectedStage.when.condition, 'name')"
                   @input="setCondNamed(selectedStage.when!.condition, 'name', ($event.target as HTMLInputElement).value)" />
          </div>
          <template v-if="selectedStage.when.condition.conditionType === 'environment'">
            <div class="field">
              <label>{{ t('环境变量名') }}</label>
              <input type="text" :value="getCondNamed(selectedStage.when.condition, 'name')"
                     @input="setCondNamed(selectedStage.when!.condition, 'name', ($event.target as HTMLInputElement).value)" />
            </div>
            <div class="field">
              <label>{{ t('期望值') }}</label>
              <input type="text" :value="getCondNamed(selectedStage.when.condition, 'value')"
                     @input="setCondNamed(selectedStage.when!.condition, 'value', ($event.target as HTMLInputElement).value)" />
            </div>
          </template>
          <template v-if="selectedStage.when.condition.conditionType === 'equals'">
            <div class="field">
              <label>{{ t('expected（期望）') }}</label>
              <input type="text" :value="getCondPositional(selectedStage.when.condition, 0)"
                     @input="setCondPositional(selectedStage.when!.condition, 0, ($event.target as HTMLInputElement).value)" />
            </div>
            <div class="field">
              <label>{{ t('actual（实际）') }}</label>
              <input type="text" :value="getCondPositional(selectedStage.when.condition, 1)"
                     @input="setCondPositional(selectedStage.when!.condition, 1, ($event.target as HTMLInputElement).value)" />
            </div>
          </template>
          <div v-if="selectedStage.when.condition.conditionType === 'expression' || selectedStage.when.condition.conditionType === 'custom'" class="field">
            <label>{{ t('Groovy 表达式') }}</label>
            <textarea rows="3" :value="selectedStage.when.condition.expressionCode ?? getCondPositional(selectedStage.when.condition, 0)"
                      @change="selectedStage.when!.condition.expressionCode = ($event.target as HTMLTextAreaElement).value; markDirty()" />
          </div>
          <!-- 组合条件 children -->
          <template v-if="selectedStage.when.condition.children">
            <div v-for="(child, ci) in selectedStage.when.condition.children" :key="child.id" class="condition-row">
              <select :value="child.conditionType" @change="onCondTypeChange(child, $event)">
                <option v-for="ct in LEAF_COND_TYPES" :key="ct" :value="ct">{{ ct }}</option>
              </select>
              <input type="text" :placeholder="t('参数（如分支名）')" :value="getCondNamed(child, 'name') || getCondPositional(child, 0)"
                     @input="child.conditionType === 'branch' ? setCondNamed(child, 'name', ($event.target as HTMLInputElement).value) : setCondPositional(child, 0, ($event.target as HTMLInputElement).value)" />
              <button class="btn small danger" @click="selectedStage.when!.condition.children!.splice(ci, 1); markDirty()">×</button>
            </div>
            <button class="btn small" @click="selectedStage.when!.condition.children!.push(makeCondition('branch'))">{{ t('+ 子条件') }}</button>
          </template>
        </template>
      </div>

      <!-- 环境变量 -->
      <div class="section">
        <div class="section-title">
          {{ t('阶段环境变量') }}
          <button class="btn small" @click="addEnvEntry(selectedStage.id)">{{ t('+ 添加') }}</button>
        </div>
        <div v-for="e in selectedStage.environment ?? []" :key="e.id" class="env-row">
          <input type="text" style="width:110px" :value="e.name"
                 @change="e.name = ($event.target as HTMLInputElement).value; markDirty()" />
          <input type="text" :value="envValStr(e)" @change="setEnvVal(e, ($event.target as HTMLInputElement).value)" />
          <button class="btn small danger" @click="deleteEnvEntry(selectedStage.id, e.id)">×</button>
        </div>
      </div>

      <!-- post -->
      <div class="section">
        <div class="section-title">
          {{ t('post 动作') }}
          <button class="btn small" @click="addPost(selectedStage.id)">{{ t('+ 添加') }}</button>
        </div>
        <div v-for="p in selectedStage.post ?? []" :key="p.id" class="post-item">
          <div class="post-head">
            <select v-model="p.condition" @change="markDirty()">
              <option value="always">always</option><option value="success">success</option>
              <option value="failure">failure</option><option value="aborted">aborted</option>
              <option value="unstable">unstable</option><option value="changed">changed</option>
              <option value="fixed">fixed</option><option value="cleanup">cleanup</option>
            </select>
            <button class="btn small danger" @click="deletePost(selectedStage.id, p.id)">{{ t('删除') }}</button>
          </div>
          <div class="field">
            <label>{{ t('步骤（每行一条，如 echo \'done\'）') }}</label>
            <textarea rows="3" :value="p.steps.items.map((s) => s.kind === 'step-call' ? s.functionName : s.kind).join('\n')" readonly
                      :title="t('post 内步骤在画布上编辑')" />
          </div>
        </div>
      </div>

      <!-- matrix -->
      <div v-if="selectedStage.body.kind === 'matrix'" class="section">
        <div class="section-title">{{ t('矩阵 axes') }}</div>
        <div v-for="(axis, ai) in selectedStage.body.axes" :key="axis.id" class="env-row">
          <input type="text" style="width:90px" :value="axis.name"
                 @change="axis.name = ($event.target as HTMLInputElement).value; markDirty()" />
          <input type="text" :value="axis.values.join(', ')"
                 @change="axis.values = ($event.target as HTMLInputElement).value.split(',').map((s) => s.trim()).filter(Boolean); markDirty()" />
          <button class="btn small danger" @click="selectedStage.body.axes.splice(ai, 1); markDirty()">×</button>
        </div>
        <button class="btn small" @click="selectedStage.body.axes.push({ id: 'axis-' + Date.now(), name: 'axis', values: ['a', 'b'] }); markDirty()">+ axis</button>
      </div>
    </template>

    <!-- 步骤属性 -->
    <template v-else-if="selectedStep">
      <div class="prop-title">
        {{ 'functionName' in selectedStep ? selectedStep.functionName : (selectedStep.kind === 'script-block' ? 'script' : t('原样保留片段')) }}
        <span class="kind">{{ selectedStep.kind }}</span>
      </div>

      <!-- opaque / script-block：原样代码编辑 -->
      <div v-if="selectedStep.kind === 'opaque-code' || selectedStep.kind === 'script-block'" class="field">
        <label>{{ tf('Groovy 代码（{detail}）', { detail: selectedStep.kind === 'opaque-code' ? t('不可视化结构化编辑，原样保留') : t('script 块内容') }) }}</label>
        <textarea rows="8" :value="selectedStep.rawCode ?? selectedStep.code"
                  @change="selectedStep.kind === 'opaque-code' ? (selectedStep.rawCode = ($event.target as HTMLTextAreaElement).value) : (selectedStep.code = ($event.target as HTMLTextAreaElement).value); markDirty()" />
      </div>

      <!-- step-call / block-step：按组件定义渲染参数表单 -->
      <template v-else>
        <div v-if="!selectedDef" class="field">
          <label>{{ t('该步骤未在组件库中注册（jenkins-discovered），按通用步骤编辑：') }}</label>
          <input type="text" :value="selectedStep.functionName"
                 @change="selectedStep.functionName = ($event.target as HTMLInputElement).value; markDirty()" />
        </div>
        <div v-for="param in selectedDef?.parameters ?? []" :key="param.name + param.label" class="field">
          <label>{{ paramLabel(param) }} <span v-if="param.required" class="req">*</span></label>
          <!-- 枚举 -->
          <select v-if="param.valueType === 'enum'" :value="String(paramValue(param) ?? '')"
                  @change="setParamValue(param, paramValue(param), ($event.target as HTMLSelectElement).value)">
            <option value="">{{ t('（未设置）') }}</option>
            <option v-for="ev in param.enumValues ?? []" :key="String(ev.value)" :value="String(ev.value)">{{ t(ev.label) }}</option>
          </select>
          <!-- 布尔 -->
          <input v-else-if="param.valueType === 'boolean'" type="checkbox" :checked="paramValue(param) === true"
                 @change="setParamValue(param, paramValue(param), ($event.target as HTMLInputElement).checked)" />
          <!-- 数字 -->
          <input v-else-if="isNumericValueType(param.valueType)" type="number" :value="paramValue(param) as number"
                 @change="setParamValue(param, paramValue(param), ($event.target as HTMLInputElement).value)" />
          <!-- 表达式 / 多行 -->
          <textarea v-else-if="param.valueType === 'expression' || param.ui?.rows" :rows="param.ui?.rows ?? 3"
                    :value="String(paramValue(param) ?? '')"
                    @change="setParamValue(param, paramValue(param), ($event.target as HTMLTextAreaElement).value)" />
          <!-- 默认文本 -->
          <input v-else type="text" :value="paramValue(param) ?? ''" :placeholder="param.ui?.placeholder"
                 @change="setParamValue(param, paramValue(param), ($event.target as HTMLInputElement).value)" />
          <div v-if="param.description" style="font-size:10px;color:var(--text-sub);margin-top:2px">{{ t(param.description) }}</div>
        </div>
        <div v-if="selectedStep.kind === 'block-step'" class="section">
          <div class="section-title">{{ tf('块内步骤（{n} 个，在画布上编辑）', { n: selectedStep.body.length }) }}</div>
        </div>
      </template>
    </template>
  </div>
</template>
