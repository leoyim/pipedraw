<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import UiIcon from './UiIcon.vue';
import { store, pickComponent, closePicker, findStage } from '../store';
import { t, tf } from '../i18n';
import type { ComponentDefinition } from '../api';

const keyword = ref('');
const inputEl = ref<HTMLInputElement>();

// 分类配色（与步骤 chip 同一套色板）
const PALETTE = ['#155eef', '#7f56d9', '#12b76a', '#dc6803', '#0e9384', '#f04438', '#5925dc', '#06aecd'];
function colorOf(group: string, idx: number): string {
  const key = group + idx;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function letterOf(def: ComponentDefinition): string {
  return (def.dsl.functionName || def.displayName || '?').charAt(0).toUpperCase();
}

const groups = computed(() => {
  const map = new Map<string, ComponentDefinition[]>();
  const kw = keyword.value.trim().toLowerCase();
  for (const c of store.components) {
    if (!c.support?.discoverable) continue;
    if (kw
      && !c.displayName.toLowerCase().includes(kw)
      && !t(c.displayName).toLowerCase().includes(kw)
      && !c.dsl.functionName.toLowerCase().includes(kw)
      && !(c.description ?? '').toLowerCase().includes(kw)
      && !t(c.description ?? '').toLowerCase().includes(kw)) continue;
    const g = c.ui?.group ?? c.category[0] ?? '其它';
    if (!map.has(g)) map.set(g, []);
    map.get(g)!.push(c);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.ui?.sortOrder ?? 0) - (b.ui?.sortOrder ?? 0));
  }
  return map;
});

// 弹出位置：跟随触发点，贴近边缘时自动翻转/夹取
const PANEL_W = 340;
const PANEL_H = 440;
const pos = computed(() => {
  const p = store.picker;
  if (!p) return {};
  let x = Math.max(12, Math.min(p.x - 20, window.innerWidth - PANEL_W - 12));
  let y = p.y + 8;
  if (y + PANEL_H > window.innerHeight - 30) y = Math.max(12, p.y - PANEL_H - 40);
  return { left: `${x}px`, top: `${y}px` };
});

const targetName = computed(() => {
  const p = store.picker;
  if (!p) return '';
  const idx = p.index;
  const stage = findStage(p.stageId);
  if (!stage) return '';
  const where = idx === null ? t('追加到末尾') : tf('插入到第 {n} 步之前', { n: idx + 1 });
  return `${stage.name} · ${where}`;
});

watch(() => store.picker, (p) => {
  if (p) {
    keyword.value = '';
    nextTick(() => inputEl.value?.focus());
  }
});
// Esc 关闭由 App.vue 统一分发（此处若自带监听会先于 App 执行，导致同一次 Esc 重复关闭其他窗口）
</script>

<template>
  <teleport to="body">
    <transition name="picker">
      <div v-if="store.picker" class="picker-backdrop" @click="closePicker">
        <div class="picker-panel" :style="pos" @click.stop>
          <div class="picker-search">
            <UiIcon name="search" :size="13" />
            <input ref="inputEl" v-model="keyword" :placeholder="t('搜索组件（名称 / 函数 / 描述）…')" />
          </div>
          <div class="picker-list">
            <template v-for="[group, items] in groups" :key="group">
              <div class="picker-group">{{ t(group) }}</div>
              <div
                v-for="def in items" :key="def.id"
                class="picker-item" :title="def.description ? t(def.description) : t(def.displayName)"
                @click="pickComponent(def)"
              >
                <span class="picker-icon" :style="{ background: colorOf(group, items.indexOf(def)) }">{{ letterOf(def) }}</span>
                <span class="pi-body">
                  <span class="pi-name">{{ t(def.displayName) }}<span v-if="def.kind === 'block-step'" class="pi-badge">{{ t('块') }}</span></span>
                  <span class="pi-desc">{{ def.description ? t(def.description) : def.dsl.functionName }}</span>
                </span>
                <span class="pi-fn">{{ def.dsl.functionName }}</span>
              </div>
            </template>
            <div v-if="!store.components.length" class="picker-empty">{{ t('组件加载中…') }}</div>
            <div v-else-if="!groups.size" class="picker-empty">{{ t('无匹配组件') }}</div>
          </div>
          <div class="picker-foot">
            <UiIcon name="flow" :size="11" />
            {{ targetName }}
          </div>
        </div>
      </div>
    </transition>
  </teleport>
</template>
