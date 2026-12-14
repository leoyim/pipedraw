<script setup lang="ts">
import { computed } from 'vue';
import UiIcon from './UiIcon.vue';
import { store, addStep, markDirty, select, addParallelBranch, addSubStages, deleteStage, addPost, deletePost, setWhen, makeCondition, emptyStage, moveStep, deleteStep, openPicker, dragState, findStageSlot, reorderStage } from '../store';
import { t, tf } from '../i18n';
import type { ComponentDefinition } from '../api';
import type { IRStage, IRStepNode, IRValue } from '../ir/types';

const props = defineProps<{ stage: IRStage }>();

function emitValue(v: IRValue): string {
  switch (v.kind) {
    case 'string': return v.value;
    case 'number': return String(v.value);
    case 'boolean': return String(v.value);
    case 'variable': return v.expression;
    case 'groovy-expression': return v.code;
    case 'credentials-ref': return v.credentialsId;
    case 'list': return `[${v.items.map(emitValue).join(', ')}]`;
    case 'map': return `[${v.entries.map((e) => `${e.key}: ${emitValue(e.value)}`).join(', ')}]`;
    default: return 'null';
  }
}

function argsSummary(step: IRStepNode): string {
  if (step.kind === 'opaque-code') return step.rawCode.slice(0, 60);
  if (step.kind === 'script-block') return step.code.slice(0, 60);
  const parts: string[] = [];
  for (const p of step.arguments.positional ?? []) parts.push(emitValue(p));
  for (const n of step.arguments.named ?? []) parts.push(`${n.name}: ${emitValue(n.value)}`);
  return parts.join(', ');
}

// 步骤图标配色（按函数名稳定哈希）
const STEP_COLORS = ['#155eef', '#7f56d9', '#12b76a', '#dc6803', '#0e9384', '#5925dc', '#06aecd'];
function stepColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return STEP_COLORS[h % STEP_COLORS.length];
}
function stepLetter(step: IRStepNode): string {
  const fn = step.kind === 'opaque-code' || step.kind === 'script-block' ? 'groovy' : step.functionName;
  return (fn || '?').charAt(0).toUpperCase();
}

const selected = computed(() => store.selectedId === props.stage.id);

function selectStage() { select(props.stage.id); }

function toggleWhen() {
  const s = props.stage;
  if (s.when) setWhen(s.id, null);
  else setWhen(s.id, makeCondition('branch'));
  selectStage();
}

function renameStage(e: Event) {
  props.stage.name = (e.target as HTMLInputElement).value || props.stage.name;
  markDirty();
}

// 拖放（组件拖放保留兼容；步骤拖拽排序）
function onDragOver(e: DragEvent) {
  const types = e.dataTransfer?.types;
  if (types?.includes('application/x-component') || types?.includes('application/x-step')) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).classList.add('drag-over');
  }
}
function onDragLeave(e: DragEvent) { (e.currentTarget as HTMLElement).classList.remove('drag-over'); }
function onDrop(e: DragEvent, index?: number) {
  (e.currentTarget as HTMLElement).classList.remove('drag-over');
  const cid = e.dataTransfer?.getData('application/x-component');
  if (cid) {
    e.preventDefault(); e.stopPropagation();
    const def = store.components.find((c) => c.id === cid) as ComponentDefinition | undefined;
    if (def) addStep(def, props.stage.id, index);
    return;
  }
  const stepId = e.dataTransfer?.getData('application/x-step');
  if (stepId && index !== undefined) onStepDrop(e, index);
  // 其他类型（如 application/x-stage）不拦截，冒泡给 stage-node 处理
}

// 步骤整体拖拽排序（同一容器内）
let dragStepId = '';
function onStepDragStart(e: DragEvent, step: IRStepNode) {
  dragStepId = step.id;
  e.stopPropagation(); // 不触发外层 stage 的 dragstart
  dragState.stageId = ''; // 清除 stage 拖拽状态
  e.dataTransfer?.setData('application/x-step', step.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}
function onStepDragOver(e: DragEvent) {
  // 仅步骤拖拽可落在步骤上；stage 拖拽冒泡给 stage-node 处理
  if (e.dataTransfer?.types.includes('application/x-step')) e.preventDefault();
}
function onStepDrop(e: DragEvent, index: number) {
  const stepId = e.dataTransfer?.getData('application/x-step') || dragStepId;
  if (!stepId) return; // 非步骤拖拽（如 stage 排序）→ 不拦截，冒泡给 stage-node
  e.preventDefault(); e.stopPropagation();
  (e.currentTarget as HTMLElement).classList.remove('drag-over');
  const items = props.stage.body.kind === 'steps' ? props.stage.body.items : null;
  if (!items) return;
  const from = items.findIndex((s) => s.id === stepId);
  if (from < 0 || from === index) return;
  const [it] = items.splice(from, 1);
  if (index > from) index -= 1;
  items.splice(index, 0, it);
  markDirty();
}

// ---------- Stage 拖拽排序（仅同层级内，嵌套不可跨层） ----------
function onStageDragStart(e: DragEvent) {
  // 焦点在输入控件或有文本选区时不触发卡片拖拽（避免干扰改名/文本选择）
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'SELECT' || ae.tagName === 'TEXTAREA')) { e.preventDefault(); return; }
  if (window.getSelection()?.toString()) { e.preventDefault(); return; }
  e.stopPropagation(); // 嵌套卡片只作为自身拖拽的源，不触发祖先的 dragstart
  dragState.stageId = props.stage.id;
  if (e.dataTransfer) {
    e.dataTransfer.setData('application/x-stage', props.stage.id);
    e.dataTransfer.effectAllowed = 'move';
  }
}
function onStageDragEnd() {
  dragState.stageId = '';
  document.querySelectorAll('.stage-drag-over').forEach((el) => el.classList.remove('stage-drag-over'));
}
function onStageDragOver(e: DragEvent) {
  if (!dragState.stageId || dragState.stageId === props.stage.id) return;
  const src = findStageSlot(dragState.stageId);
  const dst = findStageSlot(props.stage.id);
  // 不同层级（不同容器数组）→ 拒绝（不 preventDefault，浏览器显示禁止光标）
  if (!src || !dst || src.list !== dst.list) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  e.stopPropagation(); // 内层可放置时不再让祖先卡高亮
  (e.currentTarget as HTMLElement).classList.add('stage-drag-over');
}
function onStageDragLeave(e: DragEvent) {
  const rel = e.relatedTarget as Node | null;
  if (rel && (e.currentTarget as HTMLElement).contains(rel)) return; // 移入自身子元素
  (e.currentTarget as HTMLElement).classList.remove('stage-drag-over');
}
function onStageDrop(e: DragEvent) {
  const id = dragState.stageId || e.dataTransfer?.getData('application/x-stage') || '';
  if (!id || id === props.stage.id) return;
  const src = findStageSlot(id);
  const dst = findStageSlot(props.stage.id);
  if (!src || !dst || src.list !== dst.list) return; // 跨层 → 冒泡给可放置的祖先卡
  e.preventDefault();
  e.stopPropagation();
  (e.currentTarget as HTMLElement).classList.remove('stage-drag-over');
  reorderStage(id, props.stage.id);
}

const steps = computed(() => (props.stage.body.kind === 'steps' ? props.stage.body.items : []));
const branchStages = computed(() => (props.stage.body.kind === 'parallel' ? props.stage.body.branches : []));
const subStages = computed(() => (props.stage.body.kind === 'stages' ? props.stage.body.stages : []));
const matrixBody = computed(() => (props.stage.body.kind === 'matrix' ? props.stage.body : null));
</script>

<template>
  <div class="stage-node" :class="{ selected }" draggable="true"
       @click="selectStage"
       @dragstart="onStageDragStart" @dragend="onStageDragEnd"
       @dragover="onStageDragOver" @dragleave="onStageDragLeave" @drop="onStageDrop">
    <!-- 悬浮工具条 -->
    <div class="node-toolbar" @click.stop>
      <button v-if="stage.body.kind === 'steps'" class="nt-btn accent" :title="t('添加步骤')" @click="openPicker(stage.id, null, $event)"><UiIcon name="plus" :size="13" /></button>
      <button class="nt-btn" :title="t('转为并行分支')" @click="addParallelBranch(stage.id)"><UiIcon name="parallel" :size="13" /></button>
      <button class="nt-btn" :title="t('转为嵌套子阶段')" @click="addSubStages(stage.id)"><UiIcon name="layers" :size="13" /></button>
      <button class="nt-btn" :title="t('条件执行 when')" @click="toggleWhen"><UiIcon name="branch" :size="13" /></button>
      <button class="nt-btn" :title="t('添加 post 动作')" @click="addPost(stage.id)"><UiIcon name="post" :size="13" /></button>
      <button class="nt-btn danger" :title="t('删除阶段')" @click="deleteStage(stage.id)"><UiIcon name="trash" :size="13" /></button>
    </div>

    <!-- 节点头 -->
    <div class="node-head">
      <div class="node-icon"><UiIcon name="sliders" :size="14" /></div>
      <div class="node-title-wrap">
        <span class="node-kind">Stage</span>
        <input class="node-name-input" type="text" :value="stage.name" @change="renameStage" @click.stop />
      </div>
      <div class="node-badges">
        <span v-if="stage.body.kind === 'parallel'" class="nb parallel"><UiIcon name="parallel" :size="9" /> {{ tf('并行×{n}', { n: stage.body.branches.length }) }}</span>
        <span v-else-if="stage.body.kind === 'stages'" class="nb parallel"><UiIcon name="layers" :size="9" /> {{ tf('嵌套×{n}', { n: stage.body.stages.length }) }}</span>
        <span v-else-if="stage.body.kind === 'matrix'" class="nb parallel"><UiIcon name="grid" :size="9" /> {{ t('矩阵') }}</span>
        <span v-if="stage.when" class="nb when">when</span>
        <span v-if="stage.post?.length" class="nb post">post×{{ stage.post.length }}</span>
      </div>
    </div>

    <div class="node-body">
      <!-- when 提示 -->
      <div v-if="stage.when" class="when-line" @click.stop="selectStage()">
        <UiIcon name="branch" :size="11" />
        when: {{ stage.when.condition.conditionType }}
        <span class="when-args">
          {{ (stage.when.condition.arguments?.named ?? []).map((n) => `${n.name}: ${emitValue(n.value)}`).join('  ') }}
          {{ (stage.when.condition.arguments?.positional ?? []).map((v) => emitValue(v)).join('  ') }}
          <template v-if="stage.when.condition.children">{{ tf('（{n} 个子条件）', { n: stage.when.condition.children.length }) }}</template>
        </span>
      </div>

      <!-- 顺序步骤 -->
      <template v-if="stage.body.kind === 'steps'">
        <template v-for="(step, i) in steps" :key="step.id">
          <div class="insert-zone" :title="t('点击选择组件插入')" @dragover="onDragOver" @dragleave="onDragLeave"
               @drop="onDrop($event, i)" @click.stop="openPicker(stage.id, i, $event)">
            <span class="iz-plus"><UiIcon name="plus" :size="10" /></span>
          </div>
          <div class="step-item" :class="{ selected: store.selectedId === step.id }"
               draggable="true" @dragstart="onStepDragStart($event, step)" @dragover="onStepDragOver"
               @drop="onStepDrop($event, i)"
               @click.stop="select(step.id)">
            <span class="step-icon" :style="{ background: stepColor(step.kind === 'opaque-code' || step.kind === 'script-block' ? 'groovy' : step.functionName) }">{{ stepLetter(step) }}</span>
            <span v-if="step.kind === 'opaque-code'" class="kind-tag opaque">{{ t('保留') }}</span>
            <span v-else-if="step.kind === 'script-block'" class="kind-tag script">script</span>
            <span v-else-if="step.kind === 'block-step'" class="kind-tag block">{{ t('块') }}</span>
            <span class="fn">{{ step.kind === 'opaque-code' || step.kind === 'script-block' ? 'groovy' : step.functionName }}</span>
            <span class="args">{{ argsSummary(step) }}</span>
            <div class="step-actions" @click.stop>
              <button class="sa-btn" :title="t('上移')" @click="moveStep(step.id, -1)"><UiIcon name="up" :size="11" /></button>
              <button class="sa-btn" :title="t('下移')" @click="moveStep(step.id, 1)"><UiIcon name="down" :size="11" /></button>
              <button class="sa-btn danger" :title="t('删除')" @click="deleteStep(step.id)"><UiIcon name="x" :size="11" /></button>
            </div>
          </div>
        </template>
        <div class="add-step-btn" @click.stop="openPicker(stage.id, steps.length, $event)"
             @dragover="onDragOver" @dragleave="onDragLeave" @drop="onDrop($event, steps.length)">
          <UiIcon name="plus" :size="13" />
          {{ steps.length === 0 ? t('添加步骤') : t('添加步骤（追加到末尾）') }}
        </div>
      </template>

      <!-- 并行分支 -->
      <div v-else-if="stage.body.kind === 'parallel'" class="parallel-box" @click.stop>
        <div class="parallel-head">
          <UiIcon name="parallel" :size="12" />
          {{ tf('并行分支 ×{n}', { n: branchStages.length }) }}
        </div>
        <div class="branches">
          <StageCard v-for="(b, i) in branchStages" :key="b.id" :stage="b" :data-branch-index="i" />
          <button class="branch-add" @click="addParallelBranch(stage.id)">{{ t('+ 分支') }}</button>
        </div>
      </div>

      <!-- 嵌套子阶段 -->
      <template v-else-if="stage.body.kind === 'stages'" @click.stop>
        <template v-for="(sub, i) in subStages" :key="sub.id">
          <StageCard :stage="sub" :data-sub-index="i" style="width: 100%; margin: 0 0 8px" />
          <div v-if="i < subStages.length - 1" class="stage-arrow">↓</div>
        </template>
        <button class="btn small" style="margin-top:6px" @click="subStages.push(emptyStage(tf('子阶段 {n}', { n: subStages.length + 1 }))); markDirty()">{{ t('+ 子阶段') }}</button>
      </template>

      <!-- 矩阵 -->
      <div v-else-if="stage.body.kind === 'matrix'" @click.stop>
        <div class="matrix-info">
          axes: {{ matrixBody!.axes.map((a) => `${a.name}[${a.values.join('|')}]`).join(', ') }}
          {{ tf('｜子阶段 {n} 个（选中阶段后在属性面板编辑）', { n: matrixBody!.stages.length }) }}
        </div>
        <StageCard v-for="(sub, i) in matrixBody!.stages" :key="sub.id" :stage="sub" :data-matrix-index="i" style="width: 100%; margin: 0 0 8px" />
      </div>

      <!-- post -->
      <div v-for="p in stage.post ?? []" :key="p.id" class="post-item" @click.stop>
        <div class="post-head">
          <b><UiIcon name="post" :size="11" /> post</b>
          <select v-model="p.condition" @change="markDirty()">
            <option value="always">always</option><option value="success">success</option>
            <option value="failure">failure</option><option value="aborted">aborted</option>
            <option value="unstable">unstable</option><option value="changed">changed</option>
            <option value="fixed">fixed</option><option value="cleanup">cleanup</option>
          </select>
          <button class="btn small danger" @click="deletePost(stage.id, p.id)">{{ t('删除') }}</button>
        </div>
        <div v-for="(ps, pi) in p.steps.items" :key="ps.id" class="step-item" style="margin:4px 0"
             @click.stop="select(ps.id)">
          <span class="fn">{{ ps.kind === 'step-call' ? ps.functionName : ps.kind }}</span>
          <span class="args">{{ argsSummary(ps) }}</span>
          <div class="step-actions" @click.stop>
            <button class="sa-btn danger" @click="p.steps.items.splice(pi, 1); markDirty()"><UiIcon name="x" :size="11" /></button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
