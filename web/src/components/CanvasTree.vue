<script setup lang="ts">
import { computed, ref } from 'vue';
import UiIcon from './UiIcon.vue';
import StageCard from './StageCard.vue';
import { store, addStage, markDirty, openPipelineSettings } from '../store';
import { t } from '../i18n';
import type { IRValue } from '../ir/types';

function emitValue(v: IRValue): string {
  switch (v.kind) {
    case 'string': return v.value;
    case 'number': return String(v.value);
    case 'boolean': return String(v.value);
    case 'variable': return v.expression;
    case 'groovy-expression': return v.code;
    case 'credentials-ref': return v.credentialsId;
    default: return '';
  }
}

function setAgentMode(e: Event) {
  store.doc.pipeline.agent.mode = (e.target as HTMLSelectElement).value as typeof store.doc.pipeline.agent.mode;
  markDirty();
}

const agentArgSummary = computed(() => {
  const a = store.doc.pipeline.agent;
  const args = a.arguments;
  if (!args) return '';
  const parts: string[] = [];
  for (const p of args.positional ?? []) parts.push(emitValue(p));
  for (const n of args.named ?? []) parts.push(`${n.name}: ${emitValue(n.value)}`);
  return parts.join(', ');
});

// 画布缩放
const scale = ref(1);
function zoom(delta: number) {
  scale.value = delta === 0 ? 1 : Math.min(1.5, Math.max(0.5, +(scale.value + delta).toFixed(2)));
}
defineExpose({ zoom });

function onCanvasClick(e: MouseEvent) {
  // 点击画布空白 = 打开/保持流水线设置（openPipelineSettings 内部会取消选中节点）
  if (e.target === e.currentTarget) openPipelineSettings();
}

/** 脚本编辑模式（Jenkinsfile 在左）：画布只读，仅随脚本实时渲染 */
const guiReadOnly = computed(() => store.perspective === 'script');
</script>

<template>
  <div class="canvas-root" @click="onCanvasClick">
    <div v-if="guiReadOnly" class="canvas-readonly-tip">
      <UiIcon name="eye" :size="12" />
      {{ t('脚本编辑模式 · 画布只读，随脚本实时渲染') }}
    </div>
    <div class="flow-scale" :class="{ 'readonly-flow': guiReadOnly }" :inert="guiReadOnly" :style="{ transform: `scale(${scale})` }">
      <!-- 开始终端 -->
      <div class="terminal">
        <UiIcon name="play" :size="12" />
        {{ t('开始') }}
      </div>
      <div class="connector" />

      <!-- agent 配置节点 -->
      <div class="agent-node">
        <div class="an-icon"><UiIcon name="zap" :size="14" /></div>
        <div class="an-body">
          <div class="an-title">{{ t('执行节点') }} <span class="kind">agent</span></div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <select :value="store.doc.pipeline.agent.mode" :disabled="guiReadOnly" @change="setAgentMode">
              <option value="any">{{ t('any（任意节点）') }}</option>
              <option value="none">{{ t('none（无执行器）') }}</option>
              <option value="label">{{ t('label（标签）') }}</option>
              <option value="docker">{{ t('docker（容器）') }}</option>
              <option value="dockerfile">dockerfile</option>
              <option value="kubernetes">kubernetes</option>
            </select>
            <span v-if="agentArgSummary" class="agent-args">{{ agentArgSummary }}</span>
            <span v-if="!['any','none'].includes(store.doc.pipeline.agent.mode)" class="an-hint">{{ t('参数在属性面板编辑') }}</span>
          </div>
        </div>
      </div>
      <div class="connector" />

      <!-- stage 流 -->
      <template v-for="(stage, i) in store.doc.pipeline.stages" :key="stage.id">
        <StageCard :stage="stage" />
        <div v-if="i < store.doc.pipeline.stages.length - 1" class="connector" />
      </template>
      <div class="connector" />

      <!-- 添加阶段 -->
      <button class="add-node" :disabled="guiReadOnly" @click="addStage">
        <UiIcon name="plus" :size="13" /> {{ t('添加阶段') }}
      </button>

      <div class="connector" />
      <!-- 结束终端 -->
      <div class="terminal end">
        <UiIcon name="check" :size="12" />
        {{ t('结束') }}
      </div>
    </div>

    <!-- 缩放控件（sticky 吸附画布底部） -->
    <div class="zoom-ctl">
      <button :title="t('缩小')" @click="zoom(-0.1)"><UiIcon name="minus" :size="13" /></button>
      <button :title="t('重置缩放')" @click="zoom(0)" style="width:auto;padding:0 8px;font-size:11px">{{ t('重置') }}</button>
      <button :title="t('放大')" @click="zoom(0.1)"><UiIcon name="plus" :size="13" /></button>
    </div>
  </div>
</template>
